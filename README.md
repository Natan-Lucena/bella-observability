<div align="center">

# 🐾 Bella-Observability

<img src="https://media.giphy.com/media/zHSd0MXEiizh6/giphy.gif" alt="Bella, a dálmata mascote do projeto" width="360" />

_Conheça a Bella: farejando tudo o que acontece na sua aplicação._

Biblioteca de observabilidade para TypeScript (logs, métricas e traces) com um painel próprio, o **Bella Viewer**.
Trabalho 2 de Reuso de Software (QXD0068, UFC Quixadá).

[![CI](https://github.com/Natan-Lucena/bella-observability/actions/workflows/ci.yml/badge.svg)](https://github.com/Natan-Lucena/bella-observability/actions/workflows/ci.yml)

</div>

> 🚧 **Em construção.** Os diagramas abaixo descrevem a arquitetura **planejada**. O mapa completo de
> features e decisões está em [`docs/features.md`](docs/features.md).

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

A **mesma biblioteca** é usada em duas aplicações diferentes (uma API Express e um Worker). Cada uma se
identifica com sua própria API key, e os dados das duas aparecem no Bella Viewer.

```mermaid
flowchart LR
    subgraph apps["Aplicações que reutilizam a lib"]
        api["examples/express-api<br/>createBella({ apiKey })"]
        worker["examples/worker-cli<br/>createBella({ apiKey })"]
    end

    subgraph viewer["Bella Viewer"]
        back["viewer-api<br/>Express"]
        front["viewer-web<br/>React + Vite"]
    end

    db[("Postgres<br/>Neon")]
    user(["Usuário"])

    api -- "POST /v1/ingest<br/>Bearer API key" --> back
    worker -- "POST /v1/ingest<br/>Bearer API key" --> back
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
    end

    vapi["apps/viewer-api"]
    vweb["apps/viewer-web"]
    ex1["examples/express-api"]
    ex2["examples/worker-cli"]

    main -- "só tipos" --> protocol
    express --> main
    vapi -- "valida /v1/ingest" --> protocol
    vweb -- "chama" --> vapi
    ex1 --> express
    ex2 --> main
```

O `protocol` é o **contrato** entre quem envia (a lib) e quem recebe (o Viewer). Os tipos são inferidos dos
schemas Zod: o back valida o payload com o mesmo schema que define os tipos usados pela lib.

O adapter Express é um **subpath** do `core` (`import { bellaMiddleware } from "@bella-observability/core/express"`),
e o `express` é uma _peer dependency_ opcional: quem não usa Express não o instala.

## 3. Pipeline interno da lib

Todo sinal (log, métrica ou span) segue o mesmo caminho:

```mermaid
flowchart LR
    subgraph instr["Instrumentação"]
        fn["API funcional<br/>bella.trace() / logger.info()"]
        deco["Decorators<br/>@Traced @Timed @Counted"]
        mw["Adapters<br/>middleware Express"]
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

| Padrão                  | Onde                                                                         |
| ----------------------- | ---------------------------------------------------------------------------- |
| Facade                  | `createBella()` esconde a montagem do pipeline                               |
| Strategy / Plugin       | `Exporter`, `Processor` e `Plugin` são trocáveis                             |
| Chain of Responsibility | Processors em cadeia; qualquer um pode descartar o evento                    |
| Template Method         | `BaseExporter` cuida de batching e retry; a subclasse implementa só `send()` |
| Decorator               | `@Traced`, `@Timed`, `@Counted`                                              |
| Adapter                 | Middleware Express                                                           |
| Injeção de dependência  | Relógio, gerador de IDs e `fetch` injetáveis                                 |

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
    f --> g["Visualiza no painel"]
    g -. "rotacionar / revogar key" .-> d
```

## 7. Modelo de dados do Viewer

> Proposta inicial: vai ser refinada ao implementar o schema com Drizzle.

```mermaid
erDiagram
    USERS ||--o{ PROJECTS : possui
    PROJECTS ||--o{ API_KEYS : autentica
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
        uuid user_id FK
        text name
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
```

Eventos (`LOGS`, `SPANS`, `METRICS`) com mais de **30 dias** são apagados por um job diário.

## 8. Deploy

```mermaid
flowchart LR
    subgraph vercel["Vercel"]
        web["viewer-web<br/>(estático)"]
        fn["viewer-api<br/>(função serverless)"]
        cron["Vercel Cron<br/>limpeza diária"]
    end
    neon[("Neon<br/>Postgres")]
    libs["Apps com a lib"]
    browser(["Navegador"])

    browser --> web
    web -- "/api<br/>Authorization: Bearer JWT" --> fn
    libs -- "POST /v1/ingest" --> fn
    cron --> fn
    fn --> neon
```

Por ser serverless, o painel atualiza consultando o back a cada poucos segundos (polling), sem
conexões abertas, e cada lote enviado pela lib fica abaixo de 4 MB.

## 9. Desenvolvimento

### Estrutura atual

```
packages/
  protocol/    # contrato de dados lib ↔ Viewer (@bella-observability/protocol)
  core/        # núcleo da biblioteca (@bella-observability/core)
apps/
  viewer-api/  # API do Bella Viewer (Express + Drizzle + Postgres), ver apps/viewer-api/README.md
examples/      # apps que reutilizam a biblioteca
docs/          # mapa de features e decisões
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
```
