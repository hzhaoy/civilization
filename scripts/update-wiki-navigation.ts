import fs from "node:fs";
import path from "node:path";

import { buildWikiData } from "./wiki-data.ts";
import {
  defaultThemeSummaries,
  renderEntityPage,
  renderEpisodeRelationBacklinks,
  renderCompoundingLedger,
  renderThemePage,
  renderTopicPage,
  renderWikiIndex,
} from "./wiki-navigation.ts";
import { renderWikiQueryCollectionIndex } from "./wiki-query.ts";
import { entityDefinitions, topicDefinitions } from "./wiki-taxonomy.ts";

const rootDir = path.resolve(import.meta.dir, "..");
const wikiDir = path.join(rootDir, "knowledge/wiki");
const themesDir = path.join(wikiDir, "themes");
const topicsDir = path.join(wikiDir, "topics");
const entitiesDir = path.join(wikiDir, "entities");
const episodesDir = path.join(wikiDir, "episodes");
const comparisonsDir = path.join(wikiDir, "comparisons");
const synthesesDir = path.join(wikiDir, "syntheses");
const checkOnly = process.argv.includes("--check");

if (!checkOnly) {
  fs.mkdirSync(topicsDir, { recursive: true });
  fs.mkdirSync(entitiesDir, { recursive: true });
  fs.mkdirSync(comparisonsDir, { recursive: true });
  fs.mkdirSync(synthesesDir, { recursive: true });
}

const data = buildWikiData(rootDir);
const outputs = new Map<string, string>();
outputs.set(
  path.join(wikiDir, "index.md"),
  renderWikiIndex(data.episodes, defaultThemeSummaries, topicDefinitions, entityDefinitions, data.specials),
);
outputs.set(
  path.join(wikiDir, "compounding-ledger.md"),
  renderCompoundingLedger(data.episodes, entityDefinitions),
);
outputs.set(
  path.join(comparisonsDir, "index.md"),
  renderWikiQueryCollectionIndex("comparison", readQueryPages(comparisonsDir)),
);
outputs.set(
  path.join(synthesesDir, "index.md"),
  renderWikiQueryCollectionIndex("synthesis", readQueryPages(synthesesDir)),
);

for (const [name, summary] of Object.entries(defaultThemeSummaries)) {
  const filePath = path.join(themesDir, `${name}.md`);
  outputs.set(filePath, renderThemePage(name, summary, data.episodes, readIfExists(filePath)));
}

for (const topic of topicDefinitions) {
  const filePath = path.join(topicsDir, `${topic.name}.md`);
  outputs.set(filePath, renderTopicPage(topic, data.episodes, readIfExists(filePath)));
}

for (const entity of entityDefinitions) {
  const filePath = path.join(entitiesDir, `${entity.name}.md`);
  outputs.set(filePath, renderEntityPage(entity, data.episodes, readIfExists(filePath)));
}

for (const episode of data.episodes) {
  const filePath = path.join(episodesDir, `${episode.year}.md`);
  outputs.set(filePath, renderEpisodeRelationBacklinks(episode, data.episodes, fs.readFileSync(filePath, "utf8")));
}

let updatedCount = 0;
for (const [filePath, content] of outputs) {
  if (checkOnly) {
    if (!fs.existsSync(filePath) || fs.readFileSync(filePath, "utf8") !== content) {
      throw new Error(`${path.relative(rootDir, filePath)} is stale; run bun run sync:wiki-nav`);
    }
  } else {
    if (!fs.existsSync(filePath) || fs.readFileSync(filePath, "utf8") !== content) {
      fs.writeFileSync(filePath, content);
      updatedCount += 1;
    }
  }
}

console.log(
  checkOnly || updatedCount === 0
    ? "wiki navigation is current"
    : `updated ${updatedCount} wiki navigation files for ${data.episodes.length} episodes, ${topicDefinitions.length} topics, and ${entityDefinitions.length} promoted entities`,
);

function readIfExists(filePath: string): string | undefined {
  return fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf8") : undefined;
}

function readQueryPages(
  directory: string,
): { title: string; slug: string; question?: string }[] {
  if (!fs.existsSync(directory)) return [];
  return fs
    .readdirSync(directory)
    .filter((fileName) => fileName.endsWith(".md") && fileName !== "index.md")
    .map((fileName) => {
      const markdown = fs.readFileSync(path.join(directory, fileName), "utf8");
      const question = markdown.match(/^question: "(.+)"$/m)?.[1];
      return {
        title: markdown.match(/^# (.+)$/m)?.[1] ?? path.basename(fileName, ".md"),
        slug: path.basename(fileName, ".md"),
        ...(question ? { question } : {}),
      };
    });
}
