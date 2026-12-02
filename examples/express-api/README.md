# Exemplo: loja-api (Express)

Uma loja fake instrumentada com a Bella. Mostra a lib num servidor web:

| Recurso da lib                                                                       | Onde                                                     |
| ------------------------------------------------------------------------------------ | -------------------------------------------------------- |
| `createBella()` com `redact()`                                                       | [`src/index.ts`](src/index.ts)                           |
| Middleware Express (`core/express`): span por requisição, rota, status, log          | [`src/index.ts`](src/index.ts)                           |
| `bellaErrorHandler()`: a exceção da rota `/erro` vai para o span                     | [`src/index.ts`](src/index.ts)                           |
| Decorators `@Traced`, `@Timed`, `@Counted`                                           | [`src/pedidos.ts`](src/pedidos.ts), `PedidoService`      |
| Plugin `pgPlugin` (`core/pg`): um span por consulta SQL, sem código no `Repositorio` | [`src/index.ts`](src/index.ts), [`src/db.ts`](src/db.ts) |
| Métricas: counter `pedidos_criados`, gauge `estoque`                                 | [`src/pedidos.ts`](src/pedidos.ts)                       |

## Rotas

| Rota                                        | O que acontece                                           |
| ------------------------------------------- | -------------------------------------------------------- |
| `GET /produtos`                             | Lista os produtos                                        |
| `POST /pedidos` `{ produtoId, quantidade }` | Cria o pedido (201) ou recusa por falta de estoque (409) |
| `POST /login`                               | Loga o corpo inteiro; o `redact()` mascara a senha       |
| `GET /erro`                                 | Lança uma exceção (500), registrada no span              |

## Rodando

```bash
pnpm start                                                      # http://localhost:4000, eventos no console
BELLA_API_KEY=bella_... BELLA_ENDPOINT=http://localhost:3333 pnpm start   # envia ao Viewer
```

O banco é um Postgres em memória ([pg-mem](https://github.com/oguimbal/pg-mem)), com a mesma API do
`pg.Pool`: nada para instalar, e o trace mostra o SQL real (`SELECT produtos`, `UPDATE produtos`,
`INSERT pedidos`). Com um Postgres de verdade, troque o pool em [`src/db.ts`](src/db.ts) por
`new pg.Pool({ connectionString })`; o `bella.use(pgPlugin(pool))` continua igual.

O pg-mem 3.0.14 tem um bug na subtração entre tipos diferentes (`estoque - $1` calculava `$1 - estoque`).
Ele é corrigido por um patch do pnpm, aplicado sozinho no `pnpm install`:
[`patches/pg-mem@3.0.14.patch`](../../patches/pg-mem@3.0.14.patch). Ao atualizar o pg-mem, confira se a
correção já veio na nova versão e remova o patch.

Para ver o trace atravessando dois serviços, use o `pnpm demo` na raiz (ver [`../README.md`](../README.md)).
