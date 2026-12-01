import type { AttributesInput } from "./attributes.js";
import { type Bella, getBella } from "./bella.js";
import type { HistogramOptions, InstrumentOptions } from "./metrics.js";
import type { SpanOptions } from "./tracing.js";

/** Opções comuns aos decorators. */
interface DecoratorOptions {
  /** Instância a usar. Padrão: a global, registrada pelo `createBella()` (decisão Q19). */
  bella?: Bella;
}

/** Opções de {@link Traced}. */
export interface TracedOptions extends DecoratorOptions, SpanOptions {
  /** Nome do span. Padrão: `Classe.metodo`. */
  name?: string;
}

/** Opções de {@link Timed}. */
export interface TimedOptions extends DecoratorOptions, HistogramOptions {
  attributes?: AttributesInput;
}

/** Opções de {@link Counted}. */
export interface CountedOptions extends DecoratorOptions, InstrumentOptions {
  attributes?: AttributesInput;
}

type Method<This, Args extends unknown[], Return> = (this: This, ...args: Args) => Return;
type MethodContext<This, Args extends unknown[], Return> = ClassMethodDecoratorContext<
  This,
  Method<This, Args, Return>
>;

/** Monta um decorator de método que, se houver uma Bella disponível, envolve a chamada. */
function methodDecorator<Options extends DecoratorOptions>(
  options: Options,
  wrap: (bella: Bella, defaultName: string, call: () => unknown) => unknown,
) {
  return function <This, Args extends unknown[], Return>(
    target: Method<This, Args, Return>,
    context: MethodContext<This, Args, Return>,
  ): Method<This, Args, Return> {
    const method = String(context.name);
    return function (this: This, ...args: Args): Return {
      const bella = options.bella ?? getBella();
      const call = () => target.apply(this, args);
      // Sem Bella configurada, o método roda normalmente: observabilidade nunca quebra a app.
      if (!bella) return call();
      const owner = (this as { constructor?: { name?: string } } | null)?.constructor?.name;
      return wrap(bella, owner ? `${owner}.${method}` : method, call) as Return;
    };
  };
}

/**
 * Executa o método dentro de um span (como `bella.trace()`), síncrono ou assíncrono.
 *
 * @example
 * class PedidoService {
 *   @Traced()
 *   async criar(dto: PedidoDTO) { ... } // span "PedidoService.criar"
 * }
 */
export function Traced(options: TracedOptions = {}) {
  const { bella: _bella, name, ...spanOptions } = options;
  return methodDecorator(options, (bella, defaultName, call) =>
    bella.trace(name ?? defaultName, spanOptions, call),
  );
}

/**
 * Mede a duração do método num histogram em ms (como `bella.time()`).
 *
 * @param name Nome da métrica. Padrão: `Classe.metodo.duration_ms`.
 */
export function Timed(name?: string, options: TimedOptions = {}) {
  const { bella: _bella, ...timeOptions } = options;
  return methodDecorator(options, (bella, defaultName, call) =>
    bella.time(name ?? `${defaultName}.duration_ms`, call, timeOptions),
  );
}

/**
 * Conta as chamadas do método num counter.
 *
 * @param name Nome da métrica. Padrão: `Classe.metodo.calls`.
 */
export function Counted(name?: string, options: CountedOptions = {}) {
  const { bella: _bella, attributes, ...instrumentOptions } = options;
  return methodDecorator(options, (bella, defaultName, call) => {
    bella.metrics.counter(name ?? `${defaultName}.calls`, instrumentOptions).add(1, attributes);
    return call();
  });
}
