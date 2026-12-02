/**
 * @packageDocumentation
 * Adapter Fastify da Bella-Observability: `@bella-observability/core/fastify`.
 *
 * @example
 * import Fastify from "fastify";
 * import { bellaFastify } from "@bella-observability/core/fastify";
 *
 * const app = Fastify();
 * await app.register(bellaFastify()); // antes das rotas
 */
import { TRACE_ID_HEADER } from "@bella-observability/protocol/constants";
import type { FastifyPluginCallback, FastifyRequest } from "fastify";

import {
  type HttpServerOptions,
  httpServerInstrumentation,
  type ServerRequest,
} from "./http-server.js";

export { normalizeRoute } from "./http-server.js";

/** Opções de {@link bellaFastify}. As mesmas do adapter Express. */
export type BellaFastifyOptions = HttpServerOptions;

/**
 * Plugin Fastify que abre um span `server` por requisição, com o mesmo formato do adapter Express:
 *
 * - continua o trace de quem chamou, se vierem os headers `x-bella-trace-id` e `x-bella-parent-span-id`
 * - tudo o que rodar no handler (spans, logs) fica ligado a esse span
 * - exceções do handler vão para o span (hook `onError`)
 * - no fim: status HTTP, rota (com o `prefix` do `register`), histogram `http_server_duration_ms`
 *   e um log por requisição
 * - devolve `x-bella-trace-id` na resposta, para achar o trace no Viewer
 *
 * Os hooks valem para a aplicação inteira, não só para o escopo do plugin (como faz o
 * `fastify-plugin`). Registre antes das rotas.
 */
export function bellaFastify(options: BellaFastifyOptions = {}): FastifyPluginCallback {
  const instrumentation = httpServerInstrumentation("fastify", options);
  const requests = new WeakMap<FastifyRequest, ServerRequest>();

  const plugin: FastifyPluginCallback = (app, _pluginOptions, done) => {
    app.addHook("onRequest", (req, reply, next) => {
      const query = req.url.indexOf("?");
      const request = instrumentation.start({
        method: req.method,
        path: query === -1 ? req.url : req.url.slice(0, query),
        target: req.url,
        headers: req.headers,
      });
      if (!request) {
        next();
        return;
      }
      requests.set(req, request);
      void reply.header(TRACE_ID_HEADER, request.span.traceId);
      request.run(() => next());
    });

    app.addHook("onError", (req, _reply, error, next) => {
      requests.get(req)?.recordException(error);
      next();
    });

    app.addHook("onResponse", (req, reply, next) => {
      requests.get(req)?.finish({ status: reply.statusCode, route: req.routeOptions.url });
      next();
    });

    done();
  };

  // O mesmo que o `fastify-plugin` faz: sem encapsulamento, os hooks valem para a aplicação toda.
  Object.assign(plugin, {
    [Symbol.for("skip-override")]: true,
    [Symbol.for("fastify.display-name")]: "bella-observability",
  });
  return plugin;
}
