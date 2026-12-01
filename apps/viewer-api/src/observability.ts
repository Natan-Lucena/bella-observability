import { AsyncLocalStorage } from "node:async_hooks";

import {
  type Bella,
  createBella,
  getBella,
  type Processor,
  redact,
} from "@bella-observability/core";
import { bellaErrorHandler, bellaMiddleware } from "@bella-observability/core/express";
import { INGEST_PATH } from "@bella-observability/protocol/constants";
import type { ErrorRequestHandler, RequestHandler } from "express";
import type pg from "pg";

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

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const withoutIds = (text: string) => text.replace(UUID, ":id");

/**
 * Processor próprio (exemplo de extensão da lib): troca os UUIDs das rotas por `:id`. O Router de
 * consultas é montado em `/api/projects/:projectId`, e o Express só conhece o valor do parâmetro
 * de montagem; sem isso, cada projeto viraria uma rota diferente nos spans e métricas.
 */
export const normalizeIds: Processor = {
  name: "normalize-ids",
  process(event) {
    if (event.kind === "span") {
      const { record } = event;
      const route = record.attributes?.["http.route"];
      return {
        kind: "span",
        record: {
          ...record,
          name: withoutIds(record.name),
          ...(typeof route === "string" && {
            attributes: { ...record.attributes, "http.route": withoutIds(route) },
          }),
        },
      };
    }
    if (event.kind === "metric") {
      const route = event.record.attributes?.route;
      if (typeof route !== "string") return event;
      return {
        kind: "metric",
        record: {
          ...event.record,
          attributes: { ...event.record.attributes, route: withoutIds(route) },
        },
      };
    }
    return event;
  },
};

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
    processors: [redact(), normalizeIds],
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

/** Comando SQL e tabela principal, para dar nome aos spans do banco (ex.: `SELECT logs`). */
function describeQuery(text: string): { operation: string; table: string | undefined } {
  const operation = /^\s*(\w+)/.exec(text)?.[1]?.toUpperCase() ?? "QUERY";
  const table = /\b(?:from|into|update)\s+"?(\w+)"?/i.exec(text)?.[1];
  return { operation, table };
}

/**
 * Cria um span `client` para cada consulta ao Postgres. Os spans ficam aninhados no span da
 * requisição, formando o trace ponta a ponta.
 *
 * O Drizzle usa `pool.query` nas consultas avulsas e `client.query` dentro de transações; os dois
 * são instrumentados. O `pool.query` chama o `client.query` na forma com callback, que fica sem
 * span, então nada sai duplicado.
 */
export function instrumentPool(pool: pg.Pool): void {
  wrapQuery(pool);
  pool.on("connect", (client) => wrapQuery(client));
}

function wrapQuery(target: { query: unknown }): void {
  const original = (target.query as (...args: unknown[]) => unknown).bind(target);
  target.query = (...args: unknown[]) => {
    const bella = observer();
    // Forma com callback: segue sem span (ver acima).
    if (!bella || typeof args[args.length - 1] === "function") return original(...args);
    const first = args[0];
    const text =
      typeof first === "string" ? first : ((first as { text?: string } | null)?.text ?? "");
    const { operation, table } = describeQuery(text);
    return bella.trace(
      table ? `${operation} ${table}` : operation,
      {
        kind: "client",
        attributes: {
          "db.system": "postgresql",
          "db.operation": operation,
          ...(table && { "db.table": table }),
          "db.statement": text.length > 500 ? `${text.slice(0, 500)}…` : text,
        },
      },
      () => original(...args) as Promise<unknown>,
    );
  };
}
