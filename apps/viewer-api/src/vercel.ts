import { createApp } from "./app.js";
import { createDb } from "./db/client.js";
import { loadEnv } from "./env.js";

/**
 * Ponto de entrada na Vercel: a aplicação Express exportada como função serverless.
 * A conexão com o Postgres é criada uma vez por instância e reaproveitada entre requisições.
 */
const env = loadEnv();
const { db } = createDb(env.DATABASE_URL);

export default createApp({
  db,
  jwtSecret: env.JWT_SECRET,
  cronSecret: env.CRON_SECRET,
  ingestRateLimit: env.INGEST_RATE_LIMIT,
});
