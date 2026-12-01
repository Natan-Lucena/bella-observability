import type { AttributeValue, Attributes } from "@bella-observability/protocol";

/**
 * Atributos aceitos pela API pública: qualquer valor. A lib converte para o formato do protocolo
 * (texto, número finito, booleano ou nulo) em {@link normalizeAttributes}.
 */
export type AttributesInput = Record<string, unknown>;

/** Profundidade máxima de objetos aninhados achatados em chaves com ponto. */
const MAX_DEPTH = 5;

/**
 * Converte valores livres em atributos válidos do protocolo, sem nunca lançar erro.
 *
 * - objetos simples são **achatados**: `{ user: { id: 1 } }` vira `{ "user.id": 1 }` (até 5 níveis)
 * - `Error` vira `<chave>.name`, `<chave>.message` e `<chave>.stack`
 * - `Date` vira ISO-8601; `bigint`, `symbol` e números não finitos viram texto
 * - arrays e objetos que não são simples (Map, classes...) viram JSON (ou `"[não serializável]"`)
 * - `undefined` e funções são descartados
 */
export function normalizeAttributes(input: AttributesInput | undefined): Attributes | undefined {
  if (!input) return undefined;
  const output: Attributes = {};
  flatten(input, "", 0, output);
  return Object.keys(output).length > 0 ? output : undefined;
}

function flatten(input: object, prefix: string, depth: number, output: Attributes): void {
  for (const [key, value] of Object.entries(input)) {
    if (key === "") continue;
    const path = prefix ? `${prefix}.${key}` : key;

    if (value instanceof Error) {
      output[`${path}.name`] = value.name;
      output[`${path}.message`] = value.message;
      if (value.stack) output[`${path}.stack`] = value.stack;
    } else if (isPlainObject(value) && depth < MAX_DEPTH) {
      flatten(value, path, depth + 1, output);
    } else {
      const normalized = normalizeValue(value);
      if (normalized !== undefined) output[path] = normalized;
    }
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function normalizeValue(value: unknown): AttributeValue | undefined {
  switch (typeof value) {
    case "string":
    case "boolean":
      return value;
    case "number":
      return Number.isFinite(value) ? value : String(value);
    case "bigint":
    case "symbol":
      return value.toString();
    case "undefined":
    case "function":
      return undefined;
    default:
      if (value === null) return null;
      if (value instanceof Date) {
        return Number.isNaN(value.getTime()) ? "Invalid Date" : value.toISOString();
      }
      try {
        return JSON.stringify(value);
      } catch {
        return "[não serializável]";
      }
  }
}
