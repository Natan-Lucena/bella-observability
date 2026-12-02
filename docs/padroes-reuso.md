# Padrões de reuso aplicados — onde estão no código

Mapa dos padrões de projeto e mecanismos de reuso usados na Bella-Observability, com o arquivo onde cada
um aparece. Serve de base para a seção **d** do relatório.

## Mecanismos de extensibilidade e variabilidade pedidos no enunciado (1.b.ii)

| Mecanismo do enunciado      | Como aparece                                                                                     | Onde                                                                                                                                                                                            |
| --------------------------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Configuração externa**    | Opções > variáveis `BELLA_*` > `bella.config.json` > padrões; a `apiKey` é recusada no arquivo   | [`packages/core/src/config.ts`](../packages/core/src/config.ts)                                                                                                                                 |
| **Injeção de dependências** | `clock`, `idGenerator` e `fetch` injetáveis; os exporters recebem `ExporterContext` no `setup()` | [`config.ts`](../packages/core/src/config.ts), [`exporters/exporter.ts`](../packages/core/src/exporters/exporter.ts)                                                                            |
| **Interfaces / plug-ins**   | `Exporter`, `Processor` e `BellaPlugin` são contratos públicos                                   | [`exporters/exporter.ts`](../packages/core/src/exporters/exporter.ts), [`processors/processor.ts`](../packages/core/src/processors/processor.ts), [`plugin.ts`](../packages/core/src/plugin.ts) |
| **Template methods**        | `BaseExporter` implementa lote, fila e retry; a subclasse implementa só `send()`                 | [`exporters/base.ts`](../packages/core/src/exporters/base.ts)                                                                                                                                   |
| **Composição**              | Cadeia de processors + lista de exporters, montadas na criação                                   | [`bella.ts`](../packages/core/src/bella.ts)                                                                                                                                                     |

## Padrões de projeto

| Padrão                            | Papel na lib                                                                                                                                                        | Onde                                                                                                                                      |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| **Facade**                        | `createBella()` / `Bella` escondem configuração, diagnóstico, exporters, processors, tracer e métricas atrás de um objeto                                           | [`bella.ts`](../packages/core/src/bella.ts)                                                                                               |
| **Strategy**                      | Exporters intercambiáveis (console, HTTP, Viewer, memória); estratégias de `redact`, `sample`; `normalizeRoute` do middleware (padrão, desligada ou função própria) | [`exporters/`](../packages/core/src/exporters), [`processors/builtin.ts`](../packages/core/src/processors/builtin.ts)                     |
| **Template Method**               | `BaseExporter.sendWithRetry()` chama os ganchos `send()`, `shouldRetry()`, `onDropped()`                                                                            | [`exporters/base.ts`](../packages/core/src/exporters/base.ts)                                                                             |
| **Chain of Responsibility**       | Processors em sequência; qualquer um pode descartar o evento (`null`)                                                                                               | [`bella.ts`](../packages/core/src/bella.ts) (`process`), [`processors/`](../packages/core/src/processors)                                 |
| **Decorator**                     | `@Traced`, `@Timed`, `@Counted` acrescentam comportamento a métodos sem alterá-los                                                                                  | [`decorators.ts`](../packages/core/src/decorators.ts)                                                                                     |
| **Adapter**                       | O middleware Express traduz requisições HTTP para spans; `instrumentFetch` adapta o `fetch`; `instrumentPg` adapta o `query` do `pg`                                | [`express.ts`](../packages/core/src/express.ts), [`fetch.ts`](../packages/core/src/fetch.ts), [`pg.ts`](../packages/core/src/pg.ts)       |
| **Proxy**                         | `instrumentFetch()` devolve um `fetch` com a mesma assinatura que intercepta a chamada                                                                              | [`fetch.ts`](../packages/core/src/fetch.ts)                                                                                               |
| **Plugin / Inversão de controle** | `bella.use(plugin)`: a lib chama o `setup()` do plugin, que registra extensões; `pgPlugin` instrumenta o Postgres e se desfaz no `shutdown()`                       | [`bella.ts`](../packages/core/src/bella.ts) (`use`), [`plugin.ts`](../packages/core/src/plugin.ts), [`pg.ts`](../packages/core/src/pg.ts) |
| **Singleton (registro global)**   | Instância global usada pelos decorators e adapters, com override explícito                                                                                          | [`bella.ts`](../packages/core/src/bella.ts) (`getBella`)                                                                                  |
| **Null Object**                   | Instrumento de métrica "noop" quando há conflito de tipo; sem Bella, decorators e adapters só repassam a chamada                                                    | [`metrics.ts`](../packages/core/src/metrics.ts), [`decorators.ts`](../packages/core/src/decorators.ts)                                    |
| **Builder (fluent)**              | `span.setAttribute().addEvent().setStatus()` encadeáveis                                                                                                            | [`tracing.ts`](../packages/core/src/tracing.ts)                                                                                           |

## Reuso por herança e composição entre os próprios componentes

| Reuso                                                           | Detalhe                                                                                               |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `BellaViewerExporter extends HttpExporter extends BaseExporter` | O exporter do Viewer é o HTTP genérico configurado: só troca `serialize()` e a interpretação de erros |
| `ConsoleExporter extends BaseExporter`                          | Reaproveita a fila com `maxBatchSize: 1` e sem retry                                                  |
| `bella.time()` usa `metrics.histogram()`                        | `@Timed` usa `bella.time()`; `@Traced` usa `bella.trace()`                                            |
| Middleware Express usa `tracer`, `metrics` e `logger`           | Nenhuma lógica nova de envio: só compõe a API pública                                                 |

## Reuso do contrato (pacote `protocol`)

| Reuso                            | Detalhe                                                                                                 |
| -------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Um schema Zod, dois consumidores | A lib usa os **tipos** (`import type`) para produzir lotes; o Viewer usa os **schemas** para validá-los |
| Subpath `protocol/constants`     | Constantes (rota, headers, tabela de retry) usadas em runtime pela lib e pela API, sem carregar o Zod   |
| Teste que cruza os dois lados    | O teste do `bellaViewerExporter` valida o payload com o schema real que a API usa                       |

## Demonstração do reuso (seções 2.e e 3.c)

| Contexto                   | Como reusa a lib                                                                                          | Onde                                                                              |
| -------------------------- | --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| API web (Express)          | Middleware + decorators + `redact()` + `pgPlugin` (Postgres em memória)                                   | [`examples/express-api`](../examples/express-api)                                 |
| Worker de linha de comando | API funcional + `instrumentFetch` + métricas                                                              | [`examples/worker-cli`](../examples/worker-cli)                                   |
| O próprio Viewer recebendo | A API valida com o `protocol`                                                                             | [`apps/viewer-api/src/http/ingest.ts`](../apps/viewer-api/src/http/ingest.ts)     |
| O próprio Viewer observado | Middleware (com a normalização de rotas padrão), spans do Postgres (`instrumentPg`) e métricas de negócio | [`apps/viewer-api/src/observability.ts`](../apps/viewer-api/src/observability.ts) |

`pnpm demo` roda os dois exemplos com keys diferentes e mostra um único trace atravessando o worker e a API.
