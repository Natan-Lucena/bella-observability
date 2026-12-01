import type { IngestError, IngestErrorCode } from "@bella-observability/protocol";
import { INGEST_ERROR_STATUS } from "@bella-observability/protocol/constants";
import type { ErrorRequestHandler, Response } from "express";

/** Erro com código do protocolo; vira `{ error: { code, message } }` com o status correspondente. */
export class ApiError extends Error {
  constructor(
    readonly code: IngestErrorCode,
    message: string,
  ) {
    super(message);
  }
}

/** Responde no formato de erro padrão da API. */
export function sendError(res: Response, code: IngestErrorCode, message: string): void {
  const body: IngestError = { error: { code, message } };
  res.status(INGEST_ERROR_STATUS[code]).json(body);
}

/** Converte qualquer erro em resposta padronizada (inclusive os do `express.json()`). */
export const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
  if (error instanceof ApiError) {
    sendError(res, error.code, error.message);
    return;
  }

  const type = (error as { type?: string } | null)?.type;
  if (type === "entity.too.large") {
    sendError(res, "payload_too_large", "o corpo da requisição passou do limite");
    return;
  }
  if (type === "entity.parse.failed") {
    sendError(res, "invalid_payload", "o corpo da requisição não é um JSON válido");
    return;
  }

  console.error(error);
  sendError(res, "internal_error", "erro interno no servidor");
};
