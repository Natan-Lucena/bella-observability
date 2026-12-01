import { describe, expect, it, vi } from "vitest";

import { enrich, filterLevel, redact, sample } from "../src/index.js";
import { testBella } from "./helpers.js";

describe("processors", () => {
  it("redact mascara chaves sensíveis (inclusive aninhadas) e CPF no texto", () => {
    const { bella, memory } = testBella({ processors: [redact()] });
    bella.logger.info("login do cpf 123.456.789-00", {
      user: { email: "a@b.com", password: "123" },
      token: "abc",
    });
    expect(memory.logs[0]).toMatchObject({
      message: "login do cpf [REDACTED]",
      attributes: { "user.email": "a@b.com", "user.password": "[REDACTED]", token: "[REDACTED]" },
    });
  });

  it("enrich adiciona atributos sem sobrescrever os do evento", () => {
    const { bella, memory } = testBella({ processors: [enrich({ regiao: "sa", a: 0 })] });
    bella.logger.info("x", { a: 1 });
    expect(memory.logs[0]?.attributes).toEqual({ regiao: "sa", a: 1 });
  });

  it("filterLevel descarta logs abaixo do nível; sample descarta traces", () => {
    const { bella, memory } = testBella({ processors: [filterLevel("warn"), sample(0)] });
    bella.logger.info("descartado");
    bella.logger.error("mantido");
    bella.trace("descartado", () => {});
    expect(memory.logs.map((l) => l.message)).toEqual(["mantido"]);
    expect(memory.spans).toEqual([]);
  });

  it("um processor que lança descarta o evento (não vaza dado sem processar)", () => {
    const onError = vi.fn();
    const quebrado = {
      name: "quebrado",
      process: () => {
        throw new Error("x");
      },
    };
    const { bella, memory } = testBella({ processors: [quebrado], onError });
    bella.logger.info("segredo");
    expect(memory.logs).toEqual([]);
    expect(onError).toHaveBeenCalled();
  });
});
