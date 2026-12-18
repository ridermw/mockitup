import { describe, expect, it } from 'vitest';
import { MAX_PER_ROW, NODE_SPACING, ROW_SPACING, layoutNodes, type LayoutNodeInput } from '../src/core/layout.js';

const MIN_DISTANCE = 2.2;

function minPairDistance(nodes: LayoutNodeInput[], positions: Record<string, { position: [number, number] }>): number {
  let min = Infinity;
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      if (nodes[i].layer !== nodes[j].layer) continue;
      const a = positions[nodes[i].id].position;
      const b = positions[nodes[j].id].position;
      min = Math.min(min, Math.hypot(a[0] - b[0], a[1] - b[1]));
    }
  }
  return min;
}

const layers = [
  { id: 'top', order: 1 },
  { id: 'bottom', order: 0 },
];

describe('layoutNodes', () => {
  it('is deterministic', () => {
    const nodes: LayoutNodeInput[] = [
      { id: 'a', layer: 'top' },
      { id: 'b', layer: 'top' },
      { id: 'c', layer: 'bottom' },
      { id: 'd', layer: 'bottom' },
    ];
    const flows = [
      { from: 'a', to: 'd' },
      { from: 'b', to: 'c' },
    ];
    const first = layoutNodes(nodes, layers, flows);
    const second = layoutNodes(nodes, layers, flows);
    expect(first).toEqual(second);
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
  });

  it('centers a single row of auto nodes', () => {
    const r = layoutNodes(
      [
        { id: 'a', layer: 'top' },
        { id: 'b', layer: 'top' },
        { id: 'c', layer: 'top' },
      ],
      layers,
      [],
    );
    expect(Object.values(r.positions).map((p) => p.position)).toEqual([
      [-NODE_SPACING, 0],
      [0, 0],
      [NODE_SPACING, 0],
    ]);
    expect(Object.values(r.positions).every((p) => p.source === 'auto')).toBe(true);
    expect(r.warnings).toEqual([]);
  });

  it('orders nodes to reduce crossings using connected neighbors', () => {
    const r = layoutNodes(
      [
        { id: 'a', layer: 'top' },
        { id: 'b', layer: 'top' },
        { id: 'c', layer: 'bottom' },
        { id: 'd', layer: 'bottom' },
      ],
      layers,
      [
        { from: 'a', to: 'd' },
        { from: 'b', to: 'c' },
      ],
    );
    const x = (id: string) => r.positions[id].position[0];
    expect(Math.sign(x('a') - x('b'))).toBe(Math.sign(x('d') - x('c')));
  });

  it('never overlaps auto nodes in a layer, even with many nodes', () => {
    const nodes: LayoutNodeInput[] = Array.from({ length: 17 }, (_, i) => ({ id: `n${i}`, layer: i % 2 ? 'top' : 'bottom' }));
    const flows = nodes.slice(1).map((n, i) => ({ from: nodes[i].id, to: n.id }));
    const r = layoutNodes(nodes, layers, flows);
    expect(Object.keys(r.positions)).toHaveLength(17);
    expect(minPairDistance(nodes, r.positions)).toBeGreaterThanOrEqual(MIN_DISTANCE);
  });

  it('pushes auto nodes away from explicit positions', () => {
    const nodes: LayoutNodeInput[] = [
      { id: 'fixed', layer: 'top', position: [0, 0] },
      { id: 'a', layer: 'top' },
      { id: 'b', layer: 'top' },
      { id: 'c', layer: 'top' },
    ];
    const r = layoutNodes(nodes, layers, []);
    expect(minPairDistance(nodes, r.positions)).toBeGreaterThanOrEqual(MIN_DISTANCE);
  });

  it('respects explicit positions exactly', () => {
    const r = layoutNodes(
      [
        { id: 'a', layer: 'top', position: [7.25, -3] },
        { id: 'b', layer: 'top' },
      ],
      layers,
      [],
    );
    expect(r.positions.a).toEqual({ position: [7.25, -3], source: 'explicit' });
    expect(r.positions.b.source).toBe('auto');
  });

  it('warns about overlapping explicit positions in the same layer only', () => {
    const overlap = layoutNodes(
      [
        { id: 'a', layer: 'top', position: [0, 0] },
        { id: 'b', layer: 'top', position: [1, 1] },
      ],
      layers,
      [],
    );
    expect(overlap.warnings.map((w) => [w.code, w.severity])).toEqual([['W_POSITION_OVERLAP', 'warning']]);
    expect(overlap.warnings[0].message).toMatch(/"b"/);

    const otherLayer = layoutNodes(
      [
        { id: 'a', layer: 'top', position: [0, 0] },
        { id: 'b', layer: 'bottom', position: [0, 0] },
      ],
      layers,
      [],
    );
    expect(otherLayer.warnings).toEqual([]);
  });

  it(`wraps auto nodes into rows of at most ${MAX_PER_ROW}`, () => {
    const count = MAX_PER_ROW * 2 + 2;
    const nodes: LayoutNodeInput[] = Array.from({ length: count }, (_, i) => ({ id: `n${i}`, layer: 'top' }));
    const r = layoutNodes(nodes, layers, []);
    const rows = new Map<number, number>();
    for (const { position } of Object.values(r.positions)) rows.set(position[1], (rows.get(position[1]) ?? 0) + 1);
    expect([...rows.keys()].sort((a, b) => a - b)).toEqual([-ROW_SPACING, 0, ROW_SPACING]);
    expect([...rows.values()].every((n) => n <= MAX_PER_ROW)).toBe(true);
    expect(rows.get(ROW_SPACING)).toBe(2);
    expect(minPairDistance(nodes, r.positions)).toBeGreaterThanOrEqual(MIN_DISTANCE);
  });

  it('ignores self-loops and nodes in undeclared layers', () => {
    const r = layoutNodes(
      [
        { id: 'a', layer: 'top' },
        { id: 'stray', layer: 'nowhere' },
      ],
      layers,
      [{ from: 'a', to: 'a' }],
    );
    expect(r.positions.a.position).toEqual([0, 0]);
    expect(r.positions.stray).toBeUndefined();
  });
});
