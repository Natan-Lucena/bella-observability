import { EventEmitter } from "node:events";

import { describe, expect, it } from "vitest";

import { redact } from "../src/index.js";
import { describeQuery, instrumentPg, pgPlugin } from "../src/pg.js";
import { testBella } from "./helpers.js";

type Callback = (error: Error | null, result?: unknown) => void;

/** Cliente no formato do `pg`: `query` devolve Promise, ou chama o callback se houver. */
class FakeClient {
  readonly calls: string[] = [];
  fail = false;

  query(config: string | { text: string }, ...rest: unknown[]): unknown {
    const text = typeof config === "string" ? config : config.text;
    this.calls.push(text);
    const callback = rest.find((arg): arg is Callback => typeof arg === "function");
    const result = { rows: [{ ok: true }], rowCount: 1 };
    const error = this.fail ? new Error("relation does not exist") : null;
    if (callback) {
      queueMicrotask(() => callback(error, error ? undefined : result));
      return undefined;
    }
    return error ? Promise.reject(error) : Promise.resolve(result);
  }
}

/** Pool no formato do `pg`: `pool.query` usa o `client.query` com callback, como o real. */
class FakePool extends EventEmitter {
  readonly client = new FakeClient();
  private connected = false;

  query(text: string, values?: unknown[]): Promise<unknown> {
    if (!this.connected) {
      this.connected = true;
      this.emit("connect", this.client);
    }
    return new Promise((resolve, reject) => {
      this.client.query(text, values ?? [], (error: Error | null, result?: unknown) =>
        error ? reject(error) : resolve(result),
      );
    });
  }

  async connect(): Promise<FakeClient> {
    if (!this.connected) {
      this.connected = true;
      this.emit("connect", this.client);
    }
    return this.client;
  }
}

describe("describeQuery", () => {
  it("extrai o comando e a tabela principal", () => {
    expect(describeQuery('select * from "produtos" where id = $1')).toEqual({
      operation: "SELECT",
      table: "produtos",
    });
    expect(describeQuery("INSERT INTO pedidos (id) VALUES ($1)")).toEqual({
      operation: "INSERT",
      table: "pedidos",
    });
    expect(describeQuery("update estoque set qtd = qtd - 1")).toEqual({
      operation: "UPDATE",
      table: "estoque",
    });
    expect(describeQuery("BEGIN")).toEqual({ operation: "BEGIN", table: undefined });
    expect(describeQuery("")).toEqual({ operation: "QUERY", table: undefined });
  });
});

describe("instrumentPg", () => {
  it("cria um span client por consulta, aninhado no span ativo, sem duplicar pelo pool", async () => {
    const { bella, memory } = testBella();
    const pool = new FakePool();
    instrumentPg(pool, { bella });

    await bella.trace("GET /produtos", async () => {
      await pool.query("SELECT * FROM produtos WHERE id = $1", [1]);
      const client = await pool.connect();
      await client.query({ text: "UPDATE produtos SET estoque = estoque - 1" });
    });
    await bella.flush();

    const [select, update, root] = memory.spans;
    expect(memory.spans.map((s) => s.name)).toEqual([
      "SELECT produtos",
      "UPDATE produtos",
      "GET /produtos",
    ]);
    expect(select).toMatchObject({ kind: "client", parentSpanId: root!.spanId });
    expect(select!.attributes).toEqual({
      "db.system": "postgresql",
      "db.operation": "SELECT",
      "db.table": "produtos",
      "db.statement": "SELECT * FROM produtos WHERE id = $1",
    });
    expect(update!.parentSpanId).toBe(root!.spanId);
  });

  it("registra o erro no span e repassa a exceção sem alterar", async () => {
    const { bella, memory } = testBella();
    const client = new FakeClient();
    client.fail = true;
    instrumentPg(client, { bella });

    await expect(client.query("SELECT * FROM nada")).rejects.toThrow("relation does not exist");
    await bella.flush();

    expect(memory.spans[0]!.status).toEqual({ code: "error", message: "relation does not exist" });
  });

  it("corta o SQL longo, pode omiti-lo e passa pelo redact()", async () => {
    const { bella, memory } = testBella({ processors: [redact()] });
    const client = new FakeClient();
    instrumentPg(client, { bella, maxStatementLength: 60 });
    await client.query(`SELECT * FROM clientes WHERE cpf = '123.456.789-09' ${"x".repeat(50)}`);

    const semSql = new FakeClient();
    instrumentPg(semSql, { bella, captureStatement: false });
    await semSql.query("SELECT 1");
    await bella.flush();

    expect(memory.spans[0]!.attributes?.["db.statement"]).toBe(
      "SELECT * FROM clientes WHERE cpf = '[REDACTED]' xxxxxxxx…",
    );
    expect(memory.spans[1]!.attributes).not.toHaveProperty("db.statement");
  });

  it("com bella como função, consulta sem instância roda sem span", async () => {
    const { bella, memory } = testBella();
    let silenciado = false;
    const client = new FakeClient();
    instrumentPg(client, { bella: () => (silenciado ? undefined : bella) });

    await client.query("SELECT 1");
    silenciado = true;
    await client.query("SELECT 2");
    await bella.flush();

    expect(memory.spans).toHaveLength(1);
    expect(client.calls).toEqual(["SELECT 1", "SELECT 2"]);
  });

  it("sem instância global, não instrumenta nada e a consulta funciona", async () => {
    const client = new FakeClient();
    instrumentPg(client);
    await expect(client.query("SELECT 1")).resolves.toMatchObject({ rowCount: 1 });
  });

  it("não instrumenta duas vezes e a função devolvida desfaz tudo", async () => {
    const { bella, memory } = testBella();
    const pool = new FakePool();
    const original = pool.query;
    const undo = instrumentPg(pool, { bella });
    instrumentPg(pool, { bella });

    await pool.query("SELECT 1");
    await bella.flush();
    expect(memory.spans).toHaveLength(1);

    undo();
    expect(pool.query).toBe(original);
    expect(pool.listenerCount("connect")).toBe(1); // a do segundo instrumentPg, que não fez nada
  });

  it("forma com callback e Submittable seguem sem span", async () => {
    const { bella, memory } = testBella();
    const client = new FakeClient();
    instrumentPg(client, { bella });

    await new Promise((resolve) => client.query("SELECT 1", [], resolve));
    const cursor = { text: "SELECT * FROM grande", submit: () => {} };
    client.query(cursor);
    await bella.flush();

    expect(memory.spans).toHaveLength(0);
    expect(client.calls).toEqual(["SELECT 1", "SELECT * FROM grande"]);
  });
});

describe("pgPlugin", () => {
  it("instrumenta pelo bella.use() e desfaz no shutdown", async () => {
    const { bella, memory } = testBella();
    const pool = new FakePool();
    const original = pool.query;
    bella.use(pgPlugin(pool));
    bella.use(pgPlugin(new FakePool(), { name: "pg:leitura" }));

    await pool.query("DELETE FROM sessoes");
    await bella.flush();
    expect(memory.spans.map((s) => s.name)).toEqual(["DELETE sessoes"]);

    await bella.shutdown();
    expect(pool.query).toBe(original);
  });
});
