import fs from "node:fs";
import path from "node:path";

import { parseOfficialRawEpisode, type OfficialRawEpisode } from "./episode-sync.ts";
import { buildCompoundingContext, renderCompoundingOutputs } from "./wiki-compounding.ts";
import { buildWikiData } from "./wiki-data.ts";
import {
  buildCompoundingRefinementRequest,
  extractStructuredOutput,
  renderRefinedWikiEpisode,
  validateCompoundingRefinement,
} from "./wiki-refinement.ts";
import { entityDefinitions, topicDefinitions } from "./wiki-taxonomy.ts";
import {
  defaultThemeSummaries,
  renderCompoundingLedger,
  renderWikiIndex,
} from "./wiki-navigation.ts";

const rootDir = path.resolve(import.meta.dir, "..");
const wikiDir = path.join(rootDir, "knowledge/wiki/episodes");
const rawDir = path.join(rootDir, "knowledge/raw/episodes");
const logPath = path.join(rootDir, "knowledge/wiki/log.md");
const model = process.env.OPENAI_MODEL?.trim() || "gpt-5.6";
const baseUrl = (process.env.OPENAI_BASE_URL?.trim() || "https://api.openai.com/v1").replace(/\/$/, "");
const attempts = 3;

const wikiData = buildWikiData(rootDir);
const publishedYears = new Set(wikiData.episodes.map((episode) => episode.year));
const rawEpisodes = fs
  .readdirSync(rawDir)
  .filter((fileName) => /^\d{4}\.md$/.test(fileName))
  .sort()
  .map((fileName) => parseOfficialRawEpisode(fs.readFileSync(path.join(rawDir, fileName), "utf8")));
const missingEpisodes = rawEpisodes.filter((episode) => !publishedYears.has(episode.year));

if (missingEpisodes.length === 0) {
  console.log("wiki refinement is current; every official raw episode has a published wiki page");
  process.exit(0);
}

const apiKey = process.env.OPENAI_API_KEY?.trim();
if (!apiKey) {
  throw new Error(
    `OPENAI_API_KEY is required to refine ${missingEpisodes.length} official raw episode(s) without wiki pages`,
  );
}

const publishableYears = new Set(rawEpisodes.map((episode) => episode.year));
const catalog = buildCatalog(rawEpisodes);
const stagedOutputs = new Map<string, string>();
const refinedYears: number[] = [];
const refinedNavigationEpisodes: {
  readonly year: number;
  readonly title: string;
  readonly themes: readonly string[];
  readonly primaryTopic: string;
  readonly secondaryTopics: readonly string[];
  readonly people: readonly string[];
  readonly places: readonly string[];
  readonly institutions: readonly string[];
  readonly events: readonly string[];
}[] = [];

for (const episode of missingEpisodes) {
  console.log(`refining wiki episode ${episode.year} with ${model}`);
  const context = buildCompoundingContext(rootDir, stagedOutputs);
  const request = buildCompoundingRefinementRequest(
    episode,
    episode.transcript,
    catalog,
    model,
    context,
  );
  const response = await createResponse(request, apiKey);
  const refinement = validateCompoundingRefinement(
    extractStructuredOutput(response),
    episode.year,
    publishableYears,
    episode.transcript,
    context,
  );
  stagedOutputs.set(
    path.join(wikiDir, `${episode.year}.md`),
    renderRefinedWikiEpisode(episode, refinement.episode),
  );
  for (const output of renderCompoundingOutputs(rootDir, refinement, stagedOutputs)) {
    stagedOutputs.set(output.filePath, output.markdown);
  }
  refinedYears.push(episode.year);
  refinedNavigationEpisodes.push({
    year: episode.year,
    title: episode.title,
    themes: refinement.episode.themes,
    primaryTopic: refinement.episode.primaryTopic,
    secondaryTopics: refinement.episode.secondaryTopics,
    people: refinement.episode.people,
    places: refinement.episode.places,
    institutions: refinement.episode.institutions,
    events: refinement.episode.events,
  });
}

const runDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Shanghai",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(new Date());
const range = refinedYears.length === 1
  ? String(refinedYears[0])
  : `${refinedYears[0]}-${refinedYears.at(-1)}`;
const log = fs.readFileSync(logPath, "utf8");
const entry = [
  `## [${runDate}] llm-wiki | 全自动精编公元${range}年新增单集`,
  "",
  `- 使用 OpenAI Responses API 模型 \`${model}\` 对照官方文稿生成结构化单集知识页。`,
  "- 同一模型事务还生成受影响专题、核心实体、主题、全局 overview/synthesis 和问题登记表的完整补丁。",
  "- 所有输出通过严格 JSON Schema、覆盖范围、既有问题保留、五步论证和官方文稿逐字证据校验后，才原子写入。",
  "- 节目及官方文稿在本项目中作为已完成史料核验的可信内容依据，不生成额外的来源保留声明。",
  "- 任一模型调用或校验失败时终止整批精编；raw 已存在而 wiki 文件缺失即表示尚待处理，不落盘中间状态。",
  "",
].join("\n");
stagedOutputs.set(logPath, log.replace("\n\n", `\n\n${entry}\n`));
stagedOutputs.set(
  path.join(rootDir, "knowledge/wiki/index.md"),
  renderWikiIndex(
    [...wikiData.episodes, ...refinedNavigationEpisodes].sort((a, b) => a.year - b.year),
    defaultThemeSummaries,
    topicDefinitions,
    entityDefinitions,
  ),
);
stagedOutputs.set(
  path.join(rootDir, "knowledge/wiki/compounding-ledger.md"),
  renderCompoundingLedger(
    [...wikiData.episodes, ...refinedNavigationEpisodes].sort((a, b) => a.year - b.year),
    entityDefinitions,
  ),
);

for (const [filePath, markdown] of stagedOutputs) {
  writeFileAtomic(filePath, markdown);
}

console.log(
  `refined and published ${refinedYears.length} episode(s) plus ${stagedOutputs.size - refinedYears.length} compounding wiki page(s) with ${model}`,
);

function buildCatalog(rawEpisodes: readonly OfficialRawEpisode[]) {
  const existingByYear = new Map(wikiData.episodes.map((episode) => [episode.year, episode]));
  return rawEpisodes.map((episode) => ({
    year: episode.year,
    title: episode.title,
    themes: existingByYear.get(episode.year)?.themes ?? [],
  }));
}

async function createResponse(request: Record<string, unknown>, key: string): Promise<unknown> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(`${baseUrl}/responses`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${key}`,
          "content-type": "application/json",
        },
        body: JSON.stringify(request),
        signal: AbortSignal.timeout(180_000),
      });
      const responseBody = await response.text();
      if (response.ok) return JSON.parse(responseBody) as unknown;

      lastError = new Error(`OpenAI Responses API failed: ${response.status} ${responseBody}`);
      if (response.status !== 429 && response.status < 500) break;
    } catch (error) {
      lastError = error;
    }

    if (attempt < attempts) await Bun.sleep(1_000 * 2 ** (attempt - 1));
  }

  throw lastError instanceof Error ? lastError : new Error("OpenAI Responses API request failed");
}

function writeFileAtomic(filePath: string, content: string): void {
  const temporaryPath = `${filePath}.tmp-${process.pid}`;
  fs.writeFileSync(temporaryPath, content);
  fs.renameSync(temporaryPath, filePath);
}
