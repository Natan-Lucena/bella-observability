---
"@bella-observability/core": minor
---

`bellaMiddleware` ganha a opção `normalizeRoute`, ligada por padrão: segmentos numéricos e UUIDs viram `:id` no nome do span, no `http.route` e na métrica `http_server_duration_ms`. Resolve as rotas de `Router` montado em caminho com parâmetro (`/lojas/:lojaId`), que viravam uma rota por ID. Use `normalizeRoute: false` para o comportamento anterior ou passe uma função própria. A função `normalizeRoute` também é exportada pelo subpath `core/express`.
