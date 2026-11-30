# obskit

Biblioteca de observabilidade para TypeScript — Trabalho 2 de Reuso de Software (QXD0068, UFC Quixadá).

> Em construção: por enquanto só a estrutura base do monorepo.

## Estrutura

```
packages/
  core/        # núcleo da biblioteca (@obskit/core)
examples/      # apps que reutilizam a biblioteca
```

## Requisitos

- Node.js >= 20
- pnpm

## Comandos

```bash
pnpm install      # instala dependências
pnpm build        # gera dist/ (ESM + CJS + .d.ts) de cada pacote
pnpm typecheck    # checa tipos
pnpm test         # roda os testes (Vitest)
```
