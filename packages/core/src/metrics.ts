import type { MetricPoint, MetricType } from "@bella-observability/protocol";

import { type AttributesInput, normalizeAttributes } from "./attributes.js";
import type { Clock } from "./clock.js";
import type { Diagnostics } from "./diagnostics.js";

/** Limites padrão dos buckets de histogram (pensados para durações em ms). */
export const DEFAULT_HISTOGRAM_BOUNDS = [
  5, 10, 25, 50, 75, 100, 250, 500, 750, 1000, 2500, 5000, 7500, 10000,
] as const;

/** Opções comuns a todos os instrumentos. */
export interface InstrumentOptions {
  unit?: string;
  description?: string;
}

/** Opções de um histogram. */
export interface HistogramOptions extends InstrumentOptions {
  /** Limites superiores dos buckets, em ordem crescente. Padrão: {@link DEFAULT_HISTOGRAM_BOUNDS}. */
  bounds?: readonly number[];
}

/** Contador que só cresce (ex.: pedidos criados). */
export interface Counter {
  /** Soma `value` (padrão 1). Valores negativos são ignorados. */
  add(value?: number, attributes?: AttributesInput): void;
}

/** Valor instantâneo que sobe e desce (ex.: tamanho da fila). */
export interface Gauge {
  set(value: number, attributes?: AttributesInput): void;
}

/** Distribuição de valores (ex.: duração de requisições). */
export interface Histogram {
  record(value: number, attributes?: AttributesInput): void;
}

interface Series {
  attributes: ReturnType<typeof normalizeAttributes>;
  /** counter: soma desde o último envio; gauge: último valor. */
  value: number;
  dirty: boolean;
  count: number;
  sum: number;
  min: number;
  max: number;
  bucketCounts: number[];
}

interface Instrument {
  type: MetricType;
  options: InstrumentOptions;
  bounds: number[];
  series: Map<string, Series>;
}

const noop = { add() {}, set() {}, record() {} };

/**
 * Cria instrumentos de métrica e agrega os valores em memória. A Bella chama {@link Meter.collect}
 * periodicamente e no `flush()`, enviando só o que mudou desde o último envio.
 */
export class Meter {
  private readonly instruments = new Map<string, Instrument>();

  /** @internal */
  constructor(
    private readonly clock: Clock,
    private readonly diagnostics: Diagnostics,
  ) {}

  counter(name: string, options: InstrumentOptions = {}): Counter {
    const instrument = this.instrument(name, "counter", options);
    if (!instrument) return noop;
    return {
      add: (value = 1, attributes) => {
        if (!Number.isFinite(value) || value < 0) {
          this.diagnostics.warnOnce(
            `counter-negative:${name}`,
            `counter "${name}" só aceita valores finitos e não negativos; valor ignorado`,
          );
          return;
        }
        const series = this.series(instrument, attributes);
        series.value += value;
        series.dirty = true;
      },
    };
  }

  gauge(name: string, options: InstrumentOptions = {}): Gauge {
    const instrument = this.instrument(name, "gauge", options);
    if (!instrument) return noop;
    return {
      set: (value, attributes) => {
        if (!this.finite(name, value)) return;
        const series = this.series(instrument, attributes);
        series.value = value;
        series.dirty = true;
      },
    };
  }

  histogram(name: string, options: HistogramOptions = {}): Histogram {
    const instrument = this.instrument(name, "histogram", options);
    if (!instrument) return noop;
    return {
      record: (value, attributes) => {
        if (!this.finite(name, value)) return;
        const series = this.series(instrument, attributes);
        series.count++;
        series.sum += value;
        series.min = Math.min(series.min, value);
        series.max = Math.max(series.max, value);
        const bucket = instrument.bounds.findIndex((bound) => value <= bound);
        series.bucketCounts[bucket === -1 ? instrument.bounds.length : bucket]! += 1;
        series.dirty = true;
      },
    };
  }

  /** Gera os pontos do que mudou desde a última coleta e zera os acumuladores. */
  collect(): MetricPoint[] {
    const timestamp = this.clock.now().toISOString();
    const points: MetricPoint[] = [];
    for (const [name, instrument] of this.instruments) {
      for (const series of instrument.series.values()) {
        if (!series.dirty) continue;
        const base = {
          name,
          timestamp,
          ...(instrument.options.unit && { unit: instrument.options.unit }),
          ...(instrument.options.description && { description: instrument.options.description }),
          ...(series.attributes && { attributes: series.attributes }),
        };
        if (instrument.type === "histogram") {
          points.push({
            ...base,
            type: "histogram",
            count: series.count,
            sum: series.sum,
            min: series.min,
            max: series.max,
            bounds: instrument.bounds,
            bucketCounts: [...series.bucketCounts],
          });
          resetHistogram(series, instrument.bounds.length);
        } else {
          points.push({ ...base, type: instrument.type, value: series.value });
          if (instrument.type === "counter") series.value = 0;
        }
        series.dirty = false;
      }
    }
    return points;
  }

  private instrument(
    name: string,
    type: MetricType,
    options: HistogramOptions,
  ): Instrument | undefined {
    const existing = this.instruments.get(name);
    if (existing) {
      if (existing.type === type) return existing;
      this.diagnostics.warnOnce(
        `metric-type:${name}`,
        `métrica "${name}" já existe como ${existing.type}; o ${type} com o mesmo nome foi ignorado`,
      );
      return undefined;
    }
    const bounds = [...(options.bounds ?? DEFAULT_HISTOGRAM_BOUNDS)];
    if (bounds.some((bound, i) => i > 0 && bound <= bounds[i - 1]!)) {
      this.diagnostics.warnOnce(
        `metric-bounds:${name}`,
        `histogram "${name}": bounds deve ser crescente; usando os limites padrão`,
      );
      bounds.splice(0, bounds.length, ...DEFAULT_HISTOGRAM_BOUNDS);
    }
    const created: Instrument = { type, options, bounds, series: new Map() };
    this.instruments.set(name, created);
    return created;
  }

  private series(instrument: Instrument, input: AttributesInput | undefined): Series {
    const attributes = normalizeAttributes(input);
    const key = attributes ? JSON.stringify(Object.entries(attributes).sort()) : "";
    let series = instrument.series.get(key);
    if (!series) {
      series = {
        attributes,
        value: 0,
        dirty: false,
        count: 0,
        sum: 0,
        min: Infinity,
        max: -Infinity,
        bucketCounts: new Array<number>(instrument.bounds.length + 1).fill(0),
      };
      instrument.series.set(key, series);
    }
    return series;
  }

  private finite(name: string, value: number): boolean {
    if (Number.isFinite(value)) return true;
    this.diagnostics.warnOnce(
      `metric-nan:${name}`,
      `métrica "${name}" recebeu um valor não finito; ignorado`,
    );
    return false;
  }
}

function resetHistogram(series: Series, bounds: number): void {
  series.count = 0;
  series.sum = 0;
  series.min = Infinity;
  series.max = -Infinity;
  series.bucketCounts = new Array<number>(bounds + 1).fill(0);
}
