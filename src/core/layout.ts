import type { Diagnostic } from './types.js';

export interface LayoutNodeInput {
  id: string;
  layer: string;
  position?: [number, number];
}

export interface LayoutResult {
  positions: Record<string, { position: [number, number]; source: 'explicit' | 'auto' }>;
  warnings: Diagnostic[];
}

export const NODE_SPACING = 3.4;
export const ROW_SPACING = 3.0;
export const MAX_PER_ROW = 5;
const MIN_DISTANCE = 2.2;

/**
 * Deterministic layered layout.
 * 1. Order nodes in each layer by the barycenter of their connected nodes in other layers.
 * 2. Place auto nodes on a centered grid (at most MAX_PER_ROW per row).
 * 3. Push auto nodes along +x until they keep MIN_DISTANCE from every placed node in the layer.
 */
export function layoutNodes(
  nodes: LayoutNodeInput[],
  layers: { id: string; order: number }[],
  flows: { from: string; to: string }[],
): LayoutResult {
  const warnings: Diagnostic[] = [];
  const byLayer = new Map<string, LayoutNodeInput[]>();
  for (const l of [...layers].sort((a, b) => a.order - b.order)) byLayer.set(l.id, []);
  for (const n of nodes) byLayer.get(n.layer)?.push(n);

  const neighbors = new Map<string, Set<string>>();
  for (const n of nodes) neighbors.set(n.id, new Set());
  for (const f of flows) {
    if (f.from === f.to) continue;
    neighbors.get(f.from)?.add(f.to);
    neighbors.get(f.to)?.add(f.from);
  }

  const rank = new Map<string, number>();
  for (const list of byLayer.values()) {
    list.forEach((n, i) => rank.set(n.id, list.length > 1 ? i / (list.length - 1) : 0.5));
  }
  const nodeLayer = new Map(nodes.map((n) => [n.id, n.layer]));

  for (let sweep = 0; sweep < 4; sweep++) {
    for (const [layerId, list] of byLayer) {
      const scored = list.map((n, i) => {
        const others = [...(neighbors.get(n.id) ?? [])].filter((o) => nodeLayer.get(o) !== layerId);
        const score = others.length ? others.reduce((s, o) => s + (rank.get(o) ?? 0.5), 0) / others.length : rank.get(n.id) ?? 0.5;
        return { n, score, i };
      });
      scored.sort((a, b) => a.score - b.score || a.i - b.i);
      byLayer.set(
        layerId,
        scored.map((s) => s.n),
      );
      scored.forEach((s, i) => rank.set(s.n.id, scored.length > 1 ? i / (scored.length - 1) : 0.5));
    }
  }

  const positions: LayoutResult['positions'] = {};
  for (const list of byLayer.values()) {
    const placed: [number, number][] = [];
    const explicit = list.filter((n) => n.position);
    for (const n of explicit) {
      const p = n.position as [number, number];
      for (const q of placed) {
        if (Math.hypot(p[0] - q[0], p[1] - q[1]) < MIN_DISTANCE) {
          warnings.push({
            severity: 'warning',
            code: 'W_POSITION_OVERLAP',
            message: `Node "${n.id}" position [${p.join(', ')}] overlaps another node in layer "${n.layer}". Increase the distance to at least ${MIN_DISTANCE}.`,
            section: 'Scope',
          });
          break;
        }
      }
      placed.push(p);
      positions[n.id] = { position: [p[0], p[1]], source: 'explicit' };
    }

    const auto = list.filter((n) => !n.position);
    const rows = Math.ceil(auto.length / MAX_PER_ROW);
    auto.forEach((n, i) => {
      const row = Math.floor(i / MAX_PER_ROW);
      const inRow = row === rows - 1 ? auto.length - row * MAX_PER_ROW : MAX_PER_ROW;
      const col = i % MAX_PER_ROW;
      let x = round((col - (inRow - 1) / 2) * NODE_SPACING);
      const z = round((row - (rows - 1) / 2) * ROW_SPACING);
      let guard = 0;
      while (placed.some((q) => Math.hypot(x - q[0], z - q[1]) < MIN_DISTANCE) && guard++ < 100) {
        x = round(x + NODE_SPACING / 2);
      }
      placed.push([x, z]);
      positions[n.id] = { position: [x, z], source: 'auto' };
    });
  }

  return { positions, warnings };
}

function round(v: number): number {
  return Math.round(v * 1000) / 1000 + 0;
}
