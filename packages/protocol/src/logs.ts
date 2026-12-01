import { z } from "zod";

import { LOG_LEVELS } from "./constants.js";
import { AttributesSchema, IsoTimestampSchema, SpanIdSchema, TraceIdSchema } from "./primitives.js";

/** Nível de um log. */
export const LogLevelSchema = z.enum(LOG_LEVELS);
/** Nível de um log. */
export type LogLevel = z.infer<typeof LogLevelSchema>;

/** Um registro de log. */
export const LogRecordSchema = z
  .object({
    timestamp: IsoTimestampSchema,
    level: LogLevelSchema,
    message: z.string(),
    attributes: AttributesSchema.optional(),
    /** Preenchido quando o log é emitido dentro de um span (correlação log ↔ trace). */
    traceId: TraceIdSchema.optional(),
    /** Span ativo no momento do log. Só faz sentido junto com `traceId`. */
    spanId: SpanIdSchema.optional(),
  })
  .refine((log) => log.spanId === undefined || log.traceId !== undefined, {
    message: "spanId exige traceId",
    path: ["spanId"],
  });
/** Um registro de log. */
export type LogRecord = z.infer<typeof LogRecordSchema>;
