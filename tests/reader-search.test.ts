import { expect, test } from "bun:test";
import { catalog, searchShards } from "../data/catalog.ts";
import { readerData } from "../data/reader-data.ts";
import { searchCatalog } from "../src/library.ts";
import { filterEpisodes, normalizeSearch, type EpisodeFilters } from "../src/search.ts";

const { episodes, entities } = readerData;
const aliases = entities.filter(({ aliases }) => aliases?.length);

function scan(filters: EpisodeFilters) {
  const term = normalizeSearch(filters.searchTerm);
  const aliasYears = new Set<number>();
  for (const entity of aliases) {
    if (entity.aliases!.some((alias) => normalizeSearch(alias).includes(term))) {
      for (const year of entity.years) aliasYears.add(year);
    }
  }
  return filterEpisodes(episodes, filters, aliasYears).map((e) => e.year);
}

test("every search posting agrees with a full scan, including aliases and prose-only mentions", async () => {
  const indexed = new Set<string>();
  for (const [shard, load] of searchShards.entries()) {
    const { hits } = await load();
    for (const [term, rows] of hits) {
      expect(term.codePointAt(0)! % searchShards.length).toBe(shard);
      expect(rows.map((row) => catalog[row]!.year)).toEqual(scan({ theme: "全部", searchTerm: term }));
      indexed.add(term);
    }
  }
  for (const entity of entities) {
    for (const raw of [entity.name, ...entity.aliases ?? []]) {
      expect(indexed.has(normalizeSearch(raw))).toBeTrue();
    }
  }
}, 15_000);

test("partial aliases, longer phrases, topics and unusual input retain exact search results", async () => {
  const terms = [
    "王", "王安石", "  王荆公  ", "荆公", "汴梁", "财政", "和亲", "constructor", "__proto__", "🚲", "ＡＢＣ",
    ...episodes.map((episode) => episode.summary.slice(0, 12)),
    ...episodes.map((episode) => episode.argumentSteps[1]!.detail.slice(-9)),
  ];
  for (const searchTerm of terms) {
    for (const filter of [{ theme: "全部" }, { theme: "制度演化" }, { theme: "全部", topic: "战争、边防与外交" }]) {
      const filters = { ...filter, searchTerm };
      expect((await searchCatalog(filters)).map((e) => e.year)).toEqual(scan(filters));
    }
  }
  // Once loaded, searching that name or its prefixes needs no further import.
  for (const searchTerm of ["王", "王安", "王安石", "王荆公"]) {
    expect(Array.isArray(searchCatalog({ theme: "全部", searchTerm }))).toBeTrue();
  }
}, 15_000);
