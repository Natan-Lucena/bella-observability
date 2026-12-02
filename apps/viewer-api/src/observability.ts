import { AsyncLocalStorage } from "node:async_hooks";

import { type Bella, createBella, getBella, redact } from "@bella-observability/core";
import { bellaErrorHandler, bellaMiddleware } from "@bella-observability/core/express";
import { INGEST_PATH } from "@bella-observability/protocol/constants";
import type { ErrorRequestHandler, RequestHandler } from "express";

import { ApiError } from "./http/errors.js";

/**
 * A Viewer API observada pela própria Bella-Observability (dogfooding): os logs, traces e métricas
 * dela vão para um projeto do próprio Viewer.
 *
 * Liga só com `BELLA_API_KEY` e `BELLA_ENDPOINT` definidas. Sem elas (testes, dev local), nada é
 * instrumentado e a API funciona igual.
 */

/** Nome do serviço nos dados enviados. */
export const SERVICE_NAME = "bella-viewer-api";

/**
 * Marca o trabalho que **não** pode gerar eventos: a ingestão dos lotes enviados pela própria API.
 * Sem isso, cada envio geraria um span, que geraria outro envio, para sempre.
 */
const quiet = new AsyncLocalStorage<boolean>();

/** `true` se o código atual roda dentro de uma requisição silenciada. */
export function isQuiet(): boolean {
  return quiet.getStore() === true;
}

/** A instância da Bella, se a observabilidade estiver ligada e o contexto não for silenciado. */
export function observer(): Bella | undefined {
  return isQuiet() ? undefined : getBella();
}

/** Roda `fn` dentro de um span filho do atual; sem observabilidade, só roda `fn`. */
export function traced<T>(name: string, fn: () => T): T {
  const bella = observer();
  return bella ? bella.trace(name, () => fn()) : fn();
}

/** Cria a instância global da Bella, se as variáveis estiverem definidas. */
export function setupObservability(
  env: Record<string, string | undefined> = process.env,
): Bella | undefined {
  if (!env.BELLA_API_KEY || !env.BELLA_ENDPOINT) return undefined;
  return createBella({
    service: SERVICE_NAME,
    environment: env.VERCEL_ENV ?? env.NODE_ENV ?? "development",
    ...(env.VERCEL_GIT_COMMIT_SHA && { version: env.VERCEL_GIT_COMMIT_SHA.slice(0, 7) }),
    processors: [redact()],
    configFile: false,
  });
}

/**
 * Middleware de observabilidade da API: um span `server` por requisição (via `bellaMiddleware`),
 * exceto os lotes que a própria API envia para `/v1/ingest` com a key dela, que rodam silenciados.
 */
export function observabilityMiddleware(
  ownApiKey: string | undefined = process.env.BELLA_API_KEY,
): RequestHandler {
  // A normalização padrão do middleware troca os UUIDs por :id: o Router de consultas é montado em
  // /api/projects/:projectId, e sem ela cada projeto viraria uma rota diferente.
  const traced = bellaMiddleware({ ignorePaths: ["/health"] });
  const ownAuthorization = ownApiKey ? `Bearer ${ownApiKey}` : undefined;
  return (req, res, next) => {
    if (!getBella()) {
      next();
      return;
    }
    if (
      ownAuthorization &&
      req.path === INGEST_PATH &&
      req.get("authorization") === ownAuthorization
    ) {
      res.locals.bellaQuiet = true;
      quiet.run(true, next);
      return;
    }
    traced(req, res, next);
  };
}

/** Registra no span as exceções inesperadas. Erros esperados (`ApiError`, 4xx) não são exceção. */
export function observabilityErrorHandler(): ErrorRequestHandler {
  const record = bellaErrorHandler();
  return (error: unknown, req, res, next) => {
    if (error instanceof ApiError || !getBella()) {
      next(error);
      return;
    }
    record(error, req, res, next);
  };
}
