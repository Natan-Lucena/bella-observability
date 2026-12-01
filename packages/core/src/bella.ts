import { hostname } from "node:os";

import type { LogRecord, Resource, SpanRecord } from "@bella-observability/protocol";
import { SDK_NAME } from "@bella-observability/protocol/constants";

import type { AttributesInput } from "./attributes.js";
import { type Clock, systemClock } from "./clock.js";
import { type BellaOptions, type ResolvedConfig, resolveConfig } from "./config.js";
import { ConsoleDiagnostics, type Diagnostics } from "./diagnostics.js";
import type { BellaEvent } from "./events.js";
import { BellaViewerExporter } from "./exporters/bella-viewer.js";
import { ConsoleExporter } from "./exporters/console.js";
import type { Exporter, ExporterContext } from "./exporters/exporter.js";
import { type IdGenerator, randomIdGenerator } from "./ids.js";
import { BellaLogger, type Logger } from "./logger.js";
import { type HistogramOptions, Meter } from "./metrics.js";
import type { BellaPlugin } from "./plugin.js";
import type { Processor } from "./processors/processor.js";
import { activeSpan, type Span, type SpanOptions, Tracer } from "./tracing.js";
import { SDK_VERSION } from "./version.js";

/** Instância global (decisão Q19): usada pelos decorators quando nenhuma é passada. */
const globalRegistry: { current: Bella | undefined } = { current: undefined };

/** Instância registrada como global pelo último `createBella()` (usada pelos decorators). */
export function getBella(): Bella | undefined {
  return globalRegistry.current;
}

/** Opções de {@link Bella.time}. */
export interface TimeOptions extends HistogramOptions {
  attributes?: AttributesInput;
}

/**
 * Ponto de entrada da Bella-Observability (**Facade**).
 *
 * Esconde a montagem de configuração, processors, exporters, tracer e métricas atrás de um único
 * objeto. Crie com {@link createBella}.
 */
export class Bella {
  /** Logger estruturado. Logs emitidos dentro de um span ganham `traceId` e `spanId`. */
  readonly logger: Logger;
  /** Criação de spans e controle do span ativo. */
  readonly tracer: Tracer;
  /** Counters, gauges e histograms. */
  readonly metrics: Meter;
  /** Serviço que esta instância representa, enviado junto com os eventos. */
  readonly resource: Resource;
  /** Configuração final, já resolvida. */
  readonly config: Readonly<ResolvedConfig>;

  /** @internal */ readonly diagnostics: Diagnostics;
  /** @internal */ readonly clock: Clock;
  /** @internal */ readonly ids: IdGenerator;

  private readonly exporters: Exporter[] = [];
  private readonly processors: Processor[] = [];
  private readonly plugins = new Map<string, (() => void | Promise<void>) | undefined>();
  private readonly pending = new Set<Promise<void>>();
  private readonly exporterContext: ExporterContext;
  private readonly metricsTimer: ReturnType<typeof setInterval> | undefined;
  private readonly exitHandler: (() => void) | undefined;
  private closed = false;
  private shuttingDown: Promise<void> | undefined;

  /** @internal Use {@link createBella}. */
  constructor(options: BellaOptions = {}) {
    const { config, warnings } = resolveConfig(options);
    this.config = Object.freeze(config);
    this.clock = options.clock ?? systemClock;
    this.ids = options.idGenerator ?? randomIdGenerator;
    this.diagnostics = new ConsoleDiagnostics({ debug: config.debug, onError: options.onError });
    for (const warning of warnings) this.diagnostics.warnOnce(`config:${warning}`, warning);

    const host = options.host === undefined ? safeHostname() : options.host || undefined;
    this.resource = {
      service: config.service,
      ...(config.version && { version: config.version }),
      environment: config.environment,
      ...(host && { host }),
      sdk: { name: SDK_NAME, version: SDK_VERSION },
    };

    this.exporterContext = {
      diagnostics: this.diagnostics,
      clock: this.clock,
      fetch: options.fetch ?? globalThis.fetch.bind(globalThis),
    };
    for (const exporter of options.exporters ?? this.defaultExporters(config)) {
      this.addExporter(exporter);
    }
    if (this.exporters.length === 0) {
      this.diagnostics.warnOnce(
        "no-exporters",
        "nenhum exporter configurado: os eventos serão descartados",
      );
    }
    for (const processor of options.processors ?? []) this.addProcessor(processor);

    this.logger = new BellaLogger((record) => this.emitLog(record), this.clock);
    this.tracer = new Tracer(this.clock, this.ids, this.diagnostics, (record) =>
      this.emitSpan(record),
    );
    this.metrics = new Meter(this.clock, this.diagnostics);

    const metricsIntervalMs = options.metricsIntervalMs ?? 10_000;
    if (metricsIntervalMs > 0) {
      this.metricsTimer = setInterval(() => this.collectMetrics(), metricsIntervalMs);
      this.metricsTimer.unref?.();
    }
    if (options.flushOnExit ?? true) {
      this.exitHandler = () => void this.shutdown();
      process.once("beforeExit", this.exitHandler);
    }

    for (const plugin of options.plugins ?? []) this.use(plugin);
    this.diagnostics.debug(
      `iniciada: service=${config.service} environment=${config.environment} exporters=${this.exporters
        .map((e) => e.name)
        .join(",")}`,
    );
  }

  /**
   * Executa `fn` dentro de um novo span, que fica ativo durante a execução (inclusive após
   * `await`). O span é fechado sozinho: com status `ok` no sucesso, ou `error` com a exceção
   * registrada (que é relançada, sem alteração).
   *
   * @example
   * const pedido = await bella.trace("criar-pedido", async (span) => {
   *   span.setAttribute("pedido.itens", itens.length);
   *   return repositorio.salvar(itens);
   * });
   */
  trace<T>(name: string, fn: (span: Span) => T): T;
  trace<T>(name: string, options: SpanOptions, fn: (span: Span) => T): T;
  trace<T>(
    name: string,
    optionsOrFn: SpanOptions | ((span: Span) => T),
    maybeFn?: (span: Span) => T,
  ): T {
    const [options, fn] =
      typeof optionsOrFn === "function" ? [{}, optionsOrFn] : [optionsOrFn, maybeFn!];
    const span = this.tracer.startSpan(name, options);
    const fail = (error: unknown) => {
      span.recordException(error);
      span.end();
    };
    const succeed = () => {
      if (span.statusCode === "unset") span.setStatus("ok");
      span.end();
    };

    let result: T;
    try {
      result = this.tracer.withSpan(span, () => fn(span));
    } catch (error) {
      fail(error);
      throw error;
    }
    if (isPromiseLike(result)) {
      return Promise.resolve(result).then(
        (value) => {
          succeed();
          return value;
        },
        (error: unknown) => {
          fail(error);
          throw error;
        },
      ) as T;
    }
    succeed();
    return result;
  }

  /**
   * Mede quanto `fn` demora e registra num histogram (em ms), com o atributo `status` = `ok` ou
   * `error`. Funciona com funções síncronas e assíncronas.
   *
   * @example
   * const usuarios = await bella.time("db_query_ms", () => db.select().from(users));
   */
  time<T>(name: string, fn: () => T, options: TimeOptions = {}): T {
    const { attributes, ...histogramOptions } = options;
    const histogram = this.metrics.histogram(name, { unit: "ms", ...histogramOptions });
    const start = this.clock.now().getTime();
    const record = (status: "ok" | "error") =>
      histogram.record(this.clock.now().getTime() - start, { ...attributes, status });

    let result: T;
    try {
      result = fn();
    } catch (error) {
      record("error");
      throw error;
    }
    if (isPromiseLike(result)) {
      return Promise.resolve(result).then(
        (value) => {
          record("ok");
          return value;
        },
        (error: unknown) => {
          record("error");
          throw error;
        },
      ) as T;
    }
    record("ok");
    return result;
  }

  /** Aplica um plugin. Plugins com nome repetido são ignorados. */
  use(plugin: BellaPlugin): this {
    if (this.plugins.has(plugin.name)) {
      this.diagnostics.warnOnce(
        `plugin-dup:${plugin.name}`,
        `plugin "${plugin.name}" já registrado; ignorado`,
      );
      return this;
    }
    try {
      const teardown = plugin.setup(this);
      this.plugins.set(plugin.name, typeof teardown === "function" ? teardown : undefined);
    } catch (error) {
      this.diagnostics.error(`plugin:${plugin.name}`, error);
    }
    return this;
  }

  /** Adiciona um processor ao fim da cadeia. */
  addProcessor(processor: Processor): this {
    this.processors.push(processor);
    return this;
  }

  /** Adiciona um exporter (útil em plugins). */
  addExporter(exporter: Exporter): this {
    try {
      exporter.setup?.(this.exporterContext);
      this.exporters.push(exporter);
    } catch (error) {
      this.diagnostics.error(`exporter:${exporter.name}`, error);
    }
    return this;
  }

  /**
   * Passa um evento pelos processors e o entrega a todos os exporters. Nunca lança erro.
   * @internal
   */
  emit(event: BellaEvent): void {
    if (this.closed) {
      this.diagnostics.warnOnce("closed", "evento recebido depois do shutdown(); descartado");
      return;
    }
    const processed = this.process(event);
    if (!processed) return;

    const batch = { resource: this.resource, events: [processed] };
    for (const exporter of this.exporters) {
      try {
        const result = exporter.export(batch);
        if (result instanceof Promise) this.track(exporter, result);
      } catch (error) {
        this.diagnostics.error(`exporter:${exporter.name}`, error);
      }
    }
  }

  /** Coleta as métricas, espera os envios em andamento e pede a cada exporter que envie o que tiver. */
  async flush(): Promise<void> {
    this.collectMetrics();
    while (this.pending.size > 0) {
      await Promise.all([...this.pending]);
    }
    await Promise.all(this.exporters.map((exporter) => this.guardAsync(exporter, exporter.flush)));
  }

  /**
   * Envia o que estiver pendente e libera exporters e plugins. Chame antes de a aplicação terminar
   * (ou deixe o `flushOnExit` fazer isso). Depois disso, novos eventos são descartados.
   */
  shutdown(): Promise<void> {
    this.shuttingDown ??= this.doShutdown();
    return this.shuttingDown;
  }

  /** @internal Registra esta instância como global. */
  registerGlobal(): void {
    globalRegistry.current = this;
  }

  private async doShutdown(): Promise<void> {
    if (this.metricsTimer) clearInterval(this.metricsTimer);
    if (this.exitHandler) process.off("beforeExit", this.exitHandler);

    for (const [name, teardown] of this.plugins) {
      try {
        await teardown?.();
      } catch (error) {
        this.diagnostics.error(`plugin:${name}`, error);
      }
    }
    await this.flush();
    this.closed = true;
    await Promise.all(
      this.exporters.map((exporter) => this.guardAsync(exporter, exporter.shutdown)),
    );
    if (globalRegistry.current === this) globalRegistry.current = undefined;
  }

  private process(event: BellaEvent): BellaEvent | null {
    let current: BellaEvent | null = event;
    for (const processor of this.processors) {
      try {
        current = processor.process(current, this.resource);
      } catch (error) {
        this.diagnostics.error(`processor:${processor.name}`, error);
        return null;
      }
      if (!current) return null;
    }
    return current;
  }

  private emitLog(record: LogRecord): void {
    const span = activeSpan();
    this.emit({
      kind: "log",
      record:
        span && !record.traceId
          ? { ...record, traceId: span.traceId, spanId: span.spanId }
          : record,
    });
  }

  private emitSpan(record: SpanRecord): void {
    this.emit({ kind: "span", record });
  }

  private collectMetrics(): void {
    if (this.closed) return;
    try {
      for (const record of this.metrics.collect()) this.emit({ kind: "metric", record });
    } catch (error) {
      this.diagnostics.error("metrics", error);
    }
  }

  private defaultExporters(config: ResolvedConfig): Exporter[] {
    const exporters: Exporter[] = [];
    if (config.environment !== "production") exporters.push(new ConsoleExporter());
    if (config.apiKey && config.endpoint) {
      exporters.push(new BellaViewerExporter({ endpoint: config.endpoint, apiKey: config.apiKey }));
    } else if (config.apiKey || config.endpoint) {
      this.diagnostics.warnOnce(
        "viewer-config",
        "para enviar ao Bella Viewer, configure BELLA_API_KEY e BELLA_ENDPOINT juntos",
      );
    }
    return exporters;
  }

  private track(exporter: Exporter, promise: Promise<void>): void {
    const tracked = promise
      .catch((error: unknown) => this.diagnostics.error(`exporter:${exporter.name}`, error))
      .finally(() => this.pending.delete(tracked));
    this.pending.add(tracked);
  }

  private async guardAsync(
    exporter: Exporter,
    action: (() => Promise<void>) | undefined,
  ): Promise<void> {
    try {
      await action?.call(exporter);
    } catch (error) {
      this.diagnostics.error(`exporter:${exporter.name}`, error);
    }
  }
}

/**
 * Cria e configura a Bella.
 *
 * @example
 * const bella = createBella({ service: "loja-api", processors: [redact()] });
 * bella.logger.info("servidor no ar", { porta: 3000 });
 */
export function createBella(options: BellaOptions = {}): Bella {
  const bella = new Bella(options);
  if (options.global ?? true) bella.registerGlobal();
  return bella;
}

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as { then?: unknown }).then === "function"
  );
}

function safeHostname(): string | undefined {
  try {
    return hostname() || undefined;
  } catch {
    return undefined;
  }
}
