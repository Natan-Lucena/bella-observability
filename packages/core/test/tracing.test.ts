import { SpanRecordSchema } from "@bella-observability/protocol";
import { describe, expect, it } from "vitest";

import { testBella } from "./helpers.js";

describe("traces", () => {
  it("startSpan gera um span válido pelo protocolo, com eventos e exceção", () => {
    const { bella, memory } = testBella();
    const span = bella.tracer.startSpan("pagamento", { kind: "client", attributes: { valor: 10 } });
    span.addEvent("tentativa");
    span.recordException(new Error("cartão recusado"));
    span.end();
    span.setAttribute("ignorado", true); // depois do end

    expect(memory.spans).toHaveLength(1);
    expect(SpanRecordSchema.safeParse(memory.spans[0]).success).toBe(true);
    expect(memory.spans[0]).toMatchObject({
      status: { code: "error", message: "cartão recusado" },
      attributes: { valor: 10 },
    });
  });

  it("bella.trace liga spans filhos e logs ao span ativo, inclusive após await", async () => {
    const { bella, memory } = testBella();
    await bella.trace("req", async () => {
      await Promise.resolve();
      bella.logger.info("dentro");
      await bella.trace("db", async () => {});
    });
    const [db, req] = memory.spans;
    expect(db?.parentSpanId).toBe(req?.spanId);
    expect(memory.logs[0]).toMatchObject({ traceId: req?.traceId, spanId: req?.spanId });
    expect(req?.status.code).toBe("ok");
  });

  it("bella.trace marca erro e relança a exceção", async () => {
    const { bella, memory } = testBella();
    await expect(
      bella.trace("x", async () => {
        throw new Error("falhou");
      }),
    ).rejects.toThrow("falhou");
    expect(memory.spans[0]?.status).toEqual({ code: "error", message: "falhou" });
  });

  it("aceita um pai remoto (de outro serviço)", () => {
    const { bella, memory } = testBella();
    const remote = { traceId: "4bf92f3577b34da6a3ce929d0e0e4736", spanId: "00f067aa0ba902b7" };
    bella.tracer.startSpan("recebido", { parent: remote }).end();
    expect(memory.spans[0]).toMatchObject({ traceId: remote.traceId, parentSpanId: remote.spanId });
  });
});
