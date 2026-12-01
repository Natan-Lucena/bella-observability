import { INGEST_PATH } from "@bella-observability/protocol/constants";
import express, { type Express } from "express";

import type { Db } from "./db/client.js";
import { errorHandler } from "./http/errors.js";
import { ingestRouter } from "./http/ingest.js";
import { logsRouter } from "./http/logs.js";

/** Dependências da aplicação (injetadas para permitir testar com PGlite). */
export interface AppDeps {
  db: Db;
}

/** Limite do corpo: um pouco acima do `MAX_BATCH_BYTES` da lib, abaixo do limite da Vercel. */
const BODY_LIMIT = "4.5mb";

/** Monta a aplicação Express. Separada do `server.ts` para rodar local, em testes e na Vercel. */
export function createApp({ db }: AppDeps): Express {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: BODY_LIMIT }));

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });
  app.use(INGEST_PATH, ingestRouter(db));
  app.use("/api/projects/:projectId/logs", logsRouter(db));

  app.use((_req, res) => {
    res.status(404).json({ error: { code: "not_found", message: "rota não encontrada" } });
  });
  app.use(errorHandler);

  return app;
}
