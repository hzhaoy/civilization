import fs from "node:fs";
import path from "node:path";

import { validateRawEpisodeSet } from "./episode-sync.ts";

const rootDir = path.resolve(import.meta.dir, "..");
const rawDir = path.join(rootDir, "knowledge/raw/episodes");
const files = fs
  .readdirSync(rawDir)
  .filter((fileName) => /^\d{4}\.md$/.test(fileName))
  .map((fileName) => ({
    year: Number(path.basename(fileName, ".md")),
    markdown: fs.readFileSync(path.join(rawDir, fileName), "utf8"),
  }));
const summary = validateRawEpisodeSet(files);

console.log(
  `raw episodes are complete: ${summary.episodeCount} official transcripts ` +
    `(${summary.firstYear}-${summary.lastYear})`,
);
