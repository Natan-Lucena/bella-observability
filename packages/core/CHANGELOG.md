# @bella-observability/core

## 0.3.0

### Minor Changes

- 3874196: Novo subpath `@bella-observability/core/fastify` com o plugin `bellaFastify()`: um span `server` por requisição, com o mesmo formato do adapter Express (rota normalizada com o `prefix` do `register`, métrica `http_server_duration_ms`, log por requisição, exceções do handler no span, propagação pelos headers `x-bella-*`). Aceita as mesmas opções do `bellaMiddleware` do Express. O `fastify` (5) é peer dependency opcional.
- 3874196: Novo subpath `@bella-observability/core/hono` com o `bellaMiddleware()` para Hono: um span `server` por requisição, com o mesmo formato do adapter Express (rota do `app.route()` normalizada, métrica `http_server_duration_ms`, log por requisição, exceções dos handlers no span, propagação pelos headers `x-bella-*`). Aceita as mesmas opções. O `hono` (4.8 ou superior) é peer dependency opcional; o contexto usa `AsyncLocalStorage` (Node, Bun ou Deno com compatibilidade Node).

## 0.2.0

### Minor Changes

- 3cefb73: `bellaMiddleware` ganha a opção `normalizeRoute`, ligada por padrão: segmentos numéricos e UUIDs viram `:id` no nome do span, no `http.route` e na métrica `http_server_duration_ms`. Resolve as rotas de `Router` montado em caminho com parâmetro (`/lojas/:lojaId`), que viravam uma rota por ID. Use `normalizeRoute: false` para o comportamento anterior ou passe uma função própria. A função `normalizeRoute` também é exportada pelo subpath `core/express`.
- a80ec4a: Novo subpath `@bella-observability/core/pg`: instrumentação do Postgres (`pg`), com um span `client` por consulta (`SELECT produtos`) aninhado no span ativo. Duas formas de uso: `instrumentPg(pool, opções)`, que devolve a função que desfaz, e `pgPlugin(pool)`, um `BellaPlugin` desfeito no `bella.shutdown()`. O SQL vai em `db.statement` (cortado em 500 caracteres e mascarado pelo `redact()`); os valores dos parâmetros nunca são guardados. O `pg` é peer dependency opcional.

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
