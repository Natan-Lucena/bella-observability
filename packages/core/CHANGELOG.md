# @bella-observability/core

## 0.1.1

### Patch Changes

- 1ba1d4e: `bellaMiddleware`: a rota no span e na métrica `http_server_duration_ms` mantém o prefixo do `Router` também quando a requisição termina em erro (antes, `/api/auth/login` virava `/login`, porque o Express restaura o `baseUrl` ao sair do Router). Rota `/` de um Router montado em `/pedidos` agora sai como `/pedidos`, sem a barra final.

## 0.1.0

### Minor Changes

- 695b2fd: Integrações: decorators `@Traced`, `@Timed` e `@Counted` (padrão TS 5); subpath `@bella-observability/core/express` com `bellaMiddleware()` e `bellaErrorHandler()`; `instrumentFetch()` e propagação de trace entre serviços pelos headers `x-bella-trace-id` e `x-bella-parent-span-id` (`extractTraceContext`, `traceHeaders`).
- ac97798: Lib completa: traces (`tracer.startSpan`, `bella.trace`) com contexto assíncrono que liga os logs ao span ativo; métricas (`counter`, `gauge`, `histogram`, `bella.time`); processors (`redact`, `enrich`, `filterLevel`, `sample`); `BaseExporter` com lotes, intervalo, limite de fila e retry com backoff; plugins (`bella.use`); `shutdown()` automático no `beforeExit`. Atributos com objetos aninhados passam a ser achatados em chaves com ponto.
- 839ab91: Primeira versão da lib: `createBella()` com configuração por opções, variáveis `BELLA_*` e `bella.config.json`; logger estruturado com `child()`; exporters de console, memória, HTTP e Bella Viewer; `flush()` e `shutdown()`. A lib nunca lança erro para a aplicação: problemas internos vão para `onError` ou são avisados uma vez.

### Patch Changes

- Updated dependencies [839ab91]
- Updated dependencies [c7c3e69]
  - @bella-observability/protocol@0.1.0
