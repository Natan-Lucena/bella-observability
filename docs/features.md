# Mapa de features — Bella-Observability

> Status: **em validação**. Nada aqui está implementado.

**Legenda de origem**

- `[enunciado §x]` — exigido ou sugerido pelo PDF do Trabalho 2 (Opção B)
- `[decisão]` — validado pela dupla
- `[proposta]` — sugestão de design, ainda não validada
- `[em aberto Qx]` — depende de uma decisão pendente (ver seção final)

**Prioridade (MoSCoW)**: **M** = obrigatório para entregar · **S** = deveria ter · **C** = se der tempo · **✗** = fora do escopo

---

## 1. Visão geral

O projeto tem **três partes**:

1. **Biblioteca** (`@bella-observability/*`): o artefato reutilizável avaliado no trabalho. Coleta logs,
   métricas e traces, passa tudo por processors e envia para exporters.
2. **Bella Viewer** (back + front): app simples onde o usuário **visualiza os logs e traces** enviados pela lib. `[decisão]`
3. **Exemplos** (`examples/`): uma API Express e um Worker/CLI que usam a lib, para demonstrar o reuso. `[decisão]`

```
 ┌──────────────── examples/express-api ─────────┐
 │  createBella({ apiKey: KEY_API, ... })        │──┐
 └───────────────────────────────────────────────┘  │   POST /ingest (lotes)
 ┌──────────────── examples/worker-cli ──────────┐  ├──────────────────────► Bella Viewer API ──► Postgres (Neon)
 │  createBella({ apiKey: KEY_WORKER })          │──┘   header: API key            │
 └───────────────────────────────────────────────┘                                 ▼
                                                                         Bella Viewer Front
                                                                   (logs, traces e métricas por projeto)
```

Dentro da lib, o fluxo é:

```
 App ──► Instrumentação ──► Processors ──► Exporters ──► console / Bella Viewer (HTTP) / outro destino
```

**Por que o viewer ajuda na nota:** a mesma lib roda em **dois apps diferentes** (Express e Worker),
cada um com sua API key, e os dados dos dois aparecem no mesmo painel. Isso demonstra o reuso de
forma visual na apresentação. `[enunciado 2.e, 3.c]`

**Cuidado de escopo:** o viewer é um **consumidor da lib**, não o artefato avaliado. O esforço de
qualidade (API, extensibilidade, testes, docs) vai para a biblioteca; o viewer pode ser simples.

Requisitos do enunciado e como a lib atende:

| Requisito                                                  | Origem                 | Como a Bella atende                                                             |
| ---------------------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------- |
| Funcionalidade genérica, integrável em vários tipos de app | `[enunciado 1.b.i]`    | Núcleo sem dependência de framework; adapters à parte                           |
| API clara e estável                                        | `[enunciado 1.b.ii]`   | Facade única `createBella()` + tipos públicos exportados                        |
| Extensibilidade e variabilidade                            | `[enunciado 1.b.ii]`   | Interfaces `Exporter`/`Processor`, plugins, template method, config externa, DI |
| Documentação, exemplos e testes                            | `[enunciado 1.b.iii]`  | README, TypeDoc, `examples/`, Vitest                                            |
| Distribuição organizada                                    | `[enunciado 1.b.iii]`  | Pacotes npm `@bella-observability/*`                                            |
| Demonstrar o reuso em outro sistema                        | `[enunciado 2.e, 3.c]` | Express + Worker enviando ao mesmo Viewer                                       |

---

## 2. Features da biblioteca

### 2.1 Núcleo (`@bella-observability/core`)

| ID  | Feature                      | Descrição                                                                                               | Prioridade | Padrão de reuso | Origem                                     |
| --- | ---------------------------- | ------------------------------------------------------------------------------------------------------- | ---------- | --------------- | ------------------------------------------ |
| F01 | Facade `createBella(config)` | Ponto único de entrada; recebe `apiKey` e `service` e devolve `logger`, `metrics`, `tracer`             | **M**      | Facade, Builder | `[decisão]`                                |
| F02 | Logs estruturados            | Níveis (`debug`→`fatal`), campos extras, `child()` com contexto fixo                                    | **M**      | —               | `[decisão]` `[enunciado 1.b.i]`            |
| F03 | Métricas                     | `counter`, `gauge`, `histogram` com labels                                                              | **M**      | —               | `[decisão]` `[enunciado 1.b.i]`            |
| F04 | Tracing                      | Spans com início/fim, aninhamento (pai/filho), status e atributos                                       | **M**      | —               | `[decisão]`                                |
| F05 | Contexto propagado           | `AsyncLocalStorage` carrega `traceId` e o injeta nos logs: no Viewer, os logs aparecem ligados ao trace | **M**      | —               | `[decisão]` (consequência de F04 + Viewer) |
| F06 | Graceful shutdown            | `bella.flush()` / `bella.shutdown()` esvaziam buffers antes de sair; essencial para o Worker            | **M**      | —               | `[proposta]`                               |

### 2.2 Pipeline de processors

| ID  | Feature               | Descrição                                                                   | Prioridade | Padrão de reuso         | Origem               |
| --- | --------------------- | --------------------------------------------------------------------------- | ---------- | ----------------------- | -------------------- |
| F07 | Interface `Processor` | Contrato público para transformar ou descartar eventos                      | **M**      | Chain of Responsibility | `[enunciado 1.b.ii]` |
| F08 | `redact()`            | Mascara campos sensíveis (`password`, `cpf`, `token`…) antes de sair da app | **M**      | Strategy                | `[proposta]`         |
| F09 | `enrich()`            | Adiciona `service`, `env`, `version`, `hostname`                            | **S**      | Decorator               | `[proposta]`         |
| F10 | `filterLevel()`       | Descarta logs abaixo de um nível                                            | **S**      | —                       | `[proposta]`         |
| F11 | `sample()`            | Amostragem de traces por taxa                                               | **C**      | Strategy                | `[proposta]`         |

### 2.3 Exporters

| ID  | Feature                               | Descrição                                                                                                        | Prioridade | Padrão de reuso    | Origem                                                                 |
| --- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ---------- | ------------------ | ---------------------------------------------------------------------- |
| F12 | Interface `Exporter`                  | Contrato público para enviar eventos a qualquer destino                                                          | **M**      | Strategy / Plugin  | `[enunciado 1.b.ii]`                                                   |
| F13 | `BaseExporter`                        | Classe abstrata com batching, flush por tempo e tamanho, e retry com backoff; a subclasse só implementa `send()` | **M**      | Template Method    | `[enunciado 1.b.ii]`                                                   |
| F14 | `consoleExporter`                     | Saída `pretty` (dev) ou `json`                                                                                   | **M**      | —                  | `[decisão]`                                                            |
| F15 | `httpExporter`                        | POST em lote para **qualquer** endpoint, com headers e serialização configuráveis                                | **M**      | —                  | `[decisão]`                                                            |
| F16 | `bellaViewerExporter`                 | Preset do `httpExporter` que já sabe o formato e a rota do Viewer; só pede `endpoint` + `apiKey`                 | **M**      | Composição, Facade | `[decisão]`                                                            |
| F17 | `memoryExporter`                      | Guarda eventos em memória para testes, tanto os nossos quanto os de quem usa a lib                               | **M**      | —                  | `[enunciado 1.b.iii]`                                                  |
| F18 | `fileExporter`                        | NDJSON em arquivo                                                                                                | ✗          | —                  | `[decisão]` (não escolhido)                                            |
| F19 | `prometheusExporter` / `otlpExporter` | —                                                                                                                | ✗          | —                  | `[decisão]` (não escolhido; citar como extensão possível no relatório) |

> F15 e F16 mostram **dois níveis de reuso**: o `httpExporter` genérico serve para qualquer destino,
> e o `bellaViewerExporter` é ele mesmo, só que configurado. Bom exemplo para a seção "Padrões de reuso".

### 2.4 Instrumentação

| ID  | Feature                  | Descrição                                                                                                                             | Prioridade | Padrão de reuso       | Origem                      |
| --- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- | ---------- | --------------------- | --------------------------- |
| F20 | API funcional            | `bella.trace("nome", async (span) => …)`, `bella.time(...)`: funciona sem classes                                                     | **M**      | Higher-order function | `[decisão]`                 |
| F21 | Decorators TS 5 (padrão) | `@Traced()`, `@Timed()`, `@Counted()` em métodos, sem `experimentalDecorators`                                                        | **M**      | Decorator             | `[decisão]`                 |
| F22 | Adapter Express          | Subpath `@bella-observability/core/express`. Middleware: abre um span por request, loga latência e status, lê/gera `x-bella-trace-id` | **M**      | Adapter               | `[decisão]` (Q17, Q21)      |
| F23 | Adapter `fetch`          | Mede chamadas HTTP de saída e propaga o `traceId`                                                                                     | **C**      | Adapter, Proxy        | `[proposta]`                |
| F24 | Adapter Fastify / NestJS | —                                                                                                                                     | ✗          | —                     | `[decisão]` (não escolhido) |

### 2.5 Configuração e plugins

| ID  | Feature                | Descrição                                                                                                                                    | Prioridade | Padrão de reuso      | Origem               |
| --- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | -------------------- | -------------------- |
| F25 | Config externa         | `bella.config.json` + variáveis `BELLA_API_KEY`, `BELLA_ENDPOINT`… (env sobrescreve arquivo; a key **nunca** deve ir para o JSON versionado) | **M**      | —                    | `[enunciado 1.b.ii]` |
| F26 | Plugin API             | `bella.use(plugin)` registra exporters e processors de terceiros                                                                             | **S**      | Plugin, IoC          | `[enunciado 1.b.ii]` |
| F27 | Injeção de dependência | Relógio, gerador de IDs e transporte (`fetch`) injetáveis, para facilitar os testes                                                          | **S**      | Dependency Injection | `[enunciado 1.b.ii]` |

### 2.6 Fora do escopo

| ID  | Feature                | Origem                                               |
| --- | ---------------------- | ---------------------------------------------------- |
| F28 | Health checks          | `[decisão]` (fora)                                   |
| F29 | Lib rodando no browser | `[decisão]` (fora; exemplos são só Express + Worker) |

---

## 3. Bella Viewer (back + front)

Objetivo: o usuário cria um projeto no Viewer, recebe uma **API key**, configura a lib com ela, e o
Viewer mostra os logs, traces e métricas que chegarem. `[decisão]`

**Stack** `[decisão]`: back em **Express**, front em **React + Vite**, banco **Postgres**.
**Deploy** `[decisão]`: **Vercel** (back e front) + **Neon** (Postgres serverless).

### 3.1 Features

| ID  | Feature                                   | Descrição                                                                                                                          | Prioridade | Origem                                         |
| --- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------- | ---------------------------------------------- |
| V01 | `POST /ingest`                            | Recebe lotes de logs, spans e métricas; autentica pela API key no header `Authorization: Bearer <key>`                             | **M**      | `[decisão]`                                    |
| V02 | Armazenamento em Postgres via **Drizzle** | Tabelas `users`, `projects`, `api_keys`, `logs`, `spans`, `metrics`; migrations com `drizzle-kit`                                  | **M**      | `[decisão]` (Q12)                              |
| V03 | Lista de logs                             | Por projeto; filtros por nível e busca por texto                                                                                   | **M**      | `[decisão]`                                    |
| V04 | Lista de traces                           | Por projeto; duração, status, quantidade de spans                                                                                  | **M**      | `[decisão]`                                    |
| V05 | Detalhe do trace                          | Waterfall dos spans (pai/filho) + logs com o mesmo `traceId`                                                                       | **S**      | `[proposta]`                                   |
| V06 | Métricas                                  | Gráfico por métrica (série temporal) + valor atual                                                                                 | **M**      | `[decisão]`                                    |
| V07 | Atualização "ao vivo"                     | **Polling** a cada poucos segundos: SSE/WebSocket não funciona bem em função serverless da Vercel                                  | **S**      | `[proposta]` (consequência do deploy)          |
| V08 | Seletor de projeto                        | Trocar entre `loja-api` e `loja-worker` no front                                                                                   | **M**      | `[decisão]` (demonstra o reuso)                |
| V09 | Criar projeto + gerar API key             | A key é exibida **uma vez** e só o **hash** fica salvo no banco                                                                    | **M**      | `[decisão]` (consequência de API key validada) |
| V10 | Revogar / rotacionar key                  | Invalida uma key sem apagar os dados do projeto                                                                                    | **S**      | `[proposta]`                                   |
| V11 | Rejeitar key inválida                     | `401` em `/ingest`; a lib loga o aviso **uma vez** e não derruba a app                                                             | **M**      | `[decisão]`                                    |
| V12 | Cadastro                                  | O usuário cria a conta com e-mail e senha; a senha é salva com hash **scrypt**                                                     | **M**      | `[decisão]` (Q11, Q24)                         |
| V13 | Login / logout                            | **JWT stateless** guardado em `localStorage` e enviado em `Authorization`; logout apaga o token; rotas do painel exigem JWT válido | **M**      | `[decisão]` (Q11, Q23, Q27)                    |
| V14 | Projetos por usuário                      | Cada usuário vê e gerencia só os próprios projetos e keys                                                                          | **M**      | `[decisão]` (Q11)                              |
| V15 | Limpeza por retenção                      | Job diário (Vercel Cron) apaga eventos com mais de **30 dias**                                                                     | **S**      | `[decisão]` (Q13)                              |

### 3.2 Consequências técnicas das decisões

| Decisão                                       | Consequência                                                                                                                                                  | Origem         |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| API key validada                              | A lib precisa tratar `401`/`403` sem retry infinito (não adianta tentar de novo) → regra no `BaseExporter` (F13)                                              | `[inferência]` |
| Contas de usuário (Q11)                       | O painel ganha **dois tipos de autenticação**: JWT (usuário no front) e API key (lib no `/v1/ingest`)                                                         | `[inferência]` |
| Front e back em domínios diferentes na Vercel | Com JWT no header não há problema de cookie entre domínios; basta o rewrite `/api` no `vercel.json` (evita CORS) **ou** CORS liberado para o domínio do front | `[inferência]` |
| Vercel (serverless)                           | Express roda como **função serverless**: sem processo contínuo, sem SSE → polling (V07)                                                                       | `[inferência]` |
| Vercel (serverless)                           | Corpo da requisição limitado (~4,5 MB) → o `httpExporter` precisa de **tamanho máximo de lote**                                                               | `[inferência]` |
| Neon                                          | Conexões serverless → usar o driver `@neondatabase/serverless` ou um pooler; para desenvolvimento local, um Postgres via Docker ou um branch do Neon          | `[inferência]` |
| Neon free tier                                | Espaço limitado → **retenção de 30 dias** (V15); vigiar o tamanho do banco durante os testes                                                                  | `[inferência]` |

---

## 4. Exemplos de reuso

| ID  | App                    | O que mostra                                                                          | Origem      |
| --- | ---------------------- | ------------------------------------------------------------------------------------- | ----------- |
| E01 | `examples/express-api` | Middleware, decorators nos services, traces por request, `redact()` em dados de login | `[decisão]` |
| E02 | `examples/worker-cli`  | Lib fora de um framework web: API funcional, métricas de jobs, `shutdown()` no fim    | `[decisão]` |

---

## 5. Entregáveis não funcionais

| Item                                                 | Origem                |
| ---------------------------------------------------- | --------------------- |
| README com instalação, quickstart e configuração     | `[enunciado Entrega]` |
| Documentação da API gerada com TypeDoc               | `[enunciado 1.b.iii]` |
| Testes unitários da lib (Vitest) e meta de cobertura | `[enunciado 1.b.iii]` |
| Pacotes publicáveis no npm                           | `[enunciado 1.b.iii]` |
| Relatório PDF com no mínimo 6 páginas                | `[enunciado 2]`       |

---

## 6. Escopo mínimo (MVP)

- **Lib:** F01–F08, F12–F17, F20–F22, F25
- **Viewer:** V01–V04, V06, V08, V09, V11–V14
- **Exemplos:** E01, E02

> **Meta da dupla `[decisão]`: entregar tudo, incluindo os itens S.** O MVP acima é só a ordem de
> construção: primeiro o que é obrigatório, depois o resto.

---

## 7. Decisões

### Tomadas

| Data       | Decisão                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-11-30 | Sinais: logs + métricas + traces                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 2026-11-30 | Exporters: console + HTTP genérico em lote; o envio ao Viewer é um preset do HTTP                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 2026-11-30 | Instrumentação: API funcional + decorators TS 5 (padrão)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 2026-11-30 | Exemplos: API Express + Worker/CLI                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 2026-11-30 | Viewer back + front para visualizar logs, traces e métricas                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 2026-11-30 | Identificação: **API key validada** pelo Viewer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 2026-11-30 | Banco: **Postgres**; deploy em **Vercel** (back e front) + **Neon**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 2026-11-30 | Stack do Viewer: **Express + React/Vite**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 2026-11-30 | Q11: usuário **se cadastra, faz login** e gerencia os próprios projetos e keys                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 2026-11-30 | Q12: **Drizzle** para acesso ao banco e migrations                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 2026-11-30 | Q13: retenção de **30 dias**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 2026-11-30 | Q14: pacote **`@bella-observability/protocol`** com o contrato de `/ingest`, compartilhado entre a lib e o Viewer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 2026-11-30 | Escopo: **sem cortes**, a meta é entregar tudo                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 2026-11-30 | Q10: Viewer no mesmo monorepo, em `apps/viewer-api` e `apps/viewer-web` (assumido; o usuário não se opôs)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 2026-11-30 | Q15: **Zod no `protocol`**; os tipos são inferidos dos schemas (fonte única de verdade)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 2026-11-30 | Q16: timestamps em **ISO-8601 (`string`)**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 2026-11-30 | Q17: **um único pacote `core` com subpaths**: `@bella-observability/core/express` em vez de um pacote separado                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 2026-11-30 | Q18: config por **objeto + variáveis de ambiente**, com padrões; `bella.config.json` opcional                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 2026-11-30 | Q19: decorators usam a **instância global** registrada por `createBella()`, com override `@Traced({ bella })`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 2026-11-30 | Q20: assinatura de log `logger.info(mensagem, atributos?)`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 2026-11-30 | Q21: propagação entre serviços por **header próprio `x-bella-trace-id`**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 2026-11-30 | Q22: a lib **nunca derruba a app**: avisa uma vez no console, aceita `onError(err)` e tem `debug: true`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 2026-11-30 | Q23: auth do Viewer com **JWT stateless** (sem tabela de sessões)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 2026-11-30 | Q24: hash com **scrypt** (`node:crypto`) para senhas; **SHA-256** para API keys                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 2026-11-30 | Q25: fluxos de conta: **só cadastro e login**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 2026-11-30 | Q26: front com **Tailwind + shadcn/ui + Recharts** (+ TanStack Query e React Router `[proposta]`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 2026-11-30 | Visual do front **igual ao do bella-review-web**: Tailwind v4 com tokens no `@theme`, tema escuro, Geist, componentes próprios no estilo shadcn (sem instalar o shadcn), como o projeto de referência. Detalhes em [`front-design.md`](front-design.md)                                                                                                                                                                                                                                                                                                                                                               |
| 2026-11-30 | Logo e favicon da Bella **reaproveitados do bella-review-web** (`assets/`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| 2026-11-30 | Ordem: **lib e back completos antes do front**; até lá, validação por testes e `requests.http` (ver [`roadmap.md`](roadmap.md))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 2026-11-30 | Q27: JWT guardado em **localStorage** e enviado no header `Authorization`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 2026-11-30 | Q28: lib **publicada de verdade no npm**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 2026-11-30 | Q29: **CI** (build, typecheck, test) **+ publicação automática** no GitHub Actions                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 2026-11-30 | Q30: meta de **80% de cobertura** em `core` + `protocol`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 2026-12-01 | M04: `bellaMiddleware` ganha a opção **`normalizeRoute`**, ligada por padrão: segmentos só com dígitos ou com um UUID viram `:id` no nome do span, no `http.route` e na métrica `http_server_duration_ms`. Aceita `false` ou uma função `(rota) => string`. Substitui o processor `normalizeIds` da Viewer API                                                                                                                                                                                                                                                                                                        |
| 2026-12-01 | M06: instrumentação do Postgres no subpath **`@bella-observability/core/pg`**, com `pg` como peer dependency opcional. Duas formas: `instrumentPg(pool, opções)` (devolve a função que desfaz) e `pgPlugin(pool)` (`BellaPlugin`, desfeito no `shutdown`). Um span `client` por consulta (`SELECT produtos`), com `db.statement` truncado em 500 caracteres; o span passa pelos processors, então o `redact()` também mascara o SQL. Tipos estruturais, sem importar o `pg`. Substitui o `instrumentPool` da Viewer API; o exemplo `express-api` troca o banco falso pelo **pg-mem** (Postgres em memória, sem setup) |
| 2026-12-01 | M06: o pg-mem 3.0.14 registra a subtração numérica como comutativa, e o espelho `(b, a)` sobrescreve o par correto (`5 - 10.5` dava `5.5`). Corrigido com **`pnpm patch`** (`patches/pg-mem@3.0.14.patch`, `commutative: false`), em vez de contornar no SQL do exemplo                                                                                                                                                                                                                                                                                                                                               |
| 2026-12-01 | M09: adapters **Fastify** (`@bella-observability/core/fastify`, plugin `bellaFastify()` registrado com `app.register`) e **Hono** (`@bella-observability/core/hono`, `bellaMiddleware()`, mesmo nome do Express). A lógica comum (span `server`, rota normalizada, `http_server_duration_ms`, log por requisição, `ignorePaths`, `normalizeRoute`) sai do `express.ts` para um módulo interno usado pelos três; cada adapter só traduz o framework. `fastify` (^5) e `hono` (^4) como peer dependencies opcionais. Um exemplo por adapter: `examples/fastify-api` e `examples/hono-api`                               |

### Consequências das decisões Q15–Q30

| Decisão                       | Consequência                                                                                                                                                                          | Origem            |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| Q15 Zod                       | `protocol` passa a depender de `zod` em runtime; `core` importa **só tipos** do `protocol` (`import type`), então não leva o código de validação para o bundle                        | `[inferência]`    |
| Q16 ISO-8601                  | Precisão de **milissegundos** (limite do `Date` do JS); spans abaixo de 1 ms aparecem com duração 0. O back converte para `timestamptz`                                               | `[inferência]`    |
| Q17 subpaths                  | `package.json` do `core` ganha `exports["./express"]`; o `express` vira **peerDependency opcional**, e quem não usa Express não o instala                                             | `[inferência]`    |
| Q21 header próprio            | Para montar a árvore pai/filho entre serviços, o header precisa levar o `traceId` **e** o `spanId` do chamador: `x-bella-trace-id` + `x-bella-parent-span-id`                         | `[decisão]` (Q31) |
| Q23 + Q27 JWT em localStorage | Sem revogação: **logout = apagar o token** no front; expiração curta é a defesa. O token fica exposto a XSS → não renderizar HTML vindo dos logs (o React já escapa texto por padrão) | `[inferência]`    |
| Q23 + Q27                     | Header `Authorization` no front e `Authorization: Bearer <apiKey>` no `/v1/ingest`: o back distingue pelo **prefixo da key** (`bella_…`) ou por **rota**                              | `[inferência]`    |
| Q23 + Q32                     | Variável `JWT_SECRET` na Vercel; token expira em 7 dias. Por não haver revogação, um token vazado vale até expirar                                                                    | `[inferência]`    |
| Q28 + Q29                     | Criar a org **`@bella-observability` no npm**, gerar um `NPM_TOKEN` e salvá-lo nos secrets do GitHub; versionar com **Changesets**                                                    | `[inferência]`    |
| Q30                           | `vitest.config.ts` ganha `thresholds` de 80%; o CI falha abaixo disso                                                                                                                 | `[inferência]`    |

| 2026-11-30 | Q31: propagação com **dois headers**, `x-bella-trace-id` e `x-bella-parent-span-id` |
| 2026-11-30 | Q32: JWT expira em **7 dias** |
| 2026-12-01 | A **Viewer API é observada pela própria lib** (dogfooding), ligada por `BELLA_API_KEY` + `BELLA_ENDPOINT`; os lotes que ela envia ao próprio `/v1/ingest` rodam silenciados (sem laço) e, na Vercel, o envio vai para o `waitUntil` |
| 2026-12-02 | Versões: `core` **0.2.0** (normalização de rotas e `core/pg`) e **0.3.0** (adapters Fastify e Hono), publicadas pelo workflow de release |
| 2026-12-01 | Q33 resolvida: org `bella-observability` criada no npm; `core` e `protocol` publicadas em **0.1.0** pelo workflow de release, `core` **0.1.1** com a correção de rotas do Express |
| 2026-12-01 | Deploy: **um projeto só na Vercel** (front estático + API serverless, mesmo domínio) e banco no Neon; produção em https://bella-observability.vercel.app |
| 2026-11-30 | Q33: escopo npm **`@bella-observability`**. Em 30/11, `@bella-observability/core` não existe no registry (404); **falta criar a org** em npmjs.com e confirmar que o nome está livre |

### Em aberto

Nenhuma pergunta pendente no momento.
