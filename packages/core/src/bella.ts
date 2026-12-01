import type { LogRecord, Resource } from "@bella-observability/protocol";
import { SDK_NAME } from "@bella-observability/protocol/constants";

import { type Clock, systemClock } from "./clock.js";
import { type BellaOptions, type ResolvedConfig, resolveConfig } from "./config.js";
import { ConsoleDiagnostics, type Diagnostics } from "./diagnostics.js";
import type { BellaEvent } from "./events.js";
import { BellaViewerExporter } from "./exporters/bella-viewer.js";
import { ConsoleExporter } from "./exporters/console.js";
import type { Exporter, ExporterContext } from "./exporters/exporter.js";
import { type IdGenerator, randomIdGenerator } from "./ids.js";
import { BellaLogger, type Logger } from "./logger.js";
import { SDK_VERSION } from "./version.js";

/** Instância global (decisão Q19): usada pelos decorators quando nenhuma é passada. */
const globalRegistry: { current: Bella | undefined } = { current: undefined };

/** Instância registrada como global pelo último `createBella()` (usada pelos decorators). */
export function getBella(): Bella | undefined {
  return globalRegistry.current;
}

/**
 * Ponto de entrada da Bella-Observability (Facade).
 *
 * Esconde a montagem de configuração, exporters e diagnósticos atrás de um único objeto.
 * Crie com {@link createBella}.
 */
export class Bella {
  /** Logger estruturado. */
  readonly logger: Logger;
  /** Serviço que esta instância representa, enviado junto com os eventos. */
  readonly resource: Resource;
  /** Configuração final, já resolvida. */
  readonly config: Readonly<ResolvedConfig>;

  /** @internal */ readonly diagnostics: Diagnostics;
  /** @internal */ readonly clock: Clock;
  /** @internal */ readonly ids: IdGenerator;

  private readonly exporters: readonly Exporter[];
  private readonly pending = new Set<Promise<void>>();
  private closed = false;

  /** @internal Use {@link createBella}. */
  constructor(options: BellaOptions = {}) {
    const { config, warnings } = resolveConfig(options);
    this.config = Object.freeze(config);
    this.clock = options.clock ?? systemClock;
    this.ids = options.idGenerator ?? randomIdGenerator;
    this.diagnostics = new ConsoleDiagnostics({ debug: config.debug, onError: options.onError });
    for (const warning of warnings) this.diagnostics.warnOnce(`config:${warning}`, warning);

    this.resource = {
      service: config.service,
      ...(config.version && { version: config.version }),
      environment: config.environment,
      sdk: { name: SDK_NAME, version: SDK_VERSION },
    };

    this.exporters = options.exporters ?? this.defaultExporters(config);
    const context: ExporterContext = {
      diagnostics: this.diagnostics,
      clock: this.clock,
      fetch: options.fetch ?? globalThis.fetch.bind(globalThis),
    };
    for (const exporter of this.exporters) {
      this.guard(exporter, () => exporter.setup?.(context));
    }
    if (this.exporters.length === 0) {
      this.diagnostics.warnOnce(
        "no-exporters",
        "nenhum exporter configurado: os eventos serão descartados",
      );
    }

    this.logger = new BellaLogger((record) => this.emitLog(record), this.clock);
    this.diagnostics.debug(
      `iniciada: service=${config.service} environment=${config.environment} exporters=${this.exporters
        .map((e) => e.name)
        .join(",")}`,
    );
  }

  /**
   * Entrega um evento a todos os exporters. Nunca lança erro.
   * @internal
   */
  emit(event: BellaEvent): void {
    if (this.closed) {
      this.diagnostics.warnOnce("closed", "evento recebido depois do shutdown(); descartado");
      return;
    }
    const batch = { resource: this.resource, events: [event] };
    for (const exporter of this.exporters) {
      this.guard(exporter, () => {
        const result = exporter.export(batch);
        if (result instanceof Promise) this.track(exporter, result);
      });
    }
  }

  /** Espera todos os envios em andamento e pede para cada exporter enviar o que tiver pendente. */
  async flush(): Promise<void> {
    while (this.pending.size > 0) {
      await Promise.all([...this.pending]);
    }
    await Promise.all(this.exporters.map((exporter) => this.guardAsync(exporter, exporter.flush)));
  }

  /**
   * Envia o que estiver pendente e libera os exporters. Chame antes de a aplicação terminar.
   * Depois disso, novos eventos são descartados.
   */
  async shutdown(): Promise<void> {
    if (this.closed) return;
    await this.flush();
    this.closed = true;
    await Promise.all(
      this.exporters.map((exporter) => this.guardAsync(exporter, exporter.shutdown)),
    );
    if (globalRegistry.current === this) globalRegistry.current = undefined;
  }

  /** @internal Registra esta instância como global. */
  registerGlobal(): void {
    globalRegistry.current = this;
  }

  private emitLog(record: LogRecord): void {
    this.emit({ kind: "log", record });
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

  private guard(exporter: Exporter, action: () => void): void {
    try {
      action();
    } catch (error) {
      this.diagnostics.error(`exporter:${exporter.name}`, error);
    }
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
 * const bella = createBella({ service: "loja-api" });
 * bella.logger.info("servidor no ar", { porta: 3000 });
 */
export function createBella(options: BellaOptions = {}): Bella {
  const bella = new Bella(options);
  if (options.global ?? true) bella.registerGlobal();
  return bella;
}
