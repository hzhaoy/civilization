import fs from "node:fs";
import path from "node:path";

import { buildWikiData } from "./wiki-data.ts";
import { compoundSynthesisEnd, compoundSynthesisStart } from "./wiki-compounding.ts";
import { entityDefinitions, episodeTopics } from "./wiki-taxonomy.ts";

const rootDir = path.resolve(import.meta.dir, "..");
const wikiDir = path.join(rootDir, "knowledge/wiki");
const data = buildWikiData(rootDir);
const preferredEvidenceYears = new Map<string, readonly number[]>([
  ["themes/制度演化.md", [1002, 1024, 1043, 1069, 1071, 1091, 1116]],
  ["themes/权力交接.md", [1023, 1033, 1065, 1085, 1094, 1100, 1109]],
  ["themes/文明碰撞.md", [1005, 1007, 1027, 1038, 1054, 1095, 1115, 1116]],
  ["themes/人物命运.md", [1015, 1043, 1067, 1079, 1082, 1097, 1101, 1110]],
  ["topics/皇权与政治合法性.md", [1008, 1023, 1033, 1065, 1094, 1098, 1109]],
  ["topics/官僚制度与选官.md", [1002, 1016, 1018, 1046, 1057, 1070, 1110]],
  ["topics/财政货币与商业.md", [1024, 1026, 1061, 1069, 1072, 1103, 1111]],
  ["topics/改革、党争与政治沟通.md", [1043, 1069, 1070, 1071, 1074, 1087, 1102]],
  ["topics/战争、边防与外交.md", [1005, 1030, 1040, 1075, 1081, 1115, 1116]],
  ["topics/辽宋夏金多国秩序.md", [1005, 1007, 1027, 1038, 1053, 1115, 1116]],
  ["topics/城市、交通与国家工程.md", [1004, 1009, 1048, 1078, 1091, 1114]],
  ["topics/法律、司法与社会治理.md", [1062, 1068, 1073, 1079]],
  ["topics/宗教、礼仪与政治象征.md", [1009, 1050, 1054, 1088, 1095, 1098, 1107]],
  ["topics/文学、艺术与知识传播.md", [1041, 1059, 1060, 1067, 1106, 1112, 1113]],
  ["topics/家族、婚姻与社会流动.md", [1025, 1031, 1033, 1049, 1065, 1094]],
  ["topics/欧亚文明与跨区域交流.md", [1006, 1024, 1047, 1054, 1095]],
  ["overview.md", [1000, 1005, 1024, 1043, 1069, 1079, 1095, 1115, 1116]],
  [
    "synthesis.md",
    [1005, 1007, 1008, 1024, 1026, 1043, 1050, 1054, 1069, 1071, 1072, 1091, 1095, 1098, 1103, 1110, 1111, 1112, 1115, 1116],
  ],
]);
const claimEvidenceOverrides = new Map<string, readonly number[]>([
  ["文明的韧性", [1043, 1071, 1116]],
  ["制度的成败", [1043, 1069, 1071]],
  ["合法性不是", [1008, 1098, 1110]],
  ["国家与市场", [1024, 1026, 1103, 1111]],
  ["多元治理", [1007, 1115, 1116]],
  ["组织规模", [1115, 1116]],
  ["文学、史书", [1091, 1110, 1112]],
  ["当前知识库", [1000, 1115, 1116]],
  ["制度线连接", [1002, 1024, 1069]],
  ["权力线连接", [1000, 1023, 1110]],
  ["文明线把", [1005, 1095, 1115]],
  ["人物线把", [1043, 1079, 1097, 1101]],
]);
const targets: { filePath: string; years: number[] }[] = [];

for (const theme of data.overview.themes) {
  targets.push({
    filePath: path.join(wikiDir, "themes", `${theme.name}.md`),
    years: data.episodes.filter((episode) => episode.themes.includes(theme.name)).map(({ year }) => year),
  });
}
for (const topic of data.overview.topics) {
  targets.push({
    filePath: path.join(wikiDir, "topics", `${topic.name}.md`),
    years: data.episodes.filter((episode) => episodeTopics(episode).includes(topic.name)).map(({ year }) => year),
  });
}
for (const entity of entityDefinitions) {
  const field = {
    人物: "people",
    地点: "places",
    制度: "institutions",
    事件: "events",
  }[entity.type] as "people" | "places" | "institutions" | "events";
  targets.push({
    filePath: path.join(wikiDir, "entities", `${entity.name}.md`),
    years: data.episodes.filter((episode) => episode[field].includes(entity.name)).map(({ year }) => year),
  });
}
for (const fileName of ["overview.md", "synthesis.md"]) {
  targets.push({ filePath: path.join(wikiDir, fileName), years: data.episodes.map(({ year }) => year) });
}

const episodesByYear = new Map(data.episodes.map((episode) => [episode.year, episode]));
let updated = 0;
for (const { filePath, years } of targets) {
  const relativePath = path.relative(wikiDir, filePath);
  const evidenceCandidates = preferredEvidenceYears.get(relativePath) ?? years;
  const markdown = fs.readFileSync(filePath, "utf8");
  const start = markdown.indexOf(compoundSynthesisStart);
  const end = markdown.indexOf(compoundSynthesisEnd);
  if (start < 0 || end < start) throw new Error(`${path.relative(rootDir, filePath)}: missing compound block`);
  const bodyStart = start + compoundSynthesisStart.length;
  const body = markdown.slice(bodyStart, end).trim();
  const claimLines = body
    .split("\n")
    .filter((line) => !line.includes("COMPOUND-UPDATED-THROUGH"))
    .filter((line) => !/^- 依据单集：/.test(line.trim()));
  const rewritten = claimLines.map((line) => {
    if (!line.includes("[^episodes]") || line.trim() === "") return line;
    const claim = line
      .replace(/\s*\[\^episodes\]\s*$/, "")
      .replace(/（依据：(?:\[\[\d{4}\]\](?:、)?)+）\s*$/, "")
      .replace(/^-\s*/, "");
    const evidenceYears =
      [...claimEvidenceOverrides].find(([prefix]) => claim.includes(prefix))?.[1] ??
      rankYears(claim, evidenceCandidates)
        .slice(0, Math.min(3, evidenceCandidates.length))
        .sort((a, b) => a - b);
    const prefix = line.trimStart().startsWith("- ") ? "- " : "";
    return `${prefix}${claim}（依据：${evidenceYears.map((year) => `[[${year}]]`).join("、")}） [^episodes]`;
  });
  const latest = Math.max(...years);
  const nextBody = [`<!-- COMPOUND-UPDATED-THROUGH:${latest} -->`, ...rewritten].join("\n").trimEnd();
  const next = `${markdown.slice(0, bodyStart)}\n${nextBody}\n${markdown.slice(end)}`;
  if (next !== markdown) {
    fs.writeFileSync(filePath, next);
    updated += 1;
  }
}

console.log(`inline synthesis evidence current: ${updated} composite pages updated`);

function rankYears(claim: string, years: readonly number[]): number[] {
  return [...years]
    .map((year) => {
      const episode = episodesByYear.get(year);
      if (!episode) throw new Error(`missing episode ${year}`);
      const haystack = [
        episode.title,
        episode.coreQuestion,
        episode.thesis,
        episode.worldContext,
        episode.chinaContext,
        ...episode.argumentSteps.flatMap((step) => [step.label, step.detail]),
        ...episode.people,
        ...episode.places,
        ...episode.institutions,
        ...episode.events,
      ].join("");
      return { year, score: similarity(claim, haystack) };
    })
    .sort((a, b) => b.score - a.score || b.year - a.year)
    .map(({ year }) => year);
}

function similarity(left: string, right: string): number {
  const a = grams(normalize(left), 2);
  const b = grams(normalize(right), 2);
  let overlap = 0;
  for (const token of a) if (b.has(token)) overlap += 1;
  return overlap / Math.max(1, a.size);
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
