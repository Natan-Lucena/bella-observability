import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";

import { generateApiKey } from "../src/auth/api-key.js";
import type { Db } from "../src/db/client.js";
import * as schema from "../src/db/schema.js";

export const JWT_SECRET = "segredo-de-teste-com-mais-de-32-caracteres";

const MIGRATIONS = fileURLToPath(new URL("../drizzle", import.meta.url));

/** Postgres real (PGlite, em WebAssembly) em memória, com as migrations aplicadas. */
export async function createTestDb(): Promise<{ db: Db; close: () => Promise<void> }> {
  const client = new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: MIGRATIONS });
  return { db: db as unknown as Db, close: () => client.close() };
}

/** Cria usuário, projeto e uma API key ativa. */
export async function seedProject(db: Db, name = "loja") {
  const [user] = await db
    .insert(schema.users)
    .values({ email: `${name}-${crypto.randomUUID()}@teste.dev`, passwordHash: "x" })
    .returning();
  const [project] = await db.insert(schema.projects).values({ name }).returning();
  await db
    .insert(schema.projectMembers)
    .values({ projectId: project!.id, userId: user!.id, role: "owner" });
  const { key, prefix, hash } = generateApiKey();
  const [apiKey] = await db
    .insert(schema.apiKeys)
    .values({ projectId: project!.id, prefix, keyHash: hash })
    .returning();
  return { projectId: project!.id, key, apiKeyId: apiKey!.id };
}

export const RESOURCE = {
  service: "loja-api",
  environment: "test",
  sdk: { name: "@bella-observability/core", version: "0.0.0-dev" },
} as const;

export const TRACE_ID = "4bf92f3577b34da6a3ce929d0e0e4736";

/** Lote válido com um de cada tipo de evento. */
export function fullBatch() {
  return {
    protocolVersion: 1,
    sentAt: "2026-11-30T18:42:11.000Z",
    resource: RESOURCE,
    logs: [
      {
        timestamp: "2026-11-30T18:42:07.123Z",
        level: "info",
        message: "pedido criado",
        attributes: { pedidoId: 42 },
        traceId: TRACE_ID,
        spanId: "00f067aa0ba902b7",
      },
    ],
    spans: [
      {
        traceId: TRACE_ID,
        spanId: "00f067aa0ba902b7",
        name: "POST /pedidos",
        kind: "server",
        startTime: "2026-11-30T18:42:07.100Z",
        endTime: "2026-11-30T18:42:07.180Z",
        status: { code: "error", message: "estoque" },
        events: [{ name: "exception", timestamp: "2026-11-30T18:42:07.170Z" }],
      },
    ],
    metrics: [
      {
        type: "counter",
        name: "pedidos",
        timestamp: "2026-11-30T18:42:10.000Z",
        value: 3,
      },
      {
        type: "histogram",
        name: "latencia",
        unit: "ms",
        timestamp: "2026-11-30T18:42:10.000Z",
        count: 1,
        sum: 80,
        min: 80,
        max: 80,
        bounds: [100],
        bucketCounts: [1, 0],
      },
    ],
  };
}
