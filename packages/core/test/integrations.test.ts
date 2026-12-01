import type { AddressInfo } from "node:net";

import express from "express";
import { describe, expect, it } from "vitest";

import { bellaErrorHandler, bellaMiddleware } from "../src/express.js";
import { Counted, instrumentFetch, Timed, Traced } from "../src/index.js";
import { testBella } from "./helpers.js";

describe("decorators", () => {
  it("@Traced, @Timed e @Counted envolvem o método e usam a instância informada", async () => {
    const { bella, memory } = testBella();

    class PedidoService {
      @Traced({ bella })
      @Timed(undefined, { bella })
      @Counted("pedidos_criados", { bella })
      async criar(itens: number) {
        return { id: 1, itens };
      }
    }

    await expect(new PedidoService().criar(3)).resolves.toEqual({ id: 1, itens: 3 });
    await bella.flush();

    expect(memory.spans.map((s) => s.name)).toEqual(["PedidoService.criar"]);
    expect(memory.metrics.map((m) => m.name).sort()).toEqual([
      "PedidoService.criar.duration_ms",
      "pedidos_criados",
    ]);
  });

  it("sem Bella configurada, o método roda normalmente", () => {
    class Calc {
      @Traced()
      soma(a: number, b: number) {
        return a + b;
      }
    }
    expect(new Calc().soma(1, 2)).toBe(3);
  });
});

describe("express + fetch: propagação entre serviços", () => {
  it("o span do servidor continua o trace do cliente e erros 500 são registrados", async () => {
    const { bella, memory } = testBella();
    const app = express();
    app.use(bellaMiddleware({ bella }));
    // Num Router: a rota no span precisa manter o prefixo de montagem (/pedidos).
    const pedidos = express.Router();
    pedidos.get("/:id", (_req, res) => {
      bella.logger.info("buscando pedido");
      res.json({ ok: true });
    });
    app.use("/pedidos", pedidos);
    // Erro dentro de um Router: o next(err) sai dele e o Express restaura o baseUrl.
    const erros = express.Router();
    erros.get("/", () => {
      throw new Error("quebrou");
    });
    app.use("/erro", erros);
    app.use(bellaErrorHandler());

    const server = app.listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const http = instrumentFetch(fetch, { bella });

    try {
      await bella.trace("worker", async () => {
        await http(`${base}/pedidos/42`);
        await http(`${base}/erro`);
      });
    } finally {
      server.close();
    }

    const byName = Object.fromEntries(memory.spans.map((s) => [s.name, s]));
    const worker = byName.worker!;
    const client = byName[`GET 127.0.0.1:${new URL(base).port}/pedidos/42`]!;
    const server200 = byName["GET /pedidos/:id"]!;
    const server500 = byName["GET /erro"]!;

    expect(client.parentSpanId).toBe(worker.spanId);
    expect(server200).toMatchObject({ traceId: worker.traceId, parentSpanId: client.spanId });
    expect(server200.attributes).toMatchObject({ "http.status_code": 200 });
    expect(server500.status).toEqual({ code: "error", message: "quebrou" });
    expect(memory.logs.find((l) => l.message === "buscando pedido")?.spanId).toBe(server200.spanId);
  });
});
