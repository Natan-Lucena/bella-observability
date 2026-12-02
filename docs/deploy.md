# Publicação e deploy (M7)

Passo a passo do que precisa de conta. O código já está preparado: workflow de release, `vercel.json`,
função serverless e migrations.

## 1. npm: publicar a lib

1. Em https://www.npmjs.com, crie a organização **`bella-observability`** (gratuita para pacotes públicos).
2. Em _Access Tokens → Generate New Token → Granular Access Token_:
   - permissão **Read and write** em _Packages and scopes_, limitada à org `bella-observability`;
   - copie o token.
3. No GitHub, em _Settings → Secrets and variables → Actions → New repository secret_:
   - nome **`NPM_TOKEN`**, valor = o token.
4. Ainda no GitHub, em _Settings → Actions → General → Workflow permissions_:
   - marque **Read and write permissions**;
   - marque **Allow GitHub Actions to create and approve pull requests** (o Changesets abre o PR de versão).

Como publicar uma versão:

1. Os changesets já existentes (`.changeset/*.md`) descrevem a `0.1.0`. A cada push na `main`, o workflow
   **Release** abre ou atualiza o PR **"chore: versionar pacotes"**, com o CHANGELOG e as versões novas.
2. Ao mergear esse PR, o workflow publica `@bella-observability/protocol` e `@bella-observability/core` no npm.
3. Para mudanças futuras: `pnpm changeset` antes de abrir o PR.

Conferir: `npm view @bella-observability/core` mostra a versão publicada.

## 2. Neon: banco de produção

1. Em https://neon.tech, crie um projeto **na mesma região das funções da Vercel** (veja "Região" na
   seção 3): banco e função em regiões diferentes custam uma viagem de ida e volta por consulta.
2. Copie a **connection string pooled** (o host tem `-pooler`), com `?sslmode=require` no final.
3. Rode as migrations a partir da sua máquina:

```bash
cd apps/viewer-api
DATABASE_URL="postgres://...-pooler.../neondb?sslmode=require" JWT_SECRET=qualquer-coisa-com-32-caracteres-ok pnpm db:migrate
```

(O `JWT_SECRET` aqui só satisfaz a validação do `.env`; a migration não o usa.)

## 3. Vercel: front e API no mesmo projeto

O repositório inteiro vira **um único projeto** na Vercel:

- **Front:** arquivos estáticos de `apps/viewer-web/dist`.
- **API:** a função serverless `api/index.js`, que é a Viewer API empacotada num arquivo só.
- **Rotas:** `/api/*`, `/v1/*` e `/health` vão para a função; o resto, para o front.
- **Cron:** uma vez por dia (04:00 UTC), chama `/api/cron/cleanup`, que apaga eventos com mais de 30 dias.

Por estarem no mesmo domínio, não há CORS. O endereço que o painel mostra para configurar a lib
(`BELLA_ENDPOINT`) já é o do próprio site.

Passos:

1. Em https://vercel.com, _Add New → Project_ e importe o repositório `bella-observability`.
2. **Root Directory**: deixe a raiz do repositório. O `vercel.json` já define install, build e saída.
3. Em _Environment Variables_:

| Variável            | Valor                                                                        |
| ------------------- | ---------------------------------------------------------------------------- |
| `DATABASE_URL`      | A connection string pooled do Neon                                           |
| `JWT_SECRET`        | Gere com `node -e "console.log(crypto.randomBytes(32).toString('hex'))"`     |
| `CRON_SECRET`       | Gere do mesmo jeito; a Vercel Cron o envia sozinha no header `Authorization` |
| `INGEST_RATE_LIMIT` | Opcional; padrão 600 requisições por minuto por projeto                      |
| `BELLA_API_KEY`     | Opcional: key de um projeto do próprio Viewer, para observar a API           |
| `BELLA_ENDPOINT`    | Opcional, junto com a key: a URL do próprio site (`https://...vercel.app`)   |

4. _Deploy_.

**Região:** sem `regions` no `vercel.json`, as funções rodam em `iad1` (Washington). Em produção, o banco
ficou em São Paulo (`sa-east-1`), e a observabilidade da própria API mostrou ~115 ms por consulta. Para juntar
os dois, adicione `"regions": ["gru1"]` ao `vercel.json` (ou crie o banco em `us-east-1`).

Conferir:

```bash
curl https://SEU-PROJETO.vercel.app/health           # {"status":"ok"}
```

Depois: abra o site, crie a conta, crie um projeto, copie a key e rode a demo apontando para produção:

```bash
VIEWER_URL=https://SEU-PROJETO.vercel.app pnpm demo
```

## 4. Depois do deploy

- Em _Settings → Pages_ do GitHub, escolha **GitHub Actions** como fonte, para publicar a referência da
  API (TypeDoc) gerada pelo workflow `docs.yml`.
- Para a Viewer API se observar, crie um projeto no próprio Viewer e cadastre `BELLA_API_KEY` e
  `BELLA_ENDPOINT` na Vercel (ver o [README da API](../apps/viewer-api/README.md#a-api-observada-pela-própria-bella)).

## Migrations que mudam o modelo em produção

O deploy da Vercel e a migration no Neon não acontecem no mesmo instante. Uma migration que **apaga ou
renomeia** algo que o código em produção usa vai em duas etapas (**expand/contract**):

1. **Expand:** acrescenta o novo (tabela, coluna) e copia os dados, sem apagar o antigo. Aplique no Neon
   **antes** do merge: o código antigo continua funcionando.
2. Faça o merge e espere o deploy de produção.
3. **Contract:** numa migration seguinte, copie o que o código antigo gravou no meio da troca e só então
   apague o antigo.

Foi assim no compartilhamento de projetos: a `0002` criou `project_members` mantendo `projects.user_id`, e a
`0003` apagou a coluna depois do deploy (#22, #23), sem o painel sair do ar.

## Estado atual (02/12/2026, entregue)

| Item                 | Onde                                                                  |
| -------------------- | --------------------------------------------------------------------- |
| Viewer (front + API) | https://bella-observability.vercel.app                                |
| Lib no npm           | https://www.npmjs.com/package/@bella-observability/core (`0.3.0`)     |
| Contrato no npm      | https://www.npmjs.com/package/@bella-observability/protocol (`0.1.0`) |
| Referência da API    | https://natan-lucena.github.io/bella-observability/                   |
| Banco                | Neon, `sa-east-1`, migrations até a `0003`                            |
