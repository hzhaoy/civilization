import { catalog, volumes } from "../data/catalog.ts";
import { filterEpisodes, matchesTopics, normalizeSearch, type EpisodeFilters } from "./search.ts";
import type { Entity, EpisodeHeading, ReaderEpisode } from "./types.ts";

export { catalog };
const byYear = new Map(catalog.map((e) => [e.year, e]));
const loaded = new Map<number, ReaderEpisode>();
const pending = new Map<number, Promise<ReaderEpisode>>();

export function peekEpisode(year: number) {
  return loaded.get(year);
}

export function loadEpisode(year: number): Promise<ReaderEpisode> {
  const cached = loaded.get(year);
  if (cached) return Promise.resolve(cached);
  const active = pending.get(year);
  if (active) return active;
  const heading = byYear.get(year);
  const load = volumes[year - year % 10];
  if (!heading || !load) return Promise.reject(new Error("Unknown episode " + year));
  const request = load().then(({ volume }) => {
    const entry = volume[year];
    if (!entry) throw new Error("Missing episode " + year);
    const episode = { ...heading, ...entry };
    loaded.set(year, episode);
    return episode;
  }).finally(() => pending.delete(year));
  pending.set(year, request);
  return request;
}

let directory: Promise<readonly Entity[]> | undefined;
export function loadEntities() {
  return directory ??= import("../data/graph-page-data.ts").then((data) => data.readEntities())
    .catch((error: unknown) => { directory = undefined; throw error; });
}

let archive: Promise<readonly ReaderEpisode[]> | undefined;
function loadArchive() {
  return archive ??= Promise.all(catalog.map(({ year }) => loadEpisode(year)))
    .catch((error: unknown) => { archive = undefined; throw error; });
}

// Dates and exact classification filters work with the small catalog alone.
// Only a free-text search across the entire archive needs the other volumes.
export function searchCatalog(filters: EpisodeFilters): EpisodeHeading[] | Promise<EpisodeHeading[]> {
  const term = normalizeSearch(filters.searchTerm);
  if (!term && filters.theme === "全部" && !filters.topic) return catalog.slice();
  if (!term || /^\d{1,4}$/.test(term)) {
    return catalog.filter((entry) =>
      (!term || String(entry.year).startsWith(term)) && matchesTopics(entry, filters),
    );
  }
  return Promise.all([loadArchive(), loadEntities()]).then(([episodes, entities]) => {
    const aliasYears = new Set<number>();
    for (const entity of entities) {
      if (entity.aliases?.some((alias) => normalizeSearch(alias).includes(term))) {
        for (const year of entity.years) aliasYears.add(year);
      }
    }
    return filterEpisodes(episodes, filters, aliasYears);
  });
}
