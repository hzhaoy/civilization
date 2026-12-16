import type { ReaderEpisode } from "./types.ts";

export interface EpisodeFilters {
  readonly theme: string;
  readonly searchTerm: string;
  readonly topic?: string | null;
}

function normalize(value: unknown): string {
  return String(value ?? "").toLowerCase();
}

export function episodeHaystack(episode: ReaderEpisode): string {
  return [
    episode.year,
    episode.title,
    episode.duration,
    episode.coreQuestion,
    episode.summary,
    episode.thesis,
    episode.worldContext,
    episode.chinaContext,
    ...episode.people,
    ...episode.places,
    ...episode.institutions,
    ...episode.events,
    ...episode.themes,
    episode.primaryTopic,
    ...episode.secondaryTopics,
    ...episode.reviewPrompts,
    ...episode.argumentSteps.map((step) => `${step.label} ${step.detail}`),
  ]
    .join(" ")
    .toLowerCase();
}

export function filterEpisodes(
  episodes: readonly ReaderEpisode[],
  { theme, searchTerm, topic }: EpisodeFilters,
): ReaderEpisode[] {
  const normalizedSearchTerm = normalize(searchTerm.trim());

  return episodes.filter((episode) => {
    const themeMatch = theme === "全部" || episode.themes.includes(theme);
    const topicMatch =
      !topic || episode.primaryTopic === topic || episode.secondaryTopics.includes(topic);
    const searchMatch = episodeHaystack(episode).includes(normalizedSearchTerm);
    return themeMatch && topicMatch && searchMatch;
  });
}
