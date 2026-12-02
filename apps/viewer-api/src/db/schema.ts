import type { Attributes, SpanEvent } from "@bella-observability/protocol";
import { sql } from "drizzle-orm";
import {
  bigserial,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

/** Contas do painel (V12). */
export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  /** Formato `scrypt$N$r$p$salt$hash` (Q24). */
  passwordHash: text("password_hash").notNull(),
  createdAt: createdAt(),
});

/** Projetos (V14). Quem acessa cada um fica em {@link projectMembers} (M14). */
export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /**
     * Dono no modelo antigo, antes do M14. **Não use**: o acesso vem de {@link projectMembers}.
     * Fica, opcional, só durante a troca de versão (expand/contract): o código anterior ao M14 ainda
     * lê e grava esta coluna. Sai na migration seguinte, que copia o que faltar e apaga a coluna.
     */
    legacyUserId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("projects_user_idx").on(t.legacyUserId)],
);

/** Papéis num projeto (M14): `owner` gerencia tudo; `viewer` só lê. */
export const PROJECT_ROLES = ["owner", "viewer"] as const;
export type ProjectRole = (typeof PROJECT_ROLES)[number];

/** Membros de cada projeto (M14). Todo projeto tem pelo menos um `owner`. */
export const projectMembers = pgTable(
  "project_members",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role", { enum: PROJECT_ROLES }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.projectId, t.userId] }),
    index("project_members_user_idx").on(t.userId),
    check("project_members_role_check", sql`${t.role} in ('owner', 'viewer')`),
  ],
);

/** API keys dos projetos (V09). Só o hash SHA-256 é guardado (Q24). */
export const apiKeys = pgTable(
  "api_keys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    /** Começo visível da key (ex.: `bella_3f9aK2`), para o usuário reconhecer qual é. */
    prefix: text("prefix").notNull(),
    keyHash: text("key_hash").notNull().unique(),
    createdAt: createdAt(),
    /** `null` = ativa. */
    revokedAt: ts("revoked_at"),
  },
  (t) => [index("api_keys_project_idx").on(t.projectId)],
);

/** Logs recebidos em `/v1/ingest`. */
export const logs = pgTable(
  "logs",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    service: text("service").notNull(),
    environment: text("environment"),
    timestamp: ts("timestamp").notNull(),
    level: text("level").notNull(),
    message: text("message").notNull(),
    attributes: jsonb("attributes").$type<Attributes>(),
    traceId: text("trace_id"),
    spanId: text("span_id"),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("logs_project_time_idx").on(t.projectId, t.timestamp.desc()),
    index("logs_trace_idx").on(t.traceId),
  ],
);

/** Spans recebidos em `/v1/ingest`. */
export const spans = pgTable(
  "spans",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    traceId: text("trace_id").notNull(),
    spanId: text("span_id").notNull(),
    parentSpanId: text("parent_span_id"),
    service: text("service").notNull(),
    environment: text("environment"),
    name: text("name").notNull(),
    kind: text("kind").notNull(),
    startTime: ts("start_time").notNull(),
    endTime: ts("end_time").notNull(),
    durationMs: doublePrecision("duration_ms").notNull(),
    statusCode: text("status_code").notNull(),
    statusMessage: text("status_message"),
    attributes: jsonb("attributes").$type<Attributes>(),
    events: jsonb("events").$type<SpanEvent[]>(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.projectId, t.traceId, t.spanId] }),
    index("spans_project_time_idx").on(t.projectId, t.startTime.desc()),
  ],
);

/** Dados de um histogram guardados em JSON. */
export interface HistogramData {
  count: number;
  sum: number;
  min: number;
  max: number;
  bounds: number[];
  bucketCounts: number[];
}

/** Pontos de métricas recebidos em `/v1/ingest`. */
export const metrics = pgTable(
  "metrics",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    service: text("service").notNull(),
    environment: text("environment"),
    name: text("name").notNull(),
    type: text("type").notNull(),
    timestamp: ts("timestamp").notNull(),
    unit: text("unit"),
    /** Counter e gauge. */
    value: doublePrecision("value"),
    /** Só histogram. */
    histogram: jsonb("histogram").$type<HistogramData>(),
    attributes: jsonb("attributes").$type<Attributes>(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("metrics_project_name_time_idx").on(t.projectId, t.name, t.timestamp.desc())],
);

/**
 * Contador de requisições de ingestão por projeto e por janela de 1 minuto (rate limiting).
 * Fica no banco, e não em memória, porque na Vercel cada função serverless tem a sua.
 */
export const ingestWindows = pgTable(
  "ingest_windows",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    windowStart: timestamp("window_start", { withTimezone: true, mode: "date" }).notNull(),
    requests: integer("requests").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.windowStart] })],
);
