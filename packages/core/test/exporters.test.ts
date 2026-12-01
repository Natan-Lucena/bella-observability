import { IngestBatchSchema } from "@bella-observability/protocol";
import { describe, expect, it, vi } from "vitest";

import type { BellaEvent, ExportBatch } from "../src/index.js";
import {
  bellaViewerExporter,
  ConsoleExporter,
  consoleExporter,
  HttpExporter,
  httpExporter,
  memoryExporter,
} from "../src/index.js";
import { fakeFetch, jsonResponse, NOW, testBella } from "./helpers.js";

const resource = {
  service: "loja",
  environment: "dev",
  sdk: { name: "@bella-observability/core" as const, version: "0.0.0-dev" },
};
const TRACE = "4bf92f3577b34da6a3ce929d0e0e4736";

const logEvent: BellaEvent = {
  kind: "log",
  record: {
    timestamp: "2026-11-30T18:42:07.123Z",
    level: "warn",
    message: "estoque baixo",
    attributes: { sku: "A1", qtd: 2 },
    traceId: TRACE,
  },
};
const spanEvent: BellaEvent = {
  kind: "span",
  record: {
    traceId: TRACE,
    spanId: "00f067aa0ba902b7",
    name: "GET /produtos",
    kind: "server",
    startTime: "2026-11-30T18:42:07.100Z",
    endTime: "2026-11-30T18:42:07.180Z",
    status: { code: "ok" },
  },
};
const counterEvent: BellaEvent = {
  kind: "metric",
  record: {
    type: "counter",
    name: "pedidos",
    timestamp: "2026-11-30T18:42:10.000Z",
    value: 3,
    attributes: { canal: "web" },
  },
};
const histogramEvent: BellaEvent = {
  kind: "metric",
  record: {
    type: "histogram",
    name: "latencia",
    timestamp: "2026-11-30T18:42:10.000Z",
    count: 1,
    sum: 80,
    min: 80,
    max: 80,
    bounds: [100],
    bucketCounts: [1, 0],
  },
};
const batchOf = (...events: BellaEvent[]): ExportBatch => ({ resource, events });

describe("memoryExporter", () => {
  it("separa logs, spans e métricas e pode ser limpo", () => {
    const memory = memoryExporter();
    memory.export(batchOf(logEvent, spanEvent, counterEvent));
    expect(memory.logs).toHaveLength(1);
    expect(memory.spans).toHaveLength(1);
    expect(memory.metrics).toHaveLength(1);
    expect(memory.batches[0]?.resource).toBe(resource);
    memory.clear();
    expect(memory.events).toEqual([]);
  });
});

describe("consoleExporter", () => {
  const capture = (options: ConstructorParameters<typeof ConsoleExporter>[0] = {}) => {
    const lines: string[] = [];
    const exporter = consoleExporter({ colors: false, write: (l) => lines.push(l), ...options });
    return { exporter, lines };
  };

  it("formata logs, spans e métricas no modo pretty", () => {
    const { exporter, lines } = capture();
    exporter.export(batchOf(logEvent, spanEvent, counterEvent, histogramEvent));
    expect(lines).toEqual([
      "18:42:07.123 WARN  loja estoque baixo sku=A1 qtd=2 trace=4bf92f35",
      "18:42:07.180 SPAN  loja GET /produtos 80ms ok",
      "18:42:10.000 METRIC loja pedidos=3 canal=web",
      "18:42:10.000 METRIC loja latencia=count=1 sum=80",
    ]);
  });

  it("emite uma linha JSON por evento no modo json", () => {
    const { exporter, lines } = capture({ format: "json" });
    exporter.export(batchOf(logEvent));
    expect(JSON.parse(lines[0] ?? "")).toEqual({
      service: "loja",
      kind: "log",
      ...logEvent.record,
    });
  });

  it("usa cores ANSI quando pedido", () => {
    const { exporter, lines } = capture({ colors: true });
    exporter.export(batchOf(logEvent));
    expect(lines[0]).toContain("\x1b[33mWARN \x1b[0m");
  });

  it("escreve no stdout por padrão", () => {
    const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    new ConsoleExporter({ colors: false }).export(batchOf(logEvent));
    expect(write).toHaveBeenCalledWith(expect.stringMatching(/estoque baixo.*\n$/));
    write.mockRestore();
  });
});

describe("httpExporter", () => {
  const setup = (exporter: HttpExporter, fetch: typeof globalThis.fetch, onError = vi.fn()) => {
    testBella({ exporters: [exporter], fetch, onError });
    return onError;
  };

  it("faz POST JSON com headers e serialização customizados", async () => {
    const { fetch, calls } = fakeFetch(new Response(null, { status: 200 }));
    const exporter = httpExporter({
      url: "https://coletor.test/eventos",
      headers: { "x-token": "abc" },
      serialize: (batch) => ({ total: batch.events.length }),
    });
    setup(exporter, fetch);
    await exporter.export(batchOf(logEvent, spanEvent));

    expect(calls[0]?.url).toBe("https://coletor.test/eventos");
    expect(calls[0]?.init.method).toBe("POST");
    expect(calls[0]?.init.headers).toEqual({
      "content-type": "application/json",
      "x-token": "abc",
    });
    expect(calls[0]?.body).toEqual({ total: 2 });
  });

  it("envia o lote como está quando não há serialize", async () => {
    const { fetch, calls } = fakeFetch(new Response(null, { status: 204 }));
    const exporter = httpExporter({ url: "https://c.test" });
    setup(exporter, fetch);
    await exporter.export(batchOf(logEvent));
    expect(calls[0]?.body).toEqual(JSON.parse(JSON.stringify(batchOf(logEvent))));
  });

  it("não faz requisição para lote vazio", async () => {
    const { fetch, calls } = fakeFetch();
    const exporter = httpExporter({ url: "https://c.test" });
    setup(exporter, fetch);
    await exporter.export(batchOf());
    expect(calls).toHaveLength(0);
  });

  it("reporta falha de rede e status de erro sem lançar", async () => {
    const { fetch } = fakeFetch(new Error("ECONNREFUSED"), new Response(null, { status: 503 }));
    const exporter = httpExporter({ url: "https://c.test", name: "coletor" });
    const onError = setup(exporter, fetch);

    await exporter.export(batchOf(logEvent));
    await exporter.export(batchOf(logEvent));

    expect(onError).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ context: "exporter:coletor", message: "ECONNREFUSED" }),
    );
    expect(onError).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ message: "https://c.test respondeu HTTP 503" }),
    );
  });

  it("explica o erro quando usado fora de createBella()", async () => {
    await expect(httpExporter({ url: "https://c.test" }).export(batchOf(logEvent))).rejects.toThrow(
      /antes de ser registrado/,
    );
  });
});

describe("bellaViewerExporter", () => {
  const ENDPOINT = "https://viewer.test";

  const setup = (...responses: Array<Response | Error>) => {
    const { fetch, calls } = fakeFetch(...responses);
    const onError = vi.fn();
    const warnings: string[] = [];
    const warn = vi.spyOn(console, "warn").mockImplementation((l: string) => warnings.push(l));
    const exporter = bellaViewerExporter({ endpoint: ENDPOINT, apiKey: "bella_segredo" });
    testBella({ exporters: [exporter], fetch, onError });
    return { exporter, calls, onError, warnings, restore: () => warn.mockRestore() };
  };

  it("envia um IngestBatch válido pelo schema do protocolo para /v1/ingest", async () => {
    const { exporter, calls, restore } = setup();
    await exporter.export(batchOf(logEvent, spanEvent, counterEvent, histogramEvent));
    restore();

    expect(calls[0]?.url).toBe(`${ENDPOINT}/v1/ingest`);
    expect(calls[0]?.init.headers).toMatchObject({ authorization: "Bearer bella_segredo" });

    const parsed = IngestBatchSchema.parse(calls[0]?.body);
    expect(parsed.sentAt).toBe(NOW.toISOString());
    expect(parsed.resource).toEqual(resource);
    expect(parsed.logs).toHaveLength(1);
    expect(parsed.spans).toHaveLength(1);
    expect(parsed.metrics).toHaveLength(2);
  });

  it("omite listas vazias no lote", async () => {
    const { exporter, calls, restore } = setup();
    await exporter.export(batchOf(logEvent));
    restore();
    expect(calls[0]?.body).not.toHaveProperty("spans");
    expect(calls[0]?.body).not.toHaveProperty("metrics");
  });

  it("avisa uma única vez quando a API key é recusada", async () => {
    const unauthorized = jsonResponse(401, {
      error: { code: "unauthorized", message: "key revogada" },
    });
    const { exporter, warnings, restore } = setup(unauthorized);
    await exporter.export(batchOf(logEvent));
    await exporter.export(batchOf(logEvent));
    restore();
    expect(warnings).toEqual([expect.stringContaining("recusou a API key (key revogada)")]);
  });

  it("avisa com o código quando o lote é recusado", async () => {
    const invalid = jsonResponse(400, { error: { code: "invalid_payload", message: "level" } });
    const { exporter, warnings, restore } = setup(invalid);
    await exporter.export(batchOf(logEvent));
    restore();
    expect(warnings[0]).toContain("invalid_payload (HTTP 400): level");
  });

  it.each([
    ["sem corpo", new Response(null, { status: 502 })],
    ["corpo fora do protocolo", jsonResponse(500, { erro: "x" })],
    ["código desconhecido", jsonResponse(500, { error: { code: "teapot", message: "" } })],
  ])("cai no tratamento genérico com resposta %s", async (_, response) => {
    const { exporter, onError, restore } = setup(response);
    await exporter.export(batchOf(logEvent));
    restore();
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining("respondeu HTTP") }),
    );
  });

  it("aceita timeoutMs", () => {
    expect(bellaViewerExporter({ endpoint: ENDPOINT, apiKey: "k", timeoutMs: 500 })).toBeInstanceOf(
      HttpExporter,
    );
  });
});
