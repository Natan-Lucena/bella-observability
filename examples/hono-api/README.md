# Exemplo: avaliacoes-api (Hono)

Avaliações de produtos instrumentadas com a Bella, no Hono (rodando no Node com `@hono/node-server`).
Mostra o adapter Hono com o mesmo formato de span, métrica e log do adapter Express:

| Recurso da lib                                                            | Onde                                     |
| ------------------------------------------------------------------------- | ---------------------------------------- |
| `createBella()` com `redact()`                                            | [`src/index.ts`](src/index.ts)           |
| `bellaMiddleware()` (`core/hono`): span por requisição, rota, status, log | [`src/index.ts`](src/index.ts)           |
| Sub-app em `app.route("/produtos/:produtoId")`: no Viewer, uma rota só    | [`src/index.ts`](src/index.ts)           |
| `bella.trace()` para a moderação, filho do span da requisição             | [`src/avaliacoes.ts`](src/avaliacoes.ts) |
| Métricas: histogram `avaliacao_nota`, counter `avaliacoes_bloqueadas`     | [`src/avaliacoes.ts`](src/avaliacoes.ts) |

## Rotas

| Rota                                                          | O que acontece                                                           |
| ------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `GET /produtos/:produtoId/avaliacoes`                         | Lista as avaliações e a média                                            |
| `POST /produtos/:produtoId/avaliacoes` `{ nota, comentario }` | Cria (201), recusa nota fora de 1 a 5 (400) ou comentário moderado (422) |
| `GET /erro`                                                   | Lança uma exceção (500), registrada no span                              |

Comentários com "spam" ou "golpe" são bloqueados pela moderação.

## Rodando

```bash
pnpm start                                                                # http://localhost:4002, eventos no console
BELLA_API_KEY=bella_... BELLA_ENDPOINT=http://localhost:3333 pnpm start   # envia ao Viewer
```

```bash
curl -X POST localhost:4002/produtos/1/avaliacoes -H 'content-type: application/json' \
  -d '{"nota":5,"comentario":"A Bella aprovou"}'
```
