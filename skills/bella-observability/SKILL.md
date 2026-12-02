---
name: bella-observability
description: Instrumenta uma aplicação Node.js/TypeScript com a biblioteca @bella-observability/core (logs, métricas e traces) e envia os dados para o Bella Viewer. Use quando pedirem para "adicionar observabilidade", "colocar logs/métricas/traces", "instrumentar a aplicação" ou "usar a Bella" num projeto Node.js 20+, e para decidir onde cada sinal deve entrar no código.
---

# Bella-Observability: instrumentar uma aplicação

Você vai adicionar a biblioteca `@bella-observability/core` a uma aplicação existente. O objetivo é que, ao
final, cada requisição e cada operação importante apareçam no Bella Viewer como **traces**, com **logs** úteis
ligados a eles e **métricas** que mostrem a saúde do sistema, sem poluir o código e sem vazar dados sensíveis.

Trabalhe nesta ordem e **não pule etapas**: entender → instalar e configurar → instrumentação automática →
instrumentação manual (traces, logs, métricas) → verificar.

---

## 1. Entenda a aplicação antes de escrever código

Leia o projeto e responda, para você mesmo:

| Pergunta                                                                | Onde olhar                                                                            | Por que importa                                    |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Qual é o ponto de entrada de cada processo?                             | `package.json` (`main`, `scripts.start`), `src/index.ts`, `src/server.ts`, `api/*.ts` | O `createBella()` vai **lá**, uma vez por processo |
| Qual framework HTTP?                                                    | dependências: `express`, `fastify`, `hono`                                            | Define o adapter automático (seção 3)              |
| Usa Postgres com `pg`? (Drizzle, Kysely e SQL direto sobre `pg` contam) | dependência `pg`, criação de `new Pool(...)`                                          | Spans de banco de graça com o `pgPlugin`           |
| Chama outros serviços por HTTP?                                         | `fetch(`, `axios`, clientes de API                                                    | Propagação do trace entre serviços                 |
| Tem workers, filas, cron, scripts?                                      | `worker`, `queue`, `job`, `cron`, `scripts/`                                          | Traces e métricas manuais, e `shutdown()` no fim   |
| Roda em serverless (Vercel, Lambda)?                                    | `vercel.json`, `api/`, `serverless.yml`                                               | Precisa enviar os dados antes da função congelar   |
| Onde estão as regras de negócio?                                        | `services/`, `use-cases/`, `domain/`                                                  | É onde os traces e métricas manuais rendem mais    |

Requisitos: **Node.js 20+** e um ambiente com `AsyncLocalStorage` (Node, Bun, Deno com compatibilidade
Node). A lib **não** roda no navegador: não instrumente código de front-end com ela.

---

## 2. Instale e configure

```bash
npm install @bella-observability/core   # ou pnpm add / yarn add
```

Crie **uma única instância por processo**, no ponto de entrada, **antes** de importar ou montar o resto da
aplicação (rotas, pool do banco):

```ts
// src/observability.ts
import { createBella, redact } from "@bella-observability/core";

export const bella = createBella({
  service: "loja-api", // nome curto e estável do serviço (aparece no mapa e nos filtros)
  version: process.env.APP_VERSION, // opcional
  processors: [redact()], // SEMPRE: mascara senha, token, CPF, cartão, Authorization...
});
```

```ts
// src/index.ts — primeira linha
import "./observability.js";
```

**A API key nunca vai no código nem no Git.** Ela identifica o projeto no Viewer e vem do ambiente:

```bash
# .env (confira que o .env está no .gitignore)
BELLA_API_KEY=bella_...                               # gerada no Viewer: Configurações → API keys
BELLA_ENDPOINT=https://bella-observability.vercel.app # ou o endereço do seu Viewer
```

Carregue o `.env` com `node --env-file=.env ...` (Node 20+) ou com `import "dotenv/config"` antes do
`createBella()`. Em produção, cadastre as duas variáveis no painel da hospedagem. **Não peça a key ao
usuário para escrevê-la em arquivos versionados**; se ela ainda não existe, deixe o `.env.example` com o
nome das variáveis e avise o usuário.

Sem as variáveis, a lib funciona do mesmo jeito e imprime tudo no terminal. Com uma key inválida, ela avisa
uma vez e segue: **a lib nunca derruba a aplicação**, então não envolva as chamadas dela em `try/catch`.

Se o processo tiver vários serviços (monorepo), cada serviço tem o seu `service` e **pode usar a mesma key**:
eles aparecem no mesmo projeto, ligados pelo trace.

---

## 3. Instrumentação automática primeiro

Antes de escrever qualquer span à mão, ligue o que a lib já faz sozinha. Isso cobre a maior parte do valor.

### 3.1 Servidor HTTP (escolha o do framework)

```ts
// Express — o middleware ANTES das rotas, o error handler DEPOIS delas
import { bellaErrorHandler, bellaMiddleware } from "@bella-observability/core/express";
app.use(bellaMiddleware());
// ... rotas ...
app.use(bellaErrorHandler()); // antes do seu próprio handler de erro

// Fastify — registre antes das rotas
import { bellaFastify } from "@bella-observability/core/fastify";
await app.register(bellaFastify());

// Hono — antes das rotas
import { bellaMiddleware } from "@bella-observability/core/hono";
app.use(bellaMiddleware());
```

Cada requisição vira um span `server` com rota, status e duração, a métrica `http_server_duration_ms` e um
log por requisição. IDs na rota (`/pedidos/42`, UUIDs) já viram `:id`. Opções úteis: `ignorePaths` (padrão
`["/health"]`), `logRequests: false` se a aplicação já loga cada requisição.

**Consequência:** não crie span nem log manual que só repete "recebi a requisição X" — o adapter já faz.

### 3.2 Banco de dados (Postgres com `pg`)

```ts
import pg from "pg";
import { pgPlugin } from "@bella-observability/core/pg";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
bella.use(pgPlugin(pool)); // logo depois de criar o pool, antes da primeira consulta
```

Cada consulta vira um span filho da requisição (`SELECT produtos`), com o SQL em `db.statement` (os valores
dos parâmetros nunca são guardados). Funciona com Drizzle e Kysely, que usam o `pool` por baixo.

### 3.3 Chamadas para outros serviços

Troque o `fetch` das chamadas entre serviços pelo instrumentado: o trace continua do outro lado.

```ts
import { instrumentFetch } from "@bella-observability/core";
const http = instrumentFetch(); // mesma assinatura do fetch
await http(`${ESTOQUE_URL}/reservas`, { method: "POST", body });
```

Use-o num cliente HTTP central (um módulo `http-client.ts`), não espalhado. Para clientes que não usam
`fetch` (axios, filas), propague manualmente com `traceHeaders(span)`.

### 3.4 Serverless

Em funções serverless, o processo congela depois da resposta. Envie os dados antes: com Vercel, chame
`waitUntil(bella.flush())` (de `@vercel/functions`) no fim da requisição; em outras plataformas,
`await bella.flush()` antes de responder.

---

## 4. Onde colocar TRACES manuais

Um trace mostra **por onde uma operação passou e quanto tempo levou em cada etapa**. Depois do adapter, a
requisição já tem um span; você só acrescenta spans **filhos** onde eles explicam o tempo ou o erro.

**Crie um span quando** a operação:

- é uma **etapa de negócio com nome próprio** (`calcular-frete`, `reservar-estoque`, `aprovar-pagamento`);
- chama algo **externo ou lento** que não é instrumentado automaticamente (API de terceiros por SDK, fila,
  cache, arquivo, modelo de IA);
- é um **job** de worker, cron ou consumidor de fila (aí ela é a raiz do trace);
- tem **várias etapas** e alguém vai querer saber qual demorou.

**Não crie span** para funções puras e rápidas (formatar, validar um objeto, mapear DTO), getters, loops
internos por item (crie um span para o lote, não um por item) nem para o que o adapter e o `pgPlugin` já
cobrem.

```ts
// API funcional: abre, ativa e fecha o span. Exceção → span com status error e a exceção registrada.
const pedido = await bella.trace("criar-pedido", async (span) => {
  span.setAttributes({ "pedido.itens": itens.length, "pagamento.metodo": metodo });
  await bella.trace("reservar-estoque", () => estoque.reservar(itens));
  return repositorio.salvar(itens);
});
```

```ts
// Em classes (services), decorators do TypeScript 5 — SEM experimentalDecorators no tsconfig
import { Counted, Timed, Traced } from "@bella-observability/core";

class PedidoService {
  @Traced() // span "PedidoService.criar"
  @Timed("pedido_criacao_ms") // histogram da duração
  async criar(dto: PedidoDTO) {
    /* ... */
  }
}
```

Se o projeto usa `experimentalDecorators: true`, **não use os decorators**: use `bella.trace`.

**Boas práticas:**

- Nome do span: **verbo-objeto** curto e estável (`calcular-frete`), nunca com ID dentro (`pedido-42` ✗).
- IDs e detalhes vão em **atributos** (`span.setAttribute("pedido.id", id)`), com chaves em `ponto.caso`.
- Não capture exceções só para registrar: deixe-as subir de dentro do `bella.trace`, que marca o erro. Se você
  trata o erro e segue, registre com `span.recordException(error)`.
- Worker/script: envolva cada job num `bella.trace("job.nome", ...)` e chame `await bella.shutdown()` ao
  terminar (em servidores, no `SIGTERM`).

---

## 5. Onde colocar LOGS

Um log responde **"o que aconteceu?"**. Ele deve ser útil para quem está investigando um problema às 3 h da
manhã, sem precisar abrir o código.

| Nível   | Quando                                                                       | Exemplo                                   |
| ------- | ---------------------------------------------------------------------------- | ----------------------------------------- |
| `debug` | Detalhe para desenvolvimento; normalmente filtrado em produção               | `"cache miss"`                            |
| `info`  | **Evento de negócio** concluído ou mudança de estado relevante               | `"pedido criado"`, `"pagamento aprovado"` |
| `warn`  | Algo deu errado mas a aplicação contornou (fallback, retry, recusa esperada) | `"frete fora do ar: usando valor fixo"`   |
| `error` | Uma operação falhou e o usuário foi afetado                                  | `"pagamento falhou"`                      |
| `fatal` | O processo não consegue continuar                                            | `"sem conexão com o banco"`               |

**Coloque logs** em: eventos de negócio (criou, aprovou, cancelou), **decisões** do código (escolheu o
fallback, recusou por regra), integrações que falharam, e no início/fim de jobs.

**Não coloque logs** em: entrada e saída de toda função, dentro de loops quentes, para repetir o que o
adapter já loga (cada requisição) ou para registrar o mesmo erro em cada camada (logue uma vez, onde ele é
tratado).

```ts
// Mensagem fixa + dados em atributos (permite filtrar no painel). NUNCA interpole dados na mensagem.
bella.logger.info("pedido criado", { pedidoId: pedido.id, valor: pedido.total }); // ✓
bella.logger.info(`pedido ${pedido.id} criado com valor ${pedido.total}`); // ✗

// Erros: passe o objeto Error num atributo; vira erro.name, erro.message e erro.stack
bella.logger.error("pagamento falhou", { erro: error, pedidoId });

// Contexto fixo para várias linhas
const log = bella.logger.child({ pedidoId });
log.info("pagamento aprovado");
```

Logs escritos **dentro** de um span saem ligados ao trace automaticamente (mesmo depois de `await`).

**Substituindo `console.log`:** troque os `console.*` existentes pelo nível adequado, com a mensagem fixa e os
dados como atributos. Remova os que são só depuração.

**Dados sensíveis:** nunca logue senha, token, cartão, CPF, documento ou corpo inteiro de requisição. O
`redact()` mascara as chaves conhecidas, mas não confie nele para tudo: não envie o que não precisa.

---

## 6. Onde colocar MÉTRICAS

Uma métrica responde **"quanto/quantos?"** ao longo do tempo. É barata (agregada em memória) e é ela que vai
em gráficos e alertas.

| Tipo                         | Pergunta                                      | Exemplos                                                  | Uso                   |
| ---------------------------- | --------------------------------------------- | --------------------------------------------------------- | --------------------- |
| **counter** (só sobe)        | Quantas vezes aconteceu?                      | pedidos criados, pagamentos recusados, cache hits         | `.add(1, atributos?)` |
| **gauge** (sobe e desce)     | Quanto tem agora?                             | itens na fila, conexões abertas, carrinhos abertos        | `.set(valor)`         |
| **histogram** (distribuição) | Quanto demora/mede, no típico e no pior caso? | tempo de uma integração, valor do pedido, tamanho do lote | `.record(valor)`      |

```ts
bella.metrics.counter("pedidos_criados").add(1, { canal: "app" });
bella.metrics.gauge("fila_tamanho", { unit: "jobs" }).set(fila.length);
bella.metrics.histogram("pagamento_valor", { unit: "BRL" }).record(pedido.total);

// Medir a duração de qualquer função (sync ou async) num histogram, com status ok/error:
const resultado = await bella.time("consulta_frete_ms", () => frete.cotar(cep));
```

**Coloque métricas** para os resultados de negócio (criados, aprovados, recusados **por motivo**), filas e
estoques (gauge), e o tempo de integrações externas (histogram). A duração das requisições HTTP já vem do
adapter (`http_server_duration_ms`): não duplique.

**Regras:**

- Nome em `snake_case`, no plural para contagens, com a unidade no nome ou em `unit` (`_ms`, `_bytes`).
- **Atributos de baixa cardinalidade apenas**: status, método, motivo, canal, plano. **Nunca** IDs, e-mails,
  URLs completas ou valores livres como atributo de métrica — cada combinação vira uma série nova. IDs vão nos
  logs e spans.
- Crie o instrumento uma vez (no topo do módulo ou no construtor) e reutilize.

---

## 7. Extensões (só se o projeto precisar)

- **Processor próprio** (tratar ou descartar dados antes de sair): um objeto `{ name, process(event) }` que
  devolve o evento, uma cópia alterada ou `null` (descarta). Coloque-o depois do `redact()`. Processors
  prontos: `enrich({ ... })`, `filterLevel("info")`, `sample(0.1)`.
- **Exporter próprio** (mandar os dados para outro destino, como uma fila): estenda `BaseExporter` e
  implemente só `send(lote)`; lote, fila e retry vêm prontos. Lance `new ExportError(msg, true)` para pedir
  nova tentativa.
- **Testes** da aplicação: `createBella({ exporters: [memoryExporter()], configFile: false, global: false })`
  e confira `memory.logs`, `memory.spans`, `memory.metrics`.

---

## 8. Verifique antes de terminar

1. A aplicação compila (`tsc --noEmit` ou o `typecheck` do projeto) e os testes existentes passam.
2. Rode a aplicação **sem** as variáveis `BELLA_*`: os eventos aparecem no terminal. Faça uma requisição e
   confira o span da rota, os spans de banco e os logs ligados a ele.
3. Com `BELLA_API_KEY` e `BELLA_ENDPOINT`, os dados aparecem no Viewer em poucos segundos (Painel, Traces,
   Mapa). Uma key errada gera um único aviso `unauthorized` no terminal.
4. Revise o diff com este checklist:
   - [ ] Um `createBella()` por processo, no ponto de entrada, com `redact()`.
   - [ ] Nenhuma API key em código, JSON versionado ou exemplos; `.env` no `.gitignore`.
   - [ ] Adapter HTTP antes das rotas (e `bellaErrorHandler` depois, no Express).
   - [ ] `pgPlugin` logo após criar o pool, se houver `pg`.
   - [ ] `instrumentFetch` nas chamadas entre serviços.
   - [ ] Spans só em etapas de negócio, integrações e jobs; nomes estáveis, sem IDs.
   - [ ] Logs com mensagem fixa e dados em atributos; sem dados sensíveis; nada de log por requisição duplicado.
   - [ ] Métricas sem IDs nos atributos.
   - [ ] `shutdown()`/`flush()` em workers, scripts e serverless.

Ao final, resuma para o usuário o que foi instrumentado (rotas, banco, chamadas, spans, logs e métricas
novos) e o que ele precisa fazer: criar o projeto no Viewer, gerar a key e definir as duas variáveis.

---

Referência completa da API: https://natan-lucena.github.io/bella-observability/ ·
Guia da lib: https://github.com/Natan-Lucena/bella-observability/tree/main/packages/core
