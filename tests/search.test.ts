import { describe, expect, test } from "bun:test";
import path from "node:path";

import { buildWikiData } from "../scripts/wiki-data.ts";
import { filterEpisodes } from "../src/search.ts";

const episodes = buildWikiData(path.resolve(import.meta.dir, "..")).episodes;
const hasTopic = (
  episode: { readonly primaryTopic: string; readonly secondaryTopics: readonly string[] },
  topic: string,
) =>
  episode.primaryTopic === topic || episode.secondaryTopics.includes(topic);

describe("filterEpisodes", () => {
  test("matches searchable text without case sensitivity", () => {
    const firstEpisode = episodes[0];
    if (!firstEpisode) throw new Error("seed wiki must contain an episode");
    const matches = filterEpisodes([{ ...firstEpisode, title: "Song order" }], {
      theme: "全部",
      searchTerm: "sOnG",
    });

    expect(matches.map((episode) => episode.year)).toEqual([1000]);
  });

  test("filters episodes by theme", () => {
    const matches = filterEpisodes(episodes, { theme: "文明碰撞", searchTerm: "" });

    expect(matches.slice(0, 4).map((episode) => episode.year)).toEqual([1004, 1005, 1006, 1007]);
    expect(matches.length).toBeGreaterThan(4);
    expect(matches.every((episode) => episode.themes.includes("文明碰撞"))).toBe(true);
  });

  test("combines theme and text filters", () => {
    const matches = filterEpisodes(episodes, { theme: "制度演化", searchTerm: "景德镇" });

    expect(matches.map((episode) => episode.year)).toEqual([1006]);
  });

  test("finds an episode through its browsing summary", () => {
    const firstEpisode = episodes[0];
    if (!firstEpisode) throw new Error("seed wiki must contain an episode");
    const matches = filterEpisodes(
      [{ ...firstEpisode, summary: "只在摘要中出现的级联瓦解测试词。" }],
      { theme: "全部", searchTerm: "级联瓦解测试词" },
    );

    expect(matches.map((episode) => episode.year)).toEqual([1000]);
  });

  test("finds episodes through curated topic names", () => {
    const matches = filterEpisodes(episodes, {
      theme: "全部",
      searchTerm: "法律、司法与社会治理",
    });

    expect(matches.length).toBeGreaterThan(0);
    expect(matches.every((episode) => hasTopic(episode, "法律、司法与社会治理"))).toBeTrue();
  });

  test("applies an exact topic filter independently of free-text search", () => {
    const topic = "法律、司法与社会治理";
    const matches = filterEpisodes(episodes, {
      theme: "全部",
      searchTerm: "",
      topic,
    });

    expect(matches.length).toBeGreaterThan(0);
    expect(matches.every((episode) => hasTopic(episode, topic))).toBeTrue();
  });

  test("combines topic, theme, and free-text filters", () => {
    const matches = filterEpisodes(episodes, {
      theme: "制度演化",
      searchTerm: "阿云",
      topic: "法律、司法与社会治理",
    });

    expect(matches.map((episode) => episode.year)).toEqual([1068]);
  });
});
