import fs from "node:fs";
import path from "node:path";

import { commitFiles } from "./commit-files.ts";
import {
  buildGraphPageData,
  buildReaderData,
  buildWikiData,
  renderGraphPageDataModule,
  renderReaderDataModule,
  renderWikiDataModule,
} from "./wiki-data.ts";

const rootDir = path.resolve(import.meta.dir, "..");
const wikiData = buildWikiData(rootDir);
const outputs = new Map([
  ["data/wiki-data.ts", renderWikiDataModule(wikiData)],
  ["data/reader-data.ts", renderReaderDataModule(buildReaderData(wikiData))],
  ["data/graph-page-data.ts", renderGraphPageDataModule(buildGraphPageData(wikiData))],
]);

if (process.argv.includes("--check")) {
  for (const [relativeOutPath, output] of outputs) {
    const outPath = path.join(rootDir, relativeOutPath);
    if (!fs.existsSync(outPath)) {
      throw new Error(`${relativeOutPath} does not exist; run bun run build:data`);
    }

    if (fs.readFileSync(outPath, "utf8") !== output) {
      throw new Error(`${relativeOutPath} is stale; run bun run build:data`);
    }
  }

  console.log("wiki data is current");
} else {
  const written = commitFiles([...outputs].map(([name, output]) => [path.join(rootDir, name), output]));
  console.log(`wiki data: ${written} changed file(s)`);
}
