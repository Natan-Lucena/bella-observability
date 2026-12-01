import { type IngestAccepted, IngestBatchSchema } from "@bella-observability/protocol";
import { AUTH_HEADER, PROTOCOL_VERSION } from "@bella-observability/protocol/constants";
import { and, eq, isNull } from "drizzle-orm";
import { Router } from "express";

import { hashApiKey, parseBearerApiKey } from "../auth/api-key.js";
import type { Db } from "../db/client.js";
import { apiKeys, logs, metrics, spans } from "../db/schema.js";
import { observer } from "../observability.js";
import { ApiError } from "./errors.js";
import { consumeIngestQuota } from "./rate-limit.js";

/** Opções da ingestão. */
export interface IngestOptions {
  /** Requisições por minuto, por projeto. */
  rateLimit: number;
  now: () => Date;
}

/** `POST /v1/ingest`: recebe um `IngestBatch` da lib (V01, V11). */
export function ingestRouter(db: Db, options: IngestOptions): Router {
  const router = Router();

  router.post("/", async (req, res) => {
    const projectId = await authenticate(db, req.get(AUTH_HEADER));

    const retryAfter = await consumeIngestQuota(db, projectId, options.rateLimit, options.now());
    if (retryAfter !== null) {
      observer()?.metrics.counter("ingest_rate_limited").add(1, { project: projectId });
      res.set("retry-after", String(retryAfter));
      throw new ApiError(
        "rate_limited",
        `limite de ${options.rateLimit} requisições por minuto atingido; tente em ${retryAfter} s`,
      );
    }

    const body: unknown = req.body;
    const version = (body as { protocolVersion?: unknown } | null)?.protocolVersion;
    if (version !== undefined && version !== PROTOCOL_VERSION) {
      throw new ApiError(
        "unsupported_version",
        `versão de protocolo ${String(version)} não suportada; use ${PROTOCOL_VERSION}`,
      );
    }

    const parsed = IngestBatchSchema.safeParse(body);
    if (!parsed.success) {
      const issues = parsed.error.issues
        .slice(0, 3)
        .map((issue) => `${issue.path.join(".") || "(raiz)"}: ${issue.message}`)
        .join("; ");
      throw new ApiError("invalid_payload", issues);
    }

    const {
      resource,
      logs: logRecords = [],
      spans: spanRecords = [],
      metrics: points = [],
    } = parsed.data;
    const origin = {
      projectId,
      service: resource.service,
      environment: resource.environment ?? null,
    };

    await db.transaction(async (tx) => {
      if (logRecords.length > 0) {
        await tx.insert(logs).values(
          logRecords.map((log) => ({
            ...origin,
            timestamp: new Date(log.timestamp),
            level: log.level,
            message: log.message,
            attributes: log.attributes ?? null,
            traceId: log.traceId ?? null,
            spanId: log.spanId ?? null,
          })),
        );
      }
      if (spanRecords.length > 0) {
        await tx
          .insert(spans)
          .values(
            spanRecords.map((span) => ({
              ...origin,
              traceId: span.traceId,
              spanId: span.spanId,
              parentSpanId: span.parentSpanId ?? null,
              name: span.name,
              kind: span.kind,
              startTime: new Date(span.startTime),
              endTime: new Date(span.endTime),
              durationMs: Date.parse(span.endTime) - Date.parse(span.startTime),
              statusCode: span.status.code,
              statusMessage: span.status.message ?? null,
              attributes: span.attributes ?? null,
              events: span.events ?? null,
            })),
          )
          // Reenvio do mesmo span (ex.: retry depois de timeout) não duplica.
          .onConflictDoNothing();
      }
      if (points.length > 0) {
        await tx.insert(metrics).values(
          points.map((point) => ({
            ...origin,
            name: point.name,
            type: point.type,
            timestamp: new Date(point.timestamp),
            unit: point.unit ?? null,
            attributes: point.attributes ?? null,
            ...(point.type === "histogram"
              ? {
                  value: null,
                  histogram: {
                    count: point.count,
                    sum: point.sum,
                    min: point.min,
                    max: point.max,
                    bounds: point.bounds,
                    bucketCounts: point.bucketCounts,
                  },
                }
              : { value: point.value, histogram: null }),
          })),
        );
      }
    });

    const bella = observer();
    if (bella) {
      const counter = bella.metrics.counter("ingest_events", { unit: "events" });
      if (logRecords.length > 0)
        counter.add(logRecords.length, { type: "logs", service: resource.service });
      if (spanRecords.length > 0)
        counter.add(spanRecords.length, { type: "spans", service: resource.service });
      if (points.length > 0)
        counter.add(points.length, { type: "metrics", service: resource.service });
      bella.tracer.activeSpan()?.setAttributes({
        "bella.project_id": projectId,
        "bella.service": resource.service,
        "bella.logs": logRecords.length,
        "bella.spans": spanRecords.length,
        "bella.metrics": points.length,
      });
    }

    const accepted: IngestAccepted = {
      accepted: { logs: logRecords.length, spans: spanRecords.length, metrics: points.length },
    };
    res.status(202).json(accepted);
  });

  return router;
}

/** Valida a API key e devolve o projeto dono dela. */
async function authenticate(db: Db, header: string | undefined): Promise<string> {
  const key = parseBearerApiKey(header);
  if (!key) {
    throw new ApiError("unauthorized", "envie a API key no header Authorization: Bearer bella_...");
  }
  const [found] = await db
    .select({ projectId: apiKeys.projectId })
    .from(apiKeys)
    .where(and(eq(apiKeys.keyHash, hashApiKey(key)), isNull(apiKeys.revokedAt)))
    .limit(1);
  if (!found) throw new ApiError("unauthorized", "API key inválida ou revogada");
  return found.projectId;
}
