# Guia de extensão — Bella-Observability

A lib foi desenhada para ser estendida sem alterar o código dela. Há três pontos de extensão públicos:

| Ponto         | Interface                    | Para quê                                                                 | Padrão de reuso              |
| ------------- | ---------------------------- | ------------------------------------------------------------------------ | ---------------------------- |
| **Exporter**  | `Exporter` ou `BaseExporter` | Enviar eventos para um destino novo (banco, fila, outro serviço)         | Strategy, Template Method    |
| **Processor** | `Processor`                  | Transformar ou descartar eventos antes dos exporters                     | Chain of Responsibility      |
| **Plugin**    | `BellaPlugin`                | Empacotar uma extensão (processors, exporters, métricas) para reutilizar | Plugin, Inversão de controle |

Todos recebem eventos no formato do protocolo (`LogRecord`, `SpanRecord`, `MetricPoint`), dentro de um
`BellaEvent`:

```ts
type BellaEvent =
  | { kind: "log"; record: LogRecord }
  | { kind: "span"; record: SpanRecord }
  | { kind: "metric"; record: MetricPoint };
```

---

## 1. Exporter

### Do zero: a interface `Exporter`

O mínimo é `name` e `export()`. A Bella chama `setup()` uma vez, com as dependências injetadas
(diagnóstico, relógio, `fetch`), e `flush()`/`shutdown()` no encerramento.

```ts
import type { ExportBatch, Exporter } from "@bella-observability/core";

/** Escreve só os erros no stderr. */
export class StderrErrorsExporter implements Exporter {
  readonly name = "stderr-errors";

  export(batch: ExportBatch): void {
    for (const event of batch.events) {
      if (
        event.kind === "log" &&
        (event.record.level === "error" || event.record.level === "fatal")
      ) {
        process.stderr.write(`[${batch.resource.service}] ${event.record.message}\n`);
      }
    }
  }
}
```

### Com lotes e retry: herdando `BaseExporter` (Template Method)

`BaseExporter` já cuida de:

- buffer e envio por tamanho e por tempo;
- limite de fila (descarta os mais antigos);
- novas tentativas com espera crescente e aleatoriedade.

A subclasse implementa **só** `send()`.

```ts
import { BaseExporter, ExportError, type ExportBatch } from "@bella-observability/core";

/** Grava os logs numa tabela própria, em lotes de até 200. */
export class PostgresLogExporter extends BaseExporter {
  readonly name = "postgres-logs";

  constructor(private readonly pool: Pool) {
    super({ maxBatchSize: 200, flushIntervalMs: 2000, maxRetries: 5 });
  }

  protected async send(batch: ExportBatch): Promise<void> {
    const logs = batch.events.flatMap((e) => (e.kind === "log" ? [e.record] : []));
    if (logs.length === 0) return;
    try {
      await this.pool.query(
        "insert into app_logs (ts, level, message) select * from unnest($1::timestamptz[], $2::text[], $3::text[])",
        [logs.map((l) => l.timestamp), logs.map((l) => l.level), logs.map((l) => l.message)],
      );
    } catch (error) {
      // `true` = falha temporária: o BaseExporter tenta de novo. `false` = descarta o lote.
      throw new ExportError(`falha ao gravar: ${(error as Error).message}`, true);
    }
  }
}
```

Ganchos opcionais:

| Método                    | Padrão                                                      | Quando sobrescrever                                                                      |
| ------------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `shouldRetry(error)`      | `ExportError.retryable`, ou `true` para erros desconhecidos | Regras próprias de retry                                                                 |
| `onDropped(batch, error)` | Reporta ao `onError` / avisa no console                     | Avisos específicos (o `BellaViewerExporter` avisa uma única vez quando a key é recusada) |

### Reusando o `HttpExporter`

Para mandar a um endpoint HTTP com outro formato, basta herdar do `HttpExporter` e trocar o `serialize()`.
O lote, o retry e a divisão por tamanho continuam valendo. É assim que o `BellaViewerExporter` foi feito.

```ts
import { HttpExporter, type ExportBatch } from "@bella-observability/core";

export class WebhookExporter extends HttpExporter {
  constructor(url: string) {
    super({ url, name: "webhook" });
  }

  protected override serialize(batch: ExportBatch) {
    return { servico: batch.resource.service, total: batch.events.length, eventos: batch.events };
  }
}
```

### Registrando

```ts
createBella({ exporters: [consoleExporter(), new PostgresLogExporter(pool)] });
// ou depois, por exemplo dentro de um plugin:
bella.addExporter(new WebhookExporter("https://hooks.exemplo.com/bella"));
```

---

## 2. Processor

Um processor recebe cada evento e devolve o evento (igual ou alterado) ou `null` para descartá-lo. Eles
rodam em cadeia, na ordem em que foram registrados.

```ts
import type { Processor } from "@bella-observability/core";

/** Não envia spans do healthcheck. */
export const ignoreHealthcheck: Processor = {
  name: "ignore-healthcheck",
  process: (event) => (event.kind === "span" && event.record.name === "GET /health" ? null : event),
};

/** Acrescenta o ID do tenant (vindo de onde a sua app guarda o contexto) a todo log. */
export const tenant = (getTenant: () => string | undefined): Processor => ({
  name: "tenant",
  process: (event) => {
    const id = getTenant();
    if (!id || event.kind !== "log") return event;
    return {
      kind: "log",
      record: { ...event.record, attributes: { ...event.record.attributes, tenant: id } },
    };
  },
});
```

```ts
createBella({ processors: [redact(), ignoreHealthcheck, tenant(() => als.getStore()?.tenantId)] });
```

> **Regra de segurança:** se um processor lançar erro, o evento é **descartado**. Um `redact()` quebrado
> nunca deixa um evento passar sem ser mascarado.

---

## 3. Plugin

Um plugin agrupa uma extensão para ser reutilizada em vários projetos. O `setup()` recebe a Bella e pode
registrar processors e exporters, criar métricas, abrir spans... Se devolver uma função, ela é chamada no
`shutdown()`.

```ts
import type { BellaPlugin } from "@bella-observability/core";

/** Publica a memória do processo a cada 5 s. */
export const processMemory = (intervalMs = 5000): BellaPlugin => ({
  name: "process-memory",
  setup(bella) {
    const heap = bella.metrics.gauge("process_heap_bytes", { unit: "By" });
    const rss = bella.metrics.gauge("process_rss_bytes", { unit: "By" });
    const timer = setInterval(() => {
      const usage = process.memoryUsage();
      heap.set(usage.heapUsed);
      rss.set(usage.rss);
    }, intervalMs);
    timer.unref();
    return () => clearInterval(timer);
  },
});
```

```ts
createBella({ plugins: [processMemory()] });
// ou
bella.use(processMemory(10_000));
```

O `pgPlugin` da própria lib ([`packages/core/src/pg.ts`](../packages/core/src/pg.ts)) é um exemplo
completo: o `setup()` envolve o `query` do pool para criar um span por consulta e devolve a função que
restaura o original, chamada no `shutdown()`.

```ts
export function pgPlugin(pool: PgPoolLike, options: PgPluginOptions = {}): BellaPlugin {
  const { name = "pg", ...rest } = options;
  return { name, setup: (bella) => instrumentPg(pool, { ...rest, bella }) };
}
```

Um plugin com o mesmo `name` de outro já registrado é ignorado, com um aviso. Erros no `setup()` ou na
limpeza vão para o `onError`, sem derrubar a aplicação.

---

## 4. Testando a sua extensão

Use o `memoryExporter()` e desligue o que depende do ambiente:

```ts
import { createBella, memoryExporter } from "@bella-observability/core";

const memory = memoryExporter();
const bella = createBella({
  service: "teste",
  exporters: [memory],
  processors: [ignoreHealthcheck],
  configFile: false, // não lê bella.config.json
  env: {}, // ignora as variáveis BELLA_*
  global: false, // não vira a instância global
  flushOnExit: false,
});

bella.tracer.startSpan("GET /health").end();
expect(memory.spans).toHaveLength(0);
```

Para tempo e IDs previsíveis, injete `clock` e `idGenerator` (veja `packages/core/test/helpers.ts`).
