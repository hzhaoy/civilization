import type { GraphData, GraphEdge, GraphNode, GraphNodeType } from "./types.ts";

export interface GraphIndex {
  readonly data: GraphData;
  readonly nodesById: ReadonlyMap<string, GraphNode>;
  readonly edgesByNodeId: ReadonlyMap<string, readonly GraphEdge[]>;
}

export interface GraphView {
  readonly focus: GraphNode | null;
  readonly nodes: readonly GraphNode[];
  readonly edges: readonly GraphEdge[];
  readonly hiddenCounts: Readonly<Partial<Record<GraphNodeType, number>>>;
}

export interface GraphFilters {
  readonly theme?: string;
  readonly types?: ReadonlySet<GraphNodeType>;
  readonly from?: number;
  readonly to?: number;
}

const NODE_TYPE_ORDER: readonly GraphNodeType[] = [
  "theme",
  "person",
  "institution",
  "event",
  "place",
  "episode",
];

const EPISODE_LIMITS: Readonly<Record<GraphNodeType, number>> = {
  theme: 4,
  person: 6,
  institution: 4,
  event: 4,
  place: 3,
  episode: 3,
};

const collator = new Intl.Collator("zh-CN");
const NODE_TYPE_RANK = new Map(NODE_TYPE_ORDER.map((type, rank) => [type, rank]));

function compareStrings(left: string, right: string): number {
  return collator.compare(left, right) || (left < right ? -1 : left > right ? 1 : 0);
}

function compareLabels(left: GraphNode, right: GraphNode): number {
  return compareStrings(left.label, right.label) || compareStrings(left.id, right.id);
}

function compareRankedNodes(left: GraphNode, right: GraphNode): number {
  const typeOrder = (NODE_TYPE_RANK.get(left.type) ?? 0) - (NODE_TYPE_RANK.get(right.type) ?? 0);
  if (typeOrder !== 0) return typeOrder;
  if (left.type === "episode") {
    return (left.year ?? 0) - (right.year ?? 0) || compareLabels(left, right);
  }
  return right.weight - left.weight || compareLabels(left, right);
}

function compareFocusedNodes(left: GraphNode, right: GraphNode): number {
  if (left.type !== "episode" && right.type !== "episode") {
    return right.weight - left.weight || compareLabels(left, right);
  }
  return compareRankedNodes(left, right);
}

function compareOverviewNodes(left: GraphNode, right: GraphNode): number {
  const weightOrder = right.weight - left.weight;
  if (weightOrder !== 0) return weightOrder;
  const typeOrder = (NODE_TYPE_RANK.get(left.type) ?? 0) - (NODE_TYPE_RANK.get(right.type) ?? 0);
  if (typeOrder !== 0) return typeOrder;
  if (left.type === "episode") {
    return (left.year ?? 0) - (right.year ?? 0) || compareLabels(left, right);
  }
  return compareLabels(left, right);
}

function normalizeLimit(limit: number | undefined, fallback: number): number {
  if (limit === undefined || !Number.isFinite(limit)) return fallback;
  return Math.max(0, Math.floor(limit));
}

function normalizeBoundedLimit(
  limit: number | undefined,
  fallback: number,
  maximum: number,
): number {
  return Math.min(maximum, normalizeLimit(limit, fallback));
}

function visibleEdges(index: GraphIndex, nodeIds: ReadonlySet<string>): GraphEdge[] {
  const edges = new Map<string, GraphEdge>();
  for (const nodeId of nodeIds) {
    for (const edge of index.edgesByNodeId.get(nodeId) ?? []) {
      if (nodeIds.has(edge.source) && nodeIds.has(edge.target)) edges.set(edge.id, edge);
    }
  }
  return [...edges.values()].toSorted((left, right) => compareStrings(left.id, right.id));
}

function directFocusEdges(
  index: GraphIndex,
  nodeIds: ReadonlySet<string>,
  focusId: string,
): GraphEdge[] {
  const edges = new Map<string, GraphEdge>();
  for (const edge of index.edgesByNodeId.get(focusId) ?? []) {
    if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target)) continue;
    const endpoints = [edge.source, edge.target].toSorted(compareStrings).join("|");
    edges.set(`${endpoints}|${edge.type}`, edge);
  }
  return [...edges.values()].toSorted((left, right) => compareStrings(left.id, right.id));
}

function emptyView(): GraphView {
  return { focus: null, nodes: [], edges: [], hiddenCounts: {} };
}

export function buildGraphIndex(data: GraphData): GraphIndex {
  const nodesById = new Map(data.nodes.map((node) => [node.id, node]));
  const mutableEdges = new Map<string, GraphEdge[]>();

  for (const node of data.nodes) mutableEdges.set(node.id, []);
  for (const edge of data.edges) {
    mutableEdges.get(edge.source)?.push(edge);
    if (edge.target !== edge.source) mutableEdges.get(edge.target)?.push(edge);
  }

  const edgesByNodeId = new Map<string, readonly GraphEdge[]>();
  for (const [nodeId, edges] of mutableEdges) {
    edgesByNodeId.set(
      nodeId,
      edges.toSorted((left, right) => compareStrings(left.id, right.id)),
    );
  }

  return { data, nodesById, edgesByNodeId };
}

export function getEpisodeNeighborhood(index: GraphIndex, year: number): GraphView {
  const focus = index.nodesById.get(`episode:${year}`);
  if (!focus || focus.type !== "episode") return emptyView();

  const grouped = new Map<GraphNodeType, GraphNode[]>();
  for (const nodeId of index.data.adjacency[focus.id] ?? []) {
    const node = index.nodesById.get(nodeId);
    if (!node) continue;
    const nodes = grouped.get(node.type) ?? [];
    nodes.push(node);
    grouped.set(node.type, nodes);
  }

  const selected: GraphNode[] = [focus];
  const hiddenCounts: Partial<Record<GraphNodeType, number>> = {};
  for (const type of NODE_TYPE_ORDER) {
    if (type === "episode") continue;
    const nodes = (grouped.get(type) ?? []).toSorted(compareRankedNodes);
    const limit = EPISODE_LIMITS[type];
    selected.push(...nodes.slice(0, limit));
    if (nodes.length > limit) hiddenCounts[type] = nodes.length - limit;
  }

  const nodeIds = new Set(selected.map((node) => node.id));
  return {
    focus,
    nodes: selected,
    edges: directFocusEdges(index, nodeIds, focus.id),
    hiddenCounts,
  };
}

export function getFocusedNeighborhood(
  index: GraphIndex,
  focusId: string,
  limit?: number,
): GraphView {
  const focus = index.nodesById.get(focusId);
  if (!focus) return emptyView();

  const neighbors = (index.data.adjacency[focus.id] ?? [])
    .map((nodeId) => index.nodesById.get(nodeId))
    .filter((node): node is GraphNode => node !== undefined)
    .toSorted(compareFocusedNodes);
  const boundedLimit = normalizeBoundedLimit(limit, 40, 40);
  const visibleNeighbors = neighbors.slice(0, boundedLimit);
  const hiddenCounts: Partial<Record<GraphNodeType, number>> = {};

  for (const node of neighbors.slice(boundedLimit)) {
    hiddenCounts[node.type] = (hiddenCounts[node.type] ?? 0) + 1;
  }

  const nodes = [focus, ...visibleNeighbors];
  const nodeIds = new Set(nodes.map((node) => node.id));
  return {
    focus,
    nodes,
    edges: directFocusEdges(index, nodeIds, focus.id),
    hiddenCounts,
  };
}

function interleave<T>(left: readonly T[], right: readonly T[]): T[] {
  const result: T[] = [];
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const leftItem = left[index];
    const rightItem = right[index];
    if (leftItem !== undefined) result.push(leftItem);
    if (rightItem !== undefined) result.push(rightItem);
  }
  return result;
}

function overviewCandidates(index: GraphIndex, theme: GraphNode): GraphNode[] {
  const episodes = (index.data.adjacency[theme.id] ?? [])
    .map((nodeId) => index.nodesById.get(nodeId))
    .filter((node): node is GraphNode => node?.type === "episode")
    .toSorted(compareOverviewNodes);
  const entities = new Map<string, GraphNode>();

  for (const episode of episodes) {
    for (const nodeId of index.data.adjacency[episode.id] ?? []) {
      const node = index.nodesById.get(nodeId);
      if (node && node.type !== "episode" && node.type !== "theme") entities.set(node.id, node);
    }
  }

  return interleave(
    episodes,
    [...entities.values()].toSorted(compareOverviewNodes),
  );
}

export function getThemeOverview(index: GraphIndex, limit?: number): GraphView {
  const themes = index.data.nodes
    .filter((node) => node.type === "theme")
    .toSorted(compareLabels)
    .slice(0, 80);
  const boundedLimit = Math.min(80, Math.max(themes.length, normalizeLimit(limit, 80)));
  const queues = themes.map((theme) => overviewCandidates(index, theme));
  const selected = [...themes];
  const selectedIds = new Set(selected.map((node) => node.id));
  let added = true;

  while (selected.length < boundedLimit && added) {
    added = false;
    for (const queue of queues) {
      let candidate = queue.shift();
      while (candidate && selectedIds.has(candidate.id)) candidate = queue.shift();
      if (!candidate) continue;

      selected.push(candidate);
      selectedIds.add(candidate.id);
      added = true;
      if (selected.length >= boundedLimit) break;
    }
  }

  return {
    focus: null,
    nodes: selected,
    edges: visibleEdges(index, selectedIds),
    hiddenCounts: {},
  };
}

function normalizedSearchFields(node: GraphNode): string[] {
  const fields = [node.label, node.subtitle];
  if (node.year !== undefined) fields.push(String(node.year));
  if (node.linkedEpisodeYears.length > 0) fields.push(node.linkedEpisodeYears.join(" "));
  return fields.map((field) => field.toLocaleLowerCase("zh-CN"));
}

export function searchGraphNodes(index: GraphIndex, term: string, limit?: number): GraphNode[] {
  const normalizedTerm = term.trim().toLocaleLowerCase("zh-CN");
  if (!normalizedTerm) return [];

  const matches: { readonly node: GraphNode; readonly rank: number }[] = [];
  for (const node of index.data.nodes) {
    const fields = normalizedSearchFields(node);
    const rank = fields.some((field) => field === normalizedTerm)
      ? 0
      : fields.some((field) => field.startsWith(normalizedTerm))
        ? 1
        : fields.some((field) => field.includes(normalizedTerm))
          ? 2
          : -1;
    if (rank >= 0) matches.push({ node, rank });
  }

  return matches
    .toSorted(
      (left, right) =>
        left.rank - right.rank ||
        right.node.weight - left.node.weight ||
        compareLabels(left.node, right.node),
    )
    .slice(0, normalizeBoundedLimit(limit, 20, 20))
    .map(({ node }) => node);
}

export function filterGraphNodes(
  nodes: readonly GraphNode[],
  filters: GraphFilters,
): GraphNode[] {
  const theme = filters.theme
    ? nodes.find((node) => node.type === "theme" && node.label === filters.theme)
    : undefined;
  if (filters.theme && !theme) return [];

  const themeYears = theme ? new Set(theme.linkedEpisodeYears) : null;
  return nodes.filter((node) => {
    if (filters.types && !filters.types.has(node.type)) return false;
    if (themeYears === null && filters.from === undefined && filters.to === undefined) return true;

    const years = node.type === "episode" && node.year !== undefined
      ? [node.year]
      : node.linkedEpisodeYears;
    return years.some(
      (year) =>
        (filters.from === undefined || year >= filters.from) &&
        (filters.to === undefined || year <= filters.to) &&
        (themeYears === null || themeYears.has(year)),
    );
  });
}

function episodeMatchesRange(node: GraphNode, filters: GraphFilters): boolean {
  return (
    node.type === "episode" &&
    node.year !== undefined &&
    (filters.from === undefined || node.year >= filters.from) &&
    (filters.to === undefined || node.year <= filters.to)
  );
}

export function filterGraphView(
  index: GraphIndex,
  view: GraphView,
  filters: GraphFilters,
): GraphView {
  const themeCandidate = filters.theme
    ? index.nodesById.get(`theme:${filters.theme}`)
    : undefined;
  const theme = themeCandidate?.type === "theme" ? themeCandidate : undefined;
  if (filters.theme && !theme) return emptyView();

  const candidateEpisodeIds = theme
    ? index.data.adjacency[theme.id] ?? []
    : index.data.nodes
        .filter((node) => node.type === "episode")
        .map((node) => node.id);
  const eligibleEpisodeIds = new Set(
    candidateEpisodeIds.filter((nodeId) => {
      const node = index.nodesById.get(nodeId);
      return node !== undefined && episodeMatchesRange(node, filters);
    }),
  );
  const nodes = view.nodes.filter((node) => {
    if (filters.types && !filters.types.has(node.type)) return false;
    if (!theme && filters.from === undefined && filters.to === undefined) return true;
    if (node.type === "episode") return eligibleEpisodeIds.has(node.id);
    if (node.type === "theme" && theme && node.id !== theme.id) return false;
    return (index.data.adjacency[node.id] ?? []).some((nodeId) =>
      eligibleEpisodeIds.has(nodeId),
    );
  });
  const nodeIds = new Set(nodes.map((node) => node.id));

  return {
    focus: view.focus && nodeIds.has(view.focus.id) ? view.focus : null,
    nodes,
    edges: visibleEdges(index, nodeIds),
    hiddenCounts: {},
  };
}
