export interface RawEpisodeInput {
  readonly year: number;
  readonly title: string;
  readonly sourceUrl: string;
  readonly durationSeconds: number;
  readonly publishTime: number;
  readonly transcript: readonly string[];
}

export interface OfficialRawEpisode {
  readonly year: number;
  readonly episodeNo: number;
  readonly title: string;
  readonly duration: string;
  readonly publishDate: string;
  readonly sourceUrls: {
    readonly officialCourse: string;
    readonly raw: string;
  };
  readonly transcript: string;
}

export interface CourseArticle {
  readonly title: string;
  readonly enid: string;
  readonly durationSeconds: number;
  readonly publishTime: number;
}

export interface DedaoCatalogEpisode extends CourseArticle {
  readonly year: number;
}

export interface CourseCatalog {
  readonly episodes: readonly DedaoCatalogEpisode[];
  readonly specials: readonly CourseArticle[];
}

export interface DedaoCatalogPage extends CourseCatalog {
  readonly nextCursor: {
    readonly maxId: number;
    readonly maxOrderNum: number;
  } | null;
}

export interface RawEpisodeFile {
  readonly year: number;
  readonly markdown: string;
}

export interface RawEpisodeSetSummary {
  readonly firstYear: number;
  readonly lastYear: number;
  readonly episodeCount: number;
}

interface DedaoInitialState {
  readonly packetInfo?: { readonly enid?: string };
  readonly articleInfo?: {
    readonly content?: string;
  };
}

interface DedaoContentBlock {
  readonly text?: string;
}

interface DedaoCatalogItem {
  readonly id: number;
  readonly enid: string;
  readonly title: string;
  readonly publish_time: number;
  readonly order_num: number;
  readonly audio?: {
    readonly duration?: number;
  };
}

interface DedaoCatalogResponse {
  readonly pid?: number;
  readonly class_id?: number;
  readonly ptype?: number;
  readonly article_list?: readonly DedaoCatalogItem[];
}

export function extractEpisodeYear(title: string): number | null {
  const match = title.match(/^公元(\d{4})年[：:]/);
  return match?.[1] ? Number(match[1]) : null;
}

export function parseDedaoCatalogPage(response: DedaoCatalogResponse): DedaoCatalogPage {
  if (!Array.isArray(response?.article_list)) throw new Error("Dedao returned an invalid course catalog");
  const items: readonly DedaoCatalogItem[] = response.article_list;
  const episodes: DedaoCatalogEpisode[] = [];
  const specials: CourseArticle[] = [];
  for (const item of items) {
    if (!item || !Number.isSafeInteger(item.id) || item.id <= 0 ||
        !Number.isSafeInteger(item.order_num) || item.order_num < 0 ||
        !Number.isSafeInteger(item.publish_time) || item.publish_time <= 0 ||
        typeof item.enid !== "string" || !/^[a-zA-Z0-9_-]+$/.test(item.enid) ||
        typeof item.title !== "string" || !item.title.trim() || /[\r\n]/.test(item.title)) {
      throw new Error("Dedao catalog contains an invalid article");
    }
    const duration = item.audio?.duration;
    if (typeof duration !== "number" || !Number.isSafeInteger(duration) || duration <= 0) {
      throw new Error("Dedao catalog article is missing audio duration");
    }
    const article = { enid: item.enid, durationSeconds: duration, publishTime: item.publish_time };
    const year = extractEpisodeYear(item.title);
    if (year === null) {
      specials.push({ ...article, title: item.title });
    } else {
      const title = item.title.replace(/^公元\d{4}年[：:]\s*/, "");
      if (!title.trim()) throw new Error(`Dedao catalog episode ${year} has no title`);
      episodes.push({ ...article, year, title });
    }
  }
  const lastItem = items.at(-1);

  return {
    episodes,
    specials,
    nextCursor: lastItem
      ? {
          maxId: lastItem.id,
          maxOrderNum: lastItem.order_num,
        }
      : null,
  };
}

export function parseDedaoArticleHtml(html: string, expectedId?: string): string[] {
  const scriptMatch = html.match(/window\.__INITIAL_STATE__=\s*([\s\S]*?);\s*<\/script>/);
  if (!scriptMatch?.[1]) {
    throw new Error("Dedao article is missing window.__INITIAL_STATE__");
  }

  const initialState = JSON.parse(scriptMatch[1]) as DedaoInitialState;
  if (expectedId && initialState.packetInfo?.enid !== expectedId) {
    throw new Error("Dedao article ID does not match the requested transcript");
  }
  const rawContent = initialState.articleInfo?.content;
  if (!rawContent) {
    throw new Error("Dedao article is missing articleInfo.content");
  }

  const blocks: unknown = JSON.parse(rawContent);
  if (!Array.isArray(blocks)) throw new Error("Invalid article content");
  return (blocks as DedaoContentBlock[])
    .map((block) => block.text?.trim() ?? "")
    .filter((text) => text.length > 0);
}

export function formatDuration(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds].map((value) => String(value).padStart(2, "0")).join(":");
}

export function formatPublishDate(publishTime: number): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(publishTime * 1000));
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function renderRawEpisode(episode: RawEpisodeInput): string {
  return [
    "---",
    `year: ${episode.year}`,
    `title: ${JSON.stringify(episode.title)}`,
    'sourceType: "官方文稿"',
    `sourceUrl: ${JSON.stringify(episode.sourceUrl)}`,
    `duration: ${JSON.stringify(formatDuration(episode.durationSeconds))}`,
    `publishDate: ${JSON.stringify(formatPublishDate(episode.publishTime))}`,
    'transcriptStatus: "source_synced"',
    "---",
    "",
    "# Transcript",
    "",
    episode.transcript.join("\n\n"),
    "",
  ].join("\n");
}

export function parseOfficialRawEpisode(markdown: string): OfficialRawEpisode {
  const { header, transcript } = rawParts(markdown);
  const year = readNumberField(header, "year");
  const sourceType = readStringField(header, "sourceType");
  const transcriptStatus = readStringField(header, "transcriptStatus");
  if (sourceType !== "官方文稿") {
    throw new Error(`raw episode ${year} is not an official transcript`);
  }
  if (transcriptStatus !== "source_synced" && transcriptStatus !== "reviewed") {
    throw new Error(`raw episode ${year} is not ready for wiki refinement`);
  }

  if (transcript.length < 1_000) {
    throw new Error(`raw episode ${year} transcript is too short`);
  }

  return {
    year,
    episodeNo: year - 999,
    title: readStringField(header, "title"),
    duration: readStringField(header, "duration"),
    publishDate: readStringField(header, "publishDate"),
    sourceUrls: {
      officialCourse: readStringField(header, "sourceUrl"),
      raw: `knowledge/raw/episodes/${year}.md`,
    },
    transcript,
  };
}

export function readStringField(markdown: string, field: string): string {
  const rawValue = markdown.match(new RegExp(`^${field}:\\s*(.+)$`, "m"))?.[1]?.trim();
  if (!rawValue) throw new Error(`raw episode is missing ${field}`);
  try {
    const value = JSON.parse(rawValue) as unknown;
    if (typeof value !== "string" || value.length === 0) throw new Error("not a string");
    return value;
  } catch {
    throw new Error(`raw episode field ${field} must be a quoted string`);
  }
}

function readNumberField(markdown: string, field: string): number {
  const rawValue = markdown.match(new RegExp(`^${field}:\\s*(\\d+)$`, "m"))?.[1];
  if (!rawValue) throw new Error(`raw episode field ${field} must be a number`);
  return Number(rawValue);
}

function rawParts(markdown: string) {
  const match = markdown.match(/^---\r?\n([\s\S]+?)\r?\n---\r?\n\s*# Transcript\r?\n([\s\S]+)$/);
  if (!match?.[1] || !match[2]) throw new Error("Invalid raw header or transcript");
  const fields = [...match[1].matchAll(/^(\w+):/gm)].map((field) => field[1]);
  if (new Set(fields).size !== fields.length) throw new Error("Duplicate raw metadata");
  return { header: match[1], transcript: match[2].trim() };
}

export function shouldReplaceRawEpisode(markdown: string): boolean {
  const header = markdown.match(/^---\r?\n([\s\S]+?)\r?\n---(?:\r?\n|$)/)?.[1] ??
    (markdown.includes("\n") ? "" : markdown);
  const sources = [...header.matchAll(/^sourceType:[ \t]*"([^"]+)"[ \t]*\r?$/gm)];
  return sources.length === 1 && sources[0]?.[1] === "rss_metadata";
}

export function validateRawEpisodeSet(files: readonly RawEpisodeFile[]): RawEpisodeSetSummary {
  if (files.length === 0) {
    throw new Error("raw episode set is empty");
  }

  const sortedFiles = [...files].sort((a, b) => a.year - b.year);
  for (let index = 0; index < sortedFiles.length; index += 1) {
    const file = sortedFiles[index];
    if (!file) continue;

    const expectedYear = 1000 + index;
    if (file.year !== expectedYear) {
      throw new Error(`raw episode set is missing year ${expectedYear}`);
    }
    const { header, transcript } = rawParts(file.markdown);
    if (readNumberField(header, "year") !== file.year) {
      throw new Error(`raw episode ${file.year} has mismatched frontmatter year`);
    }
    if (readStringField(header, "sourceType") !== "官方文稿") {
      throw new Error(`raw episode ${file.year} is not an official transcript`);
    }
    if (!["source_synced", "reviewed"].includes(readStringField(header, "transcriptStatus"))) {
      throw new Error(`raw episode ${file.year} is not a usable official transcript`);
    }

    if (transcript.length < 1000) {
      throw new Error(`raw episode ${file.year} transcript is too short`);
    }
  }

  const lastFile = sortedFiles.at(-1);
  return {
    firstYear: sortedFiles[0]?.year ?? 1000,
    lastYear: lastFile?.year ?? 1000,
    episodeCount: sortedFiles.length,
  };
}
