import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import * as constants from "../src/constants.js";
import * as main from "../src/index.js";

describe("subpath @bella-observability/protocol/constants", () => {
  it("não importa o Zod (a lib usa em runtime sem carregar a validação)", () => {
    const source = readFileSync(
      fileURLToPath(new URL("../src/constants.ts", import.meta.url)),
      "utf8",
    );
    expect(source).not.toMatch(/from\s+["']zod["']/);
    expect(source).not.toMatch(/^import /m);
  });

  it("toda constante do subpath também sai pelo ponto de entrada principal", () => {
    for (const [name, value] of Object.entries(constants)) {
      expect(main).toHaveProperty(name, value);
    }
  });
});
