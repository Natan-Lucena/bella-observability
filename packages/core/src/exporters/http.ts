import { MAX_BATCH_BYTES } from "@bella-observability/protocol/constants";

import type { ExportBatch } from "../events.js";
import { BaseExporter, type BaseExporterOptions, ExportError } from "./base.js";

/** Opções do {@link HttpExporter}. */
export interface HttpExporterOptions extends BaseExporterOptions {
  /** URL que recebe o `POST`. */
  url: string;
  /** Headers extras (ex.: autenticação). */
  headers?: Record<string, string>;
  /** Transforma o lote no corpo JSON da requisição. Padrão: o próprio lote. */
  serialize?: (batch: ExportBatch) => unknown;
  /** Tempo máximo de cada requisição, em ms. Padrão: 10 000. */
  timeoutMs?: number;
  /** Tamanho máximo do corpo, em bytes. Lotes maiores são divididos. Padrão: 4 MB. */
  maxBatchBytes?: number;
  /** Nome usado nos diagnósticos. Padrão: `"http"`. */
  name?: string;
}

/** Status HTTP que indicam falha temporária. */
const RETRYABLE_STATUS = new Set([408, 429]);

/**
 * Envia os eventos em lote, por `POST` JSON, para qualquer endpoint (webhook, coletor próprio...).
 *
 * Herda buffer e retry do {@link BaseExporter}. Lotes acima de `maxBatchBytes` são divididos ao
 * meio até caber. Subclasses podem sobrescrever {@link HttpExporter.serialize} e
 * {@link HttpExporter.errorFromResponse}, como faz o `BellaViewerExporter`.
 */
export class HttpExporter extends BaseExporter {
  readonly name: string;
  protected readonly url: string;
  protected readonly headers: Record<string, string>;
  protected readonly timeoutMs: number;
  private readonly maxBatchBytes: number;
  private readonly serializeOption: ((batch: ExportBatch) => unknown) | undefined;

  constructor(options: HttpExporterOptions) {
    super(options);
    this.name = options.name ?? "http";
    this.url = options.url;
    this.headers = options.headers ?? {};
    this.timeoutMs = options.timeoutMs ?? 10_000;
    this.maxBatchBytes = options.maxBatchBytes ?? MAX_BATCH_BYTES;
    this.serializeOption = options.serialize;
  }

  protected async send(batch: ExportBatch): Promise<void> {
    const body = JSON.stringify(this.serialize(batch));

    if (Buffer.byteLength(body) > this.maxBatchBytes) {
      if (batch.events.length === 1) {
        throw new ExportError(
          `um evento sozinho passa do limite de ${this.maxBatchBytes} bytes`,
          false,
        );
      }
      const middle = Math.ceil(batch.events.length / 2);
      await this.send({ ...batch, events: batch.events.slice(0, middle) });
      await this.send({ ...batch, events: batch.events.slice(middle) });
      return;
    }

    let response: Response;
    try {
      response = await this.ctx.fetch(this.url, {
        method: "POST",
        headers: { "content-type": "application/json", ...this.headers },
        body,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      throw new ExportError(
        `falha de rede ao enviar para ${this.url}: ${error instanceof Error ? error.message : String(error)}`,
        true,
      );
    }

    if (!response.ok) throw await this.errorFromResponse(response);
  }

  /** Corpo enviado. Sobrescreva para mudar o formato. */
  protected serialize(batch: ExportBatch): unknown {
    return this.serializeOption ? this.serializeOption(batch) : batch;
  }

  /** Converte uma resposta fora da faixa 2xx em erro. Padrão: retry em 408, 429 e 5xx. */
  protected async errorFromResponse(response: Response): Promise<ExportError> {
    return new ExportError(
      `${this.url} respondeu HTTP ${response.status}`,
      RETRYABLE_STATUS.has(response.status) || response.status >= 500,
      response.status,
    );
  }
}

/** Cria um {@link HttpExporter}. */
export function httpExporter(options: HttpExporterOptions): HttpExporter {
  return new HttpExporter(options);
}
