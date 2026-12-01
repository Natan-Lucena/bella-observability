import { describe, expect, it } from "vitest";

import {
  API_KEY_PREFIX,
  INGEST_ERROR_CODES,
  INGEST_PATH,
  LOG_LEVELS,
  MAX_BATCH_BYTES,
  PARENT_SPAN_ID_HEADER,
  PROTOCOL_VERSION,
  TRACE_ID_HEADER,
} from "../src/index.js";

describe("constantes do protocolo", () => {
  it("expõe a versão 1 do protocolo", () => {
    expect(PROTOCOL_VERSION).toBe(1);
  });

  it("usa uma rota de ingestão versionada", () => {
    expect(INGEST_PATH).toBe("/v1/ingest");
  });

  it("mantém o lote abaixo do limite de corpo da Vercel (~4,5 MB)", () => {
    expect(MAX_BATCH_BYTES).toBeLessThan(4.5 * 1024 * 1024);
  });

  it("ordena os níveis de log do menos para o mais grave", () => {
    expect(LOG_LEVELS).toEqual(["debug", "info", "warn", "error", "fatal"]);
  });

  it("não repete códigos de erro", () => {
    expect(new Set(INGEST_ERROR_CODES).size).toBe(INGEST_ERROR_CODES.length);
  });

  it("usa headers de propagação em minúsculas (HTTP/2 exige)", () => {
    for (const header of [TRACE_ID_HEADER, PARENT_SPAN_ID_HEADER]) {
      expect(header).toBe(header.toLowerCase());
    }
  });

  it("identifica as API keys pelo prefixo bella_", () => {
    expect(API_KEY_PREFIX).toBe("bella_");
  });
});
