import { atlasNetwork } from "../src/journey/network.ts";
import { placeAtlas } from "./atlas-layout.ts";
import fs from "node:fs";
import path from "node:path";

import { readSpecials } from "./wiki-specials.ts";

import type {
  Episode,
  Entity,
  GraphData,
  GraphEdge,
  GraphEdgeType,
  GraphNode,
  GraphNodeType,
  GraphPageData,
  ReaderData,
  EpisodeHeading,
  EpisodeDetail,
  Theme,
  Topic,
  WikiData,
  WikiLogEntry,
} from "../src/types.ts";
import {
  canonicalizeEntity,
  entityDefinitions,
  topicDefinitions,
} from "./wiki-taxonomy.ts";

type ParsedValue = string | number | ParsedObject | ParsedValue[];

interface ParsedObject {
  [key: string]: ParsedValue;
}

const requiredEpisodeFields = [
  "year",
  "episodeNo",
  "title",
  "duration",
  "publishDate",
  "sourceUrls",
  "coreQuestion",
  "summary",
  "thesis",
  "worldContext",
  "chinaContext",
  "argumentSteps",
  "people",
  "places",
  "institutions",
  "events",
  "themes",
  "primaryTopic",
  "secondaryTopics",
  "relatedYears",
  "reviewPrompts",
] as const;

const arrayEpisodeFields = [
  "people",
  "places",
  "institutions",
  "events",
  "themes",
  "secondaryTopics",
  "relatedYears",
  "reviewPrompts",
] as const;

function splitInlineParts(value: string): string[] {
  const parts: string[] = [];
  let start = 0;
  let quote = false;
  let depth = 0;

  for (let index = 0; index < value.length; index += 1) {
    const character = value[index];
    if (character === '"' && value[index - 1] !== "\\") {
      quote = !quote;
      continue;
    }
    if (quote) continue;
    if (character === "[" || character === "{") depth += 1;
    if (character === "]" || character === "}") depth -= 1;
    if (character === "," && depth === 0) {
      parts.push(value.slice(start, index).trim());
      start = index + 1;
    }
  }

  parts.push(value.slice(start).trim());
  return parts.filter(Boolean);
}

function findInlineColon(value: string): number {
  let quote = false;
  for (let index = 0; index < value.length; index += 1) {
    const character = value[index];
    if (character === '"' && value[index - 1] !== "\\") {
      quote = !quote;
    } else if (character === ":" && !quote) {
      return index;
    }
  }
  return -1;
}

function relativePath(rootDir: string, filePath: string): string {
  return path.relative(rootDir, filePath);
}

function readMarkdown(filePath: string): string {
  return fs.readFileSync(filePath, "utf8");
}

function splitFrontmatter(markdown: string, filePath: string, rootDir: string): { yaml: string; body: string } {
  const match = markdown.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match?.[1] || match[2] === undefined) {
    throw new Error(`${relativePath(rootDir, filePath)} is missing YAML frontmatter`);
  }
  return { yaml: match[1], body: match[2] };
}

function parseScalar(value: string): ParsedValue {
  const trimmed = value.trim();
  if (trimmed === "") return "";
  if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
    const inner = trimmed.slice(1, -1).trim();
    if (inner === "") return [];
    return splitInlineParts(inner).map((item) => parseScalar(item));
  }
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    const object: ParsedObject = {};
    for (const part of splitInlineParts(trimmed.slice(1, -1))) {
      const colon = findInlineColon(part);
      if (colon < 1) throw new Error(`Invalid inline object entry: ${part}`);
      const key = part.slice(0, colon).trim().replace(/^"|"$/g, "");
      object[key] = parseScalar(part.slice(colon + 1));
    }
    return object;
  }
  if (/^".*"$/.test(trimmed)) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (typeof parsed !== "string") throw new Error("not a string");
      return parsed;
    } catch {
      throw new Error(`Invalid quoted scalar: ${trimmed}`);
    }
  }
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  return trimmed;
}

function parseYamlArray(lines: readonly string[], filePath: string, rootDir: string): ParsedValue[] {
  const values: ParsedValue[] = [];

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!line) continue;

    const itemMatch = line.match(/^  -\s+(.*)$/);
    if (!itemMatch?.[1]) continue;

    const item = itemMatch[1];
    if (item.startsWith("{") && item.endsWith("}")) {
      values.push(parseScalar(item));
      continue;
    }
    const objectMatch = item.match(/^([^:]+):\s*(.*)$/);
    if (!objectMatch?.[1] || objectMatch[2] === undefined) {
      values.push(parseScalar(item));
      continue;
    }

    const objectValue: ParsedObject = {
      [objectMatch[1].trim()]: parseScalar(objectMatch[2]),
    };

    while (lines[index + 1]?.startsWith("    ")) {
      index += 1;
      const nestedLine = lines[index];
      const propertyMatch = nestedLine?.trim().match(/^([^:]+):\s*(.*)$/);
      if (!propertyMatch?.[1] || propertyMatch[2] === undefined) {
        throw new Error(`Invalid nested array object in ${relativePath(rootDir, filePath)}: ${nestedLine}`);
      }
      objectValue[propertyMatch[1].trim()] = parseScalar(propertyMatch[2]);
    }

    values.push(objectValue);
  }

  return values;
}

function parseYamlObject(lines: readonly string[], filePath: string, rootDir: string): ParsedObject {
  const objectValue: ParsedObject = {};

  for (const line of lines) {
    const propertyMatch = line.trim().match(/^([^:]+):\s*(.*)$/);
    if (!propertyMatch?.[1] || propertyMatch[2] === undefined) {
      throw new Error(`Invalid nested object in ${relativePath(rootDir, filePath)}: ${line}`);
    }
    objectValue[propertyMatch[1].trim()] = parseScalar(propertyMatch[2]);
  }

  return objectValue;
}

function parseYaml(yaml: string, filePath: string, rootDir: string): ParsedObject {
  const lines = yaml.split("\n").filter((line) => line.trim() !== "");
  const data: ParsedObject = {};

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (!line || line.startsWith(" ")) continue;

    const match = line.match(/^([^:]+):(.*)$/);
    if (!match?.[1] || match[2] === undefined) {
      throw new Error(`Invalid frontmatter line in ${relativePath(rootDir, filePath)}: ${line}`);
    }

    const key = match[1].trim();
    const value = match[2].trim();
    if (value !== "") {
      data[key] = parseScalar(value);
      continue;
    }

    const childLines: string[] = [];
    while (lines[index + 1]?.startsWith("  ")) {
      const childLine = lines[index + 1];
      if (childLine) childLines.push(childLine);
      index += 1;
    }

    data[key] =
      childLines.some((child) => child.trim().startsWith("- ")) ||
      (childLines.length === 0 && (arrayEpisodeFields as readonly string[]).includes(key))
        ? parseYamlArray(childLines, filePath, rootDir)
        : parseYamlObject(childLines, filePath, rootDir);
  }

  return data;
}

function parseSections(body: string): Record<string, string> {
  const sections: Record<string, string> = {};
  const matches = [...body.matchAll(/^## (.+)$/gm)];

  for (let index = 0; index < matches.length; index += 1) {
    const match = matches[index];
    const title = match?.[1]?.trim();
    if (!match || !title || match.index === undefined) continue;

    const start = match.index + match[0].length;
    const end = matches[index + 1]?.index ?? body.length;
    sections[title] = body.slice(start, end).trim();
  }

  return sections;
}

function expectString(value: ParsedValue | undefined, field: string, filePath: string, rootDir: string): string {
  if (typeof value !== "string") {
    throw new Error(`${relativePath(rootDir, filePath)} field ${field} must be a string`);
  }
  return value;
}

function expectNumber(value: ParsedValue | undefined, field: string, filePath: string, rootDir: string): number {
  if (typeof value !== "number") {
    throw new Error(`${relativePath(rootDir, filePath)} field ${field} must be a number`);
  }
  return value;
}

function expectStringArray(
  value: ParsedValue | undefined,
  field: string,
  filePath: string,
  rootDir: string,
): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new Error(`${relativePath(rootDir, filePath)} field ${field} must be a string array`);
  }
  return value as string[];
}

function expectNumberArray(
  value: ParsedValue | undefined,
  field: string,
  filePath: string,
  rootDir: string,
): number[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== "number")) {
    throw new Error(`${relativePath(rootDir, filePath)} field ${field} must be a number array`);
  }
  return value as number[];
}

function expectStringRecord(
  value: ParsedValue | undefined,
  field: string,
  filePath: string,
  rootDir: string,
): Record<string, string> {
  if (!value || Array.isArray(value) || typeof value !== "object") {
    throw new Error(`${relativePath(rootDir, filePath)} field ${field} must be an object`);
  }

  const entries = Object.entries(value);
  if (entries.some(([, item]) => typeof item !== "string")) {
    throw new Error(`${relativePath(rootDir, filePath)} field ${field} values must be strings`);
  }
  return Object.fromEntries(entries) as Record<string, string>;
}

function normalizeEpisode(frontmatter: ParsedObject, body: string, filePath: string, rootDir: string): Episode {
  for (const field of requiredEpisodeFields) {
    if (frontmatter[field] === undefined) {
      throw new Error(`${relativePath(rootDir, filePath)} missing required field: ${field}`);
    }
  }

  for (const field of arrayEpisodeFields) {
    if (!Array.isArray(frontmatter[field])) {
      throw new Error(`${relativePath(rootDir, filePath)} field ${field} must be an array`);
    }
  }

  const rawArgumentSteps = frontmatter.argumentSteps;
  if (!Array.isArray(rawArgumentSteps) || rawArgumentSteps.length !== 5) {
    throw new Error(`${relativePath(rootDir, filePath)} must contain exactly 5 argumentSteps`);
  }

  const argumentSteps = rawArgumentSteps.map((step) => {
    if (!step || Array.isArray(step) || typeof step !== "object") {
      throw new Error(`${relativePath(rootDir, filePath)} has an invalid argumentStep`);
    }
    return {
      label: expectString(step.label, "argumentSteps.label", filePath, rootDir),
      detail: expectString(step.detail, "argumentSteps.detail", filePath, rootDir),
      evidenceQuote: expectString(step.evidenceQuote, "argumentSteps.evidenceQuote", filePath, rootDir),
      evidenceHash: expectString(step.evidenceHash, "argumentSteps.evidenceHash", filePath, rootDir),
    };
  });

  const year = expectNumber(frontmatter.year, "year", filePath, rootDir);
  const sourceUrls = {
    ...expectStringRecord(frontmatter.sourceUrls, "sourceUrls", filePath, rootDir),
    raw: `knowledge/raw/episodes/${year}.md`,
  };

  return {
    year,
    episodeNo: expectNumber(frontmatter.episodeNo, "episodeNo", filePath, rootDir),
    title: expectString(frontmatter.title, "title", filePath, rootDir),
    duration: expectString(frontmatter.duration, "duration", filePath, rootDir),
    publishDate: expectString(frontmatter.publishDate, "publishDate", filePath, rootDir),
    sourceUrls,
    coreQuestion: expectString(frontmatter.coreQuestion, "coreQuestion", filePath, rootDir),
    summary: expectString(frontmatter.summary, "summary", filePath, rootDir),
    thesis: expectString(frontmatter.thesis, "thesis", filePath, rootDir),
    worldContext: expectString(frontmatter.worldContext, "worldContext", filePath, rootDir),
    chinaContext: expectString(frontmatter.chinaContext, "chinaContext", filePath, rootDir),
    argumentSteps,
    people: expectStringArray(frontmatter.people, "people", filePath, rootDir),
    places: expectStringArray(frontmatter.places, "places", filePath, rootDir),
    institutions: expectStringArray(frontmatter.institutions, "institutions", filePath, rootDir),
    events: expectStringArray(frontmatter.events, "events", filePath, rootDir),
    themes: expectStringArray(frontmatter.themes, "themes", filePath, rootDir),
    primaryTopic: expectString(frontmatter.primaryTopic, "primaryTopic", filePath, rootDir),
    secondaryTopics: expectStringArray(
      frontmatter.secondaryTopics,
      "secondaryTopics",
      filePath,
      rootDir,
    ),
    relatedYears: expectNumberArray(frontmatter.relatedYears, "relatedYears", filePath, rootDir),
    reviewPrompts: expectStringArray(frontmatter.reviewPrompts, "reviewPrompts", filePath, rootDir),
    wikiPath: relativePath(rootDir, filePath),
    sections: parseSections(body),
  };
}

function canonicalizeEpisodes(episodes: readonly Episode[]): Episode[] {
  return episodes.map((episode) => ({
    ...episode,
    people: canonicalizeValues("人物", episode.people),
    places: canonicalizeValues("地点", episode.places),
    institutions: canonicalizeValues("制度", episode.institutions),
    events: canonicalizeValues("事件", episode.events),
  }));
}

function canonicalizeValues(
  type: "人物" | "地点" | "制度" | "事件",
  values: readonly string[],
): string[] {
  return [...new Set(values.map((value) => canonicalizeEntity(type, value)))];
}

function readEpisodes(rootDir: string): Episode[] {
  const episodesDir = path.join(rootDir, "knowledge/wiki/episodes");
  return fs
    .readdirSync(episodesDir)
    .filter((fileName) => fileName.endsWith(".md"))
    .sort()
    .map((fileName) => {
      const filePath = path.join(episodesDir, fileName);
      const { yaml, body } = splitFrontmatter(readMarkdown(filePath), filePath, rootDir);
      return normalizeEpisode(parseYaml(yaml, filePath, rootDir), body, filePath, rootDir);
    })
    .sort((a, b) => a.year - b.year);
}

function readThemes(rootDir: string): Theme[] {
  const themesDir = path.join(rootDir, "knowledge/wiki/themes");
  return fs
    .readdirSync(themesDir)
    .filter((fileName) => fileName.endsWith(".md"))
    .sort((a, b) => a.localeCompare(b, "zh-CN"))
    .map((fileName) => {
      const filePath = path.join(themesDir, fileName);
      const markdown = readMarkdown(filePath);
      const summary = markdown
        .replace(/^# .+\n+/, "")
        .split("\n")
        .find((line) => line.trim() && !line.startsWith("##"))
        ?.replace(/\s*\[\^episodes\]\s*$/, "")
        .trim();
      const linkedYears = [...markdown.matchAll(/\[\[(\d{4})\]\]/g)].map((match) => Number(match[1]));

      return {
        name: path.basename(fileName, ".md"),
        summary: summary ?? "",
        linkedYears: [...new Set(linkedYears)].sort((a, b) => a - b),
        wikiPath: relativePath(rootDir, filePath),
      };
    });
}

function buildTopics(rootDir: string, episodes: readonly Episode[]): Topic[] {
  return topicDefinitions.map((topic) => {
    const primaryYears = episodes
      .filter((episode) => episode.primaryTopic === topic.name)
      .map((episode) => episode.year);
    const secondaryYears = episodes
      .filter((episode) => episode.secondaryTopics.includes(topic.name))
      .map((episode) => episode.year);
    return {
      name: topic.name,
      parentTheme: topic.parentTheme,
      summary: topic.summary,
      linkedYears: [...primaryYears, ...secondaryYears].sort((a, b) => a - b),
      primaryYears,
      secondaryYears,
      wikiPath: relativePath(rootDir, path.join(rootDir, "knowledge/wiki/topics", `${topic.name}.md`)),
    };
  });
}

function buildEntityIndex(episodes: readonly Episode[]): Entity[] {
  const buckets = [
    ["people", "人物"],
    ["places", "地点"],
    ["institutions", "制度"],
    ["events", "事件"],
  ] as const;
  const byName = new Map<string, { name: string; type: string; years: number[] }>();

  for (const episode of episodes) {
    for (const [field, type] of buckets) {
      for (const name of episode[field]) {
        const key = `${type}:${name}`;
        const current = byName.get(key) ?? { name, type, years: [] };
        current.years.push(episode.year);
        byName.set(key, current);
      }
    }
  }

  return [...byName.values()]
    .map((entity) => {
      const definition = entityDefinitions.find(
        (item) => item.name === entity.name && item.type === entity.type,
      );
      return {
        ...entity,
        years: [...new Set(entity.years)].sort((a, b) => a - b),
        ...(definition
          ? {
              aliases: [...definition.aliases],
              summary: definition.summary,
              lens: definition.lens,
              ...(definition.includes ? { includes: [...definition.includes] } : {}),
              ...(definition.relatedConcepts
                ? { relatedConcepts: [...definition.relatedConcepts] }
                : {}),
              wikiPath: `knowledge/wiki/entities/${definition.name}.md`,
            }
          : {}),
      };
    })
    .sort((a, b) => b.years.length - a.years.length || a.name.localeCompare(b.name, "zh-CN"));
}

function buildGraphData(episodes: readonly Episode[], themes: readonly Theme[]): GraphData {
  type MutableNode = {
    id: string;
    type: GraphNodeType;
    label: string;
    subtitle: string;
    year?: number;
    linkedEpisodeYears: Set<number>;
  };

  const nodesById = new Map<string, MutableNode>();
  const edgesById = new Map<string, GraphEdge>();
  const episodesByYear = new Map(episodes.map((episode) => [episode.year, episode]));
  const themesByName = new Map(themes.map((theme) => [theme.name, theme]));

  function addNode(
    type: GraphNodeType,
    label: string,
    subtitle: string,
    linkedEpisodeYears: readonly number[],
    year?: number,
  ): string {
    const id = `${type}:${label}`;
    const existing = nodesById.get(id);
    if (existing) {
      const metadata = { type, label, subtitle, year };
      for (const key of ["type", "label", "subtitle", "year"] as const) {
        if (existing[key] !== metadata[key]) {
          throw new Error(
            `graph node ${id} metadata conflict: ${key} ${JSON.stringify(existing[key])} !== ${JSON.stringify(metadata[key])}`,
          );
        }
      }
      for (const linkedYear of linkedEpisodeYears) existing.linkedEpisodeYears.add(linkedYear);
      return id;
    }

    nodesById.set(id, {
      id,
      type,
      label,
      subtitle,
      ...(year === undefined ? {} : { year }),
      linkedEpisodeYears: new Set(linkedEpisodeYears),
    });
    return id;
  }

  function addEdge(source: string, target: string, type: GraphEdgeType): void {
    const id = `${source}|${type}|${target}`;
    edgesById.set(id, { id, source, target, type });
  }

  for (const theme of themes) {
    addNode("theme", theme.name, theme.summary, theme.linkedYears);
  }

  const relationshipFields = [
    ["themes", "theme", "has_theme", ""],
    ["people", "person", "mentions_person", "人物"],
    ["places", "place", "mentions_place", "地点"],
    ["institutions", "institution", "mentions_institution", "制度"],
    ["events", "event", "mentions_event", "事件"],
  ] as const satisfies readonly [
    keyof Pick<Episode, "themes" | "people" | "places" | "institutions" | "events">,
    GraphNodeType,
    GraphEdgeType,
    string,
  ][];

  for (const episode of episodes) {
    const episodeId = addNode(
      "episode",
      String(episode.year),
      episode.title,
      [episode.year],
      episode.year,
    );

    for (const [field, nodeType, edgeType, subtitle] of relationshipFields) {
      for (const label of episode[field]) {
        const theme = nodeType === "theme" ? themesByName.get(label) : undefined;
        const targetId = addNode(
          nodeType,
          label,
          theme?.summary ?? subtitle,
          theme?.linkedYears ?? [episode.year],
        );
        addEdge(episodeId, targetId, edgeType);
      }
    }

    for (const relatedYear of episode.relatedYears) {
      if (!episodesByYear.has(relatedYear)) {
        throw new Error(`${episode.wikiPath} related year ${relatedYear} is unpublished`);
      }
      addEdge(episodeId, `episode:${relatedYear}`, "related_episode");
    }
  }

  const nodes: GraphNode[] = [...nodesById.values()]
    .map((node) => {
      const linkedEpisodeYears = [...node.linkedEpisodeYears].sort((a, b) => a - b);
      return {
        id: node.id,
        type: node.type,
        label: node.label,
        subtitle: node.subtitle,
        ...(node.year === undefined ? {} : { year: node.year }),
        weight: linkedEpisodeYears.length,
        linkedEpisodeYears,
      };
    })
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const edges = [...edgesById.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const adjacencySets = new Map(nodes.map((node) => [node.id, new Set<string>()]));

  for (const edge of edges) {
    adjacencySets.get(edge.source)?.add(edge.target);
    adjacencySets.get(edge.target)?.add(edge.source);
  }

  const adjacency = Object.fromEntries(
    [...adjacencySets.entries()]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([id, neighbors]) => [id, [...neighbors].sort()]),
  );

  return { nodes, edges, adjacency };
}

function readRecentLogEntries(rootDir: string): WikiLogEntry[] {
  const logPath = path.join(rootDir, "knowledge/wiki/log.md");
  return [...readMarkdown(logPath).matchAll(/^## \[(.*?)\] (.*?) \| (.*?)$/gm)].map((match) => ({
    date: match[1] ?? "",
    action: match[2] ?? "",
    title: match[3] ?? "",
  }));
}

export function buildWikiData(rootDir: string): WikiData {
  const episodes = canonicalizeEpisodes(readEpisodes(rootDir));
  const firstEpisode = episodes[0];
  const lastEpisode = episodes.at(-1);
  if (!firstEpisode || !lastEpisode) {
    throw new Error("knowledge/wiki/episodes must contain at least one episode");
  }

  const themes = readThemes(rootDir);
  const topics = buildTopics(rootDir, episodes);
  const entities = buildEntityIndex(episodes);

  return {
    specials: readSpecials(rootDir, new Set(episodes.map(({ year }) => year))),
    program: {
      title: "文明之旅",
      host: "罗振宇",
      yearRange: "1000-1912",
      seedRange: `${firstEpisode.year}-${lastEpisode.year}`,
      sourceUrls: {
        officialCourse: "https://www.dedao.cn/course/detail?id=mlEA1baQN7WKeRBspoV8L9OgkryvYw",
        applePodcasts:
          "https://podcasts.apple.com/cn/podcast/%E6%96%87%E6%98%8E%E4%B9%8B%E6%97%85/id1820356085",
        xiaoyuzhouRss: "https://feed.xyzfm.space/c46m9vpyxnup",
      },
      contentFlow: "source material -> structured episode guide -> static reader",
    },
    overview: {
      seedYears: episodes.map((episode) => episode.year),
      episodeCount: episodes.length,
      themes,
      topics,
      entities,
      log: readRecentLogEntries(rootDir),
      graph: buildGraphData(episodes, themes),
    },
    episodes,
  };
}

export function renderWikiDataModule(data: WikiData): string {
  return [
    'import type { WikiData } from "../src/types.ts";',
    "",
    `export const wikiData: WikiData = ${JSON.stringify(data, null, 2)} as const;`,
    "",
  ].join("\n");
}

export function buildReaderData(data: WikiData): ReaderData {
  return {
    program: data.program,
    specials: data.specials,
    episodes: data.episodes.map(
      ({ wikiPath: _wikiPath, sections: _sections, sourceUrls: { raw: _raw, ...sourceUrls }, argumentSteps, ...episode }) => ({
        ...episode, sourceUrls,
        argumentSteps: argumentSteps.map(({ label, detail }) => ({ label, detail })),
      }),
    ),
    themes: data.overview.themes,
    topics: data.overview.topics,
    entities: data.overview.entities,
    log: data.overview.log,
  };
}

export function buildGraphPageData(data: WikiData): GraphPageData {
  const first = data.episodes[0]?.year;
  const last = data.episodes.at(-1)?.year;
  if (first === undefined || last === undefined) {
    throw new Error("wiki data must contain at least one episode");
  }

  return {
    graph: data.overview.graph,
    themes: data.overview.themes,
    yearBounds: { first, last },
  };
}

export function renderReaderModules(data: ReaderData): Map<string, string> {
  const files = new Map<string, string>();
  const { episodes, log, entities: _entities, ...context } = data;
  const headings: EpisodeHeading[] = [];
  const volumes = new Map<number, Record<number, EpisodeDetail>>();
  for (const entry of episodes) {
    const { year, episodeNo, title, coreQuestion, duration, themes, primaryTopic, secondaryTopics, ...detail } = entry;
    headings.push({ year, episodeNo, title, coreQuestion, duration, themes, primaryTopic, secondaryTopics });
    const key = year - year % 10;
    const volume = volumes.get(key) ?? {};
    volume[year] = detail;
    volumes.set(key, volume);
  }
  for (const [key, detail] of volumes) {
    files.set(`data/volumes/${key}.ts`, [
      'import type { Volume } from "../../src/types.ts";',
      "",
      `export const volume: Volume = ${JSON.stringify(detail, null, 2)};`,
      "",
    ].join("\n"));
  }
  const keys = [...volumes.keys()];
  files.set("data/catalog.ts", [
    'import type { EpisodeHeading, Volume } from "../src/types.ts";',
    "",
    `export const catalog: readonly EpisodeHeading[] = ${JSON.stringify(headings, null, 2)};`,
    "",
    "export const volumes: Readonly<Record<number, () => Promise<{ volume: Volume }>>> = {",
    ...keys.map((key) => `  ${key}: () => import("./volumes/${key}.ts"),`),
    "};",
    "",
  ].join("\n"));
  files.set("data/reader-context.ts", [
    'import type { ReaderData } from "../src/types.ts";',
    "",
    `export const readerContext: Omit<ReaderData, "episodes" | "log" | "entities"> = ${JSON.stringify(context, null, 2)};`,
    "",
  ].join("\n"));
  // The complete synchronous contract is for tooling. Browser pages import the
  // catalog and individual volumes. Never send the maintenance log to a reader.
  files.set("data/reader-data.ts", [
    'import type { ReaderData, Volume } from "../src/types.ts";',
    'import { catalog } from "./catalog.ts";',
    'import { readerContext } from "./reader-context.ts";',
    'import { readEntities } from "./graph-page-data.ts";',
    ...keys.map((key) => `import { volume as v${key} } from "./volumes/${key}.ts";`),
    "",
    `const all: Volume = { ${keys.map((key) => "...v" + key).join(", ")} };`,
    "export const readerData: ReaderData = {",
    "  ...readerContext,",
    "  entities: readEntities(),",
    "  episodes: catalog.map((entry) => ({ ...entry, ...all[entry.year]! })),",
    `  log: ${JSON.stringify(log, null, 2)},`,
    "};",
    "",
  ].join("\n"));
  return files;
}

export function renderGraphPageDataModule(data: GraphPageData, entities: readonly Entity[]): string {
  const { graph, ...metadata } = data;
  const { nodes, edges } = atlasNetwork(graph, entities);
  const byEntity = new Map(graph.nodes.map((node, index) => [node.subtitle + ":" + node.label, index]));
  const extras: Record<number, Pick<Entity, "lens" | "includes" | "relatedConcepts">> = {};
  const order = entities.map(({ type, name, lens, includes, relatedConcepts }) => {
    const index = byEntity.get(type + ":" + name);
    if (index === undefined) throw new Error("No graph node for " + type + ":" + name);
    if (lens || includes || relatedConcepts) extras[index] = { lens, includes, relatedConcepts };
    return index;
  });
  const packed = nodes.map(([id, summary, aliases]) => aliases.length ? [id, summary, aliases] : summary ? [id, summary] : [id]);
  const rows = (values: readonly unknown[]) => "[\n  " + values.map((item) => JSON.stringify(item)).join(",\n  ") + "\n]";
  return [
    'import type { GraphPageData } from "../src/types.ts";',
    'import { expandNetwork, expandEntities, type Network } from "../src/network-codec.ts";',
    "",
    `export const network: Network = { nodes: ${rows(packed)}, edges: ${rows(edges)} };`,
    `export const positions: readonly (readonly number[])[] = ${rows(placeAtlas(graph))};`,
    "",
    'let expanded: GraphPageData["graph"] | undefined;',
    "export const graphPageData: GraphPageData = {",
    `  ...${JSON.stringify(metadata)},`,
    "  get graph() { return expanded ??= expandNetwork(network); },",
    "};",
    "",
    "export function readEntities() {",
    `  return expandEntities(network, graphPageData.graph, ${JSON.stringify(order)}, ${JSON.stringify(extras)});`,
    "}",
    "",
  ].join("\n");
}
