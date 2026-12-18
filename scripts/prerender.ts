import { catalog } from "../data/catalog.ts";
import { readerContext } from "../data/reader-context.ts";
import { heroContent, landingOptions, milestoneYears, programSpecials } from "../src/landing.ts";

// Keep the latest public cover readable while JS loads. Article details,
// full-text indexes and graph payloads remain on demand.
const path = import.meta.dir + "/../dist/index.html";
const latest = catalog.at(-1)!;
const options = landingOptions(catalog, readerContext.themes);
const sections = new Map([
  ["program-screen-content", heroContent(latest, latest.year)],
  ["hero-mini-timeline", milestoneYears(catalog, latest.year)],
  ["program-stats", options.stats],
  ["episode-theme-filter", options.themes],
  ["episode-decade", options.decades],
  ["program-specials", programSpecials(readerContext.specials, catalog)],
]);
const rewrite = new HTMLRewriter();
const rendered = new Set<string>();
for (const [id, markup] of sections) {
  rewrite.on("#" + id, {
    element(element) {
      if (id === "program-screen-content") element.setAttribute("data-year", String(latest.year));
      element.setInnerContent(markup, { html: true });
      rendered.add(id);
    },
  });
}
const html = await rewrite.transform(new Response(Bun.file(path))).text();
if (rendered.size !== sections.size) throw new Error("Missing static cover or program guides");
await Bun.write(path, html);
