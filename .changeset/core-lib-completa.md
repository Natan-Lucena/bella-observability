---
"@bella-observability/core": minor
---

Lib completa: traces (`tracer.startSpan`, `bella.trace`) com contexto assíncrono que liga os logs ao span ativo; métricas (`counter`, `gauge`, `histogram`, `bella.time`); processors (`redact`, `enrich`, `filterLevel`, `sample`); `BaseExporter` com lotes, intervalo, limite de fila e retry com backoff; plugins (`bella.use`); `shutdown()` automático no `beforeExit`. Atributos com objetos aninhados passam a ser achatados em chaves com ponto.
