import type { Clock } from "../clock.js";
import type { Diagnostics } from "../diagnostics.js";
import type { ExportBatch } from "../events.js";

/** Dependências que a Bella entrega a cada exporter ao ser criada. */
export interface ExporterContext {
  readonly diagnostics: Diagnostics;
  readonly clock: Clock;
  readonly fetch: typeof globalThis.fetch;
}

/**
 * Destino dos eventos (console, HTTP, Bella Viewer, memória...).
 *
 * Este é o principal ponto de extensão da lib: qualquer objeto que implemente esta interface pode
 * ser passado em `createBella({ exporters: [...] })`.
 */
export interface Exporter {
  /** Nome usado nas mensagens de diagnóstico. */
  readonly name: string;
  /** Chamado uma vez, quando a Bella é criada, com as dependências injetadas. */
  setup?(context: ExporterContext): void;
  /** Recebe eventos. Pode ser assíncrono; a Bella acompanha a promessa até o `flush()`. */
  export(batch: ExportBatch): void | Promise<void>;
  /** Envia o que estiver pendente. */
  flush?(): Promise<void>;
  /** Libera recursos. Depois disso, o exporter não recebe mais eventos. */
  shutdown?(): Promise<void>;
}
