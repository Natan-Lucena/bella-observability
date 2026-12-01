import type { LogRecord, MetricPoint, Resource, SpanRecord } from "@bella-observability/protocol";

/** Um sinal produzido pela lib, já no formato do protocolo. */
export type BellaEvent =
  | { readonly kind: "log"; readonly record: LogRecord }
  | { readonly kind: "span"; readonly record: SpanRecord }
  | { readonly kind: "metric"; readonly record: MetricPoint };

/** Conjunto de eventos entregue a um exporter, junto com o serviço que os gerou. */
export interface ExportBatch {
  readonly resource: Resource;
  readonly events: readonly BellaEvent[];
}
