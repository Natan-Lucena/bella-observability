/**
 * @packageDocumentation
 * Bella-Observability: logs, métricas e traces para TypeScript.
 *
 * @example
 * import { createBella, redact } from "@bella-observability/core";
 *
 * const bella = createBella({ service: "loja-api", processors: [redact()] });
 *
 * await bella.trace("criar-pedido", async (span) => {
 *   bella.logger.info("pedido criado", { pedidoId: 42 }); // ligado ao trace
 *   bella.metrics.counter("pedidos_criados").add();
 * });
 */

export { Bella, createBella, getBella, type TimeOptions } from "./bella.js";
export {
  type BellaOptions,
  type ResolvedConfig,
  type ConfigResolution,
  DEFAULT_CONFIG_FILE,
  resolveConfig,
} from "./config.js";
export type { Logger } from "./logger.js";
export { type AttributesInput, normalizeAttributes } from "./attributes.js";
export type { BellaEvent, ExportBatch } from "./events.js";
export {
  BellaError,
  ConsoleDiagnostics,
  type ConsoleDiagnosticsOptions,
  type Diagnostics,
} from "./diagnostics.js";
export { type Clock, systemClock } from "./clock.js";
export { type IdGenerator, randomIdGenerator } from "./ids.js";
export { SDK_VERSION } from "./version.js";
export type { BellaPlugin } from "./plugin.js";

// Integrações
export {
  Counted,
  type CountedOptions,
  Timed,
  type TimedOptions,
  Traced,
  type TracedOptions,
} from "./decorators.js";
export { instrumentFetch, type InstrumentFetchOptions } from "./fetch.js";
export { extractTraceContext, type HeadersInput, traceHeaders } from "./propagation.js";
export type { HttpServerOptions } from "./http-server.js";

// Traces
export { activeSpan, Span, type SpanContext, type SpanOptions, Tracer } from "./tracing.js";

// Métricas
export {
  type Counter,
  DEFAULT_HISTOGRAM_BOUNDS,
  type Gauge,
  type Histogram,
  type HistogramOptions,
  type InstrumentOptions,
  Meter,
} from "./metrics.js";

// Processors
export type { Processor } from "./processors/processor.js";
export {
  DEFAULT_REDACT_KEYS,
  DEFAULT_REDACT_PATTERNS,
  enrich,
  filterLevel,
  redact,
  type RedactOptions,
  sample,
} from "./processors/builtin.js";

// Exporters
export type { Exporter, ExporterContext } from "./exporters/exporter.js";
export { BaseExporter, type BaseExporterOptions, ExportError } from "./exporters/base.js";
export { MemoryExporter, memoryExporter } from "./exporters/memory.js";
export {
  ConsoleExporter,
  consoleExporter,
  type ConsoleExporterOptions,
} from "./exporters/console.js";
export { HttpExporter, httpExporter, type HttpExporterOptions } from "./exporters/http.js";
export {
  BellaViewerExporter,
  bellaViewerExporter,
  type BellaViewerExporterOptions,
} from "./exporters/bella-viewer.js";

export type {
  Attributes,
  AttributeValue,
  LogLevel,
  LogRecord,
  MetricPoint,
  Resource,
  SpanKind,
  SpanRecord,
  SpanStatusCode,
} from "@bella-observability/protocol";
