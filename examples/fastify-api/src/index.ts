import { createBella, redact } from "@bella-observability/core";
import { bellaFastify } from "@bella-observability/core/fastify";
import Fastify from "fastify";

import { agendamentosRoutes } from "./agendamentos.js";

/**
 * Agenda de banho e tosa instrumentada com a Bella, no Fastify. A configuração vem do ambiente:
 * BELLA_API_KEY e BELLA_ENDPOINT para enviar ao Viewer (sem elas, só aparece no console).
 */
const bella = createBella({
  service: "agenda-api",
  version: "1.0.0",
  processors: [redact()],
  // Na demo, as métricas vão a cada 2 s (o padrão é 10 s) para aparecerem logo no Viewer.
  metricsIntervalMs: 2000,
});

const app = Fastify();

// Plugin do adapter Fastify: span por requisição, rota, status, duração e um log. Antes das rotas.
await app.register(bellaFastify());

app.get("/health", async () => ({ status: "ok" }));

// Rotas de uma loja: no Viewer aparecem como /lojas/:lojaId/agendamentos/:id, uma rota só para
// todas as lojas e agendamentos.
await app.register(agendamentosRoutes, { prefix: "/lojas/:lojaId" });

app.get("/erro", async () => {
  throw new Error("falha simulada no servidor");
});

const port = Number(process.env.PORT ?? 4001);
await app.listen({ port, host: "0.0.0.0" });
bella.logger.info(`agenda-api ouvindo em http://localhost:${port}`);

const parar = async () => {
  await app.close();
  await bella.shutdown();
};
process.on("SIGINT", () => void parar());
process.on("SIGTERM", () => void parar());
