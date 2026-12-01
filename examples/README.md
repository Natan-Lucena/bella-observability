# Exemplos de reuso

Dois serviços diferentes usando a mesma `@bella-observability/core`. É a demonstração de reuso pedida no
trabalho (seções 2.e e 3.c do enunciado).

| Exemplo                      | Contexto                   | O que mostra                                                                                                                                                        |
| ---------------------------- | -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`express-api`](express-api) | API web (Express)          | Middleware (`core/express`), decorators `@Traced`/`@Timed`/`@Counted`, `bella.trace` para as consultas ao "banco", `redact()` no login, erro 500 registrado no span |
| [`worker-cli`](worker-cli)   | Script de linha de comando | API funcional, `instrumentFetch` propagando o trace para a API, métricas de fila, `shutdown()` no fim                                                               |

## Rodando tudo de uma vez

Com a Viewer API no ar (veja [`apps/viewer-api`](../apps/viewer-api)):

```bash
pnpm demo
```

O script entra no Viewer com um usuário de demo, gera uma API key para cada serviço no projeto
`loja-demo`, sobe a `express-api`, roda o `worker-cli` contra ela e imprime o trace que atravessou os dois:

```
loja-worker  processar-job                         60ms ok
loja-worker    POST localhost:4000/pedidos         60ms ok
loja-api         POST /pedidos                     57ms ok
loja-api           PedidoService.criar             57ms ok
loja-api             db.select                     25ms ok
loja-api             db.update                     30ms ok
```

## Rodando cada um

Sem `BELLA_API_KEY`/`BELLA_ENDPOINT`, os eventos aparecem só no console.

```bash
cd examples/express-api && pnpm start             # http://localhost:4000
cd examples/worker-cli && pnpm start              # API_URL=http://localhost:4000, JOBS=6
```
