# Exemplo: agenda-api (Fastify)

Agenda de banho e tosa instrumentada com a Bella. Mostra o adapter Fastify com o mesmo formato de span,
métrica e log do adapter Express:

| Recurso da lib                                                                   | Onde                                         |
| -------------------------------------------------------------------------------- | -------------------------------------------- |
| `createBella()` com `redact()`                                                   | [`src/index.ts`](src/index.ts)               |
| Plugin `bellaFastify()` (`core/fastify`): span por requisição, rota, status, log | [`src/index.ts`](src/index.ts)               |
| Rotas com `prefix` de parâmetro: no Viewer, `/lojas/:lojaId/agendamentos`        | [`src/index.ts`](src/index.ts)               |
| `bella.trace()` para a regra de negócio, filho do span da requisição             | [`src/agendamentos.ts`](src/agendamentos.ts) |
| Métricas: counters `agendamentos_criados` e `agendamentos_recusados`, histogram  | [`src/agendamentos.ts`](src/agendamentos.ts) |

## Rotas

| Rota                                                                 | O que acontece                                                                                              |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `GET /lojas/:lojaId/servicos`                                        | Lista os serviços e a duração de cada um                                                                    |
| `POST /lojas/:lojaId/agendamentos` `{ cachorro, servico, tutorCpf }` | Agenda (201), recusa com a agenda lotada (409) ou serviço inválido (400); o `redact()` mascara o CPF no log |
| `GET /lojas/:lojaId/agendamentos/:id`                                | Busca um agendamento (404 se não existir)                                                                   |
| `GET /erro`                                                          | Lança uma exceção (500), registrada no span                                                                 |

Cada loja tem 3 horários: o quarto agendamento na mesma loja recebe 409.

## Rodando

```bash
pnpm start                                                                # http://localhost:4001, eventos no console
BELLA_API_KEY=bella_... BELLA_ENDPOINT=http://localhost:3333 pnpm start   # envia ao Viewer
```

```bash
curl -X POST localhost:4001/lojas/1/agendamentos -H 'content-type: application/json' \
  -d '{"cachorro":"Bella","servico":"banho","tutorCpf":"123.456.789-09"}'
```
