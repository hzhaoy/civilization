import fs from "node:fs";
import path from "node:path";

import { articleUrl, compareTranscripts, fetchCatalog, fetchTranscript, verifyCatalog } from "./course-catalog.ts";
import { comparePodcastYears, fetchPodcastYears } from "./podcast.ts";
import { parseOfficialRawEpisode } from "./episode-sync.ts";
import { buildWikiData } from "./wiki-data.ts";
import { compoundSynthesisEnd, compoundSynthesisStart } from "./wiki-compounding.ts";
import { hashEvidence } from "./wiki-refinement.ts";
import {
  generatedRelatedBacklinksEnd,
  generatedRelatedBacklinksStart,
} from "./wiki-navigation.ts";
import {
  entityDefinitions,
  entityPromotionMinEpisodes,
  episodeTopics,
} from "./wiki-taxonomy.ts";

const rootDir = path.resolve(import.meta.dir, "..");
const wikiDir = path.join(rootDir, "knowledge/wiki");
const data = buildWikiData(rootDir);
const errors: string[] = [];
const warnings: string[] = [];
const rawByYear = new Map(
  fs
    .readdirSync(path.join(rootDir, "knowledge/raw/episodes"))
    .filter((fileName) => /^\d{4}\.md$/.test(fileName))
    .map((fileName) => {
      const raw = parseOfficialRawEpisode(
        fs.readFileSync(path.join(rootDir, "knowledge/raw/episodes", fileName), "utf8"),
      );
      return [raw.year, raw] as const;
    }),
);

checkEvidence();
checkEntityPromotion();
checkTopicBalance();
checkFreshness();
checkOrphans();
checkReciprocalLinks();
checkEntityNameDrift();
checkQueryPages();
if (process.argv.includes("--online")) await checkOnlineSources();

if (warnings.length > 0) {
  console.warn(`wiki health warnings (${warnings.length}):\n- ${warnings.join("\n- ")}`);
}
if (errors.length > 0) {
  throw new Error(`wiki health check failed:\n- ${errors.join("\n- ")}`);
}
console.log(
  `wiki health passed: ${data.episodes.length} episodes, ${entityDefinitions.length} promoted entities, ${warnings.length} advisory warnings`,
);

function checkEvidence(): void {
  for (const episode of data.episodes) {
    const raw = rawByYear.get(episode.year);
    if (!raw) continue;
    for (const [index, step] of episode.argumentSteps.entries()) {
      const label = `${episode.year} argumentSteps[${index}]`;
      if (!normalize(raw.transcript).includes(normalize(step.evidenceQuote))) {
        errors.push(`${label}: evidenceQuote is not an exact normalized substring of the official transcript`);
      }
      if (step.evidenceHash !== hashEvidence(step.evidenceQuote)) {
        errors.push(`${label}: evidenceHash does not match evidenceQuote`);
      }
    }
  }
}

function checkEntityPromotion(): void {
  const registered = new Set(entityDefinitions.map((entity) => `${entity.type}:${entity.name}`));
  for (const entity of data.overview.entities) {
    if (entity.years.length >= entityPromotionMinEpisodes && !registered.has(`${entity.type}:${entity.name}`)) {
      errors.push(`${entity.type}:${entity.name}: ${entity.years.length} episodes but no promoted entity page`);
    }
  }
}

function checkTopicBalance(): void {
  const saturated = data.episodes.filter((episode) => episode.secondaryTopics.length === 2).length;
  const average =
    data.episodes.reduce((sum, episode) => sum + episodeTopics(episode).length, 0) /
    data.episodes.length;
  if (saturated / data.episodes.length > 0.25) errors.push(`topic saturation is ${saturated}/${data.episodes.length}`);
  if (average > 2.25) errors.push(`average topic count ${average.toFixed(2)} exceeds 2.25`);
  for (const topic of data.overview.topics) {
    const share = topic.primaryYears.length / data.episodes.length;
    if (share > 0.3) warnings.push(`${topic.name}: primary-topic share ${(share * 100).toFixed(1)}% may be imbalanced`);
    if (topic.primaryYears.length < 2) warnings.push(`${topic.name}: fewer than two primary episodes`);
  }
}

function checkFreshness(): void {
  const targets: { relativePath: string; years: readonly number[] }[] = [
    ...data.overview.themes.map((theme) => ({
      relativePath: `themes/${theme.name}.md`,
      years: data.episodes.filter((episode) => episode.themes.includes(theme.name)).map(({ year }) => year),
    })),
    ...data.overview.topics.map((topic) => ({
      relativePath: `topics/${topic.name}.md`,
      years: topic.linkedYears,
    })),
    ...entityDefinitions.map((entity) => {
      const indexed = data.overview.entities.find(
        (candidate) => candidate.type === entity.type && candidate.name === entity.name,
      );
      return { relativePath: `entities/${entity.name}.md`, years: indexed?.years ?? [] };
    }),
    { relativePath: "overview.md", years: data.episodes.map(({ year }) => year) },
    { relativePath: "synthesis.md", years: data.episodes.map(({ year }) => year) },
  ];
  for (const target of targets) {
    const markdown = fs.readFileSync(path.join(wikiDir, target.relativePath), "utf8");
    const block = compoundBlock(markdown);
    const marker = Number(block.match(/COMPOUND-UPDATED-THROUGH:(\d{4})/)?.[1]);
    const expected = Math.max(...target.years);
    if (marker !== expected) {
      errors.push(`${target.relativePath}: updated-through is ${marker || "missing"}, expected ${expected}`);
    }
    for (const line of block.split("\n")) {
      if (!line.includes("[^episodes]")) continue;
      const years = [...line.matchAll(/\[\[(\d{4})\]\]/g)].map((match) => Number(match[1]));
      if (years.length === 0) errors.push(`${target.relativePath}: synthesis claim lacks inline exact years`);
      for (const year of years) {
        if (!target.years.includes(year)) errors.push(`${target.relativePath}: claim cites out-of-scope ${year}`);
      }
    }
  }
}

function checkOrphans(): void {
  const files = markdownFiles(wikiDir);
  const stems = new Map<string, Set<string>>();
  for (const filePath of files) {
    const relativeStem = path.relative(wikiDir, filePath).replace(/\.md$/, "");
    for (const key of [relativeStem, path.basename(relativeStem)]) {
      const values = stems.get(key) ?? new Set<string>();
      values.add(relativeStem);
      stems.set(key, values);
    }
  }
  const inbound = new Map(files.map((filePath) => [path.relative(wikiDir, filePath).replace(/\.md$/, ""), 0]));
  for (const filePath of files) {
    const markdown = fs.readFileSync(filePath, "utf8");
    for (const match of markdown.matchAll(/\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]/g)) {
      const target = match[1]?.trim();
      if (!target) continue;
      const matches = stems.get(target);
      if (matches?.size === 1) {
        const resolved = [...matches][0]!;
        inbound.set(resolved, (inbound.get(resolved) ?? 0) + 1);
      }
    }
  }
  const excluded = new Set(["index", "log"]);
  for (const [stem, count] of inbound) {
    if (count === 0 && !excluded.has(stem)) errors.push(`${stem}.md: orphan wiki page with no inbound link`);
  }
}

function checkReciprocalLinks(): void {
  for (const episode of data.episodes) {
    const expected = data.episodes
      .filter((candidate) => candidate.relatedYears.includes(episode.year))
      .map(({ year }) => year)
      .toSorted((a, b) => a - b);
    const markdown = fs.readFileSync(path.join(wikiDir, "episodes", `${episode.year}.md`), "utf8");
    const start = markdown.indexOf(generatedRelatedBacklinksStart);
    const end = markdown.indexOf(generatedRelatedBacklinksEnd);
    if (start < 0 || end < start) {
      errors.push(`${episode.year}: missing generated reciprocal relation block`);
      continue;
    }
    const actual = [...markdown.slice(start, end).matchAll(/\[\[(\d{4})\]\]/g)]
      .map((match) => Number(match[1]))
      .toSorted((a, b) => a - b);
    if (actual.join(",") !== expected.join(",")) {
      errors.push(`${episode.year}: reciprocal backlinks differ from incoming relations`);
    }
  }
}

function checkEntityNameDrift(): void {
  const aliasKeys = new Set(
    entityDefinitions.flatMap((entity) =>
      [entity.name, ...entity.aliases].map((name) => `${entity.type}:${normalizeName(name)}`),
    ),
  );
  const candidates = data.overview.entities.filter((entity) => entity.years.length >= 2);
  const drift: string[] = [];
  for (let left = 0; left < candidates.length; left += 1) {
    for (let right = left + 1; right < candidates.length; right += 1) {
      const a = candidates[left]!;
      const b = candidates[right]!;
      if (a.type !== b.type) continue;
      const x = normalizeName(a.name);
      const y = normalizeName(b.name);
      if (aliasKeys.has(`${a.type}:${x}`) && aliasKeys.has(`${b.type}:${y}`)) continue;
      if (new Set([x, y]).size === 2 && [x, y].toSorted().join("/") === "募兵制/府兵制") continue;
      if (/(?:宗|帝|后|王)$/.test(x) && /(?:宗|帝|后|王)$/.test(y)) continue;
      if (Math.min(x.length, y.length) >= 3 && editDistance(x, y) <= 1) {
        drift.push(`${a.type}:${a.name}/${b.name}`);
      }
    }
  }
  if (drift.length > 0) warnings.push(`possible near-synonym entity drift: ${drift.slice(0, 12).join("、")}`);
}

function checkQueryPages(): void {
  for (const directory of ["comparisons", "syntheses"]) {
    const directoryPath = path.join(wikiDir, directory);
    for (const fileName of fs.readdirSync(directoryPath).filter((name) => name.endsWith(".md") && name !== "index.md")) {
      const relativePath = `${directory}/${fileName}`;
      const markdown = fs.readFileSync(path.join(directoryPath, fileName), "utf8");
      if (!/^question: ".+"$/m.test(markdown)) errors.push(`${relativePath}: missing originating query`);
      for (const line of markdown.split("\n")) {
        if (!line.includes("[^episodes]") || line.startsWith("[^episodes]:")) continue;
        const years = [...line.matchAll(/\[\[(\d{4})\]\]/g)].map((match) => Number(match[1]));
        if (years.length === 0) errors.push(`${relativePath}: claim lacks inline exact years`);
        for (const year of years) if (!rawByYear.has(year)) errors.push(`${relativePath}: cites missing year ${year}`);
      }
    }
  }
}

async function checkOnlineSources(): Promise<void> {
  const catalog = await fetchCatalog();
  const published = new Set(data.episodes.map(({ year }) => year));
  verifyCatalog(catalog, rawByYear, published, data.specials);
  console.log(`Dedao: ${catalog.episodes.length} episodes and ${catalog.specials.length} non-year entries match local metadata`);

  const { source, years } = await fetchPodcastYears();
  const { behind, gaps } = comparePodcastYears(years, published);
  console.log(`${source}: ${years.size} distinct years (${Math.min(...years)}-${Math.max(...years)})`);
  if (behind) warnings.push(`${source} is behind the course. Podcast publication may lag.`);
  if (gaps.length) warnings.push(`${source} has internal gaps: ${gaps.join(", ")}`);

  if (!process.argv.includes("--transcripts")) return;
  // Optional deep audit. Never overwrite the historical transcript on editorial changes.
  const stack = [
    ...catalog.episodes.map((entry) => ({ entry, id: String(entry.year), text: rawByYear.get(entry.year)!.transcript })),
    ...catalog.specials.map((entry) => {
      const { slug } = data.specials.find(({ sourceUrl }) => sourceUrl === articleUrl(entry.enid))!;
      const doc = fs.readFileSync(path.join(rootDir, "knowledge/raw/specials", slug + ".md"), "utf8");
      return { entry, id: slug, text: doc.split("# Transcript\n")[1]! };
    }),
  ];
  let matched = 0;
  const sponsorship: string[] = [];
  for (const { entry, id, text } of stack) {
    try {
      const current = (await fetchTranscript(entry)).join("\n\n");
      const difference = compareTranscripts(current, text);
      if (difference === "sponsorship") sponsorship.push(id);
      else if (difference === "changed") errors.push(`${id}: official transcript changed`);
      else matched++;
    } catch (error) {
      errors.push(`${id}: ${error instanceof Error ? error.message : "failed to fetch transcript"}`);
    }
    const verified = matched + sponsorship.length;
    if (verified && verified % 20 === 0) console.log(`Verified ${verified} transcripts`);
  }
  console.log(`Official normalized transcript hashes matched: ${matched}/${stack.length}`);
  if (sponsorship.length) console.log(`Only a sponsorship line added (${sponsorship.length}): ${sponsorship.join(", ")}`);
}

function compoundBlock(markdown: string): string {
  const start = markdown.indexOf(compoundSynthesisStart);
  const end = markdown.indexOf(compoundSynthesisEnd);
  if (start < 0 || end < start) return "";
  return markdown.slice(start + compoundSynthesisStart.length, end);
}

function markdownFiles(directory: string): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(directory, entry.name);
    return entry.isDirectory() ? markdownFiles(fullPath) : entry.name.endsWith(".md") ? [fullPath] : [];
  });
}

function normalize(value: string): string {
  return value.replace(/\s+/g, "").normalize("NFKC");
}

function normalizeName(value: string): string {
  return value.normalize("NFKC").replace(/[\s·・]/g, "");
}

function editDistance(left: string, right: string): number {
  const row = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i += 1) {
    let previous = row[0]!;
    row[0] = i;
    for (let j = 1; j <= right.length; j += 1) {
      const old = row[j]!;
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, previous + (left[i - 1] === right[j - 1] ? 0 : 1));
      previous = old;
    }
  }
  return row[right.length]!;
}
