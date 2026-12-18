import path from "node:path";

import { archiveTransaction, validateArchive } from "./archive-transaction.ts";
import type { Download } from "./course-catalog.ts";
import { refineCandidate, type RefinementOptions } from "./refine-wiki.ts";
import { syncEpisodes } from "./sync-episodes.ts";

export function updateLatest(
  root: string,
  { get, env, generate }: Omit<RefinementOptions, "previewYear" | "previewEntity"> & { get?: Download } = {},
) {
  return archiveTransaction(root, async (stage) => {
    await syncEpisodes(stage, get);
    await refineCandidate(stage, { env, generate });
    await validateArchive(stage);
  });
}

if (import.meta.main) {
  const changed = await updateLatest(path.resolve(import.meta.dir, ".."));
  console.log(`Verified archive update complete. ${changed} changed file(s).`);
}
