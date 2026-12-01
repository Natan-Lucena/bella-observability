---
"@bella-observability/core": minor
---

Integrações: decorators `@Traced`, `@Timed` e `@Counted` (padrão TS 5); subpath `@bella-observability/core/express` com `bellaMiddleware()` e `bellaErrorHandler()`; `instrumentFetch()` e propagação de trace entre serviços pelos headers `x-bella-trace-id` e `x-bella-parent-span-id` (`extractTraceContext`, `traceHeaders`).
