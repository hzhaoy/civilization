import type { ReaderData } from "../src/types.ts";
import { episodeHaystack, normalizeSearch } from "../src/search.ts";

// Keep all prefixes of the editorial vocabulary, every character and frequent
// pairs. A miss on a longer term is verified against its candidate chapters.
// Per-character sets also cover the fallback when a name occurs only in prose.
const shardCount = 16;
const pairThreshold = 8;

export function renderSearchModules(data: ReaderData, files: Map<string, string>): string[] {
  const { episodes, entities } = data;
  const byYear = new Map(episodes.map(({ year }, index) => [year, index]));
  const documents = episodes.map(episodeHaystack);
  const postings = new Map<string, Set<number>>();
  const pairs = new Map<string, number>();
  function add(key: string, row: number) {
    const found = postings.get(key);
    if (found) found.add(row);
    else postings.set(key, new Set([row]));
  }

  for (const [row, document] of documents.entries()) {
    const points = [...document];
    const seen = new Set<string>();
    for (const [i, ch] of points.entries()) {
      if (ch === " ") continue;
      add(ch, row);
      const next = points[i + 1];
      if (next && next !== " ") seen.add(ch + next);
    }
    for (const key of seen) pairs.set(key, (pairs.get(key) ?? 0) + 1);
  }

  const vocabulary = new Set<string>();
  for (const item of [...entities, ...data.themes, ...data.topics]) {
    let prefix = "";
    for (const ch of normalizeSearch(item.name)) {
      prefix += ch;
      if (prefix.length > 1) vocabulary.add(prefix);
    }
  }
  for (const [key, count] of pairs) if (count >= pairThreshold) vocabulary.add(key);
  // The previous search also matched arbitrary substrings of registered
  // aliases. Cover them all so an unindexed expression can only match prose.
  for (const { aliases, years } of entities) {
    for (const alias of aliases ?? []) {
      const points = [...normalizeSearch(alias)];
      for (let i = 0; i < points.length; i++) {
        for (let j = i + 1; j <= points.length; j++) {
          const term = points.slice(i, j).join("");
          vocabulary.add(term);
          for (const year of years) add(term, byYear.get(year)!);
        }
      }
    }
  }
  for (const term of vocabulary) {
    for (const [row, text] of documents.entries()) if (text.includes(term)) add(term, row);
  }

  const groups = Array.from({ length: shardCount }, () => [] as string[]);
  for (const key of [...postings.keys()].sort()) {
    const hits = [...postings.get(key)!].sort((a, b) => a - b);
    groups[key.codePointAt(0)! % groups.length]!.push("  " + JSON.stringify([key, hits]) + ",");
  }
  return groups.map((entries, index) => {
    const file = "search/terms-" + index + ".ts";
    files.set("data/" + file, [
      "// Generated catalog row numbers. Regenerate with bun run build:data.",
      "export const hits = new Map<string, readonly number[]>([",
      ...entries,
      "]);",
      "",
    ].join("\n"));
    return '  () => import("./' + file + '"),';
  });
}
