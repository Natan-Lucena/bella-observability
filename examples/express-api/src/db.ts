import { newDb } from "pg-mem";

/**
 * Postgres em memória (pg-mem), com a mesma API do `pg.Pool`: o exemplo roda sem banco nenhum, e as
 * consultas aparecem no trace com o SQL real. Numa aplicação de verdade, troque por
 * `new pg.Pool({ connectionString: process.env.DATABASE_URL })`; a instrumentação é a mesma.
 */
const db = newDb();

db.public.none(`
  CREATE TABLE produtos (
    id integer PRIMARY KEY,
    nome text NOT NULL,
    preco numeric NOT NULL,
    estoque integer NOT NULL
  );
  CREATE TABLE pedidos (
    id serial PRIMARY KEY,
    produto_id integer NOT NULL REFERENCES produtos (id),
    quantidade integer NOT NULL
  );
  INSERT INTO produtos (id, nome, preco, estoque) VALUES
    (1, 'Ração da Bella', 89.9, 50),
    (2, 'Coleira de dálmata', 39.9, 5),
    (3, 'Bolinha', 12.5, 0);
`);

/** O pedaço do `pg.Pool` que a loja usa (o pg-mem não traz tipos para o adapter). */
export interface Pool {
  query<Row>(text: string, values?: unknown[]): Promise<{ rows: Row[] }>;
}

const { Pool: MemPool } = db.adapters.createPg() as { Pool: new () => Pool };

/** Pool usado pela loja. */
export const pool: Pool = new MemPool();
