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

import { type Bella, getBella } from "./bella.js";
import { extractTraceContext } from "./propagation.js";
import { activeSpan, type Span } from "./tracing.js";

/** Opções de {@link bellaMiddleware}. */
export interface BellaMiddlewareOptions {
  /** Instância a usar. Padrão: a global. */
  bella?: Bella;
  /** Caminhos ignorados (ex.: healthcheck). Padrão: `["/health"]`. */
  ignorePaths?: string[];
  /** Escreve um log por requisição. Padrão: `true`. */
  logRequests?: boolean;
}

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
  const ignore = new Set(options.ignorePaths ?? ["/health"]);
  const logRequests = options.logRequests ?? true;

  return (req, res, next) => {
    const bella = options.bella ?? getBella();
    if (!bella || ignore.has(req.path)) {
      next();
      return;
    }

    const start = bella.clock.now().getTime();
    const routeBase = captureRouteBase(req);
    const parent = extractTraceContext(req.headers);
    const span = bella.tracer.startSpan(`${req.method} ${req.path}`, {
      kind: "server",
      ...(parent && { parent }),
      attributes: { "http.method": req.method, "http.target": req.originalUrl },
    });
    res.setHeader(TRACE_ID_HEADER, span.traceId);
    res.locals.bellaSpan = span;

    res.once("finish", () => {
      const route = routeOf(req, routeBase());
      const status = res.statusCode;
      const durationMs = bella.clock.now().getTime() - start;
      if (route) span.updateName(`${req.method} ${route}`);
      span.setAttributes({ "http.route": route ?? req.path, "http.status_code": status });
      if (status >= 500 && span.statusCode !== "error") span.setStatus("error", `HTTP ${status}`);
      else if (span.statusCode === "unset") span.setStatus("ok");

      bella.metrics
        .histogram("http_server_duration_ms", { unit: "ms" })
        .record(durationMs, { method: req.method, route: route ?? "(sem rota)", status });
      if (logRequests) {
        bella.tracer.withSpan(span, () => {
          const message = `${req.method} ${req.originalUrl} ${status} ${durationMs}ms`;
          const attributes = { status, durationMs };
          if (status >= 500) bella.logger.error(message, attributes);
          else if (status >= 400) bella.logger.warn(message, attributes);
          else bella.logger.info(message, attributes);
        });
      }
      span.end();
    });

    bella.tracer.withSpan(span, () => next());
  };
}

/**
 * Registra no span da requisição a exceção que chegou ao tratamento de erros do Express e repassa
 * o erro adiante, sem alterá-lo. Coloque depois das rotas.
 */
export function bellaErrorHandler(): ErrorRequestHandler {
  return (error: unknown, _req, res, next) => {
    ((res.locals.bellaSpan as Span | undefined) ?? activeSpan())?.recordException(error);
    next(error);
  };
}
