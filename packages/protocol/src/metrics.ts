import { z } from "zod";

import { AttributesSchema, IsoTimestampSchema } from "./primitives.js";

/** Tipos de métrica suportados. */
export const METRIC_TYPES = ["counter", "gauge", "histogram"] as const;
/** Tipo de métrica. */
export type MetricType = (typeof METRIC_TYPES)[number];

const metricBase = {
  name: z.string().min(1),
  timestamp: IsoTimestampSchema,
  unit: z.string().min(1).optional(),
  description: z.string().optional(),
  attributes: AttributesSchema.optional(),
};

/** Counter: incremento acumulado desde o último envio (nunca negativo). */
export const CounterPointSchema = z.object({
  ...metricBase,
  type: z.literal("counter"),
  value: z.number().nonnegative(),
});
/** Ponto de um counter. */
export type CounterPoint = z.infer<typeof CounterPointSchema>;

/** Gauge: valor instantâneo (pode subir e descer). */
export const GaugePointSchema = z.object({
  ...metricBase,
  type: z.literal("gauge"),
  value: z.number(),
});
/** Ponto de um gauge. */
export type GaugePoint = z.infer<typeof GaugePointSchema>;

/** Histogram: distribuição agregada desde o último envio. */
export const HistogramPointSchema = z
  .object({
    ...metricBase,
    type: z.literal("histogram"),
    count: z.number().int().nonnegative(),
    sum: z.number(),
    min: z.number(),
    max: z.number(),
    /** Limites superiores dos buckets, em ordem crescente (ex.: `[5, 10, 50, 100]`). */
    bounds: z.array(z.number()),
    /** Contagem por bucket; tamanho = `bounds.length + 1` (o último bucket vai até +Infinity). */
    bucketCounts: z.array(z.number().int().nonnegative()),
  })
  .superRefine((h, ctx) => {
    if (h.bucketCounts.length !== h.bounds.length + 1) {
      ctx.addIssue({
        code: "custom",
        message: "bucketCounts deve ter bounds.length + 1 posições",
        path: ["bucketCounts"],
      });
    }
    if (h.bounds.some((bound, i) => i > 0 && bound <= (h.bounds[i - 1] as number))) {
      ctx.addIssue({
        code: "custom",
        message: "bounds deve estar em ordem estritamente crescente",
        path: ["bounds"],
      });
    }
    const total = h.bucketCounts.reduce((acc, n) => acc + n, 0);
    if (total !== h.count) {
      ctx.addIssue({
        code: "custom",
        message: "a soma de bucketCounts deve ser igual a count",
        path: ["count"],
      });
    }
    if (h.count > 0 && h.min > h.max) {
      ctx.addIssue({
        code: "custom",
        message: "min não pode ser maior que max",
        path: ["min"],
      });
    }
  });
/** Ponto de um histogram. */
export type HistogramPoint = z.infer<typeof HistogramPointSchema>;

/** Qualquer ponto de métrica, discriminado por `type`. */
export const MetricPointSchema = z.discriminatedUnion("type", [
  CounterPointSchema,
  GaugePointSchema,
  HistogramPointSchema,
]);
/** Qualquer ponto de métrica. */
export type MetricPoint = z.infer<typeof MetricPointSchema>;
