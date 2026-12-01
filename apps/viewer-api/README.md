# Bella Viewer API

API do Bella Viewer: recebe os eventos enviados pela `@bella-observability/core` em `POST /v1/ingest`
e serve as consultas do painel.

> **Status:** M2 do [roadmap](../../docs/roadmap.md). Ingestão completa (logs, spans e métricas) e
> consulta de logs. Cadastro, login (JWT), projetos, keys e as demais consultas chegam no M4.

## Stack

Express 5 · Drizzle ORM · Postgres (Docker local, Neon em produção) · Zod (schemas do
`@bella-observability/protocol`) · testes com Vitest + Supertest + PGlite.

## Rodando localmente

Pré-requisitos: Node.js 22, pnpm e Docker.

```bash
cd apps/viewer-api
cp .env.example .env     # já aponta para o Postgres do docker-compose
pnpm db:up               # sobe o Postgres 17 no Docker (porta 5432)
pnpm db:migrate          # cria as tabelas
pnpm seed                # cria usuário, projeto e imprime uma API key
pnpm dev                 # API em http://localhost:3333 (recarrega ao salvar)
```

Com a key do `seed`, qualquer app usando a lib envia para cá:

```bash
BELLA_API_KEY=bella_... BELLA_ENDPOINT=http://localhost:3333 node meu-app.js
```

As requisições de exemplo estão em [`requests.http`](requests.http) (extensão REST Client do VS Code,
ou importe no Insomnia).

## Rotas

| Método | Rota                                     | Auth                             | Descrição                                       |
| ------ | ---------------------------------------- | -------------------------------- | ----------------------------------------------- |
| `GET`  | `/health`                                | —                                | Saúde da API                                    |
| `POST` | `/v1/ingest`                             | `Authorization: Bearer <apiKey>` | Recebe um `IngestBatch` (logs, spans, métricas) |
| `GET`  | `/api/projects/:projectId/logs?limit=50` | — (JWT no M4)                    | Logs do projeto, mais recentes primeiro         |

### Respostas de `/v1/ingest`

| Status | Código                | Quando                                                           | A lib faz retry? |
| ------ | --------------------- | ---------------------------------------------------------------- | ---------------- |
| 202    | —                     | Lote gravado: `{ accepted: { logs, spans, metrics } }`           | —                |
| 400    | `invalid_payload`     | JSON malformado ou fora do protocolo (a mensagem aponta o campo) | Não              |
| 400    | `unsupported_version` | `protocolVersion` diferente de 1                                 | Não              |
| 401    | `unauthorized`        | Key ausente, inválida ou revogada                                | Não              |
| 413    | `payload_too_large`   | Corpo acima de 4,5 MB                                            | Não              |
| 500    | `internal_error`      | Falha no servidor                                                | Sim              |

Todo erro segue o formato `{ "error": { "code": "...", "message": "..." } }`.

## Banco

O schema está em [`src/db/schema.ts`](src/db/schema.ts) e as migrations em [`drizzle/`](drizzle).
Depois de mudar o schema:

```bash
pnpm db:generate   # gera a migration SQL
pnpm db:migrate    # aplica
```

- API keys: só o **hash SHA-256** é guardado; a key aparece uma única vez (no `seed`, por enquanto).
- Senhas: **scrypt** (`node:crypto`), no formato `scrypt$N$r$p$salt$hash`.
- Spans reenviados (mesmo `traceId` + `spanId` no projeto) são ignorados, sem duplicar.

## Testes

```bash
pnpm test   # na raiz do monorepo
```

Os testes usam **PGlite** (Postgres compilado para WebAssembly, em memória): nada de Docker no CI.
O teste [`end-to-end.test.ts`](test/end-to-end.test.ts) sobe a API numa porta real e usa a lib de verdade
para enviar logs: lib → HTTP → Express → Drizzle → Postgres.
