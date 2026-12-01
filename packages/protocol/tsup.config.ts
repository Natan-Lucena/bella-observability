import { defineConfig } from "tsup";

export default defineConfig({
  // `constants` é um subpath sem Zod: a lib usa em runtime sem carregar a validação.
  entry: ["src/index.ts", "src/constants.ts"],
  format: ["esm", "cjs"],
  dts: true,
  sourcemap: true,
  clean: true,
  target: "es2022",
});
