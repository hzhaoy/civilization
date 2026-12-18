import fs from "node:fs";
import path from "node:path";

import { parseOfficialRawEpisode, type OfficialRawEpisode } from "./episode-sync.ts";
import { buildCompoundingContext, renderCompoundingOutputs } from "./wiki-compounding.ts";
import { parseGeminiResponse, toGeminiRequest } from "./wiki-gemini.ts";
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
const provider = process.env.WIKI_MODEL_PROVIDER?.trim() || "openai";
if (provider !== "openai" && provider !== "gemini") {
  throw new Error("WIKI_MODEL_PROVIDER must be openai or gemini");
}
const gemini = provider === "gemini";
const keyName = gemini ? "GEMINI_API_KEY" : "OPENAI_API_KEY";
const model = gemini
  ? process.env.GEMINI_MODEL?.trim() || "gemini-4-hydrogen"
  : process.env.OPENAI_MODEL?.trim() || "gpt-5.6";
if (gemini && !/^gemini-[a-z0-9.-]+$/.test(model)) {
  throw new Error("GEMINI_MODEL must be a Gemini model ID without the models/ prefix");
}
const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || args[0] !== "--preview-year" || !/^\d{4}$/.test(args[1] ?? ""))) {
  throw new Error("Usage: bun run refine:wiki [--preview-year YYYY]");
}
const previewYear = args.length ? Number(args[1]) : undefined;
const startedAt = Date.now();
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

const selectedEpisodes = previewYear === undefined
  ? missingEpisodes : missingEpisodes.filter((episode) => episode.year === previewYear);
if (previewYear !== undefined && selectedEpisodes.length !== 1) {
  throw new Error(`Preview year ${previewYear} must have a raw transcript and no published Wiki page`);
}

if (missingEpisodes.length === 0) {
  console.log("wiki refinement is current; every official raw episode has a published wiki page");
  process.exit(0);
}

const apiKey = process.env[keyName]?.trim();
if (!apiKey) {
  throw new Error(
    `${keyName} is required to refine ${selectedEpisodes.length} official raw episode(s) without wiki pages`,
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

for (const episode of selectedEpisodes) {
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
  const result = gemini ? parseGeminiResponse(response) : undefined;
  if (previewYear !== undefined && result) {
    const usage = Object.fromEntries(["promptTokenCount", "candidatesTokenCount", "thoughtsTokenCount", "totalTokenCount"]
      .flatMap((key) => typeof result.usage[key] === "number" ? [[key, result.usage[key]]] : []));
    console.log(`Gemini usage: ${JSON.stringify(usage)}`);
  }
  const refinement = validateCompoundingRefinement(
    result ? result.output : extractStructuredOutput(response),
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
  `- 使用 ${gemini ? "Gemini API" : "OpenAI Responses API"} 模型 \`${model}\` 对照官方文稿生成结构化单集知识页。`,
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

if (previewYear !== undefined) {
  console.log(`Preview ${previewYear} validated with ${provider}/${model} in ${Math.round((Date.now() - startedAt) / 1000)} s; no Wiki files written.`);
  for (const filePath of stagedOutputs.keys()) console.log(`Would update: ${path.relative(rootDir, filePath)}`);
  process.exit(0);
}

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
  const url = gemini
    ? `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`
    : `${baseUrl}/responses`;
  const body = JSON.stringify(gemini ? toGeminiRequest(request) : request);
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (gemini) headers["x-goog-api-key"] = key;
  else headers.authorization = `Bearer ${key}`;
  let lastError: unknown;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers,
        body,
        signal: AbortSignal.timeout(180_000),
      });
      const responseBody = await response.text();
      if (response.ok) return JSON.parse(responseBody) as unknown;

      if (gemini && response.status === 400) {
        // Log only recognized diagnostic categories, not the provider body or request.
        const checks = {
          invalid_key: /API_KEY_INVALID|API key not valid/i,
          location: /user location|not (?:available|supported) in (?:your|this) (?:country|region|location)|FAILED_PRECONDITION/i,
          schema_complexity: /too many states|too complex|schema.{0,50}(?:complex|limit|size)/i,
          schema: /schema|additionalProperties|minLength|maxLength|uniqueItems/i,
          model_or_method: /not supported for generateContent|model.{0,100}(?:not found|unsupported|not available)/i,
          billing: /billing|paid tier/i,
          token_limit: /token.{0,30}(?:limit|maximum)|maxOutputTokens/i,
          invalid_argument: /INVALID_ARGUMENT/i,
        };
        console.log("Gemini 400 categories: " + Object.entries(checks)
          .filter(([, pattern]) => pattern.test(responseBody)).map(([label]) => label).join(", "));
      }
      lastError = new Error(`${provider} Wiki API failed: HTTP ${response.status}`);
      if (response.status !== 429 && response.status < 500) break;
    } catch (error) {
      lastError = error;
    }

    if (attempt < attempts) await Bun.sleep(1_000 * 2 ** (attempt - 1));
  }

  throw lastError instanceof Error ? lastError : new Error(`${provider} Wiki API request failed`);
}

function writeFileAtomic(filePath: string, content: string): void {
  const temporaryPath = `${filePath}.tmp-${process.pid}`;
  fs.writeFileSync(temporaryPath, content);
  fs.renameSync(temporaryPath, filePath);
}
