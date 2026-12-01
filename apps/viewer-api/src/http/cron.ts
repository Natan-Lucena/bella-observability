import { lt } from "drizzle-orm";
import { Router } from "express";

import type { Db } from "../db/client.js";
import { ingestWindows, logs, metrics, spans } from "../db/schema.js";
import { observer } from "../observability.js";
import { ApiError } from "./errors.js";

/** Eventos mais antigos que isso são apagados (decisão Q13). */
export const RETENTION_DAYS = 30;

/**
 * `GET /api/cron/cleanup`: apaga eventos com mais de 30 dias (V15).
 *
 * Chamado pela Vercel Cron, que envia `Authorization: Bearer <CRON_SECRET>`. Sem `CRON_SECRET`
 * configurado, a rota fica desligada.
 */
export function cronRouter(db: Db, cronSecret: string | undefined, now: () => Date): Router {
  const router = Router();

  router.get("/cleanup", async (req, res) => {
    if (!cronSecret || req.get("authorization") !== `Bearer ${cronSecret}`) {
      throw new ApiError("unauthorized", "rota restrita à Vercel Cron");
    }
    const cutoff = new Date(now().getTime() - RETENTION_DAYS * 24 * 60 * 60 * 1000);
    const [deletedLogs, deletedSpans, deletedMetrics] = await Promise.all([
      db.delete(logs).where(lt(logs.timestamp, cutoff)).returning({ id: logs.id }),
      db.delete(spans).where(lt(spans.startTime, cutoff)).returning({ id: spans.spanId }),
      db.delete(metrics).where(lt(metrics.timestamp, cutoff)).returning({ id: metrics.id }),
      // Contadores do rate limiting só importam no minuto corrente.
      db
        .delete(ingestWindows)
        .where(lt(ingestWindows.windowStart, new Date(now().getTime() - 3600_000))),
    ]);
    const deleted = {
      logs: deletedLogs.length,
      spans: deletedSpans.length,
      metrics: deletedMetrics.length,
    };
    observer()?.logger.info("limpeza de retenção concluída", { cutoff, deleted });
    res.json({ cutoff: cutoff.toISOString(), deleted });
  });

  return router;
}
