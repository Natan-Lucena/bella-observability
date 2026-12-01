---
"@bella-observability/core": minor
---

Primeira versão da lib: `createBella()` com configuração por opções, variáveis `BELLA_*` e `bella.config.json`; logger estruturado com `child()`; exporters de console, memória, HTTP e Bella Viewer; `flush()` e `shutdown()`. A lib nunca lança erro para a aplicação: problemas internos vão para `onError` ou são avisados uma vez.
