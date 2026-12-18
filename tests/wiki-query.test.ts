import { describe, expect, test } from "bun:test";

import type { Episode } from "../src/types.ts";
import {
  buildWikiQueryRequest,
  renderWikiQueryCollectionIndex,
  renderWikiQueryPage,
  validateWikiQueryResult,
} from "../scripts/wiki-query.ts";

const result = {
  pageType: "comparison",
  durableValue: true,
  title: "两种改革的反馈机制",
  summary: { text: "两次改革都需要把政策目标转化为可纠错的执行过程。", relatedYears: [1043, 1071] },
  claims: [
    { text: "庆历新政首先暴露出联盟与组织准备不足。", relatedYears: [1043] },
    { text: "新法执行进一步暴露出基层指标和风险转嫁。", relatedYears: [1071, 1072] },
  ],
  limitations: ["这里只比较节目已经覆盖的执行与反馈机制。"],
} as const;

describe("query-driven wiki pages", () => {
  test("builds a strict non-stored Responses API query", () => {
    const request = buildWikiQueryRequest(
      "两次改革有什么差异？",
      "comparison",
      [
        {
          year: 1043,
          title: "庆历新政为何失败？",
          summary: "本集从改革背景、组织准备和执行反馈三个方面梳理庆历新政，说明改革方案必须转化为可以协调联盟、配置资源并持续纠错的行动过程。",
          thesis: "改革需要组织基础。",
          primaryTopic: "改革、党争与政治沟通",
          secondaryTopics: [],
          people: [],
          places: [],
          institutions: [],
          events: [],
        } as unknown as Episode,
      ],
      "gpt-5.6",
    );
    expect(request.model).toBe("gpt-5.6");
    expect(request.store).toBeFalse();
    expect(request.text).toMatchObject({
      format: { type: "json_schema", name: "civilization_wiki_query", strict: true },
    });
  });

  test("validates exact per-claim years and comparison breadth", () => {
    expect(validateWikiQueryResult(result, "comparison", new Set([1043, 1071, 1072]))).toEqual(result);
    expect(() =>
      validateWikiQueryResult(
        {
          ...result,
          summary: { ...result.summary, relatedYears: [9999] },
        },
        "comparison",
        new Set([1043, 1071, 1072]),
      ),
    ).toThrow("unpublished year");
  });

  test("renders provenance and deterministic collection navigation", () => {
    const markdown = renderWikiQueryPage("两次改革有什么差异？", result, "2026-07-24");
    expect(markdown).toContain("generatedFromQuery: true");
    expect(markdown).toContain("（依据：[[1043]]、[[1071]]） [^episodes]");
    expect(
      renderWikiQueryCollectionIndex("comparison", [
        { title: result.title, slug: "reform-feedback", question: "两次改革有什么差异？" },
      ]),
    ).toContain("[[reform-feedback]]");
  });
});

test("model query output cannot smuggle citations, new sections or extra properties", () => {
  const validate = (patch: object) => validateWikiQueryResult(
    { ...result, ...patch }, "comparison", new Set([1043, 1071, 1072]),
  );
  expect(() => validate({ title: "标题\n## 新章节" })).toThrow("plain text");
  expect(() => validate({ unwanted: true })).toThrow("unexpected");
  expect(() => validate({ summary: { ...result.summary, text: result.summary.text + "[[9999]]" } })).toThrow("plain text");
});

test("Gemini also accepts the query schema without compounding-only instructions", async () => {
  const { toGeminiRequest } = await import("../scripts/wiki-gemini.ts");
  const request = toGeminiRequest(buildWikiQueryRequest("两次改革的效果如何？", "comparison", [], "gemini-4-hydrogen"));
  expect(request.generationConfig).toMatchObject({ maxOutputTokens: 8192, responseMimeType: "application/json" });
  expect(JSON.stringify(request.systemInstruction)).not.toContain("insights");
  expect(JSON.stringify(request.systemInstruction)).toContain("durableValue");
});
