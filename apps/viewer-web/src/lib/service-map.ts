import type { ServiceMapEdge, ServiceMapNode } from "../api/types";

/** Tamanho de um nó e espaço entre colunas e linhas do mapa, em unidades do SVG. */
export const NODE_W = 184;
export const NODE_H = 64;
const COL_GAP = 96;
const ROW_GAP = 28;
const PAD = 16;

export interface PlacedNode extends ServiceMapNode {
  x: number;
  y: number;
}

export interface MapLayout {
  nodes: PlacedNode[];
  width: number;
  height: number;
}

/**
 * Posiciona os nós em camadas, da esquerda (quem chama) para a direita (quem é chamado): a coluna de
 * um nó é o caminho mais longo que chega até ele. Num ciclo (A → B → A), a aresta que volta é
 * ignorada no cálculo das colunas e desenhada por baixo.
 */
export function layoutServiceMap(nodes: ServiceMapNode[], edges: ServiceMapEdge[]): MapLayout {
  const ids = new Set(nodes.map((n) => n.id));
  const out = new Map<string, string[]>(nodes.map((n) => [n.id, []]));
  const incoming = new Map<string, number>(nodes.map((n) => [n.id, 0]));
  for (const { source, target } of edges) {
    if (!ids.has(source) || !ids.has(target) || source === target) continue;
    out.get(source)!.push(target);
    incoming.set(target, incoming.get(target)! + 1);
  }

  // Busca em profundidade a partir de quem ninguém chama; a ordem de saída invertida é topológica
  // (sem as arestas de volta, que apontam para um nó ainda na pilha).
  const state = new Map<string, "open" | "done">();
  const order: string[] = [];
  const forward: [string, string][] = [];
  const visit = (id: string) => {
    state.set(id, "open");
    for (const next of out.get(id)!) {
      if (state.get(next) === "open") continue;
      forward.push([id, next]);
      if (!state.has(next)) visit(next);
    }
    state.set(id, "done");
    order.push(id);
  };
  const roots = [...nodes].sort((a, b) => incoming.get(a.id)! - incoming.get(b.id)!);
  for (const { id } of roots) if (!state.has(id)) visit(id);

  const column = new Map(nodes.map((n) => [n.id, 0]));
  const position = new Map(order.map((id, i) => [id, order.length - 1 - i]));
  forward.sort((a, b) => position.get(a[0])! - position.get(b[0])!);
  for (const [from, to] of forward) {
    column.set(to, Math.max(column.get(to)!, column.get(from)! + 1));
  }

  const columns: ServiceMapNode[][] = [];
  for (const node of nodes) (columns[column.get(node.id)!] ??= []).push(node);
  const rows = Math.max(1, ...columns.map((c) => c?.length ?? 0));
  const height = PAD * 2 + rows * NODE_H + (rows - 1) * ROW_GAP;

  const placed = columns.flatMap((list, col) => {
    if (!list) return [];
    // Centraliza a coluna na altura do mapa.
    const used = list.length * NODE_H + (list.length - 1) * ROW_GAP;
    const top = (height - used) / 2;
    return list.map((node, row) => ({
      ...node,
      x: PAD + col * (NODE_W + COL_GAP),
      y: top + row * (NODE_H + ROW_GAP),
    }));
  });
  const width = PAD * 2 + columns.length * NODE_W + Math.max(0, columns.length - 1) * COL_GAP;
  return { nodes: placed, width: Math.max(width, NODE_W + PAD * 2), height };
}

/** Curva da aresta: da borda direita de quem chama até a borda esquerda de quem é chamado. */
export function edgePath(from: PlacedNode, to: PlacedNode): string {
  const x1 = from.x + NODE_W;
  const y1 = from.y + NODE_H / 2;
  const x2 = to.x;
  const y2 = to.y + NODE_H / 2;
  if (x2 <= x1) {
    // Chamada "para trás" (ciclo): contorna por baixo dos nós.
    const bottom = Math.max(from.y, to.y) + NODE_H + 18;
    return `M${x1} ${y1} C${x1 + 40} ${bottom} ${x2 - 40} ${bottom} ${x2} ${y2}`;
  }
  const mid = (x1 + x2) / 2;
  return `M${x1} ${y1} C${mid} ${y1} ${mid} ${y2} ${x2} ${y2}`;
}

/** Taxa de erro em porcentagem inteira ("12%"), ou "0%". */
export function errorRate(errors: number, total: number): string {
  return total > 0 ? `${Math.round((errors / total) * 100)}%` : "0%";
}
