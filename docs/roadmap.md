# Roadmap de implementação — Bella-Observability

> Ordem de construção de tudo que está em [`features.md`](features.md). Os IDs (`F`, `V`, `E`, `Q`) apontam
> para lá. Visual do front: [`front-design.md`](front-design.md).

**Legenda de origem**: `[decisão]` validado pela dupla · `[proposta]` sugestão desta ordem · `[inferência]` consequência técnica

## Status

> **Projeto entregue (02/12/2026).** Este é o escopo final: todos os marcos abaixo estão concluídos.

| Marco                     | Situação                                                                                               | PR           |
| ------------------------- | ------------------------------------------------------------------------------------------------------ | ------------ |
| M0 Fundação               | ✅ Concluído                                                                                           | #1           |
| M1 Protocolo              | ✅ Concluído                                                                                           | #2           |
| M2 Fatia vertical         | ✅ Concluído (o item 4.5 do M4 também: a ingestão já grava spans e métricas)                           | #3           |
| M3 Lib completa           | ✅ Concluído                                                                                           | #4           |
| M4 Viewer API completa    | ✅ Concluído                                                                                           | #5           |
| M5 Integrações e exemplos | ✅ Concluído (lib e back completos)                                                                    | #6           |
| M6 Viewer web (front)     | ✅ Concluído (design do Claude Design, estilo Apple)                                                   | #7           |
| M7 Publicação e deploy    | ✅ Concluído: `core` e `protocol` no npm, Viewer na Vercel + Neon, API observada pela lib              | #8, #10–#13  |
| M8 Documentação e entrega | ✅ Concluído: documentação técnica, relatório e apresentação entregues                                 | #9, #14, #24 |
| M9 Melhorias pós-deploy   | ✅ Concluído: rotas normalizadas, `core/pg`, Fastify e Hono, mapa de serviços, projetos compartilhados | #15–#23      |

Os ajustes de usabilidade anotados no M2 (stack de erros em linhas separadas e hora local no
`consoleExporter`) foram feitos no M3.

## Estratégia

1. **Lib e back primeiro, front por último** `[decisão]`: o front só começa quando a lib e a API do
   Viewer estiverem completas. Até lá, a validação é feita por **testes automatizados** e por um arquivo
   de **requisições HTTP** (`apps/viewer-api/requests.http`, executável pelo VS Code/Insomnia).
2. **Fatia vertical cedo** `[proposta]`: o primeiro marco grande (M2) faz **um log sair da lib e ser
   gravado no banco**, passando por lib → protocolo → API → Postgres. Isso tira o risco de integração no
   começo, e o resto vira "engordar" cada camada.
3. **Lib primeiro em qualidade**: a nota vem dela `[enunciado 1.b]`. Cada fase da lib termina com testes
   e TSDoc, não deixar para o fim.
4. **Pronto quando**: cada fase tem um critério objetivo de conclusão. Só avançar quando ele for atendido.
5. **Um PR por fase** (ou por item grande), com o CI verde.

## Visão geral

```mermaid
flowchart LR
    subgraph backlib["Lib + back"]
        M0["M0<br/>Fundação"] --> M1["M1<br/>Protocolo"]
        M1 --> M2["M2<br/>Fatia vertical:<br/>log no banco"]
        M2 --> M3["M3<br/>Lib completa"]
        M2 --> M4["M4<br/>Viewer API completa"]
        M3 --> M5["M5<br/>Integrações<br/>e exemplos"]
        M4 --> M5
    end
    M5 --> M6["M6<br/>Viewer web<br/>(front)"]
    M6 --> M7["M7<br/>Publicação<br/>e deploy"]
    M7 --> M8["M8<br/>Documentação<br/>e entrega"]
```

M3 (lib) e M4 (API) são **independentes depois do M2**: a dupla pode dividir, uma pessoa em cada.
O front (M6) só começa depois do M5.

---

## M0 — Fundação do repositório

| #   | Tarefa                                                                                                                         | Origem          |
| --- | ------------------------------------------------------------------------------------------------------------------------------ | --------------- |
| 0.1 | `.gitattributes` com `* text=auto eol=lf` (acaba com os avisos de CRLF)                                                        | `[proposta]`    |
| 0.2 | ESLint (flat config, `typescript-eslint`) + Prettier, igual ao bella-review-web; scripts `lint` e `format` na raiz             | `[proposta]`    |
| 0.3 | `vitest.config.ts` com `thresholds` de 80% (linhas, funções, branches, statements) em `core` + `protocol`                      | `[decisão]` Q30 |
| 0.4 | GitHub Actions `ci.yml`: install → lint → typecheck → build → test com cobertura, em todo push e PR                            | `[decisão]` Q29 |
| 0.5 | Changesets (`@changesets/cli`) configurado para o escopo `@bella-observability`; `publishConfig.access = "public"` nos pacotes | `[decisão]` Q28 |
| 0.6 | Badge do CI no README                                                                                                          | `[proposta]`    |

**Pronto quando:** um PR qualquer roda o CI inteiro e fica verde.

---

## M1 — Protocolo (`@bella-observability/protocol`)

| #   | Tarefa                                                                                                                  | Features / decisões |
| --- | ----------------------------------------------------------------------------------------------------------------------- | ------------------- |
| 1.1 | Reescrever o rascunho atual como **schemas Zod**; tipos com `z.infer`                                                   | Q15                 |
| 1.2 | Timestamps em **ISO-8601** (`z.iso.datetime()`); trocar `EpochMillis` por `IsoTimestamp`                                | Q16                 |
| 1.3 | Schemas de `LogRecord`, `SpanRecord`, `MetricPoint` (união discriminada por `type`), `Resource`, `IngestBatch`          | —                   |
| 1.4 | Constantes: `PROTOCOL_VERSION`, `INGEST_PATH`, `MAX_BATCH_BYTES`, headers `x-bella-trace-id` e `x-bella-parent-span-id` | Q31                 |
| 1.5 | Respostas: `IngestAccepted`, `IngestError` + tabela "código de erro → faz retry?" exportada como constante              | F13                 |
| 1.6 | Testes: payloads válidos e inválidos (traceId com tamanho errado, nível desconhecido, histograma inconsistente)         | Q30                 |
| 1.7 | TSDoc em tudo que é exportado                                                                                           | —                   |

**Pronto quando:** `pnpm test` cobre ≥ 80% do pacote, e um `IngestBatch` de exemplo passa no `parse`.

---

## M2 — Fatia vertical: um log chega ao banco

O objetivo é o caminho mínimo de ponta a ponta, **sem front**. Auth de usuário fica para o M4; a API key
do teste é criada por **script de seed**.

### M2.a — Lib mínima (`core`)

| #   | Tarefa                                                                                                   | Features      |
| --- | -------------------------------------------------------------------------------------------------------- | ------------- |
| 2.1 | Modelo interno de evento (`BellaEvent` = log, span ou métrica)                                           | —             |
| 2.2 | Resolução de config: objeto → `BELLA_*` → `bella.config.json` opcional, com padrões; validação da config | F01, F25, Q18 |
| 2.3 | `createBella()` (Facade) + registro da **instância global**                                              | F01, Q19      |
| 2.4 | Diagnóstico interno: nunca lança erro para a app; avisa **uma vez**; `onError`; `debug: true`            | Q22           |
| 2.5 | DI: `clock`, `idGenerator`, `fetch` injetáveis (padrões reais)                                           | F27           |
| 2.6 | Interface `Exporter` + `memoryExporter` + `consoleExporter` (pretty e json)                              | F12, F14, F17 |
| 2.7 | `logger` com `info/debug/warn/error/fatal(msg, attrs?)` e `child()`                                      | F02, Q20      |
| 2.8 | `httpExporter` **simples** (sem batching ainda) + `bellaViewerExporter` que monta o `IngestBatch`        | F15, F16      |
| 2.9 | `flush()` e `shutdown()`                                                                                 | F06           |

### M2.b — Viewer API mínima (`apps/viewer-api`)

| #    | Tarefa                                                                                                                    | Features      |
| ---- | ------------------------------------------------------------------------------------------------------------------------- | ------------- |
| 2.10 | Scaffold Express + TypeScript; `app.ts` separado do `server.ts` (para rodar local e na Vercel)                            | —             |
| 2.11 | Postgres local via `docker-compose.yml`; `.env.example`                                                                   | —             |
| 2.12 | Drizzle: schema `users`, `projects`, `api_keys`, `logs`, `spans`, `metrics` + primeira migration                          | V02, Q12      |
| 2.13 | Script `seed`: cria usuário, projeto e API key e imprime a key                                                            | —             |
| 2.14 | `POST /v1/ingest`: valida a key (SHA-256 + prefixo `bella_`), valida o payload com o schema do `protocol`, grava **logs** | V01, V11, Q24 |
| 2.15 | `GET /api/projects/:id/logs` (sem auth de usuário ainda)                                                                  | V03           |
| 2.16 | `requests.http` com exemplos de cada rota, para testar sem front                                                          | `[decisão]`   |
| 2.17 | Teste de integração **lib → API → banco**: `createBella()` real enviando para a API em memória (Supertest)                | —             |

**Pronto quando:** um script de 10 linhas usando `createBella()` faz `logger.info("oi")`, e a mensagem
aparece no `GET /api/projects/:id/logs` (e o teste de integração 2.17 passa no CI).

---

## M3 — Lib completa (`core`)

| #    | Tarefa                                                                                                                                                                             | Features / decisões |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| 3.1  | Interface `Processor` + execução em cadeia (qualquer um pode descartar)                                                                                                            | F07                 |
| 3.2  | `enrich()`, `redact()` (chaves aninhadas), `filterLevel()`, `sample()`                                                                                                             | F08–F11             |
| 3.3  | `BaseExporter` (**Template Method**): buffer, flush por tamanho e intervalo, corte por `MAX_BATCH_BYTES`, retry com backoff exponencial + jitter, **sem retry** em 400/401/403/413 | F13                 |
| 3.4  | Migrar `httpExporter` e `consoleExporter` para herdar do `BaseExporter`                                                                                                            | F14, F15            |
| 3.5  | Tracer: `startSpan`, spans pai/filho, status, atributos, eventos, `recordException`                                                                                                | F04                 |
| 3.6  | Contexto com `AsyncLocalStorage`: span ativo; **logs ganham `traceId`/`spanId` automaticamente**                                                                                   | F05                 |
| 3.7  | API funcional `bella.trace(nome, fn)` (síncrona e assíncrona, fecha o span em erro) e `bella.time()`                                                                               | F20                 |
| 3.8  | Métricas: `counter`, `gauge`, `histogram` com labels; agregação em memória e envio periódico                                                                                       | F03                 |
| 3.9  | Hooks de processo: flush em `beforeExit`, `SIGTERM` e `SIGINT` (opcional via config)                                                                                               | F06                 |
| 3.10 | Plugin API: `bella.use({ name, setup(bella) })`                                                                                                                                    | F26                 |
| 3.11 | Testes de cada item com `memoryExporter` + `clock` falso; cobertura ≥ 80%                                                                                                          | Q30                 |

**Pronto quando:** logs, spans aninhados e métricas de um script chegam à API (consultáveis pelo
`requests.http`) com a correlação log ↔ trace funcionando, e a lib sobrevive à API fora do ar sem
quebrar o script.

---

## M4 — Viewer API completa (`apps/viewer-api`)

| #    | Tarefa                                                                                                                                                                                                                     | Features / decisões |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| 4.1  | Cadastro (`POST /api/auth/signup`): e-mail único, senha com **scrypt**                                                                                                                                                     | V12, Q24            |
| 4.2  | Login (`POST /api/auth/login`) → **JWT** de 7 dias; middleware `requireAuth`; `GET /api/auth/me`                                                                                                                           | V13, Q23, Q32       |
| 4.3  | Projetos: criar, listar, renomear e apagar (só os do usuário logado)                                                                                                                                                       | V14                 |
| 4.4  | API keys: gerar (exibida uma vez), listar (só o prefixo), revogar                                                                                                                                                          | V09, V10            |
| 4.5  | `/v1/ingest` grava também **spans** e **métricas**                                                                                                                                                                         | V01                 |
| 4.6  | Consultas protegidas por JWT: logs (nível, texto, intervalo, paginação por cursor), traces (lista agregada), trace por ID (spans + logs), métricas (série temporal por nome), resumo para o Painel (contagens, erros, p95) | V03–V06             |
| 4.7  | Índices: `(project_id, timestamp)`, `trace_id`, `(project_id, name, timestamp)`                                                                                                                                            | `[inferência]`      |
| 4.8  | Retenção: rota de limpeza (> 30 dias) protegida por `CRON_SECRET`                                                                                                                                                          | V15, Q13            |
| 4.9  | Erros padronizados (`{ error: { code, message } }`) e validação de entrada com Zod em todas as rotas                                                                                                                       | `[proposta]`        |
| 4.10 | Especificação das rotas (OpenAPI ou tabela em Markdown), que será o contrato do front no M6                                                                                                                                | `[proposta]`        |
| 4.11 | Testes de integração das rotas (Vitest + Supertest + banco de teste)                                                                                                                                                       | —                   |
| 4.12 | `requests.http` completo, cobrindo o fluxo inteiro: cadastro → login → projeto → key → ingest → consultas                                                                                                                  | `[decisão]`         |

**Pronto quando:** o fluxo completo do `requests.http` roda sem erro, e os testes de integração passam no CI.

---

## M5 — Integrações e exemplos

| #   | Tarefa                                                                                                                                                                                            | Features      |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| 5.1 | Decorators TS 5: `@Traced`, `@Timed`, `@Counted` (instância global + `{ bella }` opcional)                                                                                                        | F21, Q19      |
| 5.2 | Subpath `@bella-observability/core/express`: middleware (span por request, latência, status, lê e propaga `x-bella-trace-id` + `x-bella-parent-span-id`); `express` como peer dependency opcional | F22, Q17, Q31 |
| 5.3 | Adapter `fetch`: span de saída + injeta os headers de propagação                                                                                                                                  | F23           |
| 5.4 | `examples/express-api`: loja fake com rotas, services decorados, `redact()` no login, erro proposital                                                                                             | E01           |
| 5.5 | `examples/worker-cli`: processa jobs fake, métricas de fila, chama a API do E01 via `fetch` instrumentado (**trace atravessa os dois serviços**), `shutdown()` no fim                             | E02           |
| 5.6 | Script `pnpm demo`: sobe a Viewer API + os dois exemplos com keys diferentes                                                                                                                      | `[proposta]`  |

**Pronto quando:** consultando o trace pela API, o span do Worker aparece como pai do span da API de exemplo.
**Aqui a lib e o back estão completos.**

---

## M6 — Viewer web (`apps/viewer-web`)

Só começa depois do M5 `[decisão]`. Consome a API especificada no item 4.10.

| #    | Tarefa                                                                                                                         | Features                        |
| ---- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------- |
| 6.1  | Scaffold Vite + React 19 + Tailwind v4 com os **tokens do guia de estilo** + fontes Geist; logo e favicon da Bella (`assets/`) | [front-design](front-design.md) |
| 6.2  | Biblioteca de componentes base no estilo do bella-review-web                                                                   | [front-design](front-design.md) |
| 6.3  | Cliente HTTP + TanStack Query; JWT em `localStorage` enviado no `Authorization`                                                | Q27                             |
| 6.4  | Telas **Entrar** e **Criar conta**; `RequireAuth`; logout                                                                      | V12, V13                        |
| 6.5  | **Meus projetos**: lista, estado vazio, criar projeto                                                                          | V14, V08                        |
| 6.6  | Modal **API key gerada** (exibida uma vez, botão copiar)                                                                       | V09                             |
| 6.7  | Área do projeto com abas: **Painel · Logs · Traces · Métricas · Configurações**                                                | —                               |
| 6.8  | Painel: KPIs (logs, erros, traces, p95 de duração) + seletor 1h / 24h / 7d / 30d                                               | V06                             |
| 6.9  | Logs: tabela com badge de nível, filtros, busca, "carregar mais"; clicar abre o trace                                          | V03, V05                        |
| 6.10 | Traces: lista + detalhe com **waterfall** dos spans e logs correlacionados                                                     | V04, V05                        |
| 6.11 | Métricas: um gráfico Recharts por métrica (linha para counter e gauge; p50/p95 para histogram)                                 | V06                             |
| 6.12 | Configurações: renomear projeto, listar e revogar keys, gerar nova key, snippet de configuração                                | V10                             |
| 6.13 | Polling com TanStack Query (`refetchInterval`) nas telas de dados                                                              | V07                             |
| 6.14 | Testes de componentes e jornadas (Testing Library)                                                                             | —                               |

**Pronto quando:** um usuário novo cria a conta, cria um projeto, copia a key, roda o `pnpm demo`, e vê
logs, traces e métricas aparecendo sozinhos na tela.

---

## M7 — Publicação e deploy

| #   | Tarefa                                                                                                       | Origem      |
| --- | ------------------------------------------------------------------------------------------------------------ | ----------- |
| 7.1 | Criar a org `bella-observability` no npm + `NPM_TOKEN` nos secrets do GitHub (**ação manual da dupla**)      | Q33         |
| 7.2 | Workflow `release.yml`: Changesets abre o PR de versão e publica no merge                                    | Q29         |
| 7.3 | Publicar `0.1.0` de `protocol` e `core`; trocar os exemplos para a versão do npm                             | Q28         |
| 7.4 | Neon: criar o banco, rodar as migrations                                                                     | `[decisão]` |
| 7.5 | Vercel: **um projeto só**, com o front estático e a API como função serverless (`vercel.json`) + Cron diário | V15         |
| 7.6 | ~~Projeto separado para o front~~: substituído pelo projeto único do 7.5 (mesmo domínio, sem CORS)           | `[decisão]` |
| 7.7 | Smoke test em produção: exemplo local enviando para o Viewer publicado                                       | —           |

> A publicação da lib no npm (7.1–7.3) **pode ser antecipada** para logo depois do M5, já que não depende do front.

**Como ficou (01/12/2026):** `@bella-observability/core` e `/protocol` publicadas em 0.1.0 pelo workflow de
release; a `core` 0.1.1 corrigiu a rota do middleware Express dentro de Routers. Viewer em
https://bella-observability.vercel.app, banco no Neon. Smoke test (7.7) feito com uma API fake que instala a lib
do npm: 500 cenários, ~850 requisições e 500 traces no painel. Depois do deploy, a própria Viewer API passou a
ser observada pela lib (#12).

**Depois (02/12/2026):** a `core` 0.2.0 trouxe a normalização de rotas no middleware (#15) e o subpath
`core/pg` com o `pgPlugin` (#17); a 0.3.0, os adapters Fastify e Hono sobre um núcleo HTTP comum (#18).
No Viewer, o mapa de serviços (#21) e o compartilhamento de projetos com papéis owner/viewer (#22). A troca
do banco do compartilhamento foi feita em **expand/contract** (#22 e #23), sem tirar o painel do ar.
Esses cinco itens vieram da lista de melhorias (M04, M06, M09, M13 e M14) e fecham o escopo entregue.

**Pronto quando:** `pnpm add @bella-observability/core` num projeto vazio funciona, e o painel na Vercel recebe dados.

---

## M8 — Documentação e entrega

| #   | Tarefa                                                                            | Origem                |
| --- | --------------------------------------------------------------------------------- | --------------------- |
| 8.1 | TypeDoc gerando a referência da API (publicada no GitHub Pages ou em `docs/api`)  | `[enunciado 1.b.iii]` |
| 8.2 | README de cada pacote (quickstart, config, exemplos) + README raiz atualizado     | `[enunciado Entrega]` |
| 8.3 | Guia de extensão: escrevendo um `Exporter`, um `Processor` e um `Plugin`          | `[enunciado 1.b.ii]`  |
| 8.4 | Especificação do protocolo + API do Viewer + setup local + deploy                 | CLAUDE.md             |
| 8.5 | Atualizar os diagramas do README para o que foi de fato implementado              | —                     |
| 8.6 | Relatório PDF (≥ 6 páginas), seções a–f                                           | `[enunciado 2]`       |
| 8.7 | Roteiro da apresentação de 10 min + ensaio da demo (com plano B gravado em vídeo) | `[enunciado 3]`       |
| 8.8 | Marcar o checklist de documentação do CLAUDE.md                                   | —                     |

---

## Ordem de execução resumida

```
M0 ─► M1 ─► M2 (a, b) ─┬─► M3 (lib) ─┐
                       └─► M4 (API) ─┴─► M5 ─► M6 (front) ─► M7 ─► M8
```

| Se a dupla dividir | Pessoa A                                | Pessoa B                        |
| ------------------ | --------------------------------------- | ------------------------------- |
| M0–M2              | Juntas (pair)                           | Juntas (pair)                   |
| M3 + M4            | M3 (lib)                                | M4 (API)                        |
| M5                 | 5.1–5.3 (lib)                           | 5.4–5.6 (exemplos)              |
| M6                 | Telas de auth, projetos e configurações | Painel, logs, traces e métricas |
| M7–M8              | Publicação npm + relatório              | Deploy + apresentação           |
