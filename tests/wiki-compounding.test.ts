import { describe, expect, test } from "bun:test";

import {
  compoundSynthesisEnd,
  compoundSynthesisStart,
  extractIssueTitles,
  replaceCompoundingSection,
} from "../scripts/wiki-compounding.ts";

describe("compounding wiki patches", () => {
  test("adds a protected synthesis section without disturbing navigation backlinks", () => {
    const original = `# 制度演化

人工综合正文。

## Episodes

<!-- AUTO-GENERATED BACKLINKS:START -->
- [[1115]]：旧链接
<!-- AUTO-GENERATED BACKLINKS:END -->
`;
    const updated = replaceCompoundingSection(
      original,
      "累积综合",
      "新的完整综合。 [^episodes]",
    );

    expect(updated).toContain("人工综合正文。");
    expect(updated).toContain("新的完整综合。 [^episodes]");
    expect(updated).toContain("- [[1115]]：旧链接");
    expect(updated.indexOf(compoundSynthesisStart)).toBeLessThan(
      updated.indexOf("## Episodes"),
    );
  });

  test("replaces the complete synthesis block instead of appending update logs", () => {
    const first = replaceCompoundingSection(
      "# 专题\n\n## Episodes\n",
      "累积综合",
      "第一次综合。 [^episodes]",
    );
    const second = replaceCompoundingSection(first, "累积综合", "第二次综合。 [^episodes]");

    expect(second).toContain("第二次综合。 [^episodes]");
    expect(second).not.toContain("第一次综合。");
    expect(second.split(compoundSynthesisStart)).toHaveLength(2);
    expect(second.split(compoundSynthesisEnd)).toHaveLength(2);
  });

  test("extracts stable issue titles for preservation checks", () => {
    expect(
      extractIssueTitles(
        "- **中心越强，国家越稳还是越脆弱**：说明。 [^episodes]\n- **组织规模究竟是优势还是负担**：说明。 [^episodes]",
      ),
    ).toEqual(["中心越强，国家越稳还是越脆弱", "组织规模究竟是优势还是负担"]);
  });
});

import { buildCompoundingContext } from "../scripts/wiki-compounding.ts";
import { modelContext } from "../scripts/model-context.ts";
import path from "node:path";

test("model input preserves historical claims, issue titles and exact years without Wiki markup", () => {
  const original = buildCompoundingContext(path.resolve(import.meta.dir, ".."));
  const context = modelContext(original);
  expect(Object.keys(context.pages)).toEqual(Object.keys(original.pages));
  const all = JSON.stringify(context.pages);
  expect(all).not.toMatch(/\[\[|\[\^episodes\]|<!--|\*\*|AUTO-GENERATED/);
  expect(all.length).toBeLessThan(JSON.stringify(original.pages).length * 0.8);
  for (const [name, entries] of Object.entries(context.pages)) {
    const previous = original.pages[name]!.split(compoundSynthesisStart)[1]!.split(compoundSynthesisEnd)[0]!;
    expect(entries).toHaveLength(previous.match(/\[\^episodes\]/g)?.length ?? 0);
    expect(entries.every((item) => item.relatedYears.length > 0)).toBeTrue();
  }
  for (const title of [...original.existingOpenQuestionTitles, ...original.existingContradictionTitles]) {
    expect(all).toContain(title);
  }
  expect(context.entityTypes["开封"]).toContain("汴梁");
  const example = modelContext({
    ...original,
    pages: { "overview.md": "查看 [[compounding-ledger|覆盖账本]]，对照 [[1115]] 的变化。（依据：[[1115]]、[[1120]]） [^episodes]" },
  });
  expect(example.pages["overview.md"]).toEqual([{ text: "查看 覆盖账本，对照 1115 的变化。", relatedYears: [1115, 1120] }]);
});
