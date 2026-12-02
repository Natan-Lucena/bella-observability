# Guia de estilo do front — Bella Viewer

> **Fonte:** design gerado no Claude Design, estilo Apple (macOS Sonoma / iOS 17), a partir do prompt em
> [`design/prompt-claude-design.md`](design/prompt-claude-design.md). Canvas:
> https://claude.ai/artifact/4pHvTaCUxMuF52wZGbEZTr `[decisão]`
>
> Este guia substitui o anterior, que copiava o visual do bella-review-web.

**Legenda de origem**: `[design]` veio do canvas · `[adaptação]` ajuste feito na implementação

## 1. Princípios

| Princípio                             | Como aparece                                                                                                          | Origem                             |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| **Estilo Apple, muito arredondado**   | 12px em botões e campos, 16px em grupos, 20px em cards, 28px em modais e painéis; botões em pílula                    | `[design]`                         |
| **Vidro**                             | Barra lateral, painéis laterais, modais e tooltips com `backdrop-filter: blur(30px) saturate(180%)`                   | `[design]`                         |
| **Escuro por padrão, claro opcional** | Mesmo layout; tokens trocam com a classe `.light` no `<html>`. Segue o sistema, com botão de sol/lua na barra lateral | `[design]` + `[adaptação]` (botão) |
| **Só tokens**                         | Cores sempre por variável (`var(--accent)`), nunca as cores cruas do Tailwind                                         | `[design]`                         |
| **Bella em pixel art**                | Logo e favicon (`assets/bella-pixel.png`), num azulejo azul-claro `#D6E9FA`, com `image-rendering: pixelated`         | `[design]`                         |

## 2. Implementação

| Item     | Escolha                                                                                                                                                                                                     | Origem          |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| Base     | Vite 8 + React 19 + TypeScript                                                                                                                                                                              | `[adaptação]`   |
| Estilo   | Tailwind v4 só como base; o visual vem de `src/index.css`, com os tokens e as classes **portados literalmente** do CSS do design (`.card`, `.glass`, `.btn`, `.seg`, `.pill`, `.lrow`, `.trow`, `.wrow`...) | `[design]`      |
| Gráficos | **SVG próprio** (`components/Chart.tsx`), igual ao design: barras arredondadas empilhadas, linha suave com área em gradiente, tooltip de vidro. O Recharts saiu                                             | `[adaptação]`   |
| Dados    | TanStack Query, com polling de 5 s nas telas de dados (indicador "ao vivo")                                                                                                                                 | `[decisão]` V07 |
| Fontes   | Pilha da Apple (`-apple-system`, SF Pro) com Inter e JetBrains Mono do Google Fonts como alternativa                                                                                                        | `[design]`      |

## 3. Tokens principais (`src/index.css`)

| Token                                         | Escuro                                            | Claro                                         | Uso                      |
| --------------------------------------------- | ------------------------------------------------- | --------------------------------------------- | ------------------------ |
| `--bg`                                        | `#0B0B0E`                                         | `#F2F2F7`                                     | Fundo                    |
| `--card`                                      | `#1C1C21`                                         | `#FFFFFF`                                     | Cards e grupos           |
| `--glass-strong`                              | `rgba(40,40,47,.82)`                              | `rgba(255,255,255,.86)`                       | Modais, painéis laterais |
| `--text` / `--text2` / `--text3`              | `#F5F5F7` / 68% / 55%                             | `#1D1D1F` / 80% / 72%                         | Texto em 3 níveis        |
| `--accent`                                    | `#0A84FF`                                         | `#007AFF`                                     | Azul do sistema Apple    |
| `--green` · `--orange` · `--red` · `--purple` | `#30D158` · `#FF9F0A` · `#FF453A` · `#BF5AF2`     | `#34C759` · `#FF9500` · `#FF3B30` · `#AF52DE` | Semânticas               |
| `--svc-1` … `--svc-6`                         | índigo, ciano, amarelo, rosa, verde-água, laranja | versões escuras                               | Cor de cada serviço      |

## 4. Significado das cores

| Conceito                                          | Classe               | Cor                                                                                               |
| ------------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------- |
| Log `debug` · `info` · `warn` · `error` · `fatal` | `.lv-*`              | cinza · azul · laranja · vermelho · roxo                                                          |
| Status `ok` · `error` · `unset`                   | `.st-*`              | verde · vermelho · cinza                                                                          |
| Serviço                                           | `serviceColor(nome)` | Hash do nome na paleta `--svc-*`: o mesmo serviço tem a mesma cor em todas as telas `[adaptação]` |
| Tipo de métrica `counter` · `gauge` · `histogram` | pílula               | azul · verde · roxo                                                                               |
| Séries por status (`ok` · `recusado` · `falhou`)  | gráfico de barras    | verde · laranja · vermelho                                                                        |

## 5. Telas implementadas

| Rota                            | Tela (prancheta do design)                                                                                                                                                                                                                                     |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/login`, `/signup`             | 1 · Entrar / Criar conta (com carregando, erro de credenciais e erro de campo)                                                                                                                                                                                 |
| `/projects`                     | 2 · Meus projetos (cards com sparkline de 24 h; estado vazio com a Bella)                                                                                                                                                                                      |
| modal                           | 3 · Novo projeto → API key exibida uma vez + exemplo de configuração                                                                                                                                                                                           |
| `/projects/:id`                 | 4 · Painel (4 números com variação vs. período anterior, erros recentes, traces mais lentos)                                                                                                                                                                   |
| `/projects/:id/logs`            | 5 · Logs (busca, níveis, serviço, período, painel lateral com atributos e stack)                                                                                                                                                                               |
| `/projects/:id/traces`          | 6 · Traces (destaque para traces com mais de um serviço)                                                                                                                                                                                                       |
| `/projects/:id/traces/:traceId` | 7 · Detalhe do trace (cascata de spans, painel do span, logs do trace)                                                                                                                                                                                         |
| `/projects/:id/map`             | Mapa de serviços (M13, fora do design): grafo em SVG próprio, em camadas, com a cor de cada serviço, bancos em roxo, espessura pelo volume, aresta laranja (1% a 5% de erros) ou vermelha (5% ou mais), destaque ao passar o mouse; tabela das ligações abaixo |
| `/projects/:id/metrics`         | 8 · Métricas (barras, linha com área, p50/p95)                                                                                                                                                                                                                 |
| `/projects/:id/settings`        | 9 · Configurações (nome, keys, como configurar a lib, excluir projeto)                                                                                                                                                                                         |
| celular (< 768px)               | Barra lateral vira tab bar inferior                                                                                                                                                                                                                            |

## 6. Diferenças em relação ao design `[adaptação]`

- **Filtros de serviço e período** são `<select>` nativos com o visual de `.popbtn` (o design mostra pop-overs). Mais acessível e menos código.
- **Cores dos serviços** vêm de um hash do nome, em vez de índigo fixo para o worker e ciano para a API.
- **Uma métrica com um único ponto no período** aparece como um ponto isolado (não há como traçar uma linha).
- **A linha inteira do log é clicável**: no design, só o conteúdo do botão era, e os espaços entre colunas não respondiam ao clique.
