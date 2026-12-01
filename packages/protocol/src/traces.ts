import { z } from "zod";

import { AttributesSchema, IsoTimestampSchema, SpanIdSchema, TraceIdSchema } from "./primitives.js";

/** Papel do span: operação interna, requisição recebida (`server`) ou chamada feita (`client`). */
export const SPAN_KINDS = ["internal", "server", "client"] as const;
/** Papel do span. */
export const SpanKindSchema = z.enum(SPAN_KINDS);
/** Papel do span. */
export type SpanKind = z.infer<typeof SpanKindSchema>;

/** Resultado do span: não definido, sucesso ou erro. */
export const SPAN_STATUS_CODES = ["unset", "ok", "error"] as const;
/** Código de status do span. */
export const SpanStatusCodeSchema = z.enum(SPAN_STATUS_CODES);
/** Código de status do span. */
export type SpanStatusCode = z.infer<typeof SpanStatusCodeSchema>;

/** Status final de um span. */
export const SpanStatusSchema = z.object({
  code: SpanStatusCodeSchema,
  message: z.string().optional(),
});
/** Status final de um span. */
export type SpanStatus = z.infer<typeof SpanStatusSchema>;

/** Evento pontual dentro de um span (ex.: exceção capturada). */
export const SpanEventSchema = z.object({
  name: z.string().min(1),
  timestamp: IsoTimestampSchema,
  attributes: AttributesSchema.optional(),
});
/** Evento pontual dentro de um span. */
export type SpanEvent = z.infer<typeof SpanEventSchema>;

/** Um span finalizado. */
export const SpanRecordSchema = z
  .object({
    traceId: TraceIdSchema,
    spanId: SpanIdSchema,
    /** Ausente no span raiz do trace. */
    parentSpanId: SpanIdSchema.optional(),
    name: z.string().min(1),
    kind: SpanKindSchema,
    startTime: IsoTimestampSchema,
    endTime: IsoTimestampSchema,
    status: SpanStatusSchema,
    attributes: AttributesSchema.optional(),
    events: z.array(SpanEventSchema).optional(),
  })
  .refine((span) => Date.parse(span.endTime) >= Date.parse(span.startTime), {
    message: "endTime não pode ser anterior a startTime",
    path: ["endTime"],
  })
  .refine((span) => span.parentSpanId !== span.spanId, {
    message: "um span não pode ser pai de si mesmo",
    path: ["parentSpanId"],
  });
/** Um span finalizado. */
export type SpanRecord = z.infer<typeof SpanRecordSchema>;
