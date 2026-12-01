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
