import { type Bella, getBella } from "./bella.js";
import { traceHeaders } from "./propagation.js";

/** Opções de {@link instrumentFetch}. */
export interface InstrumentFetchOptions {
  /** Instância a usar. Padrão: a global. */
  bella?: Bella;
}

/**
 * Devolve um `fetch` que abre um span `client` por requisição e envia os headers de propagação,
 * para o serviço chamado continuar o mesmo trace.
 *
 * Não substitui o `fetch` global: use o retorno onde quiser instrumentar. (A Bella usa o `fetch`
 * original para enviar os próprios dados, então não há recursão.)
 *
 * @example
 * const http = instrumentFetch();
 * await http("http://loja-api/pedidos", { method: "POST", body });
 */
export function instrumentFetch(
  fetchImpl: typeof globalThis.fetch = globalThis.fetch,
  options: InstrumentFetchOptions = {},
): typeof globalThis.fetch {
  return async (input, init) => {
    const bella = options.bella ?? getBella();
    if (!bella) return fetchImpl(input, init);

    const request = new Request(input, init);
    const url = new URL(request.url);
    return bella.trace(
      `${request.method} ${url.host}${url.pathname}`,
      {
        kind: "client",
        attributes: { "http.method": request.method, "http.url": `${url.origin}${url.pathname}` },
      },
      async (span) => {
        const headers = new Headers(request.headers);
        for (const [name, value] of Object.entries(traceHeaders(span))) headers.set(name, value);

        const response = await fetchImpl(new Request(request, { headers }));
        span.setAttribute("http.status_code", response.status);
        if (response.status >= 500) span.setStatus("error", `HTTP ${response.status}`);
        return response;
      },
    );
  };
}
