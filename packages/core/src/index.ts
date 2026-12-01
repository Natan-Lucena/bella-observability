/**
 * @packageDocumentation
 * Bella-Observability: logs, métricas e traces para TypeScript.
 *
 * @example
 * import { createBella } from "@bella-observability/core";
 *
 * const bella = createBella({ service: "loja-api" });
 * bella.logger.info("pedido criado", { pedidoId: 42 });
 * await bella.shutdown();
 */

export { Bella, createBella, getBella } from "./bella.js";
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

export type { Exporter, ExporterContext } from "./exporters/exporter.js";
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
  SpanRecord,
} from "@bella-observability/protocol";
