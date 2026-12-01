# @bella-observability/protocol

Contrato de dados entre a [`@bella-observability/core`](https://www.npmjs.com/package/@bella-observability/core)
e o Bella Viewer: o formato do lote enviado em `POST /v1/ingest`.

Você só precisa deste pacote se for **escrever o seu próprio receptor** (um coletor que aceite o que a lib
envia) ou validar lotes. Para instrumentar uma aplicação, use a `core`.

```bash
pnpm add @bella-observability/protocol
```

## Uso

```ts
import { IngestBatchSchema, type IngestBatch } from "@bella-observability/protocol";

const result = IngestBatchSchema.safeParse(req.body);
if (!result.success)
  return res.status(400).json({ error: { code: "invalid_payload", message: "..." } });
const batch: IngestBatch = result.data;
```

Os tipos são inferidos dos schemas [Zod](https://zod.dev), então validação e tipos nunca divergem.

Só as constantes (rota, headers, códigos de erro), sem carregar o Zod:

```ts
import { INGEST_PATH, INGEST_ERROR_RETRYABLE } from "@bella-observability/protocol/constants";
```

A especificação completa (campos, regras de validação, erros e retry) está em
[`docs/protocolo.md`](https://github.com/Natan-Lucena/bella-observability/blob/main/docs/protocolo.md).

## Licença

MIT
