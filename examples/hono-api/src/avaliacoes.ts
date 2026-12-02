import { getBella } from "@bella-observability/core";
import { Hono } from "hono";

interface Avaliacao {
  id: number;
  produtoId: number;
  nota: number;
  comentario: string;
}

const avaliacoesSalvas: Avaliacao[] = [
  { id: 1, produtoId: 1, nota: 5, comentario: "A Bella amou a ração" },
  { id: 2, produtoId: 2, nota: 4, comentario: "Coleira bonita, mas um pouco larga" },
];

const PALAVRAS_PROIBIDAS = ["spam", "golpe"];
const espera = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Moderação do comentário com a API funcional: `bella.trace` abre um span filho do span da
 * requisição (criado pelo `bellaMiddleware`), sem passar contexto à mão.
 */
function moderar(comentario: string): Promise<boolean> {
  return getBella()!.trace("avaliacoes.moderar", async (span) => {
    await espera(5 + Math.random() * 15); // "serviço" de moderação
    const bloqueada = PALAVRAS_PROIBIDAS.some((p) => comentario.toLowerCase().includes(p));
    span.setAttribute("moderacao.bloqueada", bloqueada);
    return !bloqueada;
  });
}

/** Rotas de avaliações de um produto, montadas em `/produtos/:produtoId`. */
export const avaliacoes = new Hono();

avaliacoes.get("/avaliacoes", (c) => {
  const produtoId = Number(c.req.param("produtoId"));
  const lista = avaliacoesSalvas.filter((a) => a.produtoId === produtoId);
  const media = lista.length ? lista.reduce((soma, a) => soma + a.nota, 0) / lista.length : null;
  return c.json({ produtoId, media, avaliacoes: lista });
});

avaliacoes.post("/avaliacoes", async (c) => {
  const bella = getBella()!;
  const produtoId = Number(c.req.param("produtoId"));
  const { nota, comentario = "" } = await c.req.json<{ nota: number; comentario?: string }>();

  if (!Number.isInteger(nota) || nota < 1 || nota > 5) {
    bella.logger.warn("nota inválida", { produtoId, nota });
    return c.json({ erro: "a nota vai de 1 a 5" }, 400);
  }
  if (!(await moderar(comentario))) {
    bella.metrics.counter("avaliacoes_bloqueadas").add(1);
    return c.json({ erro: "comentário bloqueado pela moderação" }, 422);
  }

  const avaliacao = { id: avaliacoesSalvas.length + 1, produtoId, nota, comentario };
  avaliacoesSalvas.push(avaliacao);
  bella.logger.info("avaliação criada", { produtoId, nota });
  bella.metrics.histogram("avaliacao_nota").record(nota, { produtoId });
  return c.json(avaliacao, 201);
});
