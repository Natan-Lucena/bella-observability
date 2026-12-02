import { createBella, redact } from "@bella-observability/core";
import { bellaMiddleware } from "@bella-observability/core/hono";
import { serve } from "@hono/node-server";
import { Hono } from "hono";

import { avaliacoes } from "./avaliacoes.js";

/**
 * Avaliações de produtos instrumentadas com a Bella, no Hono. A configuração vem do ambiente:
 * BELLA_API_KEY e BELLA_ENDPOINT para enviar ao Viewer (sem elas, só aparece no console).
 */
const bella = createBella({
  service: "avaliacoes-api",
  version: "1.0.0",
  processors: [redact()],
  // Na demo, as métricas vão a cada 2 s (o padrão é 10 s) para aparecerem logo no Viewer.
  metricsIntervalMs: 2000,
});

const app = new Hono();

// Middleware do adapter Hono: span por requisição, rota, status, duração e um log. Antes das rotas.
app.use(bellaMiddleware());

app.get("/health", (c) => c.json({ status: "ok" }));

// Sub-app montado com parâmetro: no Viewer, /produtos/:produtoId/avaliacoes é uma rota só.
app.route("/produtos/:produtoId", avaliacoes);

app.get("/erro", () => {
  throw new Error("falha simulada no servidor");
});

const port = Number(process.env.PORT ?? 4002);
const server = serve({ fetch: app.fetch, port }, () => {
  bella.logger.info(`avaliacoes-api ouvindo em http://localhost:${port}`);
});

const parar = () => server.close(() => void bella.shutdown());
process.on("SIGINT", parar);
process.on("SIGTERM", parar);
