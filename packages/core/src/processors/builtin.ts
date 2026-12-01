import type { Attributes, LogLevel } from "@bella-observability/protocol";
import { LOG_LEVELS } from "@bella-observability/protocol/constants";

import { type AttributesInput, normalizeAttributes } from "../attributes.js";
import type { BellaEvent } from "../events.js";
import type { Processor } from "./processor.js";

/** Aplica `transform` aos atributos de qualquer tipo de evento. */
function mapAttributes(
  event: BellaEvent,
  transform: (attributes: Attributes | undefined) => Attributes | undefined,
): BellaEvent {
  const { attributes: _old, ...rest } = event.record;
  const attributes = transform(event.record.attributes);
  const record = attributes ? { ...rest, attributes } : rest;
  return { kind: event.kind, record } as BellaEvent;
}

// ---------------------------------------------------------------------------
// enrich
// ---------------------------------------------------------------------------

/**
 * Adiciona atributos fixos (ou calculados) a todo log, span e métrica. Atributos que o evento já
 * tem **não** são sobrescritos.
 *
 * @example
 * enrich({ regiao: "sa-east-1" })
 * enrich((event) => ({ tipo: event.kind }))
 */
export function enrich(
  attributes: AttributesInput | ((event: BellaEvent) => AttributesInput),
): Processor {
  const fixed = typeof attributes === "function" ? undefined : normalizeAttributes(attributes);
  return {
    name: "enrich",
    process: (event) => {
      const extra =
        typeof attributes === "function" ? normalizeAttributes(attributes(event)) : fixed;
      if (!extra) return event;
      return mapAttributes(event, (current) => ({ ...extra, ...current }));
    },
  };
}

// ---------------------------------------------------------------------------
// redact
// ---------------------------------------------------------------------------

/** Chaves mascaradas por padrão (comparação sem diferenciar maiúsculas, pelo último segmento). */
export const DEFAULT_REDACT_KEYS = [
  "password",
  "senha",
  "passwd",
  "secret",
  "token",
  "accesstoken",
  "refreshtoken",
  "apikey",
  "api_key",
  "authorization",
  "cookie",
  "set-cookie",
  "cpf",
  "cnpj",
  "creditcard",
  "cartao",
  "cvv",
] as const;

/** Opções de {@link redact}. */
export interface RedactOptions {
  /** Chaves a mascarar. Substitui a lista padrão; use `[...DEFAULT_REDACT_KEYS, "outra"]` para somar. */
  keys?: readonly string[];
  /** Padrões mascarados dentro de qualquer texto (mensagem e valores). Padrão: CPF e tokens Bearer. */
  patterns?: readonly RegExp[];
  /** Texto que substitui o valor. Padrão: `"[REDACTED]"`. */
  replacement?: string;
}

/** CPF (com ou sem pontuação) e tokens `Bearer ...`. */
export const DEFAULT_REDACT_PATTERNS: readonly RegExp[] = [
  /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g,
  /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi,
];

/**
 * Mascara dados sensíveis **antes** de saírem da aplicação.
 *
 * - atributos cuja chave (ou o último segmento dela, como `user.password`) estiver na lista
 * - trechos de texto que casarem com os padrões, na mensagem do log e nos valores de texto
 */
export function redact(options: RedactOptions = {}): Processor {
  const keys = new Set((options.keys ?? DEFAULT_REDACT_KEYS).map((key) => key.toLowerCase()));
  const patterns = (options.patterns ?? DEFAULT_REDACT_PATTERNS).map(
    (pattern) =>
      new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : `${pattern.flags}g`),
  );
  const replacement = options.replacement ?? "[REDACTED]";

  const maskText = (text: string) =>
    patterns.reduce((acc, pattern) => acc.replace(pattern, replacement), text);
  const isSensitive = (key: string) => {
    const lower = key.toLowerCase();
    return keys.has(lower) || keys.has(lower.slice(lower.lastIndexOf(".") + 1));
  };

  return {
    name: "redact",
    process: (event) => {
      const masked = mapAttributes(event, (attributes) => {
        if (!attributes) return attributes;
        const result: Attributes = {};
        for (const [key, value] of Object.entries(attributes)) {
          result[key] = isSensitive(key)
            ? replacement
            : typeof value === "string"
              ? maskText(value)
              : value;
        }
        return result;
      });
      if (masked.kind === "log") {
        return {
          kind: "log",
          record: { ...masked.record, message: maskText(masked.record.message) },
        };
      }
      return masked;
    },
  };
}

// ---------------------------------------------------------------------------
// filterLevel
// ---------------------------------------------------------------------------

/** Descarta logs abaixo de `minLevel`. Spans e métricas passam. */
export function filterLevel(minLevel: LogLevel): Processor {
  const min = LOG_LEVELS.indexOf(minLevel);
  return {
    name: "filter-level",
    process: (event) =>
      event.kind === "log" && LOG_LEVELS.indexOf(event.record.level) < min ? null : event,
  };
}

// ---------------------------------------------------------------------------
// sample
// ---------------------------------------------------------------------------

/**
 * Mantém só uma fração dos traces (ex.: `sample(0.1)` = 10%).
 *
 * A decisão é **determinística pelo `traceId`**: todos os spans de um mesmo trace (inclusive em
 * outros serviços com a mesma taxa) são mantidos ou descartados juntos. Logs e métricas passam.
 */
export function sample(rate: number): Processor {
  const clamped = Math.min(1, Math.max(0, rate));
  const threshold = Math.floor(clamped * 0xffffffff);
  return {
    name: "sample",
    process: (event) => {
      if (event.kind !== "span" || clamped === 1) return event;
      return Number.parseInt(event.record.traceId.slice(-8), 16) <= threshold && clamped > 0
        ? event
        : null;
    },
  };
}
