import fs from "node:fs";
import path from "node:path";

import type {
  WikiCompoundingRefinement,
  WikiIssue,
  WikiSynthesisPatch,
} from "./wiki-refinement.ts";
import {
  entityDefinitions, entityOccurrences, entityRegistry, episodeTopics, topicDefinitions, type EntityDefinition,
} from "./wiki-taxonomy.ts";
import { generatedBacklinksEnd, generatedBacklinksStart, type NavigationEpisode } from "./wiki-navigation.ts";

export const compoundSynthesisStart = "<!-- COMPOUND-SYNTHESIS:START -->";
export const compoundSynthesisEnd = "<!-- COMPOUND-SYNTHESIS:END -->";

export function citationScopes(episodes: readonly NavigationEpisode[], registered = entityDefinitions): Record<string, number[]> {
  const result: Record<string, number[]> = {};
  for (const episode of episodes) {
    const add = (target: string) => (result[target] ??= []).push(episode.year);
    for (const theme of episode.themes) add(`themes/${theme}.md`);
    for (const topic of episodeTopics(episode)) add(`topics/${topic}.md`);
  }
  const identities = new Set(registered.map(({ type, name }) => type + ":" + name));
  for (const { name, years } of entityOccurrences(episodes, identities)) {
    result[`entities/${name}.md`] = years;
  }
  return result;
}

export interface CompoundingContext {
  readonly registered: readonly EntityDefinition[];
  readonly pages: Readonly<Record<string, string>>;
  readonly availableEntityPages: readonly string[];
  readonly existingContradictionTitles: readonly string[];
  readonly existingOpenQuestionTitles: readonly string[];
}

export interface WikiFileOutput {
  readonly filePath: string;
  readonly markdown: string;
}

export function buildCompoundingContext(
  rootDir: string,
  overlays: ReadonlyMap<string, string> = new Map(),
): CompoundingContext {
  const wikiDir = path.join(rootDir, "knowledge/wiki");
  const { definitions: registered } = entityRegistry(rootDir);
  const relativePages = [
    ...Object.keys(themePagePaths()),
    ...topicDefinitions.map((topic) => `topics/${topic.name}.md`),
    ...registered.map((entity) => `entities/${entity.name}.md`),
    "overview.md",
    "synthesis.md",
    "contradictions.md",
    "open-questions.md",
  ];
  const pages = Object.fromEntries(
    relativePages.map((relativePath) => {
      const filePath = path.join(wikiDir, relativePath);
      return [relativePath, stripGeneratedBacklinks(readWithOverlay(filePath, overlays))];
    }),
  );

  return {
    pages,
    registered,
    availableEntityPages: registered.map((entity) => entity.name),
    existingContradictionTitles: extractIssueTitles(pages["contradictions.md"] ?? ""),
    existingOpenQuestionTitles: extractIssueTitles(pages["open-questions.md"] ?? ""),
  };
}

export function renderCompoundingOutputs(
  rootDir: string,
  refinement: WikiCompoundingRefinement,
  overlays: ReadonlyMap<string, string> = new Map(),
): WikiFileOutput[] {
  const wikiDir = path.join(rootDir, "knowledge/wiki");
  const outputs: WikiFileOutput[] = [];

  for (const patch of refinement.themePatches) {
    const filePath = path.join(wikiDir, "themes", `${patch.target}.md`);
    outputs.push({
      filePath,
      markdown: replaceCompoundingSection(
        readWithOverlay(filePath, overlays),
        "累积综合",
        renderSynthesisPatch(patch),
      ),
    });
  }

  for (const patch of refinement.topicPatches) {
    const filePath = path.join(wikiDir, "topics", `${patch.target}.md`);
    outputs.push({
      filePath,
      markdown: replaceCompoundingSection(
        readWithOverlay(filePath, overlays),
        "累积综合",
        renderSynthesisPatch(patch),
      ),
    });
  }

  for (const patch of refinement.entityPatches) {
    const filePath = path.join(wikiDir, "entities", `${patch.target}.md`);
    outputs.push({
      filePath,
      markdown: replaceCompoundingSection(
        readWithOverlay(filePath, overlays),
        "跨集综合",
        renderSynthesisPatch(patch),
      ),
    });
  }

  const overviewPath = path.join(wikiDir, "overview.md");
  outputs.push({
    filePath: overviewPath,
    markdown: replaceCompoundingSection(
      readWithOverlay(overviewPath, overlays) || renderGlobalTemplate("《文明之旅》Wiki Overview", "全局概览"),
      "全局概览",
      renderSynthesisPatch(refinement.overviewPatch),
    ),
  });

  const synthesisPath = path.join(wikiDir, "synthesis.md");
  outputs.push({
    filePath: synthesisPath,
    markdown: replaceCompoundingSection(
      readWithOverlay(synthesisPath, overlays) || renderGlobalTemplate("《文明之旅》跨集综合", "当前综合"),
      "当前综合",
      renderSynthesisPatch(refinement.synthesisPatch),
    ),
  });

  outputs.push(
    renderIssueOutput(
      path.join(wikiDir, "contradictions.md"),
      "跨集张力与矛盾",
      "当前记录",
      refinement.contradictions,
      overlays,
    ),
    renderIssueOutput(
      path.join(wikiDir, "open-questions.md"),
      "开放问题",
      "当前记录",
      refinement.openQuestions,
      overlays,
    ),
  );

  return outputs;
}

export function replaceCompoundingSection(
  markdown: string,
  heading: string,
  replacement: string,
): string {
  const block = `## ${heading}\n\n${compoundSynthesisStart}\n${replacement}\n${compoundSynthesisEnd}`;
  const startCount = count(markdown, compoundSynthesisStart);
  const endCount = count(markdown, compoundSynthesisEnd);

  if (startCount === 1 && endCount === 1) {
    const start = markdown.lastIndexOf(`## `, markdown.indexOf(compoundSynthesisStart));
    const end = markdown.indexOf(compoundSynthesisEnd) + compoundSynthesisEnd.length;
    if (start < 0) throw new Error("compound synthesis marker must follow a level-two heading");
    return `${markdown.slice(0, start)}${block}${markdown.slice(end)}`;
  }
  if (startCount !== 0 || endCount !== 0) {
    throw new Error("compound synthesis markers must each appear exactly once or not at all");
  }

  const episodesHeading = markdown.match(/^## Episodes\s*$/m);
  if (episodesHeading?.index !== undefined) {
    return `${markdown.slice(0, episodesHeading.index).trimEnd()}\n\n${block}\n\n${markdown.slice(episodesHeading.index)}`;
  }
  return `${markdown.trimEnd()}\n\n${block}\n`;
}

export function extractIssueTitles(markdown: string): string[] {
  return [...markdown.matchAll(/^- \*\*(.+?)\*\*：/gm)].map((match) => match[1] ?? "").filter(Boolean);
}

export function renderSynthesisPatch(patch: WikiSynthesisPatch): string {
  const claims = [patch.summary, ...patch.insights];
  const updatedThrough = Math.max(...claims.flatMap((claim) => claim.relatedYears));
  return [
    `<!-- COMPOUND-UPDATED-THROUGH:${updatedThrough} -->`,
    `${patch.summary.text}（依据：${renderYears(patch.summary.relatedYears)}） [^episodes]`,
    "",
    ...patch.insights.map(
      (insight) => `- ${insight.text}（依据：${renderYears(insight.relatedYears)}） [^episodes]`,
    ),
  ].join("\n");
}

function renderYears(years: readonly number[]): string {
  return years.map((year) => `[[${year}]]`).join("、");
}

function renderIssueOutput(
  filePath: string,
  title: string,
  heading: string,
  issues: readonly WikiIssue[],
  overlays: ReadonlyMap<string, string>,
): WikiFileOutput {
  const current = readWithOverlay(filePath, overlays) || renderIssueTemplate(title, heading);
  const content = issues.length > 0
    ? issues
        .map(
          (issue) =>
            `- **${issue.title}**：${issue.detail} 关联单集：${issue.relatedYears
              .map((year) => `[[${year}]]`)
              .join("、")}。 [^episodes]`,
        )
        .join("\n")
    : "- 当前没有需要登记的条目。 [^episodes]";
  return {
    filePath,
    markdown: replaceCompoundingSection(current, heading, content),
  };
}

function renderGlobalTemplate(title: string, heading: string): string {
  return `# ${title}

本页是随新单集持续更新的全局知识层，不代替单集原稿，而是把跨集模式、变化与关联集中到可复查的入口。 [^episodes]

## ${heading}

${compoundSynthesisStart}
- 等待首次完整综合。 [^episodes]
${compoundSynthesisEnd}

[^episodes]: 本页综合内容以所列关联单集及其官方文稿为依据；节目及官方文稿在本项目中作为已完成史料核验的可信内容依据。
`;
}

function renderIssueTemplate(title: string, heading: string): string {
  return `# ${title}

本页记录单集之间值得继续比较的表面张力、解释分歧或尚未闭合的问题；条目不是事实错误判定，而是后续综合工作的入口。 [^episodes]

## ${heading}

${compoundSynthesisStart}
- 当前没有需要登记的条目。 [^episodes]
${compoundSynthesisEnd}

[^episodes]: 本页条目以所列关联单集及其官方文稿为依据；节目及官方文稿在本项目中作为已完成史料核验的可信内容依据。
`;
}

function stripGeneratedBacklinks(markdown: string): string {
  const start = markdown.indexOf(generatedBacklinksStart);
  const end = markdown.indexOf(generatedBacklinksEnd);
  if (start < 0 || end < start) return markdown;
  return `${markdown.slice(0, start)}${markdown.slice(end + generatedBacklinksEnd.length)}`.trim();
}

function readWithOverlay(filePath: string, overlays: ReadonlyMap<string, string>): string {
  const overlay = overlays.get(filePath);
  if (overlay !== undefined) return overlay;
  return fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf8") : "";
}

function themePagePaths(): Record<string, string> {
  return {
    "themes/制度演化.md": "制度演化",
    "themes/权力交接.md": "权力交接",
    "themes/文明碰撞.md": "文明碰撞",
    "themes/人物命运.md": "人物命运",
  };
}

function count(value: string, needle: string): number {
  return value.split(needle).length - 1;
}
