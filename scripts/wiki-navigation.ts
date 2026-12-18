import {
  episodeTopics,
  type EntityDefinition,
  type TopicDefinition,
} from "./wiki-taxonomy.ts";

export const generatedBacklinksStart = "<!-- AUTO-GENERATED BACKLINKS:START -->";
export const generatedBacklinksEnd = "<!-- AUTO-GENERATED BACKLINKS:END -->";
export const generatedRelatedBacklinksStart = "<!-- AUTO-GENERATED RELATED-BACKLINKS:START -->";
export const generatedRelatedBacklinksEnd = "<!-- AUTO-GENERATED RELATED-BACKLINKS:END -->";

export interface NavigationEpisode {
  readonly year: number;
  readonly title: string;
  readonly themes: readonly string[];
  readonly primaryTopic: string;
  readonly secondaryTopics: readonly string[];
  readonly relatedYears?: readonly number[];
  readonly people?: readonly string[];
  readonly places?: readonly string[];
  readonly institutions?: readonly string[];
  readonly events?: readonly string[];
}

export type ThemeSummaries = Readonly<Record<string, string>>;

export const defaultThemeSummaries = {
  制度演化: "追踪国家能力、法律、选官、财政、地方治理和知识制度如何在具体难题中变化。",
  权力交接: "观察皇权、君臣关系、合法性、党争与责任结构如何塑造政治选择。",
  文明碰撞: "连接辽宋关系、欧亚世界、宗教贸易、战争交流与多元治理。",
  人物命运: "从个人处境进入时代，理解选择、性格、制度和偶然性怎样共同作用。",
} as const;

export function renderWikiIndex(
  episodes: readonly NavigationEpisode[],
  themeSummaries: ThemeSummaries,
  topics: readonly TopicDefinition[] = [],
  entities: readonly EntityDefinition[] = [],
  specials: readonly { slug: string; title: string }[] = [],
): string {
  const firstEpisode = episodes[0];
  const lastEpisode = episodes.at(-1);
  if (!firstEpisode || !lastEpisode) {
    throw new Error("cannot render wiki index without episodes");
  }

  const episodeLinks = episodes.map((episode) => `- [[${episode.year}]]：${episode.title}`).join("\n");
  const themeLinks = Object.entries(themeSummaries)
    .map(([name, summary]) => `- [[${name}]]：${summary}`)
    .join("\n");
  const topicLinks = topics
    .map((topic) => `- [[${topic.name}]]（[[${topic.parentTheme}]]）：${topic.summary}`)
    .join("\n");
  const entityLinks = entities
    .map((entity) => `- [[${entity.name}]]（${entity.type}）：${entity.summary}`)
    .join("\n");

  return `# 《文明之旅》LLM Wiki Index

本 wiki 当前覆盖 \`${firstEpisode.year}-${lastEpisode.year}\`，共 ${episodes.length} 集。新增剧集时运行 \`bun run update:latest\`，自动完成官方文稿同步、LLM 精编、交叉链接和数据编译。

## Global Knowledge

- [[overview]]：覆盖范围、知识层次、阅读入口与最新变化。
- [[synthesis]]：随新单集持续修订的跨集解释框架。
- [[contradictions]]：不同单集之间需要继续解释的表面张力。
- [[open-questions]]：尚未闭合、等待后续单集推进的问题。
- [[comparisons/index]]：已经沉淀的跨集比较，逐条列出精确支撑年份。
- [[syntheses/index]]：由用户问题触发、通过长期复用价值门槛的专题综合。
- [[compounding-ledger]]：逐集记录主题、专题和核心实体的复利覆盖范围。

${specials.length ? `## 节目导览（不占纪年集数）\n\n${specials.map(({slug, title}) => `- [[specials/${slug}|${title}]]`).join("\n")}\n\n` : ""}## Episodes

${episodeLinks}

## Themes

${themeLinks}

## Topics

${topicLinks || "- 二级专题待建立。"}

## Promoted Entities

${entityLinks || "- 核心实体页待建立。"}

## Entity Index

完整实体索引由编译脚本从单集字段生成。达到晋升阈值的实体页负责别名、包含范围、相关概念、跨集解释和稳定入口；其余人物、地点、制度和事件仍可通过站内搜索与关系图谱进入。

## Content Basis

- 已收录年份均有得到公开分享页的官方文稿；节目及官方文稿在本项目中作为已完成史料核验的可信内容依据。
- LLM 负责忠实地结构化整理官方文稿；只有通过 JSON Schema、逐字证据和语义校验的完整单集页才会进入本索引。
`;
}

export function renderCompoundingLedger(
  episodes: readonly NavigationEpisode[],
  entities: readonly EntityDefinition[] = [],
): string {
  const firstEpisode = episodes[0];
  const lastEpisode = episodes.at(-1);
  if (!firstEpisode || !lastEpisode) {
    throw new Error("cannot render compounding ledger without episodes");
  }

  const rows = episodes.map((episode) => {
    const coreEntities = entities
      .filter((entity) => episodeMentionsEntity(episode, entity))
      .map((entity) => `[[${entity.name}]]`);
    return `| [[${episode.year}]] | ${episode.themes
      .map((theme) => `[[${theme}]]`)
      .join("、")} | 主：[[${episode.primaryTopic}]]${
      episode.secondaryTopics.length > 0
        ? `；次：${episode.secondaryTopics.map((topic) => `[[${topic}]]`).join("、")}`
        : ""
    } | ${coreEntities.join("、") || "—"} |`;
  });

  return `# Wiki 复利覆盖账本

本页是由单集 frontmatter 和晋升实体注册表确定性生成的覆盖账本，不是内容质量状态。它回答的是：每一集进入 Wiki 后，哪些主题页、主/次专题页和晋升实体页必须被纳入累积综合；来源可信度仍由单集页的官方文稿出处表达。当前覆盖 \`${firstEpisode.year}-${lastEpisode.year}\`，共 ${episodes.length} 集。

| 单集 | 主题 | 主/次专题 | 晋升实体 |
| --- | --- | --- | --- |
${rows.join("\n")}
`;
}

export function renderThemePage(
  name: string,
  summary: string,
  episodes: readonly NavigationEpisode[],
  existingMarkdown?: string,
): string {
  const base = existingMarkdown ?? `# ${name}\n\n${summary} [^episodes]\n\n## Episodes\n\n## Notes\n\n- 跨集综合判断仍以对应官方文稿和单集页为准。\n`;
  return replaceGeneratedBacklinks(base, renderEpisodeLinks(episodes.filter((episode) => episode.themes.includes(name))));
}

export function renderTopicPage(
  topic: TopicDefinition,
  episodes: readonly NavigationEpisode[],
  existingMarkdown?: string,
): string {
  const base = existingMarkdown ?? `# ${topic.name}

${topic.summary} [^episodes]

## 核心问题

${topic.question} [^episodes]

## 上位主题

- [[${topic.parentTheme}]]

## 阅读方法

本专题把跨集重复出现的问题聚合到同一入口。先沿单集理解具体处境，再比较相似工具在不同时期产生的不同后果。 [^episodes]

## Episodes

## Notes

- 专题正文由 LLM 或人工综合维护；下方单集反向链接由脚本更新。
- 新的综合判断必须能回到单集页和官方文稿，不能只凭专题名称推演。
`;
  return replaceGeneratedBacklinks(
    base,
    renderEpisodeLinks(episodes.filter((episode) => episodeTopics(episode).includes(topic.name))),
  );
}

export function renderEntityPage(
  entity: EntityDefinition,
  episodes: readonly NavigationEpisode[],
  existingMarkdown?: string,
): string {
  const aliases = entity.aliases.length > 0 ? entity.aliases.join("、") : "暂无收录别名";
  const includes = entity.includes ?? [];
  const relatedConcepts = entity.relatedConcepts ?? [];
  const relatedEpisodes = filterEntityEpisodes(entity, episodes);
  const representativeYears = relatedEpisodes
    .filter((_, index) => index === 0 || index === relatedEpisodes.length - 1 || index % 3 === 0)
    .slice(0, 8)
    .map((episode) => `[[${episode.year}]]`)
    .join("、");
  const latestYear = relatedEpisodes.at(-1)?.year;
  const base = existingMarkdown ?? `---
name: ${JSON.stringify(entity.name)}
type: ${JSON.stringify(entity.type)}
aliases: [${entity.aliases.map((alias) => JSON.stringify(alias)).join(", ")}]
includes: [${includes.map((item) => JSON.stringify(item)).join(", ")}]
relatedConcepts: [${relatedConcepts.map((item) => JSON.stringify(item)).join(", ")}]
---

# ${entity.name}

${entity.summary} [^episodes]

## 观察视角

${entity.lens} [^episodes]

## 别名

${aliases}

## 包含范围

${includes.length > 0 ? includes.join("、") : "不聚合额外子事件；本页只收拢规范名与别名对应内容。"} [^episodes]

## 相关概念

${relatedConcepts.length > 0 ? relatedConcepts.join("、") : "暂无登记的聚合关系。"} [^episodes]

## 跨集综合

<!-- COMPOUND-SYNTHESIS:START -->
<!-- COMPOUND-UPDATED-THROUGH:${latestYear} -->
${entity.name}在当前语料中关联 ${relatedEpisodes.length} 集，是达到实体晋升阈值后建立的稳定跨集入口。${entity.summary}（依据：${representativeYears}） [^episodes]

- ${entity.lens}（依据：${representativeYears}） [^episodes]
- 本页的规范边界由别名、包含范围和相关概念共同限定，避免只按字符串把不同对象混在一起。（依据：${representativeYears}） [^episodes]
<!-- COMPOUND-SYNTHESIS:END -->

## Episodes

## Notes

- 本页使用“类型 + 规范名”作为实体身份；别名只用于归一化和检索，不另建重复实体。
- 跨集综合内容必须回到对应单集和官方文稿核对。
`;
  return replaceGeneratedBacklinks(base, renderEpisodeLinks(relatedEpisodes));
}

export function replaceGeneratedBacklinks(markdown: string, links: string): string {
  const block = `${generatedBacklinksStart}\n${links || "- 暂无关联单集。"}\n\n[^episodes]: 本页综合段落以上述关联单集及其官方文稿为出处；节目及官方文稿在本项目中作为已完成史料核验的可信内容依据。\n${generatedBacklinksEnd}`;
  const startCount = markdown.split(generatedBacklinksStart).length - 1;
  const endCount = markdown.split(generatedBacklinksEnd).length - 1;

  if (startCount === 1 && endCount === 1) {
    const start = markdown.indexOf(generatedBacklinksStart);
    const end = markdown.indexOf(generatedBacklinksEnd, start) + generatedBacklinksEnd.length;
    return `${markdown.slice(0, start)}${block}${markdown.slice(end)}`;
  }
  if (startCount !== 0 || endCount !== 0) {
    throw new Error("generated backlink markers must appear exactly once or not at all");
  }

  const episodesHeading = markdown.match(/^## Episodes\s*$/m);
  if (!episodesHeading || episodesHeading.index === undefined) {
    return `${markdown.trimEnd()}\n\n## Episodes\n\n${block}\n`;
  }

  const contentStart = episodesHeading.index + episodesHeading[0].length;
  const nextHeading = markdown.slice(contentStart).match(/^## /m);
  const contentEnd = nextHeading?.index === undefined ? markdown.length : contentStart + nextHeading.index;
  return `${markdown.slice(0, contentStart)}\n\n${block}\n\n${markdown.slice(contentEnd).replace(/^\n+/, "")}`;
}

export function renderEpisodeRelationBacklinks(
  episode: NavigationEpisode,
  episodes: readonly NavigationEpisode[],
  existingMarkdown: string,
): string {
  const incoming = episodes
    .filter((candidate) => candidate.relatedYears?.includes(episode.year))
    .map((candidate) => `[[${candidate.year}]]`);
  const block = `${generatedRelatedBacklinksStart}
- 被关联单集：${incoming.join("、") || "无"}
${generatedRelatedBacklinksEnd}`;
  const startCount = existingMarkdown.split(generatedRelatedBacklinksStart).length - 1;
  const endCount = existingMarkdown.split(generatedRelatedBacklinksEnd).length - 1;
  if (startCount === 1 && endCount === 1) {
    const start = existingMarkdown.indexOf(generatedRelatedBacklinksStart);
    const end =
      existingMarkdown.indexOf(generatedRelatedBacklinksEnd, start) +
      generatedRelatedBacklinksEnd.length;
    return `${existingMarkdown.slice(0, start)}${block}${existingMarkdown.slice(end)}`;
  }
  if (startCount !== 0 || endCount !== 0) {
    throw new Error("generated related backlink markers must appear exactly once or not at all");
  }
  const association = existingMarkdown.match(/^## 关联\s*$/m);
  if (association?.index === undefined) throw new Error(`episode ${episode.year} is missing 关联`);
  const sectionStart = association.index + association[0].length;
  const nextHeading = existingMarkdown.slice(sectionStart).match(/^## /m);
  const sectionEnd =
    nextHeading?.index === undefined ? existingMarkdown.length : sectionStart + nextHeading.index;
  return `${existingMarkdown.slice(0, sectionEnd).trimEnd()}\n\n${block}\n\n${existingMarkdown
    .slice(sectionEnd)
    .replace(/^\n+/, "")}`;
}

function renderEpisodeLinks(episodes: readonly NavigationEpisode[]): string {
  return episodes.map((episode) => `- [[${episode.year}]]：${episode.title}`).join("\n");
}

function filterEntityEpisodes(
  entity: EntityDefinition,
  episodes: readonly NavigationEpisode[],
): NavigationEpisode[] {
  return episodes.filter((episode) => episodeMentionsEntity(episode, entity));
}

function episodeMentionsEntity(
  episode: NavigationEpisode,
  entity: EntityDefinition,
): boolean {
  const field = {
    人物: "people",
    地点: "places",
    制度: "institutions",
    事件: "events",
  }[entity.type] as "people" | "places" | "institutions" | "events";
  return episode[field]?.includes(entity.name) ?? false;
}
