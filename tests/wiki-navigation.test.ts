import { describe, expect, test } from "bun:test";

import {
  renderCompoundingLedger,
  renderEpisodeRelationBacklinks,
  renderEntityPage,
  renderThemePage,
  renderWikiIndex,
} from "../scripts/wiki-navigation.ts";

const episodes = [
  {
    year: 1000,
    title: "第一集",
    themes: ["制度演化"],
    primaryTopic: "官僚制度与选官",
    secondaryTopics: [],
  },
  {
    year: 1001,
    title: "第二集",
    themes: ["文明碰撞", "制度演化"],
    primaryTopic: "战争、边防与外交",
    secondaryTopics: ["辽宋夏金多国秩序"],
  },
];

describe("wiki navigation", () => {
  test("renders the complete episode range in the wiki index", () => {
    const markdown = renderWikiIndex(episodes, {
      制度演化: "制度如何变化。",
      文明碰撞: "文明如何相遇。",
    });

    expect(markdown).toContain("`1000-1001`，共 2 集");
    expect(markdown).toContain("- [[overview]]");
    expect(markdown).toContain("- [[synthesis]]");
    expect(markdown).toContain("- [[contradictions]]");
    expect(markdown).toContain("- [[open-questions]]");
    expect(markdown).toContain("- [[comparisons/index]]");
    expect(markdown).toContain("- [[syntheses/index]]");
    expect(markdown).toContain("- [[compounding-ledger]]");
    expect(markdown).toContain("- [[1000]]：第一集");
    expect(markdown).toContain("- [[1001]]：第二集");
  });

  test("renders a deterministic per-episode compounding coverage ledger", () => {
    const markdown = renderCompoundingLedger(
      [
        {
          year: 1000,
          title: "第一集",
          themes: ["制度演化"],
          primaryTopic: "官僚制度与选官",
          secondaryTopics: [],
          people: ["甲"],
          places: [],
          institutions: [],
          events: [],
        },
        {
          year: 1001,
          title: "第二集",
          themes: ["文明碰撞", "制度演化"],
          primaryTopic: "战争、边防与外交",
          secondaryTopics: ["辽宋夏金多国秩序"],
          people: [],
          places: [],
          institutions: [],
          events: [],
        },
      ],
      [
        {
          name: "甲",
          type: "人物",
          aliases: [],
          summary: "测试人物。",
          lens: "测试视角。",
        },
      ],
    );

    expect(markdown).toContain("`1000-1001`，共 2 集");
    expect(markdown).toContain("| [[1000]] | [[制度演化]] | 主：[[官僚制度与选官]] | [[甲]] |");
    expect(markdown).toContain(
      "| [[1001]] | [[文明碰撞]]、[[制度演化]] | 主：[[战争、边防与外交]]；次：[[辽宋夏金多国秩序]] | — |",
    );
  });

  test("renders only episodes linked to a theme", () => {
    const markdown = renderThemePage("文明碰撞", "文明如何相遇。", episodes);

    expect(markdown).toContain("- [[1001]]：第二集");
    expect(markdown).not.toContain("[[1000]]");
  });

  test("creates a promoted entity page with explicit aggregation boundaries", () => {
    const markdown = renderEntityPage(
      {
        name: "测试制度",
        type: "制度",
        aliases: ["旧称"],
        summary: "用于测试实体晋升页面。",
        lens: "从跨集关系观察。",
        includes: ["子事件甲"],
        relatedConcepts: ["相关概念乙"],
      },
      [
        {
          year: 1000,
          title: "第一集",
          themes: ["制度演化"],
          primaryTopic: "官僚制度与选官",
          secondaryTopics: [],
          institutions: ["测试制度"],
        },
      ],
    );

    expect(markdown).toContain('includes: ["子事件甲"]');
    expect(markdown).toContain('relatedConcepts: ["相关概念乙"]');
    expect(markdown).toContain("## 包含范围");
    expect(markdown).toContain("## 相关概念");
    expect(markdown).toContain("COMPOUND-SYNTHESIS:START");
  });

  test("preserves authored prose while replacing only the generated backlink block", () => {
    const existing = `# 制度演化\n\n## 综合理解\n\n这段正文必须保留。\n\n## 累积综合\n\n<!-- COMPOUND-SYNTHESIS:START -->\n这段复利综合也必须保留。\n<!-- COMPOUND-SYNTHESIS:END -->\n\n## Episodes\n\n- [[9999]]：旧链接\n\n## Notes\n\n人工备注。\n`;
    const first = renderThemePage("制度演化", "制度如何变化。", episodes, existing);
    const second = renderThemePage("制度演化", "制度如何变化。", episodes.slice(0, 1), first);

    expect(second).toContain("这段正文必须保留。");
    expect(second).toContain("这段复利综合也必须保留。");
    expect(second).toContain("人工备注。");
    expect(second).toContain("AUTO-GENERATED BACKLINKS:START");
    expect(second).toContain("- [[1000]]：第一集");
    expect(second).not.toContain("[[1001]]");
    expect(second).not.toContain("[[9999]]");
  });

  test("adds reciprocal navigation without changing curated outgoing relations", () => {
    const markdown = `# 测试

## 关联

- 关联单集：[[1001]]

## 复看问题

- 为什么？
`;
    const rendered = renderEpisodeRelationBacklinks(
      { ...episodes[0]!, relatedYears: [1001] },
      [
        { ...episodes[0]!, relatedYears: [1001] },
        { ...episodes[1]!, relatedYears: [1000] },
      ],
      markdown,
    );
    expect(rendered).toContain("- 关联单集：[[1001]]");
    expect(rendered).toContain("- 被关联单集：[[1001]]");
    expect(rendered).toContain("AUTO-GENERATED RELATED-BACKLINKS:START");
  });
});
