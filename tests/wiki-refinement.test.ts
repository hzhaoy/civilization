import { describe, expect, test } from "bun:test";

import {
  buildCompoundingRefinementRequest,
  buildRefinementRequest,
  extractStructuredOutput,
  hashEvidence,
  renderRefinedWikiEpisode,
  validateCompoundingRefinement,
  validateRefinement,
} from "../scripts/wiki-refinement.ts";

const episode = {
  year: 1115,
  episodeNo: 116,
  title: "金朝崛起为什么这么快？",
  duration: "00:53:41",
  publishDate: "2026-07-15",
  sourceUrls: {
    officialCourse: "https://www.dedao.cn/share/course/article?id=official",
    raw: "knowledge/raw/episodes/1115.md",
  },
};

const evidenceQuotes = [
  "金军在局部战场集中兵力形成优势",
  "冷兵器战争中的溃散会不断放大",
  "猛安谋克连接生活共同体和作战共同体",
  "小规模组织能够降低集体行动成本",
  "胜利者叙事会重新解释开国历史",
] as const;
const transcript = evidenceQuotes.join("。\n\n");

const refinement = {
  coreQuestion: "女真大金为何能在短时间内改变辽宋格局？",
  summary: "完颜阿骨打建国后，辽宋旧有力量结构开始松动，东北战场的连续胜利改变了地区格局。节目从局部集中兵力、冷兵器战场滚雪球和猛安谋克基层组织三个层次展开，说明女真如何把小组织的凝聚力转化为连续扩张能力。金朝的快速崛起来自局部集中优势、组织韧性与基层共同体结构的共同作用。",
  thesis: "金朝的快速崛起来自局部集中优势、组织韧性与基层共同体结构的共同作用。",
  worldContext: "节目把金朝扩张与其他世界帝国的快速扩张进行比较，强调组织规模和行动效率的差异。",
  chinaContext: "完颜阿骨打建国后，辽宋旧有力量结构开始松动，东北战场的连续胜利改变了地区格局。",
  argumentSteps: evidenceQuotes.map((evidenceQuote, index) => ({
    label: `论证步骤${index + 1}`,
    detail: `这是第${index + 1}个论证步骤，用来解释金朝崛起背后的结构性原因。`,
    evidenceQuote,
  })),
  people: ["完颜阿骨打", "宋徽宗"],
  places: ["东北", "黄龙府"],
  institutions: ["猛安谋克", "大金"],
  events: ["金朝建国", "黄龙府陷落"],
  themes: ["文明碰撞", "制度演化"],
  primaryTopic: "战争、边防与外交",
  secondaryTopics: ["辽宋夏金多国秩序"],
  relatedYears: [1114],
  reviewPrompts: [
    "局部集中优势怎样改变宏观力量对比？",
    "猛安谋克为何能够增强组织韧性？",
  ],
};
const validatedRefinement = {
  ...refinement,
  argumentSteps: refinement.argumentSteps.map((step) => ({
    ...step,
    evidenceHash: hashEvidence(step.evidenceQuote),
  })),
};
const context = {
  pages: {
    "themes/文明碰撞.md": "既有文明碰撞综合",
    "topics/战争、边防与外交.md": "既有战争专题综合",
  },
  availableEntityPages: ["宋徽宗", "科举"],
  existingContradictionTitles: ["旧张力需要保留"],
  existingOpenQuestionTitles: ["旧问题需要保留"],
};
const patch = (target?: string) => ({
  ...(target ? { target } : {}),
  summary: {
    text: "这是一段吸收既有内容并纳入当前单集之后形成的完整跨集综合判断。",
    relatedYears: [1114, 1115],
  },
  insights: [{ text: "当前单集为既有解释增加了新的结构联系。", relatedYears: [1115] }],
});
const compoundingRefinement = {
  episode: refinement,
  topicPatches: [refinement.primaryTopic, ...refinement.secondaryTopics].map((target) => patch(target)),
  entityPatches: [patch("宋徽宗")],
  themePatches: refinement.themes.map((target) => patch(target)),
  overviewPatch: patch(),
  synthesisPatch: patch(),
  contradictions: [
    {
      title: "旧张力需要保留",
      detail: "这条既有张力必须在每次完整登记表输出中继续保留，直到明确关闭。",
      relatedYears: [1114, 1115],
    },
  ],
  openQuestions: [
    {
      title: "旧问题需要保留",
      detail: "这条既有问题必须在后续精编事务中继续存在，并等待新的单集推进。",
      relatedYears: [1115],
    },
  ],
};

describe("automatic wiki refinement", () => {
  test("builds a strict Responses API request with the selected model", () => {
    const request = buildRefinementRequest(
      episode,
      transcript,
      [{ year: episode.year, title: episode.title, themes: [] }],
      "gpt-5.6",
    );

    expect(request.model).toBe("gpt-5.6");
    expect(request.store).toBeFalse();
    expect(request.text).toMatchObject({
      format: {
        type: "json_schema",
        name: "civilization_wiki_episode",
        strict: true,
      },
    });
  });

  test("extracts structured JSON from a raw Responses API payload", () => {
    expect(
      extractStructuredOutput({
        output: [{ content: [{ type: "output_text", text: JSON.stringify(refinement) }] }],
      }),
    ).toEqual(refinement);
  });

  test("builds one structured transaction for episode and compounding wiki patches", () => {
    const request = buildCompoundingRefinementRequest(
      episode,
      transcript,
      [{ year: episode.year, title: episode.title, themes: [] }],
      "gpt-5.6",
      context,
    );

    expect(request.text).toMatchObject({
      format: {
        type: "json_schema",
        name: "civilization_compounding_wiki_transaction",
        strict: true,
      },
    });
    expect(JSON.stringify(request.input)).toContain("wiki_context");
    expect(JSON.stringify(request.input)).toContain("旧张力需要保留");
  });

  test("validates structure, published links, and verbatim transcript evidence", () => {
    expect(validateRefinement(refinement, 1115, new Set([1114, 1115]), transcript)).toEqual(
      validatedRefinement,
    );
  });

  test("rejects evidence that is not present in the official transcript", () => {
    const unsupported = {
      ...refinement,
      argumentSteps: refinement.argumentSteps.map((step, index) =>
        index === 0 ? { ...step, evidenceQuote: "这句话并不存在于官方文稿之中" } : step,
      ),
    };

    expect(() => validateRefinement(unsupported, 1115, new Set([1114, 1115]), transcript)).toThrow(
      "evidenceQuote does not occur",
    );
  });

  test("rejects an unregistered primary topic", () => {
    expect(() =>
      validateRefinement(
        { ...refinement, primaryTopic: "临时发明的专题" },
        1115,
        new Set([1114, 1115]),
        transcript,
      ),
    ).toThrow("topic selection contains unsupported topic");
  });

  test("rejects summaries that cannot serve as a readable 2-3 sentence overview", () => {
    expect(() =>
      validateRefinement(
        { ...refinement, summary: "这段摘要太短。也没有交代完整内容。" },
        1115,
        new Set([1114, 1115]),
        transcript,
      ),
    ).toThrow("at least 120 characters");

    expect(() =>
      validateRefinement(
        { ...refinement, summary: `${"重复信息".repeat(44)}。${"继续重复".repeat(10)}。` },
        1115,
        new Set([1114, 1115]),
        transcript,
      ),
    ).toThrow("at most 180 characters");
  });

  test("requires exact affected-page coverage and preserves existing issue records", () => {
    expect(
      validateCompoundingRefinement(
        compoundingRefinement,
        1115,
        new Set([1114, 1115]),
        transcript,
        context,
      ),
    ).toMatchObject({
      episode: validatedRefinement,
      topicPatches: [{ target: "战争、边防与外交" }, { target: "辽宋夏金多国秩序" }],
      entityPatches: [{ target: "宋徽宗" }],
      themePatches: [{ target: "文明碰撞" }, { target: "制度演化" }],
    });

    expect(() =>
      validateCompoundingRefinement(
        {
          ...compoundingRefinement,
          topicPatches: compoundingRefinement.topicPatches.slice(0, 1),
        },
        1115,
        new Set([1114, 1115]),
        transcript,
        context,
      ),
    ).toThrow("topicPatches");

    expect(() =>
      validateCompoundingRefinement(
        { ...compoundingRefinement, contradictions: [] },
        1115,
        new Set([1114, 1115]),
        transcript,
        context,
      ),
    ).toThrow("must preserve existing entry");
  });

  test("keeps synthesis insight bounds and reports the actual count or type", () => {
    const validate = (insights: unknown) =>
      validateCompoundingRefinement(
        { ...compoundingRefinement, synthesisPatch: { ...compoundingRefinement.synthesisPatch, insights } },
        1115,
        new Set([1114, 1115]),
        transcript,
        context,
      );
    const insights = (length: number) => Array.from({ length }, () => ({
      text: "当前单集为既有解释增加了新的结构联系。",
      relatedYears: [1115],
    }));

    for (const count of [1, 5]) {
      expect(validate(insights(count)).synthesisPatch.insights).toHaveLength(count);
    }
    for (const count of [0, 6]) {
      expect(() => validate(insights(count))).toThrow(
        `synthesisPatch.insights must contain between 1 and 5 items (received ${count})`,
      );
    }
    for (const [value, type] of [[undefined, "missing"], [null, "null"], [{}, "object"], ["not an array", "string"]]) {
      expect(() => validate(value)).toThrow(`synthesisPatch.insights must be an array (received ${type})`);
    }
  });

  test("renders a complete page only after validation without persisting processing state", () => {
    const validated = validateRefinement(refinement, 1115, new Set([1114, 1115]), transcript);
    const markdown = renderRefinedWikiEpisode(episode, validated);

    expect(markdown).not.toContain("contentStatus:");
    expect(markdown).toContain('raw: "../../raw/episodes/1115.md"');
    expect(markdown).toContain("## 内容摘要");
    expect(markdown).toContain("- 相关主题：[[文明碰撞]]、[[制度演化]]");
    expect(markdown).toContain("- 主专题：[[战争、边防与外交]]");
    expect(markdown).toContain("- 次专题：[[辽宋夏金多国秩序]]");
    expect(markdown).toContain("## 出处");
    expect(markdown).toContain("已完成史料核验的可信内容依据");
    expect(markdown).not.toContain("## 内容缺口");
    expect(markdown).not.toContain("gaps:");
    expect(markdown.match(/^  - label:/gm)).toHaveLength(5);
    expect(markdown.match(/^    evidenceQuote:/gm)).toHaveLength(5);
    expect(markdown.match(/^    evidenceHash:/gm)).toHaveLength(5);
    expect(markdown).not.toContain("待精编");
  });
});

test("enforces additionalProperties locally even for simplified provider schemas", () => {
  const injected = {
    ...compoundingRefinement,
    synthesisPatch: { ...compoundingRefinement.synthesisPatch, unexpected: true },
  };
  expect(() => validateCompoundingRefinement(injected, 1115, new Set([1114, 1115]), transcript, context))
    .toThrow("unexpected properties");
  expect(() => validateRefinement({ ...refinement, title: "wrong" }, 1115, new Set([1114]), transcript))
    .toThrow("unexpected properties");
  expect(() => validateRefinement({ ...refinement, thesis: refinement.thesis + "\n<!-- marker -->" }, 1115, new Set([1114]), transcript))
    .toThrow("plain text");
});

test("entity coverage is keyed by the registered type and normalized aliases", () => {
  const result = validateCompoundingRefinement({
    ...compoundingRefinement,
    episode: { ...refinement, people: ["赵佶"], places: ["科举"] },
  }, 1115, new Set([1114, 1115]), transcript, context);
  expect(result.entityPatches.map((p) => p.target)).toEqual(["宋徽宗"]);
});

test("citation scope rejects a genuine published year outside the target", () => {
  const validate = (citationScopes: Record<string, number[]>) => validateCompoundingRefinement(
    compoundingRefinement, 1115, new Set([1114, 1115]), transcript, { ...context, citationScopes },
  );
  expect(() => validate({})).toThrow("out-of-scope year 1114");
  const scopes = Object.fromEntries([
    ...compoundingRefinement.topicPatches.map(({ target }) => [`topics/${target}.md`, [1114]]),
    ...compoundingRefinement.entityPatches.map(({ target }) => [`entities/${target}.md`, [1114]]),
    ...compoundingRefinement.themePatches.map(({ target }) => [`themes/${target}.md`, [1114]]),
  ]);
  expect(validate(scopes).episode.primaryTopic).toBe(refinement.primaryTopic);
  expect(() => validate({ ...scopes, "entities/宋徽宗.md": [1000] })).toThrow("out-of-scope");
});
