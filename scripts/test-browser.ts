import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { Page } from "playwright-core";
import { launchReaderBrowser, serveReader } from "./browser-runtime.ts";
import { checkReaderSearch } from "./test-reader-search.ts";
import { checkShelf } from "./test-shelf.ts";
import { checkRotation } from "./test-atlas-rotation.ts";
import { catalog } from "../data/catalog.ts";
import { checkArchiveLinks, checkVolumeRecovery } from "./test-archive-links.ts";

const latest = catalog.at(-1)!;
// Exercise all navigation under the Pages project path. An absolute URL must
// fail here instead of silently reading an asset from the domain root.
const prefix = "/civilization";
const server = serveReader(process.argv[2], prefix);
const base = server.url.origin + prefix;

const screenshotRoot = process.env.BROWSER_SCREENSHOTS;
if (screenshotRoot) fs.mkdirSync(screenshotRoot, { recursive: true });
async function snapshot(page: Page, name: string) {
  if (!screenshotRoot) return;
  await page.screenshot({ path: path.join(screenshotRoot, name + "-" + page.viewportSize()!.width + ".png") });
}

async function checkAccessibility(page: Page) {
  const width = page.viewportSize()!.width;
  if (width !== 390 && width !== 1440 && width !== 844) return;
  if (!await page.evaluate(() => "axe" in window)) {
    await page.addScriptTag({ path: Bun.resolveSync("axe-core/axe.min.js", import.meta.dir) });
  }
  const violations = await page.evaluate(async () => {
    const { axe } = window as unknown as { axe: typeof import("axe-core") };
    const result = await axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
      resultTypes: ["violations"],
    });
    return result.violations.map((issue) => ({
      rule: issue.id, help: issue.help,
      examples: issue.nodes.slice(0, 3).map(({ target, failureSummary }) => ({ target, failureSummary })),
    }));
  });
  assert.deepEqual(violations, []);
}

async function checkPage(page: Page, route: string, ready: string, budget: number) {
  await page.goto(base + "/" + route);
  await page.locator(ready).first().waitFor({ state: "visible" });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  const stats = await page.evaluate(() => {
    const loaded = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
    return {
      js: loaded.filter((file) => file.name.endsWith(".js")).reduce((n, file) => n + file.decodedBodySize, 0),
      elements: document.querySelectorAll("*").length,
      overflow: document.documentElement.scrollWidth - innerWidth,
      cls: Number(document.documentElement.dataset.cls ?? 0),
    };
  });
  console.log(page.viewportSize()!.width, route || "index", stats);
  assert.equal(stats.overflow, 0, "Horizontal overflow on " + route);
  assert(stats.js > 0 && stats.js <= budget, "JavaScript budget exceeded on " + route);
  assert(stats.elements < 1250, "Unexpectedly large initial DOM on " + route);
  assert(stats.cls < 0.1, "Unexpected initial layout shift on " + route);
  await snapshot(page, route || "index");
  await checkAccessibility(page);
}

async function checkNodes(page: Page, selector: string) {
  const problem = await page.locator(selector).evaluate((parent) => {
    const box = parent.getBoundingClientRect();
    const nodes = [...parent.querySelectorAll("[data-graph-node]")];
    for (const [i, item] of nodes.entries()) {
      const rect = item.getBoundingClientRect();
      if (rect.left < box.left || rect.top < box.top || rect.bottom > box.bottom || rect.right > box.right) {
        return "clipping " + item.getAttribute("data-graph-node");
      }
      for (const other of nodes.slice(i + 1)) {
        const b = other.getBoundingClientRect();
        if (Math.max(rect.left, b.left) < Math.min(rect.right, b.right) &&
            Math.max(rect.top, b.top) < Math.min(rect.bottom, b.bottom)) {
          return "overlap " + item.getAttribute("data-graph-node") + " / " + other.getAttribute("data-graph-node");
        }
      }
    }
    return nodes.length > 1 ? null : "missing nodes";
  });
  assert.equal(problem, null, selector + " " + problem);
}

async function reader(page: Page) {
  await checkPage(page, "", "#episode-argument", 290_000);
  const heading = page.locator("#episode-detail h2");
  assert((await heading.innerText()).includes(String(latest.year)));
  const loaded = await page.evaluate(() => performance.getEntriesByType("resource").map(({ name }) => name));
  assert.equal(loaded.filter((name) => /\/\d{4}-[\w-]+\.js$/.test(name)).length, 1);
  await page.click("#earlier");
  assert.equal(await page.locator("#later").isDisabled(), false);
  await page.click("#later");
  await page.keyboard.press("/");
  const search = page.locator("#episode-search");
  assert(await search.evaluate((field) => field === document.activeElement));
  await search.fill("王荆公");
  await page.waitForSelector("#program-year-axis:not([aria-busy]) [data-hero-year]");
  await search.fill("１１１５");
  await page.click('[data-hero-year="1115"]');
  await page.waitForSelector("#episode-argument");
  assert.equal(new URL(page.url()).search + new URL(page.url()).hash, "?year=1115#reader");
  assert((await heading.innerText()).includes("1115"));
  assert.equal(await page.getAttribute("#atlas-link", "href"), "./atlas#local/1115");
  await page.locator("#episode-graph").scrollIntoViewIfNeeded();
  await page.waitForSelector("[data-local-radial-node]");
  await checkNodes(page, ".local-radial-field");
  await snapshot(page, "reader-1115");
  await checkAccessibility(page);
  await page.click("#episode-detail [data-entity-inline]");
  await page.waitForSelector('#entity-drawer[aria-hidden="false"]');
  assert(await page.locator("main").evaluate((el) => el instanceof HTMLElement && el.inert));
  await page.keyboard.press("Escape");
  assert.equal(await page.getAttribute("#entity-drawer", "aria-hidden"), "true");
  assert(!await page.locator("main").evaluate((el) => el instanceof HTMLElement && el.inert));
  await page.goBack();
  await page.waitForFunction((year) => document.querySelector("#episode-detail h2")?.textContent?.includes(year), String(latest.year));
  await page.fill("#entity-search", "王荆公");
  await page.click('[data-entity="王安石"]');
  assert.equal(await page.locator("#entity-drawer-title").innerText(), "王安石");
  await page.keyboard.press("Escape");
  for (const slug of ["guide", "trailer"]) {
    const entry = page.locator("#special-" + slug);
    await entry.locator("summary").click();
    assert.equal(await entry.locator("li").count(), 5);
    assert((await entry.locator("a").first().getAttribute("href"))?.startsWith("https://www.dedao.cn/"));
  }
}

async function graph(page: Page) {
  const width = page.viewportSize()!.width;
  await checkPage(page, "graph", "[data-graph-node]", 230_000);
  if (width <= 760) {
    assert.equal(await page.locator("#graph-canvas svg").count(), 0);
    await page.waitForSelector(".graph-list-node");
  } else {
    assert.equal(await page.locator(".graph-list-node").count(), 0);
    await checkNodes(page, "#graph-canvas .relation-canvas");
  }
  await page.click("#graph-next");
  assert(new URL(page.url()).searchParams.get("page") === "2");
  await page.click("#graph-prev");
  if (width <= 980) await page.click("#toggle-filters");
  await page.fill("#graph-year-from", String(latest.year));
  await page.fill("#graph-year-to", String(latest.year));
  if (width <= 980) await page.click("#apply-filters");
  await page.click('[data-graph-node="episode:' + latest.year + '"]');
  await page.waitForSelector("#graph-detail.is-open");
  assert.equal(await page.locator("#graph-detail h2").innerText(), String(latest.year));
  assert(await page.locator("#graph-back").isEnabled());
  await checkAccessibility(page);
  await page.click("#graph-reset");
  const query = page.locator("#graph-search");
  await query.fill("王荆公");
  await query.press("Enter");
  await page.waitForSelector('[data-graph-node="person:王安石"][aria-current]');
  assert.equal(await page.locator("#graph-detail h2").innerText(), "王安石");
  if (width > 760) await checkNodes(page, "#graph-canvas .relation-canvas");
  await page.click("#graph-back");
  await page.waitForFunction(() => !location.search.includes("focus"));
  assert.equal(await page.locator("#graph-detail.is-open").count(), 0);
}

async function journey(page: Page) {
  await checkPage(page, "journey", "#main h1", 135_000);
  await page.click("#prev");
  assert.equal(await page.locator(".tick.on span").innerText(), "1114");
  await page.click("#next");
  assert.equal(await page.evaluate(() => document.activeElement?.id), "next");
  await page.keyboard.press("/");
  await page.fill("dialog input", "1115");
  await checkAccessibility(page);
  await page.keyboard.press("Escape");
  await page.waitForSelector("dialog", { state: "hidden" });
  await page.click("#search");
  await page.fill("dialog input", "1115");
  await page.click('dialog a[href="#read/1115"]');
  await page.waitForSelector("textarea");
  assert.equal(await page.locator("[data-step]").count(), 5);
  await checkAccessibility(page);
  await page.click("#mark");
  const note = "汴梁 </textarea><img onerror=x>";
  await page.fill("textarea", note);
  await page.reload();
  assert.equal(await page.inputValue("textarea"), note);
  assert.equal((await page.locator("#mark").innerText()).trim(), "已收藏");
  await page.click('[data-mode="step"]');
  await page.click("#after");
  await page.waitForSelector('[data-step="1"]');
  await page.locator(".mapLinks a").last().click();
  await page.waitForSelector('[data-mode="argument"][aria-pressed="true"]');
  assert(page.url().endsWith("#argument/1115/2"));
  await page.waitForSelector("#world [data-card]", { state: "attached" });
  await snapshot(page, "argument-1115");
  await checkAccessibility(page);
  if (await page.locator("#pull").isVisible()) await page.click("#pull");
  await page.locator("#details .pair button").last().click();
  await page.waitForSelector(".lineBtn.current");
  assert((await page.locator(".lineBtn.current").innerText()).includes("03"));
  await page.click("#details .mapActions a");
  await page.waitForSelector('[data-step="2"]');
  await page.click('a[href="#shelf"]');
  await page.click('[data-shelf="notes"]');
  assert((await page.locator(".note").innerText()).includes(note));
  assert.equal(await page.locator(".note img").count(), 0);
  await page.click('a[href="#study"]');
  await page.waitForSelector("#review li");
  assert.equal(await page.inputValue("#review-year"), "1115");
  await page.click('[aria-label="复习上一年"]');
  await page.waitForFunction(() => location.hash === "#study/1114" && !!document.querySelector("#review li"));
  await page.click('[aria-label="复习下一年"]');
  await page.waitForFunction(() => location.hash === "#study/1115" && !!document.querySelector("#review li"));
  await snapshot(page, "study");
  await page.click("#review summary");
  await checkAccessibility(page);
  await page.click("#review .primary");
  await page.waitForSelector("#my-note");
  assert.equal(await page.inputValue("#my-note"), note);
  await page.click('a[href="#study"]');
  await page.click('a[href="#guess/1115"]');
  await page.click('[data-answer="1"]');
  assert((await page.locator("#feedback").innerText()).includes("抓住"));
  await page.evaluate(() => localStorage.setItem("journey-v1", '{"saved":[9990],"steps":{"1115":-10},"read":null}'));
  await page.evaluate(() => history.replaceState(null, "", "#read/1115/map"));
  await page.reload();
  await page.waitForSelector("[data-step]");
  assert.equal(await page.locator("[data-step]").count(), 5);
}

async function exerciseCamera(page: Page) {
  const anchor = page.locator('#world [aria-label="人物 王安石"]');
  await anchor.focus();
  const x = (await anchor.boundingBox())!.x;
  await page.keyboard.press("ArrowRight");
  await page.waitForFunction(() => {
    const art = document.querySelector<SVGElement>("#atlas-art");
    return !art?.style.transform && document.activeElement?.getAttribute("aria-label") === "人物 王安石";
  });
  await page.waitForFunction((start) => {
    const hub = document.querySelector('#world [aria-label="人物 王安石"]');
    const art = document.querySelector<SVGElement>("#atlas-art");
    return hub && !art?.style.transform && Math.abs(hub.getBoundingClientRect().x - start + 45) < 1;
  }, x);
  assert(await anchor.evaluate((node) => node === document.activeElement));

  // Send a wheel gesture and click the actual transformed point within the
  // preview frame, before the high-detail SVG replaces it.
  const active = await page.evaluate(async () => {
    const view = document.getElementById("universe")!;
    const art = document.querySelector<SVGElement>("#atlas-art")!;
    const box = view.getBoundingClientRect();
    const clientX = box.x + box.width / 2, clientY = box.y + box.height / 2;
    view.dispatchEvent(new WheelEvent("wheel", { deltaY: -165, clientX, clientY, cancelable: true }));
    await new Promise<void>((r) => requestAnimationFrame(() => r()));
    return Boolean(art.style.transform);
  });
  assert(active);
  await anchor.click({ force: true });
  await page.waitForFunction(() => decodeURIComponent(location.hash).includes("person:王安石"));
  assert.equal(await page.locator("#details h2").textContent(), "王安石");
  await page.click("#all");
}

async function atlas(page: Page) {
  await checkPage(page, "atlas", "#world > *", 270_000);
  await exerciseCamera(page);
  const search = page.locator("#query");
  await search.fill("王荆公");
  await search.press("Enter");
  assert.equal(await page.locator("#details h2").textContent(), "王安石");
  await page.click('[data-mode="local"]');
  await page.selectOption("#year", "1115");
  await page.waitForSelector("#world [data-card]", { state: "attached" });
  await checkAccessibility(page);
  await page.click("#older");
  assert.equal(await page.inputValue("#year"), "1114");
  await page.click("#newer");
  assert.equal(await page.inputValue("#year"), "1115");
  const zoom = await page.textContent("#zoom");
  await page.click("#plus");
  await page.waitForFunction((before) => document.getElementById("zoom")?.textContent !== before, zoom);
  await page.click("#fit");
  await page.click("#help");
  await page.waitForSelector("#manual");
  await page.keyboard.press("Escape");
  await page.waitForSelector("#manual", { state: "hidden" });
}

try {
  const browser = await launchReaderBrowser();
  try {
    await checkShelf(browser, base);
    await checkReaderSearch(browser, base);
    await checkVolumeRecovery(browser, base);
    await checkArchiveLinks(browser, base);
    for (const [width, height] of [[390, 844], [1440, 960], [320, 680], [768, 1024]] as const) {
      const page = await browser.newPage({ viewport: { width, height }, locale: "zh-CN",
        hasTouch: width <= 768, reducedMotion: width <= 390 ? "reduce" : "no-preference" });
      const errors: string[] = [];
      page.setDefaultTimeout(10_000);
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("response", (response) => {
        if (response.status() >= 400) errors.push(response.status() + " " + response.url());
      });
      await page.addInitScript(() => {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            const shift = entry as PerformanceEntry & { hadRecentInput: boolean; value: number };
            if (!shift.hadRecentInput) {
              document.documentElement.dataset.cls = String(Number(document.documentElement.dataset.cls || 0) + shift.value);
            }
          }
        }).observe({ type: "layout-shift", buffered: true });
      });
      try {
        await reader(page);
        await graph(page);
        await journey(page);
        await atlas(page);
        if (width === 390) {
          await checkRotation(page, base, async (screen, name) => {
            await snapshot(screen, name);
            await checkAccessibility(screen);
          });
        }
        assert.deepEqual(errors, []);
        console.log("Verified all pages at", width, "×", height);
      } catch (error) {
        console.error("Browser failed at", page.url(), errors);
        await snapshot(page, "failed");
        throw error;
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
