---
"@bella-observability/core": minor
---

Novo subpath `@bella-observability/core/fastify` com o plugin `bellaFastify()`: um span `server` por requisição, com o mesmo formato do adapter Express (rota normalizada com o `prefix` do `register`, métrica `http_server_duration_ms`, log por requisição, exceções do handler no span, propagação pelos headers `x-bella-*`). Aceita as mesmas opções do `bellaMiddleware` do Express. O `fastify` (5) é peer dependency opcional.
