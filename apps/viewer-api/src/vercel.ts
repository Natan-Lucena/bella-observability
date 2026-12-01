import { waitUntil } from "@vercel/functions";
import express, { type Express } from "express";

import { createApp } from "./app.js";
import { createDb } from "./db/client.js";
import { loadEnv } from "./env.js";
import { setupObservability } from "./observability.js";

/**
 * Ponto de entrada na Vercel: a aplicação Express exportada como função serverless.
 * A conexão com o Postgres é criada uma vez por instância e reaproveitada entre requisições.
 */
const env = loadEnv();
const bella = setupObservability();
const { db } = createDb(env.DATABASE_URL);

const api = createApp({
  db,
  jwtSecret: env.JWT_SECRET,
  cronSecret: env.CRON_SECRET,
  ingestRateLimit: env.INGEST_RATE_LIMIT,
});

const app: Express = express();
if (bella) {
  // A instância serverless congela depois da resposta: o envio dos eventos da requisição (e das
  // métricas agregadas) vai para o `waitUntil`, que mantém a função viva até ele terminar, sem
  // atrasar a resposta. Os lotes que a própria API envia (silenciados) não disparam outro envio.
  app.use((_req, res, next) => {
    res.once("finish", () => {
      if (res.locals.bellaQuiet === true) return;
      // setImmediate: deixa o middleware da Bella fechar o span da requisição antes do envio.
      waitUntil(new Promise((resolve) => setImmediate(resolve)).then(() => bella.flush()));
    });
    next();
  });
}
app.use(api);

export default app;
