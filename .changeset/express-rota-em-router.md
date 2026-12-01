---
"@bella-observability/core": patch
---

`bellaMiddleware`: a rota no span e na métrica `http_server_duration_ms` mantém o prefixo do `Router` também quando a requisição termina em erro (antes, `/api/auth/login` virava `/login`, porque o Express restaura o `baseUrl` ao sair do Router). Rota `/` de um Router montado em `/pedidos` agora sai como `/pedidos`, sem a barra final.
