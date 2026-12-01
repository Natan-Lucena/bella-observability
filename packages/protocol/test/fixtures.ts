import type {
  CounterPoint,
  GaugePoint,
  HistogramPoint,
  IngestBatch,
  LogRecord,
  Resource,
  SpanRecord,
} from "../src/index.js";

export const TRACE_ID = "4bf92f3577b34da6a3ce929d0e0e4736";
export const SPAN_ID = "00f067aa0ba902b7";
export const CHILD_SPAN_ID = "b7ad6b7169203331";

export const resource = (overrides: Partial<Resource> = {}): Resource => ({
  service: "loja-api",
  version: "1.0.0",
  environment: "dev",
  sdk: { name: "@bella-observability/core", version: "0.1.0" },
  ...overrides,
});

export const log = (overrides: Partial<LogRecord> = {}): LogRecord => ({
  timestamp: "2026-11-30T18:42:07.123Z",
  level: "info",
  message: "pedido criado",
  attributes: { pedidoId: 42, pago: true, cupom: null },
  traceId: TRACE_ID,
  spanId: SPAN_ID,
  ...overrides,
});

export const span = (overrides: Partial<SpanRecord> = {}): SpanRecord => ({
  traceId: TRACE_ID,
  spanId: CHILD_SPAN_ID,
  parentSpanId: SPAN_ID,
  name: "POST /pedidos",
  kind: "server",
  startTime: "2026-11-30T18:42:07.100Z",
  endTime: "2026-11-30T18:42:07.180Z",
  status: { code: "ok" },
  attributes: { "http.status_code": 201 },
  events: [{ name: "cache.miss", timestamp: "2026-11-30T18:42:07.110Z" }],
  ...overrides,
});

export const counter = (overrides: Partial<CounterPoint> = {}): CounterPoint => ({
  type: "counter",
  name: "pedidos_criados",
  timestamp: "2026-11-30T18:42:10.000Z",
  value: 3,
  ...overrides,
});

export const gauge = (overrides: Partial<GaugePoint> = {}): GaugePoint => ({
  type: "gauge",
  name: "fila_tamanho",
  timestamp: "2026-11-30T18:42:10.000Z",
  value: -1.5,
  ...overrides,
});

export const histogram = (overrides: Partial<HistogramPoint> = {}): HistogramPoint => ({
  type: "histogram",
  name: "http_duration_ms",
  unit: "ms",
  timestamp: "2026-11-30T18:42:10.000Z",
  count: 4,
  sum: 130,
  min: 3,
  max: 80,
  bounds: [10, 50],
  bucketCounts: [2, 1, 1],
  ...overrides,
});

export const batch = (overrides: Partial<IngestBatch> = {}): IngestBatch => ({
  protocolVersion: 1,
  sentAt: "2026-11-30T18:42:11.000Z",
  resource: resource(),
  logs: [log()],
  spans: [span()],
  metrics: [counter(), gauge(), histogram()],
  ...overrides,
});
