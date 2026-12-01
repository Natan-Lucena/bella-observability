import { describe, expect, it } from "vitest";

import {
  INGEST_ERROR_CODES,
  INGEST_ERROR_RETRYABLE,
  INGEST_ERROR_STATUS,
  IngestAcceptedSchema,
  IngestBatchSchema,
  IngestErrorSchema,
  MAX_BATCH_BYTES,
} from "../src/index.js";
import { batch, log } from "./fixtures.js";

describe("IngestBatchSchema", () => {
  it("aceita um lote com logs, spans e métricas", () => {
    expect(IngestBatchSchema.safeParse(batch()).success).toBe(true);
  });

  it("aceita um lote só com logs", () => {
    const soLogs = { ...batch(), spans: undefined, metrics: undefined };
    expect(IngestBatchSchema.safeParse(soLogs).success).toBe(true);
  });

  it("sobrevive a uma ida e volta por JSON", () => {
    const viaJson: unknown = JSON.parse(JSON.stringify(batch()));
    expect(IngestBatchSchema.parse(viaJson)).toEqual(batch());
  });

  it("rejeita lote vazio", () => {
    expect(IngestBatchSchema.safeParse(batch({ logs: [], spans: [], metrics: [] })).success).toBe(
      false,
    );
    expect(
      IngestBatchSchema.safeParse({ ...batch(), logs: undefined, spans: undefined, metrics: [] })
        .success,
    ).toBe(false);
  });

  it("rejeita versão de protocolo diferente", () => {
    expect(IngestBatchSchema.safeParse({ ...batch(), protocolVersion: 2 }).success).toBe(false);
  });

  it("aponta o caminho do evento inválido dentro do lote", () => {
    const result = IngestBatchSchema.safeParse(
      batch({ logs: [log(), { ...log(), level: "nope" as "info" }] }),
    );
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path.slice(0, 3)).toEqual(["logs", 1, "level"]);
  });

  it("um lote típico fica muito abaixo do limite de bytes", () => {
    expect(JSON.stringify(batch()).length).toBeLessThan(MAX_BATCH_BYTES);
  });
});

describe("respostas da ingestão", () => {
  it("valida a resposta de sucesso", () => {
    expect(
      IngestAcceptedSchema.safeParse({ accepted: { logs: 1, spans: 0, metrics: 3 } }).success,
    ).toBe(true);
    expect(
      IngestAcceptedSchema.safeParse({ accepted: { logs: -1, spans: 0, metrics: 0 } }).success,
    ).toBe(false);
  });

  it("valida a resposta de erro", () => {
    expect(
      IngestErrorSchema.safeParse({ error: { code: "unauthorized", message: "key inválida" } })
        .success,
    ).toBe(true);
    expect(IngestErrorSchema.safeParse({ error: { code: "teapot", message: "" } }).success).toBe(
      false,
    );
  });

  it("todo código de erro tem status HTTP e regra de retry", () => {
    for (const code of INGEST_ERROR_CODES) {
      expect(INGEST_ERROR_STATUS[code]).toBeGreaterThanOrEqual(400);
      expect(typeof INGEST_ERROR_RETRYABLE[code]).toBe("boolean");
    }
  });

  it("só faz retry em erros temporários", () => {
    const comRetry = INGEST_ERROR_CODES.filter((code) => INGEST_ERROR_RETRYABLE[code]);
    expect(comRetry).toEqual(["rate_limited", "internal_error"]);
  });
});
