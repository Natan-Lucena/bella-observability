import { describe, expect, it } from "vitest";

import {
  AttributesSchema,
  IsoTimestampSchema,
  ResourceSchema,
  SpanIdSchema,
  TraceIdSchema,
} from "../src/index.js";
import { resource, SPAN_ID, TRACE_ID } from "./fixtures.js";

describe("IsoTimestampSchema", () => {
  it.each(["2026-11-30T18:42:07.123Z", "2026-11-30T18:42:07Z"])("aceita %s", (value) => {
    expect(IsoTimestampSchema.safeParse(value).success).toBe(true);
  });

  it.each([
    ["epoch numérico", 1764528127123],
    ["data sem hora", "2026-11-30"],
    ["texto livre", "ontem"],
    ["fuso não-UTC", "2026-11-30T18:42:07-03:00"],
  ])("rejeita %s", (_, value) => {
    expect(IsoTimestampSchema.safeParse(value).success).toBe(false);
  });
});

describe("TraceIdSchema e SpanIdSchema", () => {
  it("aceitam IDs hexadecimais do tamanho certo", () => {
    expect(TraceIdSchema.safeParse(TRACE_ID).success).toBe(true);
    expect(SpanIdSchema.safeParse(SPAN_ID).success).toBe(true);
  });

  it.each([
    ["tamanho errado", TRACE_ID.slice(1)],
    ["maiúsculas", TRACE_ID.toUpperCase()],
    ["caractere não-hex", `${TRACE_ID.slice(1)}g`],
    ["todo zero", "0".repeat(32)],
  ])("traceId rejeita %s", (_, value) => {
    expect(TraceIdSchema.safeParse(value).success).toBe(false);
  });

  it("spanId rejeita todo zero e tamanho de traceId", () => {
    expect(SpanIdSchema.safeParse("0".repeat(16)).success).toBe(false);
    expect(SpanIdSchema.safeParse(TRACE_ID).success).toBe(false);
  });
});

describe("AttributesSchema", () => {
  it("aceita texto, número, booleano e nulo", () => {
    expect(AttributesSchema.safeParse({ a: "x", b: 1.5, c: false, d: null }).success).toBe(true);
  });

  it.each([
    ["objeto aninhado", { a: { b: 1 } }],
    ["array", { a: [1, 2] }],
    ["Infinity", { a: Infinity }],
    ["NaN", { a: Number.NaN }],
    ["chave vazia", { "": 1 }],
  ])("rejeita %s", (_, value) => {
    expect(AttributesSchema.safeParse(value).success).toBe(false);
  });
});

describe("ResourceSchema", () => {
  it("aceita um resource completo e um mínimo", () => {
    expect(ResourceSchema.safeParse(resource()).success).toBe(true);
    expect(
      ResourceSchema.safeParse({
        service: "x",
        sdk: { name: "@bella-observability/core", version: "1" },
      }).success,
    ).toBe(true);
  });

  it("exige o nome do serviço", () => {
    expect(ResourceSchema.safeParse(resource({ service: "" })).success).toBe(false);
  });

  it("só aceita o SDK oficial", () => {
    const outroSdk = { ...resource(), sdk: { name: "outro-sdk", version: "1" } };
    expect(ResourceSchema.safeParse(outroSdk).success).toBe(false);
  });
});
