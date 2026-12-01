import type { AttributeValue, Attributes } from "@bella-observability/protocol";

/**
 * Atributos aceitos pela API pública: qualquer valor. A lib converte para o formato do protocolo
 * (texto, número finito, booleano ou nulo) em {@link normalizeAttributes}.
 */
export type AttributesInput = Record<string, unknown>;

/**
 * Converte valores livres em atributos válidos do protocolo, sem nunca lançar erro.
 *
 * - `Error` vira `<chave>.name`, `<chave>.message` e `<chave>.stack`
 * - `Date` vira ISO-8601; `bigint`, `symbol` e números não finitos viram texto
 * - objetos e arrays viram JSON (ou `"[não serializável]"`)
 * - `undefined` e funções são descartados
 */
export function normalizeAttributes(input: AttributesInput | undefined): Attributes | undefined {
  if (!input) return undefined;

  const output: Attributes = {};
  for (const [key, value] of Object.entries(input)) {
    if (key === "") continue;
    if (value instanceof Error) {
      output[`${key}.name`] = value.name;
      output[`${key}.message`] = value.message;
      if (value.stack) output[`${key}.stack`] = value.stack;
      continue;
    }
    const normalized = normalizeValue(value);
    if (normalized !== undefined) output[key] = normalized;
  }
  return Object.keys(output).length > 0 ? output : undefined;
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
