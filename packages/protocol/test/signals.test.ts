import { describe, expect, it } from "vitest";

import { LOG_LEVELS, LogRecordSchema, MetricPointSchema, SpanRecordSchema } from "../src/index.js";
import { counter, gauge, histogram, log, span, SPAN_ID } from "./fixtures.js";

describe("LogRecordSchema", () => {
  it("aceita um log completo", () => {
    expect(LogRecordSchema.safeParse(log()).success).toBe(true);
  });

  it("aceita um log fora de trace (sem traceId nem spanId)", () => {
    const { traceId: _t, spanId: _s, ...semTrace } = log();
    expect(LogRecordSchema.safeParse(semTrace).success).toBe(true);
  });

  it.each(LOG_LEVELS)("aceita o nível %s", (level) => {
    expect(LogRecordSchema.safeParse(log({ level })).success).toBe(true);
  });

  it("rejeita nível desconhecido", () => {
    expect(LogRecordSchema.safeParse({ ...log(), level: "trace" }).success).toBe(false);
  });

  it("rejeita spanId sem traceId", () => {
    const { traceId: _t, ...semTraceId } = log();
    const result = LogRecordSchema.safeParse(semTraceId);
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["spanId"]);
  });
});

describe("SpanRecordSchema", () => {
  it("aceita um span completo", () => {
    expect(SpanRecordSchema.safeParse(span()).success).toBe(true);
  });

  it("aceita um span raiz (sem parentSpanId) com duração zero", () => {
    const { parentSpanId: _p, ...raiz } = span({
      startTime: "2026-11-30T18:42:07.100Z",
      endTime: "2026-11-30T18:42:07.100Z",
    });
    expect(SpanRecordSchema.safeParse(raiz).success).toBe(true);
  });

  it("rejeita endTime antes de startTime", () => {
    const result = SpanRecordSchema.safeParse(
      span({ startTime: "2026-11-30T18:42:08.000Z", endTime: "2026-11-30T18:42:07.000Z" }),
    );
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["endTime"]);
  });

  it("rejeita span que é pai de si mesmo", () => {
    const result = SpanRecordSchema.safeParse(span({ spanId: SPAN_ID, parentSpanId: SPAN_ID }));
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(["parentSpanId"]);
  });

  it("rejeita kind e status desconhecidos", () => {
    expect(SpanRecordSchema.safeParse({ ...span(), kind: "producer" }).success).toBe(false);
    expect(SpanRecordSchema.safeParse({ ...span(), status: { code: "fail" } }).success).toBe(false);
  });
});

describe("MetricPointSchema", () => {
  it("aceita counter, gauge e histogram", () => {
    for (const point of [counter(), gauge(), histogram()]) {
      expect(MetricPointSchema.safeParse(point).success).toBe(true);
    }
  });

  it("rejeita tipo desconhecido", () => {
    expect(MetricPointSchema.safeParse({ ...counter(), type: "summary" }).success).toBe(false);
  });

  it("rejeita counter negativo, mas aceita gauge negativo", () => {
    expect(MetricPointSchema.safeParse(counter({ value: -1 })).success).toBe(false);
    expect(MetricPointSchema.safeParse(gauge({ value: -1 })).success).toBe(true);
  });

  it("aceita histogram vazio", () => {
    const vazio = histogram({ count: 0, sum: 0, min: 0, max: 0, bucketCounts: [0, 0, 0] });
    expect(MetricPointSchema.safeParse(vazio).success).toBe(true);
  });

  it.each([
    ["bucketCounts com tamanho errado", { bucketCounts: [2, 2] }, "bucketCounts"],
    ["bounds fora de ordem", { bounds: [50, 10] }, "bounds"],
    ["bounds repetidos", { bounds: [10, 10] }, "bounds"],
    ["soma dos buckets diferente de count", { count: 5 }, "count"],
    ["min maior que max", { min: 90, max: 80 }, "min"],
    ["count fracionário", { count: 1.5 }, "count"],
  ])("rejeita histogram com %s", (_, overrides, path) => {
    const result = MetricPointSchema.safeParse(histogram(overrides));
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path[0])).toContain(path);
  });
});
