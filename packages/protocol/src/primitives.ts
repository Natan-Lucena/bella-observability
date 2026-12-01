import { z } from "zod";

/**
 * Instante em ISO-8601 UTC, com precisão de milissegundos.
 *
 * @example "2026-11-30T18:42:07.123Z"
 */
export const IsoTimestampSchema = z.iso.datetime();
/** Instante em ISO-8601 UTC. */
export type IsoTimestamp = z.infer<typeof IsoTimestampSchema>;

const ALL_ZEROS = /^0+$/;

/** ID de trace: 32 caracteres hexadecimais minúsculos, não pode ser todo zero. */
export const TraceIdSchema = z
  .string()
  .regex(/^[0-9a-f]{32}$/, "traceId deve ter 32 caracteres hexadecimais minúsculos")
  .refine((id) => !ALL_ZEROS.test(id), "traceId não pode ser todo zero");
/** ID de trace (32 hex). */
export type TraceId = z.infer<typeof TraceIdSchema>;

/** ID de span: 16 caracteres hexadecimais minúsculos, não pode ser todo zero. */
export const SpanIdSchema = z
  .string()
  .regex(/^[0-9a-f]{16}$/, "spanId deve ter 16 caracteres hexadecimais minúsculos")
  .refine((id) => !ALL_ZEROS.test(id), "spanId não pode ser todo zero");
/** ID de span (16 hex). */
export type SpanId = z.infer<typeof SpanIdSchema>;

/** Valor aceito em atributos: texto, número finito, booleano ou nulo. */
export const AttributeValueSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);
/** Valor de um atributo. */
export type AttributeValue = z.infer<typeof AttributeValueSchema>;

/** Pares chave/valor livres anexados a um log, span ou métrica. */
export const AttributesSchema = z.record(z.string().min(1), AttributeValueSchema);
/** Atributos de um evento. */
export type Attributes = z.infer<typeof AttributesSchema>;

/** Nome do SDK que gera os dados. */
export const SDK_NAME = "@bella-observability/core" as const;

/** Quem está enviando os dados: identifica o serviço dentro do projeto. */
export const ResourceSchema = z.object({
  /** Nome do serviço (ex.: `"loja-api"`, `"loja-worker"`). */
  service: z.string().min(1),
  /** Versão do serviço instrumentado. */
  version: z.string().min(1).optional(),
  /** Ambiente (ex.: `"dev"`, `"prod"`). */
  environment: z.string().min(1).optional(),
  /** Hostname ou ID da instância. */
  host: z.string().min(1).optional(),
  /** SDK que gerou os dados. */
  sdk: z.object({
    name: z.literal(SDK_NAME),
    version: z.string().min(1),
  }),
});
/** Serviço que enviou o lote. */
export type Resource = z.infer<typeof ResourceSchema>;
