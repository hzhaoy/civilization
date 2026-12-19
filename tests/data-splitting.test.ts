import { afterAll, describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { graphPageData } from "../data/graph-page-data.ts";
import { readerData } from "../data/reader-data.ts";
import { catalog, loadEpisode, searchCatalog } from "../src/library.ts";
import { volumes } from "../data/catalog.ts";
import { wikiData } from "../data/wiki-data.ts";
import { renderReaderModules } from "../scripts/wiki-data.ts";

const rootDir = path.resolve(import.meta.dir, "..");
const buildDir = fs.mkdtempSync(path.join(os.tmpdir(), "civilization-data-split-"));

afterAll(() => fs.rmSync(buildDir, { recursive: true, force: true }));

describe("browser data splitting", () => {
  test("keeps generated reader and graph modules equivalent to the complete data contract", () => {
    expect(readerData.program).toEqual(wikiData.program);
    expect([...readerData.episodes] as unknown).toEqual(
      wikiData.episodes.map(
        ({ wikiPath: _wikiPath, sections: _sections, sourceUrls: { raw: _raw, ...sourceUrls }, argumentSteps, ...episode }) => ({
          ...episode, sourceUrls,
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

  test("reconstructs every episode from the heading and one decade of public details", async () => {
    const years = catalog.map((episode) => episode.year);
    expect(catalog.every((episode) => !("worldContext" in episode))).toBeTrue();
    expect(Object.keys(volumes).map(Number)).toEqual([...new Set(years.map((year) => year - year % 10))]);
    const [first, ...rest] = years;
    const request = loadEpisode(first!);
    expect(loadEpisode(first!)).toBe(request);
    expect([await request, ...await Promise.all(rest.map(loadEpisode))]).toEqual([...readerData.episodes]);
    await expect(loadEpisode(9999)).rejects.toThrow("Unknown episode");
    expect(searchCatalog({ theme: "全部", searchTerm: "１１３５" })).toEqual(
      catalog.filter(({ year }) => year === 1135),
    );
    expect((await searchCatalog({ theme: "全部", searchTerm: "王荆公" })).map((episode) => episode.year)).toContain(1069);
  });

  test("a decade boundary creates one new volume and leaves previous volumes untouched", () => {
    const before = renderReaderModules(readerData);
    const episode = readerData.episodes.at(-1)!;
    const year = episode.year - episode.year % 10 + 10;
    const after = renderReaderModules({
      ...readerData, episodes: [...readerData.episodes, { ...episode, year }],
    });
    expect(after.size).toBe(before.size + 1);
    const file = "volumes/" + year + ".ts";
    expect(after.has("data/" + file)).toBeTrue();
    expect(after.get("data/catalog.ts")).toContain('() => import("./' + file + '")');
    expect(after.get("data/reader-data.ts")).toContain('from "./' + file + '"');
    for (const [path, body] of before) {
      if (path.startsWith("data/volumes/")) expect(after.get(path)).toBe(body);
    }
  });

  test("uses split generated modules from all four browser entry points", () => {
    const readerSource = fs.readFileSync(path.join(rootDir, "src/main.ts"), "utf8");
    const graphSource = fs.readFileSync(path.join(rootDir, "src/graph-page.ts"), "utf8");

    for (const file of ["main.ts", "graph-page.ts", "journey/app.js", "journey/atlas.js", "library.ts"]) {
      const source = fs.readFileSync(path.join(rootDir, "src", file), "utf8");
      expect(source).not.toMatch(/data\/(?:reader-data|wiki-data)\.ts/);
    }
    expect(readerSource).toContain('import("../data/graph-page-data.ts")');
    expect(readerSource).not.toContain('from "../data/wiki-data.ts"');
    expect(readerSource).toContain("new IntersectionObserver");
    expect(readerSource).toContain('!("IntersectionObserver" in window)');

    expect(graphSource).toContain('from "../data/graph-page-data.ts"');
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
      "data/catalog.ts",
      "data/reader-context.ts",
      "data/volumes/[0-9][0-9][0-9][0-9].ts",
      "data/search/terms-[0-9]*.ts",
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
    expect(verify).toContain("bun run test:browser");
    expect(publish).toContain("bun run test:browser");
    expect(publish!.indexOf("bun run test:browser")).toBeLessThan(publish!.indexOf("git add"));
    expect(verify).not.toContain("secrets.");
    const pages = fs.readFileSync(path.join(rootDir, ".github/workflows/pages.yml"), "utf8");
    for (const file of [verify, workflow, pages]) {
      const uses = file.match(/uses: [^\n]+/g) ?? [];
      expect(uses.length).toBeGreaterThan(1);
      for (const use of uses) {
        if (use !== "uses: ./.github/workflows/pages.yml") expect(use).toMatch(/@[0-9a-f]{40}\b/);
      }
    }
  });

  test("keeps reader and graph payloads in separate production artifacts", async () => {
    // Exercise the same production bundler as CI in a fresh process, so Bun's
    // test module cache cannot influence resolution of assets and lazy chunks.
    const build = Bun.spawnSync([
      process.execPath, "build", "./index.html", "./graph.html", "./atlas.html", "./journey.html",
      "--target", "browser", "--production", "--splitting", "--outdir", buildDir,
    ], { cwd: rootDir });
    if (build.exitCode) throw new Error(build.stderr.toString());
    const contents = fs.readdirSync(buildDir).filter((name) => name.endsWith(".js")).map((name) => ({
      name, text: fs.readFileSync(path.join(buildDir, name), "utf8"),
    }));
    const readerHtml = await Bun.file(path.join(buildDir, "index.html")).text();
    const graphHtml = await Bun.file(path.join(buildDir, "graph.html")).text();
    const readerEntryName = readerHtml.match(/<script[^>]+src="\.\/(.+?\.js)"/)?.[1];
    const graphEntryName = graphHtml.match(/<script[^>]+src="\.\/(.+?\.js)"/)?.[1];
    const readerEntry = contents.find((output) => output.name === readerEntryName);
    const graphEntry = contents.find((output) => output.name === graphEntryName);
    const graphPayload = contents.find((output) => output.text.includes("related_episode"));

    expect(readerEntry).toBeDefined();
    expect(graphEntry).toBeDefined();
    for (const entry of Object.keys(volumes)) {
      const chunk = contents.find((out) => out.name.startsWith(entry + "-"));
      expect(chunk?.text).toContain("worldContext");
      expect(chunk?.name).not.toBe(readerEntryName);
      expect(chunk?.name).not.toBe(graphEntryName);
      expect(chunk?.text).not.toContain("related_episode");
      expect(chunk?.text).not.toContain("evidenceQuote");
      expect(chunk?.text).not.toContain("evidenceHash");
    }
    const indices = contents.filter((file) => /^terms-\d+-/.test(file.name));
    expect(indices).toHaveLength(16);
    for (const file of indices) {
      expect(file.text).not.toContain("worldContext");
      expect(file.text).not.toContain("related_episode");
      expect(file.name).not.toBe(readerEntryName);
    }
    for (const file of contents) {
      expect(file.text).not.toContain("knowledge/raw/");
      expect(file.text).not.toContain("evidenceHash");
    }
    expect(readerEntry?.text).not.toContain("worldContext:");
    expect(readerEntry?.text).not.toContain("related_episode");
    expect(graphEntry?.text).not.toContain("worldContext");
    expect(graphPayload).toBeDefined();
    expect(graphPayload?.name).not.toBe(readerEntry?.name);
  });
});
