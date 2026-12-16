import { expect, test } from "bun:test";

import { buildCoverageCopy } from "../src/coverage.ts";

test("builds current coverage copy from episode data", () => {
  expect(buildCoverageCopy(1000, 1110, 111)).toEqual({
    range: "1000-1110",
    sidebar: "已整理公元1000年至1110年的111集节目，一年一集，从具体历史问题进入人物、制度与文明选择。",
    overview: "这里把《文明之旅》已发布的111集按年份展开：先看这一年的世界和中国，再跟着节目追问人物、制度与选择为什么会走到这一步。",
  });
});
