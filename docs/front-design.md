# Guia de estilo do front — Bella Viewer

> O visual segue o do **bella-review-web** (https://github.com/Natan-Lucena/bella-review-web), que tem o
> mesmo mascote (a Bella dálmata). Tudo abaixo foi extraído do código dele (`src/index.css`,
> `src/components/*`) e dos screenshots em `docs/screenshots/`. `[decisão]`

**Legenda de origem**: `[bella-review-web]` copiado do projeto de referência · `[adaptação]` mapeamento
novo para conceitos de observabilidade · `[proposta]` sugestão

## 1. Princípios

| Princípio                      | Como aparece                                                                                                          | Origem               |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------- | -------------------- |
| **Tema único, escuro e suave** | Fundo grafite (não preto), texto quase branco, nada de cores saturadas                                                | `[bella-review-web]` |
| **Só tokens semânticos**       | Nenhum componente usa as cores cruas do Tailwind (`red-500`, `blue-600`…); sempre `bg-surface`, `text-ink-muted` etc. | `[bella-review-web]` |
| **Cards sem borda dura**       | Elevação por sombra suave + cantos bem arredondados                                                                   | `[bella-review-web]` |
| **Números grandes e finos**    | KPIs com `font-light`, ~30px, `tracking-tight`                                                                        | `[bella-review-web]` |
| **Acento único**               | Azul claro `#8ec5ff` para ação primária, aba ativa, links e foco                                                      | `[bella-review-web]` |
| **HTML semântico**             | Navegação = `<Link>`; ação = `<button>`; card clicável = `<button>` real, nunca `<div onClick>`                       | `[bella-review-web]` |

## 2. Stack

| Item        | Escolha                                                                                                                                                 | Origem                            |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| Base        | Vite + React 19 + TypeScript                                                                                                                            | `[bella-review-web]`              |
| Estilo      | **Tailwind v4** (`@tailwindcss/vite`), tokens no bloco `@theme` do `index.css`, **sem** `tailwind.config`                                               | `[bella-review-web]`              |
| Componentes | **Próprios**, no estilo shadcn/ui (como o bella-review-web faz): sem instalar o shadcn inteiro, só copiando a ideia quando útil (ex.: `ChartContainer`) | `[bella-review-web]` (ajusta Q26) |
| Gráficos    | Recharts, com o wrapper `ChartContainer` + `ChartTooltipContent` aplicando os tokens                                                                    | `[bella-review-web]`              |
| Dados       | TanStack Query (com `refetchInterval` para o polling)                                                                                                   | `[bella-review-web]`              |
| Rotas       | React Router 7                                                                                                                                          | `[bella-review-web]`              |
| Classes     | Helper `cn()` de 3 linhas (sem `clsx`/`tailwind-merge`)                                                                                                 | `[bella-review-web]`              |
| Testes      | Vitest + Testing Library + jsdom                                                                                                                        | `[bella-review-web]`              |
| Fontes      | **Geist** (300, 400, 500, 600) e **Geist Mono** (400, 500) via Google Fonts                                                                             | `[bella-review-web]`              |

## 3. Tokens (`src/index.css`)

```css
@import "tailwindcss";

@theme {
  /* Base — [bella-review-web] */
  --color-background: #1c1e22;
  --color-surface: #282b33;
  --color-surface-border: #33363f;
  --color-ink: #e8e9ec;
  --color-ink-muted: #9a9da5;
  --color-accent: #8ec5ff;
  --color-accent-ink: #14181f;

  /* Paleta de "gravidade" — [bella-review-web] (lá: severity) */
  --color-severity-critical: #e2867a;
  --color-severity-high: #e0a370;
  --color-severity-medium: #d8c179;
  --color-severity-low: #9aa3ad;

  /* Paleta de "estado" — [bella-review-web] (lá: status de execução) */
  --color-status-queued: #8b8f99;
  --color-status-processing: #7f9fc0;
  --color-status-completed: #8bb89a;
  --color-status-failed: #e2867a;

  /* Código / JSON de atributos — [bella-review-web] */
  --color-code-key: #b8b3e6;
  --color-code-punctuation: #6f737d;
  --color-code-string: #d6b48c;
  --color-code-text: #cfd2d8;

  --radius-DEFAULT: 14px;
  --radius-sm: 10px;
  --radius-lg: 18px;

  --font-sans: "Geist", ui-sans-serif, system-ui, sans-serif;
  --font-mono: "Geist Mono", ui-monospace, "SFMono-Regular", monospace;
}

body {
  background-color: var(--color-background);
  color: var(--color-ink);
  -webkit-font-smoothing: antialiased;
}
```

### 3.1 Mapeamento para observabilidade `[adaptação]`

As paletas do bella-review-web são reaproveitadas, sem criar cores novas:

| Conceito do Viewer       | Token                                                                                    | Tom do `Badge`        |
| ------------------------ | ---------------------------------------------------------------------------------------- | --------------------- |
| Log `fatal`              | `severity-critical`                                                                      | `danger`              |
| Log `error`              | `severity-critical`                                                                      | `danger`              |
| Log `warn`               | `severity-high`                                                                          | `warning`             |
| Log `info`               | `status-processing`                                                                      | `info`                |
| Log `debug`              | `severity-low`                                                                           | `neutral`             |
| Span `ok`                | `status-completed`                                                                       | `success`             |
| Span `error`             | `status-failed`                                                                          | `danger`              |
| Span `unset`             | `status-queued`                                                                          | `neutral`             |
| API key ativa / revogada | `status-completed` / `status-queued`                                                     | `success` / `neutral` |
| Barras do waterfall      | `accent` (span normal), `status-failed` (span com erro)                                  | —                     |
| Séries dos gráficos      | `accent`, `code-key`, `code-string`, `status-completed`, `severity-medium` (nessa ordem) | —                     |
| Atributos JSON           | `code-key` (chave), `code-string` (valor), `code-punctuation`                            | —                     |

## 4. Tipografia

| Uso                            | Classes                                                          | Origem               |
| ------------------------------ | ---------------------------------------------------------------- | -------------------- |
| Título de página               | `text-[22px] font-normal tracking-tight text-ink`                | `[bella-review-web]` |
| Rótulo de KPI / label de campo | `text-[13.5px] text-ink-muted`                                   | `[bella-review-web]` |
| Valor de KPI                   | `text-[30px] font-light tracking-tight text-ink`                 | `[bella-review-web]` |
| Corpo                          | `text-sm` / `text-[15px] leading-relaxed`                        | `[bella-review-web]` |
| Cabeçalho de tabela            | `text-xs font-medium uppercase tracking-[0.03em] text-ink-muted` | `[bella-review-web]` |
| IDs, timestamps, atributos     | `font-mono text-xs`                                              | `[adaptação]`        |

## 5. Componentes

Todos com a receita do bella-review-web; os marcados `[adaptação]` são novos, mas seguem as mesmas regras.

| Componente                                              | Receita                                                                                                                                                                                                                                                                                                             | Origem               |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| `Button`                                                | Variantes `primary` (`bg-accent text-accent-ink hover:brightness-110`) e `secondary` (`border border-surface-border hover:bg-surface`); `rounded`; tamanhos `sm`/`md`/`lg`; **desabilitado = cinza chapado** `bg-[#2f323b] text-[#6f737d]`, nunca opacidade; spinner no `loading`; vira `<Link>` quando recebe `to` | `[bella-review-web]` |
| `Card`                                                  | `rounded-lg bg-surface shadow-lg shadow-black/20`, padding `sm/md/lg`; `as="button"` para clicável                                                                                                                                                                                                                  | `[bella-review-web]` |
| `KpiCard`                                               | `Card` + rótulo + valor grande + `hint` opcional + tooltip                                                                                                                                                                                                                                                          | `[bella-review-web]` |
| `Badge`                                                 | Pílula `rounded-full px-2.5 py-0.5 text-xs font-medium`, fundo do token a 20% + texto no token; tons `neutral/success/warning/danger/info`                                                                                                                                                                          | `[bella-review-web]` |
| `Tabs` (área do projeto)                                | `border-b border-surface-border`; aba `border-b-2 px-1 py-2 text-sm font-medium`, ativa `border-accent text-ink`, inativa `text-ink-muted`; usa `NavLink`                                                                                                                                                           | `[bella-review-web]` |
| `PeriodSelector`                                        | Trilho `rounded-xl bg-background p-1`; opção `rounded-lg px-4 py-2 text-[13.5px]`, ativa `bg-surface text-ink`; `aria-pressed`                                                                                                                                                                                      | `[bella-review-web]` |
| `FormField` / `PasswordField`                           | Input `rounded-[12px] border border-surface-border bg-background px-[15px] py-[13px] text-[15px]`; erro com borda `#8a5c5c` e texto `severity-critical`; olho para mostrar a senha                                                                                                                                  | `[bella-review-web]` |
| `DataTable`                                             | Linhas como cards separados (`border-separate border-spacing-y-2.5`, linha `bg-surface`), clicável com `hover:brightness-110`                                                                                                                                                                                       | `[bella-review-web]` |
| `EmptyState`                                            | `rounded-[20px] bg-surface px-10 py-16 text-center shadow-lg shadow-black/25` + título 22px + texto + CTA                                                                                                                                                                                                           | `[bella-review-web]` |
| `Skeleton`                                              | `animate-pulse rounded bg-surface`                                                                                                                                                                                                                                                                                  | `[bella-review-web]` |
| `Breadcrumb`, `PageHeader`, `Tooltip`, `LoadMoreButton` | Iguais aos do bella-review-web                                                                                                                                                                                                                                                                                      | `[bella-review-web]` |
| `SecretRevealModal`                                     | Overlay `bg-black/60`, card `max-w-md rounded-lg bg-surface p-6`: usado para a **API key gerada** (exibida uma vez, botão copiar, aviso)                                                                                                                                                                            | `[bella-review-web]` |
| `CodeBlock`                                             | Janela com três "bolinhas" `bg-surface-border`, cabeçalho em mono: usado para o **snippet de configuração da lib**                                                                                                                                                                                                  | `[bella-review-web]` |
| `ChartContainer`                                        | Wrapper do Recharts que pinta eixos e grid com `ink-muted`/`surface-border` e remove o outline do SVG                                                                                                                                                                                                               | `[bella-review-web]` |
| `LogLevelBadge`, `SpanStatusBadge`                      | `Badge` com o mapeamento da seção 3.1                                                                                                                                                                                                                                                                               | `[adaptação]`        |
| `TraceWaterfall`                                        | Linhas com nome do span (indentado pela profundidade) + barra posicionada pelo início/duração; barra `rounded-full` em `accent`, ou `status-failed` se der erro; régua de tempo em `font-mono text-xs text-ink-muted`                                                                                               | `[adaptação]`        |
| `AttributesView`                                        | Pares chave/valor com as cores `code-*`                                                                                                                                                                                                                                                                             | `[adaptação]`        |
| `LiveIndicator`                                         | Ponto `status-completed` pulsando + "Atualizando a cada 5 s" em `text-xs text-ink-muted`                                                                                                                                                                                                                            | `[adaptação]`        |

## 6. Layout

| Elemento                         | Receita                                                                                                                                                  | Origem               |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| Header autenticado               | `sticky top-0 border-b border-surface-border bg-background/80 backdrop-blur`; logo da Bella + links ("Meus projetos")                                    | `[bella-review-web]` |
| Conteúdo                         | `mx-auto max-w-5xl px-6 py-8`                                                                                                                            | `[bella-review-web]` |
| Telas públicas (login, cadastro) | Logo + nome centralizados; `Card` largo ~448px com título "Entrar" e subtítulo "Bem-vinda de volta."; link "Não tem conta? Criar conta" em `text-accent` | `[bella-review-web]` |
| Área do projeto                  | Breadcrumb "Projetos / nome" + badge de estado à direita → abas → título da aba → conteúdo                                                               | `[bella-review-web]` |
| Grade de KPIs                    | 4 colunas em telas largas, `gap-4`                                                                                                                       | `[bella-review-web]` |
| Tela de logs (mais densa)        | Pode usar `max-w-6xl` para caber a tabela                                                                                                                | `[proposta]`         |

## 7. Mapa de telas `[adaptação]`

```
/login                      Entrar
/signup                     Criar conta
/projects                   Meus projetos (lista + estado vazio + "Novo projeto")
/projects/:id               Área do projeto
  ├── /                     Painel     (KPIs: logs, erros, traces, p95 + PeriodSelector 1h/24h/7d/30d)
  ├── /logs                 Logs       (filtro de nível, busca, LoadMore; clicar → trace)
  ├── /traces               Traces     (lista: nome raiz, serviço, duração, spans, status)
  ├── /traces/:traceId      Detalhe    (TraceWaterfall + logs correlacionados + AttributesView)
  ├── /metrics              Métricas   (um ChartContainer por métrica)
  └── /settings             Configurações (nome, API keys, snippet de configuração em CodeBlock)
```

## 8. Logo

A Bella desenhada do bella-review-web é reaproveitada no Viewer `[decisão]`. Os arquivos já estão no repo:

| Arquivo                    | Uso                                                                                                |
| -------------------------- | -------------------------------------------------------------------------------------------------- |
| `assets/bella-logo.png`    | Logo do header e das telas de login/cadastro (copiar para `apps/viewer-web/public/logo.png` no M6) |
| `assets/bella-favicon.png` | Favicon (copiar para `apps/viewer-web/public/favicon.png` no M6)                                   |

Como no projeto de referência, o logo é **decorativo**: `alt=""` e `aria-hidden="true"`.

> O front só é construído no **M6**, depois que a lib e a API estiverem completas (ver [`roadmap.md`](roadmap.md)).
