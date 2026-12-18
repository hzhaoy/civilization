import { afterAll, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { graphPageData } from "../data/graph-page-data.ts";
import { readerData } from "../data/reader-data.ts";
import { wikiData } from "../data/wiki-data.ts";

const rootDir = path.resolve(import.meta.dir, "..");
const buildDir = fs.mkdtempSync(path.join(os.tmpdir(), "civilization-data-split-"));

afterAll(() => fs.rmSync(buildDir, { recursive: true, force: true }));

describe("browser data splitting", () => {
  test("keeps generated reader and graph modules equivalent to the complete data contract", () => {
    expect(readerData.program).toEqual(wikiData.program);
    expect([...readerData.episodes] as unknown).toEqual(
      wikiData.episodes.map(
        ({ wikiPath: _wikiPath, sections: _sections, argumentSteps, ...episode }) => ({
          ...episode,
          argumentSteps: argumentSteps.map(({ label, detail }) => ({ label, detail })),
        }),
      ),
    );
    expect(readerData.episodes.every((episode) => !("sections" in episode))).toBeTrue();
    expect(
      readerData.episodes.every((episode) =>
        episode.argumentSteps.every((step) => !("evidenceQuote" in step) && !("evidenceHash" in step)),
      ),
    ).toBeTrue();
    expect(readerData.themes).toEqual(wikiData.overview.themes);
    expect(readerData.topics).toEqual(wikiData.overview.topics);
    expect(readerData.entities).toEqual(wikiData.overview.entities);
    expect(readerData.log).toEqual(wikiData.overview.log);
    expect("graph" in readerData).toBeFalse();

    expect(graphPageData.graph).toEqual(wikiData.overview.graph);
    expect(graphPageData.themes).toEqual(wikiData.overview.themes);
    expect(Number(graphPageData.yearBounds.first)).toBe(Number(wikiData.episodes[0]?.year));
    expect(Number(graphPageData.yearBounds.last)).toBe(Number(wikiData.episodes.at(-1)?.year));
    expect("episodes" in graphPageData).toBeFalse();
  });

  test("uses split generated modules from both browser entry points", () => {
    const readerSource = fs.readFileSync(path.join(rootDir, "src/main.ts"), "utf8");
    const graphSource = fs.readFileSync(path.join(rootDir, "src/graph-page.ts"), "utf8");

    expect(readerSource).toContain('import { readerData } from "../data/reader-data.ts"');
    expect(readerSource).toContain('import("../data/graph-page-data.ts")');
    expect(readerSource).not.toContain('from "../data/wiki-data.ts"');
    expect(readerSource).toContain("new IntersectionObserver");
    expect(readerSource).toContain('!("IntersectionObserver" in window)');

    expect(graphSource).toContain('import { graphPageData } from "../data/graph-page-data.ts"');
    expect(graphSource).not.toContain('from "../data/wiki-data.ts"');
  });

  test("commits every generated data module during scheduled updates", () => {
    const workflow = fs.readFileSync(
      path.join(rootDir, ".github/workflows/update-latest-episode.yml"),
      "utf8",
    );

    for (const generatedPath of [
      "data/wiki-data.ts",
      "data/reader-data.ts",
      "data/graph-page-data.ts",
    ]) {
      expect(workflow).toContain(generatedPath);
    }

    expect(workflow).toContain("OPENAI_API_KEY: ${{ secrets.OPENAI_API_KEY }}");
    expect(workflow).toContain("OPENAI_MODEL: ${{ vars.OPENAI_MODEL }}");
    expect(workflow).toContain("GEMINI_API_KEY: ${{ secrets.GEMINI_API_KEY }}");
    expect(workflow).toContain("WIKI_MODEL_PROVIDER: ${{ vars.WIKI_MODEL_PROVIDER || 'auto' }}");
    expect(workflow).toContain("git diff --cached --quiet");
    expect(workflow).toContain("git push origin HEAD:main");
    const [publish, preview] = workflow.split("\n  preview:");
    expect(preview).toContain("github.ref == 'refs/heads/main'");
    expect(preview).toContain("git status --porcelain");
    expect(preview).not.toContain("git push");
    expect(preview).not.toContain("contents: write");
    const stages = ["sync:episodes", "refine:wiki", "sync:wiki-nav", "build:data", "check &&", "check:health:online"];
    let position = 0;
    for (const stage of stages) {
      const next = publish!.indexOf("bun run " + stage);
      expect(next).toBeGreaterThan(position);
      position = next;
    }
    expect(workflow).toContain('- cron: "0 4 * * 3"');
    expect(workflow).toContain('- cron: "0 8 * * 3"');
    expect(workflow).not.toContain('- cron: "0 17 * * 2"');

    const packageJson = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(packageJson.scripts["update:latest"]).toBe("bun scripts/update-latest.ts");
    const verify = fs.readFileSync(path.join(rootDir, ".github/workflows/check.yml"), "utf8");
    expect(verify).toContain("pull_request:");
    expect(verify).toContain("contents: read");
    expect(verify).toContain("bun run check");
    expect(verify).not.toContain("secrets.");
    for (const file of [verify, workflow]) {
      const uses = file.match(/uses: [^\n]+/g) ?? [];
      expect(uses.length).toBeGreaterThan(1);
      for (const use of uses) expect(use).toMatch(/@[0-9a-f]{40}\b/);
    }
  });

  test("keeps reader and graph payloads in separate production artifacts", async () => {
    const result = await Bun.build({
      entrypoints: [path.join(rootDir, "index.html"), path.join(rootDir, "graph.html")],
      outdir: buildDir,
      target: "browser",
      splitting: true,
      minify: true,
    });

    expect(result.success).toBeTrue();
    const javaScript = result.outputs.filter((output) => output.path.endsWith(".js"));
    const contents = await Promise.all(
      javaScript.map(async (output) => ({
        name: path.basename(output.path),
        kind: output.kind,
        text: await output.text(),
      })),
    );
    const readerHtml = await Bun.file(path.join(buildDir, "index.html")).text();
    const graphHtml = await Bun.file(path.join(buildDir, "graph.html")).text();
    const readerEntryName = readerHtml.match(/<script[^>]+src="\.\/(.+?\.js)"/)?.[1];
    const graphEntryName = graphHtml.match(/<script[^>]+src="\.\/(.+?\.js)"/)?.[1];
    const readerEntry = contents.find((output) => output.kind === "entry-point" && output.name === readerEntryName);
    const graphEntry = contents.find((output) => output.kind === "entry-point" && output.name === graphEntryName);
    const graphPayload = contents.find((output) => output.text.includes("related_episode"));

    expect(readerEntry).toBeDefined();
    expect(graphEntry).toBeDefined();
    expect(readerEntry?.text).toContain("worldContext");
    expect(readerEntry?.text).not.toContain("related_episode");
    expect(graphEntry?.text).not.toContain("worldContext");
    expect(graphPayload).toBeDefined();
    expect(graphPayload?.name).not.toBe(readerEntry?.name);
  });
});
