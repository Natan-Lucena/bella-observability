import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../src/app.js";
import type { Db } from "../src/db/client.js";
import { logs } from "../src/db/schema.js";
import { createTestDb, fullBatch, JWT_SECRET, TRACE_ID } from "./helpers.js";

const CRON_SECRET = "segredo-da-cron-123";
const NOW = new Date("2026-12-01T12:00:00.000Z");

let db: Db;
let close: () => Promise<void>;
let app: ReturnType<typeof createApp>;

beforeEach(async () => {
  ({ db, close } = await createTestDb());
  app = createApp({ db, jwtSecret: JWT_SECRET, cronSecret: CRON_SECRET, now: () => NOW });
});
afterEach(() => close());

/** Cadastra um usuário, cria um projeto e devolve o token, o projeto e a primeira API key. */
async function userWithProject(email = "ana@teste.dev") {
  const signup = await request(app)
    .post("/api/auth/signup")
    .send({ email, password: "senha-forte" });
  const token = signup.body.token as string;
  const created = await request(app)
    .post("/api/projects")
    .set("authorization", `Bearer ${token}`)
    .send({ name: "loja" });
  return {
    token,
    projectId: created.body.project.id as string,
    key: created.body.apiKey.key as string,
  };
}

describe("autenticação", () => {
  it("cadastro, login e /me", async () => {
    const signup = await request(app)
      .post("/api/auth/signup")
      .send({ email: "Ana@Teste.dev", password: "senha-forte" });
    expect(signup.status).toBe(201);
    expect(signup.body.user.email).toBe("ana@teste.dev");

    const login = await request(app)
      .post("/api/auth/login")
      .send({ email: "ana@teste.dev", password: "senha-forte" });
    const me = await request(app)
      .get("/api/auth/me")
      .set("authorization", `Bearer ${login.body.token}`);
    expect(me.body.user.email).toBe("ana@teste.dev");
  });

  it("recusa e-mail repetido, senha errada e rota sem token", async () => {
    await userWithProject();
    const dup = await request(app)
      .post("/api/auth/signup")
      .send({ email: "ana@teste.dev", password: "senha-forte" });
    const wrong = await request(app)
      .post("/api/auth/login")
      .send({ email: "ana@teste.dev", password: "senha-errada" });
    const noToken = await request(app).get("/api/projects");
    expect([dup.status, wrong.status, noToken.status]).toEqual([409, 401, 401]);
  });
});

describe("projetos e API keys", () => {
  it("a key criada com o projeto funciona na ingestão; revogada, deixa de funcionar", async () => {
    const { token, projectId, key } = await userWithProject();
    const auth = { authorization: `Bearer ${token}` };

    const ok = await request(app)
      .post("/v1/ingest")
      .set("authorization", `Bearer ${key}`)
      .send(fullBatch());
    expect(ok.status).toBe(202);

    const keys = await request(app).get(`/api/projects/${projectId}/keys`).set(auth);
    expect(keys.body.items[0]).not.toHaveProperty("key");
    await request(app).delete(`/api/projects/${projectId}/keys/${keys.body.items[0].id}`).set(auth);

    const revoked = await request(app)
      .post("/v1/ingest")
      .set("authorization", `Bearer ${key}`)
      .send(fullBatch());
    expect(revoked.status).toBe(401);
  });

  it("um usuário não enxerga o projeto de outro", async () => {
    const ana = await userWithProject("ana@teste.dev");
    const bia = await userWithProject("bia@teste.dev");
    const res = await request(app)
      .get(`/api/projects/${ana.projectId}/logs`)
      .set("authorization", `Bearer ${bia.token}`);
    expect(res.status).toBe(404);
  });
});

describe("consultas", () => {
  it("logs com filtro e paginação, traces, detalhe, métricas e resumo", async () => {
    const { token, projectId, key } = await userWithProject();
    const batch = fullBatch();
    batch.logs.push({
      ...batch.logs[0]!,
      level: "error",
      message: "falhou",
      timestamp: "2026-11-30T18:42:07.150Z",
    });
    await request(app).post("/v1/ingest").set("authorization", `Bearer ${key}`).send(batch);
    const get = (path: string) =>
      request(app).get(`/api/projects/${projectId}${path}`).set("authorization", `Bearer ${token}`);

    const page1 = await get("/logs?limit=1");
    const page2 = await get(`/logs?limit=1&cursor=${page1.body.nextCursor}`);
    expect([page1.body.items[0].message, page2.body.items[0].message]).toEqual([
      "falhou",
      "pedido criado",
    ]);
    expect((await get("/logs?level=error")).body.items).toHaveLength(1);

    const traces = await get("/traces");
    expect(traces.body.items[0]).toMatchObject({
      traceId: TRACE_ID,
      rootName: "POST /pedidos",
      status: "error",
    });
    const detail = await get(`/traces/${TRACE_ID}`);
    expect([detail.body.spans.length, detail.body.logs.length]).toEqual([1, 2]);

    const metricList = await get("/metrics");
    expect(metricList.body.items.map((m: { name: string }) => m.name)).toEqual([
      "latencia",
      "pedidos",
    ]);
    const window = "from=2026-11-30T18:00:00.000Z&to=2026-11-30T19:00:00.000Z&buckets=1";
    const series = await get(`/metrics/latencia?${window}`);
    expect(series.body.points[0]).toMatchObject({ count: 1, p95: 100 });

    const summary = await get("/summary?from=2026-11-30T00:00:00.000Z&to=2026-12-01T00:00:00.000Z");
    expect(summary.body).toMatchObject({
      logs: 2,
      errors: 1,
      traces: 1,
      errorTraces: 1,
      p95DurationMs: 80,
      services: ["loja-api"],
    });
    expect(summary.body.logSeries.reduce((a: number, b: number) => a + b, 0)).toBe(2);

    const byName = await get(`/metrics/pedidos?${window}&by=canal`);
    expect(byName.body.series).toEqual([
      { key: "(sem valor)", points: [expect.objectContaining({ value: 3 })] },
    ]);
    expect((await get("/traces?sort=slowest")).body.items[0].traceId).toBe(TRACE_ID);
  });
});

describe("retenção", () => {
  it("a limpeza exige o segredo da cron e apaga eventos com mais de 30 dias", async () => {
    const { key } = await userWithProject();
    const old = fullBatch();
    old.logs[0]!.timestamp = "2026-10-01T00:00:00.000Z";
    await request(app).post("/v1/ingest").set("authorization", `Bearer ${key}`).send(old);

    expect((await request(app).get("/api/cron/cleanup")).status).toBe(401);
    const res = await request(app)
      .get("/api/cron/cleanup")
      .set("authorization", `Bearer ${CRON_SECRET}`);
    expect(res.body.deleted.logs).toBe(1);
    expect(await db.select().from(logs)).toHaveLength(0);
  });
});
