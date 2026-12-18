import { afterEach, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { archiveTransaction } from "../scripts/archive-transaction.ts";
import { commitFiles } from "../scripts/commit-files.ts";
import type { Download } from "../scripts/course-catalog.ts";
import { parseOfficialRawEpisode } from "../scripts/episode-sync.ts";
import { refineCandidate } from "../scripts/refine-wiki.ts";
import { syncEpisodes } from "../scripts/sync-episodes.ts";
import { updateLatest } from "../scripts/update-latest.ts";
import { buildCompoundingContext } from "../scripts/wiki-compounding.ts";
import { buildWikiData } from "../scripts/wiki-data.ts";
import { entityRegistry } from "../scripts/wiki-taxonomy.ts";
import { toGeminiRequest } from "../scripts/wiki-gemini.ts";

const project = path.resolve(import.meta.dir, "..");
const scratch: string[] = [];
function copyArchive() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "civilization-test-"));
  scratch.push(root);
  for (const dir of ["knowledge", "data"]) fs.cpSync(path.join(project, dir), path.join(root, dir), { recursive: true });
  return root;
}
afterEach(() => {
  for (const dir of scratch.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

test("all targets are prepared before installation, then restored on a failure mid-rename", () => {
  const root = copyArchive();
  const first = path.join(root, "knowledge/wiki/index.md");
  const original = fs.readFileSync(first, "utf8");
  const second = path.join(root, "new.md");
  const third = path.join(root, "last.md");
  expect(commitFiles([[first, original]])).toBe(0);
  expect(() => commitFiles([[first, "rewrite"], [first, "duplicate"]])).toThrow("Duplicate");
  expect(() => commitFiles([[first, "overwrite"], [second, "added"], [third, "fail"]], (source, target) => {
    if (target === third) throw new Error("disk error");
    fs.renameSync(source, target);
  })).toThrow("disk error");
  expect(fs.readFileSync(first, "utf8")).toBe(original);
  expect(fs.existsSync(second)).toBeFalse();
  expect(fs.existsSync(third)).toBeFalse();
  expect(fs.readdirSync(root, { recursive: true }).some((file) => /\.(tmp|bak)$/.test(String(file)))).toBeFalse();
});

test("rejects overwriting original transcripts and preserves edits made while a model runs", async () => {
  const root = copyArchive();
  const transcript = "knowledge/raw/episodes/1000.md";
  const log = "knowledge/wiki/log.md";
  const original = fs.readFileSync(path.join(root, transcript), "utf8");
  await expect(archiveTransaction(root, async (stage) => {
    fs.writeFileSync(path.join(stage, transcript), "damaged");
  })).rejects.toThrow("Protected original");
  await expect(archiveTransaction(root, async (stage) => {
    fs.writeFileSync(path.join(stage, log), "model output");
    fs.writeFileSync(path.join(root, log), "user edit");
  })).rejects.toThrow("changed during update");
  expect(fs.readFileSync(path.join(root, transcript), "utf8")).toBe(original);
  expect(fs.readFileSync(path.join(root, log), "utf8")).toBe("user edit");
});

// Replay a known transcript and its real evidence as a fictitious next release.
// Run the real compilers and semantic gates in a disposable copy. No live API calls.
const data = buildWikiData(project);
const template = data.episodes.find(({ year }) => year === 1135)!;
const next = data.episodes.at(-1)!.year + 1;
const raw = parseOfficialRawEpisode(fs.readFileSync(path.join(project, "knowledge/raw/episodes/1135.md"), "utf8"));
const env = { WIKI_MODEL_PROVIDER: "gemini", GEMINI_API_KEY: "mock-only" };
function source(newCount: number, failLast = false): Download {
  const entries = [
    ...data.episodes.map((e) => ({ ...e, title: `公元${e.year}年：${e.title}`, sourceUrl: e.sourceUrls.officialCourse! })),
    ...data.specials,
    ...Array.from({ length: newCount }, (_, i) => ({
      ...template, title: `公元${next + i}年：测试单集`, sourceUrl: "https://example.test?id=test" + (next + i),
    })),
  ].map((e, i) => ({
    title: e.title, order_num: i + 1, id: i + 1,
    enid: new URL(e.sourceUrl).searchParams.get("id"),
    publish_time: Date.parse(e.publishDate + "T00:00:00+08:00") / 1000,
    audio: { duration: e.duration.split(":").reduce((n, part) => n * 60 + Number(part), 0) },
  }));
  return async (url, init) => {
    if (init?.method === "POST") {
      const { max_id } = JSON.parse(String(init.body));
      return JSON.stringify({ ptype: 24, pid: 13, class_id: 892, article_list: entries.slice(max_id, max_id + 20) });
    }
    if (!url.includes("?id=test")) throw new Error("Unexpected download of a protected episode");
    if (failLast && url.endsWith("test" + (next + newCount - 1))) throw new Error("last download failed");
    const state = { packetInfo: { enid: new URL(url).searchParams.get("id") }, articleInfo: { content: JSON.stringify([{ text: raw.transcript }]) } };
    return `<script>window.__INITIAL_STATE__=${JSON.stringify(state)};</script>`;
  };
}

function simulatedOutput(year: number) {
  const previous = buildCompoundingContext(project);
  const patch = {
    summary: { text: template.summary, relatedYears: [year] },
    insights: [{ text: template.thesis, relatedYears: [year] }],
  };
  const targeted = (target: string) => ({ ...patch, target });
  const issue = (title: string) => ({ title, detail: template.thesis, relatedYears: [year] });
  const { coreQuestion, summary, thesis, chinaContext, worldContext, primaryTopic, reviewPrompts } = template;
  return {
    episode: {
      coreQuestion, summary, thesis, chinaContext, worldContext, primaryTopic, reviewPrompts,
      argumentSteps: template.argumentSteps.map(({ label, detail, evidenceQuote }) => ({ label, detail, evidenceQuote })),
      people: ["赵佶"], places: ["汴梁"], institutions: ["科举"], events: ["靖康之变"],
      themes: ["人物命运"], secondaryTopics: [], relatedYears: [1100],
    },
    themePatches: [targeted("人物命运")], topicPatches: [targeted(primaryTopic)],
    entityPatches: ["宋徽宗", "开封", "科举", "靖康之变"].map(targeted),
    overviewPatch: patch, synthesisPatch: patch,
    contradictions: previous.existingContradictionTitles.map(issue),
    openQuestions: previous.existingOpenQuestionTitles.map(issue),
  };
}

test("a later download or second model failure leaves no raw, log, wiki or generated residue", async () => {
  const root = copyArchive();
  const log = path.join(root, "knowledge/wiki/log.md");
  const original = fs.readFileSync(log, "utf8");
  await expect(syncEpisodes(root, source(5, true))).rejects.toThrow("last download failed");
  let calls = 0;
  await expect(updateLatest(root, {
    get: source(2), env,
    generate: async () => {
      if (calls++) throw new Error("second model failed");
      return { output: simulatedOutput(next), usage: {} };
    },
  })).rejects.toThrow("second model failed");
  expect(calls).toBe(2);
  expect(fs.readFileSync(log, "utf8")).toBe(original);
  for (const area of ["raw", "wiki"]) expect(fs.existsSync(path.join(root, "knowledge", area, "episodes", next + ".md"))).toBeFalse();
  expect(fs.readFileSync(path.join(root, "data/wiki-data.ts"), "utf8")).toBe(fs.readFileSync(path.join(project, "data/wiki-data.ts"), "utf8"));
}, 20_000);

test("preview is read-only, a new release publishes with navigation, a repeat has zero writes and no model", async () => {
  const root = copyArchive();
  const generate = async () => ({ output: simulatedOutput(next), usage: {} });
  const log = path.join(root, "knowledge/wiki/log.md");
  const original = fs.readFileSync(log, "utf8");
  const file = path.join(root, "knowledge/wiki/episodes/1135.md");
  const saved = fs.readFileSync(file, "utf8");
  await refineCandidate(root, { env, previewYear: 1135, generate: async () => ({ output: simulatedOutput(1135), usage: {} }) });
  expect(fs.readFileSync(file, "utf8")).toBe(saved);
  expect(fs.readFileSync(log, "utf8")).toBe(original);
  expect(await updateLatest(root, { get: source(1), env, generate })).toBeGreaterThan(10);
  expect(buildWikiData(root).episodes.at(-1)?.year).toBe(next);
  expect(fs.readFileSync(path.join(root, "knowledge/wiki/episodes/1100.md"), "utf8")).toContain(`[[${next}]]`);
  expect(fs.readFileSync(path.join(root, "data/catalog.ts"), "utf8")).toContain("测试单集");
  const volume = path.join(root, "data/volumes", (next - next % 10) + ".ts");
  expect(fs.readFileSync(volume, "utf8")).toContain(`"${next}":`);
  expect(fs.readFileSync(volume, "utf8")).not.toContain("evidenceQuote");
  expect(fs.readFileSync(path.join(root, "data/graph-page-data.ts"), "utf8")).toContain("episode:" + next);
  expect(await updateLatest(root, { get: source(1), env: {} })).toBe(0);
}, 30_000);

test("a fourth occurrence creates an evidence-backed page once, and the next release updates it", async () => {
  const root = copyArchive();
  const person = "测试人物甲";
  const years = [next, next + 1, next + 2, next + 3];
  const indexFile = path.join(root, "knowledge/wiki/entity-promotions.json");
  const pageFile = path.join(root, "knowledge/wiki/entities", person + ".md");
  const before = fs.readFileSync(indexFile, "utf8");
  const summary = "测试人物经历朝廷议和与军队调动的数次转折。";
  const lens = "比较承诺、军令和实际兵力怎样影响不同阶段的选择。";
  let pageCalls = 0;
  let chapterCalls = 0;
  let invalid = true;
  async function generate(request: Record<string, unknown>) {
    if (JSON.stringify(request.text).includes("civilization_entity_pages")) {
      pageCalls++;
      expect(request.store).toBeFalse();
      const converted = toGeminiRequest(request);
      expect(JSON.stringify(converted.contents)).toContain(person);
      const sources = JSON.parse((request as { input: { content: string }[] }).input[1]!.content);
      expect(sources).toHaveLength(1);
      expect(sources[0].sources.map((entry: { year: number }) => entry.year)).toEqual(years);
      return { output: { pages: [{
        target: person, summary, lens,
        synthesis: {
          summary: { text: summary + lens, relatedYears: years },
          insights: [{ text: lens, relatedYears: [invalid ? 1000 : next] }],
        },
      }] }, usage: {} };
    }
    const year = next + chapterCalls++;
    const output = simulatedOutput(year);
    output.episode.people.push(person);
    if (year === next + 4) {
      expect(JSON.stringify(request.input)).toContain(person);
      output.entityPatches.push({ ...output.entityPatches[0]!, target: person });
    }
    return { output, usage: {} };
  }

  await expect(updateLatest(root, { get: source(4), env, generate })).rejects.toThrow(/1000/);
  expect(fs.readFileSync(indexFile, "utf8")).toBe(before);
  expect(fs.existsSync(pageFile)).toBeFalse();
  expect(fs.existsSync(path.join(root, "knowledge/raw/episodes", next + ".md"))).toBeFalse();
  invalid = false;
  chapterCalls = 0;
  expect(await updateLatest(root, { get: source(4), env, generate })).toBeGreaterThan(10);
  expect(entityRegistry(root).additions.at(-1)).toMatchObject({ name: person, summary, lens });
  const entry = buildWikiData(root).overview.entities.find((e) => e.name === person);
  expect(entry).toMatchObject({ years, summary, lens, type: "人物", wikiPath: "knowledge/wiki/entities/" + person + ".md" });
  expect(fs.readFileSync(pageFile, "utf8")).toContain(summary + lens);
  expect(fs.readFileSync(path.join(root, "knowledge/wiki/compounding-ledger.md"), "utf8")).toContain(person);
  expect(await updateLatest(root, { get: source(5), env, generate })).toBeGreaterThan(10);
  expect(fs.readFileSync(pageFile, "utf8")).toContain("COMPOUND-UPDATED-THROUGH:" + (next + 4));
  expect(pageCalls).toBe(2);
  expect(chapterCalls).toBe(5);
  expect(await updateLatest(root, { get: source(5), env: {} })).toBe(0);
}, 60_000);
