import fs from "node:fs";
import path from "node:path";

import { archiveTransaction, validateArchive } from "./archive-transaction.ts";
import { commitFiles } from "./commit-files.ts";
import { parseOfficialRawEpisode } from "./episode-sync.ts";
import { buildCompoundingContext, citationScopes, renderCompoundingOutputs } from "./wiki-compounding.ts";
import { buildWikiData } from "./wiki-data.ts";
import { preparePromotions, previewPromotion } from "./entity-promotions.ts";
import { requestWikiOutput, wikiProvider } from "./wiki-provider.ts";
import {
  buildCompoundingRefinementRequest,
  renderRefinedWikiEpisode,
  validateCompoundingRefinement,
  type WikiRefinement,
} from "./wiki-refinement.ts";

export interface RefinementOptions {
  previewYear?: number;
  previewEntity?: string;
  env?: Parameters<typeof wikiProvider>[0];
  generate?: typeof requestWikiOutput;
}

// Only a preview may target the checkout directly. Publication uses a private archive copy.
export async function refineCandidate(rootDir: string, options: RefinementOptions = {}): Promise<number> {
  const { previewYear, env = process.env, generate = requestWikiOutput } = options;
  const startedAt = Date.now();
  const wikiDir = path.join(rootDir, "knowledge/wiki");
  const rawDir = path.join(rootDir, "knowledge/raw/episodes");
  const wiki = buildWikiData(rootDir);
  const existing = new Map(wiki.episodes.map((episode) => [episode.year, episode]));
  const episodes = fs.readdirSync(rawDir)
    .filter((name) => /^\d{4}\.md$/.test(name))
    .sort()
    .map((file) => {
      const raw = parseOfficialRawEpisode(fs.readFileSync(path.join(rawDir, file), "utf8"));
      if (file !== raw.year + ".md") throw new Error(`Mismatched transcript year in ${file}`);
      return raw;
    });
  const transcripts = new Map(episodes.map(({ year, transcript }) => [year, transcript]));
  if (options.previewEntity !== undefined) {
    if (previewYear !== undefined) throw new Error("Select either an entity or a year for preview");
    await previewPromotion(rootDir, options.previewEntity, wiki.episodes, transcripts, wikiProvider(env), generate);
    return 0;
  }
  const selected = episodes.filter(({ year }) =>
    previewYear === undefined ? !existing.has(year) : year === previewYear,
  );
  if (previewYear !== undefined && selected.length !== 1) {
    throw new Error(`Preview year ${previewYear} must have a usable raw transcript`);
  }
  if (!selected.length) {
    console.log("wiki refinement is current; every official raw episode has a published wiki page");
    return 0;
  }

  const config = wikiProvider(env);
  const { model, provider } = config;
  const publishable = new Set([...existing.keys(), ...selected.map(({ year }) => year)]);
  const catalog = episodes.filter(({ year }) => publishable.has(year)).map(({ year, title }) => ({
    year, title, themes: existing.get(year)?.themes ?? [],
  }));
  const outputs = new Map<string, string>();
  const indexed: (WikiRefinement & { year: number; title: string })[] = [...wiki.episodes];
  for (const episode of selected) {
    console.log(`refining wiki episode ${episode.year} with ${model}`);
    const current = buildCompoundingContext(rootDir, outputs);
    const context = { ...current, citationScopes: citationScopes(indexed, current.registered) };
    const request = buildCompoundingRefinementRequest(episode, episode.transcript, catalog, model, context);
    const result = await generate(request, config);
    if (previewYear !== undefined && provider === "gemini") {
      console.log(`Gemini usage: ${JSON.stringify(result.usage)}`);
    }
    const refinement = validateCompoundingRefinement(
      result.output, episode.year, publishable, episode.transcript, context,
    );
    outputs.set(
      path.join(wikiDir, "episodes", episode.year + ".md"),
      renderRefinedWikiEpisode(episode, refinement.episode),
    );
    for (const output of renderCompoundingOutputs(rootDir, refinement, outputs)) {
      outputs.set(output.filePath, output.markdown);
    }
    if (previewYear !== undefined) {
      const elapsed = Math.round((Date.now() - startedAt) / 1000);
      console.log(`Preview ${previewYear} validated with ${provider}/${model} in ${elapsed} s; no Wiki files written.`);
      for (const file of outputs.keys()) console.log(`Validated: ${path.relative(rootDir, file)}`);
      return 0;
    }
    indexed.push({ year: episode.year, title: episode.title, ...refinement.episode });
  }
  const additions = await preparePromotions(
    rootDir, indexed, transcripts, config, generate,
  );
  for (const [file, content] of additions) outputs.set(file, content);
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai" }).format(new Date());
  const logFile = path.join(wikiDir, "log.md");
  const log = fs.readFileSync(logFile, "utf8");
  const entry = [
    `## [${date}] llm-wiki | 精编公元${selected.map(({ year }) => year).join("、")}年新增单集`,
    "",
    `- 使用 ${provider === "gemini" ? "Gemini API" : "OpenAI Responses API"} 模型 \`${model}\` 对照官方文稿生成单集知识页。`,
    "- 同步相关主题、专题、核心实体、全局概览、跨集综合与问题登记表。",
    ...(additions.size ? [`- 为达到四集门槛的 ${additions.size - 1} 个实体建立专页，逐条核对引文范围。`] : []),
    "- 已校验五步论证、逐字证据、引文年份、页面覆盖与导航。",
    "",
  ].join("\n");
  if (!log.includes("\n\n")) throw new Error("Expected a wiki log heading");
  outputs.set(logFile, log.replace("\n\n", () => `\n\n${entry}\n`));
  commitFiles(outputs);
  return selected.length;
}

if (import.meta.main) {
  const root = path.resolve(import.meta.dir, "..");
  const args = process.argv.slice(2);
  if (args.length === 2 && args[0] === "--preview-entity" && args[1]?.trim()) {
    await refineCandidate(root, { previewEntity: args[1].trim() });
  } else if (args.length) {
    if (args.length !== 2 || args[0] !== "--preview-year" || !/^\d{4}$/.test(args[1] ?? "")) {
      throw new Error("Usage: bun run refine:wiki [--preview-year YYYY | --preview-entity NAME]");
    }
    await refineCandidate(root, { previewYear: Number(args[1]) });
  } else {
    const changed = await archiveTransaction(root, async (stage) => {
      if (await refineCandidate(stage)) await validateArchive(stage);
    });
    console.log(`Wiki refinement published ${changed} changed file(s)`);
  }
}
