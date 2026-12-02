# Exemplos de reuso

Serviços diferentes usando a mesma `@bella-observability/core`. É a demonstração de reuso pedida no
trabalho (seções 2.e e 3.c do enunciado).

| Exemplo                      | Contexto                   | O que mostra                                                                                                                                                                                                         |
| ---------------------------- | -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`express-api`](express-api) | API web (Express)          | Middleware (`core/express`), decorators `@Traced`/`@Timed`/`@Counted`, plugin `pgPlugin` (`core/pg`) com um span por consulta SQL (Postgres em memória com pg-mem), `redact()` no login, erro 500 registrado no span |
| [`worker-cli`](worker-cli)   | Script de linha de comando | API funcional, `instrumentFetch` propagando o trace para a API, métricas de fila, `shutdown()` no fim                                                                                                                |
| [`fastify-api`](fastify-api) | API web (Fastify)          | Plugin `bellaFastify()` (`core/fastify`) com o mesmo span, métrica e log do Express, rotas com `prefix` de parâmetro, `bella.trace` na regra de negócio                                                              |
| [`hono-api`](hono-api)       | API web (Hono, no Node)    | `bellaMiddleware()` (`core/hono`), sub-app em `app.route()` com parâmetro, `bella.trace` na moderação                                                                                                                |

## Rodando tudo de uma vez

Com a Viewer API no ar (veja [`apps/viewer-api`](../apps/viewer-api)):

```bash
pnpm demo
```

O script entra no Viewer com um usuário de demo, gera uma API key para cada serviço no projeto
`loja-demo`, sobe a `express-api`, roda o `worker-cli` contra ela e imprime o trace que atravessou os dois:

```
loja-worker  processar-job                          9ms ok
loja-worker    POST localhost:4000/pedidos          8ms ok
loja-api         POST /pedidos                      5ms ok
loja-api           PedidoService.criar              4ms ok
loja-api             SELECT produtos                1ms ok
loja-api             UPDATE produtos                1ms ok
loja-api             INSERT pedidos                 1ms ok
```

No fim, ele mostra também o **mapa de serviços** do projeto (a tela "Mapa" do Viewer), montado só a
partir dos spans que as duas aplicações enviaram:

```
loja-worker → loja-api              6 chamadas  1 com erro  média 19ms  p95 51ms
loja-api → postgresql              13 chamadas  0 com erro  média 3ms  p95 6ms
```

## Rodando cada um

Sem `BELLA_API_KEY`/`BELLA_ENDPOINT`, os eventos aparecem só no console.

```bash
cd examples/express-api && pnpm start             # http://localhost:4000
cd examples/worker-cli && pnpm start              # API_URL=http://localhost:4000, JOBS=6
cd examples/fastify-api && pnpm start             # http://localhost:4001
cd examples/hono-api && pnpm start                # http://localhost:4002
```
