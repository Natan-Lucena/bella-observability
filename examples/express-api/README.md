# Exemplo: loja-api (Express)

Uma loja fake instrumentada com a Bella. Mostra a lib num servidor web:

| Recurso da lib                                                              | Onde                                                |
| --------------------------------------------------------------------------- | --------------------------------------------------- |
| `createBella()` com `redact()`                                              | [`src/index.ts`](src/index.ts)                      |
| Middleware Express (`core/express`): span por requisição, rota, status, log | [`src/index.ts`](src/index.ts)                      |
| `bellaErrorHandler()`: a exceção da rota `/erro` vai para o span            | [`src/index.ts`](src/index.ts)                      |
| Decorators `@Traced`, `@Timed`, `@Counted`                                  | [`src/pedidos.ts`](src/pedidos.ts), `PedidoService` |
| `bella.trace()` com `kind: "client"` para cada consulta ao "banco"          | [`src/pedidos.ts`](src/pedidos.ts), `Repositorio`   |
| Métricas: counter `pedidos_criados`, gauge `estoque`                        | [`src/pedidos.ts`](src/pedidos.ts)                  |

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

Para ver o trace atravessando dois serviços, use o `pnpm demo` na raiz (ver [`../README.md`](../README.md)).
