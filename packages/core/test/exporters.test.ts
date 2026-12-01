import { IngestBatchSchema } from "@bella-observability/protocol";
import { describe, expect, it, vi } from "vitest";

import {
  bellaViewerExporter,
  ConsoleExporter,
  consoleExporter,
  ExportError,
  type HttpExporter,
  httpExporter,
  memoryExporter,
} from "../src/index.js";
import { batchOf, counterEvent, histogramEvent, logEvent, resource, spanEvent } from "./events.js";
import { fakeFetch, jsonResponse, NOW, testBella } from "./helpers.js";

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
    const exporter = consoleExporter({
      colors: false,
      timeZone: "utc",
      write: (l) => lines.push(l),
      ...options,
    });
    testBella({ exporters: [exporter] });
    return { exporter, lines };
  };

  it("escreve na hora (sem esperar flush), no modo pretty", () => {
    const { exporter, lines } = capture();
    exporter.export(batchOf(logEvent, spanEvent, counterEvent, histogramEvent));
    expect(lines).toEqual([
      "18:42:07.123 WARN  loja estoque baixo sku=A1 qtd=2 trace=4bf92f35",
      "18:42:07.180 SPAN  loja GET /produtos 80ms ok trace=4bf92f35",
      "18:42:10.000 METRIC loja pedidos=3 canal=web",
      "18:42:10.000 METRIC loja latencia=count=1 sum=80",
    ]);
  });

  it("mostra o stack de erros em linhas separadas e indentadas", () => {
    const { exporter, lines } = capture();
    exporter.export(
      batchOf({
        kind: "log",
        record: {
          timestamp: "2026-11-30T18:42:07.123Z",
          level: "error",
          message: "falhou",
          attributes: { "erro.message": "x", "erro.stack": "Error: x\n    at f (a.ts:1:1)" },
        },
      }),
    );
    expect(lines[0]).toBe(
      "18:42:07.123 ERROR loja falhou erro.message=x\n    Error: x\n        at f (a.ts:1:1)",
    );
  });

  it("usa a hora local", () => {
    const { exporter, lines } = capture({ timeZone: "local" });
    exporter.export(batchOf(logEvent));
    const local = new Date("2026-11-30T18:42:07.123Z");
    const expected = [local.getHours(), local.getMinutes(), local.getSeconds()]
      .map((n) => String(n).padStart(2, "0"))
      .join(":");
    expect(lines[0]?.startsWith(`${expected}.123`)).toBe(true);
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

  it("usa cores ANSI quando pedido, com span de erro em vermelho", () => {
    const { exporter, lines } = capture({ colors: true });
    exporter.export(
      batchOf(logEvent, {
        ...spanEvent,
        record: { ...spanEvent.record, status: { code: "error" } },
      } as typeof spanEvent),
    );
    expect(lines[0]).toContain("\x1b[33mWARN \x1b[0m");
    expect(lines[1]).toContain("\x1b[31mSPAN \x1b[0m");
  });

  it("escreve no stdout por padrão", () => {
    const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const exporter = new ConsoleExporter({ colors: false });
    testBella({ exporters: [exporter] });
    exporter.export(batchOf(logEvent));
    expect(write).toHaveBeenCalledWith(expect.stringMatching(/estoque baixo.*\n$/));
    write.mockRestore();
  });
});

describe("httpExporter", () => {
  const setup = (exporter: HttpExporter, fetch: typeof globalThis.fetch) => {
    const onError = vi.fn();
    testBella({ exporters: [exporter], fetch, onError });
    return onError;
  };

  it("acumula e faz um POST JSON por lote no flush, com headers e serialize customizados", async () => {
    const { fetch, calls } = fakeFetch(new Response(null, { status: 200 }));
    const exporter = httpExporter({
      url: "https://coletor.test/eventos",
      headers: { "x-token": "abc" },
      serialize: (batch) => ({ total: batch.events.length }),
    });
    setup(exporter, fetch);
    exporter.export(batchOf(logEvent));
    exporter.export(batchOf(spanEvent));
    expect(calls).toHaveLength(0);

    await exporter.flush();
    expect(calls).toHaveLength(1);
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
    exporter.export(batchOf(logEvent));
    await exporter.flush();
    expect(calls[0]?.body).toEqual(JSON.parse(JSON.stringify(batchOf(logEvent))));
  });

  it("divide lotes acima de maxBatchBytes", async () => {
    const { fetch, calls } = fakeFetch(new Response(null, { status: 200 }));
    const one = JSON.stringify(batchOf(logEvent)).length;
    const exporter = httpExporter({ url: "https://c.test", maxBatchBytes: one + 50 });
    setup(exporter, fetch);
    exporter.export(batchOf(logEvent, logEvent, logEvent));
    await exporter.flush();
    expect(calls.map((c) => (c.body as { events: unknown[] }).events.length)).toEqual([1, 1, 1]);
  });

  it("descarta, sem retry, um evento que sozinho passa do limite", async () => {
    const { fetch, calls } = fakeFetch();
    const exporter = httpExporter({ url: "https://c.test", maxBatchBytes: 10 });
    const onError = setup(exporter, fetch);
    exporter.export(batchOf(logEvent));
    await exporter.flush();
    expect(calls).toHaveLength(0);
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining("passa do limite") }),
    );
  });

  it("faz retry em falha de rede e 5xx, e desiste em 4xx", async () => {
    vi.useFakeTimers();
    const { fetch, calls } = fakeFetch(
      new Error("ECONNREFUSED"),
      new Response(null, { status: 503 }),
      new Response(null, { status: 200 }),
      new Response(null, { status: 400 }),
    );
    const exporter = httpExporter({ url: "https://c.test", name: "coletor" });
    const onError = setup(exporter, fetch);

    exporter.export(batchOf(logEvent));
    const first = exporter.flush();
    await vi.advanceTimersByTimeAsync(60_000);
    await first;
    expect(calls).toHaveLength(3);
    expect(onError).not.toHaveBeenCalled();

    exporter.export(batchOf(logEvent));
    await exporter.flush();
    expect(calls).toHaveLength(4);
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({
        context: "exporter:coletor",
        message: "1 evento(s) descartado(s): https://c.test respondeu HTTP 400",
      }),
    );
    vi.useRealTimers();
  });

  it("funciona avulso, fora de createBella(), com fetch global e avisos no console", async () => {
    const { fetch, calls } = fakeFetch(new Response(null, { status: 500 }));
    const original = globalThis.fetch;
    globalThis.fetch = fetch;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const exporter = httpExporter({ url: "https://c.test", maxRetries: 0 });
    exporter.export(batchOf(logEvent));
    await exporter.flush();
    globalThis.fetch = original;
    expect(calls).toHaveLength(1);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("respondeu HTTP 500"));
    warn.mockRestore();
  });
});

describe("bellaViewerExporter", () => {
  const ENDPOINT = "https://viewer.test";

  const setup = (...responses: Array<Response | Error>) => {
    const { fetch, calls } = fakeFetch(...responses);
    const onError = vi.fn();
    const warnings: string[] = [];
    const warn = vi.spyOn(console, "warn").mockImplementation((l: string) => warnings.push(l));
    const exporter = bellaViewerExporter({
      endpoint: ENDPOINT,
      apiKey: "bella_segredo",
      maxRetries: 0,
    });
    testBella({ exporters: [exporter], fetch, onError });
    const send = async (...events: Parameters<typeof batchOf>) => {
      exporter.export(batchOf(...events));
      await exporter.flush();
    };
    return { send, calls, onError, warnings, restore: () => warn.mockRestore() };
  };

  it("envia um IngestBatch válido pelo schema do protocolo para /v1/ingest", async () => {
    const { send, calls, restore } = setup();
    await send(logEvent, spanEvent, counterEvent, histogramEvent);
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
    const { send, calls, restore } = setup();
    await send(logEvent);
    restore();
    expect(calls[0]?.body).not.toHaveProperty("spans");
    expect(calls[0]?.body).not.toHaveProperty("metrics");
  });

  it("avisa uma única vez quando a API key é recusada", async () => {
    const unauthorized = jsonResponse(401, {
      error: { code: "unauthorized", message: "key revogada" },
    });
    const { send, warnings, restore } = setup(unauthorized);
    await send(logEvent);
    await send(logEvent);
    restore();
    expect(warnings).toEqual([expect.stringContaining("recusou a API key (key revogada)")]);
  });

  it("avisa com o código quando o lote é recusado", async () => {
    const invalid = jsonResponse(400, { error: { code: "invalid_payload", message: "level" } });
    const { send, warnings, restore } = setup(invalid);
    await send(logEvent);
    restore();
    expect(warnings[0]).toContain("invalid_payload (HTTP 400): level");
  });

  it.each([
    ["sem corpo", new Response(null, { status: 502 })],
    ["corpo fora do protocolo", jsonResponse(500, { erro: "x" })],
    ["código desconhecido", jsonResponse(500, { error: { code: "teapot", message: "" } })],
  ])("cai no tratamento genérico com resposta %s", async (_, response) => {
    const { send, onError, restore } = setup(response);
    await send(logEvent);
    restore();
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining("respondeu HTTP") }),
    );
  });

  it("decide o retry pela tabela do protocolo", async () => {
    vi.useFakeTimers();
    const { fetch, calls } = fakeFetch(
      jsonResponse(429, { error: { code: "rate_limited", message: "calma" } }),
      jsonResponse(400, { error: { code: "unsupported_version", message: "v2" } }),
    );
    const exporter = bellaViewerExporter({ endpoint: ENDPOINT, apiKey: "bella_x" });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    testBella({ exporters: [exporter], fetch });

    exporter.export(batchOf(logEvent));
    const flushing = exporter.flush();
    await vi.advanceTimersByTimeAsync(60_000);
    await flushing;
    expect(calls).toHaveLength(2);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("unsupported_version"));
    warn.mockRestore();
    vi.useRealTimers();
  });

  it("ExportError guarda status e código", () => {
    const error = new ExportError("x", false, 401, "unauthorized");
    expect([error.name, error.retryable, error.status, error.code]).toEqual([
      "ExportError",
      false,
      401,
      "unauthorized",
    ]);
  });
});
