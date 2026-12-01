import { describe, expect, it } from "vitest";

import { resolveConfig } from "../src/index.js";

const noFile = {
  readFile: () => {
    throw new Error("ENOENT");
  },
};
const file = (content: unknown) => ({
  readFile: () => (typeof content === "string" ? content : JSON.stringify(content)),
});

describe("resolveConfig", () => {
  it("usa padrões quando nada é informado", () => {
    const { config, warnings } = resolveConfig({ env: {} }, noFile);
    expect(config).toEqual({
      service: "unknown-service",
      version: undefined,
      environment: "development",
      apiKey: undefined,
      endpoint: undefined,
      debug: false,
    });
    expect(warnings).toEqual([expect.stringContaining("nenhum nome de serviço")]);
  });

  it("prioriza opções > env > arquivo (Q18)", () => {
    const io = file({ service: "do-arquivo", version: "3", environment: "staging", debug: false });
    const env = {
      BELLA_SERVICE: "do-env",
      BELLA_VERSION: "2",
      BELLA_ENVIRONMENT: "prod-env",
      BELLA_DEBUG: "true",
    };

    expect(resolveConfig({ env: {} }, io).config).toMatchObject({
      service: "do-arquivo",
      version: "3",
      environment: "staging",
      debug: false,
    });
    expect(resolveConfig({ env }, io).config).toMatchObject({
      service: "do-env",
      version: "2",
      environment: "prod-env",
      debug: true,
    });
    expect(
      resolveConfig({ env, service: "da-opcao", version: "1", environment: "x", debug: false }, io)
        .config,
    ).toMatchObject({ service: "da-opcao", version: "1", environment: "x", debug: false });
  });

  it("usa NODE_ENV quando não há ambiente da Bella", () => {
    expect(resolveConfig({ env: { NODE_ENV: "production" } }, noFile).config.environment).toBe(
      "production",
    );
  });

  it("lê API key e endpoint do ambiente", () => {
    const { config } = resolveConfig(
      { env: { BELLA_API_KEY: "bella_abc", BELLA_ENDPOINT: "https://viewer.test" } },
      noFile,
    );
    expect(config.apiKey).toBe("bella_abc");
    expect(config.endpoint).toBe("https://viewer.test");
  });

  it("ignora valores vazios ou só com espaços", () => {
    const { config } = resolveConfig({ service: "  ", env: { BELLA_SERVICE: "env" } }, noFile);
    expect(config.service).toBe("env");
  });

  it.each([
    ["1", true],
    ["yes", true],
    ["TRUE", true],
    ["0", false],
    ["false", false],
  ])("BELLA_DEBUG=%s vira %s", (value, expected) => {
    expect(resolveConfig({ env: { BELLA_DEBUG: value } }, noFile).config.debug).toBe(expected);
  });

  it("desliga o envio com endpoint inválido", () => {
    const { config, warnings } = resolveConfig(
      { service: "s", env: {}, endpoint: "ftp://x" },
      noFile,
    );
    expect(config.endpoint).toBeUndefined();
    expect(warnings[0]).toContain("endpoint inválido");
    expect(resolveConfig({ service: "s", env: {}, endpoint: "nada" }, noFile).config.endpoint).toBe(
      undefined,
    );
  });

  describe("arquivo de configuração", () => {
    it("é opcional: arquivo padrão ausente não gera aviso", () => {
      expect(resolveConfig({ service: "s", env: {} }, noFile).warnings).toEqual([]);
    });

    it("avisa quando o arquivo informado explicitamente não existe", () => {
      const { warnings } = resolveConfig(
        { service: "s", env: {}, configFile: "custom.json" },
        noFile,
      );
      expect(warnings[0]).toContain("não encontrado");
    });

    it("não lê nada com configFile: false", () => {
      const io = file({ service: "do-arquivo" });
      expect(resolveConfig({ env: {}, configFile: false }, io).config.service).toBe(
        "unknown-service",
      );
    });

    it("lê o arquivo do diretório informado em cwd", () => {
      let lido = "";
      resolveConfig(
        { service: "s", env: {}, cwd: "/projeto" },
        {
          readFile: (path) => {
            lido = path;
            return "{}";
          },
        },
      );
      expect(lido.replaceAll("\\", "/")).toMatch(/\/projeto\/bella\.config\.json$/);
    });

    it("recusa apiKey no arquivo (segredo versionado)", () => {
      const { config, warnings } = resolveConfig(
        { service: "s", env: {} },
        file({ apiKey: "bella_vazou" }),
      );
      expect(config.apiKey).toBeUndefined();
      expect(warnings[0]).toContain("BELLA_API_KEY");
    });

    it("avisa sobre chaves desconhecidas e valores com tipo errado", () => {
      const { config, warnings } = resolveConfig(
        { env: {} },
        file({ servico: "x", service: 1, debug: "sim" }),
      );
      expect(config.service).toBe("unknown-service");
      expect(warnings).toEqual(
        expect.arrayContaining([
          expect.stringContaining('chave desconhecida "servico"'),
          expect.stringContaining('valor inválido para "service"'),
          expect.stringContaining('valor inválido para "debug"'),
        ]),
      );
    });

    it.each([
      ["JSON inválido", "{ nao é json", "JSON inválido"],
      ["array", [], "deve conter um objeto"],
      ["null", "null", "deve conter um objeto"],
    ])("avisa com %s", (_, content, message) => {
      const { warnings } = resolveConfig({ service: "s", env: {} }, file(content));
      expect(warnings[0]).toContain(message);
    });
  });
});
