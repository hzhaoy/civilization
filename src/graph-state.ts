import type { GraphNodeType } from "./types.ts";

export interface GraphPageState {
  readonly focus?: string;
  readonly page?: number;
  readonly theme?: string;
  readonly types: ReadonlySet<GraphNodeType>;
  readonly from?: number;
  readonly to?: number;
}

const graphNodeTypes = new Set<GraphNodeType>([
  "episode",
  "theme",
  "person",
  "place",
  "institution",
  "event",
]);

const orderedGraphNodeTypes: readonly GraphNodeType[] = [
  "episode",
  "theme",
  "person",
  "place",
  "institution",
  "event",
];

function parseOptionalInteger(value: string | null): number | undefined {
  if (value === null || value.trim() === "") return undefined;
  const parsed = Number(value);
  return Number.isInteger(parsed) && Number.isFinite(parsed) ? parsed : undefined;
}

function parseTypes(value: string | null): ReadonlySet<GraphNodeType> {
  const types = new Set<GraphNodeType>();
  for (const type of (value ?? "").split(",")) {
    if (graphNodeTypes.has(type as GraphNodeType)) {
      types.add(type as GraphNodeType);
    }
  }
  return types;
}

function sortedTypes(types: ReadonlySet<GraphNodeType>): GraphNodeType[] {
  return orderedGraphNodeTypes.filter((type) => types.has(type));
}

export function parseGraphState(search: string): GraphPageState {
  const params = new URLSearchParams(search);
  const focus = params.get("focus")?.trim() || undefined;
  const page = parseOptionalInteger(params.get("page"));
  const theme = params.get("theme")?.trim() || undefined;

  return {
    focus,
    ...(page && page > 1 ? { page } : {}),
    theme,
    types: parseTypes(params.get("types")),
    from: parseOptionalInteger(params.get("from")),
    to: parseOptionalInteger(params.get("to")),
  };
}

export function serializeGraphState(state: GraphPageState): string {
  const params = new URLSearchParams();
  if (state.focus?.trim()) params.set("focus", state.focus.trim());
  if (state.theme?.trim()) params.set("theme", state.theme.trim());

  const types = sortedTypes(state.types);
  if (types.length > 0) params.set("types", types.join(","));

  if (state.from !== undefined && Number.isFinite(state.from) && Number.isInteger(state.from)) {
    params.set("from", String(state.from));
  }
  if (state.to !== undefined && Number.isFinite(state.to) && Number.isInteger(state.to)) {
    params.set("to", String(state.to));
  }

  if (state.page && Number.isSafeInteger(state.page) && state.page > 1) {
    params.set("page", String(state.page));
  }
  const serialized = params.toString();
  return serialized ? `?${serialized}` : "";
}
