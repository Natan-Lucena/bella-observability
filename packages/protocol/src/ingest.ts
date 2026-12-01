import { z } from "zod";

import { PROTOCOL_VERSION } from "./constants.js";
import { LogRecordSchema } from "./logs.js";
import { MetricPointSchema } from "./metrics.js";
import { IsoTimestampSchema, ResourceSchema } from "./primitives.js";
import { SpanRecordSchema } from "./traces.js";

/** Corpo de `POST /v1/ingest`: um lote de eventos de um serviço. */
export const IngestBatchSchema = z
  .object({
    protocolVersion: z.literal(PROTOCOL_VERSION),
    /** Momento em que o lote foi enviado (não o momento dos eventos). */
    sentAt: IsoTimestampSchema,
    resource: ResourceSchema,
    logs: z.array(LogRecordSchema).optional(),
    spans: z.array(SpanRecordSchema).optional(),
    metrics: z.array(MetricPointSchema).optional(),
  })
  .refine(
    (batch) =>
      (batch.logs?.length ?? 0) + (batch.spans?.length ?? 0) + (batch.metrics?.length ?? 0) > 0,
    { message: "o lote deve ter pelo menos um log, span ou métrica" },
  );
/** Lote enviado em `POST /v1/ingest`. */
export type IngestBatch = z.infer<typeof IngestBatchSchema>;

/** Resposta `202 Accepted` de `POST /v1/ingest`. */
export const IngestAcceptedSchema = z.object({
  accepted: z.object({
    logs: z.number().int().nonnegative(),
    spans: z.number().int().nonnegative(),
    metrics: z.number().int().nonnegative(),
  }),
});
/** Resposta de sucesso da ingestão. */
export type IngestAccepted = z.infer<typeof IngestAcceptedSchema>;

/** Códigos de erro que o Viewer pode devolver na ingestão. */
export const INGEST_ERROR_CODES = [
  "unauthorized",
  "invalid_payload",
  "payload_too_large",
  "unsupported_version",
  "rate_limited",
  "internal_error",
] as const;
/** Código de erro da ingestão. */
export const IngestErrorCodeSchema = z.enum(INGEST_ERROR_CODES);
/** Código de erro da ingestão. */
export type IngestErrorCode = z.infer<typeof IngestErrorCodeSchema>;

/** Corpo de uma resposta de erro do Viewer. */
export const IngestErrorSchema = z.object({
  error: z.object({
    code: IngestErrorCodeSchema,
    message: z.string(),
  }),
});
/** Resposta de erro da ingestão. */
export type IngestError = z.infer<typeof IngestErrorSchema>;

/** Status HTTP correspondente a cada código de erro. */
export const INGEST_ERROR_STATUS = {
  unauthorized: 401,
  invalid_payload: 400,
  payload_too_large: 413,
  unsupported_version: 400,
  rate_limited: 429,
  internal_error: 500,
} as const satisfies Record<IngestErrorCode, number>;

/**
 * Se a lib deve tentar reenviar o lote ao receber cada erro.
 *
 * Erros do cliente (key inválida, payload inválido ou grande demais) não melhoram com retry,
 * então o lote é descartado. Sobrecarga e falhas internas são temporárias: retry com backoff.
 */
export const INGEST_ERROR_RETRYABLE = {
  unauthorized: false,
  invalid_payload: false,
  payload_too_large: false,
  unsupported_version: false,
  rate_limited: true,
  internal_error: true,
} as const satisfies Record<IngestErrorCode, boolean>;
