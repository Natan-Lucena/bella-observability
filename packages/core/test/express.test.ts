import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";

import {
  bellaErrorHandler,
  bellaMiddleware,
  type BellaMiddlewareOptions,
  normalizeRoute,
} from "../src/express.js";
import { testBella } from "./helpers.js";

/** Loja com um Router de pedidos montado num caminho com parâmetro, como na Viewer API. */
function lojaApp(options: Omit<BellaMiddlewareOptions, "bella"> = {}) {
  const { bella, memory } = testBella();
  const app = express();
  app.use(bellaMiddleware({ bella, logRequests: false, ...options }));
  const pedidos = express.Router({ mergeParams: true });
  pedidos.get("/pedidos/:id", (_req, res) => {
    res.json({ ok: true });
  });
  app.use("/lojas/:lojaId", pedidos);
  return { app, bella, memory };
}

async function routesOf(options: Omit<BellaMiddlewareOptions, "bella"> = {}) {
  const { app, bella, memory } = lojaApp(options);
  await request(app).get("/lojas/7/pedidos/42").expect(200);
  await request(app).get("/lojas/8/pedidos/43").expect(200);
  await request(app).get("/produtos/d3b07384-d9a0-4c9b-8f3e-1a2b3c4d5e6f").expect(404);
  await bella.flush();
  return {
    spans: memory.spans.map((s) => s.name),
    httpRoutes: memory.spans.map((s) => s.attributes?.["http.route"]),
    metricRoutes: [
      ...new Set(
        memory.metrics
          .filter((m) => m.name === "http_server_duration_ms")
          .map((m) => m.attributes?.route),
      ),
    ],
  };
}

describe("normalizeRoute", () => {
  it("troca segmentos numéricos e UUIDs por :id e mantém o resto", () => {
    expect(normalizeRoute("/lojas/7/pedidos/:id")).toBe("/lojas/:id/pedidos/:id");
    expect(normalizeRoute("/api/projects/D3B07384-D9A0-4C9B-8F3E-1A2B3C4D5E6F/logs")).toBe(
      "/api/projects/:id/logs",
    );
    expect(normalizeRoute("/v1/ingest")).toBe("/v1/ingest");
    expect(normalizeRoute("/pedidos/42abc")).toBe("/pedidos/42abc");
    expect(normalizeRoute("/")).toBe("/");
  });
});

describe("bellaMiddleware: normalização de rotas", () => {
  it("por padrão, IDs diferentes no prefixo de montagem viram uma rota só", async () => {
    const { spans, httpRoutes, metricRoutes } = await routesOf();

    expect(spans).toEqual([
      "GET /lojas/:id/pedidos/:id",
      "GET /lojas/:id/pedidos/:id",
      "GET /produtos/:id",
    ]);
    expect(httpRoutes).toEqual([
      "/lojas/:id/pedidos/:id",
      "/lojas/:id/pedidos/:id",
      "/produtos/:id",
    ]);
    expect(metricRoutes).toEqual(["/lojas/:id/pedidos/:id", "(sem rota)"]);
  });

  it("com normalizeRoute: false, usa a rota como o Express entrega", async () => {
    const { spans, metricRoutes } = await routesOf({ normalizeRoute: false });

    expect(spans).toEqual([
      "GET /lojas/7/pedidos/:id",
      "GET /lojas/8/pedidos/:id",
      "GET /produtos/d3b07384-d9a0-4c9b-8f3e-1a2b3c4d5e6f",
    ]);
    expect(metricRoutes).toEqual(["/lojas/7/pedidos/:id", "/lojas/8/pedidos/:id", "(sem rota)"]);
  });

  it("aceita uma normalização própria", async () => {
    const { spans } = await routesOf({
      normalizeRoute: (route) => route.replace(/^\/lojas\/[^/]+/, "/lojas/:lojaId"),
    });

    expect(spans[0]).toBe("GET /lojas/:lojaId/pedidos/:id");
  });

  it("se a normalização própria falhar, usa a rota original e avisa sem derrubar a aplicação", async () => {
    const errors: unknown[] = [];
    const { bella, memory } = testBella({ onError: (error) => errors.push(error) });
    const app = express();
    app.use(
      bellaMiddleware({
        bella,
        logRequests: false,
        normalizeRoute: () => {
          throw new Error("normalização quebrada");
        },
      }),
    );
    app.get("/pedidos/:id", (_req, res) => {
      res.json({ ok: true });
    });

    await request(app).get("/pedidos/42").expect(200);
    await bella.flush();

    expect(memory.spans.map((s) => s.name)).toEqual(["GET /pedidos/:id"]);
    expect(errors).toHaveLength(2);
    expect(errors[0]).toMatchObject({ context: "express:normalizeRoute" });
  });
});

describe("bellaMiddleware: requisições sem span", () => {
  it("o healthcheck passa sem span, mesmo quando dá erro", async () => {
    const { bella, memory } = testBella();
    const app = express();
    app.use(bellaMiddleware({ bella, logRequests: false }));
    app.get("/health", () => {
      throw new Error("banco fora");
    });
    app.use(bellaErrorHandler());

    await request(app).get("/health").expect(500);
    await bella.flush();

    expect(memory.spans).toHaveLength(0);
  });

  it("sem Bella configurada, a aplicação funciona e a resposta sai sem o header do trace", async () => {
    const app = express();
    app.use(bellaMiddleware());
    app.get("/ok", (_req, res) => {
      res.json({ ok: true });
    });

    const res = await request(app).get("/ok").expect(200);
    expect(res.body).toEqual({ ok: true });
    expect(res.headers["x-bella-trace-id"]).toBeUndefined();
  });
});
