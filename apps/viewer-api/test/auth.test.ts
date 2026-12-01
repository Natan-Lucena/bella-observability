import { describe, expect, it } from "vitest";

import { generateApiKey, hashApiKey, parseBearerApiKey } from "../src/auth/api-key.js";
import { hashPassword, verifyPassword } from "../src/auth/password.js";

describe("API keys", () => {
  it("gera keys únicas com prefixo bella_ e hash SHA-256", () => {
    const a = generateApiKey();
    const b = generateApiKey();
    expect(a.key).toMatch(/^bella_[A-Za-z0-9_-]{43}$/);
    expect(a.key).not.toBe(b.key);
    expect(a.prefix).toBe(a.key.slice(0, 12));
    expect(a.hash).toBe(hashApiKey(a.key));
    expect(a.hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it.each([
    ["Bearer bella_abc", "bella_abc"],
    ["bearer   bella_abc", "bella_abc"],
    ["Bearer outra_abc", undefined],
    ["Basic bella_abc", undefined],
    ["bella_abc", undefined],
    ["", undefined],
    [undefined, undefined],
  ])("lê %j do header Authorization", (header, expected) => {
    expect(parseBearerApiKey(header)).toBe(expected);
  });
});

describe("senhas (scrypt)", () => {
  it("confere a senha certa e recusa a errada", async () => {
    const hash = await hashPassword("segredo-forte");
    expect(hash).toMatch(/^scrypt\$16384\$8\$1\$/);
    expect(await verifyPassword("segredo-forte", hash)).toBe(true);
    expect(await verifyPassword("segredo-fraco", hash)).toBe(false);
  });

  it("gera hashes diferentes para a mesma senha (salt)", async () => {
    expect(await hashPassword("x")).not.toBe(await hashPassword("x"));
  });

  it.each(["", "bcrypt$1$2$3$a$b", "scrypt$16384$8$1$sal", "scrypt$-1$8$1$c2Fs$aGFzaA=="])(
    "trata o hash malformado %j como senha errada",
    async (stored) => {
      expect(await verifyPassword("x", stored)).toBe(false);
    },
  );
});
