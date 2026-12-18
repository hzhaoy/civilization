import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import path from "node:path";

import { readerData } from "../data/reader-data.ts";
import { parseSpecial, readSpecials } from "../scripts/wiki-specials.ts";

const root = path.resolve(import.meta.dir, "..");
const years = new Set<number>(readerData.episodes.map(({ year }) => year));
const raw = fs.readFileSync(path.join(root, "knowledge/raw/specials/guide.md"), "utf8");
const wiki = fs.readFileSync(path.join(root, "knowledge/wiki/specials/guide.md"), "utf8");

describe("unnumbered course entries", () => {
  test("ships the two guides separately from chronological episodes", () => {
    const specials = readSpecials(root, years);
    expect([...specials]).toEqual([...readerData.specials]);
    expect(specials.map(({ slug }) => slug)).toEqual(expect.arrayContaining(["guide", "trailer"]));
    for (const entry of specials) {
      expect(entry).not.toHaveProperty("year");
      expect(entry.argumentSteps).toHaveLength(5);
      expect(entry.relatedYears.every((year) => years.has(year))).toBeTrue();
      expect(entry.sourceUrl).toStartWith("https://www.dedao.cn/share/course/article?id=");
    }
    const data = JSON.stringify(readerData);
    for (const value of ["[^raw]", "evidenceQuote", "evidenceHash", "sha256:", "# Transcript", "paragraph:"]) {
      expect(data).not.toContain(value);
    }
  });

  test("detects changes to the reference, hash or source paragraph", () => {
    expect(() => parseSpecial("guide.md", raw, wiki.replace(/sha256:\w+/, "sha256:" + "a".repeat(64)), years))
      .toThrow("evidence");
    expect(() => parseSpecial("guide.md", raw.replace("913 期", "912 期"), wiki, years)).toThrow("evidence");
    expect(() => parseSpecial("guide.md", raw, wiki.replace("[[1000]]", "[[9999]]"), years)).toThrow("coverage");
  });

  test("rejects unsafe sources and mismatched identities", () => {
    const insecure = (text: string) => text.replace("https://www.dedao.cn/", "https://other.invalid/");
    expect(() => parseSpecial("guide.md", insecure(raw), insecure(wiki), years)).toThrow("source");
    expect(() => parseSpecial("trailer.md", raw, wiki, years)).toThrow("source");
  });
});
