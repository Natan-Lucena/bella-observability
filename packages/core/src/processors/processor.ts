import type { Resource } from "@bella-observability/protocol";

import type { BellaEvent } from "../events.js";

/**
 * Transforma ou descarta eventos antes de chegarem aos exporters (**Chain of Responsibility**).
 *
 * Os processors rodam em ordem: cada um recebe o resultado do anterior. Devolver `null` descarta o
 * evento e interrompe a cadeia.
 *
 * Se um processor lançar erro, o evento é **descartado** (e o erro reportado): como processors
 * podem remover dados sensíveis, deixar o evento passar sem o processamento poderia vazar segredos.
 *
 * @example
 * const semHealthcheck: Processor = {
 *   name: "sem-healthcheck",
 *   process: (event) =>
 *     event.kind === "span" && event.record.name === "GET /health" ? null : event,
 * };
 */
export interface Processor {
  /** Nome usado nas mensagens de diagnóstico. */
  readonly name: string;
  process(event: BellaEvent, resource: Resource): BellaEvent | null;
}
