import type { Entity, GraphData } from "../types.ts";

// Labels such as 北宋 occur under more than one entity type.
export function atlasNetwork(graph: GraphData, entities: readonly Entity[]) {
  const lookup = new Map(entities.map((item) => [item.type + ":" + item.name, item]));
  const indices = new Map(graph.nodes.map((node, i) => [node.id, i]));
  const nodes = graph.nodes.map(({ id, type, label, subtitle }) => {
    if (type === "episode" || type === "theme") return [id, subtitle, []] as const;
    const item = lookup.get(subtitle + ":" + label);
    return [id, item?.summary ?? "", item?.aliases ?? []] as const;
  });
  function index(id: string) {
    const i = indices.get(id);
    if (i === undefined) throw new Error("Unknown graph endpoint: " + id);
    return i;
  }
  const edges = graph.edges.map(({ source, target }) => [index(source), index(target)] as const);
  return { nodes, edges };
}
