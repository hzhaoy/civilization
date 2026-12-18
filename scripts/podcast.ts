import { SAXParser } from "sax";

import { download, type Download } from "./course-catalog.ts";

const appleId = 1820356085;
const appleUrl = `https://itunes.apple.com/lookup?id=${appleId}&country=cn&media=podcast&entity=podcastEpisode&limit=200`;
export const feedUrl = "https://feed.xyzfm.space/c46m9vpyxnup";

function titleYears(titles: readonly string[]): Set<number> {
  const years = new Set<number>();
  for (const title of titles) {
    // The feed uses both "公元1048年 ：…" and "《文明之旅》公元1135年完整版正片：…".
    const match = title.trim().match(/^(?:《文明之旅》\s*)?公元\s*(\d{4})\s*年/);
    if (match) years.add(Number(match[1]));
  }
  if (!years.size) throw new Error("No numbered episodes in podcast titles");
  return years;
}

export function parseFeedYears(xml: string): Set<number> {
  const parser = new SAXParser(true);
  const stack: string[] = [];
  const titles: string[] = [];
  let title: string | undefined;
  parser.ondoctype = () => { throw new Error("Unexpected DTD in podcast feed"); };
  parser.onopentag = ({ name }) => {
    stack.push(name);
    if (stack.length === 4 && stack.join("/") === "rss/channel/item/title") title = "";
  };
  const append = (text: string) => { if (title !== undefined) title += text; };
  parser.ontext = append;
  parser.oncdata = append;
  parser.onclosetag = () => {
    if (title !== undefined && stack.length === 4) {
      titles.push(title);
      title = undefined;
    }
    stack.pop();
  };
  parser.write(xml).close();
  return titleYears(titles);
}

export function parseAppleYears(json: string): Set<number> {
  const listing = JSON.parse(json);
  if (!Array.isArray(listing?.results)) throw new Error("Invalid Apple Podcasts response");
  const titles: string[] = [];
  for (const item of listing.results) {
    if (item?.kind !== "podcast-episode" || item.collectionId !== appleId ||
        item.feedUrl !== feedUrl || typeof item.trackName !== "string") continue;
    titles.push(item.trackName);
  }
  return titleYears(titles);
}

export async function fetchPodcastYears(get: Download = download) {
  try {
    return { source: "RSS", years: parseFeedYears(await get(feedUrl)) };
  } catch {
    // A block page can have HTTP 200. Only fall back on a transport or format failure.
    console.warn("RSS unavailable or unreadable. Checking the matching Apple Podcasts listing.");
    return { source: "Apple Podcasts", years: parseAppleYears(await get(appleUrl)) };
  }
}

export function comparePodcastYears(podcast: ReadonlySet<number>, local: ReadonlySet<number>) {
  const missing = [...podcast].filter((year) => !local.has(year));
  if (missing.length) throw new Error(`Podcast years missing from local archive: ${missing.sort().join(", ")}`);
  const behind = Math.max(...podcast) < Math.max(...local);
  // Feeds may have a rolling window. The complete Dedao catalog is checked independently.
  const gaps = [...local].filter((year) => year >= Math.min(...podcast) && year <= Math.max(...podcast) && !podcast.has(year));
  return { behind, gaps };
}
