import { createHash, randomBytes } from "node:crypto";

import { API_KEY_PREFIX } from "@bella-observability/protocol/constants";

/** Quantos caracteres do começo da key ficam visíveis no painel (ex.: `bella_3f9aK2`). */
const VISIBLE_PREFIX_LENGTH = API_KEY_PREFIX.length + 6;

/** Uma API key recém-gerada. `key` só existe neste momento: o banco guarda só o hash. */
export interface GeneratedApiKey {
  key: string;
  prefix: string;
  hash: string;
}

/** Gera uma key `bella_` + 32 bytes aleatórios em base64url. */
export function generateApiKey(): GeneratedApiKey {
  const key = `${API_KEY_PREFIX}${randomBytes(32).toString("base64url")}`;
  return { key, prefix: key.slice(0, VISIBLE_PREFIX_LENGTH), hash: hashApiKey(key) };
}

/**
 * SHA-256 da key (Q24). Basta um hash rápido: a key já é aleatória e longa, então não há o que
 * adivinhar por força bruta (ao contrário de senhas).
 */
export function hashApiKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}

/** Extrai a key do header `Authorization: Bearer bella_...`; `undefined` se o formato não bater. */
export function parseBearerApiKey(header: string | undefined): string | undefined {
  const match = /^Bearer\s+(\S+)$/i.exec(header ?? "");
  const key = match?.[1];
  return key?.startsWith(API_KEY_PREFIX) ? key : undefined;
}
