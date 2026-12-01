import type { BellaOptions, Clock, IdGenerator } from "../src/index.js";
import { createBella, memoryExporter } from "../src/index.js";

export const NOW = new Date("2026-11-30T18:42:07.123Z");

/** Relógio parado em {@link NOW}, que pode ser avançado. */
export function fixedClock(start: Date = NOW): Clock & { advance(ms: number): void } {
  let current = start.getTime();
  return {
    now: () => new Date(current),
    advance: (ms) => {
      current += ms;
    },
  };
}

/** IDs previsíveis: 1, 2, 3... preenchidos com zeros à esquerda. */
export function sequentialIds(): IdGenerator {
  let next = 1;
  const id = (size: number) => (next++).toString(16).padStart(size, "0");
  return { traceId: () => id(32), spanId: () => id(16) };
}

/**
 * Bella isolada do ambiente real: sem arquivo, sem env, sem global, sem hostname, sem timers e sem
 * gancho de saída do processo, com exporter em memória.
 */
export function testBella(options: BellaOptions = {}) {
  const memory = memoryExporter();
  const bella = createBella({
    service: "teste",
    configFile: false,
    env: {},
    global: false,
    clock: fixedClock(),
    idGenerator: sequentialIds(),
    exporters: [memory],
    onError: () => {},
    host: false,
    flushOnExit: false,
    metricsIntervalMs: 0,
    ...options,
  });
  return { bella, memory };
}

/** `fetch` falso que registra as chamadas e devolve as respostas configuradas, em ordem. */
export function fakeFetch(...responses: Array<Response | Error>) {
  const calls: Array<{ url: string; init: RequestInit; body: unknown }> = [];
  const fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
    calls.push({
      url: String(input),
      init,
      body: typeof init.body === "string" ? JSON.parse(init.body) : undefined,
    });
    const next = responses.length > 1 ? responses.shift() : responses[0];
    if (next instanceof Error) throw next;
    return (next ?? new Response(null, { status: 202 })).clone();
  }) as typeof globalThis.fetch;
  return { fetch, calls };
}

export function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}
