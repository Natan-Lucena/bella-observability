import { z } from "zod";

import { INGEST_ERROR_CODES, PROTOCOL_VERSION } from "./constants.js";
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
