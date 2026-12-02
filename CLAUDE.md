# CLAUDE.md — Bella-Observability

Guia para quem (humano ou agente) trabalhar neste repositório.

## Contexto

- **O que é:** biblioteca de observabilidade para TypeScript (logs, métricas e traces) + **Bella Viewer**,
  um painel (back + front) para visualizar os dados enviados pela lib.
- **Para quê:** Trabalho 2 de Reuso de Software (QXD0068, UFC Quixadá), **Opção B: Framework ou Biblioteca**.
  A nota vem da **biblioteca**: API clara e estável, extensibilidade/variabilidade, documentação, exemplos,
  testes e distribuição como pacote. O Viewer e os exemplos existem para **demonstrar o reuso**.
- **Mascote:** Bella, uma dálmata 🐾.
- **Escopo:** a dupla decidiu entregar **tudo** que está em `docs/features.md`, incluindo os itens "S".
  Não sugerir cortes de escopo.
- **Situação:** projeto **entregue** em 02/12/2026, com o escopo final de `docs/features.md`. Mudanças
  daqui em diante são manutenção.

## Fontes de verdade

| Arquivo                          | Conteúdo                                                                                                                                                                        |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs/features.md`               | Mapa de features (IDs `F`, `V`, `E`), prioridades, decisões tomadas e perguntas em aberto (`Q`)                                                                                 |
| `docs/roadmap.md`                | **Ordem de implementação** (marcos M0–M8, tarefas e critério de "pronto"). Seguir esta sequência. **O front (M6) só começa depois que a lib e o back estiverem completos (M5)** |
| `docs/front-design.md`           | Guia de estilo do Viewer, copiado do bella-review-web (tokens, componentes, telas)                                                                                              |
| `README.md`                      | Diagramas da arquitetura implementada + instruções de uso                                                                                                                       |
| `packages/protocol/src/index.ts` | Contrato de dados lib ↔ Viewer (payload de `POST /v1/ingest`)                                                                                                                   |

Toda decisão nova vai para a seção **7. Decisões** de `docs/features.md`, com a data. Se ela mudar a
arquitetura, atualize também o diagrama correspondente no README.

## Regras de trabalho

1. **Discutir o design antes de implementar.** Nada de lógica nova sem a decisão registrada em
   `docs/features.md`. Pergunta em aberto = perguntar ao usuário, não presumir.
2. **Sem atribuição a IA.** Commits e PRs **não** levam `Co-Authored-By`, "Generated with" ou qualquer
   menção a Claude/IA. O autor é só quem está no `git config`.
3. **Idioma:** documentação, comentários e mensagens de commit em **PT-BR**. Identificadores de código em inglês.
4. **Commits:** Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`, `test:`, `refactor:`), com o
   escopo do pacote quando fizer sentido (`feat(core): ...`).
5. **Marcações de origem** nos documentos de análise: `[enunciado §x]`, `[decisão]`, `[proposta]`,
   `[inferência]`, `[em aberto Qx]`.

## Stack e armadilhas conhecidas

| Item        | Detalhe                                                                                                                                                                                |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gerenciador | **pnpm 11** (workspaces). Ele bloqueia scripts de instalação: só o `esbuild` está liberado em `allowBuilds` no `pnpm-workspace.yaml`. Nova dependência com postinstall → adicionar lá. |
| TypeScript  | Fixado em **^6**. **Não atualizar para o 7**: ele não tem API de compilador, o que quebra o `.d.ts` do tsup e o TypeDoc.                                                               |
| Build       | **tsup**, gera ESM + CJS + `.d.ts` em `dist/`.                                                                                                                                         |
| Testes      | **Vitest**, em `packages/*/test` e `apps/viewer-api/test` (PGlite); front com Testing Library.                                                                                         |
| tsconfig    | `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax` (use `import type`).                                                                        |
| Decorators  | Padrão TS 5+ (**sem** `experimentalDecorators`).                                                                                                                                       |
| Node        | >= 20 (`.nvmrc` = 22).                                                                                                                                                                 |

### Viewer

- Um projeto só na **Vercel**: front **React + Vite** estático e back **Express** como função serverless
  (`api/index.js` importa a API empacotada pelo tsup). Produção: https://bella-observability.vercel.app.
- A própria API é observada pela lib quando `BELLA_API_KEY` e `BELLA_ENDPOINT` existem
  (`apps/viewer-api/src/observability.ts`).
- Banco **Postgres no Neon**, acessado com **Drizzle** (migrations via `drizzle-kit`). Migration que remove
  ou renomeia coluna usada em produção vai em **duas etapas** (expand/contract): primeiro acrescenta e copia,
  depois do deploy apaga. Ver `docs/deploy.md`.
- Projetos têm **membros** (`project_members`): `owner` gerencia, `viewer` só lê. Rotas de consulta usam
  `memberProjectId`; as que alteram, `projectAccess(..., "owner")`.
- Telas: painel, logs, traces (cascata), métricas, **mapa de serviços** e configurações (keys e membros).
- Serverless implica: sem SSE/WebSocket (usar polling), corpo de requisição ≤ ~4,5 MB (lote máximo de
  4 MB em `MAX_BATCH_BYTES`), e conexão pela URL _pooled_ do Neon (`node-postgres`, pool pequeno por instância).
- Duas autenticações: **JWT stateless** em `localStorage`, válido por 7 dias (usuário no painel) e **API key** (lib no
  `/v1/ingest`). Guardar só o **hash**: scrypt (`node:crypto`) para senha, SHA-256 para API key.
- Front (`apps/viewer-web`): **estilo Apple** do design gerado no Claude Design; tokens e classes em
  `src/index.css`, gráficos em SVG próprio. **Nunca** usar cores cruas do Tailwind; só os tokens de
  `docs/front-design.md`.

### Decisões da lib que afetam o código

- `protocol`: schemas **Zod** são a fonte de verdade; tipos via `z.infer`. Timestamps em **ISO-8601**.
- `core` importa do `protocol` **só tipos** (`import type`).
- Adapters são **subpaths** do `core` (`@bella-observability/core/express`, `/fastify`, `/hono`, `/pg`), com o framework/driver como peer dependency opcional. A lógica comum dos adapters HTTP fica em `packages/core/src/http-server.ts` (interno): adapter novo só traduz o framework.
- Config: `createBella({...})` + variáveis `BELLA_*`, com padrões. Decorators usam a instância global (override por opção).
- Log: `logger.info(mensagem, atributos?)`. Propagação: headers `x-bella-trace-id` + `x-bella-parent-span-id`.
- **A lib nunca lança erro para a aplicação**: avisa uma vez, chama `onError` se houver, `debug: true` detalha.
- Publicação real no npm via CI (Changesets); cobertura mínima de 80%.
- Retenção: eventos com mais de **30 dias** são apagados (Vercel Cron).

## Estrutura

```
packages/
  protocol/   @bella-observability/protocol   contrato de dados (só tipos e constantes)
  core/       @bella-observability/core       núcleo da lib
apps/         viewer-api (Express + Drizzle), viewer-web (React + Vite)
examples/     express-api, worker-cli, fastify-api, hono-api
api/          função serverless da Vercel
docs/         features, roadmap, protocolo, guia de extensão, padrões de reuso, deploy
skills/       bella-observability/SKILL.md: ensina agentes de IA a instrumentar uma aplicação com a lib
```

## Comandos

```bash
pnpm install
pnpm build        # todos os pacotes, em ordem de dependência
pnpm typecheck      # pacotes + testes (tsconfig.test.json)
pnpm lint           # ESLint (flat config, typescript-eslint)
pnpm format         # Prettier (mesma config do bella-review-web)
pnpm test
pnpm test:coverage  # falha abaixo de 80%
pnpm changeset      # toda mudança em pacote publicado precisa de um changeset
```

Antes de abrir PR: `pnpm lint && pnpm format:check && pnpm typecheck && pnpm build && pnpm test:coverage`
(é exatamente o que o CI roda).

## O que precisa ser documentado

Checklist do que o projeto deve ter documentado até a entrega. Marque conforme for concluindo.

### Exigido pelo enunciado

- [x] **README** documentando a execução (instalação, configuração, como rodar lib, Viewer e exemplos) `[enunciado Entrega]`
- [x] **Documentação de uso** da lib: quickstart, configuração (arquivo + env), exemplos de código `[enunciado 1.b.iii]`
- [x] **Exemplos de integração** em `examples/`, cada um com o próprio README `[enunciado 1.b.iii]`
- [x] **Testes automatizados** e como rodá-los `[enunciado 1.b.iii]`
- [x] **Distribuição**: como instalar os pacotes (`pnpm add @bella-observability/core`) `[enunciado 1.b.iii]`
- [x] **Relatório técnico em PDF (mínimo 6 páginas)** `[enunciado 2]`, com as seções:
  - [x] a. Introdução (abordagem escolhida: biblioteca)
  - [x] b. Descrição da solução
  - [x] c. Arquitetura e tecnologias
  - [x] d. Padrões de reuso aplicados
  - [x] e. Demonstração da reutilização (Express + Worker no mesmo Viewer)
  - [x] f. Conclusão (lições aprendidas e benefícios)
- [x] **Apresentação** (10 min): demo, justificativa da arquitetura, reuso em outro sistema `[enunciado 3]`

### Documentação técnica

- [x] Diagramas da arquitetura no README (visão geral, pacotes, pipeline, extensão, ingestão, usuário, dados, deploy)
- [x] **Referência da API** gerada com TypeDoc a partir dos comentários TSDoc
- [x] **TSDoc** em todo símbolo exportado (`protocol`, `core`, adapters)
- [x] **Guia de extensão**: como escrever um `Exporter`, um `Processor` e um `Plugin` próprios
- [x] **Especificação do protocolo**: formato do `IngestBatch`, códigos de erro, regras de retry e headers de propagação
- [x] **Referência de configuração**: todas as opções de `createBella()` e variáveis `BELLA_*`
- [x] **API do Viewer**: rotas de auth, projetos, keys, consultas e `/v1/ingest`
- [x] **Setup local do Viewer**: Postgres local (ou branch do Neon), `.env.example`, migrations
- [x] **Deploy**: Vercel, Neon, variáveis de ambiente, Cron → `docs/deploy.md`
- [x] **Tabela de padrões de reuso** → `docs/padroes-reuso.md` (base da seção d do relatório)
- [x] **CHANGELOG** / versionamento dos pacotes (Changesets; `packages/*/CHANGELOG.md` desde a 0.1.0)
