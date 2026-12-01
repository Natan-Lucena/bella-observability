import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";

import { instrumentPool } from "../observability.js";
import * as schema from "./schema.js";

/**
 * Banco usado pela API. Qualquer driver Postgres do Drizzle serve: `node-postgres` em produção
 * (Neon ou Docker) e PGlite nos testes.
 */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

/** Conecta ao Postgres pela URL. */
export function createDb(databaseUrl: string): { db: Db; close: () => Promise<void> } {
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 5 });
  instrumentPool(pool);
  return { db: drizzle(pool, { schema }), close: () => pool.end() };
}

export { schema };
