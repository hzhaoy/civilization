import type { EpisodeHeading, ReaderEpisode } from "./types.ts";

export interface EpisodeFilters {
  readonly theme: string;
  readonly searchTerm: string;
  readonly topic?: string | null;
}

export const normalizeSearch = (value: string) => value.trim().normalize("NFKC").toLowerCase();
const textByEpisode = new WeakMap<ReaderEpisode, string>();

export function episodeHaystack(episode: ReaderEpisode): string {
  const cached = textByEpisode.get(episode);
  if (cached !== undefined) return cached;
  const text = normalizeSearch([
    episode.year, episode.title, episode.duration, episode.coreQuestion, episode.summary,
    episode.thesis, episode.worldContext, episode.chinaContext,
    ...episode.people, ...episode.places, ...episode.institutions, ...episode.events,
    ...episode.themes, episode.primaryTopic, ...episode.secondaryTopics, ...episode.reviewPrompts,
    ...episode.argumentSteps.map((step) => `${step.label} ${step.detail}`),
  ].join(" "));
  textByEpisode.set(episode, text);
  return text;
}

export function matchesTopics(episode: EpisodeHeading, { theme, topic }: EpisodeFilters): boolean {
  return (theme === "全部" || episode.themes.includes(theme))
    && (!topic || episode.primaryTopic === topic || episode.secondaryTopics.includes(topic));
}

export function filterEpisodes(
  episodes: readonly ReaderEpisode[],
  filters: EpisodeFilters,
  aliasYears?: ReadonlySet<number>,
): ReaderEpisode[] {
  const term = normalizeSearch(filters.searchTerm);
  if (!term && filters.theme === "全部" && !filters.topic) return episodes.slice();
  return episodes.filter((episode) =>
    matchesTopics(episode, filters) && (!term || aliasYears?.has(episode.year) || episodeHaystack(episode).includes(term)),
  );
}
