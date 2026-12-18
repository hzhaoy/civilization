import fs from "node:fs";
import path from "node:path";

import { commitFiles } from "./commit-files.ts";
import { articleUrl, fetchCatalog, fetchTranscript, verifyCatalog, type Download } from "./course-catalog.ts";
import {
  parseOfficialRawEpisode, renderRawEpisode, shouldReplaceRawEpisode, validateRawEpisodeSet,
} from "./episode-sync.ts";
import { readSpecials } from "./wiki-specials.ts";

export async function syncEpisodes(rootDir: string, get?: Download) {
  const catalog = await fetchCatalog(get);
  const rawDir = path.join(rootDir, "knowledge/raw/episodes");
  const rawFile = (year: number) => path.join(rawDir, year + ".md");
  const raw = new Map<number, string>();
  for (const file of fs.readdirSync(rawDir)) {
    if (/^\d{4}\.md$/.test(file)) raw.set(Number(file.slice(0, 4)), fs.readFileSync(path.join(rawDir, file), "utf8"));
  }
  const needed = catalog.episodes.filter(({ year }) => {
    const original = raw.get(year);
    return original === undefined || shouldReplaceRawEpisode(original);
  });

  const outputs = new Map<string, string>();
  const concurrency = 4;
  for (let i = 0; i < needed.length; i += concurrency) {
    const batch = await Promise.all(needed.slice(i, i + concurrency).map(async (item) => ({
      year: item.year,
      markdown: renderRawEpisode({
        ...item,
        sourceUrl: articleUrl(item.enid),
        transcript: await fetchTranscript(item, get),
      }),
    })));
    for (const { year, markdown } of batch) outputs.set(rawFile(year), markdown);
  }

  const prospective = new Map(raw);
  for (const { year } of needed) prospective.set(year, outputs.get(rawFile(year))!);
  const summary = validateRawEpisodeSet([...prospective].map(([year, markdown]) => ({ year, markdown })));
  const years = new Set(prospective.keys());
  verifyCatalog(
    catalog,
    new Map([...prospective].map(([year, markdown]) => [year, parseOfficialRawEpisode(markdown)])),
    years,
    readSpecials(rootDir, years),
  );

  if (needed.length) {
    const logFile = path.join(rootDir, "knowledge/wiki/log.md");
    const log = fs.readFileSync(logFile, "utf8");
    const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai" }).format(new Date());
    const entry = [
      `## [${date}] ingest | 同步公元${needed.map(({ year }) => year).join("、")}年节目`,
      "",
      `- 从得到公开课程同步 ${needed.length} 集官方文稿。`,
      "- 原始文稿完成精编与校验后，才会出现在阅读页。",
      "",
    ].join("\n");
    if (!log.includes("\n\n")) throw new Error("Expected a wiki log heading");
    outputs.set(logFile, log.replace("\n\n", () => `\n\n${entry}\n`));
    for (const { year } of needed) {
      const file = rawFile(year);
      const current = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : undefined;
      if (current !== raw.get(year)) throw new Error(`Raw episode ${year} changed during sync`);
    }
    commitFiles(outputs);
  }
  console.log(
    `synced ${summary.episodeCount} official transcripts (${summary.firstYear}-${summary.lastYear}), ` +
    `${needed.length} written, ${years.size - needed.length} protected, ${catalog.specials.length} special(s) checked`,
  );
  return needed.length;
}

if (import.meta.main) await syncEpisodes(path.resolve(import.meta.dir, ".."));
