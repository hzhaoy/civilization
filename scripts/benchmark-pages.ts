import assert from "node:assert/strict";
import type { Browser, Page } from "playwright-core";
import { launchReaderBrowser, serveReader } from "./browser-runtime.ts";

// Local diagnostics only. Timing and frame delivery depend on the machine.
// CI enforces the independent payload, layout, and interaction budgets.
const routes = [
  ["", "#episode-argument"], ["journey", "#main h1"],
  ["graph", "[data-graph-node]"], ["atlas", "#world > *"],
] as const;
const server = serveReader(process.argv[2]);

async function coldPage(browser: Browser, width: number, height: number, route: string, ready: string) {
  const page = await browser.newPage({ viewport: { width, height }, locale: "zh-CN" });
  try {
    await page.addInitScript(() => {
      let cls = 0;
      new PerformanceObserver((list) => {
        for (const item of list.getEntries()) {
          const shift = item as PerformanceEntry & { hadRecentInput: boolean; value: number };
          if (!shift.hadRecentInput) cls += shift.value;
          document.documentElement.dataset.cls = String(cls);
        }
      }).observe({ type: "layout-shift", buffered: true });
      new PerformanceObserver((list) => {
        for (const item of list.getEntries()) document.documentElement.dataset.lcp = String(item.startTime);
      }).observe({ type: "largest-contentful-paint", buffered: true });
    });
    await page.goto(server.url.origin + "/" + route);
    await page.locator(ready).first().waitFor();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await page.waitForTimeout(500);
    return await page.evaluate(() => {
      const [documentEntry] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
      const resources = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
      const sum = (items: PerformanceResourceTiming[]) => items.reduce((n, r) => n + r.decodedBodySize, 0);
      const { cls, lcp } = document.documentElement.dataset;
      return {
        bytes: documentEntry!.decodedBodySize + sum(resources),
        js: sum(resources.filter((item) => item.name.endsWith(".js"))),
        dom: document.querySelectorAll("*").length,
        cls: Number(Number(cls ?? 0).toFixed(5)),
        lcpMs: Math.round(Number(lcp)),
      };
    });
  } finally {
    await page.close();
  }
}

async function firstSearch(browser: Browser, width: number, height: number) {
  const page = await browser.newPage({ viewport: { width, height }, locale: "zh-CN" });
  try {
    await page.goto(server.url.origin + "/journey#years");
    await page.waitForSelector(".results .entry");
    return await page.evaluate(async () => {
      const panel = document.querySelector(".results")!;
      const input = document.querySelector<HTMLInputElement>(".filters input")!;
      performance.clearResourceTimings();
      const start = performance.now();
      input.value = "王安石";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      do {
        if (performance.now() > start + 10_000) throw new Error("Catalog search timed out");
        await new Promise(requestAnimationFrame);
      } while (panel.getAttribute("aria-busy") === "true");
      const scripts = (performance.getEntriesByType("resource") as PerformanceResourceTiming[])
        .filter((entry) => entry.name.endsWith(".js"));
      if (!panel.querySelector('[href="#read/1069"]')) throw new Error("Search did not find the reform chapter");
      return {
        scripts: scripts.length, bytes: scripts.reduce((sum, entry) => sum + entry.decodedBodySize, 0),
        hits: panel.querySelectorAll(".entry").length, elapsedMs: Math.round(performance.now() - start),
      };
    });
  } finally {
    await page.close();
  }
}

async function exercise(page: Page, gesture: "pan" | "zoom") {
  return page.evaluate(async (gesture) => {
    const view = document.querySelector("#universe")!;
    const world = document.querySelector("#world")!;
    const rect = view.getBoundingClientRect();
    let replacements = 0;
    const observer = new MutationObserver((records) => { replacements += records.length; });
    observer.observe(world, { childList: true });
    const frame = () => new Promise<number>((done) => requestAnimationFrame(() => done(performance.now())));
    const start = await frame();
    let last = start;
    const intervals: number[] = [];
    for (let i = 0; i < 72; i++) {
      const direction = i % 18 >= 9 ? 1 : -1;
      view.dispatchEvent(gesture === "pan"
        ? new KeyboardEvent("keydown", { key: direction > 0 ? "ArrowLeft" : "ArrowRight", bubbles: true, cancelable: true })
        : new WheelEvent("wheel", { deltaY: 28 * direction, clientX: rect.x + rect.width / 2,
          clientY: rect.y + rect.height / 2, cancelable: true }));
      const now = await frame();
      intervals.push(now - last);
      last = now;
    }
    await new Promise((done) => setTimeout(done, 260));
    observer.disconnect();
    intervals.sort((a, b) => a - b);
    return {
      fps: Math.round(1000 * intervals.length / (last - start)),
      p95Ms: +intervals[68]!.toFixed(1),
      replacements,
    };
  }, gesture);
}

function median(values: number[]) {
  return values.sort((a, b) => a - b)[Math.floor(values.length / 2)]!;
}
try {
  const browser = await launchReaderBrowser();
  try {
    console.log("Chromium", browser.version(), "3 cold profiles per page, median decoded bytes, 72 frames per gesture");
    for (const [width, height] of [[390, 844], [1440, 960]] as const) {
      for (const [route, ready] of routes) {
        const stats: Awaited<ReturnType<typeof coldPage>>[] = [];
        for (let i = 0; i < 3; i++) stats.push(await coldPage(browser, width, height, route, ready));
        const keys = ["bytes", "js", "dom", "cls", "lcpMs"] as const;
        assert(stats.every(({ bytes, js }) => bytes >= js && js > 0));
        const result = Object.fromEntries(keys.map((key) => [key, median(stats.map((value) => value[key]))]));
        console.log(JSON.stringify({ width, route: route || "index", ...result }));
      }
      const lookups: Awaited<ReturnType<typeof firstSearch>>[] = [];
      for (let i = 0; i < 3; i++) lookups.push(await firstSearch(browser, width, height));
      const keys = ["scripts", "bytes", "hits", "elapsedMs"] as const;
      const search = Object.fromEntries(keys.map((key) => [key, median(lookups.map((row) => row[key]))]));
      console.log(JSON.stringify({ width, search: "王安石", ...search }));
      const page = await browser.newPage({ viewport: { width, height }, locale: "zh-CN" });
      try {
        await page.goto(server.url.origin + "/atlas");
        await page.locator("#world > *").first().waitFor({ state: "attached" });
        await page.waitForTimeout(300);
        for (const gesture of ["pan", "zoom"] as const) {
          console.log(JSON.stringify({ width, gesture, ...await exercise(page, gesture) }));
        }
      } finally {
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
} finally {
  server.stop(true);
}
