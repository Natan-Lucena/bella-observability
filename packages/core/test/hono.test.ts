import { Hono } from "hono";
import { describe, expect, it } from "vitest";

import { bellaMiddleware, type BellaMiddlewareOptions } from "../src/hono.js";
import { traceHeaders } from "../src/index.js";
import { testBella } from "./helpers.js";

/** Loja com as rotas de pedidos num sub-app montado num caminho com parâmetro. */
function loja(options: Omit<BellaMiddlewareOptions, "bella"> = {}) {
  const { bella, memory } = testBella();
  const app = new Hono();
  app.use(bellaMiddleware({ bella, ...options }));
  app.get("/health", (c) => c.json({ status: "ok" }));

  const pedidos = new Hono();
  pedidos.get("/pedidos/:id", (c) => {
    bella.logger.info("buscando pedido");
    return c.json({ ok: true });
  });
  pedidos.post("/pedidos", async (c) => {
    const { itens } = await c.req.json<{ itens: number }>();
    await new Promise((resolve) => setTimeout(resolve, 2));
    bella.logger.info("criando pedido", { itens });
    return c.json({ id: 1 }, 201);
  });
  app.route("/lojas/:lojaId", pedidos);

  app.get("/erro", () => {
    throw new Error("quebrou");
  });
  // Resposta montada à mão, com headers imutáveis: o header do trace ainda precisa entrar.
  app.get("/proxy", () => Response.redirect("http://localhost/lojas/1/pedidos/1", 302));
  return { app, bella, memory };
}

describe("bellaMiddleware (Hono)", () => {
  it("abre um span server por requisição, com a rota do app.route() normalizada", async () => {
    const { app, bella, memory } = loja();

    const res = await app.request("/lojas/7/pedidos/42?detalhes=1");
    await app.request("/lojas/8/pedidos/43");
    await bella.flush();

    const [span] = memory.spans;
    expect(res.status).toBe(200);
    expect(res.headers.get("x-bella-trace-id")).toBe(span!.traceId);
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

  it("logs dos handlers ficam ligados ao span, inclusive depois de ler o corpo", async () => {
    const { app, bella, memory } = loja();

    await app.request("/lojas/1/pedidos", { method: "POST", body: JSON.stringify({ itens: 3 }) });
    await bella.flush();

    const span = memory.spans[0]!;
    expect(memory.logs.find((l) => l.message === "criando pedido")).toMatchObject({
      traceId: span.traceId,
      spanId: span.spanId,
    });
    expect(memory.logs.at(-1)?.message).toMatch(/^POST \/lojas\/1\/pedidos 201 \d+ms$/);
  });

  it("continua o trace de quem chamou", async () => {
    const { app, bella, memory } = loja();

    await bella.trace("worker", async (worker) => {
      await app.request("/lojas/1/pedidos/2", { headers: traceHeaders(worker) });
    });
    await bella.flush();

    const worker = memory.spans.find((s) => s.name === "worker")!;
    const server = memory.spans.find((s) => s.kind === "server")!;
    expect(server).toMatchObject({ traceId: worker.traceId, parentSpanId: worker.spanId });
  });

  it("registra a exceção do handler e trata 404 como sem rota", async () => {
    const { app, bella, memory } = loja();

    expect((await app.request("/erro")).status).toBe(500);
    expect((await app.request("/produtos/42")).status).toBe(404);
    await bella.flush();

    const [erro, naoAchou] = memory.spans;
    expect(erro).toMatchObject({
      name: "GET /erro",
      status: { code: "error", message: "quebrou" },
    });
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

  it("põe o header do trace até numa resposta com headers imutáveis", async () => {
    const { app, bella, memory } = loja();

    const res = await app.request("/proxy");
    await bella.flush();

    expect(res.status).toBe(302);
    expect(res.headers.get("x-bella-trace-id")).toBe(memory.spans[0]!.traceId);
  });

  it("ignora o healthcheck e aceita as mesmas opções do Express", async () => {
    const { app, bella, memory } = loja({ normalizeRoute: false, logRequests: false });

    await app.request("/health");
    await app.request("/nada/7");
    await bella.flush();

    expect(memory.spans.map((s) => s.name)).toEqual(["GET /nada/7"]);
    expect(memory.logs).toHaveLength(0);
  });

  it("um erro que o Hono não trata fecha o span e chega intacto a quem chamou", async () => {
    const { bella, memory } = testBella();
    const app = new Hono();
    app.use(bellaMiddleware({ bella }));
    // Um onError que relança: o erro escapa do Hono em vez de virar uma resposta 500.
    app.onError((error) => {
      throw error;
    });
    app.get("/falha", () => {
      throw new Error("sem tratamento");
    });

    await expect(app.request("/falha")).rejects.toThrow("sem tratamento");
    await bella.flush();

    expect(memory.spans[0]).toMatchObject({ status: { code: "error", message: "sem tratamento" } });
  });

  it("sem Bella configurada, a aplicação funciona normalmente", async () => {
    const app = new Hono();
    app.use(bellaMiddleware());
    app.get("/ok", (c) => c.json({ ok: true }));

    const res = await app.request("/ok");
    expect(await res.json()).toEqual({ ok: true });
    expect(res.headers.get("x-bella-trace-id")).toBeNull();
  });
});
