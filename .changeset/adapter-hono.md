---
"@bella-observability/core": minor
---

Novo subpath `@bella-observability/core/hono` com o `bellaMiddleware()` para Hono: um span `server` por requisição, com o mesmo formato do adapter Express (rota do `app.route()` normalizada, métrica `http_server_duration_ms`, log por requisição, exceções dos handlers no span, propagação pelos headers `x-bella-*`). Aceita as mesmas opções. O `hono` (4.8 ou superior) é peer dependency opcional; o contexto usa `AsyncLocalStorage` (Node, Bun ou Deno com compatibilidade Node).
