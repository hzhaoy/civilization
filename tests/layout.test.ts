import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

import { wikiData } from "../data/wiki-data.ts";
import { selectInitialEpisode } from "../src/main.ts";

const styles = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
const graphStyles = readFileSync(new URL("../graph.css", import.meta.url), "utf8");
const landing = readFileSync(new URL("../src/landing.css", import.meta.url), "utf8");
const desktopStyles = [styles, landing].map((css) => css.split("@media")[0]).join("\n");
const indexHtml = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const graphHtml = readFileSync(new URL("../graph.html", import.meta.url), "utf8");
const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
  scripts: Record<string, string>;
};

test("uses chronology as the primary museum-editorial navigation", () => {
  expect(indexHtml).toContain('href="#program-timeline">编年</a>');
  expect(indexHtml).toContain('href="#themes">主题</a>');
  expect(indexHtml).toContain('href="./graph">知识图谱</a>');
  expect(indexHtml).toContain('class="editorial-year"');
  expect(indexHtml).toContain('id="program-year-axis"');
  expect(indexHtml).not.toContain('class="reading-entry-grid"');
  expect(indexHtml).not.toContain('class="year-panel"');
});

test("keeps global overview copy in the landing area rather than the episode reader", () => {
  const landingStart = indexHtml.indexOf('class="program-landing"');
  const readerStart = indexHtml.indexOf('class="reader-shell"');
  const overviewDescription = indexHtml.indexOf('id="overview-description"');
  const programStats = indexHtml.indexOf('id="program-stats"');

  expect(landingStart).toBeGreaterThan(-1);
  expect(readerStart).toBeGreaterThan(landingStart);
  expect(overviewDescription).toBeGreaterThan(landingStart);
  expect(overviewDescription).toBeLessThan(readerStart);
  expect(programStats).toBeGreaterThan(landingStart);
  expect(programStats).toBeLessThan(readerStart);
  expect(indexHtml).not.toContain('class="overview-hero"');
  expect(indexHtml).not.toContain('id="overview-metrics"');
});

test("uses the light museum palette rather than the previous dark player shell", () => {
  expect(styles).toMatch(/--paper:\s*#f3eee2/);
  expect(styles).toMatch(/--ink:\s*#25231f/);
  expect(styles).toMatch(/--cinnabar:\s*#a33a2b/);
  expect(styles).toMatch(/--muted:\s*#746b5f/);
  expect(indexHtml).not.toContain('class="program-player"');
});

test("initializes the reader and hero to the same latest episode", () => {
  const latestEpisode = wikiData.episodes.at(-1);
  if (!latestEpisode) throw new Error("Expected at least one episode");
  expect(selectInitialEpisode(wikiData.episodes)).toBe(latestEpisode);
});

test("restores a valid requested year and falls back to the latest episode", () => {
  const latestEpisode = wikiData.episodes.at(-1);
  if (!latestEpisode) throw new Error("Expected at least one episode");
  expect(selectInitialEpisode(wikiData.episodes, "1069").year).toBe(1069);
  expect(selectInitialEpisode(wikiData.episodes, "9999")).toBe(latestEpisode);
});

test("does not keep obsolete museum-shell style contracts", () => {
  expect(styles).not.toMatch(/--jade\s*:/);
  expect(styles).not.toMatch(/--blue\s*:/);
  expect(styles).not.toMatch(/\.header-action\b/);
  expect(indexHtml).not.toContain("header-action");
});

test("keeps the reader focused on graph and episode detail", () => {
  const readerStart = indexHtml.indexOf('class="reader-shell"');
  const focusStart = indexHtml.indexOf('class="reader-focus"', readerStart);
  const detailStart = indexHtml.indexOf('id="episode-detail"', focusStart);
  const graphStart = indexHtml.indexOf('id="episode-graph"', focusStart);
  const overviewStart = indexHtml.indexOf('class="overview-panel knowledge-explorer"', readerStart);

  expect(readerStart).toBeGreaterThan(-1);
  expect(focusStart).toBeGreaterThan(readerStart);
  expect(detailStart).toBeGreaterThan(focusStart);
  expect(graphStart).toBeGreaterThan(detailStart);
  expect(overviewStart).toBeGreaterThan(graphStart);
  expect(styles).not.toMatch(/\.year-panel,\s*\.episode-detail\s*\{\s*position:\s*sticky/);
  expect(styles).not.toMatch(/\.year-panel\s*\{/);
  expect(styles).toMatch(/\.reader-focus\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1\.3fr\)\s*minmax\(360px,\s*0\.7fr\)/s);
  expect(styles).toMatch(/\.reader-companion\s*\{[^}]*position:\s*sticky/s);
  expect(styles).toMatch(/@media\s*\(max-width:\s*960px\)\s*\{[\s\S]*?\.reader-focus\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/s);
});

test("keeps the reading columns bounded and lets knowledge exploration span the page", () => {
  expect(desktopStyles).toMatch(/\.reader-shell\s*>\s*\*\s*\{\s*min-width:\s*0/);
  expect(desktopStyles).toMatch(/\.reader-focus\s*>\s*\*\s*\{\s*min-width:\s*0/);
  expect(desktopStyles).toMatch(/\.program-timeline\s*\{[^}]*min-width:\s*0/s);
  expect(desktopStyles).toMatch(/\.program-year-axis\s*\{[^}]*max-width:\s*100%/s);
  expect(desktopStyles).toMatch(
    /\.overview-panel\s*\{[^}]*grid-template-columns:\s*repeat\(12,\s*minmax\(0,\s*1fr\)\)/s,
  );
  expect(desktopStyles).toMatch(/\.knowledge-paths,[\s\S]*?grid-column:\s*1\s*\/\s*-1/);
  expect(desktopStyles).toMatch(
    /\.overview-section\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/s,
  );
  expect(desktopStyles).toMatch(/\.entity-directory\s*\{[^}]*repeat\(4,\s*minmax\(0,\s*1fr\)\)/s);
  expect(desktopStyles).toMatch(/\.entity-directory-item span\s*\{[^}]*text-overflow:\s*ellipsis/s);
});

test("keeps maintenance logs out of the reader-facing page", () => {
  expect(indexHtml).not.toContain('id="log-section"');
  expect(indexHtml).not.toContain('id="log-list"');
  expect(styles).not.toMatch(/\.knowledge-updates\b/);
});

test("provides a dedicated semantic graph page", () => {
  expect(graphHtml).toContain('id="graph-search"');
  expect(graphHtml).toContain('id="graph-canvas"');
  expect(graphHtml).toContain('id="graph-detail"');
  expect(graphHtml).toContain('id="graph-type-filters"');
  expect(graphHtml).toContain('src="./src/graph-page.ts"');
});

test("builds both static HTML entry points", () => {
  expect(packageJson.scripts.build).toContain("./index.html ./graph.html");
  expect(packageJson.scripts.build).toContain("cp dist/graph.html dist/graph");
});

test("keeps dev and production graph routes aligned", () => {
  expect(packageJson.scripts.dev).toContain("./index.html ./graph.html");
  expect(indexHtml).toContain('href="./graph"');
  expect(indexHtml).not.toContain('href="./graph.html"');
  expect(graphHtml).toContain('href="./graph"');
});

test("supports reduced motion and a single-column global graph", () => {
  expect(`${styles}\n${graphStyles}`).toMatch(/prefers-reduced-motion:\s*reduce/);
  expect(graphStyles).toMatch(/\.graph-shell\s*\{[^}]*minmax\(0,\s*1fr\)/s);
  expect(graphStyles).toMatch(/@media\s*\(max-width:\s*980px\)/);
  expect(graphStyles).toMatch(/grid-template-columns:\s*1fr/);
  expect(graphHtml).toContain('aria-controls="graph-filters"');
  expect(graphStyles).toMatch(/\.graph-controls:not\(\.is-open\) #graph-filters\s*\{[^}]*display:\s*none/);
  expect(graphStyles).toMatch(/\.graph-equivalent-list\s+\.knowledge-node-theme\s*\{[^}]*min-height:\s*80px/s);
});

test("renders graph positions in a responsive force-directed stage", () => {
  expect(styles).toMatch(/\.relation-graph,\s*#graph-canvas\s*\{[^}]*overflow:\s*hidden/s);
  expect(styles).toMatch(/\.relation-canvas\s*\{[^}]*width:\s*100%/s);
  expect(styles).toMatch(/\.relation-canvas\s*\{[^}]*height:\s*min\(70vh,\s*720px\)/s);
  expect(graphStyles).toMatch(/#graph-canvas\s*\{[^}]*height:\s*min\(74vh,\s*760px\)/s);
  expect(graphStyles).toMatch(/#graph-canvas\s+\.graph-equivalent-list\s*\{[^}]*display:\s*none/s);
  expect(styles).toMatch(/\.knowledge-node\s*\{[^}]*width:\s*82px[^}]*height:\s*82px/s);
  expect(styles).toMatch(/\.knowledge-node\.is-active\s*\{[^}]*width:\s*118px[^}]*height:\s*118px/s);
  expect(styles).toMatch(/\.knowledge-node-theme\s*\{[^}]*width:\s*104px[^}]*height:\s*104px/s);
  expect(styles).toMatch(/\.knowledge-node\.is-dragging\s*\{[^}]*cursor:\s*grabbing/s);
  expect(styles).toMatch(/\.knowledge-node\.is-user-pinned::after/s);
  expect(styles).toMatch(/\[data-draggable-graph\]\.is-node-dragging\s*\{[^}]*cursor:\s*grabbing/s);
  expect(styles).toMatch(/\[data-draggable-graph\]\.is-settling line/s);
});

test("renders local episode relationships as a readable radial map", () => {
  expect(styles).toMatch(/\.local-radial-map\s*\{[^}]*display:\s*grid/s);
  expect(styles).toMatch(/\.local-radial-field\s*\{[^}]*position:\s*relative/s);
  expect(styles).toMatch(/\.local-radial-field\s*\{[^}]*height:\s*min\(66vh,\s*620px\)/s);
  expect(styles).toMatch(/\.local-radial-edges line\s*\{[^}]*stroke:\s*rgba\(83,\s*68,\s*48,\s*0\.3\)/s);
  expect(styles).toMatch(/\.local-radial-node\s*\{[^}]*border-radius:\s*999px/s);
  expect(styles).toMatch(/\.local-radial-node\.local-focus-node\s*\{[^}]*width:\s*112px[^}]*height:\s*112px/s);
});
