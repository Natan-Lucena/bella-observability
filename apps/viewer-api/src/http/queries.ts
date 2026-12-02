import { LOG_LEVELS } from "@bella-observability/protocol/constants";
import {
  and,
  asc,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNotNull,
  lt,
  lte,
  ne,
  type SQL,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Router } from "express";
import { z } from "zod";

import type { Db } from "../db/client.js";
import { type HistogramData, logs, metrics, spans } from "../db/schema.js";
import { ApiError, parseOr400 } from "./errors.js";
import { memberProjectId } from "./projects.js";

const HOUR = 60 * 60 * 1000;

const Window = z.object({
  from: z.iso.datetime().pipe(z.coerce.date()).optional(),
  to: z.iso.datetime().pipe(z.coerce.date()).optional(),
});
const Limit = z.coerce.number().int().min(1).max(200).default(50);

const LogsQuery = Window.extend({
  level: z
    .string()
    .transform((value) => value.split(","))
    .pipe(z.array(z.enum(LOG_LEVELS)))
    .optional(),
  q: z.string().trim().min(1).max(200).optional(),
  service: z.string().optional(),
  traceId: z.string().optional(),
  cursor: z.string().optional(),
  limit: Limit,
});

const TracesQuery = Window.extend({
  service: z.string().optional(),
  status: z.enum(["ok", "error"]).optional(),
  /** `recent` (padrão, paginável) ou `slowest` (mais lentos primeiro, sem paginação). */
  sort: z.enum(["recent", "slowest"]).default("recent"),
  cursor: z.iso.datetime().pipe(z.coerce.date()).optional(),
  limit: Limit,
});

const SeriesQuery = Window.extend({
  buckets: z.coerce.number().int().min(1).max(500).default(60),
  /** Atributo para separar a série (ex.: `status`): uma série por valor. */
  by: z.string().min(1).max(100).optional(),
});

/** Intervalos da série de volume de logs no resumo (sparkline dos cards de projeto). */
const SUMMARY_BUCKETS = 24;

/** Cursor opaco da paginação de logs: posição `(timestamp, id)` do último item recebido. */
const encodeCursor = (timestamp: Date, id: number) =>
  Buffer.from(`${timestamp.toISOString()}|${id}`).toString("base64url");

function decodeCursor(cursor: string): { timestamp: Date; id: number } {
  const [iso, id] = Buffer.from(cursor, "base64url").toString().split("|");
  const timestamp = new Date(iso ?? "");
  if (Number.isNaN(timestamp.getTime()) || !Number.isInteger(Number(id))) {
    throw new ApiError("validation_error", "cursor inválido");
  }
  return { timestamp, id: Number(id) };
}

const iso = (date: Date) => date.toISOString();

/** Consultas do painel (V03–V06), montadas em `/api/projects/:projectId`, com JWT. */
export function queriesRouter(db: Db): Router {
  const router = Router({ mergeParams: true });

  /** Logs mais recentes primeiro, com filtros e paginação por cursor (V03). */
  router.get("/logs", async (req, res) => {
    const projectId = await memberProjectId(db, res, req.params);
    const query = parseOr400(LogsQuery, req.query);
    const where: SQL[] = [eq(logs.projectId, projectId)];
    if (query.level) where.push(inArray(logs.level, query.level));
    if (query.q) where.push(ilike(logs.message, `%${query.q}%`));
    if (query.service) where.push(eq(logs.service, query.service));
    if (query.traceId) where.push(eq(logs.traceId, query.traceId));
    if (query.from) where.push(gte(logs.timestamp, query.from));
    if (query.to) where.push(lte(logs.timestamp, query.to));
    if (query.cursor) {
      const { timestamp, id } = decodeCursor(query.cursor);
      where.push(sql`(${logs.timestamp}, ${logs.id}) < (${timestamp}, ${id})`);
    }

    const rows = await db
      .select()
      .from(logs)
      .where(and(...where))
      .orderBy(desc(logs.timestamp), desc(logs.id))
      .limit(query.limit + 1);
    const page = rows.slice(0, query.limit);
    const last = page.at(-1);

    res.json({
      items: page.map(({ projectId: _p, receivedAt: _r, ...log }) => ({
        ...log,
        timestamp: iso(log.timestamp),
      })),
      nextCursor: rows.length > query.limit && last ? encodeCursor(last.timestamp, last.id) : null,
    });
  });

  /** Lista de traces, um por linha, mais recentes primeiro (V04). */
  router.get("/traces", async (req, res) => {
    const projectId = await memberProjectId(db, res, req.params);
    const query = parseOr400(TracesQuery, req.query);
    const where: SQL[] = [eq(spans.projectId, projectId)];
    if (query.from) where.push(gte(spans.startTime, query.from));
    if (query.to) where.push(lte(spans.startTime, query.to));
    if (query.service) where.push(eq(spans.service, query.service));

    const start = sql<Date>`min(${spans.startTime})`.mapWith(spans.startTime);
    const hasError = sql<boolean>`bool_or(${spans.statusCode} = 'error')`;
    const duration =
      sql<number>`extract(epoch from (max(${spans.endTime}) - min(${spans.startTime}))) * 1000`.mapWith(
        Number,
      );
    const slowest = query.sort === "slowest";
    const having: SQL[] = [];
    if (query.cursor && !slowest) having.push(lt(start, query.cursor));
    if (query.status) having.push(query.status === "error" ? hasError : sql`not ${hasError}`);

    const rows = await db
      .select({
        traceId: spans.traceId,
        startTime: start,
        durationMs: duration,
        rootName: sql<string>`coalesce(
          (array_agg(${spans.name} order by ${spans.startTime}) filter (where ${spans.parentSpanId} is null))[1],
          (array_agg(${spans.name} order by ${spans.startTime}))[1])`,
        services: sql<string[]>`array_agg(distinct ${spans.service})`,
        spanCount: sql<number>`count(*)`.mapWith(Number),
        hasError,
      })
      .from(spans)
      .where(and(...where))
      .groupBy(spans.traceId)
      .having(having.length > 0 ? and(...having) : undefined)
      .orderBy(slowest ? desc(duration) : desc(start))
      .limit(query.limit + 1);
    const page = rows.slice(0, query.limit);

    res.json({
      items: page.map((trace) => ({
        ...trace,
        startTime: iso(trace.startTime),
        status: trace.hasError ? "error" : "ok",
      })),
      nextCursor: !slowest && rows.length > query.limit ? iso(page.at(-1)!.startTime) : null,
    });
  });

  /** Um trace completo: todos os spans (para o waterfall) e os logs ligados a ele (V05). */
  router.get("/traces/:traceId", async (req, res) => {
    const projectId = await memberProjectId(db, res, req.params);
    const { traceId } = parseOr400(z.object({ traceId: z.string().min(1) }), req.params);
    const [spanRows, logRows] = await Promise.all([
      db
        .select()
        .from(spans)
        .where(and(eq(spans.projectId, projectId), eq(spans.traceId, traceId)))
        .orderBy(asc(spans.startTime)),
      db
        .select()
        .from(logs)
        .where(and(eq(logs.projectId, projectId), eq(logs.traceId, traceId)))
        .orderBy(asc(logs.timestamp), asc(logs.id)),
    ]);
    if (spanRows.length === 0 && logRows.length === 0) {
      throw new ApiError("not_found", "trace não encontrado");
    }
    res.json({
      traceId,
      spans: spanRows.map(({ projectId: _p, receivedAt: _r, ...span }) => ({
        ...span,
        startTime: iso(span.startTime),
        endTime: iso(span.endTime),
      })),
      logs: logRows.map(({ projectId: _p, receivedAt: _r, ...log }) => ({
        ...log,
        timestamp: iso(log.timestamp),
      })),
    });
  });

  /** Métricas que o projeto já enviou (V06). */
  router.get("/metrics", async (req, res) => {
    const projectId = await memberProjectId(db, res, req.params);
    const lastSeen = sql<Date>`max(${metrics.timestamp})`.mapWith(metrics.timestamp);
    const rows = await db
      .select({ name: metrics.name, type: metrics.type, unit: metrics.unit, lastSeen })
      .from(metrics)
      .where(eq(metrics.projectId, projectId))
      .groupBy(metrics.name, metrics.type, metrics.unit)
      .orderBy(asc(metrics.name));
    res.json({ items: rows.map((row) => ({ ...row, lastSeen: iso(row.lastSeen) })) });
  });

  /**
   * Série temporal de uma métrica, em `buckets` intervalos iguais (V06). Padrão: última hora.
   * counter = soma do intervalo; gauge = último valor; histogram = contagem, média, p50 e p95.
   */
  router.get("/metrics/:name", async (req, res) => {
    const projectId = await memberProjectId(db, res, req.params);
    const { name } = parseOr400(z.object({ name: z.string().min(1) }), req.params);
    const query = parseOr400(SeriesQuery, req.query);
    const to = query.to ?? new Date();
    const from = query.from ?? new Date(to.getTime() - HOUR);

    const points = await db
      .select()
      .from(metrics)
      .where(
        and(
          eq(metrics.projectId, projectId),
          eq(metrics.name, name),
          gte(metrics.timestamp, from),
          lte(metrics.timestamp, to),
        ),
      )
      .orderBy(asc(metrics.timestamp))
      .limit(20_000);
    if (points.length === 0) throw new ApiError("not_found", "sem dados dessa métrica no período");

    const type = points[0]!.type;
    const width = Math.max(1, (to.getTime() - from.getTime()) / query.buckets);
    const toSeries = (selected: typeof points) => {
      const buckets = Array.from({ length: query.buckets }, (): typeof points => []);
      for (const point of selected) {
        const index = Math.min(
          query.buckets - 1,
          Math.floor((point.timestamp.getTime() - from.getTime()) / width),
        );
        buckets[index]!.push(point);
      }
      return buckets.map((values, i) => ({
        timestamp: iso(new Date(from.getTime() + i * width)),
        ...aggregate(type, values),
      }));
    };

    // Com `by`, uma série por valor do atributo (ex.: jobs_processados por status).
    const groups = new Map<string, typeof points>();
    if (query.by) {
      for (const point of points) {
        const key = String(point.attributes?.[query.by] ?? "(sem valor)");
        groups.set(key, [...(groups.get(key) ?? []), point]);
      }
    }

    res.json({
      name,
      type,
      unit: points[0]!.unit,
      from: iso(from),
      to: iso(to),
      points: toSeries(points),
      ...(query.by && {
        by: query.by,
        series: [...groups].map(([key, values]) => ({ key, points: toSeries(values) })),
      }),
    });
  });

  /** Números do Painel: logs, erros, traces e p95 da duração dos traces no período (padrão 24h). */
  router.get("/summary", async (req, res) => {
    const projectId = await memberProjectId(db, res, req.params);
    const query = parseOr400(Window, req.query);
    const to = query.to ?? new Date();
    const from = query.from ?? new Date(to.getTime() - 24 * HOUR);

    const [logStats, spanStats] = await Promise.all([
      db
        .select({
          logs: sql<number>`count(*)`.mapWith(Number),
          errors: sql<number>`count(*) filter (where ${logs.level} in ('error', 'fatal'))`.mapWith(
            Number,
          ),
        })
        .from(logs)
        .where(
          and(eq(logs.projectId, projectId), gte(logs.timestamp, from), lte(logs.timestamp, to)),
        ),
      db
        .select({
          traces: sql<number>`count(distinct ${spans.traceId})`.mapWith(Number),
          errorTraces:
            sql<number>`count(distinct ${spans.traceId}) filter (where ${spans.statusCode} = 'error')`.mapWith(
              Number,
            ),
          p95DurationMs: sql<
            number | null
          >`percentile_cont(0.95) within group (order by ${spans.durationMs}) filter (where ${spans.parentSpanId} is null)`.mapWith(
            (value) => (value === null ? null : Number(value)),
          ),
        })
        .from(spans)
        .where(
          and(eq(spans.projectId, projectId), gte(spans.startTime, from), lte(spans.startTime, to)),
        ),
    ]);

    // Volume de logs em intervalos iguais (sparkline) e serviços vistos no período (filtros).
    const widthMs = Math.max(1, (to.getTime() - from.getTime()) / SUMMARY_BUCKETS);
    const bucket =
      sql<number>`floor(extract(epoch from (${logs.timestamp} - ${from}::timestamptz)) * 1000 / ${widthMs})`.mapWith(
        Number,
      );
    const [volume, logServices, spanServices] = await Promise.all([
      db
        .select({ bucket, count: sql<number>`count(*)`.mapWith(Number) })
        .from(logs)
        .where(
          and(eq(logs.projectId, projectId), gte(logs.timestamp, from), lte(logs.timestamp, to)),
        )
        // Agrupa pela 1ª coluna: repetir a expressão geraria parâmetros diferentes no SQL.
        .groupBy(sql`1`),
      db
        .selectDistinct({ service: logs.service })
        .from(logs)
        .where(
          and(eq(logs.projectId, projectId), gte(logs.timestamp, from), lte(logs.timestamp, to)),
        ),
      db
        .selectDistinct({ service: spans.service })
        .from(spans)
        .where(
          and(eq(spans.projectId, projectId), gte(spans.startTime, from), lte(spans.startTime, to)),
        ),
    ]);
    const logSeries = new Array<number>(SUMMARY_BUCKETS).fill(0);
    for (const row of volume) {
      logSeries[Math.min(SUMMARY_BUCKETS - 1, Math.max(0, row.bucket))]! += row.count;
    }
    const services = [...new Set([...logServices, ...spanServices].map((r) => r.service))].sort();

    res.json({
      from: iso(from),
      to: iso(to),
      ...logStats[0],
      ...spanStats[0],
      logSeries,
      services,
    });
  });

  /**
   * Mapa de serviços (M13): quem chama quem no período (padrão 24h). Uma aresta entre serviços é um
   * par pai → filho de spans de serviços diferentes; uma aresta para banco é um span `client` com
   * `db.system`. A latência é a do span de quem chama (o tempo que ele esperou).
   */
  router.get("/service-map", async (req, res) => {
    const projectId = await memberProjectId(db, res, req.params);
    const query = parseOr400(Window, req.query);
    const to = query.to ?? new Date();
    const from = query.from ?? new Date(to.getTime() - 24 * HOUR);
    const inWindow = and(
      eq(spans.projectId, projectId),
      gte(spans.startTime, from),
      lte(spans.startTime, to),
    );
    const toNumber = (value: unknown) => (value === null ? null : Number(value));

    // Entradas de cada serviço: spans raiz ou `server` (requisições que ele recebeu).
    const entry = sql`(${spans.parentSpanId} is null or ${spans.kind} = 'server')`;
    const parent = alias(spans, "parent");
    // Quem chama com um span `client` (fetch instrumentado) mede a espera; sem ele, vale o span de quem recebe.
    const callerMs = sql`case when ${parent.kind} = 'client' then ${parent.durationMs} else ${spans.durationMs} end`;
    const dbSystem = sql<string>`${spans.attributes}->>'db.system'`;

    const [serviceRows, callRows, dbRows] = await Promise.all([
      db
        .select({
          service: spans.service,
          requests: sql<number>`count(*) filter (where ${entry})`.mapWith(Number),
          errors:
            sql<number>`count(*) filter (where ${entry} and ${spans.statusCode} = 'error')`.mapWith(
              Number,
            ),
          avgMs: sql<number | null>`avg(${spans.durationMs}) filter (where ${entry})`.mapWith(
            toNumber,
          ),
        })
        .from(spans)
        .where(inWindow)
        .groupBy(spans.service),
      db
        .select({
          source: parent.service,
          target: spans.service,
          calls: sql<number>`count(*)`.mapWith(Number),
          errors:
            sql<number>`count(*) filter (where ${spans.statusCode} = 'error' or ${parent.statusCode} = 'error')`.mapWith(
              Number,
            ),
          avgMs: sql<number>`avg(${callerMs})`.mapWith(Number),
          p95Ms: sql<number>`percentile_cont(0.95) within group (order by ${callerMs})`.mapWith(
            Number,
          ),
        })
        .from(spans)
        .innerJoin(
          parent,
          and(
            eq(parent.projectId, spans.projectId),
            eq(parent.traceId, spans.traceId),
            eq(parent.spanId, spans.parentSpanId),
          ),
        )
        .where(and(inWindow, ne(parent.service, spans.service)))
        .groupBy(parent.service, spans.service),
      db
        .select({
          source: spans.service,
          target: dbSystem,
          calls: sql<number>`count(*)`.mapWith(Number),
          errors: sql<number>`count(*) filter (where ${spans.statusCode} = 'error')`.mapWith(
            Number,
          ),
          avgMs: sql<number>`avg(${spans.durationMs})`.mapWith(Number),
          p95Ms:
            sql<number>`percentile_cont(0.95) within group (order by ${spans.durationMs})`.mapWith(
              Number,
            ),
        })
        .from(spans)
        .where(and(inWindow, eq(spans.kind, "client"), isNotNull(dbSystem)))
        .groupBy(spans.service, dbSystem),
    ]);

    // Bancos têm id próprio (`db:postgresql`), para não colidir com um serviço de mesmo nome.
    const databases = new Map<string, { requests: number; errors: number; totalMs: number }>();
    for (const row of dbRows) {
      const total = databases.get(row.target) ?? { requests: 0, errors: 0, totalMs: 0 };
      databases.set(row.target, {
        requests: total.requests + row.calls,
        errors: total.errors + row.errors,
        totalMs: total.totalMs + row.avgMs * row.calls,
      });
    }
    const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);

    res.json({
      from: iso(from),
      to: iso(to),
      nodes: [
        ...serviceRows
          .map(({ service, ...stats }) => ({
            id: service,
            name: service,
            kind: "service",
            ...stats,
          }))
          .sort(byName),
        ...[...databases]
          .map(([name, { requests, errors, totalMs }]) => ({
            id: `db:${name}`,
            name,
            kind: "database",
            requests,
            errors,
            avgMs: totalMs / requests,
          }))
          .sort(byName),
      ],
      edges: [
        ...callRows.map((row) => ({ ...row, kind: "call" })),
        ...dbRows.map((row) => ({ ...row, target: `db:${row.target}`, kind: "database" })),
      ].sort((a, b) => b.calls - a.calls),
    });
  });

  return router;
}

type MetricRow = { value: number | null; histogram: HistogramData | null };

function aggregate(type: string, values: MetricRow[]) {
  if (values.length === 0) return { value: null };
  if (type === "counter") return { value: values.reduce((sum, p) => sum + (p.value ?? 0), 0) };
  if (type === "gauge") return { value: values.at(-1)!.value };

  const histograms = values.flatMap((p) => (p.histogram ? [p.histogram] : []));
  const count = histograms.reduce((sum, h) => sum + h.count, 0);
  const total = histograms.reduce((sum, h) => sum + h.sum, 0);
  const merged = mergeBuckets(histograms);
  return {
    count,
    avg: count > 0 ? total / count : null,
    p50: percentile(merged, count, 0.5),
    p95: percentile(merged, count, 0.95),
  };
}

function mergeBuckets(histograms: HistogramData[]): { bounds: number[]; counts: number[] } {
  const bounds = histograms[0]?.bounds ?? [];
  const counts = new Array<number>(bounds.length + 1).fill(0);
  for (const h of histograms) h.bucketCounts.forEach((n, i) => (counts[i]! += n));
  return { bounds, counts };
}

/** Percentil aproximado: limite superior do bucket onde ele cai (o último bucket usa o maior limite). */
function percentile(
  { bounds, counts }: { bounds: number[]; counts: number[] },
  total: number,
  p: number,
): number | null {
  if (total === 0) return null;
  let seen = 0;
  for (let i = 0; i < counts.length; i++) {
    seen += counts[i]!;
    if (seen >= p * total) return bounds[i] ?? bounds.at(-1) ?? null;
  }
  return bounds.at(-1) ?? null;
}
