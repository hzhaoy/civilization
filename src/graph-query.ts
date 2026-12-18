import { normalizeSearch } from "./search.ts";
import type { GraphData, GraphEdge, GraphNode, GraphNodeType } from "./types.ts";

export interface GraphIndex {
  readonly data: GraphData;
  readonly aliases: ReadonlyMap<string, readonly string[]>;
  readonly nodesById: ReadonlyMap<string, GraphNode>;
  readonly edgesByNodeId: ReadonlyMap<string, readonly GraphEdge[]>;
}

export interface GraphView {
  readonly focus: GraphNode | null;
  readonly pagination?: { page: number; pages: number; total: number };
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

export function buildGraphIndex(
  data: GraphData,
  aliases: ReadonlyMap<string, readonly string[]> = new Map(),
): GraphIndex {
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

  return { data, nodesById, edgesByNodeId, aliases };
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

function pageOf(nodes: readonly GraphNode[], size: number, requested: number) {
  const pages = size === 0 ? 1 : Math.max(1, Math.ceil(nodes.length / size));
  const page = Math.min(pages, Math.max(1, normalizeLimit(requested, 1)));
  const pagination = pages > 1 ? { page, pages, total: nodes.length } : undefined;
  return { nodes: nodes.slice((page - 1) * size, page * size), pagination };
}

export function getFocusedNeighborhood(
  index: GraphIndex,
  focusId: string,
  limit?: number,
  filters: GraphFilters = {},
  page = 1,
): GraphView {
  const focus = index.nodesById.get(focusId);
  if (!focus) return emptyView();

  // Pin the focus and apply type filters to neighbors only.
  const accept = graphPredicate(index, filters);
  const neighbors = (index.data.adjacency[focus.id] ?? [])
    .map((nodeId) => index.nodesById.get(nodeId))
    .filter((node): node is GraphNode => node !== undefined && accept(node))
    .toSorted(compareFocusedNodes);
  const boundedLimit = normalizeBoundedLimit(limit, 40, 40);
  const visible = pageOf(neighbors, boundedLimit, page);
  const hiddenCounts: Partial<Record<GraphNodeType, number>> = {};

  const ids = new Set(visible.nodes.map((node) => node.id));
  for (const node of neighbors) {
    if (ids.has(node.id)) continue;
    hiddenCounts[node.type] = (hiddenCounts[node.type] ?? 0) + 1;
  }

  const nodes = [focus, ...visible.nodes];
  const nodeIds = new Set(nodes.map((node) => node.id));
  return {
    focus,
    nodes,
    pagination: visible.pagination,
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

function overviewCandidates(index: GraphIndex, theme: GraphNode) {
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

  return { episodes, entities: [...entities.values()].toSorted(compareOverviewNodes) };
}

// A theme's candidates never change for the lifetime of an immutable index.
// Keep each queue intact, then filter before pagination, including late years.
const overviewQueues = new WeakMap<GraphIndex, Map<GraphNode, ReturnType<typeof overviewCandidates>>>();

export function getThemeOverview(
  index: GraphIndex,
  limit?: number,
  filters: GraphFilters = {},
  page = 1,
): GraphView {
  let queues = overviewQueues.get(index);
  if (!queues) {
    const themes = index.data.nodes.filter((node) => node.type === "theme").toSorted(compareLabels);
    queues = new Map(themes.map((theme) => [theme, overviewCandidates(index, theme)]));
    overviewQueues.set(index, queues);
  }
  const accept = graphPredicate(index, filters);
  const themes = [...queues.keys()].filter(accept).slice(0, 80);
  const capacity = Math.max(0, normalizeBoundedLimit(limit, 80, 80) - themes.length);
  const groups: GraphNode[][] = [];
  for (const [theme, group] of queues) {
    if (filters.theme && filters.theme !== theme.label) continue;
    // Interleave after eligibility so a narrow year range still begins with
    // that year's episode, even when many high-weight entities match.
    groups.push(interleave(group.episodes.filter(accept), group.entities.filter(accept)));
  }
  const ranked = new Set<GraphNode>();
  const longest = Math.max(0, ...groups.map((group) => group.length));
  for (let rank = 0; rank < longest; rank++) {
    for (const group of groups) {
      const node = group[rank];
      if (node) ranked.add(node);
    }
  }
  // Include entries with no theme too, so new data remains discoverable.
  for (const node of index.data.nodes) {
    if (node.type !== "theme" && !ranked.has(node) && accept(node)) ranked.add(node);
  }
  const visible = pageOf([...ranked], capacity, page);
  const nodes = [...themes, ...visible.nodes];
  return {
    focus: null,
    nodes,
    pagination: visible.pagination,
    edges: visibleEdges(index, new Set(nodes.map((node) => node.id))),
    hiddenCounts: {},
  };
}

interface SearchTable {
  readonly rows: { node: GraphNode; fields: string[]; text: string }[];
  readonly recent: Map<string, GraphNode[]>;
}
const searchTables = new WeakMap<GraphIndex, SearchTable>();

function searchTable(index: GraphIndex): SearchTable {
  const existing = searchTables.get(index);
  if (existing) return existing;
  const rows = index.data.nodes.map((node) => {
    const fields = [node.label, node.subtitle, ...(index.aliases.get(node.id) ?? [])];
    if (node.year !== undefined) fields.push(String(node.year));
    if (node.linkedEpisodeYears.length) fields.push(node.linkedEpisodeYears.join(" "));
    const normalized = fields.map(normalizeSearch);
    return { node, fields: normalized, text: normalized.join("\u0000") };
  });
  rows.sort((a, b) => b.node.weight - a.node.weight || compareLabels(a.node, b.node));
  const table = { rows, recent: new Map<string, GraphNode[]>() };
  searchTables.set(index, table);
  return table;
}

export function searchGraphNodes(index: GraphIndex, term: string, limit?: number): GraphNode[] {
  const query = normalizeSearch(term);
  if (!query) return [];
  const max = normalizeBoundedLimit(limit, 20, 20);
  const { rows, recent } = searchTable(index);
  const cached = recent.get(query);
  if (cached) return cached.slice(0, max);

  const exact: GraphNode[] = [], prefix: GraphNode[] = [], partial: GraphNode[] = [];
  for (const { node, fields, text } of rows) {
    if (!text.includes(query)) continue;
    let rank = 3;
    for (const field of fields) {
      if (field === query) { rank = 0; break; }
      const at = field.indexOf(query);
      if (at === 0) rank = 1;
      else if (at > 0 && rank === 3) rank = 2;
    }
    if (rank === 0) exact.push(node);
    else if (rank === 1 && prefix.length < 20) prefix.push(node);
    else if (rank === 2 && partial.length < 20) partial.push(node);
    if (exact.length === 20) break;
  }
  const episode = index.nodesById.get("episode:" + query);
  const matches = [...exact, ...prefix, ...partial];
  const result = (episode ? [episode, ...matches.filter((node) => node !== episode)] : matches).slice(0, 20);
  if (query.length <= 128) {
    if (recent.size >= 48) recent.delete(recent.keys().next().value!);
    recent.set(query, result);
  }
  return result.slice(0, max);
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

function graphPredicate(index: GraphIndex, filters: GraphFilters): (node: GraphNode) => boolean {
  if (!filters.theme && filters.from === undefined && filters.to === undefined) {
    return filters.types ? (node) => filters.types!.has(node.type) : () => true;
  }
  const themeCandidate = filters.theme
    ? index.nodesById.get(`theme:${filters.theme}`)
    : undefined;
  const theme = themeCandidate?.type === "theme" ? themeCandidate : undefined;
  if (filters.theme && !theme) return () => false;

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
  return (node) => {
    if (filters.types && !filters.types.has(node.type)) return false;
    if (node.type === "episode") return eligibleEpisodeIds.has(node.id);
    if (node.type === "theme" && theme && node.id !== theme.id) return false;
    return (index.data.adjacency[node.id] ?? []).some((nodeId) =>
      eligibleEpisodeIds.has(nodeId),
    );
  };
}

export function filterGraphView(
  index: GraphIndex,
  view: GraphView,
  filters: GraphFilters,
): GraphView {
  const nodes = view.nodes.filter(graphPredicate(index, filters));
  const nodeIds = new Set(nodes.map((node) => node.id));

  return {
    focus: view.focus && nodeIds.has(view.focus.id) ? view.focus : null,
    nodes,
    edges: visibleEdges(index, nodeIds),
    hiddenCounts: {},
  };
}
