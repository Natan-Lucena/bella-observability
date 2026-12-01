import type { Resource } from "@bella-observability/protocol";

import { systemClock } from "../clock.js";
import { ConsoleDiagnostics, type Diagnostics } from "../diagnostics.js";
import type { BellaEvent, ExportBatch } from "../events.js";
import type { Exporter, ExporterContext } from "./exporter.js";

/** Falha de envio que sabe se vale a pena tentar de novo. */
export class ExportError extends Error {
  constructor(
    message: string,
    /** `true` para falhas temporárias (rede, 429, 5xx). */
    readonly retryable: boolean,
    /** Status HTTP, quando houver. */
    readonly status?: number,
    /** Código de erro do protocolo, quando houver (ex.: `"unauthorized"`). */
    readonly code?: string,
  ) {
    super(message);
    this.name = "ExportError";
  }
}

/** Opções de buffer e retry de um {@link BaseExporter}. */
export interface BaseExporterOptions {
  /** Eventos por lote. Ao atingir esse número, o lote é enviado na hora. Padrão: 512. */
  maxBatchSize?: number;
  /** Intervalo de envio automático do que estiver no buffer, em ms. `0` desliga. Padrão: 1000. */
  flushIntervalMs?: number;
  /** Máximo de eventos esperando envio. Acima disso, os mais antigos são descartados. Padrão: 2048. */
  maxQueueSize?: number;
  /** Tentativas extras para falhas temporárias. Padrão: 3. */
  maxRetries?: number;
  /** Espera antes do primeiro retry, em ms; dobra a cada tentativa. Padrão: 500. */
  retryBaseDelayMs?: number;
  /** Espera máxima entre tentativas, em ms. Padrão: 10 000. */
  maxRetryDelayMs?: number;
}

/**
 * Base para exporters que enviam em lote (**Template Method**).
 *
 * Esta classe cuida de buffer, envio por tamanho e por tempo, limite de fila e retry com backoff
 * exponencial + jitter. A subclasse implementa só {@link BaseExporter.send}, e pode ajustar
 * {@link BaseExporter.shouldRetry} e {@link BaseExporter.onDropped}.
 *
 * @example
 * class MeuExporter extends BaseExporter {
 *   readonly name = "meu";
 *   protected async send(batch: ExportBatch) {
 *     await meuBanco.inserir(batch.events);
 *   }
 * }
 */
export abstract class BaseExporter implements Exporter {
  abstract readonly name: string;

  protected readonly maxBatchSize: number;
  private readonly flushIntervalMs: number;
  private readonly maxQueueSize: number;
  private readonly maxRetries: number;
  private readonly retryBaseDelayMs: number;
  private readonly maxRetryDelayMs: number;

  private queue: BellaEvent[] = [];
  private resource: Resource | undefined;
  private readonly inFlight = new Set<Promise<void>>();
  private timer: ReturnType<typeof setInterval> | undefined;
  private context: ExporterContext | undefined;
  private stopped = false;

  constructor(options: BaseExporterOptions = {}) {
    this.maxBatchSize = Math.max(1, options.maxBatchSize ?? 512);
    this.flushIntervalMs = options.flushIntervalMs ?? 1000;
    this.maxQueueSize = Math.max(this.maxBatchSize, options.maxQueueSize ?? 2048);
    this.maxRetries = Math.max(0, options.maxRetries ?? 3);
    this.retryBaseDelayMs = options.retryBaseDelayMs ?? 500;
    this.maxRetryDelayMs = options.maxRetryDelayMs ?? 10_000;
  }

  /** Envia um lote. Lance {@link ExportError} para controlar o retry. */
  protected abstract send(batch: ExportBatch): void | Promise<void>;

  /** Decide se uma falha merece nova tentativa. Padrão: `ExportError.retryable`, ou sim para erros desconhecidos. */
  protected shouldRetry(error: unknown): boolean {
    return error instanceof ExportError ? error.retryable : true;
  }

  /** Chamado quando um lote é descartado (falha definitiva ou tentativas esgotadas). */
  protected onDropped(batch: ExportBatch, error: unknown): void {
    this.diagnostics.error(
      `exporter:${this.name}`,
      error instanceof Error
        ? new Error(`${batch.events.length} evento(s) descartado(s): ${error.message}`, {
            cause: error,
          })
        : error,
    );
  }

  setup(context: ExporterContext): void {
    this.context = context;
    if (this.flushIntervalMs > 0) {
      this.timer = setInterval(() => this.drain(), this.flushIntervalMs);
      // O timer não segura o processo vivo: o flush final vem do shutdown().
      this.timer.unref?.();
    }
  }

  /**
   * Dependências injetadas pela Bella. Fora de `createBella()` (exporter usado avulso), valem os
   * padrões: `fetch` global, relógio do sistema e avisos no console.
   */
  protected get ctx(): ExporterContext {
    this.context ??= {
      diagnostics: new ConsoleDiagnostics(),
      clock: systemClock,
      fetch: globalThis.fetch.bind(globalThis),
    };
    return this.context;
  }

  protected get diagnostics(): Diagnostics {
    return this.ctx.diagnostics;
  }

  export(batch: ExportBatch): void {
    if (this.stopped || batch.events.length === 0) return;
    this.resource = batch.resource;
    this.queue.push(...batch.events);

    const overflow = this.queue.length - this.maxQueueSize;
    if (overflow > 0) {
      this.queue.splice(0, overflow);
      this.diagnostics.warnOnce(
        `queue-full:${this.name}`,
        `fila do exporter "${this.name}" cheia: eventos antigos estão sendo descartados`,
      );
    }
    if (this.queue.length >= this.maxBatchSize) this.drain(true);
  }

  async flush(): Promise<void> {
    this.drain();
    while (this.inFlight.size > 0) {
      await Promise.all([...this.inFlight]);
    }
  }

  async shutdown(): Promise<void> {
    await this.flush();
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
  }

  /** Esvazia o buffer em lotes de até `maxBatchSize`. Com `onlyFull`, deixa a sobra para depois. */
  private drain(onlyFull = false): void {
    const resource = this.resource;
    if (!resource) return;
    while (this.queue.length > 0 && (!onlyFull || this.queue.length >= this.maxBatchSize)) {
      const batch: ExportBatch = { resource, events: this.queue.splice(0, this.maxBatchSize) };
      const sending = this.sendWithRetry(batch).finally(() => this.inFlight.delete(sending));
      this.inFlight.add(sending);
    }
  }

  private async sendWithRetry(batch: ExportBatch): Promise<void> {
    for (let attempt = 0; ; attempt++) {
      try {
        await this.send(batch);
        return;
      } catch (error) {
        if (attempt >= this.maxRetries || !this.shouldRetry(error)) {
          this.safeDrop(batch, error);
          return;
        }
        const delay = this.retryDelay(attempt);
        this.diagnostics.debug(
          `exporter ${this.name}: tentativa ${attempt + 1} falhou, nova tentativa em ${delay}ms`,
        );
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }

  /** Backoff exponencial com jitter: entre 50% e 100% de `base * 2^tentativa`, até o máximo. */
  private retryDelay(attempt: number): number {
    const exponential = Math.min(this.maxRetryDelayMs, this.retryBaseDelayMs * 2 ** attempt);
    return Math.round(exponential * (0.5 + Math.random() * 0.5));
  }

  private safeDrop(batch: ExportBatch, error: unknown): void {
    try {
      this.onDropped(batch, error);
    } catch (dropError) {
      this.diagnostics.error(`exporter:${this.name}`, dropError);
    }
  }
}
