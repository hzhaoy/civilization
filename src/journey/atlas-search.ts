import { normalizeSearch } from "../search.ts";

interface AtlasItem {
  readonly type: string;
  readonly name: string;
  readonly aliases: readonly string[];
  readonly summary: string;
  readonly years: readonly number[];
}

// The illustrated atlas searches names, aliases and episode titles. Keep the
// original typed nodes for selection, without inflating the full graph index.
export function createAtlasSearch<T extends AtlasItem>(nodes: readonly T[]) {
  function prepare() {
    return nodes.map((node) => {
      const name = normalizeSearch(node.name);
      const aliases = node.aliases.map(normalizeSearch);
      const title = node.type === "episode" ? normalizeSearch(node.summary) : "";
      return { node, name, aliases, text: [name, ...aliases, title].join("\u0000") };
    }).sort((a, b) => b.node.years.length - a.node.years.length);
  }
  let index: ReturnType<typeof prepare> | undefined;
  return (raw: string): T[] => {
    const query = normalizeSearch(raw);
    if (!query) return [];
    const exact: T[] = [], prefix: T[] = [], related: T[] = [];
    for (const { node, name, aliases, text } of index ??= prepare()) {
      if (!text.includes(query)) continue;
      if (name === query || aliases.includes(query)) exact.push(node);
      else if (name.startsWith(query)) prefix.push(node);
      else if (related.length < 60) related.push(node);
      if (exact.length === 60) break;
    }
    return [...exact, ...prefix, ...related].slice(0, 60);
  };
}
