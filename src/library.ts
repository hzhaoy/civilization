import { catalog, volumes, searchShards } from "../data/catalog.ts";
import { episodeHaystack, matchesTopics, normalizeSearch, type EpisodeFilters } from "./search.ts";
import type { Entity, EpisodeHeading, ReaderEpisode } from "./types.ts";

export { catalog };
const byYear = new Map(catalog.map((e) => [e.year, e]));
const loaded = new Map<number, ReaderEpisode>();
const requests = new Map<number, Promise<ReaderEpisode>>();

export function peekEpisode(year: number) {
  return loaded.get(year);
}

export function loadEpisode(year: number): Promise<ReaderEpisode> {
  const active = requests.get(year);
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
  }).catch((error: unknown) => {
    requests.delete(year);
    throw error;
  });
  requests.set(year, request);
  return request;
}

let directory: Promise<readonly Entity[]> | undefined;
export function loadEntities() {
  return directory ??= import("../data/graph-page-data.ts").then((data) => data.readEntities())
    .catch((error: unknown) => { directory = undefined; throw error; });
}

type Postings = ReadonlyMap<string, readonly number[]>;
const ready = new Map<number, Postings>();
const loading = new Map<number, Promise<Postings>>();

function loadShard(index: number) {
  const pending = loading.get(index);
  if (pending) return pending;
  const promise = searchShards[index]!().then(({ hits }) => {
    ready.set(index, hits);
    return hits;
  }).finally(() => loading.delete(index));
  loading.set(index, promise);
  return promise;
}

// Exact years and classification filters use the catalog alone. Names,
// aliases and common phrases need only the shard for the first code point.
export function searchCatalog(filters: EpisodeFilters): EpisodeHeading[] | Promise<EpisodeHeading[]> {
  const term = normalizeSearch(filters.searchTerm);
  if (!term && filters.theme === "全部" && !filters.topic) return catalog.slice();
  if (!term || /^\d{1,4}$/.test(term)) {
    return catalog.filter((entry) =>
      (!term || String(entry.year).startsWith(term)) && matchesTopics(entry, filters),
    );
  }

  const first = term.codePointAt(0)!;
  const shard = first % searchShards.length;
  function find(index: Postings) {
    const exact = index.get(term);
    if (exact) return exact.map((row) => catalog[row]!).filter((entry) => matchesTopics(entry, filters));
    // A phrase not in the index cannot be an alias match. Restrict full-text
    // verification to chapters matching a prefix, keeping chronological order.
    let rows: readonly number[] | undefined;
    for (let size = Math.min(term.length - 1, 12); size > 0 && !rows; size--) {
      rows = index.get(term.slice(0, size));
    }
    if (!rows) return [];
    const candidates = rows.map((row) => catalog[row]!).filter((entry) => matchesTopics(entry, filters));
    return Promise.all(candidates.map(({ year }) => loadEpisode(year)))
      .then((items) => items.filter((item) => episodeHaystack(item).includes(term)));
  }
  const table = ready.get(shard);
  return table ? find(table) : loadShard(shard).then(find);
}
