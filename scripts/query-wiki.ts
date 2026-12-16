import fs from "node:fs";
import path from "node:path";

import { buildWikiData } from "./wiki-data.ts";
import { extractStructuredOutput } from "./wiki-refinement.ts";
import {
  buildWikiQueryRequest,
  renderWikiQueryCollectionIndex,
  renderWikiQueryPage,
  validateWikiQueryResult,
  type WikiQueryPageType,
} from "./wiki-query.ts";

const rootDir = path.resolve(import.meta.dir, "..");
const question = option("--question");
const pageType = option("--type") as WikiQueryPageType | undefined;
const slug = option("--slug");
const write = process.argv.includes("--write");
const model = process.env.OPENAI_MODEL ?? "gpt-5.6";
const apiKey = process.env.OPENAI_API_KEY;
const apiBaseUrl = (process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1").replace(/\/$/, "");

if (!question) throw new Error("usage: bun run query:wiki -- --question <问题> --type comparison|synthesis [--write --slug <slug>]");
if (pageType !== "comparison" && pageType !== "synthesis") {
  throw new Error("--type must be comparison or synthesis");
}
if (!apiKey) throw new Error("OPENAI_API_KEY is required for wiki queries");
if (write && (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))) {
  throw new Error("--write requires an ASCII kebab-case --slug");
}

const data = buildWikiData(rootDir);
const response = await fetch(`${apiBaseUrl}/responses`, {
  method: "POST",
  headers: {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify(buildWikiQueryRequest(question, pageType, data.episodes, model)),
});
if (!response.ok) throw new Error(`OpenAI request failed (${response.status}): ${await response.text()}`);
const result = validateWikiQueryResult(
  extractStructuredOutput(await response.json()),
  pageType,
  new Set(data.episodes.map(({ year }) => year)),
);
const today = new Date().toISOString().slice(0, 10);
const markdown = renderWikiQueryPage(question, result, today);

if (!write) {
  console.log(markdown);
  console.log("\n未写回：只有显式传入 --write --slug 才会修改 Wiki。");
} else if (!result.durableValue) {
  console.log(markdown);
  console.log("\n未写回：该回答未达到长期复用价值门槛。");
} else {
  const writeSlug = slug as string;
  const directoryName = pageType === "comparison" ? "comparisons" : "syntheses";
  const directory = path.join(rootDir, "knowledge/wiki", directoryName);
  fs.mkdirSync(directory, { recursive: true });
  const pagePath = path.join(directory, `${writeSlug}.md`);
  if (fs.existsSync(pagePath)) throw new Error(`${path.relative(rootDir, pagePath)} already exists`);
  const indexPath = path.join(directory, "index.md");
  const index = renderWikiQueryCollectionIndex(pageType, [
    ...readCollection(directory),
    { title: result.title, slug: writeSlug, question },
  ]);
  const logPath = path.join(rootDir, "knowledge/wiki/log.md");
  const currentLog = fs.readFileSync(logPath, "utf8");
  const logEntry = `## [${today}] query-${pageType} | ${result.title}

- 用户查询：${question}
- 通过长期复用价值门槛后写入 [[${directoryName}/${slug}]]；每条综合判断均保存精确支撑年份。

`;
  writeTransaction([
    [pagePath, markdown],
    [indexPath, index],
    [logPath, currentLog.replace(/^# .+\n\n/, (heading) => `${heading}${logEntry}`)],
  ]);
  console.log(`wrote ${path.relative(rootDir, pagePath)}, collection index, and wiki log`);
}

function option(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function readCollection(directory: string): { title: string; slug: string; question?: string }[] {
  if (!fs.existsSync(directory)) return [];
  return fs
    .readdirSync(directory)
    .filter((fileName) => fileName.endsWith(".md") && fileName !== "index.md")
    .map((fileName) => {
      const markdown = fs.readFileSync(path.join(directory, fileName), "utf8");
      return {
        title: markdown.match(/^# (.+)$/m)?.[1] ?? path.basename(fileName, ".md"),
        slug: path.basename(fileName, ".md"),
        question: markdown.match(/^question: "(.+)"$/m)?.[1],
      };
    });
}

function writeTransaction(outputs: readonly (readonly [string, string])[]): void {
  const originals = new Map<string, string | null>(
    outputs.map(([filePath]) => [filePath, fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf8") : null]),
  );
  try {
    for (const [filePath, content] of outputs) fs.writeFileSync(filePath, content);
  } catch (error) {
    for (const [filePath, content] of originals) {
      if (content === null) fs.rmSync(filePath, { force: true });
      else fs.writeFileSync(filePath, content);
    }
    throw error;
  }
}
