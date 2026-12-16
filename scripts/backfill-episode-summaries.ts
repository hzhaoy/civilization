import fs from "node:fs";
import path from "node:path";

import { readerData } from "../data/reader-data.ts";

const rootDir = path.resolve(import.meta.dir, "..");
const minimumLength = 120;
const maximumLength = 180;
const write = process.argv.includes("--write");
const print = process.argv.includes("--print");
const curatedOverrides: Readonly<Record<number, string>> = {
  1112:
    "1112年苏辙去世，唐宋八大家最后一位离场。古文运动不是简单复古，而是借先秦两汉散文重建思想生产工具：韩愈提出道统和语言问题，柳宗元拓宽题材，欧阳修把文章标准制度化，王安石、曾巩和三苏再将它用于政论、学术与叙事。苏辙的晚年著述最终把这套表达稳定为可持续使用的文明能力。",
  1114:
    "1114年的北宋仍显繁华，《清明上河图》和《东京梦华录》留下了开封盛景；靖康之后，汴京人口骤降，繁华再难复制。汴京并非依靠单一政策兴盛，而是水运、禁军、市场开放与城市网络共同强化的结果。正因这些条件高度特殊，北宋灭亡后便很难再长出第二个汴京。",
  1116:
    "辽朝依靠南北面官制分别治理农耕与游牧地区，再通过四时捺钵连接各地、以斡鲁朵掌握核心军力，从而维持了两百年的多族群统治。但这套制度也让军队、行政调度和政治忠诚过度依赖皇帝这一个中心。护步达冈战败后，皇帝失去核心武力，移动中枢和双轨治理相继失效，各族群随即转向自保，一次军事失败最终演变成十一年内的王朝级联崩溃。",
};

function length(value: string): number {
  return [...value].length;
}

function stripTerminalPunctuation(value: string): string {
  return value.trim().replace(/[。！？；，、：]+$/u, "");
}

function sentence(value: string): string {
  return `${stripTerminalPunctuation(value)}。`;
}

function takeCompletePrefix(value: string, budget: number): string {
  const source = stripTerminalPunctuation(value);
  if (length(source) <= budget) return source;

  const parts = source.split(/(?<=[，；：])/u);
  let selected = "";
  for (const part of parts) {
    if (length(selected + part) > budget) break;
    selected += part;
  }
  selected = stripTerminalPunctuation(selected);
  if (selected) return selected;

  const commas = [...source.matchAll(/[，；：]/gu)]
    .map((match) => match.index ?? -1)
    .filter((index) => index >= 12 && index <= budget);
  const boundary = commas.at(-1);
  if (boundary !== undefined) return source.slice(0, boundary);

  throw new Error(`cannot shorten a summary clause to ${budget} characters: ${source}`);
}

function renderSummary(episode: (typeof readerData.episodes)[number]): string {
  const curated = curatedOverrides[episode.year];
  if (curated) return curated;

  const contextSentence = sentence(episode.chinaContext);
  const thesisSentence = sentence(episode.thesis);
  let summary = `${contextSentence}${thesisSentence}`;

  if (length(summary) > maximumLength) {
    const contextBudget = maximumLength - length(thesisSentence);
    summary = `${sentence(takeCompletePrefix(episode.chinaContext, contextBudget - 1))}${thesisSentence}`;
  }

  if (length(summary) < minimumLength) {
    const routeLead = "节目据此展开论证：";
    const route = episode.argumentSteps
      .slice(0, 2)
      .map((step) => stripTerminalPunctuation(step.detail))
      .join("；");
    const fixedLength = length(contextSentence) + length(thesisSentence) + 1;
    const routeBudget = maximumLength - fixedLength;
    const routeSentence = sentence(
      `${routeLead}${takeCompletePrefix(route, routeBudget - length(routeLead) - 1)}`,
    );
    summary = `${contextSentence}${routeSentence}${thesisSentence}`;
  }

  if (length(summary) > 150 && [...summary.matchAll(/[。！？]/gu)].length === 2) {
    summary = summary.replace("；", "。");
  }

  if (length(summary) < minimumLength || length(summary) > maximumLength) {
    throw new Error(
      `${episode.year}: generated summary length ${length(summary)} is outside ${minimumLength}-${maximumLength}`,
    );
  }

  const sentenceCount = [...summary.matchAll(/[。！？]/gu)].length;
  if (sentenceCount < 2 || sentenceCount > 3) {
    throw new Error(`${episode.year}: generated summary must contain 2-3 sentences, received ${sentenceCount}`);
  }
  return summary;
}

function updateEpisodeMarkdown(markdown: string, summary: string, year: number): string {
  if (/^summary:/mu.test(markdown)) {
    throw new Error(`${year}: summary already exists`);
  }
  if (markdown.includes("## 内容摘要")) {
    throw new Error(`${year}: 内容摘要 section already exists`);
  }

  const withFrontmatter = markdown.replace(
    /^(coreQuestion: .+)$/mu,
    `$1\nsummary: ${JSON.stringify(summary)}`,
  );
  if (withFrontmatter === markdown) throw new Error(`${year}: coreQuestion field not found`);

  const withSection = withFrontmatter.replace(
    /^(## 一句话主旨)$/mu,
    `## 内容摘要\n\n${summary} [^raw]\n\n$1`,
  );
  if (withSection === withFrontmatter) throw new Error(`${year}: 一句话主旨 section not found`);
  return withSection;
}

const summaries = readerData.episodes.map((episode) => ({
  year: episode.year,
  summary: renderSummary(episode),
}));

for (const item of summaries) {
  if (print) console.log(`${item.year}\t${length(item.summary)}\t${item.summary}`);
  const filePath = path.join(rootDir, "knowledge/wiki/episodes", `${item.year}.md`);
  const markdown = fs.readFileSync(filePath, "utf8");
  const updated = updateEpisodeMarkdown(markdown, item.summary, item.year);
  if (write) fs.writeFileSync(filePath, updated);
}

const lengths = summaries.map((item) => length(item.summary)).sort((left, right) => left - right);
console.log(
  `${write ? "wrote" : "validated"} ${summaries.length} episode summaries; ` +
    `min=${lengths[0]}, median=${lengths[Math.floor(lengths.length / 2)]}, max=${lengths.at(-1)}`,
);
