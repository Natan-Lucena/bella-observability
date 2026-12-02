import { describe, expect, it } from "vitest";

import type { ServiceMapEdge, ServiceMapNode } from "../api/types";
import { edgePath, errorRate, layoutServiceMap } from "./service-map";

const node = (id: string, kind: ServiceMapNode["kind"] = "service"): ServiceMapNode => ({
  id,
  name: id.replace(/^db:/, ""),
  kind,
  requests: 1,
  errors: 0,
  avgMs: 1,
});
const edge = (source: string, target: string): ServiceMapEdge => ({
  source,
  target,
  kind: target.startsWith("db:") ? "database" : "call",
  calls: 1,
  errors: 0,
  avgMs: 1,
  p95Ms: 1,
});

describe("layoutServiceMap", () => {
  it("põe quem chama à esquerda e o banco na última coluna", () => {
    const { nodes } = layoutServiceMap(
      [node("loja-api"), node("loja-worker"), node("db:postgresql", "database")],
      [edge("loja-worker", "loja-api"), edge("loja-api", "db:postgresql")],
    );
    const x = Object.fromEntries(nodes.map((n) => [n.id, n.x]));
    expect(x["loja-worker"]).toBeLessThan(x["loja-api"]!);
    expect(x["loja-api"]).toBeLessThan(x["db:postgresql"]!);
  });

  it("empilha nós da mesma coluna e não trava com ciclos", () => {
    const { nodes, height } = layoutServiceMap(
      [node("a"), node("b"), node("c")],
      [edge("a", "b"), edge("b", "a"), edge("a", "c")],
    );
    expect(nodes).toHaveLength(3);
    const b = nodes.find((n) => n.id === "b")!;
    const c = nodes.find((n) => n.id === "c")!;
    expect(b.x).toBe(c.x);
    expect(b.y).not.toBe(c.y);
    expect(height).toBeGreaterThan(b.y);
  });

  it("curva de volta (ciclo) contorna por baixo", () => {
    const { nodes } = layoutServiceMap([node("a"), node("b")], [edge("a", "b")]);
    const [a, b] = nodes;
    expect(edgePath(a!, b!)).toMatch(/^M\d+ \d+ C/);
    expect(edgePath(b!, a!)).toContain(" C");
  });
});

describe("errorRate", () => {
  it("arredonda e trata zero chamadas", () => {
    expect(errorRate(1, 3)).toBe("33%");
    expect(errorRate(0, 0)).toBe("0%");
  });
});
