---
"@bella-observability/core": minor
---

Novo subpath `@bella-observability/core/pg`: instrumentação do Postgres (`pg`), com um span `client` por consulta (`SELECT produtos`) aninhado no span ativo. Duas formas de uso: `instrumentPg(pool, opções)`, que devolve a função que desfaz, e `pgPlugin(pool)`, um `BellaPlugin` desfeito no `bella.shutdown()`. O SQL vai em `db.statement` (cortado em 500 caracteres e mascarado pelo `redact()`); os valores dos parâmetros nunca são guardados. O `pg` é peer dependency opcional.
