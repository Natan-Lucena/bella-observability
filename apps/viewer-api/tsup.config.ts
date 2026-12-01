import { defineConfig } from "tsup";

/**
 * Empacota a API num único arquivo CommonJS para a função serverless da Vercel: dependências e
 * pacotes do monorepo (lidos pelo código-fonte) vão todos dentro, sem depender do node_modules.
 */
export default defineConfig({
  entry: { vercel: "src/vercel.ts" },
  format: ["cjs"],
  platform: "node",
  target: "node20",
  outDir: "dist",
  clean: true,
  sourcemap: true,
  noExternal: [/.*/],
  // Opcional no `pg` (binding nativo); nunca usado aqui.
  external: ["pg-native"],
  esbuildOptions(options) {
    options.conditions = ["@bella-observability/source"];
  },
});
