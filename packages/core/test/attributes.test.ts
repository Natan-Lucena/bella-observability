import { describe, expect, it } from "vitest";

import { normalizeAttributes } from "../src/index.js";

describe("normalizeAttributes", () => {
  it("mantém valores simples", () => {
    expect(normalizeAttributes({ a: "x", b: 1, c: true, d: null })).toEqual({
      a: "x",
      b: 1,
      c: true,
      d: null,
    });
  });

  it("devolve undefined para entrada vazia ou ausente", () => {
    expect(normalizeAttributes(undefined)).toBeUndefined();
    expect(normalizeAttributes({})).toBeUndefined();
    expect(normalizeAttributes({ a: undefined })).toBeUndefined();
  });

  it("expande Error em name, message e stack", () => {
    const error = new TypeError("quebrou");
    expect(normalizeAttributes({ erro: error })).toEqual({
      "erro.name": "TypeError",
      "erro.message": "quebrou",
      "erro.stack": error.stack,
    });
  });

  it("omite o stack quando o Error não tem", () => {
    const error = new Error("sem stack");
    delete (error as { stack?: string }).stack;
    expect(normalizeAttributes({ e: error })).toEqual({
      "e.name": "Error",
      "e.message": "sem stack",
    });
  });

  it("converte tipos que o protocolo não aceita", () => {
    expect(
      normalizeAttributes({
        data: new Date("2026-11-30T00:00:00.000Z"),
        dataInvalida: new Date("x"),
        grande: 10n,
        simbolo: Symbol("s"),
        infinito: Infinity,
        nan: Number.NaN,
        objeto: { a: [1, 2] },
        array: [1, "b"],
      }),
    ).toEqual({
      data: "2026-11-30T00:00:00.000Z",
      dataInvalida: "Invalid Date",
      grande: "10",
      simbolo: "Symbol(s)",
      infinito: "Infinity",
      nan: "NaN",
      objeto: '{"a":[1,2]}',
      array: '[1,"b"]',
    });
  });

  it("descarta funções, undefined e chaves vazias", () => {
    expect(normalizeAttributes({ f: () => 1, u: undefined, "": 1, ok: 1 })).toEqual({ ok: 1 });
  });

  it("não lança com objetos circulares", () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(normalizeAttributes({ c: circular })).toEqual({ c: "[não serializável]" });
  });
});
