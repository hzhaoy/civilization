import fs from "node:fs";
import path from "node:path";

import { parseOfficialRawEpisode } from "./episode-sync.ts";
import { hashEvidence } from "./wiki-refinement.ts";

const rootDir = path.resolve(import.meta.dir, "..");
const episodesDir = path.join(rootDir, "knowledge/wiki/episodes");
const rawDir = path.join(rootDir, "knowledge/raw/episodes");
const segmenter = new Intl.Segmenter("zh-CN", { granularity: "word" });
const stopwords = new Set([
  "这个",
  "那个",
  "一种",
  "进行",
  "通过",
  "说明",
  "解释",
  "问题",
  "为什么",
  "如何",
  "从而",
  "成为",
  "形成",
  "最后",
]);
const evidenceOverrides = new Map<string, readonly [string, string]>([
  [
    "1001.md:5",
    ["1001年，大宋咸平四年，朝廷做了一次行政区的分拆", "需要加强管控啊。"],
  ],
  [
    "1002.md:2",
    ["总结下来，大概有四样“黑科技”", "科举制度就非常严密、非常成熟了。"],
  ],
  [
    "1114.md:4",
    ["很多中国人都说自己喜欢宋朝", "后面明朝、清朝犯夜，更严，抓到了要打30到50下的。"],
  ],
  [
    "1115.md:1",
    ["所以啊，看来看去，在整个人类历史上", "放在整个人类征服史上，也是极为罕见啊。"],
  ],
]);
let updated = 0;

for (const fileName of fs.readdirSync(episodesDir).filter((name) => /^\d{4}\.md$/.test(name))) {
  const wikiPath = path.join(episodesDir, fileName);
  const rawPath = path.join(rawDir, fileName);
  const transcript = parseOfficialRawEpisode(fs.readFileSync(rawPath, "utf8")).transcript;
  const markdown = fs.readFileSync(wikiPath, "utf8");
  const next = addEvidence(markdown, transcript, fileName);
  if (next !== markdown) {
    fs.writeFileSync(wikiPath, next);
    updated += 1;
  }
}

console.log(`argument evidence current: ${updated} episode files updated`);

function addEvidence(markdown: string, transcript: string, fileName: string): string {
  const frontmatter = markdown.match(/^---\n([\s\S]*?)\n---/)?.[1];
  if (!frontmatter) throw new Error(`${fileName}: missing frontmatter`);
  const candidates = evidenceCandidates(transcript);
  const used = new Set<string>();
  let stepCount = 0;
  let nextFrontmatter = frontmatter.replace(
    /(^  - label: (.+)\n    detail: (.+?))(?:\n    evidence(?:Quote|Hash): .+)*(?=\n  - label:|\n(?:people|places|institutions|events|themes):)/gm,
    (block, prefix: string, rawLabel: string, rawDetail: string) => {
      stepCount += 1;
      const label = parseQuoted(rawLabel, `${fileName}: argument label`);
      const detail = parseQuoted(rawDetail, `${fileName}: argument detail`);
      const selected =
        manualEvidence(fileName, stepCount, transcript) ??
        selectCandidate(label, detail, candidates, used, fileName, stepCount);
      return [
        prefix,
        `    evidenceQuote: ${JSON.stringify(selected.candidate)}`,
        `    evidenceHash: ${JSON.stringify(hashEvidence(selected.candidate))}`,
      ].join("\n");
    },
  );
  nextFrontmatter = nextFrontmatter.replace(
    /^  - \{label:\s*(.+?),\s*detail:\s*(.+)\}$/gm,
    (_block, rawLabel: string, rawDetail: string) => {
      stepCount += 1;
      const label = parseQuoted(rawLabel, `${fileName}: argument label`);
      const detail = parseQuoted(rawDetail, `${fileName}: argument detail`);
      const selected =
        manualEvidence(fileName, stepCount, transcript) ??
        selectCandidate(label, detail, candidates, used, fileName, stepCount);
      return [
        `  - label: ${JSON.stringify(label)}`,
        `    detail: ${JSON.stringify(detail)}`,
        `    evidenceQuote: ${JSON.stringify(selected.candidate)}`,
        `    evidenceHash: ${JSON.stringify(hashEvidence(selected.candidate))}`,
      ].join("\n");
    },
  );
  if (stepCount !== 5) throw new Error(`${fileName}: expected 5 argument steps, found ${stepCount}`);
  return markdown.replace(frontmatter, nextFrontmatter);
}

function manualEvidence(
  fileName: string,
  stepCount: number,
  transcript: string,
): { candidate: string; score: number } | undefined {
  const range = evidenceOverrides.get(`${fileName}:${stepCount}`);
  if (!range) return undefined;
  const start = transcript.indexOf(range[0]);
  const endStart = transcript.indexOf(range[1], start);
  if (start < 0 || endStart < 0) throw new Error(`${fileName}: manual evidence boundary not found`);
  const candidate = transcript.slice(start, endStart + range[1].length);
  return { candidate, score: Number.POSITIVE_INFINITY };
}

function selectCandidate(
  label: string,
  detail: string,
  candidates: readonly EvidenceCandidate[],
  used: Set<string>,
  fileName: string,
  stepCount: number,
): { candidate: string; score: number } {
  const ranked = candidates
    .map(({ text }) => ({
      candidate: text,
      score: similarity(`${label}${detail}`, text),
    }))
    .sort((a, b) => b.score - a.score || a.candidate.length - b.candidate.length);
  const selected = ranked.find(({ candidate }) => !used.has(candidate)) ?? ranked[0];
  if (!selected || selected.score <= 0) {
    throw new Error(`${fileName}: could not reconstruct exact evidence for step ${stepCount}`);
  }
  used.add(selected.candidate);
  return selected;
}

interface EvidenceCandidate {
  readonly text: string;
  readonly position: number;
}

function evidenceCandidates(transcript: string): EvidenceCandidate[] {
  const paragraphs = transcript
    .split(/\n{2,}/)
    .map((value) => value.trim())
    .filter((value) => value.length >= 8);
  const sentences = paragraphs.flatMap((paragraph) => {
    const rawParts =
      paragraph
        .match(/[^。！？!?；;\n]+[。！？!?；;]?/g)
        ?.map((value) => value.trim())
        .filter(Boolean) ?? [];
    const windows = rawParts.flatMap((value) => splitLongCandidate(value)).filter((value) => value.length >= 20);
    for (let index = 0; index < rawParts.length; index += 1) {
      let combined = rawParts[index] ?? "";
      for (let offset = 1; offset < 3 && index + offset < rawParts.length; offset += 1) {
        combined += rawParts[index + offset] ?? "";
        if (combined.length <= 500) windows.push(combined);
      }
    }
    return windows.filter((value) => value.length >= 20);
  });
  const values = [
    ...new Set([...sentences, ...paragraphs.filter((value) => value.length >= 20 && value.length <= 400)]),
  ];
  return values.map((text) => ({
    text,
    position: transcript.indexOf(text) / Math.max(1, transcript.length),
  }));
}

function similarity(left: string, right: string): number {
  const a = normalize(left);
  const b = normalize(right);
  const queryTokens = meaningfulTokens(left);
  const weightedTotal = queryTokens.reduce((sum, token) => sum + token.length ** 2, 0);
  const tokenCoverage =
    queryTokens.reduce((sum, token) => sum + (right.includes(token) ? token.length ** 2 : 0), 0) /
    Math.max(1, weightedTotal);
  const aBigrams = grams(a, 2);
  const bBigrams = grams(b, 2);
  let overlap = 0;
  for (const token of aBigrams) if (bBigrams.has(token)) overlap += 1;
  const dice = (2 * overlap) / Math.max(1, aBigrams.size + bBigrams.size);
  return tokenCoverage * 2 + dice * 0.25;
}

function meaningfulTokens(value: string): string[] {
  return [...segmenter.segment(value)]
    .filter((part) => part.isWordLike && part.segment.length >= 2 && !stopwords.has(part.segment))
    .map((part) => part.segment);
}

function splitLongCandidate(value: string): string[] {
  if (value.length <= 400) return [value];
  const clauses = value.match(/[^，,：:]+[，,：:]?/g)?.map((item) => item.trim()).filter(Boolean) ?? [];
  const windows: string[] = [];
  for (let index = 0; index < clauses.length; index += 1) {
    let current = "";
    for (let offset = 0; offset < 3 && index + offset < clauses.length; offset += 1) {
      const next = `${current}${clauses[index + offset]}`;
      if (next.length > 400) break;
      current = next;
      if (current.length >= 20) windows.push(current);
    }
  }
  return windows;
}

function normalize(value: string): string {
  return value.replace(/[\s，。！？、；：“”‘’（）《》—…,.!?;:'"()[\]-]/g, "").normalize("NFKC");
}

function grams(value: string, size: number): Set<string> {
  const result = new Set<string>();
  for (let index = 0; index <= value.length - size; index += 1) {
    result.add(value.slice(index, index + size));
  }
  return result;
}

function parseQuoted(value: string, field: string): string {
  if (!value.trim().startsWith('"')) return value.trim();
  try {
    const parsed = JSON.parse(value) as unknown;
    if (typeof parsed !== "string") throw new Error("not string");
    return parsed;
  } catch {
    throw new Error(`${field} must be a JSON string`);
  }
}
