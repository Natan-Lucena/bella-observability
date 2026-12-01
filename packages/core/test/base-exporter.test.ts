import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  BaseExporter,
  type BaseExporterOptions,
  type ExportBatch,
  ExportError,
} from "../src/index.js";
import { batchOf, numberedLog } from "./events.js";
import { testBella } from "./helpers.js";

/** Exporter de teste: registra os lotes e falha conforme o roteiro. */
class Recorder extends BaseExporter {
  readonly name = "recorder";
  readonly sent: string[][] = [];
  readonly dropped: Array<{ size: number; error: unknown }> = [];
  failures: unknown[] = [];

  constructor(
    options: BaseExporterOptions = {},
    private readonly customDrop = false,
  ) {
    super(options);
  }

  protected send(batch: ExportBatch): void {
    const failure = this.failures.shift();
    if (failure) throw failure;
    this.sent.push(batch.events.map((e) => (e.kind === "log" ? e.record.message : e.kind)));
  }

  protected override onDropped(batch: ExportBatch, error: unknown): void {
    if (!this.customDrop) return super.onDropped(batch, error);
    this.dropped.push({ size: batch.events.length, error });
  }
}

const setup = (options: BaseExporterOptions = {}, customDrop = true) => {
  const exporter = new Recorder(options, customDrop);
  const onError = vi.fn();
  testBella({ exporters: [exporter], onError });
  return { exporter, onError };
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("BaseExporter (Template Method)", () => {
  it("envia na hora quando o lote enche", () => {
    const { exporter } = setup({ maxBatchSize: 2, flushIntervalMs: 0 });
    exporter.export(batchOf(numberedLog(1)));
    expect(exporter.sent).toEqual([]);
    exporter.export(batchOf(numberedLog(2), numberedLog(3)));
    expect(exporter.sent).toEqual([["log 1", "log 2"]]);
  });

  it("envia o que estiver no buffer a cada flushIntervalMs", async () => {
    const { exporter } = setup({ maxBatchSize: 100, flushIntervalMs: 1000 });
    exporter.export(batchOf(numberedLog(1)));
    await vi.advanceTimersByTimeAsync(999);
    expect(exporter.sent).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(exporter.sent).toEqual([["log 1"]]);
  });

  it("flush envia tudo, em lotes de maxBatchSize", async () => {
    const { exporter } = setup({ maxBatchSize: 2, flushIntervalMs: 0 });
    exporter.export(batchOf(numberedLog(1)));
    await exporter.flush();
    exporter.export(batchOf(numberedLog(2), numberedLog(3), numberedLog(4), numberedLog(5)));
    await exporter.flush();
    expect(exporter.sent).toEqual([["log 1"], ["log 2", "log 3"], ["log 4", "log 5"]]);
  });

  it("descarta os eventos mais antigos quando a fila enche, avisando uma vez", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const exporter = new Recorder({ maxBatchSize: 3, maxQueueSize: 3, flushIntervalMs: 0 });
    testBella({ exporters: [exporter] });
    exporter.export(batchOf(numberedLog(1), numberedLog(2)));
    exporter.export(batchOf(numberedLog(3), numberedLog(4), numberedLog(5)));
    await exporter.flush();
    expect(exporter.sent).toEqual([["log 3", "log 4", "log 5"]]);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it("faz retry com backoff exponencial em falhas temporárias", async () => {
    const { exporter } = setup({ flushIntervalMs: 0, retryBaseDelayMs: 100 });
    exporter.failures = [new ExportError("503", true), new ExportError("503", true)];
    exporter.export(batchOf(numberedLog(1)));
    const flushing = exporter.flush();

    // 1ª espera: entre 50 e 100ms; 2ª: entre 100 e 200ms (jitter de 50% a 100%).
    await vi.advanceTimersByTimeAsync(49);
    expect(exporter.sent).toEqual([]);
    await vi.advanceTimersByTimeAsync(51 + 200);
    await flushing;
    expect(exporter.sent).toEqual([["log 1"]]);
  });

  it("respeita o teto de espera entre tentativas", async () => {
    const { exporter } = setup({
      flushIntervalMs: 0,
      retryBaseDelayMs: 1000,
      maxRetryDelayMs: 1500,
      maxRetries: 5,
    });
    exporter.failures = Array.from({ length: 4 }, () => new ExportError("x", true));
    exporter.export(batchOf(numberedLog(1)));
    const flushing = exporter.flush();
    await vi.advanceTimersByTimeAsync(4 * 1500);
    await flushing;
    expect(exporter.sent).toEqual([["log 1"]]);
  });

  it("desiste depois de maxRetries", async () => {
    const { exporter } = setup({ flushIntervalMs: 0, maxRetries: 2 });
    exporter.failures = Array.from({ length: 5 }, () => new Error("fora do ar"));
    exporter.export(batchOf(numberedLog(1), numberedLog(2)));
    const flushing = exporter.flush();
    await vi.advanceTimersByTimeAsync(60_000);
    await flushing;
    expect(exporter.sent).toEqual([]);
    expect(exporter.failures).toHaveLength(2);
    expect(exporter.dropped).toEqual([{ size: 2, error: new Error("fora do ar") }]);
  });

  it("não faz retry em falhas definitivas", async () => {
    const { exporter } = setup({ flushIntervalMs: 0 });
    exporter.failures = [new ExportError("401", false), new ExportError("x", true)];
    exporter.export(batchOf(numberedLog(1)));
    await exporter.flush();
    expect(exporter.failures).toHaveLength(1);
    expect(exporter.dropped[0]?.error).toBeInstanceOf(ExportError);
  });

  it("por padrão, reporta o descarte ao onError com a contagem", async () => {
    const { exporter, onError } = setup({ flushIntervalMs: 0, maxRetries: 0 }, false);
    exporter.failures = [new ExportError("quebrou", false), "texto"];
    exporter.export(batchOf(numberedLog(1)));
    await exporter.flush();
    exporter.export(batchOf(numberedLog(2)));
    await exporter.flush();
    expect(onError).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ message: "1 evento(s) descartado(s): quebrou" }),
    );
    expect(onError).toHaveBeenNthCalledWith(2, expect.objectContaining({ message: "texto" }));
  });

  it("um onDropped que lança não derruba nada", async () => {
    class Quebrado extends Recorder {
      protected override onDropped(): void {
        throw new Error("onDropped quebrou");
      }
    }
    const exporter = new Quebrado({ flushIntervalMs: 0, maxRetries: 0 });
    const onError = vi.fn();
    testBella({ exporters: [exporter], onError });
    exporter.failures = [new ExportError("x", false)];
    exporter.export(batchOf(numberedLog(1)));
    await expect(exporter.flush()).resolves.toBeUndefined();
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: "onDropped quebrou" }));
  });

  it("shutdown envia o restante, para o timer e ignora eventos depois", async () => {
    const { exporter } = setup({ maxBatchSize: 100, flushIntervalMs: 1000 });
    exporter.export(batchOf(numberedLog(1)));
    await exporter.shutdown();
    exporter.export(batchOf(numberedLog(2)));
    await vi.advanceTimersByTimeAsync(5000);
    expect(exporter.sent).toEqual([["log 1"]]);
  });

  it("ignora lotes vazios e flush sem nada recebido", async () => {
    const { exporter } = setup({ flushIntervalMs: 0 });
    exporter.export(batchOf());
    await exporter.flush();
    expect(exporter.sent).toEqual([]);
  });
});
