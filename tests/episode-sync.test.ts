import { describe, expect, test } from "bun:test";

import {
  extractEpisodeYear,
  parseDedaoCatalogPage,
  parseDedaoArticleHtml,
  parseOfficialRawEpisode,
  renderRawEpisode,
  shouldReplaceRawEpisode,
  validateRawEpisodeSet,
} from "../scripts/episode-sync.ts";

describe("episode sync", () => {
  test("extracts four-digit years from official episode titles", () => {
    expect(extractEpisodeYear("公元1110年：人类为什么热衷拉名单？")).toBe(1110);
    expect(extractEpisodeYear("发刊词：为什么要做文明之旅？")).toBeNull();
  });

  test("extracts only transcript text from the Dedao initial state", () => {
    const content = JSON.stringify([
      { type: "audio", title: "公元1110年" },
      { type: "paragraph", text: "楔子" },
      { type: "image", legend: "示意图" },
      { type: "paragraph", text: "你好，这里是《文明之旅》。" },
      { type: "paragraph", text: "" },
    ]);
    const initialState = {
      articleInfo: {
        content,
      },
    };
    const html = `<script> window.__INITIAL_STATE__= ${JSON.stringify(initialState)};</script>`;

    expect(parseDedaoArticleHtml(html)).toEqual(["楔子", "你好，这里是《文明之旅》。"]);
  });

  test("filters catalog extras without breaking the pagination cursor", () => {
    const page = parseDedaoCatalogPage({
      article_list: [
        {
          id: 120035,
          enid: "official-1110",
          title: "公元1110年：人类为什么热衷拉名单？",
          publish_time: 1781020800,
          order_num: 1781020800,
          audio: { duration: 3826 },
        },
        {
          id: 1,
          enid: "trailer",
          title: "发刊词：为什么要做文明之旅？",
          publish_time: 1,
          order_num: 1,
          audio: { duration: 100 },
        },
      ],
    });

    expect(page.episodes).toEqual([
      {
        year: 1110,
        title: "人类为什么热衷拉名单？",
        enid: "official-1110",
        durationSeconds: 3826,
        publishTime: 1781020800,
      },
    ]);
    expect(page.nextCursor).toEqual({ maxId: 1, maxOrderNum: 1 });
  });

  test("renders the raw episode contract with an official source", () => {
    const markdown = renderRawEpisode({
      year: 1110,
      title: "人类为什么热衷拉名单？",
      sourceUrl: "https://www.dedao.cn/share/course/article?id=official",
      durationSeconds: 3826,
      publishTime: 1781020800,
      transcript: ["楔子", "第一段。"],
    });

    expect(markdown).toContain('duration: "01:03:46"');
    expect(markdown).toContain('publishDate: "2026-06-10"');
    expect(markdown).toContain('sourceType: "官方文稿"');
    expect(markdown).toContain('transcriptStatus: "source_synced"');
    expect(markdown).toEndWith("# Transcript\n\n楔子\n\n第一段。\n");
  });

  test("parses an official raw episode into refinement input without creating a wiki placeholder", () => {
    const transcript = "官方文稿正文。".repeat(200);
    const markdown = [
      "---",
      "year: 1114",
      'title: "为什么出不了第二个汴京？"',
      'sourceType: "官方文稿"',
      'sourceUrl: "https://www.dedao.cn/share/course/article?id=official-1114"',
      'duration: "00:54:58"',
      'publishDate: "2026-07-08"',
      'transcriptStatus: "source_synced"',
      "---",
      "",
      "# Transcript",
      "",
      transcript,
    ].join("\n");

    expect(parseOfficialRawEpisode(markdown)).toEqual({
      year: 1114,
      episodeNo: 115,
      title: "为什么出不了第二个汴京？",
      duration: "00:54:58",
      publishDate: "2026-07-08",
      sourceUrls: {
        officialCourse: "https://www.dedao.cn/share/course/article?id=official-1114",
        raw: "knowledge/raw/episodes/1114.md",
      },
      transcript,
    });
  });

  test("does not overwrite manually maintained transcripts", () => {
    expect(shouldReplaceRawEpisode('sourceType: "rss_metadata"')).toBe(true);
    expect(
      shouldReplaceRawEpisode(
        'sourceType: "官方文稿"\nsourceUrl: "https://www.dedao.cn/share/course/article?id=official"',
      ),
    ).toBe(false);
    expect(shouldReplaceRawEpisode('sourceType: "手动录入"')).toBe(false);
    expect(shouldReplaceRawEpisode('sourceType: "自动转写"')).toBe(false);
  });

  test("validates a contiguous set of synced official transcripts", () => {
    const transcript = "正文".repeat(600);
    const valid = (year: number) =>
      `---\nyear: ${year}\nsourceType: "官方文稿"\ntranscriptStatus: "source_synced"\n---\n\n# Transcript\n\n${transcript}\n`;

    expect(
      validateRawEpisodeSet([
        { year: 1000, markdown: valid(1000) },
        { year: 1001, markdown: valid(1001) },
      ]),
    ).toEqual({ firstYear: 1000, lastYear: 1001, episodeCount: 2 });

    expect(() =>
      validateRawEpisodeSet([
        { year: 1000, markdown: valid(1000) },
        { year: 1002, markdown: valid(1002) },
      ]),
    ).toThrow("missing year 1001");
  });
});

test("a course link redirect and misleading metadata inside the body cannot replace protected text", () => {
  const state = { packetInfo: { enid: "other" }, articleInfo: { content: '[{"text":"正文"}]' } };
  const html = `<script>window.__INITIAL_STATE__=${JSON.stringify(state)};</script>`;
  expect(() => parseDedaoArticleHtml(html, "desired")).toThrow("article ID");
  expect(parseDedaoArticleHtml(html, "other")).toEqual(["正文"]);
  const header = '---\nyear: 1000\nsourceType: "官方文稿"\ntranscriptStatus: "source_synced"\n---\n\n# Transcript\n\n';
  const markdown = header + 'sourceType: "rss_metadata"\nyear: 1001\n' + "文本".repeat(1000);
  expect(shouldReplaceRawEpisode(markdown)).toBeFalse();
  expect(shouldReplaceRawEpisode(markdown.replace('sourceType: "官方文稿"\n', ""))).toBeFalse();
  expect(() => validateRawEpisodeSet([{ year: 1000, markdown: markdown.replace("year: 1000", "year: 10000") }]))
    .toThrow("mismatched frontmatter");
});
