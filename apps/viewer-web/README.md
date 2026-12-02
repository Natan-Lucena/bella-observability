# Bella Viewer — front

Painel web do Bella Viewer: logs, traces, métricas e o mapa de serviços dos dados enviados pela
`@bella-observability/core`, com projetos compartilhados entre membros (owner ou viewer).
Visual no estilo Apple, seguindo o design descrito em [`docs/front-design.md`](../../docs/front-design.md).

## Rodando localmente

Com a [Viewer API](../viewer-api) no ar em `http://localhost:3333`:

```bash
cd apps/viewer-web
pnpm dev          # http://localhost:5173
```

O Vite repassa `/api` e `/v1` para a API (outro endereço: `VIEWER_API_URL=http://... pnpm dev`).
Para ter dados de exemplo, rode `pnpm demo` na raiz do monorepo e entre com
`demo@bella.local` / `bella-demo-123`.

## Estrutura

```
src/
  api/          cliente HTTP (JWT em localStorage), tipos e hooks do TanStack Query (polling de 5 s)
  auth.tsx      sessão: login, cadastro, logout, RequireAuth
  components/   barra lateral, seletor de projeto, modais, gráficos (SVG), peças de UI, ícones
  pages/        uma por tela: Auth, Projects, Dashboard, Logs, Traces, TraceDetail, ServiceMap, Metrics,
                Settings (keys e membros)
  lib/          formatação pt-BR, cores dos serviços, tema claro/escuro
  index.css     tokens e classes do design
```

## Comandos

```bash
pnpm build        # gera dist/ estático
pnpm typecheck
pnpm test         # Vitest + Testing Library (jsdom)
```
