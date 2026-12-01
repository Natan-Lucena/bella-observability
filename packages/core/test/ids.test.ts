import { SpanIdSchema, TraceIdSchema } from "@bella-observability/protocol";
import { describe, expect, it } from "vitest";

import { randomIdGenerator, systemClock } from "../src/index.js";

describe("randomIdGenerator", () => {
  it("gera IDs válidos pelo protocolo e sem repetição", () => {
    const traces = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const traceId = randomIdGenerator.traceId();
      expect(TraceIdSchema.safeParse(traceId).success).toBe(true);
      expect(SpanIdSchema.safeParse(randomIdGenerator.spanId()).success).toBe(true);
      traces.add(traceId);
    }
    expect(traces.size).toBe(200);
  });
});

describe("systemClock", () => {
  it("devolve a hora atual", () => {
    const antes = Date.now();
    const agora = systemClock.now().getTime();
    expect(agora).toBeGreaterThanOrEqual(antes);
    expect(agora).toBeLessThanOrEqual(Date.now());
  });
});
