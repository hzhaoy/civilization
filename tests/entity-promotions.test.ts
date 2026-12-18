import { expect, test } from "bun:test";
import path from "node:path";
import fs from "node:fs";
import { readPromotionEntries, validateNewNames } from "../scripts/entity-registry.ts";
import { refineCandidate } from "../scripts/refine-wiki.ts";
import { entityDefinitions, entityOccurrences } from "../scripts/wiki-taxonomy.ts";

const root = path.resolve(import.meta.dir, "..");
const env = { WIKI_MODEL_PROVIDER: "gemini", GEMINI_API_KEY: "mock-only" };
const summary = "追踪岳飞的军队怎样从讨伐地方武装走向收复失地。";
const lens = "想一想军队拿下一块地方后还需要什么条件才能守住。";
const sample = { name: "测试新增实体", type: "人物", summary, lens } as const;

test("count each typed identity at most once per year, including aliases", () => {
  const result = entityOccurrences([
    { year: 1101, people: ["赵佶", "宋徽宗"], places: ["汴梁", "开封"], events: ["开封"] },
    { year: 1101, people: ["宋徽宗"] },
    { year: 1100, people: ["赵佶"] },
  ]);
  expect(result).toEqual([
    { type: "人物", name: "宋徽宗", years: [1100, 1101] },
    { type: "地点", name: "开封", years: [1101] },
    { type: "事件", name: "开封", years: [1101] },
  ]);
});

test("registration cannot replace a typed page, redefine an alias, insert markup or select a path", () => {
  expect(readPromotionEntries([sample], entityDefinitions)).toEqual([{ ...sample, aliases: [] }]);
  for (const name of ["../新实体", "实体/别名", "节点\n新行", "岳飞", "赵佶", ".隐藏", "实体\\目录", "实体.md", "甲#乙"]) {
    expect(() => validateNewNames([{ ...sample, name }], entityDefinitions)).toThrow();
  }
  for (const bad of [
    [sample, sample], [{ ...sample, name: "开封" }], [{ ...sample, type: "新分类" }],
    [{ ...sample, aliases: ["岳飞"] }], [{ ...sample, summary: summary + "<script>" }],
    [{ ...sample, lens: lens + " [[1111]]" }], [{ ...sample, lens: "待补充" }],
  ]) expect(() => readPromotionEntries(bad, entityDefinitions)).toThrow();
});

test("the read-only rehearsal limits citations and model input to the first four appearances", async () => {
  const years = [1119, 1131, 1132, 1134];
  const page = path.join(root, "knowledge/wiki/entities/岳飞.md");
  const before = fs.readFileSync(page, "utf8");
  const draft = {
    target: "岳飞", summary, lens,
    synthesis: { summary: { text: summary + lens, relatedYears: years },
      insights: [{ text: lens, relatedYears: [1119, 1134] }] },
  };
  const run = (pages: unknown[], previewEntity = "岳飞") => refineCandidate(root, {
    previewEntity, env, generate: async (request) => {
      const [item] = JSON.parse((request as { input: { content: string }[] }).input[1]!.content);
      expect(item.name).toBe("岳飞");
      expect(item.sources.map((source: { year: number }) => source.year)).toEqual(years);
      expect(JSON.stringify(request)).not.toContain("mock-only");
      return { output: { pages }, usage: {} };
    },
  });
  expect(await run([draft])).toBe(0);
  await expect(run([{ ...draft, target: "任意目标" }])).rejects.toThrow("target");
  await expect(run([{ ...draft, path: "../scripts" }])).rejects.toThrow("fields");
  await expect(run([draft, draft])).rejects.toThrow("one page");
  await expect(run([draft], "../../invalid")).rejects.toThrow("registered entity");
  const claim = (relatedYears: number[]) => ({ text: summary + lens, relatedYears });
  const synthesis = (years: number[]) => ({ ...draft, synthesis: { summary: claim(years), insights: [claim(years)] } });
  await expect(run([synthesis([1119, 1131])])).rejects.toThrow("current episode");
  await expect(run([synthesis([1134])])).rejects.toThrow("connect different episodes");
  await expect(run([synthesis([1000, 1134])])).rejects.toThrow("1000");
  await expect(refineCandidate(root, { previewYear: 1119, previewEntity: "岳飞", env })).rejects.toThrow("either");
  expect(fs.readFileSync(page, "utf8")).toBe(before);
}, 20_000);
