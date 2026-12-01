import type { Bella } from "./bella.js";

/**
 * Extensão empacotada da Bella: pode registrar processors e exporters, criar métricas, abrir spans...
 *
 * `setup` pode devolver uma função de limpeza, chamada no `bella.shutdown()`.
 *
 * @example
 * const memoriaDoProcesso: BellaPlugin = {
 *   name: "memoria-do-processo",
 *   setup(bella) {
 *     const heap = bella.metrics.gauge("process_heap_bytes", { unit: "By" });
 *     const timer = setInterval(() => heap.set(process.memoryUsage().heapUsed), 5000);
 *     timer.unref();
 *     return () => clearInterval(timer);
 *   },
 * };
 * bella.use(memoriaDoProcesso);
 */
export interface BellaPlugin {
  /** Nome único do plugin. */
  readonly name: string;
  setup(bella: Bella): void | (() => void | Promise<void>);
}
