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

export interface DedaoCatalogEpisode {
  readonly year: number;
  readonly title: string;
  readonly enid: string;
  readonly durationSeconds: number;
  readonly publishTime: number;
}

export interface DedaoCatalogPage {
  readonly episodes: readonly DedaoCatalogEpisode[];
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
  readonly article_list?: readonly DedaoCatalogItem[];
}

export function extractEpisodeYear(title: string): number | null {
  const match = title.match(/^公元(\d{4})年[：:]/);
  return match?.[1] ? Number(match[1]) : null;
}

export function parseDedaoCatalogPage(response: DedaoCatalogResponse): DedaoCatalogPage {
  const items = response.article_list ?? [];
  const episodes = items.flatMap((item): DedaoCatalogEpisode[] => {
    const year = extractEpisodeYear(item.title);
    if (year === null) return [];
    if (!item.audio?.duration) {
      throw new Error(`Dedao catalog episode ${year} is missing audio duration`);
    }

    return [
      {
        year,
        title: item.title.replace(/^公元\d{4}年[：:]\s*/, ""),
        enid: item.enid,
        durationSeconds: item.audio.duration,
        publishTime: item.publish_time,
      },
    ];
  });
  const lastItem = items.at(-1);

  return {
    episodes,
    nextCursor: lastItem
      ? {
          maxId: lastItem.id,
          maxOrderNum: lastItem.order_num,
        }
      : null,
  };
}

export function parseDedaoArticleHtml(html: string): string[] {
  const scriptMatch = html.match(/window\.__INITIAL_STATE__=\s*([\s\S]*?);\s*<\/script>/);
  if (!scriptMatch?.[1]) {
    throw new Error("Dedao article is missing window.__INITIAL_STATE__");
  }

  const initialState = JSON.parse(scriptMatch[1]) as DedaoInitialState;
  const rawContent = initialState.articleInfo?.content;
  if (!rawContent) {
    throw new Error("Dedao article is missing articleInfo.content");
  }

  const blocks = JSON.parse(rawContent) as DedaoContentBlock[];
  return blocks
    .map((block) => block.text?.trim() ?? "")
    .filter((text) => text.length > 0);
}

function formatDuration(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds].map((value) => String(value).padStart(2, "0")).join(":");
}

function formatPublishDate(publishTime: number): string {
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
  const year = readNumberField(markdown, "year");
  const sourceType = readStringField(markdown, "sourceType");
  const transcriptStatus = readStringField(markdown, "transcriptStatus");
  if (sourceType !== "官方文稿") {
    throw new Error(`raw episode ${year} is not an official transcript`);
  }
  if (transcriptStatus !== "source_synced" && transcriptStatus !== "reviewed") {
    throw new Error(`raw episode ${year} is not ready for wiki refinement`);
  }

  const transcript = markdown.split(/^# Transcript\s*$/m)[1]?.trim() ?? "";
  if (transcript.length < 1_000) {
    throw new Error(`raw episode ${year} transcript is too short`);
  }

  return {
    year,
    episodeNo: year - 999,
    title: readStringField(markdown, "title"),
    duration: readStringField(markdown, "duration"),
    publishDate: readStringField(markdown, "publishDate"),
    sourceUrls: {
      officialCourse: readStringField(markdown, "sourceUrl"),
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

export function shouldReplaceRawEpisode(markdown: string): boolean {
  const sourceType = markdown.match(/^sourceType:\s*"([^"]+)"/m)?.[1];
  return sourceType === "rss_metadata";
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
    if (!file.markdown.includes(`year: ${file.year}`)) {
      throw new Error(`raw episode ${file.year} has mismatched frontmatter year`);
    }
    if (!file.markdown.includes('sourceType: "官方文稿"')) {
      throw new Error(`raw episode ${file.year} is not an official transcript`);
    }
    if (!/^transcriptStatus:\s*"(?:source_synced|reviewed)"$/m.test(file.markdown)) {
      throw new Error(`raw episode ${file.year} is not a usable official transcript`);
    }

    const transcript = file.markdown.split(/^# Transcript\s*$/m)[1]?.trim() ?? "";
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
