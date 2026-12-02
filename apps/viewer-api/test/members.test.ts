import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createApp } from "../src/app.js";
import type { Db } from "../src/db/client.js";
import { createTestDb, JWT_SECRET } from "./helpers.js";

let db: Db;
let close: () => Promise<void>;
let app: ReturnType<typeof createApp>;

beforeEach(async () => {
  ({ db, close } = await createTestDb());
  app = createApp({ db, jwtSecret: JWT_SECRET });
});
afterEach(() => close());

async function signup(email: string) {
  const res = await request(app).post("/api/auth/signup").send({ email, password: "senha-forte" });
  return { token: res.body.token as string, id: res.body.user.id as string };
}

/** Ana cria o projeto; Bia tem conta, mas ainda não é membro. */
async function setup() {
  const ana = await signup("ana@teste.dev");
  const bia = await signup("bia@teste.dev");
  const created = await request(app)
    .post("/api/projects")
    .set("authorization", `Bearer ${ana.token}`)
    .send({ name: "loja" });
  const projectId = created.body.project.id as string;
  const as =
    (token: string) =>
    (method: "get" | "post" | "patch" | "delete", path: string, body?: object) => {
      const req = request(app)
        [method](`/api/projects/${projectId}${path}`)
        .set("authorization", `Bearer ${token}`);
      return body ? req.send(body) : req;
    };
  return { ana, bia, projectId, asAna: as(ana.token), asBia: as(bia.token), created };
}

describe("compartilhar projeto", () => {
  it("quem cria é owner; o convidado entra na hora como viewer e lê tudo", async () => {
    const { bia, projectId, asAna, asBia, created } = await setup();
    expect(created.body.project.role).toBe("owner");
    expect((await asBia("get", "/logs")).status).toBe(404); // ainda não é membro

    const invite = await asAna("post", "/members", { email: "Bia@Teste.dev" });
    expect(invite.status).toBe(201);
    expect(invite.body.member).toMatchObject({
      userId: bia.id,
      email: "bia@teste.dev",
      role: "viewer",
    });

    const list = await request(app)
      .get("/api/projects")
      .set("authorization", `Bearer ${bia.token}`);
    expect(list.body.items).toEqual([expect.objectContaining({ id: projectId, role: "viewer" })]);
    for (const path of ["/logs", "/traces", "/metrics", "/summary", "/service-map", "/members"]) {
      expect((await asBia("get", path)).status, path).toBe(200);
    }
    const keys = await asBia("get", "/keys");
    expect(keys.status).toBe(200);
    expect(keys.body.items[0]).not.toHaveProperty("key");

    const members = await asBia("get", "/members");
    expect(members.body.items.map((m: { role: string }) => m.role)).toEqual(["owner", "viewer"]);
  });

  it("o viewer não revoga keys, não apaga o projeto nem gerencia membros (403)", async () => {
    const { ana, projectId, asAna, asBia } = await setup();
    await asAna("post", "/members", { email: "bia@teste.dev" });
    const keyId = (await asAna("get", "/keys")).body.items[0].id as string;

    const denied = [
      await asBia("delete", `/keys/${keyId}`),
      await asBia("post", "/keys"),
      await asBia("patch", "", { name: "minha" }),
      await asBia("delete", ""),
      await asBia("post", "/members", { email: "ana@teste.dev" }),
      await asBia("patch", `/members/${ana.id}`, { role: "viewer" }),
      await asBia("delete", `/members/${ana.id}`),
    ];
    expect(denied.map((r) => r.status)).toEqual([403, 403, 403, 403, 403, 403, 403]);
    expect(denied[0]!.body.error.code).toBe("forbidden");

    // Nada mudou.
    expect((await asAna("get", "/keys")).body.items[0].revokedAt).toBeNull();
    const list = await request(app)
      .get("/api/projects")
      .set("authorization", `Bearer ${ana.token}`);
    expect(list.body.items).toEqual([expect.objectContaining({ id: projectId, name: "loja" })]);
  });

  it("convite: e-mail sem conta (404), membro repetido (409), papel owner", async () => {
    const { asAna, asBia } = await setup();

    const missing = await asAna("post", "/members", { email: "caio@teste.dev" });
    expect(missing.status).toBe(404);
    expect(missing.body.error.message).toContain("precisa criar a conta primeiro");

    expect(
      (await asAna("post", "/members", { email: "bia@teste.dev", role: "owner" })).status,
    ).toBe(201);
    expect((await asAna("post", "/members", { email: "bia@teste.dev" })).status).toBe(409);
    expect((await asAna("post", "/members", { email: "ana@teste.dev" })).status).toBe(409);

    // Como owner, a Bia pode revogar keys.
    const keyId = (await asBia("get", "/keys")).body.items[0].id as string;
    expect((await asBia("delete", `/keys/${keyId}`)).status).toBe(200);
  });

  it("promove, rebaixa e nunca deixa o projeto sem owner", async () => {
    const { ana, bia, asAna, asBia } = await setup();
    await asAna("post", "/members", { email: "bia@teste.dev" });

    // A Ana é a única owner: não pode se rebaixar nem sair.
    expect((await asAna("patch", `/members/${ana.id}`, { role: "viewer" })).status).toBe(409);
    expect((await asAna("delete", `/members/${ana.id}`)).status).toBe(409);

    const promoted = await asAna("patch", `/members/${bia.id}`, { role: "owner" });
    expect(promoted.body.member).toMatchObject({ userId: bia.id, role: "owner" });

    // Com duas owners, a Ana pode sair; a Bia continua com o projeto.
    expect((await asAna("delete", `/members/${ana.id}`)).status).toBe(204);
    expect((await asAna("get", "/logs")).status).toBe(404);
    expect((await asBia("get", "/members")).body.items).toEqual([
      expect.objectContaining({ userId: bia.id, role: "owner" }),
    ]);
    expect((await asBia("patch", `/members/${ana.id}`, { role: "owner" })).status).toBe(404);
  });

  it("dois owners se rebaixando ou saindo ao mesmo tempo não deixam o projeto sem owner", async () => {
    const { ana, bia, asAna, asBia } = await setup();
    await asAna("post", "/members", { email: "bia@teste.dev", role: "owner" });
    const owners = async () =>
      (await asAna("get", "/members")).body.items.filter(
        (m: { role: string }) => m.role === "owner",
      ).length as number;

    // Cada uma rebaixa a outra, em paralelo: só uma pode conseguir.
    const demoted = await Promise.all([
      asAna("patch", `/members/${bia.id}`, { role: "viewer" }),
      asBia("patch", `/members/${ana.id}`, { role: "viewer" }),
    ]);
    // A outra recebe 403 (já foi rebaixada) ou 409 (seria a última owner), conforme a ordem.
    expect(demoted.filter((r) => r.status === 200)).toHaveLength(1);
    expect(demoted.find((r) => r.status !== 200)?.status).toBeOneOf([403, 409]);
    expect(await owners()).toBe(1);

    // De novo com duas owners, as duas saem em paralelo: uma fica.
    const owner = demoted[0]!.status === 200 ? asAna : asBia;
    const viewerId = owner === asAna ? bia.id : ana.id;
    await owner("patch", `/members/${viewerId}`, { role: "owner" });
    const left = await Promise.all([
      asAna("delete", `/members/${ana.id}`),
      asBia("delete", `/members/${bia.id}`),
    ]);
    expect(left.map((r) => r.status).sort()).toEqual([204, 409]);
    const remaining = left[0]!.status === 204 ? asBia : asAna;
    expect(
      (await remaining("get", "/members")).body.items.filter(
        (m: { role: string }) => m.role === "owner",
      ),
    ).toHaveLength(1);
  });

  it("o viewer pode sair do projeto; o owner pode remover um membro", async () => {
    const { bia, asAna, asBia } = await setup();
    await asAna("post", "/members", { email: "bia@teste.dev" });

    expect((await asBia("delete", `/members/${bia.id}`)).status).toBe(204);
    expect((await asBia("get", "/logs")).status).toBe(404);

    await asAna("post", "/members", { email: "bia@teste.dev" });
    expect((await asAna("delete", `/members/${bia.id}`)).status).toBe(204);
    expect((await asAna("get", "/members")).body.items).toHaveLength(1);
  });

  it("valida o corpo: e-mail inválido e papel desconhecido", async () => {
    const { bia, asAna } = await setup();
    expect((await asAna("post", "/members", { email: "não-é-email" })).status).toBe(400);
    await asAna("post", "/members", { email: "bia@teste.dev" });
    expect((await asAna("patch", `/members/${bia.id}`, { role: "admin" })).status).toBe(400);
  });
});

describe("migrations do M14 (expand/contract)", () => {
  it("transforma o dono de cada projeto existente em owner", async () => {
    const folder = fileURLToPath(new URL("../drizzle", import.meta.url));
    const files = readdirSync(folder)
      .filter((f) => f.endsWith(".sql"))
      .sort();
    const run = async (client: PGlite, file: string) => {
      for (const statement of readFileSync(`${folder}/${file}`, "utf8").split(
        "--> statement-breakpoint",
      )) {
        if (statement.trim()) await client.exec(statement);
      }
    };

    const client = new PGlite();
    try {
      // Banco como estava antes do M14, com um projeto que tem dono em projects.user_id.
      for (const file of files.filter((f) => f < "0002")) await run(client, file);
      await client.exec(`
        insert into users (id, email, password_hash)
          values ('11111111-1111-4111-8111-111111111111', 'ana@teste.dev', 'x');
        insert into projects (id, user_id, name)
          values ('22222222-2222-4222-8222-222222222222', '11111111-1111-4111-8111-111111111111', 'loja');
      `);

      await run(
        client,
        files.find((f) => f.startsWith("0002"))!,
      );

      const members = await client.query("select project_id, user_id, role from project_members");
      expect(members.rows).toEqual([
        {
          project_id: "22222222-2222-4222-8222-222222222222",
          user_id: "11111111-1111-4111-8111-111111111111",
          role: "owner",
        },
      ]);
      // Expand/contract: a coluna antiga fica, opcional, para o código anterior ao M14 seguir
      // funcionando durante a troca de versão.
      const column = await client.query(
        "select is_nullable from information_schema.columns where table_name = 'projects' and column_name = 'user_id'",
      );
      expect(column.rows).toEqual([{ is_nullable: "YES" }]);
      // Rodar de novo não duplica (ON CONFLICT DO NOTHING).
      await client.exec(`insert into project_members (project_id, user_id, role)
        select id, user_id, 'owner' from projects where user_id is not null on conflict do nothing`);
      expect((await client.query("select * from project_members")).rows).toHaveLength(1);
    } finally {
      await client.close();
    }
  });

  it("0003: copia os projetos criados pelo código antigo depois da 0002 e apaga projects.user_id", async () => {
    const folder = fileURLToPath(new URL("../drizzle", import.meta.url));
    const files = readdirSync(folder)
      .filter((f) => f.endsWith(".sql"))
      .sort();
    const run = async (client: PGlite, file: string) => {
      for (const statement of readFileSync(`${folder}/${file}`, "utf8").split(
        "--> statement-breakpoint",
      )) {
        if (statement.trim()) await client.exec(statement);
      }
    };

    const client = new PGlite();
    try {
      for (const file of files.filter((f) => f < "0003")) await run(client, file);
      // Durante a troca de versão, o código antigo ainda cria projetos só com projects.user_id.
      await client.exec(`
        insert into users (id, email, password_hash)
          values ('11111111-1111-4111-8111-111111111111', 'ana@teste.dev', 'x');
        insert into projects (id, user_id, name)
          values ('33333333-3333-4333-8333-333333333333', '11111111-1111-4111-8111-111111111111', 'worker');
      `);

      await run(
        client,
        files.find((f) => f.startsWith("0003"))!,
      );

      const members = await client.query("select project_id, role from project_members");
      expect(members.rows).toEqual([
        { project_id: "33333333-3333-4333-8333-333333333333", role: "owner" },
      ]);
      const column = await client.query(
        "select 1 from information_schema.columns where table_name = 'projects' and column_name = 'user_id'",
      );
      expect(column.rows).toHaveLength(0);
    } finally {
      await client.close();
    }
  });
});
