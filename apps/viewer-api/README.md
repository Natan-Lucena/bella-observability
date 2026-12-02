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

| Variável         | Obrigatória | Descrição                                                                       |
| ---------------- | ----------- | ------------------------------------------------------------------------------- |
| `DATABASE_URL`   | Sim         | Postgres (`postgres://...`); no Neon, com `?sslmode=require`                    |
| `JWT_SECRET`     | Sim         | Segredo dos tokens do painel, mínimo 32 caracteres                              |
| `PORT`           | Não         | Padrão `3333`                                                                   |
| `CRON_SECRET`    | Não         | Habilita a rota de limpeza da Vercel Cron                                       |
| `BELLA_API_KEY`  | Não         | Key de um projeto do próprio Viewer: liga a observabilidade da API (ver abaixo) |
| `BELLA_ENDPOINT` | Não         | URL do Viewer que recebe esses dados (em produção, o próprio site)              |

## A API observada pela própria Bella

Com `BELLA_API_KEY` e `BELLA_ENDPOINT` definidas, a API usa a `@bella-observability/core` em si mesma
([`src/observability.ts`](src/observability.ts)) e manda os dados para um projeto do Viewer, como serviço
`bella-viewer-api`:

- **Traces:** um span por requisição (`bellaMiddleware`), com um span filho por consulta ao Postgres
  (`SELECT logs`, `INSERT spans`..., via `instrumentPg` de `@bella-observability/core/pg`) e pelo hash de
  senha (`scrypt.verify`).
- **Logs:** um por requisição, `warn` em 4xx e `error` em 5xx; a limpeza diária registra o que apagou.
- **Métricas:** `http_server_duration_ms` por rota e status, `ingest_events` por tipo e serviço,
  `ingest_rate_limited`, `auth_logins` por resultado, `auth_signups` e `projects_created`.

Cuidados:

- **Sem laço de envio:** os lotes que a API manda para o próprio `/v1/ingest` (reconhecidos pela key dela)
  rodam silenciados, sem span nem métrica. Senão cada envio geraria outro.
- **Serverless:** a função congela depois da resposta, então o envio vai para o `waitUntil` da Vercel, sem
  atrasar a resposta ([`src/vercel.ts`](src/vercel.ts)).
- **Rotas sem IDs:** a normalização padrão do `bellaMiddleware` (`normalizeRoute`) troca os UUIDs por
  `:id`, para `/api/projects/:id/summary` ser uma rota só nos gráficos.
- Sem as duas variáveis (testes, dev local), nada é instrumentado.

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

### Projetos, membros e API keys

Cada projeto tem membros com papel `owner` (gerencia tudo) ou `viewer` (só lê). Quem não é membro recebe
`404`, como se o projeto não existisse; um `viewer` que tenta uma ação de `owner` recebe `403 forbidden`.
As consultas abaixo valem para qualquer membro.

| Método   | Rota                                       | Quem               | Descrição                                                                                                      |
| -------- | ------------------------------------------ | ------------------ | -------------------------------------------------------------------------------------------------------------- |
| `GET`    | `/api/projects`                            | membro             | Lista os projetos, com o `role` do usuário em cada um                                                          |
| `POST`   | `/api/projects`                            | —                  | `{ name }` → `201 { project, apiKey }` (quem cria é `owner`; a primeira key vem junto)                         |
| `PATCH`  | `/api/projects/:projectId`                 | owner              | `{ name }` → renomeia                                                                                          |
| `DELETE` | `/api/projects/:projectId`                 | owner              | Apaga o projeto, os membros, as keys e os eventos (`204`)                                                      |
| `GET`    | `/api/projects/:projectId/keys`            | membro             | Lista as keys (só `prefix`, nunca a key)                                                                       |
| `POST`   | `/api/projects/:projectId/keys`            | owner              | Gera uma key → `201 { apiKey }` (a `key` aparece só aqui)                                                      |
| `DELETE` | `/api/projects/:projectId/keys/:keyId`     | owner              | Revoga a key (os dados enviados com ela ficam)                                                                 |
| `GET`    | `/api/projects/:projectId/members`         | membro             | `{ items: [{ userId, email, role, createdAt }] }`, owners primeiro                                             |
| `POST`   | `/api/projects/:projectId/members`         | owner              | `{ email, role? }` (padrão `viewer`) → `201 { member }`; `404` se o e-mail não tem conta; `409` se já é membro |
| `PATCH`  | `/api/projects/:projectId/members/:userId` | owner              | `{ role }` → muda o papel; `409` ao rebaixar o último owner                                                    |
| `DELETE` | `/api/projects/:projectId/members/:userId` | owner ou o próprio | Remove o membro ou sai do projeto (`204`); `409` se for o último owner                                         |

O convite não envia e-mail: a pessoa precisa ter conta no Viewer e passa a ver o projeto na hora.

### Consultas

Todas em `/api/projects/:projectId`. Datas em ISO-8601.

| Rota                   | Parâmetros                                                                                               | Resposta                                                                                                                                                                                                                                                      |
| ---------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /logs`            | `level` (ex.: `error,fatal`), `q` (texto), `service`, `traceId`, `from`, `to`, `limit` (≤ 200), `cursor` | `{ items, nextCursor }`, mais recentes primeiro                                                                                                                                                                                                               |
| `GET /traces`          | `status` (`ok`/`error`), `service`, `from`, `to`, `limit`, `cursor`                                      | `{ items: [{ traceId, rootName, startTime, durationMs, spanCount, services, status }], nextCursor }`                                                                                                                                                          |
| `GET /traces/:traceId` | —                                                                                                        | `{ traceId, spans, logs }`                                                                                                                                                                                                                                    |
| `GET /metrics`         | —                                                                                                        | `{ items: [{ name, type, unit, lastSeen }] }`                                                                                                                                                                                                                 |
| `GET /metrics/:name`   | `from`, `to` (padrão: última hora), `buckets` (padrão 60)                                                | `{ type, unit, points }`: counter = soma; gauge = último valor; histogram = `count`, `avg`, `p50`, `p95`                                                                                                                                                      |
| `GET /summary`         | `from`, `to` (padrão: últimas 24h)                                                                       | `{ logs, errors, traces, errorTraces, p95DurationMs }`                                                                                                                                                                                                        |
| `GET /service-map`     | `from`, `to` (padrão: últimas 24h)                                                                       | `{ nodes, edges }`: nós de serviço (entradas, erros, latência média) e de banco (`db:postgresql`); arestas `call` (pai → filho entre serviços) e `database` (spans `client` com `db.system`), com `calls`, `errors`, `avgMs` e `p95Ms` medidos por quem chama |

### Retenção

| Método | Rota                | Auth                   | Descrição                                        |
| ------ | ------------------- | ---------------------- | ------------------------------------------------ |
| `GET`  | `/api/cron/cleanup` | `Bearer <CRON_SECRET>` | Apaga logs, spans e métricas com mais de 30 dias |

## Segurança

- **Senhas:** scrypt (`node:crypto`), no formato `scrypt$N$r$p$salt$hash`.
- **API keys:** o banco guarda só o hash SHA-256; a key aparece uma única vez.
- **Login:** a mesma mensagem para e-mail inexistente e senha errada, para não revelar quais e-mails têm conta.
- **Convite de membro (trade-off aceito):** ao contrário do login, o `POST /members` diz quando o e-mail
  não tem conta (`404`), para ajudar quem convida. Como qualquer usuário pode criar um projeto e virar
  owner, isso permite descobrir quais e-mails estão cadastrados no Viewer. Para um projeto acadêmico, a
  mensagem útil compensa; a solução futura é um convite pendente, que responde igual nos dois casos e é
  aceito quando a pessoa se cadastra.
- **Último owner:** rebaixar ou remover um owner trava as linhas dos owners do projeto
  (`select ... for update`) na mesma transação da alteração, então dois owners agindo ao mesmo tempo não
  deixam o projeto sem nenhum.

## Banco

O schema está em [`src/db/schema.ts`](src/db/schema.ts) e as migrations em [`drizzle/`](drizzle).
Depois de mudar o schema: `pnpm db:generate` e `pnpm db:migrate`.

## Testes

```bash
pnpm test   # na raiz do monorepo
```

Os testes usam **PGlite** (Postgres em WebAssembly, em memória): nada de Docker no CI.
[`end-to-end.test.ts`](test/end-to-end.test.ts) usa a lib de verdade enviando para a API numa porta real.
