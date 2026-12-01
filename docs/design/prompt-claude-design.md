# Prompt para o Claude Design — Bella Viewer

Cole a **Parte 1** sempre primeiro. Depois cole as telas da **Parte 2** (todas juntas ou uma por vez,
repetindo a Parte 1 em cada conversa nova).

---

## Parte 1 — Contexto e sistema de design

```
Crie o design de um web app chamado **Bella Viewer**, o painel de uma biblioteca de observabilidade para
TypeScript chamada Bella-Observability. Desenvolvedores instalam a biblioteca nas suas aplicações, e ela
envia logs, traces e métricas para o Bella Viewer, onde o usuário acompanha tudo em tempo quase real.

Mascote e identidade: a Bella, uma cadela dálmata. O logo é um desenho simples da Bella (vou anexar).
Use as manchas de dálmata só como detalhe sutil (por exemplo, no estado vazio), nunca como padrão de fundo.

Todos os textos da interface em português do Brasil.

## Estilo visual: inspirado na Apple (macOS Sonoma / iOS 17 / visionOS)
- Moderno, limpo, muito arredondado e com bastante respiro.
- Tipografia: SF Pro Display/Text (alternativa web: Inter). Títulos grandes e em peso semibold, corpo
  regular, números de métricas grandes com tabular-nums. IDs, timestamps e atributos em SF Mono.
- Cantos: 12px em botões e inputs, 20px em cards, 28px em modais e painéis grandes. Botões principais em
  formato pílula.
- Materiais translúcidos (efeito vidro com backdrop blur) na barra lateral, no header e nos modais.
- Sombras muito suaves e difusas; bordas finíssimas (1px, baixa opacidade) em vez de contornos fortes.
- Cor de destaque: azul do sistema Apple (#0A84FF no escuro, #007AFF no claro). Cores semânticas no
  estilo Apple: verde (#30D158), laranja (#FF9F0A), vermelho (#FF453A), amarelo (#FFD60A), cinzas do
  sistema.
- Dois temas, claro e escuro, com o mesmo layout. Mostre o tema escuro como principal.
- Controles no estilo Apple: segmented controls para trocar período e filtros, toggles, campos de busca
  arredondados com ícone de lupa, menus pop-over.
- Ícones lineares no estilo SF Symbols.
- Microinterações discretas: hover com leve elevação, transições suaves, skeletons com shimmer.

## Significado das cores (manter em todas as telas)
- Níveis de log: debug = cinza, info = azul, warn = laranja, error = vermelho, fatal = roxo/magenta.
  Mostrados como pílulas pequenas com fundo da cor em baixa opacidade e texto na cor.
- Status de span/trace: ok = verde, error = vermelho, unset = cinza.

## Estrutura do app
- Barra lateral translúcida à esquerda (estilo Finder/Configurações do macOS) com: logo + "Bella Viewer",
  seletor de projeto no topo (pop-over com a lista de projetos e "Novo projeto"), navegação do projeto
  (Painel, Logs, Traces, Métricas, Configurações) e, no rodapé, o e-mail do usuário com opção "Sair".
- Área de conteúdo com título grande da tela, subtítulo discreto e ações à direita.
- Indicador "ao vivo" nas telas de dados: um ponto verde pulsando + "Atualizando a cada 5 s".
- Responsivo: no celular, a barra lateral vira uma tab bar inferior.

## Dados de exemplo (use estes para os mocks parecerem reais)
- Usuário: ana@bella.dev
- Projetos: "loja-demo" (selecionado), "app-financeiro", "portfolio"
- Serviços do projeto: "loja-api" (API Express) e "loja-worker" (worker de fila)
- Logs: "pedido criado" (info, pedidoId=42, produtoId=1), "estoque insuficiente" (warn, produtoId=3,
  estoque=0), "falha simulada no servidor" (error, com stack trace), "POST /pedidos 201 57ms" (info),
  "job iniciado" (info, jobId=5)
- Traces: "processar-job" (loja-worker → loja-api, 6 spans, 60 ms, ok), "GET /erro" (2 spans, 3 ms, error),
  "POST /pedidos" (4 spans, 14 ms, ok)
- Métricas: pedidos_criados (counter), jobs_processados (counter, por status ok/recusado/falhou),
  fila_tamanho (gauge), http_server_duration_ms (histogram, p50/p95), pedido_criacao_ms (histogram)
- IDs de trace com 32 caracteres hexadecimais, mostrados abreviados (ex.: 4bf92f35…) com botão de copiar.
```

---

## Parte 2 — Telas

### 1. Entrar e Criar conta

```
Tela 1 — Entrar / Criar conta (duas variações da mesma tela).
Fundo com um gradiente escuro bem suave. No centro, um card de vidro (28px de raio) com o logo da Bella no
topo, título "Entrar" e subtítulo "Bem-vinda de volta.". Campos: E-mail e Senha (com botão de olho para
mostrar a senha). Botão pílula azul "Entrar" ocupando a largura. Abaixo, "Não tem conta? Criar conta".
Variação "Criar conta": título "Criar conta", subtítulo "Comece a observar suas aplicações em minutos.",
mesmos campos com dica "mínimo de 8 caracteres" e botão "Criar conta".
Mostre também: estado de carregando no botão, erro "E-mail ou senha incorretos" em um banner vermelho
suave, e erro de campo "Já existe uma conta com esse e-mail".
```

### 2. Meus projetos

```
Tela 2 — Meus projetos.
Lista de projetos em cards grandes e arredondados (grade de 2 a 3 colunas), cada um com: nome, data de
criação, um mini resumo das últimas 24 h (logs, erros, traces) e uma sparkline discreta. Botão pílula
"Novo projeto" no topo à direita.
Mostre também o estado vazio: ilustração simples da Bella, título "Nenhum projeto ainda", texto "Crie um
projeto para gerar sua API key e começar a enviar dados." e o botão "Criar primeiro projeto".
```

### 3. Novo projeto e API key

```
Tela 3 — Modal de novo projeto (sheet de vidro no estilo macOS, 28px de raio).
Passo 1: campo "Nome do projeto" e botões "Cancelar" e "Criar projeto".
Passo 2 (depois de criar): título "Projeto criado", um aviso em destaque laranja suave: "Copie sua API key
agora. Por segurança, ela não será exibida novamente.". A key em fonte mono dentro de um campo com botão
"Copiar" (mostre também o estado "Copiado!" com um check verde). Abaixo, um bloco de código com abas
"Variáveis de ambiente" e "Código":
  BELLA_API_KEY=bella_3f9aK2…
  BELLA_ENDPOINT=https://bella-viewer.vercel.app
e
  import { createBella } from "@bella-observability/core";
  const bella = createBella({ service: "minha-api" });
  bella.logger.info("olá, Bella!");
Botão "Concluir".
```

### 4. Painel do projeto

```
Tela 4 — Painel do projeto "loja-demo".
Título "Painel", indicador ao vivo, e um segmented control de período à direita: 1h · 24h · 7d · 30d.
Linha de 4 cards de métricas (KPI) com número grande: "Logs" (1.284), "Erros" (12, em vermelho, com
percentual), "Traces" (342), "Duração p95" (57 ms). Cada card com uma variação pequena vs. período anterior.
Abaixo, dois blocos lado a lado: "Erros recentes" (lista dos últimos logs error/fatal, com serviço e hora,
clicáveis) e "Traces mais lentos" (lista com nome, serviços e duração em barra horizontal).
Mostre também o estado de carregamento com skeletons.
```

### 5. Logs

```
Tela 5 — Logs.
Barra de filtros no topo: campo de busca arredondado ("Buscar nas mensagens"), filtro de nível como
pílulas selecionáveis (debug, info, warn, error, fatal, cada uma com a sua cor), filtro de serviço
(pop-over) e período. Indicador ao vivo.
Lista densa e legível, uma linha por log: hora (mono, com milissegundos), pílula de nível, serviço,
mensagem e atributos principais em chips cinzas (pedidoId=42). Logs ligados a um trace mostram um ícone
de link "Ver trace".
Ao clicar em um log, abre um painel lateral de vidro à direita com: mensagem completa, nível, horário
completo, serviço, ambiente, todos os atributos em lista chave/valor (mono, com cores para chave e valor),
stack trace formatado quando houver, e o botão "Abrir trace".
No fim da lista, botão "Carregar mais". Mostre também o estado vazio "Nenhum log encontrado com esses
filtros".
```

### 6. Traces

```
Tela 6 — Traces.
Filtros: segmented control "Todos · Com erro · Sem erro", filtro de serviço e período.
Lista de traces em linhas arredondadas: nome do span raiz, pílulas dos serviços envolvidos (loja-worker,
loja-api), quantidade de spans, duração (número + uma barrinha proporcional), pílula de status (ok/error) e
há quanto tempo aconteceu ("há 2 min"). Destaque sutil para traces que passam por mais de um serviço.
```

### 7. Detalhe do trace

```
Tela 7 — Detalhe do trace "processar-job".
Cabeçalho: nome, ID do trace abreviado com botão copiar, duração total, quantidade de spans, serviços e
status.
Componente principal: um waterfall (diagrama de cascata) no estilo das ferramentas de performance da
Apple (Instruments). À esquerda, a árvore de spans indentada pela hierarquia, com o serviço em pílula; à
direita, uma régua de tempo (0 ms … 60 ms) e uma barra arredondada por span, posicionada pelo início e
pela duração. Cada serviço tem uma cor; spans com erro ficam em vermelho. Hierarquia de exemplo:
  loja-worker  processar-job                 60 ms
  loja-worker    POST localhost:4000/pedidos 60 ms
  loja-api         POST /pedidos             57 ms
  loja-api           PedidoService.criar     57 ms
  loja-api             db.select             25 ms
  loja-api             db.update             30 ms
Ao clicar em um span, um painel lateral mostra: nome, tipo (server/client/internal), início, duração,
status, atributos (http.method, http.route, http.status_code...) e eventos (ex.: "exception" com a
mensagem e o stack).
Abaixo do waterfall, a seção "Logs deste trace" com os logs ligados, em ordem de tempo.
```

### 8. Métricas

```
Tela 8 — Métricas.
Segmented control de período (1h · 24h · 7d · 30d) e indicador ao vivo.
Grade de cards de gráfico (20px de raio), um por métrica, com nome, tipo (pílula counter/gauge/histogram),
unidade e o valor mais recente em destaque:
- counter (pedidos_criados): gráfico de barras arredondadas por intervalo
- gauge (fila_tamanho): gráfico de linha suave com área em gradiente
- histogram (http_server_duration_ms): duas linhas, p50 e p95, com legenda
Tooltip no estilo Apple ao passar o mouse (card de vidro com o horário e os valores).
Estado vazio: "Nenhuma métrica recebida ainda" com um exemplo de código de como criar um counter.
```

### 9. Configurações do projeto

```
Tela 9 — Configurações do projeto, em grupos arredondados no estilo do app Ajustes do macOS/iOS.
Grupo "Projeto": campo de nome com botão "Salvar".
Grupo "API keys": lista das keys mostrando só o prefixo (bella_3f9aK2…), data de criação e estado
(pílula verde "Ativa" ou cinza "Revogada"), com botão "Revogar" em vermelho em cada key ativa (com
confirmação em alerta no estilo Apple). Botão "Gerar nova key", que abre o mesmo modal de key exibida uma
única vez.
Grupo "Configurar a lib": o bloco de código com as variáveis de ambiente e o exemplo de uso.
Grupo "Zona de perigo": botão vermelho "Excluir projeto", com alerta de confirmação explicando que logs,
traces, métricas e keys serão apagados.
```
