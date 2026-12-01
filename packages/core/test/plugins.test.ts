import { describe, expect, it, vi } from "vitest";

import { createBella, memoryExporter } from "../src/index.js";
import { testBella } from "./helpers.js";

describe("plugins", () => {
  it("o plugin recebe a Bella, registra um exporter e é limpo no shutdown", async () => {
    const extra = memoryExporter();
    const teardown = vi.fn();
    const { bella } = testBella();
    bella.use({
      name: "meu-plugin",
      setup: (b) => {
        b.addExporter(extra);
        return teardown;
      },
    });
    bella.logger.info("oi");
    await bella.shutdown();
    expect(extra.logs).toHaveLength(1);
    expect(teardown).toHaveBeenCalledOnce();
  });

  it("falha no setup não derruba a app", () => {
    const onError = vi.fn();
    const { bella } = testBella({ onError });
    bella.use({
      name: "quebrado",
      setup: () => {
        throw new Error("setup");
      },
    });
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ context: "plugin:quebrado" }));
  });
});

describe("flushOnExit", () => {
  it("faz shutdown no beforeExit, enviando as métricas pendentes", async () => {
    const memory = memoryExporter();
    const bella = createBella({
      service: "s",
      configFile: false,
      env: {},
      global: false,
      metricsIntervalMs: 0,
      exporters: [memory],
    });
    bella.metrics.counter("jobs").add(3);
    process.emit("beforeExit", 0);
    await bella.shutdown();
    expect(memory.metrics).toHaveLength(1);
  });
});
