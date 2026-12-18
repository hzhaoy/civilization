import { restoreJourney } from "./state.ts";
import type { EpisodeHeading } from "../types.ts";

export const shelfKey = "journey-v1";
const draftKey = "journey-note-conflicts-v1";
type State = ReturnType<typeof restoreJourney>;
type Archive = readonly Pick<EpisodeHeading, "year" | "title">[];
type StorageAdapter = Pick<Storage, "getItem" | "setItem">;

// Reading positions, notes, and bookmarks share the existing browser key.
// Refresh before every mutation, including scroll events from a background tab.
// A rejected write switches to in-memory mode for this page. Never overwrite
// a newer on-disk copy with a partial or unreadable snapshot.
export function createShelf(episodes: Archive, storage: StorageAdapter, session?: StorageAdapter) {
  const state = restoreJourney(null, episodes);
  const drafts = new Map<number, string>();
  // Unresolved versions belong to this tab only. Never render keys from
  // browser storage unless they identify an actual chapter.
  try {
    const saved = JSON.parse(session?.getItem(draftKey) ?? "{}");
    for (const { year } of episodes) {
      if (typeof saved?.[year] === "string") drafts.set(year, saved[year]);
    }
  } catch { /* Session storage can also be disabled. */ }
  function setDraft(year: number, text?: string) {
    if (text === undefined) {
      if (!drafts.delete(year)) return;
    } else drafts.set(year, text);
    try {
      session?.setItem(draftKey, JSON.stringify(Object.fromEntries(drafts)));
    } catch { /* Still available to read and export in this page. */ }
  }
  let last: string | null = null;
  let persistent = true;

  function refresh() {
    if (!persistent) return;
    try {
      const raw = storage.getItem(shelfKey);
      if (raw === last) return;
      Object.assign(state, restoreJourney(raw, episodes));
      last = raw;
    } catch {
      persistent = false;
    }
  }
  refresh();

  function update(change: (current: State) => void | false) {
    refresh();
    if (change(state) === false) return;
    if (!persistent) return;
    const text = JSON.stringify(state);
    if (text === last) return;
    try {
      storage.setItem(shelfKey, text);
      last = text;
    } catch {
      persistent = false;
    }
  }

  function recordNote(year: number, base: string, value: string) {
    update((current) => {
      const latest = current.notes[year] ?? "";
      if (latest !== value && (latest !== base || drafts.has(year))) {
        // Never resolve a stale edit automatically, including a deletion.
        setDraft(year, value);
        return false;
      }
      if (value) current.notes[year] = value;
      else delete current.notes[year];
      setDraft(year);
    });
    return !drafts.has(year);
  }

  function resolveNote(year: number, keepBoth: boolean) {
    update((current) => {
      const draft = drafts.get(year);
      if (draft === undefined) return false;
      const latest = current.notes[year] ?? "";
      if (keepBoth && draft !== latest) current.notes[year] = [latest, draft].filter(Boolean).join("\n\n");
    });
    // If merging exhausted the quota, the combined note is still available
    // for export. Preserve the independent draft across a reload as well.
    if (keepBoth && !persistent) drafts.delete(year);
    else setDraft(year);
  }

  function noteYears() {
    const years = new Set([...state.read, ...Object.keys(state.notes).map(Number), ...drafts.keys()]);
    return [...years].filter((y) => drafts.has(y) || state.notes[y]?.trim());
  }

  function exportNotes() {
    refresh();
    const titles = new Map(episodes.map(({ year, title }) => [year, title]));
    return ["文明之旅 · 我的笔记", ...noteYears().sort((a, b) => a - b).map((year) => {
      const lines = [year + " 年  " + titles.get(year), state.notes[year] ?? ""];
      if (drafts.has(year)) lines.push("本页待合并的草稿", drafts.get(year)!);
      return lines.join("\n\n");
    })].join("\n\n────────────\n\n") + "\n";
  }
  return {
    state, drafts, update, refresh, recordNote, resolveNote, noteYears, exportNotes,
    get persistent() { return persistent; },
  };
}
export type JourneyShelf = ReturnType<typeof createShelf>;
