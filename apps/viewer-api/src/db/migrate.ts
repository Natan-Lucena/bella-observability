import { migrate } from "drizzle-orm/node-postgres/migrator";

import { loadEnv } from "../env.js";
import { createDb } from "./client.js";

/** Aplica as migrations de `drizzle/` no banco de `DATABASE_URL`. */
const env = loadEnv();
const { db, close } = createDb(env.DATABASE_URL);
await migrate(db as Parameters<typeof migrate>[0], { migrationsFolder: "./drizzle" });
await close();
console.warn("migrations aplicadas");
