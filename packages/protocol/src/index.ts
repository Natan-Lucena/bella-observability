/**
 * @bella-observability/protocol
 *
 * Contrato de dados entre a biblioteca (`@bella-observability/core`) e o Bella Viewer.
 * A lib produz um `IngestBatch`; o Viewer o recebe em `POST /v1/ingest`.
 *
 * Este pacote contém SOMENTE tipos e constantes: nenhuma lógica.
 *
 * RASCUNHO: os formatos abaixo estão em discussão (ver docs/features.md, Q15 e Q16).
 */

// ---------------------------------------------------------------------------
// Versão e transporte
// ---------------------------------------------------------------------------

/** Versão do protocolo. Muda quando houver quebra de compatibilidade no payload. */
export const PROTOCOL_VERSION = 1 as const;
export type ProtocolVersion = typeof PROTOCOL_VERSION;

/** Rota de ingestão exposta pelo Viewer. */
export const INGEST_PATH = "/v1/ingest" as const;

/** Header que carrega a API key (`Authorization: Bearer <key>`). */
export const AUTH_HEADER = "authorization" as const;

/**
 * Tamanho máximo de um lote em bytes (JSON serializado).
 * Fica abaixo do limite de ~4,5 MB do corpo de requisição das funções da Vercel.
 */
export const MAX_BATCH_BYTES = 4 * 1024 * 1024;

// ---------------------------------------------------------------------------
// Tipos base
// ---------------------------------------------------------------------------

/** Instante em milissegundos desde a epoch Unix (pode ter fração para spans curtos). */
export type EpochMillis = number;

/** Valor aceito em atributos de logs, spans e métricas. */
export type AttributeValue = string | number | boolean | null;

/** Pares chave/valor livres anexados a um evento. */
export type Attributes = Record<string, AttributeValue>;

/** Quem está enviando os dados: identifica o serviço dentro do projeto. */
export interface Resource {
  /** Nome do serviço (ex.: "loja-api", "loja-worker"). */
  service: string;
  /** Versão do serviço instrumentado. */
  version?: string;
  /** Ambiente (ex.: "dev", "prod"). */
  environment?: string;
  /** Hostname ou ID da instância. */
  host?: string;
  /** SDK que gerou os dados. */
  sdk: {
    name: "@bella-observability/core";
    version: string;
  };
}

// ---------------------------------------------------------------------------
// Logs
// ---------------------------------------------------------------------------

export const LOG_LEVELS = ["debug", "info", "warn", "error", "fatal"] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

export interface LogRecord {
  timestamp: EpochMillis;
  level: LogLevel;
  message: string;
  attributes?: Attributes;
  /** Preenchidos quando o log é emitido dentro de um span (correlação log ↔ trace). */
  traceId?: string;
  spanId?: string;
}

// ---------------------------------------------------------------------------
// Traces
// ---------------------------------------------------------------------------

export const SPAN_KINDS = ["internal", "server", "client"] as const;
export type SpanKind = (typeof SPAN_KINDS)[number];

export const SPAN_STATUS_CODES = ["unset", "ok", "error"] as const;
export type SpanStatusCode = (typeof SPAN_STATUS_CODES)[number];

export interface SpanStatus {
  code: SpanStatusCode;
  message?: string;
}

/** Evento pontual dentro de um span (ex.: exceção capturada). */
export interface SpanEvent {
  name: string;
  timestamp: EpochMillis;
  attributes?: Attributes;
}

export interface SpanRecord {
  /** 32 caracteres hexadecimais. */
  traceId: string;
  /** 16 caracteres hexadecimais. */
  spanId: string;
  /** Ausente no span raiz do trace. */
  parentSpanId?: string;
  name: string;
  kind: SpanKind;
  startTime: EpochMillis;
  endTime: EpochMillis;
  status: SpanStatus;
  attributes?: Attributes;
  events?: SpanEvent[];
}

// ---------------------------------------------------------------------------
// Métricas
// ---------------------------------------------------------------------------

export const METRIC_TYPES = ["counter", "gauge", "histogram"] as const;
export type MetricType = (typeof METRIC_TYPES)[number];

interface MetricBase {
  name: string;
  timestamp: EpochMillis;
  unit?: string;
  description?: string;
  attributes?: Attributes;
}

/** Incremento acumulado desde o último envio. */
export interface CounterPoint extends MetricBase {
  type: "counter";
  value: number;
}

/** Valor instantâneo. */
export interface GaugePoint extends MetricBase {
  type: "gauge";
  value: number;
}

/** Distribuição agregada desde o último envio. */
export interface HistogramPoint extends MetricBase {
  type: "histogram";
  count: number;
  sum: number;
  min: number;
  max: number;
  /** Limites superiores dos buckets (ex.: [5, 10, 50, 100, 500]). */
  bounds: number[];
  /** Contagem por bucket; tamanho = bounds.length + 1 (o último é +Infinity). */
  bucketCounts: number[];
}

export type MetricPoint = CounterPoint | GaugePoint | HistogramPoint;

// ---------------------------------------------------------------------------
// Ingestão
// ---------------------------------------------------------------------------

/** Corpo de `POST /v1/ingest`. */
export interface IngestBatch {
  protocolVersion: ProtocolVersion;
  sentAt: EpochMillis;
  resource: Resource;
  logs?: LogRecord[];
  spans?: SpanRecord[];
  metrics?: MetricPoint[];
}

/** Resposta `202 Accepted`. */
export interface IngestAccepted {
  accepted: {
    logs: number;
    spans: number;
    metrics: number;
  };
}

/**
 * Códigos de erro do Viewer.
 * A lib usa o código para decidir se faz retry:
 * - não faz retry: `unauthorized`, `invalid_payload`, `payload_too_large`, `unsupported_version`
 * - faz retry com backoff: `rate_limited`, `internal_error`
 */
export const INGEST_ERROR_CODES = [
  "unauthorized",
  "invalid_payload",
  "payload_too_large",
  "unsupported_version",
  "rate_limited",
  "internal_error",
] as const;
export type IngestErrorCode = (typeof INGEST_ERROR_CODES)[number];

export interface IngestError {
  error: {
    code: IngestErrorCode;
    message: string;
  };
}

export type IngestResponse = IngestAccepted | IngestError;
