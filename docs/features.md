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

| Requisito | Origem | Como a Bella atende |
|---|---|---|
| Funcionalidade genérica, integrável em vários tipos de app | `[enunciado 1.b.i]` | Núcleo sem dependência de framework; adapters à parte |
| API clara e estável | `[enunciado 1.b.ii]` | Facade única `createBella()` + tipos públicos exportados |
| Extensibilidade e variabilidade | `[enunciado 1.b.ii]` | Interfaces `Exporter`/`Processor`, plugins, template method, config externa, DI |
| Documentação, exemplos e testes | `[enunciado 1.b.iii]` | README, TypeDoc, `examples/`, Vitest |
| Distribuição organizada | `[enunciado 1.b.iii]` | Pacotes npm `@bella-observability/*` |
| Demonstrar o reuso em outro sistema | `[enunciado 2.e, 3.c]` | Express + Worker enviando ao mesmo Viewer |

---

## 2. Features da biblioteca

### 2.1 Núcleo (`@bella-observability/core`)

| ID | Feature | Descrição | Prioridade | Padrão de reuso | Origem |
|---|---|---|---|---|---|
| F01 | Facade `createBella(config)` | Ponto único de entrada; recebe `apiKey` e `service` e devolve `logger`, `metrics`, `tracer` | **M** | Facade, Builder | `[decisão]` |
| F02 | Logs estruturados | Níveis (`debug`→`fatal`), campos extras, `child()` com contexto fixo | **M** | — | `[decisão]` `[enunciado 1.b.i]` |
| F03 | Métricas | `counter`, `gauge`, `histogram` com labels | **M** | — | `[decisão]` `[enunciado 1.b.i]` |
| F04 | Tracing | Spans com início/fim, aninhamento (pai/filho), status e atributos | **M** | — | `[decisão]` |
| F05 | Contexto propagado | `AsyncLocalStorage` carrega `traceId` e o injeta nos logs: no Viewer, os logs aparecem ligados ao trace | **M** | — | `[decisão]` (consequência de F04 + Viewer) |
| F06 | Graceful shutdown | `bella.flush()` / `bella.shutdown()` esvaziam buffers antes de sair; essencial para o Worker | **M** | — | `[proposta]` |

### 2.2 Pipeline de processors

| ID | Feature | Descrição | Prioridade | Padrão de reuso | Origem |
|---|---|---|---|---|---|
| F07 | Interface `Processor` | Contrato público para transformar ou descartar eventos | **M** | Chain of Responsibility | `[enunciado 1.b.ii]` |
| F08 | `redact()` | Mascara campos sensíveis (`password`, `cpf`, `token`…) antes de sair da app | **M** | Strategy | `[proposta]` |
| F09 | `enrich()` | Adiciona `service`, `env`, `version`, `hostname` | **S** | Decorator | `[proposta]` |
| F10 | `filterLevel()` | Descarta logs abaixo de um nível | **S** | — | `[proposta]` |
| F11 | `sample()` | Amostragem de traces por taxa | **C** | Strategy | `[proposta]` |

### 2.3 Exporters

| ID | Feature | Descrição | Prioridade | Padrão de reuso | Origem |
|---|---|---|---|---|---|
| F12 | Interface `Exporter` | Contrato público para enviar eventos a qualquer destino | **M** | Strategy / Plugin | `[enunciado 1.b.ii]` |
| F13 | `BaseExporter` | Classe abstrata com batching, flush por tempo e tamanho, e retry com backoff; a subclasse só implementa `send()` | **M** | Template Method | `[enunciado 1.b.ii]` |
| F14 | `consoleExporter` | Saída `pretty` (dev) ou `json` | **M** | — | `[decisão]` |
| F15 | `httpExporter` | POST em lote para **qualquer** endpoint, com headers e serialização configuráveis | **M** | — | `[decisão]` |
| F16 | `bellaViewerExporter` | Preset do `httpExporter` que já sabe o formato e a rota do Viewer; só pede `endpoint` + `apiKey` | **M** | Composição, Facade | `[decisão]` |
| F17 | `memoryExporter` | Guarda eventos em memória para testes, tanto os nossos quanto os de quem usa a lib | **M** | — | `[enunciado 1.b.iii]` |
| F18 | `fileExporter` | NDJSON em arquivo | ✗ | — | `[decisão]` (não escolhido) |
| F19 | `prometheusExporter` / `otlpExporter` | — | ✗ | — | `[decisão]` (não escolhido; citar como extensão possível no relatório) |

> F15 e F16 mostram **dois níveis de reuso**: o `httpExporter` genérico serve para qualquer destino,
> e o `bellaViewerExporter` é ele mesmo, só que configurado. Bom exemplo para a seção "Padrões de reuso".

### 2.4 Instrumentação

| ID | Feature | Descrição | Prioridade | Padrão de reuso | Origem |
|---|---|---|---|---|---|
| F20 | API funcional | `bella.trace("nome", async (span) => …)`, `bella.time(...)`: funciona sem classes | **M** | Higher-order function | `[decisão]` |
| F21 | Decorators TS 5 (padrão) | `@Traced()`, `@Timed()`, `@Counted()` em métodos, sem `experimentalDecorators` | **M** | Decorator | `[decisão]` |
| F22 | Adapter Express | Middleware: abre um span por request, loga latência e status, lê/gera `x-trace-id` | **M** | Adapter | `[decisão]` |
| F23 | Adapter `fetch` | Mede chamadas HTTP de saída e propaga o `traceId` | **C** | Adapter, Proxy | `[proposta]` |
| F24 | Adapter Fastify / NestJS | — | ✗ | — | `[decisão]` (não escolhido) |

### 2.5 Configuração e plugins

| ID | Feature | Descrição | Prioridade | Padrão de reuso | Origem |
|---|---|---|---|---|---|
| F25 | Config externa | `bella.config.json` + variáveis `BELLA_API_KEY`, `BELLA_ENDPOINT`… (env sobrescreve arquivo; a key **nunca** deve ir para o JSON versionado) | **M** | — | `[enunciado 1.b.ii]` |
| F26 | Plugin API | `bella.use(plugin)` registra exporters e processors de terceiros | **S** | Plugin, IoC | `[enunciado 1.b.ii]` |
| F27 | Injeção de dependência | Relógio, gerador de IDs e transporte (`fetch`) injetáveis, para facilitar os testes | **S** | Dependency Injection | `[enunciado 1.b.ii]` |

### 2.6 Fora do escopo

| ID | Feature | Origem |
|---|---|---|
| F28 | Health checks | `[decisão]` (fora) |
| F29 | Lib rodando no browser | `[decisão]` (fora; exemplos são só Express + Worker) |

---

## 3. Bella Viewer (back + front)

Objetivo: o usuário cria um projeto no Viewer, recebe uma **API key**, configura a lib com ela, e o
Viewer mostra os logs, traces e métricas que chegarem. `[decisão]`

**Stack** `[decisão]`: back em **Express**, front em **React + Vite**, banco **Postgres**.
**Deploy** `[decisão]`: **Vercel** (back e front) + **Neon** (Postgres serverless).

### 3.1 Features

| ID | Feature | Descrição | Prioridade | Origem |
|---|---|---|---|---|
| V01 | `POST /ingest` | Recebe lotes de logs, spans e métricas; autentica pela API key no header `Authorization: Bearer <key>` | **M** | `[decisão]` |
| V02 | Armazenamento em Postgres via **Drizzle** | Tabelas `users`, `sessions`, `projects`, `api_keys`, `logs`, `spans`, `metrics`; migrations com `drizzle-kit` | **M** | `[decisão]` (Q12) |
| V03 | Lista de logs | Por projeto; filtros por nível e busca por texto | **M** | `[decisão]` |
| V04 | Lista de traces | Por projeto; duração, status, quantidade de spans | **M** | `[decisão]` |
| V05 | Detalhe do trace | Waterfall dos spans (pai/filho) + logs com o mesmo `traceId` | **S** | `[proposta]` |
| V06 | Métricas | Gráfico por métrica (série temporal) + valor atual | **M** | `[decisão]` |
| V07 | Atualização "ao vivo" | **Polling** a cada poucos segundos: SSE/WebSocket não funciona bem em função serverless da Vercel | **S** | `[proposta]` (consequência do deploy) |
| V08 | Seletor de projeto | Trocar entre `loja-api` e `loja-worker` no front | **M** | `[decisão]` (demonstra o reuso) |
| V09 | Criar projeto + gerar API key | A key é exibida **uma vez** e só o **hash** fica salvo no banco | **M** | `[decisão]` (consequência de API key validada) |
| V10 | Revogar / rotacionar key | Invalida uma key sem apagar os dados do projeto | **S** | `[proposta]` |
| V11 | Rejeitar key inválida | `401` em `/ingest`; a lib loga o aviso **uma vez** e não derruba a app | **M** | `[decisão]` |
| V12 | Cadastro | O usuário cria a conta com e-mail e senha; a senha é salva com hash (argon2/bcrypt) | **M** | `[decisão]` (Q11) |
| V13 | Login / logout | Sessão em cookie `httpOnly`; rotas do painel exigem login | **M** | `[decisão]` (Q11) |
| V14 | Projetos por usuário | Cada usuário vê e gerencia só os próprios projetos e keys | **M** | `[decisão]` (Q11) |
| V15 | Limpeza por retenção | Job diário (Vercel Cron) apaga eventos com mais de **30 dias** | **S** | `[decisão]` (Q13) |

### 3.2 Consequências técnicas das decisões

| Decisão | Consequência | Origem |
|---|---|---|
| API key validada | A lib precisa tratar `401`/`403` sem retry infinito (não adianta tentar de novo) → regra no `BaseExporter` (F13) | `[inferência]` |
| Contas de usuário (Q11) | O painel ganha **dois tipos de autenticação**: sessão (usuário no front) e API key (lib no `/ingest`) | `[inferência]` |
| Front e back em domínios diferentes na Vercel | O cookie de sessão precisa de `SameSite`/CORS configurados, **ou** o front faz proxy de `/api` para o back pelo `vercel.json` (mais simples) | `[inferência]` |
| Vercel (serverless) | Express roda como **função serverless**: sem processo contínuo, sem SSE → polling (V07) | `[inferência]` |
| Vercel (serverless) | Corpo da requisição limitado (~4,5 MB) → o `httpExporter` precisa de **tamanho máximo de lote** | `[inferência]` |
| Neon | Conexões serverless → usar o driver `@neondatabase/serverless` ou um pooler; para desenvolvimento local, um Postgres via Docker ou um branch do Neon | `[inferência]` |
| Neon free tier | Espaço limitado → **retenção de 30 dias** (V15); vigiar o tamanho do banco durante os testes | `[inferência]` |

---

## 4. Exemplos de reuso

| ID | App | O que mostra | Origem |
|---|---|---|---|
| E01 | `examples/express-api` | Middleware, decorators nos services, traces por request, `redact()` em dados de login | `[decisão]` |
| E02 | `examples/worker-cli` | Lib fora de um framework web: API funcional, métricas de jobs, `shutdown()` no fim | `[decisão]` |

---

## 5. Entregáveis não funcionais

| Item | Origem |
|---|---|
| README com instalação, quickstart e configuração | `[enunciado Entrega]` |
| Documentação da API gerada com TypeDoc | `[enunciado 1.b.iii]` |
| Testes unitários da lib (Vitest) e meta de cobertura | `[enunciado 1.b.iii]` |
| Pacotes publicáveis no npm | `[enunciado 1.b.iii]` |
| Relatório PDF com no mínimo 6 páginas | `[enunciado 2]` |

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

| Data | Decisão |
|---|---|
| 2026-11-30 | Sinais: logs + métricas + traces |
| 2026-11-30 | Exporters: console + HTTP genérico em lote; o envio ao Viewer é um preset do HTTP |
| 2026-11-30 | Instrumentação: API funcional + decorators TS 5 (padrão) |
| 2026-11-30 | Exemplos: API Express + Worker/CLI |
| 2026-11-30 | Viewer back + front para visualizar logs, traces e métricas |
| 2026-11-30 | Identificação: **API key validada** pelo Viewer |
| 2026-11-30 | Banco: **Postgres**; deploy em **Vercel** (back e front) + **Neon** |
| 2026-11-30 | Stack do Viewer: **Express + React/Vite** |
| 2026-11-30 | Q11: usuário **se cadastra, faz login** e gerencia os próprios projetos e keys |
| 2026-11-30 | Q12: **Drizzle** para acesso ao banco e migrations |
| 2026-11-30 | Q13: retenção de **30 dias** |
| 2026-11-30 | Q14: pacote **`@bella-observability/protocol`** com o contrato de `/ingest`, compartilhado entre a lib e o Viewer |
| 2026-11-30 | Escopo: **sem cortes**, a meta é entregar tudo |

### Em aberto

| # | Pergunta | Impacto |
|---|---|---|
| Q10 | Viewer no mesmo monorepo (`apps/viewer-api` + `apps/viewer-web`)? `[proposta]`: sim | Estrutura do repo |
| Q15 | O `protocol` exporta só tipos, ou também **schemas de validação** (Zod/Valibot) que o back usa para validar o `/ingest`? | Dependência em runtime; fonte única de verdade |
| Q16 | Timestamps no protocolo: epoch em ms (`number`) ou ISO-8601 (`string`)? `[proposta]`: epoch ms | Tamanho do payload, precisão dos spans |
