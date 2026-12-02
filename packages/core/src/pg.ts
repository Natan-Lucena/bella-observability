/**
 * @packageDocumentation
 * Instrumentação do Postgres (`pg`) da Bella-Observability: `@bella-observability/core/pg`.
 *
 * Um span `client` por consulta, aninhado no span ativo (ex.: o da requisição HTTP).
 *
 * @example
 * import pg from "pg";
 * import { pgPlugin } from "@bella-observability/core/pg";
 *
 * const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
 * bella.use(pgPlugin(pool)); // ou: instrumentPg(pool)
 */
import { type Bella, getBella } from "./bella.js";
import type { BellaPlugin } from "./plugin.js";

/**
 * Qualquer objeto com o `query` do `pg` (`Pool`, `Client`, `PoolClient`) ou compatível (pg-mem).
 * Tipo estrutural: a lib não importa o `pg`.
 */
export interface PgQueryable {
  query: (...args: never[]) => unknown;
}

/**
 * Um `pg.Pool` ou compatível. O `on("connect")` é opcional: com ele, os clientes entregues pelo
 * pool (usados nas transações) também são instrumentados.
 */
export interface PgPoolLike extends PgQueryable {
  on?: (event: "connect", listener: (client: PgQueryable) => void) => unknown;
  off?: (event: "connect", listener: (client: PgQueryable) => void) => unknown;
}

/** Opções de {@link instrumentPg} e {@link pgPlugin}. */
export interface InstrumentPgOptions {
  /**
   * Instância a usar. Uma função é chamada a cada consulta: devolver `undefined` faz a consulta
   * rodar sem span (ex.: silenciar um contexto). Padrão: a instância global.
   */
  bella?: Bella | (() => Bella | undefined);
  /** Guarda o SQL no atributo `db.statement`. Padrão: `true`. */
  captureStatement?: boolean;
  /**
   * Tamanho máximo do `db.statement`; o resto é cortado com `…`. Padrão: `500`.
   *
   * O corte vem antes dos processors: um dado sensível cortado ao meio pode escapar do `redact()`.
   * Use consultas parametrizadas (`$1`), cujos valores nunca são guardados.
   */
  maxStatementLength?: number;
}

const INSTRUMENTED = Symbol.for("bella-observability.pg.instrumented");

type QueryFn = (...args: unknown[]) => unknown;
type Marked = PgQueryable & { [INSTRUMENTED]?: QueryFn };

/** Comando SQL e tabela principal, para dar nome ao span (ex.: `SELECT produtos`). */
export function describeQuery(text: string): { operation: string; table: string | undefined } {
  const operation = /^\s*(\w+)/.exec(text)?.[1]?.toUpperCase() ?? "QUERY";
  const table = /\b(?:from|into|update|join)\s+"?(\w+)"?/i.exec(text)?.[1];
  return { operation, table };
}

function statementOf(first: unknown): string | undefined {
  if (typeof first === "string") return first;
  const text = (first as { text?: unknown } | null | undefined)?.text;
  return typeof text === "string" ? text : undefined;
}

/**
 * Instrumenta o `query` de um pool (e dos clientes que ele criar) ou de um cliente avulso.
 * Devolve a função que desfaz a instrumentação. Chamar duas vezes no mesmo objeto não duplica spans.
 *
 * Ficam sem span, para não duplicar nem alterar o retorno:
 * - a forma com callback (`query(sql, cb)`), que o `pool.query` usa internamente no cliente
 * - objetos `Submittable` (cursores e streams), que não devolvem `Promise`
 *
 * O span passa pelos processors da instância: com `redact()`, CPFs e tokens no SQL são mascarados.
 * Os valores dos parâmetros (`$1`, `$2`...) nunca são guardados.
 */
export function instrumentPg(target: PgPoolLike, options: InstrumentPgOptions = {}): () => void {
  const resolveBella =
    typeof options.bella === "function"
      ? options.bella
      : options.bella
        ? () => options.bella as Bella
        : getBella;
  const captureStatement = options.captureStatement ?? true;
  const max = options.maxStatementLength ?? 500;

  const wrapped: Marked[] = [];
  const wrap = (queryable: PgQueryable) => {
    const marked = queryable as Marked;
    if (marked[INSTRUMENTED]) return;
    const original = marked.query as QueryFn;
    marked[INSTRUMENTED] = original;
    wrapped.push(marked);

    const instrumented: QueryFn = function (this: unknown, ...args) {
      const call = () => original.apply(this ?? queryable, args);
      const first = args[0];
      if (
        typeof args[args.length - 1] === "function" ||
        typeof (first as { submit?: unknown } | null | undefined)?.submit === "function"
      ) {
        return call();
      }
      let bella: Bella | undefined;
      try {
        bella = resolveBella();
      } catch {
        bella = undefined;
      }
      if (!bella) return call();

      const text = statementOf(first) ?? "";
      const { operation, table } = describeQuery(text);
      return bella.trace(
        table ? `${operation} ${table}` : operation,
        {
          kind: "client",
          attributes: {
            "db.system": "postgresql",
            "db.operation": operation,
            ...(table && { "db.table": table }),
            ...(captureStatement && {
              "db.statement": text.length > max ? `${text.slice(0, max)}…` : text,
            }),
          },
        },
        call,
      );
    };
    marked.query = instrumented as PgQueryable["query"];
  };

  wrap(target);
  const onConnect = (client: PgQueryable) => wrap(client);
  target.on?.("connect", onConnect);

  return () => {
    target.off?.("connect", onConnect);
    for (const marked of wrapped.splice(0)) {
      const original = marked[INSTRUMENTED];
      if (original) marked.query = original as PgQueryable["query"];
      delete marked[INSTRUMENTED];
    }
  };
}

/** Opções de {@link pgPlugin}. */
export interface PgPluginOptions extends Omit<InstrumentPgOptions, "bella"> {
  /** Nome do plugin, único por instância: mude para instrumentar mais de um pool. Padrão: `"pg"`. */
  name?: string;
}

/**
 * {@link instrumentPg} como {@link BellaPlugin}: usa a instância do `bella.use()` e desfaz a
 * instrumentação no `bella.shutdown()`.
 *
 * @example
 * bella.use(pgPlugin(pool));
 * bella.use(pgPlugin(poolDeLeitura, { name: "pg:leitura" }));
 */
export function pgPlugin(pool: PgPoolLike, options: PgPluginOptions = {}): BellaPlugin {
  const { name = "pg", ...rest } = options;
  return {
    name,
    setup: (bella) => instrumentPg(pool, { ...rest, bella }),
  };
}
