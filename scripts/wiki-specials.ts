import fs from "node:fs";
import path from "node:path";

import type { ProgramSpecial } from "../src/types.ts";
import { readStringField } from "./episode-sync.ts";
import { hashEvidence } from "./wiki-refinement.ts";

// Unnumbered entries use the course's permanent article ID, never a fabricated year.
export function readSpecials(rootDir: string, years: ReadonlySet<number>): ProgramSpecial[] {
  const rawDir = path.join(rootDir, "knowledge/raw/specials");
  const wikiDir = path.join(rootDir, "knowledge/wiki/specials");
  const pages = (dir: string) => fs.readdirSync(dir).filter((name) => name.endsWith(".md")).sort();
  const raw = pages(rawDir);
  if (!raw.length || raw.join("\n") !== pages(wikiDir).join("\n")) {
    throw new Error("Unnumbered raw and wiki entries do not match");
  }

  const seen = new Set<string>();
  return raw.map((file) => {
    const source = fs.readFileSync(path.join(rawDir, file), "utf8");
    const page = parseSpecial(file, source, fs.readFileSync(path.join(wikiDir, file), "utf8"), years);
    if (seen.has(page.sourceUrl)) throw new Error(`Duplicate course article for ${file}`);
    seen.add(page.sourceUrl);
    return page;
  });
}

export function parseSpecial(
  file: string, raw: string, wiki: string, years: ReadonlySet<number>,
): ProgramSpecial {
  const source = raw.match(/^---\n([\s\S]+?)\n---\n\n# Transcript\n\n([\s\S]+)$/);
  const header = source?.[1] ?? "";
  const transcript = source?.[2]?.trim() ?? "";
  const get = (name: string) => readStringField(header, name);
  const slug = get("slug");
  const title = get("title");
  const sourceUrl = get("sourceUrl");
  const duration = get("duration");
  const publishDate = get("publishDate");
  if (
    file !== slug + ".md" || !/^[a-z]+(?:-[a-z]+)*$/.test(slug) ||
    get("sourceType") !== "官方文稿" || get("transcriptStatus") !== "source_synced" ||
    !/^https:\/\/www\.dedao\.cn\/share\/course\/article\?id=[a-zA-Z0-9]+$/.test(sourceUrl) ||
    !/^\d{2}:[0-5]\d:[0-5]\d$/.test(duration) || !/^\d{4}-\d{2}-\d{2}$/.test(publishDate) ||
    transcript.length < 1000 || !wiki.startsWith(`# ${title}\n`) ||
    !wiki.includes(`[得到官方文稿](${sourceUrl})`) ||
    !wiki.includes(`(../../raw/specials/${file}#transcript)`)
  ) throw new Error(`${file}: invalid special source or metadata`);

  const section = (name: string) => wiki.split(`## ${name}\n`)[1]?.split("\n## ")[0]?.trim() ?? "";
  const sourcedText = (name: string) => {
    const value = section(name).match(/^(.+) \[\^raw\]$/)?.[1];
    if (!value) throw new Error(`${file}: missing sourced ${name}`);
    return value;
  };
  const coreQuestion = sourcedText("核心问题");
  const summary = sourcedText("内容摘要");
  const length = [...summary].length;
  const sentences = summary.match(/[。！？]/g)?.length ?? 0;
  if (length < 120 || length > 180 || sentences < 2 || sentences > 3) {
    throw new Error(`${file}: invalid special summary`);
  }
  const paragraphs = transcript.split("\n\n");
  let last = 0;
  const argumentSteps = section("论证地图").split("\n").map((line) => {
    const match = line.match(/^- \*\*(.+?)\*\*\s+(.+?) \[\^raw\] <!-- paragraph:(\d+) sha256:([\da-f]{64}) -->$/);
    const index = Number(match?.[3]);
    const quote = paragraphs[index - 1];
    if (!match?.[1] || !match[2] || index <= last || !quote || hashEvidence(quote) !== match[4]) {
      throw new Error(`${file}: invalid special argument or evidence`);
    }
    last = index;
    return { label: match[1], detail: match[2] };
  });
  const relatedYears = section("延伸阅读").split("、").map((ref) => Number(ref.match(/^\[\[(\d{4})\]\]$/)?.[1]));
  if (argumentSteps.length !== 5 || !relatedYears.every((year) => years.has(year)) ||
    new Set(relatedYears).size !== relatedYears.length) {
    throw new Error(`${file}: invalid special coverage`);
  }
  return { slug, title, sourceUrl, duration, publishDate, coreQuestion, summary, argumentSteps, relatedYears };
}
