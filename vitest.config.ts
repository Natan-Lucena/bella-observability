import { transform } from "esbuild";
import { defaultClientConditions, defaultServerConditions, type Plugin } from "vite";
import { defineConfig } from "vitest/config";

// Dentro do monorepo, os pacotes se importam pelo código-fonte (sem precisar de build).
const SOURCE_CONDITION = "@bella-observability/source";

/**
 * O transformador do Vite 8 (oxc) não converte os decorators padrão do TS 5. Arquivos com
 * decorators passam antes pelo esbuild, o mesmo compilador que o tsx e o tsup usam.
 */
const standardDecorators: Plugin = {
  name: "bella:standard-decorators",
  enforce: "pre",
  async transform(code, id) {
    if (!id.endsWith(".ts") || !/^\s*@\w+\(/m.test(code)) return null;
    const result = await transform(code, {
      loader: "ts",
      target: "es2022",
      sourcemap: true,
      sourcefile: id,
    });
    return { code: result.code, map: result.map };
  },
};

export default defineConfig({
  plugins: [standardDecorators],
  resolve: { conditions: [SOURCE_CONDITION, ...defaultClientConditions] },
  ssr: { resolve: { conditions: [SOURCE_CONDITION, ...defaultServerConditions] } },
  test: {
    include: ["packages/*/test/**/*.test.ts", "apps/*/test/**/*.test.ts"],
    passWithNoTests: true,
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary", "html"],
      include: ["packages/*/src/**/*.ts"],
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 80,
        statements: 80,
      },
    },
  },
});
