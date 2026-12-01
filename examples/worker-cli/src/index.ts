import { createBella, instrumentFetch } from "@bella-observability/core";

/**
 * Worker de linha de comando: processa uma fila fake de jobs, e cada job cria um pedido na
 * loja-api. Mostra a lib fora de um framework web:
 *
 * - API funcional (`bella.trace`) em vez de middleware ou decorators
 * - `instrumentFetch` propaga o trace: no Viewer, o span da loja-api aparece como filho do job
 * - métricas de fila (gauge) e de resultado (counter)
 * - `shutdown()` no fim, para não perder nada ao sair
 */
const bella = createBella({ service: "loja-worker", version: "1.0.0" });
const http = instrumentFetch();

const API_URL = process.env.API_URL ?? "http://localhost:4000";
const TOTAL = Number(process.env.JOBS ?? 6);

const fila = bella.metrics.gauge("fila_tamanho", { unit: "jobs" });
const processados = bella.metrics.counter("jobs_processados");

// Jobs variados: a maioria dá certo, um esgota o estoque (409) e um derruba a API (500).
const jobs = Array.from({ length: TOTAL }, (_, i) => ({
  id: i + 1,
  produtoId: i === TOTAL - 2 ? 3 : (i % 2) + 1,
  quantidade: 1,
}));

async function processar(job: (typeof jobs)[number]) {
  await bella.trace("processar-job", { attributes: { jobId: job.id } }, async (span) => {
    bella.logger.info("job iniciado", { jobId: job.id, produtoId: job.produtoId });

    const resposta =
      job.id === TOTAL
        ? await http(`${API_URL}/erro`)
        : await http(`${API_URL}/pedidos`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ produtoId: job.produtoId, quantidade: job.quantidade }),
          });

    const status = resposta.ok ? "ok" : resposta.status === 409 ? "recusado" : "falhou";
    processados.add(1, { status });
    if (status === "falhou") {
      span.setStatus("error", `loja-api respondeu ${resposta.status}`);
      bella.logger.error("job falhou", { jobId: job.id, status: resposta.status });
    } else {
      bella.logger.info(`job ${status}`, { jobId: job.id, status: resposta.status });
    }
  });
}

for (const [i, job] of jobs.entries()) {
  fila.set(jobs.length - i);
  await processar(job);
}
fila.set(0);

bella.logger.info("todos os jobs processados", { total: TOTAL });
await bella.shutdown();
