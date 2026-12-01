import { Counted, getBella, Timed, Traced } from "@bella-observability/core";

export interface Produto {
  id: number;
  nome: string;
  preco: number;
  estoque: number;
}

/** Erro de regra de negócio: vira HTTP 409 na rota. */
export class EstoqueInsuficienteError extends Error {}

const espera = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** "Banco" em memória, com latência simulada. Cada operação vira um span `client`. */
class Repositorio {
  private readonly produtos: Produto[] = [
    { id: 1, nome: "Ração da Bella", preco: 89.9, estoque: 50 },
    { id: 2, nome: "Coleira de dálmata", preco: 39.9, estoque: 5 },
    { id: 3, nome: "Bolinha", preco: 12.5, estoque: 0 },
  ];
  private proximoPedido = 1;

  private consulta<T>(operacao: string, fn: () => T): Promise<T> {
    // API funcional: um span por "query", com o tipo e a operação como atributos.
    return getBella()!.trace(
      `db.${operacao}`,
      { kind: "client", attributes: { "db.system": "memoria", "db.operation": operacao } },
      async () => {
        await espera(5 + Math.random() * 20);
        return fn();
      },
    );
  }

  listar() {
    return this.consulta("select", () => this.produtos);
  }

  buscar(id: number) {
    return this.consulta("select", () => this.produtos.find((p) => p.id === id));
  }

  reservar(produto: Produto, quantidade: number) {
    return this.consulta("update", () => {
      produto.estoque -= quantidade;
      return { id: this.proximoPedido++, produtoId: produto.id, quantidade };
    });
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
