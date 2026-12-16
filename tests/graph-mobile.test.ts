import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const graphHtml = readFileSync(new URL("../graph.html", import.meta.url), "utf8");
const graphStyles = readFileSync(new URL("../graph.css", import.meta.url), "utf8");
const graphPageSource = readFileSync(new URL("../src/graph-page.ts", import.meta.url), "utf8");

test("uses the equivalent node list instead of the dense canvas on phones", () => {
  expect(graphHtml).toContain('id="graph-mobile-list-intro"');
  expect(graphHtml).toContain('aria-describedby="graph-mobile-list-intro"');

  const phoneRules = graphStyles.slice(graphStyles.indexOf("@media (max-width: 760px)"));
  expect(phoneRules).toMatch(/#graph-canvas\s+\.relation-canvas\s*\{[^}]*display:\s*none/s);
  expect(phoneRules).toMatch(
    /#graph-canvas\s+\.graph-equivalent-list\s*\{[^}]*display:\s*grid/s,
  );
  expect(phoneRules).toMatch(/#graph-canvas\s*\{[^}]*height:\s*auto[^}]*overflow:\s*visible/s);
  expect(phoneRules).toMatch(/\.graph-page\s+#graph-canvas\s*\{[^}]*overflow:\s*visible/s);
  expect(phoneRules).toMatch(
    /#graph-canvas\s+\.graph-equivalent-list\s+\.knowledge-node[^}]*\{[^}]*width:\s*100%[^}]*height:\s*auto/s,
  );
});

test("keeps the graph canvas as the desktop default", () => {
  const desktopRules = graphStyles.slice(0, graphStyles.indexOf("@media (max-width: 980px)"));
  expect(desktopRules).toMatch(/#graph-canvas\s+\.relation-canvas\s*\{[^}]*width:\s*100%/s);
  expect(desktopRules).toMatch(
    /#graph-canvas\s+\.graph-equivalent-list\s*\{[^}]*display:\s*none/s,
  );
});

test("derives year input boundaries from the current episode data", () => {
  expect(graphHtml).not.toMatch(/id="graph-year-(?:from|to)"[^>]+(?:min|max)="\d+"/);
  expect(graphPageSource).toContain("graphPageData.yearBounds.first");
  expect(graphPageSource).toContain("graphPageData.yearBounds.last");
  expect(graphPageSource).toContain("input.min = String(graphPageData.yearBounds.first)");
  expect(graphPageSource).toContain("input.max = String(graphPageData.yearBounds.last)");
});
