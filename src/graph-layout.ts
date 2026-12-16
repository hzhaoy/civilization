import type { GraphNode, GraphNodeType } from "./types.ts";

export interface PositionedGraphNode extends GraphNode {
  readonly x: number;
  readonly y: number;
}

export interface GraphNodeFootprint {
  readonly width: number;
  readonly height: number;
}

// Render normalized x/y coordinates against this scrollable or scaled virtual canvas.
export const GRAPH_LAYOUT_VIEWPORT = {
  width: 2000,
  height: 1200,
} as const;

export const GRAPH_LAYOUT_GAP = 8;

export const GRAPH_NODE_FOOTPRINTS = {
  standard: { width: 82, height: 82 },
  focus: { width: 118, height: 118 },
  theme: { width: 104, height: 104 },
} as const satisfies Readonly<Record<string, GraphNodeFootprint>>;

const TYPE_ANGLES: Readonly<Record<GraphNodeType, number>> = {
  theme: -90,
  person: -25,
  institution: 35,
  event: 100,
  place: 165,
  episode: 220,
};

const TYPE_ORDER: readonly GraphNodeType[] = [
  "theme",
  "person",
  "institution",
  "event",
  "place",
  "episode",
];

const THEME_CENTERS = [
  { x: 25, y: 28 },
  { x: 75, y: 28 },
  { x: 25, y: 72 },
  { x: 75, y: 72 },
] as const;

const collator = new Intl.Collator("zh-CN");
const SLOT_STEP = { x: 104, y: 96 } as const;

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function position(node: GraphNode, x: number, y: number): PositionedGraphNode {
  return {
    ...node,
    x: clamp(Number(x.toFixed(4)), 5, 95),
    y: clamp(Number(y.toFixed(4)), 8, 92),
  };
}

export function getGraphNodeFootprint(
  node: GraphNode,
  focusId?: string,
): GraphNodeFootprint {
  if (node.id === focusId) return GRAPH_NODE_FOOTPRINTS.focus;
  if (node.type === "theme") return GRAPH_NODE_FOOTPRINTS.theme;
  return GRAPH_NODE_FOOTPRINTS.standard;
}

function compareIds(left: GraphNode, right: GraphNode): number {
  return (
    collator.compare(left.id, right.id) ||
    (left.id < right.id ? -1 : left.id > right.id ? 1 : 0)
  );
}

interface PixelPosition {
  readonly node: GraphNode;
  readonly x: number;
  readonly y: number;
  readonly footprint: GraphNodeFootprint;
}

interface PixelPoint {
  readonly x: number;
  readonly y: number;
}

function toPositionedNode(pixelPosition: PixelPosition): PositionedGraphNode {
  return position(
    pixelPosition.node,
    pixelPosition.x / GRAPH_LAYOUT_VIEWPORT.width * 100,
    pixelPosition.y / GRAPH_LAYOUT_VIEWPORT.height * 100,
  );
}

function normalizedPoint(x: number, y: number): PixelPoint {
  return {
    x: x / 100 * GRAPH_LAYOUT_VIEWPORT.width,
    y: y / 100 * GRAPH_LAYOUT_VIEWPORT.height,
  };
}

function pointsOverlap(
  point: PixelPoint,
  footprint: GraphNodeFootprint,
  placed: PixelPosition,
): boolean {
  return (
    Math.abs(point.x - placed.x) <
      (footprint.width + placed.footprint.width) / 2 + GRAPH_LAYOUT_GAP &&
    Math.abs(point.y - placed.y) <
      (footprint.height + placed.footprint.height) / 2 + GRAPH_LAYOUT_GAP
  );
}

function candidateGrid(): PixelPoint[] {
  const points: PixelPoint[] = [];
  const minimumX = GRAPH_LAYOUT_VIEWPORT.width * 0.05;
  const maximumX = GRAPH_LAYOUT_VIEWPORT.width * 0.95;
  const minimumY = GRAPH_LAYOUT_VIEWPORT.height * 0.08;
  const maximumY = GRAPH_LAYOUT_VIEWPORT.height * 0.92;
  for (let y = minimumY; y <= maximumY; y += SLOT_STEP.y) {
    for (let x = minimumX; x <= maximumX; x += SLOT_STEP.x) {
      points.push({ x, y });
    }
  }
  return points;
}

const GRID_POINTS = candidateGrid();

function normalizedDistance(point: PixelPoint, center: PixelPoint): number {
  return Math.hypot(
    (point.x - center.x) / GRAPH_LAYOUT_VIEWPORT.width * 100,
    (point.y - center.y) / GRAPH_LAYOUT_VIEWPORT.height * 100,
  );
}

function angleDistance(left: number, right: number): number {
  const difference = Math.abs(left - right) % 360;
  return Math.min(difference, 360 - difference);
}

function pointAngle(point: PixelPoint, center: PixelPoint): number {
  return Math.atan2(point.y - center.y, point.x - center.x) * 180 / Math.PI;
}

function squaredDistance(left: PixelPoint, right: PixelPoint): number {
  return (left.x - right.x) ** 2 + (left.y - right.y) ** 2;
}

function placeFromCandidates(
  nodes: readonly GraphNode[],
  candidates: readonly PixelPoint[],
  placed: PixelPosition[],
  focusId?: string,
): void {
  for (const node of nodes) {
    const footprint = getGraphNodeFootprint(node, focusId);
    const point = candidates.find((candidate) =>
      placed.every((existing) => !pointsOverlap(candidate, footprint, existing)),
    );
    if (!point) throw new Error(`graph layout capacity exceeded for ${node.id}`);
    placed.push({ node, x: point.x, y: point.y, footprint });
  }
}

export function layoutRadialGraph(
  nodes: readonly GraphNode[],
  focusId: string,
): PositionedGraphNode[] {
  const focus = nodes.find((node) => node.id === focusId);
  const center = normalizedPoint(50, 50);
  const radialCandidates = GRID_POINTS.filter((point) => {
    const radius = normalizedDistance(point, center);
    return radius >= 24 && radius <= 38;
  });
  const placed: PixelPosition[] = [];
  if (focus) {
    placed.push({
      node: focus,
      ...center,
      footprint: getGraphNodeFootprint(focus, focusId),
    });
  }

  for (const type of TYPE_ORDER) {
    const group = nodes
      .filter((node) => node.id !== focusId && node.type === type)
      .toSorted(compareIds);
    const baseAngle = TYPE_ANGLES[type];
    const candidates = radialCandidates.toSorted((left, right) => {
      const angleOrder =
        angleDistance(pointAngle(left, center), baseAngle) -
        angleDistance(pointAngle(right, center), baseAngle);
      return (
        angleOrder ||
        squaredDistance(left, center) - squaredDistance(right, center) ||
        left.y - right.y ||
        left.x - right.x
      );
    });
    placeFromCandidates(group, candidates, placed, focusId);
  }

  return placed.map(toPositionedNode);
}

function overlapCount(left: readonly number[], right: ReadonlySet<number>): number {
  let count = 0;
  for (const year of left) {
    if (right.has(year)) count += 1;
  }
  return count;
}

export function layoutThemeOverview(
  nodes: readonly GraphNode[],
  themeAnchors: readonly GraphNode[],
): PositionedGraphNode[] {
  const themes = themeAnchors
    .filter((node) => node.type === "theme")
    .toSorted((left, right) => collator.compare(left.label, right.label) || compareIds(left, right));
  const activeThemes = themes.slice(0, THEME_CENTERS.length);
  const themeYears = activeThemes.map((theme) => new Set(theme.linkedEpisodeYears));
  const groups = activeThemes.map(() => [] as GraphNode[]);
  const visibleNodeIds = new Set(nodes.map((node) => node.id));

  for (const node of nodes.filter((candidate) => candidate.type !== "theme").toSorted(compareIds)) {
    let bestOverlap = -1;
    const candidateThemeIndexes: number[] = [];
    for (const [themeIndex, years] of themeYears.entries()) {
      const overlap = overlapCount(node.linkedEpisodeYears, years);
      if (overlap > bestOverlap) {
        bestOverlap = overlap;
        candidateThemeIndexes.length = 0;
        candidateThemeIndexes.push(themeIndex);
      } else if (overlap === bestOverlap) {
        candidateThemeIndexes.push(themeIndex);
      }
    }
    const bestThemeIndex = candidateThemeIndexes.toSorted(
      (left, right) => (groups[left]?.length ?? 0) - (groups[right]?.length ?? 0) || left - right,
    )[0] ?? 0;
    groups[bestThemeIndex]?.push(node);
  }

  const placed: PixelPosition[] = [];
  for (const [index, theme] of activeThemes.entries()) {
    if (!visibleNodeIds.has(theme.id)) continue;
    const center = THEME_CENTERS[index];
    if (!center) continue;
    const point = normalizedPoint(center.x, center.y);
    placed.push({
      node: theme,
      ...point,
      footprint: getGraphNodeFootprint(theme),
    });
  }
  for (const [themeIndex, group] of groups.entries()) {
    const center = THEME_CENTERS[themeIndex];
    if (!center) continue;
    const centerPoint = normalizedPoint(center.x, center.y);
    const candidates = GRID_POINTS.toSorted(
      (left, right) =>
        squaredDistance(left, centerPoint) - squaredDistance(right, centerPoint) ||
        left.y - right.y ||
        left.x - right.x,
    );
    placeFromCandidates(group, candidates, placed);
  }

  return placed.map(toPositionedNode);
}
