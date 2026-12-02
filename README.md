<div align="center">

# 🐾 Bella-Observability

<img src="https://media.giphy.com/media/zHSd0MXEiizh6/giphy.gif" alt="Bella, a dálmata mascote do projeto" width="360" />

_Conheça a Bella: farejando tudo o que acontece na sua aplicação._

Biblioteca de observabilidade para TypeScript (logs, métricas e traces) com um painel próprio, o **Bella Viewer**.
Trabalho 2 de Reuso de Software (QXD0068, UFC Quixadá). **Entregue em 02/12/2026.**

[![CI](https://github.com/Natan-Lucena/bella-observability/actions/workflows/ci.yml/badge.svg)](https://github.com/Natan-Lucena/bella-observability/actions/workflows/ci.yml)
[![npm core](https://img.shields.io/npm/v/@bella-observability/core?label=%40bella-observability%2Fcore)](https://www.npmjs.com/package/@bella-observability/core)
[![npm protocol](https://img.shields.io/npm/v/@bella-observability/protocol?label=%40bella-observability%2Fprotocol)](https://www.npmjs.com/package/@bella-observability/protocol)

**[Bella Viewer no ar](https://bella-observability.vercel.app)** · **[Referência da API](https://natan-lucena.github.io/bella-observability/)** · **[Pacote no npm](https://www.npmjs.com/package/@bella-observability/core)**

</div>

## Início rápido

```bash
pnpm add @bella-observability/core
```

```ts
import { createBella, redact } from "@bella-observability/core";

const bella = createBella({ service: "loja-api", processors: [redact()] });

await bella.trace("criar-pedido", async () => {
  bella.logger.info("pedido criado", { pedidoId: 42 }); // ligado ao trace
  bella.metrics.counter("pedidos_criados").add();
});
```

Com `BELLA_API_KEY` e `BELLA_ENDPOINT` no ambiente, tudo vai para o Bella Viewer; sem elas, para o terminal.
Para usar o Viewer publicado: crie uma conta em https://bella-observability.vercel.app, crie um projeto e use
`BELLA_ENDPOINT=https://bella-observability.vercel.app` com a key gerada.
Guia completo da lib: [`packages/core/README.md`](packages/core/README.md).

## Usando com agentes de IA

[`skills/bella-observability/SKILL.md`](skills/bella-observability/SKILL.md) ensina um agente de código a
instrumentar uma aplicação com a Bella: onde criar a instância, qual adapter ligar e como decidir onde
entram traces, logs e métricas (sem duplicar o que já é automático e sem vazar dados sensíveis).

| Agente              | Como usar                                                                                                                                      |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| **Claude Code**     | Copie a pasta para `.claude/skills/bella-observability/` do seu projeto (ou `~/.claude/skills/`) e peça "adicione observabilidade com a Bella" |
| **Cursor**          | Salve o conteúdo como `.cursor/rules/bella-observability.mdc`, ou cite o arquivo no chat com `@`                                               |
| **Codex / ChatGPT** | Cole o conteúdo no `AGENTS.md` do projeto, ou anexe o arquivo na conversa                                                                      |

## Documentação

| Documento                                                                     | Conteúdo                                                                                                    |
| ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| [`packages/core/README.md`](packages/core/README.md)                          | Uso da lib: configuração, logs, traces, métricas, decorators, Express, Fastify, Hono, processors, exporters |
| [Referência da API](https://natan-lucena.github.io/bella-observability/)      | Gerada com TypeDoc a partir do código (`pnpm docs:api`)                                                     |
| [`docs/guia-extensao.md`](docs/guia-extensao.md)                              | Como escrever um Exporter, um Processor e um Plugin próprios                                                |
| [`docs/protocolo.md`](docs/protocolo.md)                                      | Especificação do `POST /v1/ingest`: formato, validação, erros, retry, propagação                            |
| [`apps/viewer-api/README.md`](apps/viewer-api/README.md)                      | API do Viewer: rotas, variáveis de ambiente, setup local                                                    |
| [`apps/viewer-web/README.md`](apps/viewer-web/README.md)                      | Front do Viewer                                                                                             |
| [`examples/README.md`](examples/README.md)                                    | Os apps de exemplo (Express, Worker, Fastify, Hono) e o `pnpm demo`                                         |
| [`docs/deploy.md`](docs/deploy.md)                                            | Publicação no npm e deploy na Vercel + Neon                                                                 |
| [`docs/features.md`](docs/features.md) · [`docs/roadmap.md`](docs/roadmap.md) | Mapa de features, decisões e ordem de implementação                                                         |

---

## Sumário

1. [Visão geral](#1-visão-geral)
2. [Pacotes do monorepo](#2-pacotes-do-monorepo)
3. [Pipeline interno da lib](#3-pipeline-interno-da-lib)
4. [Pontos de extensão](#4-pontos-de-extensão)
5. [Fluxo de ingestão](#5-fluxo-de-ingestão)
6. [Fluxo do usuário no Viewer](#6-fluxo-do-usuário-no-viewer)
7. [Modelo de dados do Viewer](#7-modelo-de-dados-do-viewer)
8. [Deploy](#8-deploy)
9. [Desenvolvimento](#9-desenvolvimento)

---

## 1. Visão geral

A **mesma biblioteca** é usada em aplicações diferentes (APIs em Express, Fastify e Hono, e um Worker). Cada
uma se identifica com sua própria API key, e os dados de todas aparecem no Bella Viewer.

```mermaid
flowchart LR
    subgraph apps["Aplicações que reutilizam a lib"]
        api["examples/express-api<br/>createBella({ apiKey })"]
        worker["examples/worker-cli<br/>createBella({ apiKey })"]
        fastify["examples/fastify-api<br/>createBella({ apiKey })"]
        hono["examples/hono-api<br/>createBella({ apiKey })"]
    end

    subgraph viewer["Bella Viewer"]
        back["viewer-api<br/>Express"]
        front["viewer-web<br/>React + Vite"]
    end

    db[("Postgres<br/>Neon")]
    user(["Usuário"])

    api -- "POST /v1/ingest<br/>Bearer API key" --> back
    worker -- "POST /v1/ingest<br/>Bearer API key" --> back
    fastify -- "POST /v1/ingest" --> back
    hono -- "POST /v1/ingest" --> back
    back --> db
    user -- "login" --> front
    front -- "/api<br/>Bearer JWT" --> back
```

## 2. Pacotes do monorepo

```mermaid
flowchart TB
    protocol["@bella-observability/protocol<br/><i>schemas Zod + tipos do payload</i>"]

    subgraph core["@bella-observability/core"]
        main["core<br/><i>logs, métricas, traces, exporters</i>"]
        express["core/express<br/><i>adapter Express (subpath)</i>"]
        pgsub["core/pg<br/><i>plugin Postgres (subpath)</i>"]
        fastifysub["core/fastify<br/><i>adapter Fastify (subpath)</i>"]
        honosub["core/hono<br/><i>adapter Hono (subpath)</i>"]
        http["núcleo HTTP<br/><i>interno: span, rota, métrica, log</i>"]
    end

    vapi["apps/viewer-api"]
    vweb["apps/viewer-web"]
    ex1["examples/express-api"]
    ex2["examples/worker-cli"]
    ex3["examples/fastify-api"]
    ex4["examples/hono-api"]

    main -- "só tipos" --> protocol
    express --> http
    fastifysub --> http
    honosub --> http
    http --> main
    pgsub --> main
    vapi -- "valida /v1/ingest" --> protocol
    vapi --> pgsub
    vweb -- "chama" --> vapi
    ex1 --> express
    ex1 --> pgsub
    ex2 --> main
    ex3 --> fastifysub
    ex4 --> honosub
```

O `protocol` é o **contrato** entre quem envia (a lib) e quem recebe (o Viewer). Os tipos são inferidos dos
schemas Zod: o back valida o payload com o mesmo schema que define os tipos usados pela lib.

O adapter Express é um **subpath** do `core` (`import { bellaMiddleware } from "@bella-observability/core/express"`),
e o `express` é uma _peer dependency_ opcional: quem não usa Express não o instala. Os adapters Fastify
(`core/fastify`) e Hono (`core/hono`) seguem o mesmo modelo, e os três usam um núcleo HTTP interno comum:
cada adapter só traduz a requisição e a resposta do seu framework. A instrumentação do Postgres também:
`@bella-observability/core/pg`, com o `pg` como _peer dependency_ opcional.

## 3. Pipeline interno da lib

Todo sinal (log, métrica ou span) segue o mesmo caminho:

```mermaid
flowchart LR
    subgraph instr["Instrumentação"]
        fn["API funcional<br/>bella.trace() / logger.info()"]
        deco["Decorators<br/>@Traced @Timed @Counted"]
        mw["Adapters<br/>Express, Fastify, Hono"]
    end

    subgraph proc["Processors (em cadeia)"]
        p1["enrich()"] --> p2["redact()"] --> p3["filterLevel()"] --> p4["sample()"]
    end

    subgraph exp["Exporters (em paralelo)"]
        e1["consoleExporter"]
        e2["httpExporter"]
        e3["bellaViewerExporter"]
        e4["memoryExporter"]
    end

    ctx[["Contexto assíncrono<br/>traceId / spanId"]]

    fn & deco & mw --> p1
    ctx -. "injeta traceId nos logs" .-> p1
    p4 --> e1 & e2 & e3 & e4
```

## 4. Pontos de extensão

Os contratos públicos que permitem estender a lib sem alterar seu código:

```mermaid
classDiagram
    direction LR

    class Bella {
        +logger
        +metrics
        +tracer
        +use(plugin)
        +trace(name, fn)
        +flush()
        +shutdown()
    }

    class Processor {
        <<interface>>
        +process(event) event | null
    }

    class Exporter {
        <<interface>>
        +export(events)
        +flush()
        +shutdown()
    }

    class BaseExporter {
        <<abstract>>
        -buffer
        +export(events)
        +flush()
        #send(batch)*
        #shouldRetry(error)
    }

    class HttpExporter {
        #send(batch)
    }
    class ConsoleExporter {
        #send(batch)
    }
    class BellaViewerExporter {
        apiKey
        endpoint
    }

    class Plugin {
        <<interface>>
        +name
        +setup(bella)
    }

    Bella o-- "*" Processor : cadeia
    Bella o-- "*" Exporter : destinos
    Bella ..> Plugin : use()
    Exporter <|.. BaseExporter
    BaseExporter <|-- HttpExporter
    BaseExporter <|-- ConsoleExporter
    HttpExporter <|-- BellaViewerExporter
```

| Padrão                  | Onde                                                                                          |
| ----------------------- | --------------------------------------------------------------------------------------------- |
| Facade                  | `createBella()` esconde a montagem do pipeline                                                |
| Strategy / Plugin       | `Exporter`, `Processor` e `Plugin` são trocáveis                                              |
| Chain of Responsibility | Processors em cadeia; qualquer um pode descartar o evento                                     |
| Template Method         | `BaseExporter` cuida de batching e retry; a subclasse implementa só `send()`                  |
| Decorator               | `@Traced`, `@Timed`, `@Counted`                                                               |
| Adapter                 | Middleware Express, plugin Fastify, middleware Hono; `instrumentPg` envolve o `query` do `pg` |
| Injeção de dependência  | Relógio, gerador de IDs e `fetch` injetáveis                                                  |

## 5. Fluxo de ingestão

Como um evento sai da aplicação e chega ao banco, incluindo as regras de retry:

```mermaid
sequenceDiagram
    autonumber
    participant App as Aplicação
    participant Lib as Bella (lib)
    participant Exp as bellaViewerExporter
    participant API as viewer-api
    participant DB as Postgres

    App->>Lib: logger.info("pedido criado")
    Lib->>Lib: processors (enrich, redact...)
    Lib->>Exp: export(evento)
    Note over Exp: acumula no buffer até<br/>atingir o tamanho ou o tempo do lote

    Exp->>API: POST /v1/ingest (IngestBatch)<br/>Authorization: Bearer key
    API->>API: valida key (hash) e payload

    alt key inválida
        API-->>Exp: 401 unauthorized
        Note over Exp: avisa uma vez e descarta<br/>(sem retry)
    else payload inválido ou grande demais
        API-->>Exp: 400 / 413
        Note over Exp: descarta (sem retry)
    else falha temporária
        API-->>Exp: 429 / 5xx
        Note over Exp: retry com backoff exponencial
    else sucesso
        API->>DB: INSERT logs / spans / metrics
        API-->>Exp: 202 accepted
    end

    App->>Lib: shutdown()
    Lib->>Exp: flush() do que restou
```

## 6. Fluxo do usuário no Viewer

```mermaid
flowchart LR
    a["Cria conta<br/>(e-mail + senha)"] --> b["Login<br/>(recebe JWT)"]
    b --> c["Cria projeto"]
    c --> d["Gera API key<br/>(exibida uma vez)"]
    d --> e["Configura a lib<br/>BELLA_API_KEY=..."]
    e --> f["App envia<br/>logs, traces e métricas"]
    f --> g["Visualiza no painel<br/>(logs, traces, métricas, mapa)"]
    g -. "rotacionar / revogar key" .-> d
    c -. "convida membros<br/>(owner ou viewer)" .-> h["Colegas veem<br/>o mesmo projeto"]
```

## 7. Modelo de dados do Viewer

Schema Drizzle em [`apps/viewer-api/src/db/schema.ts`](apps/viewer-api/src/db/schema.ts).

```mermaid
erDiagram
    USERS ||--o{ PROJECT_MEMBERS : participa
    PROJECTS ||--o{ PROJECT_MEMBERS : "tem (1+ owner)"
    PROJECTS ||--o{ API_KEYS : autentica
    PROJECTS ||--o{ INGEST_WINDOWS : limita
    PROJECTS ||--o{ LOGS : recebe
    PROJECTS ||--o{ SPANS : recebe
    PROJECTS ||--o{ METRICS : recebe

    USERS {
        uuid id PK
        text email UK
        text password_hash "scrypt"
        timestamptz created_at
    }
    PROJECTS {
        uuid id PK
        text name
        timestamptz created_at
    }
    PROJECT_MEMBERS {
        uuid project_id PK, FK
        uuid user_id PK, FK
        text role "owner ou viewer"
        timestamptz created_at
    }
    API_KEYS {
        uuid id PK
        uuid project_id FK
        text prefix "visível, ex.: bella_ab12"
        text key_hash "SHA-256"
        timestamptz created_at
        timestamptz revoked_at "nulo = ativa"
    }
    LOGS {
        bigint id PK
        uuid project_id FK
        text service
        timestamptz timestamp
        text level
        text message
        jsonb attributes
        text trace_id "correlação com SPANS"
        text span_id
    }
    SPANS {
        uuid project_id FK
        text trace_id PK
        text span_id PK
        text parent_span_id
        text service
        text name
        text kind
        timestamptz start_time
        timestamptz end_time
        text status_code
        jsonb attributes
        jsonb events
    }
    METRICS {
        bigint id PK
        uuid project_id FK
        text service
        text name
        text type "counter, gauge ou histogram"
        timestamptz timestamp
        double value "counter e gauge"
        jsonb histogram "count, sum, buckets"
        jsonb attributes
    }
    INGEST_WINDOWS {
        uuid project_id PK
        timestamptz window_start PK "janela de 1 minuto"
        int requests "rate limiting"
    }
```

Eventos (`LOGS`, `SPANS`, `METRICS`) com mais de **30 dias** são apagados por um job diário.

## 8. Deploy

Um **único projeto na Vercel** serve o front e a API no mesmo domínio (passo a passo em
[`docs/deploy.md`](docs/deploy.md)):

```mermaid
flowchart LR
    subgraph vercel["Vercel (um projeto, um domínio)"]
        web["viewer-web<br/>(estático)"]
        fn["api/index.js<br/>viewer-api empacotada<br/>(função serverless)"]
        cron["Vercel Cron<br/>limpeza diária"]
    end
    neon[("Neon<br/>Postgres")]
    libs["Apps com a lib"]
    browser(["Navegador"])

    browser -- "/" --> web
    browser -- "/api/*<br/>Bearer JWT" --> fn
    libs -- "/v1/ingest<br/>Bearer API key" --> fn
    cron -- "/api/cron/cleanup" --> fn
    fn --> neon
```

Por ser serverless, o painel atualiza consultando o back a cada 5 s (polling), sem conexões abertas, e cada
lote enviado pela lib fica abaixo de 4 MB. Mesmo domínio = sem CORS.

**Em produção:** https://bella-observability.vercel.app (Vercel + Neon). A própria Viewer API é instrumentada
com a lib e aparece no painel como o serviço `bella-viewer-api`
([como funciona](apps/viewer-api/README.md#a-api-observada-pela-própria-bella)).

## 9. Desenvolvimento

### Estrutura

```
packages/
  protocol/      # contrato de dados lib ↔ Viewer (@bella-observability/protocol)
  core/          # a biblioteca (@bella-observability/core), com os subpaths core/express, core/fastify, core/hono e core/pg
apps/
  viewer-api/    # API do Bella Viewer (Express + Drizzle + Postgres)
  viewer-web/    # front do Bella Viewer (React + Vite, estilo Apple)
examples/
  express-api/   # loja fake: middleware, decorators, redact
  worker-cli/    # worker: API funcional, fetch instrumentado, métricas de fila
  fastify-api/   # agenda de banho e tosa: plugin bellaFastify
  hono-api/      # avaliações de produtos: bellaMiddleware do core/hono
api/             # função serverless da Vercel (aponta para a viewer-api empacotada)
scripts/demo.mjs # demo: dois serviços, um trace atravessando os dois
.changeset/      # mudanças pendentes para a próxima versão publicada no npm
docs/            # features, roadmap, protocolo, guia de extensão, deploy, design
```

### Requisitos

- Node.js >= 20
- pnpm

### Comandos

```bash
pnpm install      # instala dependências
pnpm build        # gera dist/ (ESM + CJS + .d.ts) de cada pacote
pnpm typecheck    # checa tipos (pacotes + testes)
pnpm lint         # ESLint
pnpm format       # Prettier
pnpm test         # roda os testes (Vitest)
pnpm test:coverage  # testes + cobertura (mínimo de 80%)
pnpm changeset    # registra uma mudança para a próxima versão publicada
pnpm docs:api     # gera a referência da API (TypeDoc) em docs-api/
pnpm demo         # com a Viewer API no ar: roda os dois exemplos e mostra o trace entre eles
```

### Rodando o Viewer localmente

```bash
cd apps/viewer-api && cp .env.example .env && pnpm db:up && pnpm db:migrate && pnpm dev   # API :3333
cd apps/viewer-web && pnpm dev                                                            # front :5173
pnpm demo                                                                                 # dados de exemplo
```

Depois, entre em http://localhost:5173 com `demo@bella.local` / `bella-demo-123`.
