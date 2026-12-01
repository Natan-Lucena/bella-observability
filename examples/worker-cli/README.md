# Exemplo: loja-worker (linha de comando)

Um worker que processa uma fila fake de jobs; cada job cria um pedido na [loja-api](../express-api).
Mostra a lib **fora de um framework web**:

| Recurso da lib                                                            | Onde                           |
| ------------------------------------------------------------------------- | ------------------------------ |
| API funcional: `bella.trace("processar-job", ...)`                        | [`src/index.ts`](src/index.ts) |
| `instrumentFetch()`: o trace continua na loja-api (headers de propagação) | [`src/index.ts`](src/index.ts) |
| Métricas: gauge `fila_tamanho`, counter `jobs_processados` por status     | [`src/index.ts`](src/index.ts) |
| `shutdown()` no fim, para não perder eventos ao sair                      | [`src/index.ts`](src/index.ts) |

Dos jobs, a maioria cria o pedido, um esgota o estoque (409) e o último chama `/erro` (500), para
aparecerem os três desfechos no Viewer.

## Rodando

Com a loja-api no ar:

```bash
pnpm start                                    # API_URL=http://localhost:4000, JOBS=6
BELLA_API_KEY=bella_... BELLA_ENDPOINT=http://localhost:3333 pnpm start
```
