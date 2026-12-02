// Núcleo comum dos adapters de servidor HTTP (Express, Fastify, Hono). Módulo interno: cada adapter
// só traduz a requisição e a resposta do seu framework, e toda a regra de observabilidade fica aqui.
// Só o tipo `HttpServerOptions` é público (reexportado pelo índice e pelos adapters).
import { type Bella, getBella } from "./bella.js";
import { extractTraceContext, type HeadersInput } from "./propagation.js";
import type { Span } from "./tracing.js";

/** Opções comuns aos adapters de servidor HTTP. */
export interface HttpServerOptions {
  /** Instância a usar. Padrão: a global. */
  bella?: Bella;
  /** Caminhos ignorados (ex.: healthcheck). Padrão: `["/health"]`. */
  ignorePaths?: string[];
  /** Escreve um log por requisição. Padrão: `true`. */
  logRequests?: boolean;
  /**
   * Normaliza a rota antes de usá-la no nome do span, no atributo `http.route` e na métrica
   * `http_server_duration_ms`, para que URLs com IDs diferentes virem uma rota só.
   *
   * - `true` (padrão): {@link normalizeRoute}, que troca segmentos numéricos e UUIDs por `:id`
   * - `false`: usa a rota como o framework a entrega
   * - função: normalização própria
   *
   * Necessário quando um router é montado num caminho com parâmetro (`/lojas/:lojaId`) e o
   * framework só conhece o valor do parâmetro: cada loja viraria uma rota diferente.
   */
  normalizeRoute?: boolean | ((route: string) => string);
}

const NUMERIC_SEGMENT = /^\d+$/;
const UUID_SEGMENT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Normalização padrão dos adapters HTTP: troca por `:id` os segmentos do caminho que são só dígitos
 * ou um UUID. Parâmetros já nomeados (`:id`) e textos ficam como estão.
 *
 * @example
 * normalizeRoute("/lojas/7/pedidos/:id"); // "/lojas/:id/pedidos/:id"
 */
export function normalizeRoute(route: string): string {
  return route
    .split("/")
    .map((segment) =>
      NUMERIC_SEGMENT.test(segment) || UUID_SEGMENT.test(segment) ? ":id" : segment,
    )
    .join("/");
}

/** A normalização escolhida nas opções. Uma função do usuário que falhar devolve a rota original. */
function routeNormalizer(
  option: HttpServerOptions["normalizeRoute"],
  adapter: string,
): (route: string, bella: Bella) => string {
  if (option === false) return (route) => route;
  if (typeof option !== "function") return normalizeRoute;
  return (route, bella) => {
    try {
      const normalized = option(route);
      return typeof normalized === "string" ? normalized : route;
    } catch (error) {
      bella.diagnostics.error(`${adapter}:normalizeRoute`, error);
      return route;
    }
  };
}

/** O que o adapter sabe da requisição quando ela chega. */
export interface IncomingRequest {
  method: string;
  /** Caminho sem a query string (ex.: `/pedidos/42`). */
  path: string;
  /** Caminho com a query string, como veio (ex.: `/pedidos/42?detalhes=1`). */
  target: string;
  headers: HeadersInput;
}

/** O que o adapter sabe quando a resposta termina. */
export interface FinishedResponse {
  status: number;
  /** Rota "modelo" que atendeu (ex.: `/pedidos/:id`); `undefined` se nenhuma casou (404). */
  route: string | undefined;
}

/** Uma requisição observada: o span dela e o que fazer com ele ao longo da resposta. */
export interface ServerRequest {
  readonly bella: Bella;
  readonly span: Span;
  /** Roda `fn` com o span da requisição ativo (logs e spans de dentro ficam ligados a ele). */
  run<T>(fn: () => T): T;
  /** Registra a exceção no span (status `error`). */
  recordException(error: unknown): void;
  /** Fecha o span com status, rota, métrica e log. Chamadas repetidas são ignoradas. */
  finish(response: FinishedResponse): void;
}

/**
 * Prepara a instrumentação com as opções do adapter. O `start` devolve `undefined` quando não há
 * instância ou o caminho é ignorado: o adapter só deixa a requisição seguir.
 *
 * @param adapter - Nome do adapter (ex.: `"express"`), usado nos erros reportados.
 */
export function httpServerInstrumentation(
  adapter: string,
  options: HttpServerOptions = {},
): {
  start(request: IncomingRequest): ServerRequest | undefined;
} {
  const ignore = new Set(options.ignorePaths ?? ["/health"]);
  const logRequests = options.logRequests ?? true;
  const normalize = routeNormalizer(options.normalizeRoute, adapter);

  return {
    start(request) {
      const bella = options.bella ?? getBella();
      if (!bella || ignore.has(request.path)) return undefined;

      const { method } = request;
      const start = bella.clock.now().getTime();
      const parent = extractTraceContext(request.headers);
      const span = bella.tracer.startSpan(`${method} ${normalize(request.path, bella)}`, {
        kind: "server",
        ...(parent && { parent }),
        attributes: { "http.method": method, "http.target": request.target },
      });
      let finished = false;

      return {
        bella,
        span,
        run: (fn) => bella.tracer.withSpan(span, fn),
        recordException: (error) => span.recordException(error),
        finish({ status, route: matched }) {
          if (finished) return;
          finished = true;
          const route = matched === undefined ? undefined : normalize(matched, bella);
          const durationMs = bella.clock.now().getTime() - start;
          if (route) span.updateName(`${method} ${route}`);
          span.setAttributes({
            "http.route": route ?? normalize(request.path, bella),
            "http.status_code": status,
          });
          if (status >= 500 && span.statusCode !== "error")
            span.setStatus("error", `HTTP ${status}`);
          else if (span.statusCode === "unset") span.setStatus("ok");

          bella.metrics
            .histogram("http_server_duration_ms", { unit: "ms" })
            .record(durationMs, { method, route: route ?? "(sem rota)", status });
          if (logRequests) {
            bella.tracer.withSpan(span, () => {
              const message = `${method} ${request.target} ${status} ${durationMs}ms`;
              const attributes = { status, durationMs };
              if (status >= 500) bella.logger.error(message, attributes);
              else if (status >= 400) bella.logger.warn(message, attributes);
              else bella.logger.info(message, attributes);
            });
          }
          span.end();
        },
      };
    },
  };
}
