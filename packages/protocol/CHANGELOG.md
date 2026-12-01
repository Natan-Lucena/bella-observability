# @bella-observability/protocol

## 0.1.0

### Minor Changes

- 839ab91: Novo subpath `@bella-observability/protocol/constants`, com todas as constantes do protocolo e sem depender do Zod.
- c7c3e69: Primeira versão do contrato de ingestão: schemas Zod (com os tipos inferidos deles) para logs, spans, métricas e o lote `IngestBatch`, timestamps em ISO-8601, headers de propagação e a tabela de status HTTP e retry de cada código de erro.
