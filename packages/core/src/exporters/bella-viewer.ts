import type { IngestBatch, IngestError } from "@bella-observability/protocol";
import {
  INGEST_ERROR_CODES,
  INGEST_PATH,
  PROTOCOL_VERSION,
} from "@bella-observability/protocol/constants";

import type { ExportBatch } from "../events.js";
import { HttpExporter } from "./http.js";

/** Opções do {@link BellaViewerExporter}. */
export interface BellaViewerExporterOptions {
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
 * É um {@link HttpExporter} já configurado: sabe a rota, o header de autenticação e o formato
 * `IngestBatch` do protocolo. Exemplo de reuso por herança.
 */
export class BellaViewerExporter extends HttpExporter {
  constructor(options: BellaViewerExporterOptions) {
    super({
      name: "bella-viewer",
      url: new URL(INGEST_PATH, options.endpoint).toString(),
      headers: { authorization: `Bearer ${options.apiKey}` },
      ...(options.timeoutMs !== undefined && { timeoutMs: options.timeoutMs }),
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

  protected override async handleFailure(response: Response): Promise<void> {
    const error = await readIngestError(response);
    if (!error) {
      await super.handleFailure(response);
      return;
    }

    const { code, message } = error.error;
    if (code === "unauthorized") {
      this.diagnostics.warnOnce(
        "bella-viewer:unauthorized",
        `o Bella Viewer recusou a API key (${message}). Confira BELLA_API_KEY; os eventos estão sendo descartados.`,
      );
      return;
    }
    this.diagnostics.warnOnce(
      `bella-viewer:${code}`,
      `o Bella Viewer recusou o lote: ${code} (HTTP ${response.status}): ${message}`,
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
