import fs from "node:fs";
import path from "node:path";

import {
  compoundSynthesisEnd,
  compoundSynthesisStart,
  extractIssueTitles,
} from "./wiki-compounding.ts";
import { parseOfficialRawEpisode } from "./episode-sync.ts";
import { buildWikiData } from "./wiki-data.ts";
import {
  generatedBacklinksEnd,
  generatedBacklinksStart,
  renderCompoundingLedger,
} from "./wiki-navigation.ts";
import {
  entityDefinitions,
  entityPromotionMinEpisodes,
  episodeTopics,
  topicDefinitions,
} from "./wiki-taxonomy.ts";

const rootDir = path.resolve(import.meta.dir, "..");
const data = buildWikiData(rootDir);
const supportedThemes = new Set(["制度演化", "权力交接", "文明碰撞", "人物命运"]);
const supportedTopics: ReadonlySet<string> = new Set(topicDefinitions.map((topic) => topic.name));
const sourcedSections = ["核心问题", "内容摘要", "一句话主旨", "世界局势", "中国现场", "论证地图", "关键实体"] as const;
const compositeRules: readonly { directory: string; sections: ReadonlySet<string> }[] = [
  { directory: "themes", sections: new Set(["__intro", "综合理解", "主要路径", "累积综合"]) },
  { directory: "topics", sections: new Set(["__intro", "核心问题", "阅读方法", "累积综合"]) },
  {
    directory: "entities",
    sections: new Set(["__intro", "观察视角", "包含范围", "相关概念", "跨集综合"]),
  },
];
const globalCompositeRules = [
  { fileName: "overview.md", sections: new Set(["__intro", "全局概览", "阅读入口"]) },
  { fileName: "synthesis.md", sections: new Set(["__intro", "当前综合"]) },
  { fileName: "contradictions.md", sections: new Set(["__intro", "当前记录"]) },
  { fileName: "open-questions.md", sections: new Set(["__intro", "当前记录"]) },
] as const;
const retiredDisclaimerPattern = /独立史料核验|独立来源核验|对照原始史料核验|原典核验|内容缺口|待补(?:充|线索)|待确认线索|\bgaps\b|contentStatus:/;
const errors: string[] = [];
const officialRawEpisodes = new Map(
  fs
    .readdirSync(path.join(rootDir, "knowledge/raw/episodes"))
    .filter((fileName) => /^\d{4}\.md$/.test(fileName))
    .map((fileName) => {
      const filePath = path.join(rootDir, "knowledge/raw/episodes", fileName);
      const raw = parseOfficialRawEpisode(fs.readFileSync(filePath, "utf8"));
      return [raw.year, raw] as const;
    }),
);

for (const episode of data.episodes) {
  const label = episode.wikiPath;
  const raw = officialRawEpisodes.get(episode.year);
  if (!raw) {
    errors.push(`${label}: published wiki page has no parseable official raw source`);
  } else {
    const immutableFields = [
      ["title", episode.title, raw.title],
      ["duration", episode.duration, raw.duration],
      ["publishDate", episode.publishDate, raw.publishDate],
      ["sourceUrls.officialCourse", episode.sourceUrls.officialCourse, raw.sourceUrls.officialCourse],
    ] as const;
    for (const [field, actual, expected] of immutableFields) {
      if (actual !== expected) {
        errors.push(`${label}: ${field} differs from official raw metadata`);
      }
    }
    if (episode.episodeNo !== raw.episodeNo) {
      errors.push(`${label}: episodeNo differs from the official chronological sequence`);
    }
  }
  if (episode.themes.length === 0 || episode.themes.some((theme) => !supportedThemes.has(theme))) {
    errors.push(`${label}: themes must contain only supported top-level themes`);
  }
  const summaryLength = [...episode.summary].length;
  const summarySentenceCount = [...episode.summary.matchAll(/[。！？]/gu)].length;
  if (summaryLength < 120 || summaryLength > 180) {
    errors.push(`${label}: summary must contain 120-180 characters, received ${summaryLength}`);
  }
  if (summarySentenceCount < 2 || summarySentenceCount > 3) {
    errors.push(`${label}: summary must contain 2-3 sentences, received ${summarySentenceCount}`);
  }
  if (!episode.sections["内容摘要"]?.includes(episode.summary)) {
    errors.push(`${label}: 内容摘要 must match the frontmatter summary`);
  }
  const selectedTopics = episodeTopics(episode);
  if (
    episode.secondaryTopics.length > 2 ||
    new Set(selectedTopics).size !== selectedTopics.length ||
    selectedTopics.some((topic) => !supportedTopics.has(topic))
  ) {
    errors.push(`${label}: must contain one unique primary topic and at most two secondary topics`);
  }

  for (const sectionName of sourcedSections) {
    const section = episode.sections[sectionName];
    if (!section) {
      errors.push(`${label}: missing sourced section ${sectionName}`);
      continue;
    }
    const uncited = section
      .split("\n")
      .filter((line) => line.trim() !== "" && !line.includes("[^raw]"));
    if (uncited.length > 0) {
      errors.push(`${label}: ${sectionName} contains paragraph/list items without [^raw] provenance`);
    }
  }

  const sourceSection = episode.sections["出处"];
  const relationshipSection = episode.sections["关联"] ?? "";
  for (const topic of selectedTopics) {
    if (!relationshipSection.includes(`[[${topic}]]`)) {
      errors.push(`${label}: 关联 must link selected topic ${topic}`);
    }
  }
  if (!relationshipSection.includes(`- 主专题：[[${episode.primaryTopic}]]`)) {
    errors.push(`${label}: 关联 must identify the primary topic explicitly`);
  }
  if (!relationshipSection.includes("- 次专题：")) {
    errors.push(`${label}: 关联 must identify secondary topics explicitly`);
  }
  const officialCourse = episode.sourceUrls.officialCourse;
  if (
    !sourceSection ||
    !officialCourse ||
    !sourceSection.includes(officialCourse) ||
    !sourceSection.includes(`../../raw/episodes/${episode.year}.md#transcript`)
  ) {
    errors.push(`${label}: 出处 must link both the official page and local raw transcript`);
  }
  if (!sourceSection?.includes("已完成史料核验的可信内容依据")) {
    errors.push(`${label}: 出处 must state the trusted official-content policy`);
  }
}

const rawYears = new Set(
  officialRawEpisodes.keys(),
);
const wikiYears = new Set(data.episodes.map((episode) => episode.year));
for (const year of rawYears) {
  if (!wikiYears.has(year)) {
    errors.push(`knowledge/raw/episodes/${year}.md: official raw episode has no publishable wiki page`);
  }
}
for (const year of wikiYears) {
  if (!rawYears.has(year)) {
    errors.push(`knowledge/wiki/episodes/${year}.md: published wiki page has no raw source`);
  }
}

for (const topic of data.overview.topics) {
  if (topic.linkedYears.length === 0) errors.push(`${topic.wikiPath}: topic has no linked episodes`);
  if (topic.primaryYears.length === 0) errors.push(`${topic.wikiPath}: topic is never used as a primary topic`);
}

const saturatedTopicEpisodes = data.episodes.filter((episode) => episode.secondaryTopics.length === 2);
if (saturatedTopicEpisodes.length / data.episodes.length > 0.25) {
  errors.push(
    `topic saturation: ${saturatedTopicEpisodes.length}/${data.episodes.length} episodes use all three topic slots`,
  );
}
const averageTopicCount =
  data.episodes.reduce((total, episode) => total + episodeTopics(episode).length, 0) /
  data.episodes.length;
if (averageTopicCount > 2.25) {
  errors.push(`topic saturation: average topic count ${averageTopicCount.toFixed(2)} exceeds 2.25`);
}

const aliasOwners = new Map<string, string>();
for (const entity of entityDefinitions) {
  const owner = `${entity.type}:${entity.name}`;
  for (const value of [entity.name, ...entity.aliases]) {
    const key = `${entity.type}:${value}`;
    const previous = aliasOwners.get(key);
    if (previous && previous !== owner) errors.push(`${key}: alias collides between ${previous} and ${owner}`);
    aliasOwners.set(key, owner);
  }

  const pagePath = path.join(rootDir, "knowledge/wiki/entities", `${entity.name}.md`);
  const markdown = read(pagePath);
  if (!markdown.includes(`name: ${JSON.stringify(entity.name)}`)) {
    errors.push(`${relative(pagePath)}: canonical name differs from the entity registry`);
  }
  if (!markdown.includes(`type: ${JSON.stringify(entity.type)}`)) {
    errors.push(`${relative(pagePath)}: entity type differs from the entity registry`);
  }
  const aliases = `[${entity.aliases.map((alias) => JSON.stringify(alias)).join(", ")}]`;
  if (!markdown.includes(`aliases: ${aliases}`)) {
    errors.push(`${relative(pagePath)}: aliases differ from the entity registry`);
  }
  for (const [field, values] of [
    ["includes", entity.includes],
    ["relatedConcepts", entity.relatedConcepts],
  ] as const) {
    if (!values) continue;
    const serialized = `[${values.map((value) => JSON.stringify(value)).join(", ")}]`;
    if (!markdown.includes(`${field}: ${serialized}`)) {
      errors.push(`${relative(pagePath)}: ${field} differs from the entity registry`);
    }
  }
}

const registeredEntities = new Set(entityDefinitions.map((entity) => `${entity.type}:${entity.name}`));
for (const entity of data.overview.entities) {
  if (
    entity.years.length >= entityPromotionMinEpisodes &&
    !registeredEntities.has(`${entity.type}:${entity.name}`)
  ) {
    errors.push(
      `${entity.type}:${entity.name}: appears in ${entity.years.length} episodes and must be promoted to an entity page`,
    );
  }
}

for (const rule of compositeRules) {
  const directoryPath = path.join(rootDir, "knowledge/wiki", rule.directory);
  for (const fileName of fs.readdirSync(directoryPath).filter((name) => name.endsWith(".md"))) {
    const filePath = path.join(directoryPath, fileName);
    const markdown = read(filePath);
    if (count(markdown, generatedBacklinksStart) !== 1 || count(markdown, generatedBacklinksEnd) !== 1) {
      errors.push(`${relative(filePath)}: generated backlink markers must each appear exactly once`);
    }
    if (!markdown.includes("[^episodes]:")) {
      errors.push(`${relative(filePath)}: missing [^episodes] provenance definition`);
    }
    if (!markdown.includes("已完成史料核验的可信内容依据")) {
      errors.push(`${relative(filePath)}: [^episodes] must state the trusted official-content policy`);
    }
    const synthesisStart = markdown.indexOf(compoundSynthesisStart);
    const synthesisEnd = markdown.indexOf(compoundSynthesisEnd);
    if (synthesisStart >= 0 && synthesisEnd > synthesisStart) {
      const citedYears = [
        ...markdown.slice(synthesisStart, synthesisEnd).matchAll(/\[\[(\d{4})\]\]/g),
      ].map((match) => Number(match[1]));
      const pageName = path.basename(fileName, ".md");
      const applicableYears = new Set(
        data.episodes
          .filter((episode) => {
            if (rule.directory === "themes") return episode.themes.includes(pageName);
            if (rule.directory === "topics") return episodeTopics(episode).includes(pageName);
            const entity = entityDefinitions.find((candidate) => candidate.name === pageName);
            return entity ? episodeMentionsEntity(episode, entity.name) : false;
          })
          .map((episode) => episode.year),
      );
      if (citedYears.length === 0) {
        errors.push(`${relative(filePath)}: compounding synthesis must cite representative episodes`);
      }
      for (const year of citedYears) {
        if (!applicableYears.has(year)) {
          errors.push(
            `${relative(filePath)}: compounding synthesis cites ${year}, which is outside this page's mapped coverage`,
          );
        }
      }
    }

    let currentSection = "";
    let inFrontmatter = false;
    let seenTitle = false;
    for (const [index, line] of markdown.split("\n").entries()) {
      if (index === 0 && line === "---") {
        inFrontmatter = true;
        continue;
      }
      if (inFrontmatter) {
        if (line === "---") inFrontmatter = false;
        continue;
      }
      if (/^# /.test(line)) {
        seenTitle = true;
        currentSection = "__intro";
        continue;
      }
      const heading = line.match(/^## (.+)$/)?.[1];
      if (heading) {
        currentSection = heading;
        continue;
      }
      if (
        seenTitle &&
        rule.sections.has(currentSection) &&
        line.trim() !== "" &&
        !line.trim().startsWith("<!--") &&
        !line.startsWith("#") &&
        !line.includes("[^episodes]")
      ) {
        errors.push(
          `${relative(filePath)}: ${currentSection} contains a paragraph/list item without [^episodes] provenance`,
        );
      }
    }
  }
}

for (const rule of globalCompositeRules) {
  const filePath = path.join(rootDir, "knowledge/wiki", rule.fileName);
  const markdown = read(filePath);
  if (count(markdown, compoundSynthesisStart) !== 1 || count(markdown, compoundSynthesisEnd) !== 1) {
    errors.push(`${relative(filePath)}: compound synthesis markers must each appear exactly once`);
  }
  if (!markdown.includes("[^episodes]:")) {
    errors.push(`${relative(filePath)}: missing [^episodes] provenance definition`);
  }
  lintSourcedComposite(filePath, markdown, rule.sections);
}

const requiredCompoundPages = new Set<string>([
  "knowledge/wiki/overview.md",
  "knowledge/wiki/synthesis.md",
  "knowledge/wiki/contradictions.md",
  "knowledge/wiki/open-questions.md",
]);
for (const theme of supportedThemes) requiredCompoundPages.add(`knowledge/wiki/themes/${theme}.md`);
for (const topic of topicDefinitions) requiredCompoundPages.add(`knowledge/wiki/topics/${topic.name}.md`);
for (const entity of entityDefinitions) requiredCompoundPages.add(`knowledge/wiki/entities/${entity.name}.md`);
for (const relativePath of requiredCompoundPages) {
  const markdown = read(path.join(rootDir, relativePath));
  if (count(markdown, compoundSynthesisStart) !== 1 || count(markdown, compoundSynthesisEnd) !== 1) {
    errors.push(`${relativePath}: missing compounding synthesis maintained for the full historical corpus`);
  }
}

const ledgerPath = path.join(rootDir, "knowledge/wiki/compounding-ledger.md");
const expectedLedger = renderCompoundingLedger(data.episodes, entityDefinitions);
if (read(ledgerPath) !== expectedLedger) {
  errors.push(
    `${relative(ledgerPath)}: coverage ledger does not exactly match every episode's themes, topics, and core entities`,
  );
}

for (const issuePage of ["contradictions.md", "open-questions.md"]) {
  const filePath = path.join(rootDir, "knowledge/wiki", issuePage);
  const titles = extractIssueTitles(read(filePath));
  if (new Set(titles).size !== titles.length) {
    errors.push(`${relative(filePath)}: issue titles must be unique`);
  }
}

for (const filePath of markdownFiles(path.join(rootDir, "knowledge/wiki"))) {
  const markdown = read(filePath);
  if (retiredDisclaimerPattern.test(markdown)) {
    errors.push(`${relative(filePath)}: contains a retired verification or content-gap disclaimer`);
  }
}

if (errors.length > 0) {
  throw new Error(`wiki semantic lint failed:\n- ${errors.join("\n- ")}`);
}

console.log(
  `wiki semantic lint passed: ${data.episodes.length} episodes, ${data.overview.topics.length} topics, ${entityDefinitions.length} promoted entities`,
);

function read(filePath: string): string {
  if (!fs.existsSync(filePath)) {
    errors.push(`${relative(filePath)}: file does not exist`);
    return "";
  }
  return fs.readFileSync(filePath, "utf8");
}

function relative(filePath: string): string {
  return path.relative(rootDir, filePath);
}

function count(value: string, needle: string): number {
  return value.split(needle).length - 1;
}

function lintSourcedComposite(
  filePath: string,
  markdown: string,
  sections: ReadonlySet<string>,
): void {
  let currentSection = "";
  let seenTitle = false;
  for (const line of markdown.split("\n")) {
    if (/^# /.test(line)) {
      seenTitle = true;
      currentSection = "__intro";
      continue;
    }
    const heading = line.match(/^## (.+)$/)?.[1];
    if (heading) {
      currentSection = heading;
      continue;
    }
    if (
      seenTitle &&
      sections.has(currentSection) &&
      line.trim() !== "" &&
      !line.trim().startsWith("<!--") &&
      !line.startsWith("#") &&
      !line.includes("[^episodes]")
    ) {
      errors.push(
        `${relative(filePath)}: ${currentSection} contains a paragraph/list item without [^episodes] provenance`,
      );
    }
  }
}

function markdownFiles(directoryPath: string): string[] {
  return fs.readdirSync(directoryPath, { withFileTypes: true }).flatMap((entry) => {
    const filePath = path.join(directoryPath, entry.name);
    if (entry.isDirectory()) return markdownFiles(filePath);
    return entry.isFile() && entry.name.endsWith(".md") ? [filePath] : [];
  });
}

function episodeMentionsEntity(
  episode: (typeof data.episodes)[number],
  entityName: string,
): boolean {
  return (
    episode.people.includes(entityName) ||
    episode.places.includes(entityName) ||
    episode.institutions.includes(entityName) ||
    episode.events.includes(entityName)
  );
}
