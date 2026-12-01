import { type Bella, createBella, memoryExporter } from "@bella-observability/core";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../src/app.js";
import type { Db } from "../src/db/client.js";
import { createTestDb, fullBatch, JWT_SECRET, seedProject } from "./helpers.js";

let db: Db;
let close: () => Promise<void>;
let bella: Bella;
let memory: ReturnType<typeof memoryExporter>;

beforeEach(async () => {
  ({ db, close } = await createTestDb());
  memory = memoryExporter();
  bella = createBella({
    service: "bella-viewer-api",
    exporters: [memory],
    configFile: false,
    flushOnExit: false,
    metricsIntervalMs: 0,
  });
});
afterEach(async () => {
  await bella.shutdown();
  await close();
});

describe("API observada pela própria Bella", () => {
  it("gera span, log e métricas das requisições do painel", async () => {
    const app = createApp({ db, jwtSecret: JWT_SECRET });
    await request(app)
      .post("/api/auth/signup")
      .send({ email: "ana@teste.dev", password: "senha-forte-123" })
      .expect(201);
    await bella.flush();

    expect(memory.spans.map((span) => span.name)).toEqual(
      expect.arrayContaining(["scrypt.hash", "POST /api/auth/signup"]),
    );
    expect(memory.logs[0]?.message).toMatch(/^POST \/api\/auth\/signup 201/);
    expect(memory.metrics.map((point) => point.name)).toEqual(
      expect.arrayContaining(["auth_signups", "http_server_duration_ms"]),
    );
  });

  it("não gera eventos dos lotes enviados pela própria API (sem laço de envio)", async () => {
    const own = await seedProject(db, "viewer");
    const other = await seedProject(db, "loja");
    const app = createApp({ db, jwtSecret: JWT_SECRET });
    process.env.BELLA_API_KEY = own.key;
    try {
      const appWithOwnKey = createApp({ db, jwtSecret: JWT_SECRET });
      await request(appWithOwnKey)
        .post("/v1/ingest")
        .set("authorization", `Bearer ${own.key}`)
        .send(fullBatch())
        .expect(202);
      await bella.flush();
      expect(memory.spans).toHaveLength(0);
      expect(memory.metrics).toHaveLength(0);

      // Lotes de outros projetos continuam observados.
      await request(app)
        .post("/v1/ingest")
        .set("authorization", `Bearer ${other.key}`)
        .send(fullBatch())
        .expect(202);
      await bella.flush();
      expect(memory.spans.map((span) => span.name)).toContain("POST /v1/ingest");
      expect(memory.metrics.map((point) => point.name)).toContain("ingest_events");
    } finally {
      delete process.env.BELLA_API_KEY;
    }
  });
});
