import { LogRecordSchema } from "@bella-observability/protocol";
import { describe, expect, it, vi } from "vitest";

import type { Exporter } from "../src/index.js";
import {
  BellaViewerExporter,
  ConsoleExporter,
  createBella,
  getBella,
  randomIdGenerator,
  SDK_VERSION,
} from "../src/index.js";
import { NOW, testBella } from "./helpers.js";

describe("createBella", () => {
  it("monta o resource com service, versão, ambiente e SDK", () => {
    const { bella } = testBella({ version: "1.2.3", environment: "prod" });
    expect(bella.resource).toEqual({
      service: "teste",
      version: "1.2.3",
      environment: "prod",
      sdk: { name: "@bella-observability/core", version: SDK_VERSION },
    });
  });

  it("registra a instância global por padrão e limpa no shutdown", async () => {
    const bella = createBella({ service: "global", configFile: false, env: {}, exporters: [] });
    expect(getBella()).toBe(bella);
    await bella.shutdown();
    expect(getBella()).toBeUndefined();
  });

  it("não registra como global com global: false", () => {
    const anterior = getBella();
    testBella();
    expect(getBella()).toBe(anterior);
  });

  describe("exporters padrão", () => {
    const names = (exporters: readonly Exporter[]) => exporters.map((e) => e.constructor);
    const build = (env: Record<string, string>) =>
      createBella({ configFile: false, global: false, env: { BELLA_SERVICE: "s", ...env } });
    const exportersOf = (bella: ReturnType<typeof build>) =>
      (bella as unknown as { exporters: Exporter[] }).exporters;

    it("console fora de produção", () => {
      expect(names(exportersOf(build({})))).toEqual([ConsoleExporter]);
    });

    it("console + Viewer com API key e endpoint", () => {
      const bella = build({ BELLA_API_KEY: "bella_x", BELLA_ENDPOINT: "https://v.test" });
      expect(names(exportersOf(bella))).toEqual([ConsoleExporter, BellaViewerExporter]);
    });

    it("só o Viewer em produção", () => {
      const bella = build({
        NODE_ENV: "production",
        BELLA_API_KEY: "bella_x",
        BELLA_ENDPOINT: "https://v.test",
      });
      expect(names(exportersOf(bella))).toEqual([BellaViewerExporter]);
    });

    it("avisa quando só metade da configuração do Viewer existe", () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      build({ BELLA_API_KEY: "bella_x" });
      expect(warn).toHaveBeenCalledWith(expect.stringContaining("BELLA_ENDPOINT juntos"));
      warn.mockRestore();
    });

    it("avisa quando não sobra nenhum exporter", () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      build({ NODE_ENV: "production" });
      expect(warn).toHaveBeenCalledWith(expect.stringContaining("nenhum exporter"));
      warn.mockRestore();
    });
  });

  it("mostra os avisos de configuração", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    createBella({ configFile: false, global: false, env: {}, exporters: [] });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("unknown-service"));
    warn.mockRestore();
  });

  it("usa os IDs aleatórios por padrão", () => {
    const { bella } = testBella({ idGenerator: undefined as never });
    expect(bella.ids).toBe(randomIdGenerator);
  });
});

describe("logger", () => {
  it.each(["debug", "info", "warn", "error", "fatal"] as const)("emite logs %s", (level) => {
    const { bella, memory } = testBella();
    bella.logger[level]("mensagem", { a: 1 });
    expect(memory.logs).toEqual([
      { timestamp: NOW.toISOString(), level, message: "mensagem", attributes: { a: 1 } },
    ]);
  });

  it("produz logs válidos pelo protocolo", () => {
    const { bella, memory } = testBella();
    bella.logger.error("falhou", { erro: new Error("x"), quando: new Date(0) });
    expect(LogRecordSchema.safeParse(memory.logs[0]).success).toBe(true);
  });

  it("omite attributes quando não há nenhum", () => {
    const { bella, memory } = testBella();
    bella.logger.info("sem atributos");
    expect(memory.logs[0]).not.toHaveProperty("attributes");
  });

  it("child acumula atributos e a chamada tem prioridade", () => {
    const { bella, memory } = testBella();
    const pedido = bella.logger.child({ pedidoId: 42, etapa: "inicio" });
    const pagamento = pedido.child({ gateway: "pix" });
    pagamento.info("pago", { etapa: "fim" });
    expect(memory.logs[0]?.attributes).toEqual({ pedidoId: 42, etapa: "fim", gateway: "pix" });
  });

  it("converte mensagens que não são texto (uso via JavaScript)", () => {
    const { bella, memory } = testBella();
    (bella.logger.info as (m: unknown) => void)(123);
    expect(memory.logs[0]?.message).toBe("123");
  });
});

describe("robustez (a lib nunca derruba a app)", () => {
  const quebrado = (onde: "export" | "setup" | "flush" | "shutdown"): Exporter => ({
    name: "quebrado",
    setup: () => {
      if (onde === "setup") throw new Error("setup");
    },
    export: () => {
      if (onde === "export") throw new Error("export");
    },
    flush: async () => {
      if (onde === "flush") throw new Error("flush");
    },
    shutdown: async () => {
      if (onde === "shutdown") throw new Error("shutdown");
    },
  });

  it.each(["export", "setup", "flush", "shutdown"] as const)(
    "um exporter que lança em %s não afeta a app nem os outros exporters",
    async (onde) => {
      const onError = vi.fn();
      const { bella, memory } = testBella({ onError });
      const exporters = [quebrado(onde), memory];
      const comQuebrado = createBella({
        service: "s",
        configFile: false,
        env: {},
        global: false,
        exporters,
        onError,
      });

      expect(() => comQuebrado.logger.info("oi")).not.toThrow();
      await expect(comQuebrado.shutdown()).resolves.toBeUndefined();
      expect(memory.logs).toHaveLength(1);
      expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: onde }));
      await bella.shutdown();
    },
  );

  it("captura promessas rejeitadas de exporters assíncronos", async () => {
    const onError = vi.fn();
    const { bella } = testBella({
      onError,
      exporters: [{ name: "async", export: () => Promise.reject(new Error("rejeitou")) }],
    });
    bella.logger.info("oi");
    await bella.flush();
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: "rejeitou" }));
  });
});

describe("flush e shutdown", () => {
  it("flush espera os envios assíncronos em andamento", async () => {
    let entregues = 0;
    const { bella } = testBella({
      exporters: [
        {
          name: "lento",
          export: () =>
            new Promise<void>((resolve) =>
              setTimeout(() => {
                entregues++;
                resolve();
              }, 5),
            ),
        },
      ],
    });
    bella.logger.info("1");
    bella.logger.info("2");
    expect(entregues).toBe(0);
    await bella.flush();
    expect(entregues).toBe(2);
  });

  it("chama flush e shutdown de cada exporter uma única vez", async () => {
    const exporter = { name: "x", export: vi.fn(), flush: vi.fn(), shutdown: vi.fn() };
    const { bella } = testBella({ exporters: [exporter] });
    await bella.shutdown();
    await bella.shutdown();
    expect(exporter.flush).toHaveBeenCalledTimes(1);
    expect(exporter.shutdown).toHaveBeenCalledTimes(1);
  });

  it("descarta eventos depois do shutdown, com um aviso", async () => {
    const lines: string[] = [];
    const warn = vi.spyOn(console, "warn").mockImplementation((line: string) => lines.push(line));
    const { bella, memory } = testBella();
    await bella.shutdown();
    bella.logger.info("tarde demais");
    bella.logger.info("de novo");
    expect(memory.logs).toEqual([]);
    expect(lines.filter((l) => l.includes("shutdown"))).toHaveLength(1);
    warn.mockRestore();
  });
});
