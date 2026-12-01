import { describe, expect, it, vi } from "vitest";

import { BellaError, ConsoleDiagnostics } from "../src/index.js";

describe("ConsoleDiagnostics", () => {
  it("avisa uma única vez por chave", () => {
    const lines: string[] = [];
    const diagnostics = new ConsoleDiagnostics({ write: (line) => lines.push(line) });
    diagnostics.warnOnce("k", "primeiro");
    diagnostics.warnOnce("k", "segundo");
    diagnostics.warnOnce("outra", "terceiro");
    expect(lines).toEqual(["[bella] primeiro", "[bella] terceiro"]);
  });

  it("mostra repetições e mensagens de debug só com debug: true", () => {
    const lines: string[] = [];
    const diagnostics = new ConsoleDiagnostics({ debug: true, write: (line) => lines.push(line) });
    diagnostics.warnOnce("k", "msg");
    diagnostics.warnOnce("k", "msg");
    diagnostics.debug("detalhe");
    expect(lines).toEqual(["[bella] msg", "[bella:debug] (repetido) msg", "[bella:debug] detalhe"]);

    const silent: string[] = [];
    new ConsoleDiagnostics({ write: (line) => silent.push(line) }).debug("detalhe");
    expect(silent).toEqual([]);
  });

  it("entrega erros ao onError como BellaError com contexto e causa", () => {
    const onError = vi.fn();
    const cause = new Error("rede caiu");
    new ConsoleDiagnostics({ onError }).error("exporter:http", cause);

    const received = onError.mock.calls[0]?.[0] as BellaError;
    expect(received).toBeInstanceOf(BellaError);
    expect(received.context).toBe("exporter:http");
    expect(received.message).toBe("rede caiu");
    expect(received.cause).toBe(cause);
  });

  it("repassa um BellaError sem embrulhar de novo", () => {
    const onError = vi.fn();
    const original = new BellaError("ctx", "msg");
    new ConsoleDiagnostics({ onError }).error("outro", original);
    expect(onError).toHaveBeenCalledWith(original);
  });

  it("sem onError, avisa uma vez por contexto", () => {
    const lines: string[] = [];
    const diagnostics = new ConsoleDiagnostics({ write: (line) => lines.push(line) });
    diagnostics.error("ctx", "texto");
    diagnostics.error("ctx", { code: 1 });
    diagnostics.error("ctx2", { code: 2 });
    expect(lines).toEqual(["[bella] ctx: texto", '[bella] ctx2: {"code":2}']);
  });

  it("descreve valores que nem JSON aceita", () => {
    const lines: string[] = [];
    new ConsoleDiagnostics({ write: (line) => lines.push(line) }).error("ctx", 10n);
    expect(lines).toEqual(["[bella] ctx: 10"]);
  });

  it("nunca lança, mesmo se o onError ou a saída falharem", () => {
    const quebrado = new ConsoleDiagnostics({
      onError: () => {
        throw new Error("callback quebrado");
      },
      write: () => {
        throw new Error("stdout fechado");
      },
    });
    expect(() => quebrado.error("ctx", new Error("x"))).not.toThrow();
    expect(() => quebrado.warnOnce("k", "x")).not.toThrow();
  });

  it("escreve com console.warn por padrão", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    new ConsoleDiagnostics().warnOnce("k", "padrão");
    expect(warn).toHaveBeenCalledWith("[bella] padrão");
    warn.mockRestore();
  });
});
