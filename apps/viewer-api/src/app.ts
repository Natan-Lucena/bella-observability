import { INGEST_PATH } from "@bella-observability/protocol/constants";
import express, { type Express } from "express";

import { JwtService } from "./auth/jwt.js";
import type { Db } from "./db/client.js";
import { authRouter, requireAuth } from "./http/auth.js";
import { cronRouter } from "./http/cron.js";
import { ApiError, errorHandler } from "./http/errors.js";
import { ingestRouter } from "./http/ingest.js";
import { projectsRouter } from "./http/projects.js";
import { queriesRouter } from "./http/queries.js";
import { DEFAULT_INGEST_RATE_LIMIT } from "./http/rate-limit.js";
import { observabilityErrorHandler, observabilityMiddleware } from "./observability.js";

/** Dependências da aplicação (injetadas para permitir testar com PGlite). */
export interface AppDeps {
  db: Db;
  /** Segredo dos JWT do painel. */
  jwtSecret: string;
  /** Segredo da Vercel Cron. Sem ele, a rota de limpeza fica desligada. */
  cronSecret?: string | undefined;
  /** Requisições de ingestão por minuto, por projeto. Padrão: 600. */
  ingestRateLimit?: number | undefined;
  /** Relógio (para testar a retenção). */
  now?: () => Date;
}

/** Limite do corpo: um pouco acima do `MAX_BATCH_BYTES` da lib, abaixo do limite da Vercel. */
const BODY_LIMIT = "4.5mb";

/** Monta a aplicação Express. Separada do `server.ts` para rodar local, em testes e na Vercel. */
export function createApp({
  db,
  jwtSecret,
  cronSecret,
  ingestRateLimit = DEFAULT_INGEST_RATE_LIMIT,
  now = () => new Date(),
}: AppDeps): Express {
  const jwt = new JwtService(jwtSecret);
  const app = express();
  app.disable("x-powered-by");
  // A própria API observada pela Bella (só liga com BELLA_API_KEY e BELLA_ENDPOINT).
  app.use(observabilityMiddleware());
  app.use(express.json({ limit: BODY_LIMIT }));

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  // Lib → Viewer (API key)
  app.use(INGEST_PATH, ingestRouter(db, { rateLimit: ingestRateLimit, now }));

  // Painel (JWT)
  app.use("/api/auth", authRouter(db, jwt));
  app.use("/api/projects", requireAuth(jwt), projectsRouter(db));
  app.use("/api/projects/:projectId", requireAuth(jwt), queriesRouter(db));

  // Vercel Cron (CRON_SECRET)
  app.use("/api/cron", cronRouter(db, cronSecret, now));

  app.use((_req, _res, next) => next(new ApiError("not_found", "rota não encontrada")));
  app.use(observabilityErrorHandler());
  app.use(errorHandler);
  return app;
}
