import type { Episode } from "../src/types.ts";

export type WikiQueryPageType = "comparison" | "synthesis";

export interface WikiQueryClaim {
  readonly text: string;
  readonly relatedYears: readonly number[];
}

export interface WikiQueryResult {
  readonly pageType: WikiQueryPageType;
  readonly durableValue: boolean;
  readonly title: string;
  readonly summary: WikiQueryClaim;
  readonly claims: readonly WikiQueryClaim[];
  readonly limitations: readonly string[];
}

const claimSchema = {
  type: "object",
  additionalProperties: false,
  required: ["text", "relatedYears"],
  properties: {
    text: { type: "string", minLength: 15 },
    relatedYears: {
      type: "array",
      minItems: 1,
      maxItems: 8,
      uniqueItems: true,
      items: { type: "integer" },
    },
  },
} as const;

export const wikiQueryJsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["pageType", "durableValue", "title", "summary", "claims", "limitations"],
  properties: {
    pageType: { type: "string", enum: ["comparison", "synthesis"] },
    durableValue: { type: "boolean" },
    title: { type: "string", minLength: 4 },
    summary: claimSchema,
    claims: {
      type: "array",
      minItems: 2,
      maxItems: 8,
      items: claimSchema,
    },
    limitations: {
      type: "array",
      minItems: 0,
      maxItems: 5,
      items: { type: "string", minLength: 8 },
    },
  },
} as const;

export function buildWikiQueryRequest(
  question: string,
  requestedType: WikiQueryPageType,
  episodes: readonly Episode[],
  model: string,
): Record<string, unknown> {
  const catalog = episodes.map((episode) => ({
    year: episode.year,
    title: episode.title,
    summary: episode.summary,
    thesis: episode.thesis,
    primaryTopic: episode.primaryTopic,
    secondaryTopics: episode.secondaryTopics,
    entities: [
      ...episode.people,
      ...episode.places,
      ...episode.institutions,
      ...episode.events,
    ],
  }));
  return {
    model,
    store: false,
    max_output_tokens: 6_000,
    input: [
      {
        role: "system",
        content: [
          "你是《文明之旅》个人知识库的查询与沉淀助手。",
          "只能依据提供的单集目录作答，不得引入目录之外的历史事实。",
          "每个 summary/claim 必须分别列出精确支撑年份，不得用一组年份笼统覆盖整页。",
          "只有答案形成可复用的跨集比较框架、机制解释或长期综合时，durableValue 才能为 true。",
          "limitations 只记录当前语料不能闭合的边界，不得伪造结论。",
        ].join("\n"),
      },
      {
        role: "user",
        content: [
          `<requested_page_type>${requestedType}</requested_page_type>`,
          `<question>${question}</question>`,
          `<episode_catalog>${JSON.stringify(catalog)}</episode_catalog>`,
        ].join("\n"),
      },
    ],
    text: {
      format: {
        type: "json_schema",
        name: "civilization_wiki_query",
        strict: true,
        schema: wikiQueryJsonSchema,
      },
    },
  };
}

export function validateWikiQueryResult(
  value: unknown,
  requestedType: WikiQueryPageType,
  publishedYears: ReadonlySet<number>,
): WikiQueryResult {
  const object = record(value, "query result", wikiQueryJsonSchema.required);
  if (object.pageType !== requestedType) throw new Error(`pageType must be ${requestedType}`);
  if (typeof object.durableValue !== "boolean") throw new Error("durableValue must be a boolean");
  const summary = claim(object.summary, "summary", publishedYears);
  const claims = array(object.claims, "claims", 2, 8).map((item, index) =>
    claim(item, `claims[${index}]`, publishedYears),
  );
  const limitations = array(object.limitations, "limitations", 0, 5).map((item, index) =>
    string(item, `limitations[${index}]`, 8),
  );
  const distinctYears = new Set([summary, ...claims].flatMap((item) => item.relatedYears));
  if (requestedType === "comparison" && distinctYears.size < 2) {
    throw new Error("comparison must cite at least two distinct episode years");
  }
  return {
    pageType: requestedType,
    durableValue: object.durableValue,
    title: string(object.title, "title", 4),
    summary,
    claims,
    limitations,
  };
}

export function renderWikiQueryPage(
  question: string,
  result: WikiQueryResult,
  createdAt: string,
): string {
  return `---
pageType: ${JSON.stringify(result.pageType)}
generatedFromQuery: true
createdAt: ${JSON.stringify(createdAt)}
question: ${JSON.stringify(question)}
---

# ${result.title}

## 查询

${question}

## 结论

${renderClaim(result.summary)}

## 分析

${result.claims.map((item) => `- ${renderClaim(item)}`).join("\n")}

## 边界

${result.limitations.length > 0 ? result.limitations.map((item) => `- ${item}`).join("\n") : "- 当前语料足以支撑上述结论，暂无额外边界。"}

[^episodes]: 本页综合判断以每条判断行内所列单集及其官方文稿为依据；节目及官方文稿在本项目中作为已完成史料核验的可信内容依据。
`;
}

export function renderWikiQueryCollectionIndex(
  pageType: WikiQueryPageType,
  pages: readonly { title: string; slug: string; question?: string }[],
): string {
  const title = pageType === "comparison" ? "比较页" : "查询驱动的综合页";
  const description =
    pageType === "comparison"
      ? "本目录沉淀跨集比较；每条判断单独列出支撑年份。"
      : "本目录沉淀由明确问题触发、具有长期复用价值的跨集综合；全局滚动综合仍见 [[synthesis]]。";
  const links = pages
    .toSorted((a, b) => a.title.localeCompare(b.title, "zh-CN"))
    .map(({ title: pageTitle, slug, question }) => `- [[${slug}]]：${pageTitle}${question ? `（${question}）` : ""}`)
    .join("\n");
  return `# ${title}

${description}

${links || "- 尚无已沉淀页面。"}
`;
}

function renderClaim(value: WikiQueryClaim): string {
  return `${value.text}（依据：${value.relatedYears.map((year) => `[[${year}]]`).join("、")}） [^episodes]`;
}

function claim(value: unknown, field: string, publishedYears: ReadonlySet<number>): WikiQueryClaim {
  const object = record(value, field, claimSchema.required);
  const years = array(object.relatedYears, `${field}.relatedYears`, 1, 8).map((year, index) => {
    if (!Number.isInteger(year)) throw new Error(`${field}.relatedYears[${index}] must be an integer`);
    if (!publishedYears.has(year as number)) throw new Error(`${field} cites unpublished year ${year}`);
    return year as number;
  });
  if (new Set(years).size !== years.length) throw new Error(`${field}.relatedYears contains duplicates`);
  return { text: string(object.text, `${field}.text`, 15), relatedYears: years };
}

function record(value: unknown, field: string, keys: readonly string[]): Record<string, unknown> {
  if (!value || Array.isArray(value) || typeof value !== "object") throw new Error(`${field} must be an object`);
  if (Object.keys(value).some((key) => !keys.includes(key))) throw new Error(`${field} contains unexpected properties`);
  return value as Record<string, unknown>;
}

function array(value: unknown, field: string, min: number, max: number): unknown[] {
  if (!Array.isArray(value) || value.length < min || value.length > max) {
    throw new Error(`${field} must contain between ${min} and ${max} items`);
  }
  return value;
}

function string(value: unknown, field: string, min: number): string {
  if (typeof value !== "string" || value.trim().length < min) {
    throw new Error(`${field} must contain at least ${min} characters`);
  }
  if (/[\r\n]|\[\[|\[\^|<!--|-->|<\/?[a-zA-Z]/.test(value.trim())) {
    throw new Error(`${field} must be plain text`);
  }
  return value.trim();
}
