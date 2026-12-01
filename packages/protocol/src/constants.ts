/**
 * Versão do protocolo de ingestão. Muda quando houver quebra de compatibilidade no payload.
 */
export const PROTOCOL_VERSION = 1 as const;

/** Tipo literal da versão atual do protocolo. */
export type ProtocolVersion = typeof PROTOCOL_VERSION;

/** Rota de ingestão exposta pelo Bella Viewer. */
export const INGEST_PATH = "/v1/ingest" as const;

/** Header HTTP que carrega a API key, no formato `Authorization: Bearer <apiKey>`. */
export const AUTH_HEADER = "authorization" as const;

/** Prefixo de toda API key gerada pelo Viewer (ex.: `bella_3f9a…`). */
export const API_KEY_PREFIX = "bella_" as const;

/** Header de propagação: ID do trace em andamento no serviço que fez a chamada. */
export const TRACE_ID_HEADER = "x-bella-trace-id" as const;

/** Header de propagação: ID do span, no serviço que fez a chamada, que é pai da requisição. */
export const PARENT_SPAN_ID_HEADER = "x-bella-parent-span-id" as const;

/**
 * Tamanho máximo de um lote, em bytes do JSON serializado.
 *
 * Fica abaixo do limite de ~4,5 MB do corpo de requisição das funções da Vercel.
 */
export const MAX_BATCH_BYTES = 4 * 1024 * 1024;

/** Nome do SDK que gera os dados (campo `resource.sdk.name`). */
export const SDK_NAME = "@bella-observability/core" as const;

/** Níveis de log, do menos para o mais grave. */
export const LOG_LEVELS = ["debug", "info", "warn", "error", "fatal"] as const;

/** Papel do span: operação interna, requisição recebida (`server`) ou chamada feita (`client`). */
export const SPAN_KINDS = ["internal", "server", "client"] as const;

/** Resultado do span: não definido, sucesso ou erro. */
export const SPAN_STATUS_CODES = ["unset", "ok", "error"] as const;

/** Tipos de métrica suportados. */
export const METRIC_TYPES = ["counter", "gauge", "histogram"] as const;

/** Códigos de erro que o Viewer pode devolver na ingestão. */
export const INGEST_ERROR_CODES = [
  "unauthorized",
  "invalid_payload",
  "payload_too_large",
  "unsupported_version",
  "rate_limited",
  "internal_error",
] as const;

type IngestErrorCodeValue = (typeof INGEST_ERROR_CODES)[number];

/** Status HTTP correspondente a cada código de erro. */
export const INGEST_ERROR_STATUS = {
  unauthorized: 401,
  invalid_payload: 400,
  payload_too_large: 413,
  unsupported_version: 400,
  rate_limited: 429,
  internal_error: 500,
} as const satisfies Record<IngestErrorCodeValue, number>;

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
} as const satisfies Record<IngestErrorCodeValue, boolean>;
