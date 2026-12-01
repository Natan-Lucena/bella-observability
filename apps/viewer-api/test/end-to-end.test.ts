import type { AddressInfo } from "node:net";
import type { Server } from "node:http";

import { bellaViewerExporter, createBella } from "@bella-observability/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createApp } from "../src/app.js";
import type { Db } from "../src/db/client.js";
import { logs } from "../src/db/schema.js";
import { createTestDb, seedProject } from "./helpers.js";

/**
 * Pronto quando do M2: a lib real envia por HTTP real para a API, que grava no Postgres.
 * Passa por todas as camadas: core → protocolo → Express → Drizzle → banco.
 */
let db: Db;
let close: () => Promise<void>;
let server: Server;
let endpoint: string;

beforeEach(async () => {
  ({ db, close } = await createTestDb());
  server = createApp({ db }).listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await close();
});

describe("lib → API → banco", () => {
  it("um logger.info() da lib vira uma linha na tabela logs e aparece na consulta", async () => {
    const { projectId, key } = await seedProject(db);
    const bella = createBella({
      service: "script-teste",
      configFile: false,
      global: false,
      env: { BELLA_API_KEY: key, BELLA_ENDPOINT: endpoint, NODE_ENV: "production" },
    });

    bella.logger.info("oi", { origem: "e2e" });
    bella.logger.child({ etapa: 2 }).warn("segundo");
    await bella.shutdown();

    const rows = await db.select().from(logs).orderBy(logs.id);
    expect(rows.map((r) => [r.service, r.level, r.message, r.attributes])).toEqual([
      ["script-teste", "info", "oi", { origem: "e2e" }],
      ["script-teste", "warn", "segundo", { etapa: 2 }],
    ]);

    const res = await fetch(`${endpoint}/api/projects/${projectId}/logs`);
    const body = (await res.json()) as { items: Array<{ message: string }> };
    expect(body.items.map((l) => l.message).sort()).toEqual(["oi", "segundo"]);
  });

  it("com key inválida, a lib avisa uma vez e a app segue normalmente", async () => {
    const warnings: string[] = [];
    const warn = vi.spyOn(console, "warn").mockImplementation((l: string) => warnings.push(l));
    const bella = createBella({
      service: "script-teste",
      configFile: false,
      global: false,
      env: {},
      exporters: [bellaViewerExporter({ endpoint, apiKey: "bella_errada" })],
    });

    expect(() => {
      bella.logger.info("1");
      bella.logger.info("2");
    }).not.toThrow();
    await bella.shutdown();
    warn.mockRestore();

    expect(warnings).toEqual([expect.stringContaining("recusou a API key")]);
    expect(await db.select().from(logs)).toHaveLength(0);
  });
});
