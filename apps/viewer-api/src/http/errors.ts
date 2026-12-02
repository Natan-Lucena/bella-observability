import type { IngestErrorCode } from "@bella-observability/protocol";
import { INGEST_ERROR_STATUS } from "@bella-observability/protocol/constants";
import type { ErrorRequestHandler, Response } from "express";
import type { z } from "zod";

/** Status HTTP dos códigos de erro do painel (além dos códigos do protocolo de ingestão). */
const PANEL_ERROR_STATUS = {
  validation_error: 400,
  invalid_credentials: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
} as const;

/** Todo código de erro que a API devolve. */
export type ApiErrorCode = IngestErrorCode | keyof typeof PANEL_ERROR_STATUS;

const STATUS: Record<ApiErrorCode, number> = { ...INGEST_ERROR_STATUS, ...PANEL_ERROR_STATUS };

/** Erro com código; vira `{ error: { code, message } }` com o status correspondente. */
export class ApiError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    message: string,
  ) {
    super(message);
  }
}

/** Valida `data` com o schema ou lança `validation_error` apontando os campos. */
export function parseOr400<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data);
  if (!result.success) {
    const message = result.error.issues
      .slice(0, 3)
      .map((issue) => `${issue.path.join(".") || "(raiz)"}: ${issue.message}`)
      .join("; ");
    throw new ApiError("validation_error", message);
  }
  return result.data;
}

function sendError(res: Response, code: ApiErrorCode, message: string): void {
  res.status(STATUS[code]).json({ error: { code, message } });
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
