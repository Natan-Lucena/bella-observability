# @bella-observability/core

Logs, métricas e traces para aplicações TypeScript/Node.js, com envio para o **Bella Viewer** (ou para
qualquer destino que você plugar). Parte do projeto [Bella-Observability](https://github.com/Natan-Lucena/bella-observability). 🐾

- **Uma linha para começar**: `createBella()` lê a configuração do ambiente e escolhe os destinos.
- **Traces com contexto automático**: logs emitidos dentro de um span saem ligados a ele, mesmo depois de `await`.
- **Extensível**: exporters, processors e plugins são interfaces públicas.
- **Nunca derruba a sua aplicação**: falhas internas são avisadas uma vez, nunca lançadas.

## Instalação

```bash
pnpm add @bella-observability/core
# ou: npm install @bella-observability/core
```

Requer Node.js 20 ou superior.

## Início rápido

```ts
import { createBella, redact } from "@bella-observability/core";

const bella = createBella({ service: "loja-api", processors: [redact()] });

bella.logger.info("servidor no ar", { porta: 3000 });

await bella.trace("criar-pedido", async (span) => {
  span.setAttribute("pedido.itens", 3);
  bella.logger.info("pedido criado", { pedidoId: 42 }); // ligado ao trace
  bella.metrics.counter("pedidos_criados").add();
});
```

Para enviar ao Bella Viewer, defina duas variáveis de ambiente (a key é gerada no painel):

```bash
BELLA_API_KEY=bella_...
BELLA_ENDPOINT=https://seu-viewer.vercel.app
```

Sem elas, os eventos aparecem formatados no terminal.

## Configuração

Prioridade: **opções do `createBella()` > variáveis de ambiente > `bella.config.json` > padrões**.

| Opção                           | Variável            | Padrão                                                     | Descrição                                               |
| ------------------------------- | ------------------- | ---------------------------------------------------------- | ------------------------------------------------------- |
| `service`                       | `BELLA_SERVICE`     | `"unknown-service"`                                        | Nome do serviço                                         |
| `version`                       | `BELLA_VERSION`     | —                                                          | Versão do serviço                                       |
| `environment`                   | `BELLA_ENVIRONMENT` | `NODE_ENV` ou `"development"`                              | Ambiente                                                |
| `apiKey`                        | `BELLA_API_KEY`     | —                                                          | API key do projeto no Viewer. **Nunca** no arquivo JSON |
| `endpoint`                      | `BELLA_ENDPOINT`    | —                                                          | URL do Bella Viewer                                     |
| `debug`                         | `BELLA_DEBUG`       | `false`                                                    | Mensagens detalhadas da própria lib                     |
| `exporters`                     | —                   | console fora de produção + Viewer se houver key e endpoint | Destinos dos eventos                                    |
| `processors`                    | —                   | `[]`                                                       | Transformações, em ordem, antes dos exporters           |
| `plugins`                       | —                   | `[]`                                                       | Plugins aplicados na criação                            |
| `onError`                       | —                   | aviso no console                                           | Recebe os erros internos da lib                         |
| `metricsIntervalMs`             | —                   | `10000`                                                    | Intervalo de envio das métricas agregadas               |
| `flushOnExit`                   | —                   | `true`                                                     | Chama `shutdown()` sozinha quando o Node vai terminar   |
| `host`                          | —                   | `os.hostname()`                                            | Identificação da máquina (`false` omite)                |
| `configFile`                    | —                   | `bella.config.json`                                        | Arquivo opcional; `false` desliga                       |
| `clock`, `idGenerator`, `fetch` | —                   | reais                                                      | Injeção de dependência, para testes                     |

Exemplo de `bella.config.json`:

```json
{ "service": "loja-api", "version": "1.2.0", "environment": "production" }
```

## Logs

```ts
bella.logger.debug("detalhe");
bella.logger.info("pedido criado", { pedidoId: 42 });
bella.logger.warn("estoque baixo", { sku: "A1", qtd: 2 });
bella.logger.error("pagamento falhou", { erro: error }); // Error vira erro.name, erro.message, erro.stack
bella.logger.fatal("sem conexão com o banco");

const log = bella.logger.child({ pedidoId: 42 }); // atributos fixos em todo log
log.info("pagamento aprovado");
```

Atributos aceitam qualquer valor: objetos são achatados em chaves com ponto (`{ user: { id: 1 } }` vira
`user.id`), datas viram ISO, e valores que não dá para serializar viram texto.

## Traces

```ts
// Abre, ativa e fecha o span sozinho (ok no sucesso; error, com a exceção registrada, na falha).
const pedido = await bella.trace("criar-pedido", async (span) => {
  span.setAttributes({ "pedido.itens": 3 });
  return repositorio.salvar(); // spans criados aqui dentro viram filhos
});

// Controle manual
const span = bella.tracer.startSpan("consulta", { kind: "client", attributes: { db: "pg" } });
try {
  await bella.tracer.withSpan(span, () => consultar());
} catch (error) {
  span.recordException(error);
  throw error;
} finally {
  span.end();
}
```

### Entre serviços

`instrumentFetch()` cria um span `client` e envia os headers `x-bella-trace-id` e `x-bella-parent-span-id`.
Do outro lado, o middleware Express continua o mesmo trace.

```ts
import { instrumentFetch } from "@bella-observability/core";

const http = instrumentFetch();
await http("http://loja-api/pedidos", { method: "POST", body });
```

## Métricas

```ts
bella.metrics.counter("pedidos_criados").add(1, { canal: "app" });
bella.metrics.gauge("fila_tamanho", { unit: "jobs" }).set(3);
bella.metrics.histogram("pagamento_ms", { unit: "ms" }).record(57);

// Mede a duração (síncrona ou assíncrona) num histogram, com status ok/error
const resultado = await bella.time("consulta_ms", () => db.query(sql));
```

Os valores são agregados em memória e enviados a cada `metricsIntervalMs` e no `flush()`.

## Decorators (TypeScript 5)

```ts
import { Counted, Timed, Traced } from "@bella-observability/core";

class PedidoService {
  @Traced() // span "PedidoService.criar"
  @Timed("pedido_criacao_ms") // histogram da duração
  @Counted("pedidos_tentados") // counter de chamadas
  async criar(dto: PedidoDTO) {
    /* ... */
  }
}
```

Usam a instância criada pelo `createBella()`; para outra, passe `{ bella }`. Sem Bella configurada, o
método roda normalmente. Use os decorators padrão do TS 5, **sem** `experimentalDecorators`.

## Express

```ts
import { bellaErrorHandler, bellaMiddleware } from "@bella-observability/core/express";

app.use(bellaMiddleware()); // span server por requisição, rota, status, duração e um log
// ...rotas...
app.use(bellaErrorHandler()); // registra a exceção no span e repassa o erro
```

O `express` (4 ou 5) é uma dependência opcional: só é preciso para este subpath.

Opções do `bellaMiddleware` (as mesmas dos adapters Fastify e Hono):

| Opção            | Padrão        | O que faz                                                          |
| ---------------- | ------------- | ------------------------------------------------------------------ |
| `bella`          | a global      | Instância a usar                                                   |
| `ignorePaths`    | `["/health"]` | Caminhos sem span                                                  |
| `logRequests`    | `true`        | Um log por requisição                                              |
| `normalizeRoute` | `true`        | Troca IDs da rota por `:id`; `false` desliga, uma função substitui |

A rota vai para o nome do span, para o atributo `http.route` e para a métrica `http_server_duration_ms`.
Quando um `Router` é montado num caminho com parâmetro, o Express só entrega o valor dele: sem a
normalização, `GET /lojas/7/pedidos/:id` e `GET /lojas/8/pedidos/:id` seriam rotas diferentes. Com ela
(padrão), segmentos só com dígitos ou com um UUID viram `:id`:

```ts
import { bellaMiddleware, normalizeRoute } from "@bella-observability/core/express";

app.use("/lojas/:lojaId", pedidosRouter); // GET /lojas/7/pedidos/42 → "GET /lojas/:id/pedidos/:id"

// Regra própria, reaproveitando a padrão (ex.: slugs de loja):
app.use(
  bellaMiddleware({
    normalizeRoute: (route) => normalizeRoute(route).replace(/^\/lojas\/[^/]+/, "/lojas/:loja"),
  }),
);
```

## Fastify

```ts
import Fastify from "fastify";
import { bellaFastify } from "@bella-observability/core/fastify";

const app = Fastify();
await app.register(bellaFastify()); // antes das rotas
```

O mesmo span, a mesma métrica e o mesmo log do Express. A rota inclui o `prefix` do `register`
(`/lojas/:lojaId/agendamentos`), e as exceções dos handlers vão para o span pelo hook `onError`. Os hooks
valem para a aplicação inteira, como num plugin feito com o `fastify-plugin`. O `fastify` (5) é uma
dependência opcional: só é preciso para este subpath.

## Hono

```ts
import { Hono } from "hono";
import { bellaMiddleware } from "@bella-observability/core/hono";

const app = new Hono();
app.use(bellaMiddleware()); // antes das rotas
```

O mesmo formato dos outros adapters, com a rota do `app.route()` (`/produtos/:produtoId/avaliacoes`) e as
exceções que o Hono entrega em `c.error`. O contexto usa o `AsyncLocalStorage` do Node: funciona no Node, no
Bun e no Deno com compatibilidade Node. O `hono` (4.8 ou superior) é uma dependência opcional.

## Postgres

```ts
import pg from "pg";
import { instrumentPg, pgPlugin } from "@bella-observability/core/pg";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
bella.use(pgPlugin(pool)); // como plugin: desfeito no bella.shutdown()
// ou: const desfazer = instrumentPg(pool);
```

Cada consulta vira um span `client` dentro do span ativo (o da requisição, por exemplo), com o nome do
comando e da tabela (`SELECT produtos`) e os atributos `db.system`, `db.operation`, `db.table` e
`db.statement`. Funciona com o Drizzle, o Kysely ou SQL direto, e com objetos compatíveis com o `pg` (como o
pg-mem).

| Opção                | Padrão   | O que faz                                                                 |
| -------------------- | -------- | ------------------------------------------------------------------------- |
| `bella`              | a global | Instância, ou função chamada a cada consulta (`undefined` = sem span)     |
| `captureStatement`   | `true`   | Guarda o SQL em `db.statement`                                            |
| `maxStatementLength` | `500`    | Corta o SQL maior que isso                                                |
| `name` (`pgPlugin`)  | `"pg"`   | Nome do plugin; mude para instrumentar mais de um pool na mesma instância |

Os valores dos parâmetros (`$1`, `$2`...) nunca são guardados, e o span passa pelos processors: com
`redact()`, CPFs e tokens escritos no SQL são mascarados. O `pg` (8) é uma dependência opcional: só é
preciso para este subpath.

## Processors

Rodam em ordem antes dos exporters. Se um processor lançar erro, o evento é descartado.

```ts
import { enrich, filterLevel, redact, sample } from "@bella-observability/core";

createBella({
  processors: [
    redact(), // mascara password, token, cpf, authorization... e CPFs e tokens Bearer em texto
    enrich({ regiao: "sa-east-1" }), // atributos fixos em todo evento
    filterLevel("info"), // descarta logs debug
    sample(0.1), // mantém 10% dos traces (decide pelo traceId)
  ],
});
```

## Exporters

| Exporter                                          | Uso                                                  |
| ------------------------------------------------- | ---------------------------------------------------- |
| `consoleExporter({ format: "pretty" \| "json" })` | Terminal                                             |
| `bellaViewerExporter({ endpoint, apiKey })`       | Bella Viewer (`POST /v1/ingest`)                     |
| `httpExporter({ url, headers, serialize })`       | Qualquer endpoint HTTP, em lotes                     |
| `memoryExporter()`                                | Testes: guarda tudo em `.logs`, `.spans`, `.metrics` |

`httpExporter` e `bellaViewerExporter` enviam em lotes e fazem novas tentativas com espera crescente em
falhas temporárias (rede, 429, 5xx). Para escrever o seu, veja o
[guia de extensão](https://github.com/Natan-Lucena/bella-observability/blob/main/docs/guia-extensao.md).

## Testando código que usa a Bella

```ts
import { createBella, memoryExporter } from "@bella-observability/core";

const memory = memoryExporter();
const bella = createBella({
  service: "teste",
  exporters: [memory],
  configFile: false,
  global: false,
});

bella.logger.info("oi");
expect(memory.logs[0]?.message).toBe("oi");
```

## Encerrando

Em servidores, chame `await bella.shutdown()` ao receber `SIGTERM`. Em scripts, o `flushOnExit` (ligado
por padrão) envia o que faltar quando o Node termina o trabalho.

## Licença

MIT
