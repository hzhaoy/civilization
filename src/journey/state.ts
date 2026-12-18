import type { ReaderEpisode } from "../types.ts";

type StoredMap<T> = Record<number, T>;
type Entry = Pick<ReaderEpisode, "year"> & Partial<Pick<ReaderEpisode, "argumentSteps">>;

export function restoreJourney(raw: string | null, episodes: readonly Entry[]) {
  let data: unknown;
  try {
    data = JSON.parse(raw ?? "null");
  } catch {
    data = null;
  }
  const known = new Map(episodes.map(({ year, argumentSteps }) => [year, argumentSteps?.length ?? 5]));
  const stored = data && typeof data === "object" ? data as Record<string, unknown> : {};
  const list = (values: unknown): number[] =>
    Array.isArray(values) ? Array.from(new Set(values.filter((year) => known.has(year)))) : [];
  function records<T>(input: unknown, valid: (year: number, value: unknown) => value is T): StoredMap<T> {
    const result: StoredMap<T> = {};
    if (!input || typeof input !== "object" || Array.isArray(input)) return result;
    for (const [key, value] of Object.entries(input)) {
      const year = Number(key);
      if (known.has(year) && valid(year, value)) result[year] = value;
    }
    return result;
  }
  const step = (year: number, value: unknown): value is number =>
    typeof value === "number" && Number.isInteger(value) && value >= 0 && value < (known.get(year) ?? 0);
  return {
    read: list(stored.read), done: list(stored.done), saved: list(stored.saved),
    notes: records(stored.notes, (_, value): value is string => typeof value === "string"),
    steps: records(stored.steps, step),
    places: records(stored.places, step),
    answers: records(stored.answers, (_, value): value is number =>
      typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 2),
    lastMode: stored.lastMode === "step" ? "step" : "read",
  };
}

export function readStep(key: string | undefined, length: number): number | undefined {
  if (key === undefined || !/^\d+$/.test(key)) return undefined;
  const index = Number(key);
  return index < length ? index : undefined;
}

export function escapeHtml(value: unknown) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#039;");
}

export function officialLink(value: string) {
  try {
    const url = new URL(value);
    if (url.origin === "https://www.dedao.cn" && !url.username && !url.password) return escapeHtml(url.href);
  } catch {
    // The reader should still work if a document loses its source URL.
  }
  return "https://www.dedao.cn/";
}
