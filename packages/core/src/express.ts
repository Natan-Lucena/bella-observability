/**
 * @packageDocumentation
 * Adapter Express da Bella-Observability: `@bella-observability/core/express`.
 *
 * @example
 * import { bellaMiddleware, bellaErrorHandler } from "@bella-observability/core/express";
 *
 * app.use(bellaMiddleware());
 * // ...rotas...
 * app.use(bellaErrorHandler());
 */
import { TRACE_ID_HEADER } from "@bella-observability/protocol/constants";
import type { ErrorRequestHandler, Request, RequestHandler } from "express";

import {
  type HttpServerOptions,
  httpServerInstrumentation,
  type ServerRequest,
} from "./http-server.js";
import { activeSpan } from "./tracing.js";

export { normalizeRoute } from "./http-server.js";

/** Opções de {@link bellaMiddleware}. */
export type BellaMiddlewareOptions = HttpServerOptions;

/**
 * Guarda o `req.baseUrl` do momento em que a rota casa. O Express restaura o `baseUrl` ao sair de
 * cada `Router`; lido só no fim da resposta, ele perderia o prefixo (`/login` em vez de
 * `/api/auth/login`).
 */
function captureRouteBase(req: Request): () => string | undefined {
  let route: unknown = req.route;
  let base: string | undefined;
  Object.defineProperty(req, "route", {
    configurable: true,
    enumerable: true,
    get: () => route,
    set(value: unknown) {
      route = value;
      base = req.baseUrl;
    },
  });
  return () => base;
}

/** Rota "modelo" da requisição (ex.: `/pedidos/:id`), para agrupar as URLs parecidas. */
function routeOf(req: Request, base: string | undefined): string | undefined {
  const path = (req.route as { path?: unknown } | undefined)?.path;
  if (typeof path !== "string") return undefined;
  const prefix = base ?? req.baseUrl ?? "";
  // Rota "/" de um Router montado em /pedidos: /pedidos, e não /pedidos/
  return prefix && path === "/" ? prefix : `${prefix}${path}`;
}

/**
 * Middleware que abre um span `server` por requisição.
 *
 * - continua o trace de quem chamou, se vierem os headers `x-bella-trace-id` e `x-bella-parent-span-id`
 * - tudo o que rodar dentro da requisição (spans, logs) fica ligado a esse span
 * - no fim: status HTTP, rota, histogram `http_server_duration_ms` e um log por requisição
 * - devolve `x-bella-trace-id` na resposta, para achar o trace no Viewer
 */
export function bellaMiddleware(options: BellaMiddlewareOptions = {}): RequestHandler {
  const instrumentation = httpServerInstrumentation("express", options);

  return (req, res, next) => {
    const request = instrumentation.start({
      method: req.method,
      path: req.path,
      target: req.originalUrl,
      headers: req.headers,
    });
    if (!request) {
      next();
      return;
    }

    const routeBase = captureRouteBase(req);
    res.setHeader(TRACE_ID_HEADER, request.span.traceId);
    res.locals.bellaRequest = request;
    res.once("finish", () => {
      request.finish({ status: res.statusCode, route: routeOf(req, routeBase()) });
    });
    request.run(() => next());
  };
}

/**
 * Registra no span da requisição a exceção que chegou ao tratamento de erros do Express e repassa
 * o erro adiante, sem alterá-lo. Coloque depois das rotas.
 */
export function bellaErrorHandler(): ErrorRequestHandler {
  return (error: unknown, _req, res, next) => {
    const request = res.locals.bellaRequest as ServerRequest | undefined;
    if (request) request.recordException(error);
    else activeSpan()?.recordException(error);
    next(error);
  };
}
