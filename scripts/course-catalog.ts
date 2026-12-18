import {
  formatDuration, formatPublishDate, parseDedaoArticleHtml, parseDedaoCatalogPage,
  type CourseArticle, type CourseCatalog, type DedaoCatalogEpisode, type OfficialRawEpisode,
} from "./episode-sync.ts";

import { hashEvidence } from "./wiki-refinement.ts";

export type Download = (url: string, init?: RequestInit) => Promise<string>;
type Transport = (url: string, init?: RequestInit) => Promise<Response>;
const catalogUrl = "https://m.igetget.com/share/api/course/free/pageTurning";
const course = { ptype: 24, pid: 13 };
export const articleUrl = (id: string) => "https://www.dedao.cn/share/course/article?id=" + id;

export async function download(
  url: string, init?: RequestInit, send: Transport = fetch,
  pause: (ms: number) => Promise<void> = Bun.sleep,
): Promise<string> {
  for (let attempt = 0; ; attempt++) {
    let status = 0;
    try {
      const response = await send(url, { ...init, signal: AbortSignal.timeout(20_000) });
      if (response.ok) return await response.text();
      status = response.status;
      await response.body?.cancel().catch(() => {});
    } catch {
      // Network errors include timeouts while consuming the response body.
    }
    if (attempt >= 2 || (status !== 0 && status !== 429 && status < 500)) {
      throw new Error(`${new URL(url).hostname} request failed (${status || "network or timeout"})`);
    }
    await pause(500 * 2 ** attempt);
  }
}

export async function fetchCatalog(get: Download = download): Promise<CourseCatalog> {
  const episodes = new Map<number, DedaoCatalogEpisode>();
  const specials: CourseArticle[] = [];
  const articleIds = new Set<string>();
  const cursors = new Set<string>();
  let cursor = { maxId: 0, maxOrderNum: 0 };
  // 913 planned years at 20 articles/page. Also bound a stream of unique bad cursors.
  for (;;) {
    const key = `${cursor.maxId}/${cursor.maxOrderNum}`;
    if (cursors.has(key) || cursors.size >= 100) throw new Error("Dedao catalog pagination did not finish");
    cursors.add(key);
    const response = JSON.parse(await get(catalogUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        chapter_id: 0, ...course, since_id: 0, since_order_num: 0,
        max_id: cursor.maxId, max_order_num: cursor.maxOrderNum, count: 20, reverse: true,
      }),
    }));
    if (response?.pid !== course.pid || response?.ptype !== course.ptype || response?.class_id !== 892) {
      throw new Error("Unexpected Dedao course identity");
    }
    const page = parseDedaoCatalogPage(response);
    if (!page.nextCursor) break;
    cursor = page.nextCursor;
    if (cursors.has(`${cursor.maxId}/${cursor.maxOrderNum}`)) throw new Error("Repeated Dedao catalog cursor");
    for (const item of [...page.episodes, ...page.specials]) {
      if (articleIds.has(item.enid)) throw new Error("Repeated Dedao article ID");
      articleIds.add(item.enid);
    }
    for (const item of page.episodes) {
      if (episodes.has(item.year)) throw new Error(`Conflicting Dedao entries for ${item.year}`);
      episodes.set(item.year, item);
    }
    specials.push(...page.specials);
  }
  if (!episodes.size) throw new Error("Dedao returned an empty catalog");
  const sorted = [...episodes.values()].sort((a, b) => a.year - b.year);
  for (const [index, entry] of sorted.entries()) {
    if (entry.year !== 1000 + index) throw new Error(`Dedao catalog is missing year ${1000 + index}`);
  }
  return { episodes: sorted, specials };
}

type Metadata = { title: string; duration: string; publishDate: string; sourceUrl: string };
function compareMetadata(entry: CourseArticle, local: Metadata, label: string) {
  const expected: Metadata = {
    title: entry.title, sourceUrl: articleUrl(entry.enid),
    duration: formatDuration(entry.durationSeconds), publishDate: formatPublishDate(entry.publishTime),
  };
  for (const key of Object.keys(expected) as (keyof Metadata)[]) {
    if (local[key] !== expected[key]) throw new Error(`${label}: ${key} differs from official course`);
  }
}

// Compare both directions. A truncated page or a new non-year entry cannot silently pass.
export function verifyCatalog(
  catalog: CourseCatalog, raw: ReadonlyMap<number, OfficialRawEpisode>,
  published: ReadonlySet<number>, specials: readonly Metadata[],
): void {
  for (const item of catalog.episodes) {
    const entry = raw.get(item.year);
    if (!entry || entry.year !== item.year || !published.has(item.year)) {
      throw new Error(`Missing raw or published episode ${item.year}`);
    }
    compareMetadata(item, { ...entry, sourceUrl: entry.sourceUrls.officialCourse }, String(item.year));
  }
  if (raw.size !== catalog.episodes.length || published.size !== catalog.episodes.length) {
    throw new Error("Local and official year sets differ");
  }
  for (const item of catalog.specials) {
    const guide = specials.find((s) => s.sourceUrl === articleUrl(item.enid));
    if (!guide) throw new Error(`Unprocessed non-year course article ${item.enid}`);
    compareMetadata(item, guide, "Special " + item.enid);
  }
  if (specials.length !== catalog.specials.length) throw new Error("Local and official non-year entries differ");
}

/** The publisher added a separate sponsorship line above the bibliography in some old articles. */
export function compareTranscripts(current: string, archived: string): "exact" | "sponsorship" | "changed" {
  const original = hashEvidence(archived);
  if (hashEvidence(current) === original) return "exact";
  const withoutSponsor = current.replace(/\n\n独家冠名赞助播出(?=\n\n参考文献[：:]?(?:\n|$))/, "");
  return withoutSponsor !== current && hashEvidence(withoutSponsor) === original ? "sponsorship" : "changed";
}

export async function fetchTranscript(article: CourseArticle, get: Download = download): Promise<string[]> {
  const transcript = parseDedaoArticleHtml(await get(articleUrl(article.enid)), article.enid);
  if (transcript.join("\n").length < 1000) {
    throw new Error(`Dedao article ${article.enid} transcript is unexpectedly short`);
  }
  return transcript;
}
