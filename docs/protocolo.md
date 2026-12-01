# Protocolo de ingestão — v1

Especificação do contrato entre a lib (`@bella-observability/core`) e o Bella Viewer. A fonte de verdade
são os schemas Zod em [`packages/protocol/src`](../packages/protocol/src); este documento os descreve.

## Transporte

| Item           | Valor                                                                             |
| -------------- | --------------------------------------------------------------------------------- |
| Rota           | `POST /v1/ingest`                                                                 |
| Autenticação   | `Authorization: Bearer <apiKey>`. Toda key começa com `bella_`                    |
| Corpo          | JSON, um `IngestBatch`                                                            |
| Tamanho máximo | A lib envia lotes de até **4 MB** (`MAX_BATCH_BYTES`); o Viewer aceita até 4,5 MB |
| Limite de taxa | 600 requisições por minuto por projeto (configurável no Viewer)                   |
| Versão         | `protocolVersion: 1`                                                              |

## `IngestBatch`

```jsonc
{
  "protocolVersion": 1,
  "sentAt": "2026-12-01T12:00:01.000Z",
  "resource": {
    "service": "loja-api", // obrigatório
    "version": "1.0.0", // opcional
    "environment": "production", // opcional
    "host": "ip-10-0-0-12", // opcional
    "sdk": { "name": "@bella-observability/core", "version": "0.1.0" },
  },
  "logs": [/* LogRecord */], // opcional
  "spans": [/* SpanRecord */], // opcional
  "metrics": [/* MetricPoint */], // opcional
}
```

Regras:

- **Lote vazio é rejeitado:** precisa de pelo menos um log, span ou métrica.
- **Timestamps:** ISO-8601 em **UTC** (`Z`), com milissegundos. Offsets como `-03:00` são rejeitados.

### Tipos básicos

| Tipo         | Formato                                                                                                           |
| ------------ | ----------------------------------------------------------------------------------------------------------------- |
| `traceId`    | 32 caracteres hexadecimais minúsculos, não todo zero                                                              |
| `spanId`     | 16 caracteres hexadecimais minúsculos, não todo zero                                                              |
| `Attributes` | Objeto plano `chave → texto \| número finito \| booleano \| null`. Objetos aninhados chegam achatados (`user.id`) |

### `LogRecord`

| Campo        | Tipo                                              | Obrigatório | Regra                 |
| ------------ | ------------------------------------------------- | ----------- | --------------------- |
| `timestamp`  | ISO-8601                                          | sim         |                       |
| `level`      | `debug` \| `info` \| `warn` \| `error` \| `fatal` | sim         |                       |
| `message`    | texto                                             | sim         |                       |
| `attributes` | `Attributes`                                      | não         |                       |
| `traceId`    | `traceId`                                         | não         | Liga o log a um trace |
| `spanId`     | `spanId`                                          | não         | **Exige `traceId`**   |

### `SpanRecord`

| Campo                  | Tipo                                             | Obrigatório | Regra                                                                                          |
| ---------------------- | ------------------------------------------------ | ----------- | ---------------------------------------------------------------------------------------------- |
| `traceId`, `spanId`    | IDs                                              | sim         | `(projeto, traceId, spanId)` é único: reenvio não duplica                                      |
| `parentSpanId`         | `spanId`                                         | não         | Ausente no span raiz; **diferente de `spanId`**                                                |
| `name`                 | texto                                            | sim         |                                                                                                |
| `kind`                 | `internal` \| `server` \| `client`               | sim         |                                                                                                |
| `startTime`, `endTime` | ISO-8601                                         | sim         | **`endTime >= startTime`**                                                                     |
| `status`               | `{ code: "unset" \| "ok" \| "error", message? }` | sim         |                                                                                                |
| `attributes`           | `Attributes`                                     | não         |                                                                                                |
| `events`               | `[{ name, timestamp, attributes? }]`             | não         | Exceções: evento `exception` com `exception.type`, `exception.message`, `exception.stacktrace` |

### `MetricPoint`

União discriminada por `type`. Campos comuns: `name`, `timestamp`, `unit?`, `description?`, `attributes?`.

| `type`      | Campos                                                 | Significado                       | Regras                                                                                                                                      |
| ----------- | ------------------------------------------------------ | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `counter`   | `value`                                                | Incremento desde o último envio   | `value >= 0`                                                                                                                                |
| `gauge`     | `value`                                                | Valor instantâneo                 | Qualquer número finito                                                                                                                      |
| `histogram` | `count`, `sum`, `min`, `max`, `bounds`, `bucketCounts` | Distribuição desde o último envio | `bucketCounts.length = bounds.length + 1`; `bounds` estritamente crescente; soma de `bucketCounts = count`; `min <= max` quando `count > 0` |

O último bucket do histogram vai até +∞.

## Respostas

Sucesso: **`202`** `{ "accepted": { "logs": 1, "spans": 1, "metrics": 2 } }`.

Erros: `{ "error": { "code": "...", "message": "..." } }`.

| Código                | Status | Quando                                                                                | A lib faz retry?                                   |
| --------------------- | ------ | ------------------------------------------------------------------------------------- | -------------------------------------------------- |
| `invalid_payload`     | 400    | JSON malformado ou fora do protocolo (a mensagem aponta o campo, ex.: `logs.0.level`) | Não                                                |
| `unsupported_version` | 400    | `protocolVersion` diferente de 1                                                      | Não                                                |
| `unauthorized`        | 401    | Key ausente, inválida ou revogada                                                     | Não. Avisa uma única vez                           |
| `payload_too_large`   | 413    | Corpo acima do limite                                                                 | Não. A lib já divide lotes grandes antes de enviar |
| `rate_limited`        | 429    | Limite por minuto atingido (com o header `Retry-After`)                               | Sim                                                |
| `internal_error`      | 500    | Falha no servidor                                                                     | Sim                                                |

A tabela "código → retry" está no código, em `INGEST_ERROR_RETRYABLE` (`@bella-observability/protocol/constants`).
O retry da lib usa espera crescente com aleatoriedade: entre 50% e 100% de `500 ms × 2^tentativa`,
limitada a 10 s, com até 3 novas tentativas.

## Propagação entre serviços

Para que um trace atravesse serviços, quem chama envia:

| Header                   | Valor                              |
| ------------------------ | ---------------------------------- |
| `x-bella-trace-id`       | `traceId` do trace em andamento    |
| `x-bella-parent-span-id` | `spanId` do span que fez a chamada |

Quem recebe abre o seu span com esse pai: `traceId` igual e `parentSpanId` = o header. Headers ausentes
ou inválidos são ignorados, e um trace novo é iniciado. Na lib, quem envia é o `instrumentFetch()`, e quem
recebe é o `bellaMiddleware()` (Express); a API funcional é `extractTraceContext()` e `traceHeaders()`.
O middleware também devolve `x-bella-trace-id` na resposta.

## Evolução

Mudanças compatíveis (campos opcionais novos) mantêm `protocolVersion: 1`. Uma mudança que quebre lotes
existentes cria a versão 2. O Viewer responde `unsupported_version` às versões que não conhece.
