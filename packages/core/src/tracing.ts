import { AsyncLocalStorage } from "node:async_hooks";

import type {
  Attributes,
  SpanEvent,
  SpanKind,
  SpanRecord,
  SpanStatusCode,
} from "@bella-observability/protocol";

import { type AttributesInput, normalizeAttributes } from "./attributes.js";
import type { Clock } from "./clock.js";
import type { Diagnostics } from "./diagnostics.js";
import type { IdGenerator } from "./ids.js";

/** Identificação de um span: suficiente para ser pai de outro, inclusive em outro serviço. */
export interface SpanContext {
  readonly traceId: string;
  readonly spanId: string;
}

/** Opções ao abrir um span. */
export interface SpanOptions {
  /** Papel do span. Padrão: `"internal"`. */
  kind?: SpanKind;
  attributes?: AttributesInput;
  /**
   * Pai do span. Padrão: o span ativo no contexto atual. `null` força um novo trace (span raiz).
   * Pode ser um span de outro serviço (vindo dos headers de propagação).
   */
  parent?: SpanContext | null;
}

/** Span ativo do contexto assíncrono atual: compartilhado por todas as instâncias da Bella. */
const activeSpanStorage = new AsyncLocalStorage<Span>();

/** Span ativo no contexto assíncrono atual, se houver. */
export function activeSpan(): Span | undefined {
  return activeSpanStorage.getStore();
}

/**
 * Uma operação com início e fim (requisição, query, chamada externa...).
 *
 * Mutações depois do `end()` são ignoradas. Chamar `end()` de novo não faz nada.
 */
export class Span implements SpanContext {
  readonly traceId: string;
  readonly spanId: string;
  readonly parentSpanId: string | undefined;
  readonly kind: SpanKind;
  private nameValue: string;
  private readonly startTime: Date;
  private attributes: Attributes = {};
  private readonly events: SpanEvent[] = [];
  private status: { code: SpanStatusCode; message?: string } = { code: "unset" };
  private ended = false;

  /** @internal Use `bella.tracer.startSpan()` ou `bella.trace()`. */
  constructor(
    name: string,
    ids: { traceId: string; spanId: string; parentSpanId: string | undefined },
    kind: SpanKind,
    private readonly clock: Clock,
    private readonly diagnostics: Diagnostics,
    private readonly onEnd: (record: SpanRecord) => void,
  ) {
    this.nameValue = name;
    this.traceId = ids.traceId;
    this.spanId = ids.spanId;
    this.parentSpanId = ids.parentSpanId;
    this.kind = kind;
    this.startTime = clock.now();
  }

  get name(): string {
    return this.nameValue;
  }

  /** `true` depois do `end()`. */
  get isEnded(): boolean {
    return this.ended;
  }

  /** Status definido até agora. */
  get statusCode(): SpanStatusCode {
    return this.status.code;
  }

  updateName(name: string): this {
    if (this.mutable("updateName")) this.nameValue = name;
    return this;
  }

  setAttribute(key: string, value: unknown): this {
    return this.setAttributes({ [key]: value });
  }

  setAttributes(attributes: AttributesInput): this {
    if (this.mutable("setAttributes")) {
      this.attributes = { ...this.attributes, ...normalizeAttributes(attributes) };
    }
    return this;
  }

  /** Registra um acontecimento pontual dentro do span. */
  addEvent(name: string, attributes?: AttributesInput): this {
    if (this.mutable("addEvent")) {
      const normalized = normalizeAttributes(attributes);
      this.events.push({
        name,
        timestamp: this.clock.now().toISOString(),
        ...(normalized && { attributes: normalized }),
      });
    }
    return this;
  }

  /** Registra uma exceção (evento `exception`) e marca o span como erro. */
  recordException(error: unknown, attributes?: AttributesInput): this {
    const isError = error instanceof Error;
    this.addEvent("exception", {
      "exception.type": isError ? error.name : typeof error,
      "exception.message": isError ? error.message : String(error),
      ...(isError && error.stack && { "exception.stacktrace": error.stack }),
      ...attributes,
    });
    return this.setStatus("error", isError ? error.message : String(error));
  }

  setStatus(code: SpanStatusCode, message?: string): this {
    if (this.mutable("setStatus")) {
      this.status = message === undefined ? { code } : { code, message };
    }
    return this;
  }

  /** Fecha o span e o envia. */
  end(endTime: Date = this.clock.now()): void {
    if (!this.mutable("end")) return;
    this.ended = true;
    const end = endTime < this.startTime ? this.startTime : endTime;
    const hasAttributes = Object.keys(this.attributes).length > 0;
    this.onEnd({
      traceId: this.traceId,
      spanId: this.spanId,
      ...(this.parentSpanId && { parentSpanId: this.parentSpanId }),
      name: this.nameValue,
      kind: this.kind,
      startTime: this.startTime.toISOString(),
      endTime: end.toISOString(),
      status: this.status,
      ...(hasAttributes && { attributes: this.attributes }),
      ...(this.events.length > 0 && { events: this.events }),
    });
  }

  /** Identificação do span (para propagar a outro serviço ou usar como pai). */
  context(): SpanContext {
    return { traceId: this.traceId, spanId: this.spanId };
  }

  private mutable(operation: string): boolean {
    if (!this.ended) return true;
    this.diagnostics.debug(`span "${this.nameValue}": ${operation}() depois do end() foi ignorado`);
    return false;
  }
}

/** Cria spans e controla qual está ativo no contexto assíncrono. */
export class Tracer {
  /** @internal */
  constructor(
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
    private readonly diagnostics: Diagnostics,
    private readonly onEnd: (record: SpanRecord) => void,
  ) {}

  /**
   * Abre um span. **Não** o torna ativo: para isso use {@link Tracer.withSpan} ou `bella.trace()`.
   * Lembre de chamar `span.end()`.
   */
  startSpan(name: string, options: SpanOptions = {}): Span {
    const parent = options.parent === undefined ? activeSpan() : options.parent;
    const span = new Span(
      name,
      {
        traceId: parent?.traceId ?? this.ids.traceId(),
        spanId: this.ids.spanId(),
        parentSpanId: parent?.spanId,
      },
      options.kind ?? "internal",
      this.clock,
      this.diagnostics,
      this.onEnd,
    );
    if (options.attributes) span.setAttributes(options.attributes);
    return span;
  }

  /** Executa `fn` com `span` ativo: spans e logs criados dentro dele (inclusive após `await`) ficam ligados a ele. */
  withSpan<T>(span: Span, fn: () => T): T {
    return activeSpanStorage.run(span, fn);
  }

  /** Span ativo no contexto atual, se houver. */
  activeSpan(): Span | undefined {
    return activeSpan();
  }
}
