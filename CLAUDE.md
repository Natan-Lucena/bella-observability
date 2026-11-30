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

## Fontes de verdade

| Arquivo | Conteúdo |
|---|---|
| `docs/features.md` | Mapa de features (IDs `F`, `V`, `E`), prioridades, decisões tomadas e perguntas em aberto (`Q`) |
| `README.md` | Diagramas da arquitetura planejada + instruções de uso |
| `packages/protocol/src/index.ts` | Contrato de dados lib ↔ Viewer (payload de `POST /v1/ingest`) |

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

| Item | Detalhe |
|---|---|
| Gerenciador | **pnpm 11** (workspaces). Ele bloqueia scripts de instalação: só o `esbuild` está liberado em `allowBuilds` no `pnpm-workspace.yaml`. Nova dependência com postinstall → adicionar lá. |
| TypeScript | Fixado em **^6**. **Não atualizar para o 7**: ele não tem API de compilador, o que quebra o `.d.ts` do tsup e o TypeDoc. |
| Build | **tsup**, gera ESM + CJS + `.d.ts` em `dist/`. |
| Testes | **Vitest**, testes em `packages/*/test/**/*.test.ts`. |
| tsconfig | `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax` (use `import type`). |
| Decorators | Padrão TS 5+ (**sem** `experimentalDecorators`). |
| Node | >= 20 (`.nvmrc` = 22). |

### Viewer (planejado)

- Back **Express** rodando como função serverless na **Vercel**; front **React + Vite** na Vercel.
- Banco **Postgres no Neon**, acessado com **Drizzle** (migrations via `drizzle-kit`).
- Serverless implica: sem SSE/WebSocket (usar polling), corpo de requisição ≤ ~4,5 MB (lote máximo de
  4 MB em `MAX_BATCH_BYTES`), e conexões via driver serverless do Neon.
- Duas autenticações: **sessão** (usuário no painel) e **API key** (lib no `/v1/ingest`). Guardar só o
  **hash** da senha e da API key.
- Retenção: eventos com mais de **30 dias** são apagados (Vercel Cron).

## Estrutura

```
packages/
  protocol/   @bella-observability/protocol   contrato de dados (só tipos e constantes)
  core/       @bella-observability/core       núcleo da lib
apps/         (planejado) viewer-api, viewer-web
examples/     (planejado) express-api, worker-cli
docs/         features.md
```

## Comandos

```bash
pnpm install
pnpm build        # todos os pacotes, em ordem de dependência
pnpm typecheck
pnpm test
```

## O que precisa ser documentado

Checklist do que o projeto deve ter documentado até a entrega. Marque conforme for concluindo.

### Exigido pelo enunciado

- [ ] **README** documentando a execução (instalação, configuração, como rodar lib, Viewer e exemplos) `[enunciado Entrega]`
- [ ] **Documentação de uso** da lib: quickstart, configuração (arquivo + env), exemplos de código `[enunciado 1.b.iii]`
- [ ] **Exemplos de integração** em `examples/`, cada um com o próprio README `[enunciado 1.b.iii]`
- [ ] **Testes automatizados** e como rodá-los `[enunciado 1.b.iii]`
- [ ] **Distribuição**: como instalar os pacotes (`pnpm add @bella-observability/core`) `[enunciado 1.b.iii]`
- [ ] **Relatório técnico em PDF (mínimo 6 páginas)** `[enunciado 2]`, com as seções:
  - [ ] a. Introdução (abordagem escolhida: biblioteca)
  - [ ] b. Descrição da solução
  - [ ] c. Arquitetura e tecnologias
  - [ ] d. Padrões de reuso aplicados
  - [ ] e. Demonstração da reutilização (Express + Worker no mesmo Viewer)
  - [ ] f. Conclusão (lições aprendidas e benefícios)
- [ ] **Apresentação** (10 min): demo, justificativa da arquitetura, reuso em outro sistema `[enunciado 3]`

### Documentação técnica

- [x] Diagramas da arquitetura no README (visão geral, pacotes, pipeline, extensão, ingestão, usuário, dados, deploy)
- [ ] **Referência da API** gerada com TypeDoc a partir dos comentários TSDoc
- [ ] **TSDoc** em todo símbolo exportado (`protocol`, `core`, adapters)
- [ ] **Guia de extensão**: como escrever um `Exporter`, um `Processor` e um `Plugin` próprios
- [ ] **Especificação do protocolo**: formato do `IngestBatch`, códigos de erro e regras de retry
- [ ] **Referência de configuração**: todas as opções de `createBella()` e variáveis `BELLA_*`
- [ ] **API do Viewer**: rotas de auth, projetos, keys, consultas e `/v1/ingest`
- [ ] **Setup local do Viewer**: Postgres local (ou branch do Neon), `.env.example`, migrations
- [ ] **Deploy**: Vercel (projetos e root directories), Neon, variáveis de ambiente, Cron
- [ ] **Tabela de padrões de reuso** → onde cada um aparece no código (base da seção d do relatório)
- [ ] **CHANGELOG** / versionamento dos pacotes
