import { expect, test } from "bun:test";

import { compareTranscripts, download, fetchCatalog, fetchTranscript, verifyCatalog } from "../scripts/course-catalog.ts";
import { comparePodcastYears, feedUrl, fetchPodcastYears, parseAppleYears, parseFeedYears } from "../scripts/podcast.ts";
import { parseOfficialRawEpisode, renderRawEpisode } from "../scripts/episode-sync.ts";

const item = (id: number) => ({
  id, title: `公元${id}年：标题`, enid: "id-" + id, order_num: id, publish_time: 1781020800, audio: { duration: 42 },
});
const page = (...items: unknown[]) => JSON.stringify({ pid: 13, ptype: 24, class_id: 892, article_list: items });
const sample = async () => {
  const replies = [page(item(1000)), page()];
  return fetchCatalog(async () => replies.shift()!);
};

test("pagination follows the last cursor including non-year articles and sorts years", async () => {
  const replies = [page(item(1001), { ...item(1), title: "导读" }), page(item(1000)), page()];
  const cursors: number[] = [];
  const catalog = await fetchCatalog(async (_, options) => {
    cursors.push(JSON.parse(String(options?.body)).max_id);
    return replies.shift()!;
  });
  expect(cursors).toEqual([0, 1, 1000]);
  expect(catalog.episodes.map((episode) => episode.year)).toEqual([1000, 1001]);
  expect(catalog.specials[0]?.title).toBe("导读");
});

test("empty, repeated, incomplete and malformed course pages fail closed", async () => {
  for (const [pages, error] of [
    [[page()], "empty"],
    [[page(item(1000)), page(item(1000))], "Repeated"],
    [[page(item(1000), item(1002)), page()], "missing year 1001"],
    [[page(item(1000), { ...item(1001), enid: "id-1000" })], "Repeated"],
    [[page(item(1000), { ...item(1001), title: item(1000).title })], "Conflicting"],
    [[page({ ...item(1000), enid: "../etc" })], "invalid article"],
    [[page({ ...item(1000), audio: {} })], "duration"],
    [[page({ ...item(1000), title: "公元1000年：" })], "no title"],
    [[page().replace("892", "893")], "identity"],
    [[page().replace("[]", "null")], "invalid course"],
  ] as [string[], string][]) {
    await expect(fetchCatalog(async () => pages.shift()!)).rejects.toThrow(error);
  }
});

test("the course comparison rejects missing publications, metadata drift and unprocessed extras in both directions", async () => {
  const catalog = await sample();
  const episode = catalog.episodes[0]!;
  const raw = parseOfficialRawEpisode(renderRawEpisode({
    ...episode, sourceUrl: "https://www.dedao.cn/share/course/article?id=id-1000", transcript: ["稿".repeat(1100)],
  }));
  const local = new Map([[1000, raw]]);
  const published = new Set([1000]);
  verifyCatalog(catalog, local, published, []);
  expect(() => verifyCatalog(catalog, local, new Set(), [])).toThrow("Missing raw or published");
  expect(() => verifyCatalog(catalog, local, new Set([1000, 1001]), [])).toThrow("sets differ");
  expect(() => verifyCatalog(catalog, new Map([[1000, { ...raw, title: "改动" }]]), published, [])).toThrow("title");
  expect(() => verifyCatalog({ ...catalog, specials: [episode] }, local, published, [])).toThrow("Unprocessed");
  expect(() => verifyCatalog(catalog, local, published, [{ ...raw, sourceUrl: "unused" }])).toThrow("non-year entries differ");
  await expect(fetchTranscript(episode, async () => "<html></html>")).rejects.toThrow("missing");
});

test("an exact sponsorship disclosure before the bibliography is reported separately", () => {
  const old = "原稿\n\n参考文献：\n\n书目";
  const now = "原稿\n\n独家冠名赞助播出\n\n参考文献：\n\n书目";
  expect(compareTranscripts(now, old)).toBe("sponsorship");
  expect(compareTranscripts(old.replace("：", ":"), old)).toBe("exact");
  for (const edited of [now + "字", now.replace("原稿", "新稿"), "独家冠名赞助播出\n" + old, now.replace("书目", "")]) {
    expect(compareTranscripts(edited, old)).toBe("changed");
  }
});

test("transport retries transient errors only and never prints the response body", async () => {
  const waits: number[] = [];
  const delay = async (ms: number) => { waits.push(ms); };
  const statuses = [429, 503, 200];
  const url = "https://example.test";
  expect(await download(url, {}, async () => new Response("OK", { status: statuses.shift() }), delay)).toBe("OK");
  expect(waits).toEqual([500, 1000]);
  await expect(download(url, {}, async () => new Response("sensitive", { status: 403 }), delay))
    .rejects.toThrow("example.test request failed (403)");
  expect(waits).toHaveLength(2);
  await expect(download(url, {}, async () => { throw new Error("network details"); }, delay))
    .rejects.toThrow("(network or timeout)");
  expect(waits).toHaveLength(4);
});

const xml = `<rss><channel><title>公元1500年</title>
  <item><title><![CDATA[《文明之旅》公元1135年完整版正片：标题]]></title><description>公元1912年</description></item>
  <item><title>公元1048年 ：标题 &amp; 标题</title></item>
  <item><title>读者提问公元1136年</title></item>
</channel></rss>`;
const appleItem = { kind: "podcast-episode", collectionId: 1820356085, feedUrl, trackName: "公元1048年 ：标题" };
const apple = JSON.stringify({ results: [appleItem] });

test("only actual episode titles in the expected podcast count", () => {
  expect([...parseFeedYears(xml)]).toEqual([1135, 1048]);
  for (const invalid of [xml.slice(0, -10), "<html>公元1135年</html>", "<!DOCTYPE rss>" + xml]) {
    expect(() => parseFeedYears(invalid)).toThrow();
  }
  for (const wrong of [{ collectionId: 2 }, { feedUrl: "https://unrelated" }, { kind: "podcast" }]) {
    expect(() => parseAppleYears(JSON.stringify({ results: [{ ...appleItem, ...wrong }] }))).toThrow();
  }
});

test("only fall back on transport or format errors, never on evidence of a missing episode", async () => {
  const listing = await fetchPodcastYears(async (url) => url === feedUrl ? "<html>403</html>" : apple);
  expect(listing.source).toBe("Apple Podcasts");
  expect([...listing.years]).toEqual([1048]);
  await expect(fetchPodcastYears(async () => "not available")).rejects.toThrow();
  let calls = 0;
  const valid = await fetchPodcastYears(async () => ++calls === 1 ? xml : apple);
  expect(() => comparePodcastYears(valid.years, listing.years)).toThrow("1135");
  expect(calls).toBe(1);
  expect(comparePodcastYears(new Set([1001, 1003]), new Set([1000, 1001, 1002, 1003, 1004])))
    .toEqual({ behind: true, gaps: [1002] });
});
