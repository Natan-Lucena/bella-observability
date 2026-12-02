/** Respostas da Viewer API (ver apps/viewer-api/README.md). */

export type LogLevel = "debug" | "info" | "warn" | "error" | "fatal";
export const LOG_LEVELS: LogLevel[] = ["debug", "info", "warn", "error", "fatal"];

export type Attributes = Record<string, string | number | boolean | null>;

export interface User {
  id: string;
  email: string;
}

/** Papel do usuário num projeto (M14): `owner` gerencia tudo; `viewer` só lê. */
export type ProjectRole = "owner" | "viewer";

export interface Project {
  id: string;
  name: string;
  createdAt: string;
  /** Papel do usuário logado neste projeto. */
  role: ProjectRole;
}

export interface ProjectMember {
  userId: string;
  email: string;
  role: ProjectRole;
  createdAt: string;
}

export interface ApiKeyInfo {
  id: string;
  prefix: string;
  createdAt: string;
  revokedAt: string | null;
}

/** Key recém-gerada: o campo `key` só existe nesta resposta. */
export interface NewApiKey extends ApiKeyInfo {
  key: string;
}

export interface LogItem {
  id: number;
  service: string;
  environment: string | null;
  timestamp: string;
  level: LogLevel;
  message: string;
  attributes: Attributes | null;
  traceId: string | null;
  spanId: string | null;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface TraceSummary {
  traceId: string;
  startTime: string;
  durationMs: number;
  rootName: string;
  services: string[];
  spanCount: number;
  status: "ok" | "error";
}

export interface SpanEvent {
  name: string;
  timestamp: string;
  attributes?: Attributes;
}

export interface SpanItem {
  traceId: string;
  spanId: string;
  parentSpanId: string | null;
  service: string;
  environment: string | null;
  name: string;
  kind: "internal" | "server" | "client";
  startTime: string;
  endTime: string;
  durationMs: number;
  statusCode: "unset" | "ok" | "error";
  statusMessage: string | null;
  attributes: Attributes | null;
  events: SpanEvent[] | null;
}

export interface TraceDetail {
  traceId: string;
  spans: SpanItem[];
  logs: LogItem[];
}

export type MetricType = "counter" | "gauge" | "histogram";

export interface MetricInfo {
  name: string;
  type: MetricType;
  unit: string | null;
  lastSeen: string;
}

export interface MetricPoint {
  timestamp: string;
  value?: number | null;
  count?: number;
  avg?: number | null;
  p50?: number | null;
  p95?: number | null;
}

export interface MetricSeries {
  name: string;
  type: MetricType;
  unit: string | null;
  from: string;
  to: string;
  points: MetricPoint[];
  by?: string;
  series?: Array<{ key: string; points: MetricPoint[] }>;
}

export interface Summary {
  from: string;
  to: string;
  logs: number;
  errors: number;
  traces: number;
  errorTraces: number;
  p95DurationMs: number | null;
  logSeries: number[];
  services: string[];
}

/** Nó do mapa de serviços: um serviço instrumentado ou um banco (`db:postgresql`). */
export interface ServiceMapNode {
  id: string;
  name: string;
  kind: "service" | "database";
  /** Requisições recebidas (spans raiz ou `server`); para bancos, consultas recebidas. */
  requests: number;
  errors: number;
  avgMs: number | null;
}

/** Ligação do mapa: `call` entre serviços ou `database` (serviço → banco). */
export interface ServiceMapEdge {
  source: string;
  target: string;
  kind: "call" | "database";
  calls: number;
  errors: number;
  avgMs: number;
  p95Ms: number;
}

export interface ServiceMap {
  from: string;
  to: string;
  nodes: ServiceMapNode[];
  edges: ServiceMapEdge[];
}
