import { describe, expect, test } from "bun:test";

import {
  buildYearSearch,
  getContentBasis,
  getDisclosureState,
  selectInitialEpisode,
} from "../src/main.ts";
import type { Episode } from "../src/types.ts";

const episode = (year: number): Episode => ({
  year,
  episodeNo: year - 999,
  title: `公元${year}年`,
  duration: "01:00:00",
  publishDate: "2026-01-01",
  sourceUrls: { raw: "raw.md" },
  coreQuestion: "问题",
  summary: "摘要",
  thesis: "主旨",
  worldContext: "世界",
  chinaContext: "中国",
  argumentSteps: [],
  people: [],
  places: [],
  institutions: [],
  events: [],
  themes: [],
  primaryTopic: "皇权与政治合法性",
  secondaryTopics: [],
  relatedYears: [],
  reviewPrompts: [],
  wikiPath: "episode.md",
  sections: {},
});

describe("reader navigation state", () => {
  const episodes = [episode(1000), episode(1001), episode(1002)];

  test("restores a shared year and falls back to the latest valid episode", () => {
    expect(selectInitialEpisode(episodes, "1001").year).toBe(1001);
    expect(selectInitialEpisode(episodes, "9999").year).toBe(1002);
  });

  test("updates only the year query parameter", () => {
    expect(buildYearSearch("?theme=制度演化&year=1000", 1002)).toBe(
      "?theme=%E5%88%B6%E5%BA%A6%E6%BC%94%E5%8C%96&year=1002",
    );
    expect(buildYearSearch("", 1000)).toBe("?year=1000");
  });
});

describe("content basis", () => {
  test("explains provenance without exposing an internal processing state", () => {
    expect(getContentBasis()).toEqual({
      title: "据官方文稿整理",
      description: "本页忠实结构化节目官方文稿，并已通过页面结构和逐字引用校验。",
    });
  });
});

describe("bounded overview lists", () => {
  test("reports hidden items and exposes the complete list on demand", () => {
    expect(getDisclosureState(30, 24, false)).toEqual({
      visibleCount: 24,
      hiddenCount: 6,
      expanded: false,
    });
    expect(getDisclosureState(30, 24, true)).toEqual({
      visibleCount: 30,
      hiddenCount: 0,
      expanded: true,
    });
  });

  test("does not present a disclosure when everything already fits", () => {
    expect(getDisclosureState(6, 8, false)).toEqual({
      visibleCount: 6,
      hiddenCount: 0,
      expanded: false,
    });
  });
});
