import fs from "node:fs";
import path from "node:path";

import { buildWikiData } from "./wiki-data.ts";
import { requestWikiOutput, wikiProvider } from "./wiki-provider.ts";
import { archiveTransaction, validateArchive } from "./archive-transaction.ts";
import {
  buildWikiQueryRequest,
  renderWikiQueryPage,
  validateWikiQueryResult,
  type WikiQueryPageType,
} from "./wiki-query.ts";

const rootDir = path.resolve(import.meta.dir, "..");
const question = option("--question");
const pageType = option("--type") as WikiQueryPageType | undefined;
const slug = option("--slug");
const write = process.argv.includes("--write");

if (!question?.trim()) throw new Error("usage: bun run query:wiki -- --question <问题> --type comparison|synthesis [--write --slug <slug>]");
if (pageType !== "comparison" && pageType !== "synthesis") {
  throw new Error("--type must be comparison or synthesis");
}
if (/[\r\n]|\[\[|\[\^|<!--|-->|<\/?[a-zA-Z]/.test(question)) throw new Error("Expected one plain-text question");
if (write && (!slug || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))) {
  throw new Error("--write requires an ASCII kebab-case --slug");
}

const directoryName = pageType === "comparison" ? "comparisons" : "syntheses";
const relativePage = path.join("knowledge/wiki", directoryName, slug + ".md");
if (write && fs.existsSync(path.join(rootDir, relativePage))) throw new Error(`${relativePage} already exists`);

const config = wikiProvider(process.env);
const data = buildWikiData(rootDir);
const { output } = await requestWikiOutput(
  buildWikiQueryRequest(question, pageType, data.episodes, config.model), config,
);
const result = validateWikiQueryResult(
  output,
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
  await archiveTransaction(rootDir, async (stage) => {
    const pagePath = path.join(stage, relativePage);
    fs.writeFileSync(pagePath, markdown, { flag: "wx" });
    const logPath = path.join(stage, "knowledge/wiki/log.md");
    const currentLog = fs.readFileSync(logPath, "utf8");
    const logEntry = `## [${today}] query-${pageType} | ${result.title}

- 用户查询：${question}
- 通过长期复用价值门槛后写入 [[${directoryName}/${slug}]]，每条综合判断均保存精确支撑年份。

`;
    if (!currentLog.includes("\n\n")) throw new Error("Expected a wiki log heading");
    fs.writeFileSync(logPath, currentLog.replace("\n\n", () => "\n\n" + logEntry));
    await validateArchive(stage);
  });
  console.log(`wrote ${relativePage}, collection index, wiki log and regenerated data`);
}

function option(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}
