import assert from "node:assert/strict";
import type { Browser } from "playwright-core";
import { readerData } from "../data/reader-data.ts";

// Run in an isolated profile. This deliberately visits every chapter without
// making any model calls, touching the publisher, or polluting a real bookshelf.
export async function checkArchiveLinks(browser: Browser, origin: string) {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 }, reducedMotion: "reduce", locale: "zh-CN",
  });
  const failures: string[] = [];
  page.on("pageerror", (error) => failures.push(error.message));
  page.on("response", (response) => {
    if (response.status() >= 400) failures.push(response.status() + " " + response.url());
  });
  const expected = readerData.episodes.map(({ year, title, sourceUrls, argumentSteps }) => ({
    year, title, source: sourceUrls.officialCourse!, steps: argumentSteps.length,
  }));
  try {
    for (const route of ["", "graph", "journey", "atlas#local/1115", "atlas#argument/1115/3"]) {
      await page.goto(origin + "/" + route);
      const checked = await page.evaluate(async ({ route, expected }) => {
        const required = <T extends HTMLElement = HTMLElement>(selector: string) => {
          const element = document.querySelector<T>(selector);
          if (!element) throw new Error(location.href + " missing " + selector);
          return element;
        };
        const waitUntil = async (valid: () => boolean, year: number) => {
          const deadline = performance.now() + 6000;
          while (!valid()) {
            if (performance.now() > deadline) throw new Error(route + " failed to load " + year + " at " + location.href);
            await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
          }
        };
        const input = (selector: string, year: number, event = "input") => {
          const element = required<HTMLInputElement | HTMLSelectElement>(selector);
          element.value = String(year);
          element.dispatchEvent(new Event(event, { bubbles: true }));
        };
        const link = (selector: string, expected: string) => {
          const actual = required<HTMLAnchorElement>(selector).href;
          if (actual !== new URL(expected, location.href).href) throw new Error(actual + " should link to " + expected);
        };
        for (const { year, title, source, steps } of expected) {
          if (!route) {
            input("#episode-search", year);
            required('[data-hero-year="' + year + '"]').click();
            await waitUntil(() => Boolean(document.querySelector("#episode-argument")) &&
              required("#episode-detail h2").textContent!.includes(String(year)), year);
            link("#episode-detail .content-basis a", source);
            link("#atlas-link", "./atlas#local/" + year);
            if (document.querySelectorAll("#episode-argument li").length !== steps) throw new Error("Article steps " + year);
          } else if (route === "graph") {
            input("#graph-year-from", year);
            input("#graph-year-to", year);
            required('[data-graph-node="episode:' + year + '"]');
          } else if (route === "journey") {
            location.hash = "read/" + year;
            await waitUntil(() => document.querySelector("#main h1")?.textContent === title, year);
            link("#body a.inline", source);
            link(".mapLinks a", "./atlas#local/" + year);
            if (document.querySelectorAll("#main [data-step]").length !== steps) throw new Error("Reading steps " + year);
          } else {
            const argument = route.includes("argument");
            await waitUntil(() => Boolean(document.querySelector("#world [data-card]")), year);
            input("#year", year, "change");
            const target = "./journey#read/" + year;
            await waitUntil(() => !document.querySelector("#stage[aria-busy]") &&
              document.querySelector("#details .sub")?.textContent?.includes(year + " 年") === true, year);
            link("#details .mapActions a", target);
            link("#details .sourceLink", source);
            const nodes = document.querySelectorAll('#world [data-card^="n"]');
            if (argument ? nodes.length !== steps + 2 : nodes.length < 2) throw new Error("Atlas cards " + year);
            if (document.querySelector("#world")!.innerHTML.includes("NaN")) throw new Error("Atlas coordinates " + year);
          }
          if (document.documentElement.scrollWidth > innerWidth) throw new Error("Overflow " + route + " " + year);
        }
        return expected.length;
      }, { route, expected });
      assert.equal(checked, expected.length);
      console.log("Checked", checked, "years in", route || "index");
    }
    assert.deepEqual(failures, []);
  } finally {
    await page.close();
  }
}
