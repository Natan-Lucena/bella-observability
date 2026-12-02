import { Counted, getBella, Timed, Traced } from "@bella-observability/core";

import { pool } from "./db.js";

export interface Produto {
  id: number;
  nome: string;
  preco: number;
  estoque: number;
}

/** Erro de regra de negócio: vira HTTP 409 na rota. */
export class EstoqueInsuficienteError extends Error {}

interface ProdutoRow {
  id: number;
  nome: string;
  preco: string | number;
  estoque: number;
}

const paraProduto = (row: ProdutoRow): Produto => ({ ...row, preco: Number(row.preco) });

/**
 * Acesso ao Postgres. Nenhuma linha de observabilidade aqui: o `pgPlugin` (registrado no
 * `index.ts`) cria um span `client` por consulta, com o SQL, dentro do span da requisição.
 */
class Repositorio {
  async listar(): Promise<Produto[]> {
    const { rows } = await pool.query<ProdutoRow>(
      "SELECT id, nome, preco, estoque FROM produtos ORDER BY id",
    );
    return rows.map(paraProduto);
  }

  async buscar(id: number): Promise<Produto | undefined> {
    const { rows } = await pool.query<ProdutoRow>(
      "SELECT id, nome, preco, estoque FROM produtos WHERE id = $1",
      [id],
    );
    return rows[0] && paraProduto(rows[0]);
  }

  async reservar(produto: Produto, quantidade: number) {
    // O cast em `$1::integer` contorna um bug do pg-mem, que sem ele calcula `$1 - estoque`.
    const estoque = await pool.query<{ estoque: number }>(
      "UPDATE produtos SET estoque = estoque - $1::integer WHERE id = $2 RETURNING estoque",
      [quantidade, produto.id],
    );
    produto.estoque = estoque.rows[0]!.estoque;
    const pedido = await pool.query<{ id: number }>(
      "INSERT INTO pedidos (produto_id, quantidade) VALUES ($1, $2) RETURNING id",
      [produto.id, quantidade],
    );
    return { id: pedido.rows[0]!.id, produtoId: produto.id, quantidade };
  }
}

/** Regras da loja, instrumentadas com os decorators da Bella. */
export class PedidoService {
  private readonly repositorio = new Repositorio();

  @Traced()
  listarProdutos() {
    return this.repositorio.listar();
  }

  @Traced()
  @Timed("pedido_criacao_ms")
  @Counted("pedidos_tentados")
  async criar(produtoId: number, quantidade: number) {
    const bella = getBella()!;
    const produto = await this.repositorio.buscar(produtoId);
    if (!produto) throw new Error(`produto ${produtoId} não existe`);

    if (produto.estoque < quantidade) {
      bella.logger.warn("estoque insuficiente", {
        produtoId,
        pedido: quantidade,
        estoque: produto.estoque,
      });
      throw new EstoqueInsuficienteError(`só há ${produto.estoque} unidade(s) de ${produto.nome}`);
    }

    const pedido = await this.repositorio.reservar(produto, quantidade);
    bella.logger.info("pedido criado", { pedidoId: pedido.id, produtoId, quantidade });
    bella.metrics.counter("pedidos_criados").add(1, { produto: produto.nome });
    bella.metrics.gauge("estoque", { unit: "un" }).set(produto.estoque, { produto: produto.nome });
    return pedido;
  }
}
