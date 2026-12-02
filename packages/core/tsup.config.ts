import { readFileSync } from "node:fs";

import { defineConfig } from "tsup";

const { version } = JSON.parse(readFileSync("./package.json", "utf8")) as { version: string };

export default defineConfig({
  entry: ["src/index.ts", "src/express.ts", "src/pg.ts", "src/fastify.ts", "src/hono.ts"],
  format: ["esm", "cjs"],
  dts: true,
  sourcemap: true,
  clean: true,
  target: "es2022",
  // Versão do SDK enviada em `resource.sdk.version`.
  define: { __BELLA_SDK_VERSION__: JSON.stringify(version) },
});
