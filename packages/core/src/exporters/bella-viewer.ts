import type { IngestBatch, IngestError, IngestErrorCode } from "@bella-observability/protocol";
import {
  INGEST_ERROR_CODES,
  INGEST_ERROR_RETRYABLE,
  INGEST_PATH,
  PROTOCOL_VERSION,
} from "@bella-observability/protocol/constants";

import type { ExportBatch } from "../events.js";
import { type BaseExporterOptions, ExportError } from "./base.js";
import { HttpExporter } from "./http.js";

/** Opções do {@link BellaViewerExporter}. */
export interface BellaViewerExporterOptions extends BaseExporterOptions {
  /** URL base do Bella Viewer (ex.: `https://bella-viewer.vercel.app`). */
  endpoint: string;
  /** API key do projeto, gerada no Viewer (`bella_...`). */
  apiKey: string;
  /** Tempo máximo de cada requisição, em ms. Padrão: 10 000. */
  timeoutMs?: number;
}

/**
 * Envia os eventos para o Bella Viewer em `POST /v1/ingest`.
 *
 * É um {@link HttpExporter} já configurado: sabe a rota, o header de autenticação, o formato
 * `IngestBatch` e quais erros do Viewer merecem retry. Exemplo de reuso por herança.
 */
export class BellaViewerExporter extends HttpExporter {
  constructor({ endpoint, apiKey, ...options }: BellaViewerExporterOptions) {
    super({
      ...options,
      name: "bella-viewer",
      url: new URL(INGEST_PATH, endpoint).toString(),
      headers: { authorization: `Bearer ${apiKey}` },
    });
  }

  protected override serialize(batch: ExportBatch): IngestBatch {
    const logs = [];
    const spans = [];
    const metrics = [];
    for (const event of batch.events) {
      if (event.kind === "log") logs.push(event.record);
      else if (event.kind === "span") spans.push(event.record);
      else metrics.push(event.record);
    }
    return {
      protocolVersion: PROTOCOL_VERSION,
      sentAt: this.ctx.clock.now().toISOString(),
      resource: batch.resource,
      ...(logs.length > 0 && { logs }),
      ...(spans.length > 0 && { spans }),
      ...(metrics.length > 0 && { metrics }),
    };
  }

  /** Usa o código de erro do protocolo para decidir o retry (`INGEST_ERROR_RETRYABLE`). */
  protected override async errorFromResponse(response: Response): Promise<ExportError> {
    const error = await readIngestError(response);
    if (!error) return super.errorFromResponse(response);
    const { code, message } = error.error;
    return new ExportError(message, INGEST_ERROR_RETRYABLE[code], response.status, code);
  }

  protected override onDropped(batch: ExportBatch, error: unknown): void {
    const code =
      error instanceof ExportError ? (error.code as IngestErrorCode | undefined) : undefined;
    if (!code || !(error instanceof ExportError)) {
      super.onDropped(batch, error);
      return;
    }
    if (code === "unauthorized") {
      this.diagnostics.warnOnce(
        "bella-viewer:unauthorized",
        `o Bella Viewer recusou a API key (${error.message}). Confira BELLA_API_KEY; os eventos estão sendo descartados.`,
      );
      return;
    }
    this.diagnostics.warnOnce(
      `bella-viewer:${code}`,
      `o Bella Viewer recusou o lote: ${code} (HTTP ${error.status}): ${error.message}`,
    );
  }
}

/** Cria um {@link BellaViewerExporter}. */
export function bellaViewerExporter(options: BellaViewerExporterOptions): BellaViewerExporter {
  return new BellaViewerExporter(options);
}

async function readIngestError(response: Response): Promise<IngestError | undefined> {
  try {
    const body = (await response.json()) as Partial<IngestError> | null;
    const code = body?.error?.code;
    if (code && (INGEST_ERROR_CODES as readonly string[]).includes(code)) {
      return body as IngestError;
    }
  } catch {
    // Corpo vazio ou não-JSON.
  }
  return undefined;
}
