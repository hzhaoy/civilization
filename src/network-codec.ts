import type { Entity, GraphData, GraphEdgeType, GraphNode, GraphNodeType } from "./types.ts";

export type NetworkNode = readonly [id: string, summary?: string, aliases?: readonly string[]];
export interface Network {
  readonly nodes: readonly NetworkNode[];
  readonly edges: readonly (readonly [source: number, target: number])[];
}

const subtitles = { person: "人物", place: "地点", institution: "制度", event: "事件" };
const relationships: Record<GraphNodeType, GraphEdgeType> = {
  theme: "has_theme", episode: "related_episode", person: "mentions_person",
  place: "mentions_place", institution: "mentions_institution", event: "mentions_event",
};

// Every edge starts at an episode. Its type, stable ID, reciprocal adjacency,
// related years and weights are deterministic from the endpoint pair.
export function expandNetwork(network: Network): GraphData {
  const neighbors = network.nodes.map(() => new Set<string>());
  const years = network.nodes.map(() => new Set<number>());
  const ids = network.nodes.map(([id]) => id);
  const types = ids.map((id) => id.slice(0, id.indexOf(":")) as GraphNodeType);
  const labels = ids.map((id) => id.slice(id.indexOf(":") + 1));
  const edges = network.edges.map(([from, to]) => {
    const source = ids[from];
    const target = ids[to];
    if (!source || !target || types[from] !== "episode") throw new Error("Invalid graph endpoints");
    neighbors[from]!.add(target);
    neighbors[to]!.add(source);
    if (types[to] !== "episode") years[to]!.add(Number(labels[from]));
    const type = relationships[types[to]!];
    return { id: `${source}|${type}|${target}`, source, target, type };
  });
  const nodes: GraphNode[] = network.nodes.map(([id, summary], i) => {
    const type = types[i]!;
    const label = labels[i]!;
    const year = type === "episode" ? Number(label) : undefined;
    const linkedEpisodeYears = year === undefined ? [...years[i]!].sort((a, b) => a - b) : [year];
    return {
      id, type, label, subtitle: type === "episode" || type === "theme" ? summary! : subtitles[type],
      ...(year === undefined ? {} : { year }), weight: linkedEpisodeYears.length, linkedEpisodeYears,
    };
  });
  const adjacency = Object.fromEntries(ids.map((key, i) => [key, [...neighbors[i]!].sort()]));
  return { nodes, edges, adjacency };
}

// The directory and two atlases share one list of nodes, summaries, aliases
// and relationships. Only editorial notes and the curated order are separate.
export function expandEntities(
  network: Network,
  graph: GraphData,
  order: readonly number[],
  extras: Readonly<Record<number, Pick<Entity, "lens" | "includes" | "relatedConcepts">>>,
): Entity[] {
  return order.map((i) => {
    const node = graph.nodes[i]!;
    const [, summary, aliases] = network.nodes[i]!;
    const entity = { name: node.label, type: node.subtitle, years: node.linkedEpisodeYears };
    return summary ? {
      ...entity, summary, aliases: aliases ?? [], ...extras[i],
      wikiPath: `knowledge/wiki/entities/${node.label}.md`,
    } : entity;
  });
}
