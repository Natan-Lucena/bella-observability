import Fastify from "fastify";
import { describe, expect, it } from "vitest";

import { bellaFastify, type BellaFastifyOptions } from "../src/fastify.js";
import { traceHeaders } from "../src/index.js";
import { testBella } from "./helpers.js";

/** Loja com as rotas de pedidos registradas num plugin com prefixo de parâmetro. */
async function loja(options: Omit<BellaFastifyOptions, "bella"> = {}) {
  const { bella, memory } = testBella();
  const app = Fastify();
  await app.register(bellaFastify({ bella, ...options }));
  app.get("/health", async () => ({ status: "ok" }));
  await app.register(
    async (pedidos) => {
      pedidos.get("/pedidos/:id", async () => {
        bella.logger.info("buscando pedido");
        return { ok: true };
      });
      pedidos.post("/pedidos", async (req) => {
        await new Promise((resolve) => setTimeout(resolve, 2));
        bella.logger.info("criando pedido", { itens: (req.body as { itens: number }).itens });
        return { id: 1 };
      });
    },
    { prefix: "/lojas/:lojaId" },
  );
  app.get("/erro", async () => {
    throw new Error("quebrou");
  });
  await app.ready();
  return { app, bella, memory };
}

describe("bellaFastify", () => {
  it("abre um span server por requisição, com a rota normalizada e o prefixo do register", async () => {
    const { app, bella, memory } = await loja();

    const res = await app.inject({ method: "GET", url: "/lojas/7/pedidos/42?detalhes=1" });
    await app.inject({ method: "GET", url: "/lojas/8/pedidos/43" });
    await bella.flush();

    const [span] = memory.spans;
    expect(res.statusCode).toBe(200);
    expect(res.headers["x-bella-trace-id"]).toBe(span!.traceId);
    expect(memory.spans.map((s) => s.name)).toEqual([
      "GET /lojas/:lojaId/pedidos/:id",
      "GET /lojas/:lojaId/pedidos/:id",
    ]);
    expect(span).toMatchObject({ kind: "server", status: { code: "ok" } });
    expect(span!.attributes).toMatchObject({
      "http.method": "GET",
      "http.target": "/lojas/7/pedidos/42?detalhes=1",
      "http.route": "/lojas/:lojaId/pedidos/:id",
      "http.status_code": 200,
    });
    expect(
      memory.metrics.find((m) => m.name === "http_server_duration_ms")?.attributes,
    ).toMatchObject({ method: "GET", route: "/lojas/:lojaId/pedidos/:id", status: 200 });
  });

  it("logs do handler ficam ligados ao span, inclusive depois de ler o corpo", async () => {
    const { app, bella, memory } = await loja();

    await app.inject({ method: "POST", url: "/lojas/1/pedidos", payload: { itens: 3 } });
    await bella.flush();

    const span = memory.spans[0]!;
    const log = memory.logs.find((l) => l.message === "criando pedido");
    expect(log).toMatchObject({ traceId: span.traceId, spanId: span.spanId });
    expect(memory.logs.at(-1)?.message).toMatch(/^POST \/lojas\/1\/pedidos 200 \d+ms$/);
  });

  it("continua o trace de quem chamou", async () => {
    const { app, bella, memory } = await loja();

    await bella.trace("worker", async (worker) => {
      await app.inject({ method: "GET", url: "/lojas/1/pedidos/2", headers: traceHeaders(worker) });
    });
    await bella.flush();

    const worker = memory.spans.find((s) => s.name === "worker")!;
    const server = memory.spans.find((s) => s.kind === "server")!;
    expect(server).toMatchObject({ traceId: worker.traceId, parentSpanId: worker.spanId });
  });

  it("registra a exceção do handler e trata 404 como sem rota", async () => {
    const { app, bella, memory } = await loja();

    await app.inject({ method: "GET", url: "/erro" });
    await app.inject({ method: "GET", url: "/produtos/42" });
    await bella.flush();

    const [erro, naoAchou] = memory.spans;
    expect(erro).toMatchObject({
      name: "GET /erro",
      status: { code: "error", message: "quebrou" },
    });
    expect(erro!.attributes).toMatchObject({ "http.status_code": 500 });
    expect(naoAchou).toMatchObject({ name: "GET /produtos/:id", status: { code: "ok" } });
    expect(
      memory.metrics.filter((m) => m.name === "http_server_duration_ms").map((m) => m.attributes),
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ route: "/erro", status: 500 }),
        expect.objectContaining({ route: "(sem rota)", status: 404 }),
      ]),
    );
    expect(memory.logs.map((l) => l.level)).toEqual(["error", "warn"]);
  });

  it("ignora o healthcheck e aceita as mesmas opções do Express", async () => {
    const { app, bella, memory } = await loja({ normalizeRoute: false, logRequests: false });

    await app.inject({ method: "GET", url: "/health" });
    await app.inject({ method: "GET", url: "/nada/7" });
    await bella.flush();

    expect(memory.spans.map((s) => s.name)).toEqual(["GET /nada/7"]);
    expect(memory.logs).toHaveLength(0);
  });

  it("sem Bella configurada, a aplicação funciona normalmente", async () => {
    const app = Fastify();
    await app.register(bellaFastify());
    app.get("/ok", async () => ({ ok: true }));

    const res = await app.inject({ method: "GET", url: "/ok" });
    expect(res.json()).toEqual({ ok: true });
    expect(res.headers["x-bella-trace-id"]).toBeUndefined();
  });
});
