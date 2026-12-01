/** Onde o JWT do painel fica guardado (decisão Q27: localStorage). */
const TOKEN_KEY = "bella.token";

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // localStorage indisponível (modo privado): o login vale só nesta aba.
  }
}

/** Erro devolvido pela API no formato `{ error: { code, message } }`. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/** Chamado quando a API responde 401 numa rota autenticada (token vencido ou inválido). */
let onUnauthorized: () => void = () => {};
export function setUnauthorizedHandler(handler: () => void): void {
  onUnauthorized = handler;
}

/** `fetch` da API do Viewer: JSON, JWT no header e erros padronizados. */
export async function api<T>(
  path: string,
  init: RequestInit & { json?: unknown } = {},
): Promise<T> {
  const { json, headers, ...rest } = init;
  const token = getToken();
  const response = await fetch(path, {
    ...rest,
    headers: {
      ...(json !== undefined && { "content-type": "application/json" }),
      ...(token && { authorization: `Bearer ${token}` }),
      ...headers,
    },
    ...(json !== undefined && { body: JSON.stringify(json) }),
  });

  if (response.status === 204) return undefined as T;
  const body = (await response.json().catch(() => null)) as
    (T & { error?: { code: string; message: string } }) | null;

  if (!response.ok) {
    // Login e cadastro respondem 401 por senha errada: não é sessão vencida.
    const isLogin = path === "/api/auth/login" || path === "/api/auth/signup";
    if (response.status === 401 && token && !isLogin) {
      onUnauthorized();
    }
    throw new ApiError(
      response.status,
      body?.error?.code ?? "internal_error",
      body?.error?.message ?? `erro HTTP ${response.status}`,
    );
  }
  return body as T;
}

/** Monta uma query string ignorando valores vazios. */
export function qs(params: Record<string, string | number | undefined | null>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}
