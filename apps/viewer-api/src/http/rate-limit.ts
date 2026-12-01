import { sql } from "drizzle-orm";

import type { Db } from "../db/client.js";
import { ingestWindows } from "../db/schema.js";

/** Requisições de ingestão por minuto, por projeto, quando `INGEST_RATE_LIMIT` não é informado. */
export const DEFAULT_INGEST_RATE_LIMIT = 600;

const WINDOW_MS = 60_000;

/**
 * Conta mais uma requisição na janela de 1 minuto do projeto (janela fixa, no Postgres).
 * Devolve quantos segundos esperar se o limite foi passado, ou `null` se está liberado.
 */
export async function consumeIngestQuota(
  db: Db,
  projectId: string,
  limit: number,
  now: Date,
): Promise<number | null> {
  const windowStart = new Date(Math.floor(now.getTime() / WINDOW_MS) * WINDOW_MS);
  const [row] = await db
    .insert(ingestWindows)
    .values({ projectId, windowStart, requests: 1 })
    .onConflictDoUpdate({
      target: [ingestWindows.projectId, ingestWindows.windowStart],
      set: { requests: sql`${ingestWindows.requests} + 1` },
    })
    .returning({ requests: ingestWindows.requests });

  if ((row?.requests ?? 0) <= limit) return null;
  return Math.max(1, Math.ceil((windowStart.getTime() + WINDOW_MS - now.getTime()) / 1000));
}
