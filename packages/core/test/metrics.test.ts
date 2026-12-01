import { describe, expect, it } from "vitest";

import { fixedClock, testBella } from "./helpers.js";

describe("métricas", () => {
  it("counter envia o incremento desde o último envio, por atributos", async () => {
    const { bella, memory } = testBella();
    const pedidos = bella.metrics.counter("pedidos");
    pedidos.add();
    pedidos.add(2);
    pedidos.add(5, { canal: "app" });
    await bella.flush();
    pedidos.add(1);
    await bella.flush();

    const valores = memory.metrics.map((m) => (m.type === "counter" ? m.value : null));
    expect(valores).toEqual([3, 5, 1]);
  });

  it("gauge envia o último valor", async () => {
    const { bella, memory } = testBella();
    const fila = bella.metrics.gauge("fila");
    fila.set(10);
    fila.set(3);
    await bella.flush();
    expect(memory.metrics[0]).toMatchObject({ type: "gauge", value: 3 });
  });

  it("histogram agrega contagem, soma e buckets", async () => {
    const { bella, memory } = testBella();
    const latencia = bella.metrics.histogram("latencia", { bounds: [10, 100] });
    for (const value of [5, 50, 500]) latencia.record(value);
    await bella.flush();
    expect(memory.metrics[0]).toMatchObject({ count: 3, sum: 555, bucketCounts: [1, 1, 1] });
  });

  it("bella.time mede a duração em ms com o status", async () => {
    const clock = fixedClock();
    const { bella, memory } = testBella({ clock });
    await bella.time("calculo_ms", async () => clock.advance(30));
    await bella.flush();
    expect(memory.metrics[0]).toMatchObject({ sum: 30, unit: "ms", attributes: { status: "ok" } });
  });
});
