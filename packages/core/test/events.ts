import type { BellaEvent, ExportBatch } from "../src/index.js";

/** Eventos de exemplo, um de cada tipo, para os testes dos exporters. */
export const resource = {
  service: "loja",
  environment: "dev",
  sdk: { name: "@bella-observability/core" as const, version: "0.0.0-dev" },
};
export const TRACE = "4bf92f3577b34da6a3ce929d0e0e4736";

export const logEvent: BellaEvent = {
  kind: "log",
  record: {
    timestamp: "2026-11-30T18:42:07.123Z",
    level: "warn",
    message: "estoque baixo",
    attributes: { sku: "A1", qtd: 2 },
    traceId: TRACE,
  },
};

export const spanEvent: BellaEvent = {
  kind: "span",
  record: {
    traceId: TRACE,
    spanId: "00f067aa0ba902b7",
    name: "GET /produtos",
    kind: "server",
    startTime: "2026-11-30T18:42:07.100Z",
    endTime: "2026-11-30T18:42:07.180Z",
    status: { code: "ok" },
  },
};

export const counterEvent: BellaEvent = {
  kind: "metric",
  record: {
    type: "counter",
    name: "pedidos",
    timestamp: "2026-11-30T18:42:10.000Z",
    value: 3,
    attributes: { canal: "web" },
  },
};

export const histogramEvent: BellaEvent = {
  kind: "metric",
  record: {
    type: "histogram",
    name: "latencia",
    timestamp: "2026-11-30T18:42:10.000Z",
    count: 1,
    sum: 80,
    min: 80,
    max: 80,
    bounds: [100],
    bucketCounts: [1, 0],
  },
};

export const batchOf = (...events: BellaEvent[]): ExportBatch => ({ resource, events });

/** Log numerado, para contar o que chegou em cada lote. */
export const numberedLog = (n: number): BellaEvent => ({
  kind: "log",
  record: { timestamp: "2026-11-30T18:42:07.123Z", level: "info", message: `log ${n}` },
});
