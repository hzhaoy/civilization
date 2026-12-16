import fs from "node:fs";
import path from "node:path";

import {
  parseDedaoArticleHtml,
  parseDedaoCatalogPage,
  renderRawEpisode,
  shouldReplaceRawEpisode,
  validateRawEpisodeSet,
  type DedaoCatalogEpisode,
} from "./episode-sync.ts";

const catalogUrl = "https://m.igetget.com/share/api/course/free/pageTurning";
const articleBaseUrl = "https://www.dedao.cn/share/course/article?id=";
const rootDir = path.resolve(import.meta.dir, "..");
const rawDir = path.join(rootDir, "knowledge/raw/episodes");
const wikiLogPath = path.join(rootDir, "knowledge/wiki/log.md");
const pageSize = 20;
const concurrency = 6;
const requestAttempts = 3;

async function fetchWithRetry(url: string, init?: RequestInit): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= requestAttempts; attempt += 1) {
    try {
      const response = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(20_000),
      });
      if (response.ok || (response.status !== 429 && response.status < 500)) return response;
      lastError = new Error(`${response.status} ${response.statusText}`);
    } catch (error) {
      lastError = error;
    }

    if (attempt < requestAttempts) {
      await Bun.sleep(500 * 2 ** (attempt - 1));
    }
  }
  throw lastError instanceof Error ? lastError : new Error(`request failed: ${url}`);
}

function writeFileAtomic(filePath: string, content: string): void {
  const temporaryPath = `${filePath}.tmp-${process.pid}`;
  fs.writeFileSync(temporaryPath, content);
  fs.renameSync(temporaryPath, filePath);
}

async function fetchCatalog(): Promise<DedaoCatalogEpisode[]> {
  const episodes = new Map<number, DedaoCatalogEpisode>();
  let maxId = 0;
  let maxOrderNum = 0;

  while (true) {
    const response = await fetchWithRetry(catalogUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        chapter_id: 0,
        ptype: 24,
        pid: 13,
        since_id: 0,
        since_order_num: 0,
        max_id: maxId,
        max_order_num: maxOrderNum,
        count: pageSize,
        reverse: true,
      }),
    });
    if (!response.ok) {
      throw new Error(`Dedao catalog request failed: ${response.status} ${response.statusText}`);
    }

    const page = parseDedaoCatalogPage(await response.json());
    for (const episode of page.episodes) {
      const existing = episodes.get(episode.year);
      if (existing && existing.enid !== episode.enid) {
        throw new Error(`Dedao catalog has conflicting entries for ${episode.year}`);
      }
      episodes.set(episode.year, episode);
    }

    if (!page.nextCursor || page.nextCursor.maxId === maxId) break;
    maxId = page.nextCursor.maxId;
    maxOrderNum = page.nextCursor.maxOrderNum;
  }

  const sortedEpisodes = [...episodes.values()].sort((a, b) => a.year - b.year);
  for (let index = 0; index < sortedEpisodes.length; index += 1) {
    const expectedYear = 1000 + index;
    if (sortedEpisodes[index]?.year !== expectedYear) {
      throw new Error(`Dedao catalog is missing year ${expectedYear}`);
    }
  }
  return sortedEpisodes;
}

async function syncEpisode(episode: DedaoCatalogEpisode): Promise<"written" | "skipped"> {
  const filePath = path.join(rawDir, `${episode.year}.md`);
  if (fs.existsSync(filePath) && !shouldReplaceRawEpisode(fs.readFileSync(filePath, "utf8"))) {
    console.log(`skipped protected raw episode ${episode.year}`);
    return "skipped";
  }

  const sourceUrl = `${articleBaseUrl}${episode.enid}`;
  const response = await fetchWithRetry(sourceUrl);
  if (!response.ok) {
    throw new Error(`Dedao article ${episode.year} failed: ${response.status} ${response.statusText}`);
  }

  const transcript = parseDedaoArticleHtml(await response.text());
  if (transcript.join("\n").length < 1000) {
    throw new Error(`Dedao article ${episode.year} transcript is unexpectedly short`);
  }

  writeFileAtomic(
    filePath,
    renderRawEpisode({
      ...episode,
      sourceUrl,
      transcript,
    }),
  );
  console.log(`wrote knowledge/raw/episodes/${episode.year}.md`);
  return "written";
}

const episodes = await fetchCatalog();
fs.mkdirSync(rawDir, { recursive: true });
const existingRawYears = new Set(
  fs
    .readdirSync(rawDir)
    .filter((fileName) => /^\d{4}\.md$/.test(fileName))
    .map((fileName) => Number(path.basename(fileName, ".md"))),
);

let written = 0;
let skipped = 0;
for (let index = 0; index < episodes.length; index += concurrency) {
  const results = await Promise.all(episodes.slice(index, index + concurrency).map(syncEpisode));
  written += results.filter((result) => result === "written").length;
  skipped += results.filter((result) => result === "skipped").length;
}

const rawFiles = fs
  .readdirSync(rawDir)
  .filter((fileName) => /^\d{4}\.md$/.test(fileName))
  .map((fileName) => ({
    year: Number(path.basename(fileName, ".md")),
    markdown: fs.readFileSync(path.join(rawDir, fileName), "utf8"),
  }));
const summary = validateRawEpisodeSet(rawFiles);

const newRawYears = episodes
  .map((episode) => episode.year)
  .filter((year) => !existingRawYears.has(year) && fs.existsSync(path.join(rawDir, `${year}.md`)));

if (newRawYears.length > 0) {
  const runDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const range = newRawYears.length === 1
    ? String(newRawYears[0])
    : `${newRawYears[0]}-${newRawYears.at(-1)}`;
  const log = fs.readFileSync(wikiLogPath, "utf8");
  const entry = [
    `## [${runDate}] ingest | 自动同步公元${range}年最新节目`,
    "",
    `- 定时任务从得到公开课程同步 ${newRawYears.length} 集官方文稿。`,
    "- 新集先只进入 raw 来源层；对应 wiki 文件尚不存在即表示等待精编，不生成或发布处理中页面。",
    "",
  ].join("\n");
  writeFileAtomic(wikiLogPath, log.replace("\n\n", `\n\n${entry}\n`));
}

console.log(
  `synced ${summary.episodeCount} official transcripts (${summary.firstYear}-${summary.lastYear}); ` +
    `${written} written, ${skipped} protected, ${newRawYears.length} new raw episode(s)`,
);
