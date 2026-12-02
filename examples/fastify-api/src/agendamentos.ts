import { getBella } from "@bella-observability/core";
import type { FastifyPluginAsync } from "fastify";

interface Agendamento {
  id: number;
  lojaId: string;
  cachorro: string;
  servico: Servico;
  horario: string;
}

type Servico = "banho" | "tosa" | "banho-e-tosa";

const DURACAO_MIN: Record<Servico, number> = { banho: 40, tosa: 60, "banho-e-tosa": 90 };
const VAGAS_POR_LOJA = 3;

const agendamentos: Agendamento[] = [];
const espera = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Regra de negócio com a API funcional: `bella.trace` abre um span filho do span da requisição
 * (criado pelo `bellaFastify`), sem passar contexto à mão.
 */
async function reservarHorario(lojaId: string, servico: Servico): Promise<string | undefined> {
  const bella = getBella()!;
  return bella.trace("agenda.reservar-horario", { attributes: { lojaId, servico } }, async () => {
    await espera(10 + Math.random() * 20); // "consulta" à agenda da loja
    const ocupadas = agendamentos.filter((a) => a.lojaId === lojaId).length;
    if (ocupadas >= VAGAS_POR_LOJA) return undefined;
    const inicio = new Date(Date.UTC(2026, 11, 2, 12 + ocupadas, 0));
    return inicio.toISOString();
  });
}

interface Params {
  lojaId: string;
}

/** Rotas de uma loja, registradas com o prefixo `/lojas/:lojaId`. */
export const agendamentosRoutes: FastifyPluginAsync = async (app) => {
  app.get<{ Params: Params }>("/servicos", async () =>
    Object.entries(DURACAO_MIN).map(([servico, minutos]) => ({ servico, minutos })),
  );

  app.post<{ Params: Params; Body: { cachorro: string; servico: Servico; tutorCpf?: string } }>(
    "/agendamentos",
    async (req, reply) => {
      const bella = getBella()!;
      const { lojaId } = req.params;
      const { cachorro, servico } = req.body;
      // O corpo inteiro vai para o log, mas o redact() mascara o CPF do tutor.
      bella.logger.info("pedido de agendamento", { lojaId, body: req.body });

      if (!(servico in DURACAO_MIN)) {
        return reply.code(400).send({ erro: `serviço desconhecido: ${servico}` });
      }
      const horario = await reservarHorario(lojaId, servico);
      if (!horario) {
        bella.logger.warn("agenda lotada", { lojaId, vagas: VAGAS_POR_LOJA });
        bella.metrics.counter("agendamentos_recusados").add(1, { lojaId });
        return reply.code(409).send({ erro: "sem horários nesta loja" });
      }

      const agendamento = { id: agendamentos.length + 1, lojaId, cachorro, servico, horario };
      agendamentos.push(agendamento);
      bella.metrics.counter("agendamentos_criados").add(1, { servico });
      bella.metrics
        .histogram("agendamento_duracao_min", { unit: "min" })
        .record(DURACAO_MIN[servico], { servico });
      return reply.code(201).send(agendamento);
    },
  );

  app.get<{ Params: Params & { id: string } }>("/agendamentos/:id", async (req, reply) => {
    const agendamento = agendamentos.find(
      (a) => a.lojaId === req.params.lojaId && a.id === Number(req.params.id),
    );
    return agendamento ?? reply.code(404).send({ erro: "agendamento não encontrado" });
  });
};
