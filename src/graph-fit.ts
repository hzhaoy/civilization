import type { PositionedGraphNode } from "./graph-layout.ts";

export interface GraphGrid {
  readonly columns: number;
  readonly rows: number;
  readonly capacity: number;
}

// Every cell can hold the largest plotted node including its focus ring.
// Keep the focus on an exact center point even on very wide screens.
export function graphGrid(width: number, height: number, focused: boolean): GraphGrid {
  function cells(pixels: number) {
    const count = Math.max(1, Math.floor(pixels / 112));
    return focused && count % 2 === 0 ? count - 1 : count;
  }
  const columns = cells(width);
  const rows = cells(height);
  return { columns, rows, capacity: Math.min(32, columns * rows) };
}

// Keep the semantic clustering of the virtual layout, snapping to the
// nearest free cell in the actual viewport. Anchors get first choice.
export function fitGraphToGrid(
  nodes: readonly PositionedGraphNode[],
  { columns, rows }: GraphGrid,
): PositionedGraphNode[] {
  const slots = Array.from({ length: columns * rows }, (_, i) => ({
    x: (i % columns + 0.5) / columns * 100,
    y: (Math.floor(i / columns) + 0.5) / rows * 100,
  }));
  return nodes.map((node) => {
    let best = 0;
    let distance = Infinity;
    for (const [index, slot] of slots.entries()) {
      const metric = ((slot.x - node.x) * columns) ** 2 + ((slot.y - node.y) * rows) ** 2;
      if (metric < distance) {
        best = index;
        distance = metric;
      }
    }
    const point = slots.splice(best, 1)[0];
    if (!point) throw new RangeError("Too many nodes for graph grid");
    return { ...node, ...point };
  });
}
