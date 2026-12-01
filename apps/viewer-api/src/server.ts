import { createApp } from "./app.js";
import { createDb } from "./db/client.js";
import { loadEnv } from "./env.js";

const env = loadEnv();
const { db, close } = createDb(env.DATABASE_URL);
const server = createApp({ db, jwtSecret: env.JWT_SECRET, cronSecret: env.CRON_SECRET }).listen(
  env.PORT,
  () => {
    console.warn(`Bella Viewer API em http://localhost:${env.PORT}`);
  },
);

const stop = () => {
  server.close(() => void close());
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
