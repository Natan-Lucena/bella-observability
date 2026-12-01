# Bella Viewer API

API do Bella Viewer: recebe os eventos enviados pela `@bella-observability/core` em `POST /v1/ingest`
e serve o painel (cadastro, login, projetos, API keys e consultas).

## Stack

Express 5 · Drizzle ORM · Postgres (Docker local, Neon em produção) · JWT (`jose`) · Zod (schemas do
`@bella-observability/protocol`) · testes com Vitest + Supertest + PGlite.

## Rodando localmente

Pré-requisitos: Node.js 22, pnpm e Docker.

```bash
cd apps/viewer-api
cp .env.example .env     # depois troque o JWT_SECRET (o comando para gerar está no arquivo)
pnpm db:up               # sobe o Postgres 17 no Docker (porta 5432)
pnpm db:migrate          # cria as tabelas
pnpm dev                 # API em http://localhost:3333 (recarrega ao salvar)
```

O fluxo completo (cadastro → login → projeto → key → ingestão → consultas) está em
[`requests.http`](requests.http), pronto para a extensão REST Client do VS Code.

Para testar a ingestão sem passar pelo cadastro, `pnpm seed` cria usuário, projeto e uma key de uma vez.

## Variáveis de ambiente

| Variável       | Obrigatória | Descrição                                                    |
| -------------- | ----------- | ------------------------------------------------------------ |
| `DATABASE_URL` | Sim         | Postgres (`postgres://...`); no Neon, com `?sslmode=require` |
| `JWT_SECRET`   | Sim         | Segredo dos tokens do painel, mínimo 32 caracteres           |
| `PORT`         | Não         | Padrão `3333`                                                |
| `CRON_SECRET`  | Não         | Habilita a rota de limpeza da Vercel Cron                    |

## Rotas

Todo erro segue o formato `{ "error": { "code": "...", "message": "..." } }`.

### Lib → Viewer

| Método | Rota         | Auth              | Descrição                                                            |
| ------ | ------------ | ----------------- | -------------------------------------------------------------------- |
| `POST` | `/v1/ingest` | `Bearer <apiKey>` | Recebe um `IngestBatch` (logs, spans, métricas) → `202 { accepted }` |

| Status | Código                | Quando                                                           | A lib faz retry? |
| ------ | --------------------- | ---------------------------------------------------------------- | ---------------- |
| 400    | `invalid_payload`     | JSON malformado ou fora do protocolo (a mensagem aponta o campo) | Não              |
| 400    | `unsupported_version` | `protocolVersion` diferente de 1                                 | Não              |
| 401    | `unauthorized`        | Key ausente, inválida ou revogada                                | Não              |
| 413    | `payload_too_large`   | Corpo acima de 4,5 MB                                            | Não              |
| 500    | `internal_error`      | Falha no servidor                                                | Sim              |

### Autenticação do painel

| Método | Rota               | Corpo / resposta                                                                           |
| ------ | ------------------ | ------------------------------------------------------------------------------------------ |
| `POST` | `/api/auth/signup` | `{ email, password }` (mín. 8) → `201 { user, token }`; `409 conflict` se o e-mail existir |
| `POST` | `/api/auth/login`  | `{ email, password }` → `{ user, token }`; `401 invalid_credentials`                       |
| `GET`  | `/api/auth/me`     | → `{ user }`                                                                               |

O `token` é um JWT HS256 válido por 7 dias. As demais rotas `/api` exigem `Authorization: Bearer <token>`.

### Projetos e API keys

Um usuário só enxerga os próprios projetos; projeto de outro usuário responde `404`.

| Método   | Rota                                   | Descrição                                                         |
| -------- | -------------------------------------- | ----------------------------------------------------------------- |
| `GET`    | `/api/projects`                        | Lista os projetos                                                 |
| `POST`   | `/api/projects`                        | `{ name }` → `201 { project, apiKey }` (a primeira key vem junto) |
| `PATCH`  | `/api/projects/:projectId`             | `{ name }` → renomeia                                             |
| `DELETE` | `/api/projects/:projectId`             | Apaga o projeto, as keys e os eventos (`204`)                     |
| `GET`    | `/api/projects/:projectId/keys`        | Lista as keys (só `prefix`, nunca a key)                          |
| `POST`   | `/api/projects/:projectId/keys`        | Gera uma key → `201 { apiKey }` (a `key` aparece só aqui)         |
| `DELETE` | `/api/projects/:projectId/keys/:keyId` | Revoga a key (os dados enviados com ela ficam)                    |

### Consultas

Todas em `/api/projects/:projectId`. Datas em ISO-8601.

| Rota                   | Parâmetros                                                                                               | Resposta                                                                                                 |
| ---------------------- | -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `GET /logs`            | `level` (ex.: `error,fatal`), `q` (texto), `service`, `traceId`, `from`, `to`, `limit` (≤ 200), `cursor` | `{ items, nextCursor }`, mais recentes primeiro                                                          |
| `GET /traces`          | `status` (`ok`/`error`), `service`, `from`, `to`, `limit`, `cursor`                                      | `{ items: [{ traceId, rootName, startTime, durationMs, spanCount, services, status }], nextCursor }`     |
| `GET /traces/:traceId` | —                                                                                                        | `{ traceId, spans, logs }`                                                                               |
| `GET /metrics`         | —                                                                                                        | `{ items: [{ name, type, unit, lastSeen }] }`                                                            |
| `GET /metrics/:name`   | `from`, `to` (padrão: última hora), `buckets` (padrão 60)                                                | `{ type, unit, points }`: counter = soma; gauge = último valor; histogram = `count`, `avg`, `p50`, `p95` |
| `GET /summary`         | `from`, `to` (padrão: últimas 24h)                                                                       | `{ logs, errors, traces, errorTraces, p95DurationMs }`                                                   |

### Retenção

| Método | Rota                | Auth                   | Descrição                                        |
| ------ | ------------------- | ---------------------- | ------------------------------------------------ |
| `GET`  | `/api/cron/cleanup` | `Bearer <CRON_SECRET>` | Apaga logs, spans e métricas com mais de 30 dias |

## Segurança

- **Senhas:** scrypt (`node:crypto`), no formato `scrypt$N$r$p$salt$hash`.
- **API keys:** o banco guarda só o hash SHA-256; a key aparece uma única vez.
- **Login:** a mesma mensagem para e-mail inexistente e senha errada, para não revelar quais e-mails têm conta.

## Banco

O schema está em [`src/db/schema.ts`](src/db/schema.ts) e as migrations em [`drizzle/`](drizzle).
Depois de mudar o schema: `pnpm db:generate` e `pnpm db:migrate`.

## Testes

```bash
pnpm test   # na raiz do monorepo
```

Os testes usam **PGlite** (Postgres em WebAssembly, em memória): nada de Docker no CI.
[`end-to-end.test.ts`](test/end-to-end.test.ts) usa a lib de verdade enviando para a API numa porta real.
