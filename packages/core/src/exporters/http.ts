import type { Diagnostics } from "../diagnostics.js";
import type { ExportBatch } from "../events.js";
import type { Exporter, ExporterContext } from "./exporter.js";

/** Opções do {@link HttpExporter}. */
export interface HttpExporterOptions {
  /** URL que recebe o `POST`. */
  url: string;
  /** Headers extras (ex.: autenticação). */
  headers?: Record<string, string>;
  /** Transforma o lote no corpo JSON da requisição. Padrão: o próprio lote. */
  serialize?: (batch: ExportBatch) => unknown;
  /** Tempo máximo de cada requisição, em ms. Padrão: 10 000. */
  timeoutMs?: number;
  /** Nome usado nos diagnósticos. Padrão: `"http"`. */
  name?: string;
}

/**
 * Envia os eventos por `POST` JSON para qualquer endpoint (webhook, coletor próprio...).
 *
 * Extensível por herança: subclasses podem sobrescrever {@link HttpExporter.serialize} e
 * {@link HttpExporter.handleFailure}, como faz o `BellaViewerExporter`.
 */
export class HttpExporter implements Exporter {
  readonly name: string;
  protected readonly url: string;
  protected readonly headers: Record<string, string>;
  protected readonly timeoutMs: number;
  private readonly serializeOption: ((batch: ExportBatch) => unknown) | undefined;
  private context: ExporterContext | undefined;

  constructor(options: HttpExporterOptions) {
    this.name = options.name ?? "http";
    this.url = options.url;
    this.headers = options.headers ?? {};
    this.timeoutMs = options.timeoutMs ?? 10_000;
    this.serializeOption = options.serialize;
  }

  setup(context: ExporterContext): void {
    this.context = context;
  }

  /** Dependências injetadas pela Bella. */
  protected get ctx(): ExporterContext {
    if (!this.context) {
      throw new Error(`exporter "${this.name}" usado antes de ser registrado em createBella()`);
    }
    return this.context;
  }

  protected get diagnostics(): Diagnostics {
    return this.ctx.diagnostics;
  }

  async export(batch: ExportBatch): Promise<void> {
    if (batch.events.length === 0) return;

    let response: Response;
    try {
      response = await this.ctx.fetch(this.url, {
        method: "POST",
        headers: { "content-type": "application/json", ...this.headers },
        body: JSON.stringify(this.serialize(batch)),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      this.diagnostics.error(`exporter:${this.name}`, error);
      return;
    }

    if (!response.ok) await this.handleFailure(response);
  }

  /** Corpo enviado. Sobrescreva para mudar o formato. */
  protected serialize(batch: ExportBatch): unknown {
    return this.serializeOption ? this.serializeOption(batch) : batch;
  }

  /** Chamado quando o servidor responde fora da faixa 2xx. */
  protected async handleFailure(response: Response): Promise<void> {
    this.diagnostics.error(
      `exporter:${this.name}`,
      new Error(`${this.url} respondeu HTTP ${response.status}`),
    );
  }
}

/** Cria um {@link HttpExporter}. */
export function httpExporter(options: HttpExporterOptions): HttpExporter {
  return new HttpExporter(options);
}
