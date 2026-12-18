import assert from "node:assert/strict";
import type { Browser } from "playwright-core";
import { readerData } from "../data/reader-data.ts";

// Fail only the first download. Clearing a rejected Promise must let the user
// retry the same deep link without a page refresh or a change of year.
export async function checkVolumeRecovery(browser: Browser, origin: string) {
  const { year, title } = readerData.episodes.at(-1)!;
  const volume = year - year % 10;
  for (const [route, retry, loaded, expected] of [
    ["/?year=" + year + "#reader", "#episode-detail [role=alert]+button", "#episode-detail:not([aria-busy]) h2", String(year)],
    ["/journey#read/" + year, "#main [role=alert] button", "#main h1", title],
    ["/journey#study/" + year, "#review [role=alert] button", "#review h3", title],
    ["/atlas#local/" + year, "#atlas-retry:not([hidden])", "#details .sub", year + " 年"],
  ] as const) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: "zh-CN" });
    page.setDefaultTimeout(10_000);
    const failures: string[] = [];
    page.on("pageerror", (error) => failures.push(error.message));
    let attempts = 0;
    try {
      await page.route(new RegExp("/" + volume + "-[\\w-]+\\.js$"),
        (request) => ++attempts === 1 ? request.abort("failed") : request.continue());
      await page.goto(origin + route);
      await page.click(retry);
      await page.locator(loaded).filter({ hasText: expected }).first().waitFor({ state: "attached" });
      assert.equal(attempts, 2, "Expected one retry in " + route);
      assert.equal(await page.locator(retry).isVisible(), false);
      assert.deepEqual(failures, []);
    } finally {
      await page.close();
    }
  }
  console.log("Recovered interrupted downloads on four direct links to", year);
}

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
  const expected = readerData.episodes.map(({ year, title, sourceUrls, argumentSteps, reviewPrompts, thesis }) => ({
    year, title, source: sourceUrls.officialCourse!, steps: argumentSteps.length, reviewPrompts, thesis,
  }));
  try {
    for (const route of ["", "graph", "journey", "journey#study", "atlas#local/1115", "atlas#argument/1115/3"]) {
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
        for (const { year, title, source, steps, reviewPrompts, thesis } of expected) {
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
          } else if (route === "journey#study") {
            input("#review-year", year, "change");
            await waitUntil(() => document.querySelector(".review-source h3")?.textContent === title, year);
            link("#review details a", source);
            link("#review .actions .primary", "#read/" + year + "/notes");
            link("#review .actions .inline", "./atlas#argument/" + year);
            const questions = [...document.querySelectorAll("#review li")].map((item) => item.textContent);
            if (JSON.stringify(questions) !== JSON.stringify(reviewPrompts)) throw new Error("Review prompts " + year);
            if (required("#review details p").textContent !== thesis) throw new Error("Review answer " + year);
          } else if (route === "journey") {
            location.hash = "read/" + year;
            // Consecutive years can share a title. Wait for the requested
            // route to finish, then verify the title and source separately.
            await waitUntil(() => document.querySelector("#main:not([aria-busy]) .mapLinks a")
              ?.getAttribute("href") === "./atlas#local/" + year, year);
            if (required("#main h1").textContent !== title) throw new Error("Reading title " + year);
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
