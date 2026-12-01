import type { LogRecord, MetricPoint, SpanRecord } from "@bella-observability/protocol";

import type { BellaEvent, ExportBatch } from "../events.js";
import type { Exporter } from "./exporter.js";

/**
 * Guarda tudo em memória. Feito para testes: tanto os da própria lib quanto os de quem usa a
 * Bella e quer verificar o que a aplicação registrou.
 *
 * @example
 * const memory = memoryExporter();
 * const bella = createBella({ service: "teste", exporters: [memory] });
 * bella.logger.info("oi");
 * expect(memory.logs[0]?.message).toBe("oi");
 */
export class MemoryExporter implements Exporter {
  readonly name = "memory";
  /** Lotes recebidos, na ordem de chegada. */
  readonly batches: ExportBatch[] = [];

  export(batch: ExportBatch): void {
    this.batches.push(batch);
  }

  /** Todos os eventos recebidos. */
  get events(): BellaEvent[] {
    return this.batches.flatMap((batch) => batch.events);
  }

  /** Só os logs. */
  get logs(): LogRecord[] {
    return this.events.flatMap((e) => (e.kind === "log" ? [e.record] : []));
  }

  /** Só os spans. */
  get spans(): SpanRecord[] {
    return this.events.flatMap((e) => (e.kind === "span" ? [e.record] : []));
  }

  /** Só as métricas. */
  get metrics(): MetricPoint[] {
    return this.events.flatMap((e) => (e.kind === "metric" ? [e.record] : []));
  }

  /** Apaga tudo o que foi guardado. */
  clear(): void {
    this.batches.length = 0;
  }
}

/** Cria um {@link MemoryExporter}. */
export function memoryExporter(): MemoryExporter {
  return new MemoryExporter();
}
