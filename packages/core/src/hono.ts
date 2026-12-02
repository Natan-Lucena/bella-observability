/**
 * @packageDocumentation
 * Adapter Hono da Bella-Observability: `@bella-observability/core/hono`.
 *
 * @example
 * import { Hono } from "hono";
 * import { bellaMiddleware } from "@bella-observability/core/hono";
 *
 * const app = new Hono();
 * app.use(bellaMiddleware()); // antes das rotas
 */
import { TRACE_ID_HEADER } from "@bella-observability/protocol/constants";
import type { Context, MiddlewareHandler } from "hono";
import { matchedRoutes } from "hono/route";

import { type HttpServerOptions, httpServerInstrumentation } from "./http-server.js";

export { normalizeRoute } from "./http-server.js";

/** Opções de {@link bellaMiddleware}. As mesmas do adapter Express. */
export type BellaMiddlewareOptions = HttpServerOptions;

/**
 * Rota "modelo" que respondeu (ex.: `/lojas/:lojaId/pedidos/:id`, já com o caminho do
 * `app.route()`). Um 404 respondido depois do último middleware é "sem rota".
 */
function routeOf(c: Context): string | undefined {
  const route = matchedRoutes(c)[c.req.routeIndex];
  if (!route) return undefined;
  // Middlewares recebem `next` (2 parâmetros); o 404 padrão do Hono vem depois deles.
  if (c.res.status === 404 && route.handler.length >= 2) return undefined;
  return route.path;
}

/**
 * Middleware Hono que abre um span `server` por requisição, com o mesmo formato do adapter Express:
 *
 * - continua o trace de quem chamou, se vierem os headers `x-bella-trace-id` e `x-bella-parent-span-id`
 * - tudo o que rodar nos handlers (spans, logs) fica ligado a esse span
 * - exceções dos handlers vão para o span (o Hono as entrega em `c.error`)
 * - no fim: status HTTP, rota, histogram `http_server_duration_ms` e um log por requisição
 * - devolve `x-bella-trace-id` na resposta, para achar o trace no Viewer
 *
 * Usa o `AsyncLocalStorage` do Node para o contexto: funciona no Node, no Bun e no Deno (com
 * compatibilidade Node), não em runtimes sem `node:async_hooks`.
 */
export function bellaMiddleware(options: BellaMiddlewareOptions = {}): MiddlewareHandler {
  const instrumentation = httpServerInstrumentation("hono", options);

  return async (c, next) => {
    const url = new URL(c.req.url);
    const request = instrumentation.start({
      method: c.req.method,
      path: url.pathname,
      target: `${url.pathname}${url.search}`,
      headers: c.req.raw.headers,
    });
    if (!request) {
      await next();
      return;
    }

    try {
      await request.run(() => next());
    } catch (error) {
      // Só chega aqui o que o Hono não tratou: fecha o span e devolve o erro intacto.
      request.recordException(error);
      request.finish({ status: 500, route: undefined });
      throw error;
    }
    if (c.error) request.recordException(c.error);
    c.header(TRACE_ID_HEADER, request.span.traceId);
    request.finish({ status: c.res.status, route: routeOf(c) });
  };
}
