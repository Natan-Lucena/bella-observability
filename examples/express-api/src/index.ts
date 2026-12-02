import { createBella, redact } from "@bella-observability/core";
import { bellaErrorHandler, bellaMiddleware } from "@bella-observability/core/express";
import { pgPlugin } from "@bella-observability/core/pg";
import express, { type ErrorRequestHandler } from "express";

import { pool } from "./db.js";
import { EstoqueInsuficienteError, PedidoService } from "./pedidos.js";

/**
 * Loja fake instrumentada com a Bella. A configuração vem do ambiente:
 * BELLA_API_KEY e BELLA_ENDPOINT para enviar ao Viewer (sem elas, só aparece no console).
 */
const bella = createBella({
  service: "loja-api",
  version: "1.0.0",
  // Senhas, tokens e CPFs nunca saem da aplicação.
  processors: [redact()],
  // Na demo, as métricas vão a cada 2 s (o padrão é 10 s) para aparecerem logo no Viewer.
  metricsIntervalMs: 2000,
});
// Plugin: um span por consulta ao Postgres, desfeito no shutdown.
bella.use(pgPlugin(pool));

const pedidos = new PedidoService();
const app = express();
app.use(express.json());
app.use(bellaMiddleware());

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.get("/produtos", async (_req, res) => {
  res.json(await pedidos.listarProdutos());
});

app.post("/pedidos", async (req, res) => {
  const { produtoId, quantidade } = req.body as { produtoId: number; quantidade: number };
  try {
    res.status(201).json(await pedidos.criar(produtoId, quantidade));
  } catch (error) {
    if (!(error instanceof EstoqueInsuficienteError)) throw error;
    res.status(409).json({ erro: error.message });
  }
});

app.post("/login", (req, res) => {
  // O corpo inteiro vai para o log, mas o redact() mascara a senha e o CPF.
  bella.logger.info("tentativa de login", { body: req.body as Record<string, unknown> });
  res.json({ token: "token-fake" });
});

app.get("/erro", () => {
  throw new Error("falha simulada no servidor");
});

app.use(bellaErrorHandler());
const responderErro: ErrorRequestHandler = (error: Error, _req, res, _next) => {
  bella.logger.error("erro não tratado", { erro: error });
  res.status(500).json({ erro: "erro interno" });
};
app.use(responderErro);

const port = Number(process.env.PORT ?? 4000);
const server = app.listen(port, () => {
  bella.logger.info(`loja-api ouvindo em http://localhost:${port}`);
});

const parar = () => server.close(() => void bella.shutdown());
process.on("SIGINT", parar);
process.on("SIGTERM", parar);
