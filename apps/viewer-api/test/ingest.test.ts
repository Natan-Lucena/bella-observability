import { eq } from "drizzle-orm";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createApp } from "../src/app.js";
import type { Db } from "../src/db/client.js";
import { apiKeys, logs, metrics, spans } from "../src/db/schema.js";
import { createTestDb, fullBatch, seedProject, TRACE_ID } from "./helpers.js";

let db: Db;
let close: () => Promise<void>;
let projectId: string;
let key: string;
let apiKeyId: string;
let app: ReturnType<typeof createApp>;

beforeEach(async () => {
  ({ db, close } = await createTestDb());
  ({ projectId, key, apiKeyId } = await seedProject(db));
  app = createApp({ db });
});
afterEach(() => close());

const ingest = (body: unknown, auth: string | null = `Bearer ${key}`) => {
  const req = request(app).post("/v1/ingest");
  if (auth !== null) req.set("authorization", auth);
  return req.send(body as object);
};

describe("POST /v1/ingest", () => {
  it("aceita um lote e grava logs, spans e métricas no projeto da key", async () => {
    const res = await ingest(fullBatch());
    expect(res.status).toBe(202);
    expect(res.body).toEqual({ accepted: { logs: 1, spans: 1, metrics: 2 } });

    const [log] = await db.select().from(logs);
    expect(log).toMatchObject({
      projectId,
      service: "loja-api",
      environment: "test",
      level: "info",
      message: "pedido criado",
      attributes: { pedidoId: 42 },
      traceId: TRACE_ID,
    });
    expect(log?.timestamp.toISOString()).toBe("2026-11-30T18:42:07.123Z");

    const [span] = await db.select().from(spans);
    expect(span).toMatchObject({
      projectId,
      name: "POST /pedidos",
      durationMs: 80,
      statusCode: "error",
      statusMessage: "estoque",
      parentSpanId: null,
    });
    expect(span?.events).toHaveLength(1);

    const points = await db.select().from(metrics).orderBy(metrics.name);
    expect(points.map((p) => [p.name, p.value, p.histogram?.count ?? null])).toEqual([
      ["latencia", null, 1],
      ["pedidos", 3, null],
    ]);
  });

  it("não duplica um span reenviado", async () => {
    await ingest(fullBatch());
    const res = await ingest({ ...fullBatch(), logs: undefined, metrics: undefined });
    expect(res.status).toBe(202);
    expect(await db.select().from(spans)).toHaveLength(1);
  });

  describe("autenticação", () => {
    it.each([
      ["sem header", null],
      ["sem Bearer", "bella_xyz"],
      ["key sem o prefixo bella_", "Bearer abc"],
      ["key inexistente", "Bearer bella_naoexiste"],
    ])("recusa com 401 %s", async (_, auth) => {
      const res = await ingest(fullBatch(), auth);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("unauthorized");
      expect(await db.select().from(logs)).toHaveLength(0);
    });

    it("recusa key revogada", async () => {
      await db.update(apiKeys).set({ revokedAt: new Date() }).where(eq(apiKeys.id, apiKeyId));
      const res = await ingest(fullBatch());
      expect(res.status).toBe(401);
      expect(res.body.error.message).toContain("revogada");
    });

    it("autentica antes de validar o corpo (não vaza detalhes sem key)", async () => {
      const res = await ingest({ lixo: true }, null);
      expect(res.status).toBe(401);
    });
  });

  describe("validação", () => {
    it("recusa payload fora do protocolo apontando o campo", async () => {
      const batch = fullBatch();
      batch.logs[0]!.level = "trace";
      const res = await ingest(batch);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("invalid_payload");
      expect(res.body.error.message).toContain("logs.0.level");
    });

    it("recusa lote vazio", async () => {
      const res = await ingest({ ...fullBatch(), logs: [], spans: [], metrics: [] });
      expect(res.status).toBe(400);
      expect(res.body.error.message).toContain("(raiz)");
    });

    it("responde unsupported_version para outra versão do protocolo", async () => {
      const res = await ingest({ ...fullBatch(), protocolVersion: 2 });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("unsupported_version");
    });

    it("responde invalid_payload para JSON malformado", async () => {
      const res = await request(app)
        .post("/v1/ingest")
        .set("authorization", `Bearer ${key}`)
        .set("content-type", "application/json")
        .send("{ quebrado");
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("invalid_payload");
    });

    it("responde payload_too_large acima de 4,5 MB", async () => {
      const res = await ingest({ ...fullBatch(), lixo: "x".repeat(5 * 1024 * 1024) });
      expect(res.status).toBe(413);
      expect(res.body.error.code).toBe("payload_too_large");
    });
  });

  it("responde internal_error quando o banco falha", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await close();
    const res = await ingest(fullBatch());
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe("internal_error");
    error.mockRestore();
    ({ db, close } = await createTestDb());
  });
});

describe("GET /api/projects/:projectId/logs", () => {
  it("lista os logs do projeto, mais recentes primeiro", async () => {
    const batch = fullBatch();
    batch.logs.push({
      ...batch.logs[0]!,
      timestamp: "2026-11-30T19:00:00.000Z",
      message: "depois",
    });
    await ingest(batch);
    const outro = await seedProject(db, "outro");
    await request(app)
      .post("/v1/ingest")
      .set("authorization", `Bearer ${outro.key}`)
      .send(fullBatch());

    const res = await request(app).get(`/api/projects/${projectId}/logs`);
    expect(res.status).toBe(200);
    expect(res.body.items.map((l: { message: string }) => l.message)).toEqual([
      "depois",
      "pedido criado",
    ]);
    expect(res.body.items[1]).toMatchObject({
      service: "loja-api",
      timestamp: "2026-11-30T18:42:07.123Z",
      level: "info",
      attributes: { pedidoId: 42 },
      traceId: TRACE_ID,
    });
  });

  it("respeita o limit", async () => {
    await ingest(fullBatch());
    await ingest(fullBatch());
    const res = await request(app).get(`/api/projects/${projectId}/logs?limit=1`);
    expect(res.body.items).toHaveLength(1);
  });

  it.each([
    ["projectId inválido", "/api/projects/nao-e-uuid/logs"],
    ["limit fora da faixa", "/api/projects/00000000-0000-4000-8000-000000000000/logs?limit=999"],
  ])("recusa %s", async (_, url) => {
    const res = await request(app).get(url);
    expect(res.status).toBe(400);
  });
});

describe("rotas auxiliares", () => {
  it("GET /health", async () => {
    const res = await request(app).get("/health");
    expect(res.body).toEqual({ status: "ok" });
  });

  it("404 em rota desconhecida", async () => {
    const res = await request(app).get("/nada");
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("not_found");
  });
});
