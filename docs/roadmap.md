# Roadmap de implementação — Bella-Observability

> Ordem de construção de tudo que está em [`features.md`](features.md). Os IDs (`F`, `V`, `E`, `Q`) apontam
> para lá. Visual do front: [`front-design.md`](front-design.md).

**Legenda de origem**: `[decisão]` validado pela dupla · `[proposta]` sugestão desta ordem · `[inferência]` consequência técnica

## Estratégia

1. **Fatia vertical cedo** `[proposta]`: o primeiro marco grande (M2) faz **um log sair da lib e aparecer
   no painel**, passando por todas as camadas (lib → protocolo → API → banco → front). Isso tira o risco
   de integração logo no começo, e o resto vira "engordar" cada camada.
2. **Lib primeiro em qualidade**: a nota vem dela `[enunciado 1.b]`. Cada fase da lib termina com testes
   e TSDoc, não deixar para o fim.
3. **Pronto quando**: cada fase tem um critério objetivo de conclusão. Só avançar quando ele for atendido.
4. **Um PR por fase** (ou por item grande), com o CI verde.

## Visão geral

```mermaid
flowchart LR
    M0["M0<br/>Fundação"] --> M1["M1<br/>Protocolo"]
    M1 --> M2["M2<br/>Fatia vertical:<br/>log no painel"]
    M2 --> M3["M3<br/>Lib completa"]
    M2 --> M4["M4<br/>Viewer completo"]
    M3 --> M5["M5<br/>Integrações<br/>e exemplos"]
    M4 --> M5
    M5 --> M6["M6<br/>Publicação<br/>e deploy"]
    M6 --> M7["M7<br/>Documentação<br/>e entrega"]
```

M3 (lib) e M4 (Viewer) são **independentes depois do M2**: a dupla pode dividir, uma pessoa em cada.

---

## M0 — Fundação do repositório

| # | Tarefa | Origem |
|---|---|---|
| 0.1 | `.gitattributes` com `* text=auto eol=lf` (acaba com os avisos de CRLF) | `[proposta]` |
| 0.2 | ESLint (flat config, `typescript-eslint`) + Prettier, igual ao bella-review-web; scripts `lint` e `format` na raiz | `[proposta]` |
| 0.3 | `vitest.config.ts` com `thresholds` de 80% (linhas, funções, branches, statements) em `core` + `protocol` | `[decisão]` Q30 |
| 0.4 | GitHub Actions `ci.yml`: install → lint → typecheck → build → test com cobertura, em todo push e PR | `[decisão]` Q29 |
| 0.5 | Changesets (`@changesets/cli`) configurado para o escopo `@bella-observability`; `publishConfig.access = "public"` nos pacotes | `[decisão]` Q28 |
| 0.6 | Badge do CI no README | `[proposta]` |

**Pronto quando:** um PR qualquer roda o CI inteiro e fica verde.

---

## M1 — Protocolo (`@bella-observability/protocol`)

| # | Tarefa | Features / decisões |
|---|---|---|
| 1.1 | Reescrever o rascunho atual como **schemas Zod**; tipos com `z.infer` | Q15 |
| 1.2 | Timestamps em **ISO-8601** (`z.iso.datetime()`); trocar `EpochMillis` por `IsoTimestamp` | Q16 |
| 1.3 | Schemas de `LogRecord`, `SpanRecord`, `MetricPoint` (união discriminada por `type`), `Resource`, `IngestBatch` | — |
| 1.4 | Constantes: `PROTOCOL_VERSION`, `INGEST_PATH`, `MAX_BATCH_BYTES`, headers `x-bella-trace-id` e `x-bella-parent-span-id` | Q31 |
| 1.5 | Respostas: `IngestAccepted`, `IngestError` + tabela "código de erro → faz retry?" exportada como constante | F13 |
| 1.6 | Testes: payloads válidos e inválidos (traceId com tamanho errado, nível desconhecido, histograma inconsistente) | Q30 |
| 1.7 | TSDoc em tudo que é exportado | — |

**Pronto quando:** `pnpm test` cobre ≥ 80% do pacote, e um `IngestBatch` de exemplo passa no `parse`.

---

## M2 — Fatia vertical: um log chega ao painel

O objetivo é o caminho mínimo de ponta a ponta. Auth de usuário e telas bonitas ficam para o M4;
a API key do teste é criada por **script de seed**.

### M2.a — Lib mínima (`core`)

| # | Tarefa | Features |
|---|---|---|
| 2.1 | Modelo interno de evento (`BellaEvent` = log, span ou métrica) | — |
| 2.2 | Resolução de config: objeto → `BELLA_*` → `bella.config.json` opcional, com padrões; validação da config | F01, F25, Q18 |
| 2.3 | `createBella()` (Facade) + registro da **instância global** | F01, Q19 |
| 2.4 | Diagnóstico interno: nunca lança erro para a app; avisa **uma vez**; `onError`; `debug: true` | Q22 |
| 2.5 | DI: `clock`, `idGenerator`, `fetch` injetáveis (padrões reais) | F27 |
| 2.6 | Interface `Exporter` + `memoryExporter` + `consoleExporter` (pretty e json) | F12, F14, F17 |
| 2.7 | `logger` com `info/debug/warn/error/fatal(msg, attrs?)` e `child()` | F02, Q20 |
| 2.8 | `httpExporter` **simples** (sem batching ainda) + `bellaViewerExporter` que monta o `IngestBatch` | F15, F16 |
| 2.9 | `flush()` e `shutdown()` | F06 |

### M2.b — Viewer API mínima (`apps/viewer-api`)

| # | Tarefa | Features |
|---|---|---|
| 2.10 | Scaffold Express + TypeScript; `app.ts` separado do `server.ts` (para rodar local e na Vercel) | — |
| 2.11 | Postgres local via `docker-compose.yml`; `.env.example` | — |
| 2.12 | Drizzle: schema `users`, `projects`, `api_keys`, `logs`, `spans`, `metrics` + primeira migration | V02, Q12 |
| 2.13 | Script `seed`: cria usuário, projeto e API key e imprime a key | — |
| 2.14 | `POST /v1/ingest`: valida a key (SHA-256 + prefixo `bella_`), valida o payload com o schema do `protocol`, grava **logs** | V01, V11, Q24 |
| 2.15 | `GET /api/projects/:id/logs` (sem auth de usuário ainda) | V03 |

### M2.c — Viewer web mínimo (`apps/viewer-web`)

| # | Tarefa | Features |
|---|---|---|
| 2.16 | Scaffold Vite + React 19 + Tailwind v4 com os **tokens do guia de estilo** + fontes Geist | [front-design](front-design.md) |
| 2.17 | Página crua listando os logs de um projeto fixo | V03 |

**Pronto quando:** um script de 10 linhas usando `createBella()` faz `logger.info("oi")`, e a mensagem
aparece no navegador.

---

## M3 — Lib completa (`core`)

| # | Tarefa | Features / decisões |
|---|---|---|
| 3.1 | Interface `Processor` + execução em cadeia (qualquer um pode descartar) | F07 |
| 3.2 | `enrich()`, `redact()` (chaves aninhadas), `filterLevel()`, `sample()` | F08–F11 |
| 3.3 | `BaseExporter` (**Template Method**): buffer, flush por tamanho e intervalo, corte por `MAX_BATCH_BYTES`, retry com backoff exponencial + jitter, **sem retry** em 400/401/403/413 | F13 |
| 3.4 | Migrar `httpExporter` e `consoleExporter` para herdar do `BaseExporter` | F14, F15 |
| 3.5 | Tracer: `startSpan`, spans pai/filho, status, atributos, eventos, `recordException` | F04 |
| 3.6 | Contexto com `AsyncLocalStorage`: span ativo; **logs ganham `traceId`/`spanId` automaticamente** | F05 |
| 3.7 | API funcional `bella.trace(nome, fn)` (síncrona e assíncrona, fecha o span em erro) e `bella.time()` | F20 |
| 3.8 | Métricas: `counter`, `gauge`, `histogram` com labels; agregação em memória e envio periódico | F03 |
| 3.9 | Hooks de processo: flush em `beforeExit`, `SIGTERM` e `SIGINT` (opcional via config) | F06 |
| 3.10 | Plugin API: `bella.use({ name, setup(bella) })` | F26 |
| 3.11 | Testes de cada item com `memoryExporter` + `clock` falso; cobertura ≥ 80% | Q30 |

**Pronto quando:** logs, spans aninhados e métricas de um script chegam ao Viewer com a correlação
log ↔ trace funcionando, e a lib sobrevive ao Viewer fora do ar sem quebrar o script.

---

## M4 — Viewer completo

### M4.a — API

| # | Tarefa | Features / decisões |
|---|---|---|
| 4.1 | Cadastro (`POST /api/auth/signup`): e-mail único, senha com **scrypt** | V12, Q24 |
| 4.2 | Login (`POST /api/auth/login`) → **JWT** de 7 dias; middleware `requireAuth` | V13, Q23, Q32 |
| 4.3 | Projetos: criar, listar, renomear e apagar (só os do usuário logado) | V14 |
| 4.4 | API keys: gerar (exibida uma vez), listar (só o prefixo), revogar | V09, V10 |
| 4.5 | `/v1/ingest` grava também **spans** e **métricas** | V01 |
| 4.6 | Consultas: logs (nível, texto, intervalo, paginação por cursor), traces (lista agregada), trace por ID (spans + logs), métricas (série temporal por nome) | V03–V06 |
| 4.7 | Índices: `(project_id, timestamp)`, `trace_id`, `(project_id, name, timestamp)` | `[inferência]` |
| 4.8 | Retenção: rota de limpeza (> 30 dias) protegida por `CRON_SECRET` | V15, Q13 |
| 4.9 | Testes de integração das rotas (Vitest + Supertest + banco de teste) | — |

### M4.b — Web

| # | Tarefa | Features |
|---|---|---|
| 4.10 | Biblioteca de componentes base no estilo do bella-review-web (ver o guia) | [front-design](front-design.md) |
| 4.11 | Telas **Entrar** e **Criar conta**; JWT em `localStorage`; `RequireAuth`; logout | V12, V13, Q27 |
| 4.12 | **Meus projetos**: lista, estado vazio, criar projeto | V14, V08 |
| 4.13 | Modal **API key gerada** (exibida uma vez, botão copiar) | V09 |
| 4.14 | Área do projeto com abas: **Painel · Logs · Traces · Métricas · Configurações** | — |
| 4.15 | Painel: KPIs (logs, erros, traces, p95 de duração) + seletor 1h / 24h / 7d / 30d | V06 |
| 4.16 | Logs: tabela com badge de nível, filtros, busca, "carregar mais"; clicar abre o trace | V03, V05 |
| 4.17 | Traces: lista + detalhe com **waterfall** dos spans e logs correlacionados | V04, V05 |
| 4.18 | Métricas: um gráfico Recharts por métrica (linha para counter e gauge; p50/p95 para histogram) | V06 |
| 4.19 | Configurações: renomear projeto, listar e revogar keys, gerar nova key | V10 |
| 4.20 | Polling com TanStack Query (`refetchInterval`) nas telas de dados | V07 |
| 4.21 | Testes de componentes e jornadas (Testing Library) | — |

**Pronto quando:** um usuário novo cria a conta, cria um projeto, copia a key, configura um script, e vê
logs, traces e métricas aparecendo sozinhos na tela.

---

## M5 — Integrações e exemplos

| # | Tarefa | Features |
|---|---|---|
| 5.1 | Decorators TS 5: `@Traced`, `@Timed`, `@Counted` (instância global + `{ bella }` opcional) | F21, Q19 |
| 5.2 | Subpath `@bella-observability/core/express`: middleware (span por request, latência, status, lê e propaga `x-bella-trace-id` + `x-bella-parent-span-id`); `express` como peer dependency opcional | F22, Q17, Q31 |
| 5.3 | Adapter `fetch`: span de saída + injeta os headers de propagação | F23 |
| 5.4 | `examples/express-api`: loja fake com rotas, services decorados, `redact()` no login, erro proposital | E01 |
| 5.5 | `examples/worker-cli`: processa jobs fake, métricas de fila, chama a API do E01 via `fetch` instrumentado (**trace atravessa os dois serviços**), `shutdown()` no fim | E02 |
| 5.6 | Script `pnpm demo`: sobe Viewer + os dois exemplos com keys diferentes | `[proposta]` |

**Pronto quando:** no Viewer, um trace mostra o span do Worker como pai do span da API.

---

## M6 — Publicação e deploy

| # | Tarefa | Origem |
|---|---|---|
| 6.1 | Criar a org `bella-observability` no npm + `NPM_TOKEN` nos secrets do GitHub (**ação manual da dupla**) | Q33 |
| 6.2 | Workflow `release.yml`: Changesets abre o PR de versão e publica no merge | Q29 |
| 6.3 | Publicar `0.1.0` de `protocol` e `core`; trocar os exemplos para a versão do npm | Q28 |
| 6.4 | Neon: criar o banco, rodar as migrations | `[decisão]` |
| 6.5 | Vercel: projeto `viewer-api` (root `apps/viewer-api`, env `DATABASE_URL`, `JWT_SECRET`, `CRON_SECRET`) + Cron diário | V15 |
| 6.6 | Vercel: projeto `viewer-web` (root `apps/viewer-web`) + rewrite `/api` e `/v1` para a API | `[inferência]` |
| 6.7 | Smoke test em produção: exemplo local enviando para o Viewer publicado | — |

**Pronto quando:** `pnpm add @bella-observability/core` num projeto vazio funciona, e o painel na Vercel recebe dados.

---

## M7 — Documentação e entrega

| # | Tarefa | Origem |
|---|---|---|
| 7.1 | TypeDoc gerando a referência da API (publicada no GitHub Pages ou em `docs/api`) | `[enunciado 1.b.iii]` |
| 7.2 | README de cada pacote (quickstart, config, exemplos) + README raiz atualizado | `[enunciado Entrega]` |
| 7.3 | Guia de extensão: escrevendo um `Exporter`, um `Processor` e um `Plugin` | `[enunciado 1.b.ii]` |
| 7.4 | Especificação do protocolo + API do Viewer + setup local + deploy | CLAUDE.md |
| 7.5 | Atualizar os diagramas do README para o que foi de fato implementado | — |
| 7.6 | Relatório PDF (≥ 6 páginas), seções a–f | `[enunciado 2]` |
| 7.7 | Roteiro da apresentação de 10 min + ensaio da demo (com plano B gravado em vídeo) | `[enunciado 3]` |
| 7.8 | Marcar o checklist de documentação do CLAUDE.md | — |

---

## Ordem de execução resumida

```
M0 ─► M1 ─► M2 (a, b, c) ─┬─► M3 (lib)    ─┐
                          └─► M4 (Viewer) ─┴─► M5 ─► M6 ─► M7
```

| Se a dupla dividir | Pessoa A | Pessoa B |
|---|---|---|
| M0–M2 | Juntas (pair) | Juntas (pair) |
| M3 + M4 | M3 (lib) | M4 (Viewer) |
| M5 | 5.1–5.3 (lib) | 5.4–5.6 (exemplos) |
| M6–M7 | Publicação npm + relatório | Deploy + apresentação |
