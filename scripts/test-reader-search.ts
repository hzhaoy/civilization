import assert from "node:assert/strict";
import type { Browser } from "playwright-core";
import { catalog } from "../data/catalog.ts";

export async function checkReaderSearch(browser: Browser, origin: string) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: "zh-CN" });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.setDefaultTimeout(10_000);
  let attempts = 0;
  const scripts: string[] = [];
  try {
    await page.route(/\/terms-\d+-[\w-]+\.js$/, (route) =>
      ++attempts === 1 ? route.abort("failed") : route.continue());
    await page.goto(origin + "/journey#years");
    const input = page.locator(".filters input");
    await input.waitFor();
    page.on("response", (response) => {
      if (response.url().endsWith(".js")) scripts.push(new URL(response.url()).pathname);
    });
    await page.keyboard.press("/");
    assert(await input.evaluate((element) => element === document.activeElement));
    await input.evaluate((field) => {
      (field as HTMLInputElement).value = "wang";
      field.dispatchEvent(new InputEvent("input", { isComposing: true, bubbles: true }));
    });
    assert.equal(await page.locator(".results[aria-busy]").count(), 0);
    await input.fill("王荆公");
    await page.click(".results button");
    await page.waitForSelector('.results:not([aria-busy]) a[href="#read/1069"]');
    await input.fill("王安石");
    await page.waitForSelector('.results:not([aria-busy]) a[href="#read/1069"]');
    assert.equal(attempts, 2);
    assert.equal(scripts.length, 1, "Searching by alias and canonical name should load one shard");
    assert(scripts[0]!.startsWith(new URL(origin + "/terms-").pathname));
    assert.match(scripts[0]!, /\/terms-\d+-/);

    const year = 1115;
    const topic = catalog.find((row) => row.year === year)!.primaryTopic;
    await page.selectOption(".filters select:first-of-type", "1110");
    await page.selectOption(".filters select:last-of-type", topic);
    await input.fill("１１１５");
    assert.equal(await page.locator(".results a").count(), 1);
    await input.dispatchEvent("keydown", { key: "Enter", isComposing: true });
    assert(page.url().endsWith("#years"));
    await input.press("Enter");
    await page.waitForSelector("#main h1:focus");
    assert(page.url().endsWith("#read/1115"));
    await page.fill("#my-note", "记住这一处");
    await page.click('[data-mode="step"]');
    await page.focus("#after");
    await page.keyboard.press("Enter");
    await page.waitForSelector('[data-step="1"]');
    assert.equal(await page.evaluate(() => document.activeElement?.id), "after");
    await page.goBack();
    await page.waitForSelector('.results a[href="#read/1115"]:focus');
    assert.equal(await input.inputValue(), "１１１５");
    assert.equal(await page.inputValue(".filters select:first-of-type"), "1110");
    assert.equal(await page.inputValue(".filters select:last-of-type"), topic);
    await page.click("[data-reset-search]");
    assert.equal(await page.locator(".results a").count(), catalog.length);

    await page.click('a[href="#shelf"]');
    await page.click('[data-shelf="notes"]');
    await page.reload();
    await page.waitForSelector('[data-shelf="notes"][aria-pressed="true"]');
    await page.click('.entry[href="#read/1115/notes"]');
    await page.waitForSelector("#my-note:focus");
    assert.equal(await page.inputValue("#my-note"), "记住这一处");
    await page.reload();
    await page.waitForSelector("#my-note:focus");
    assert(page.url().endsWith("#read/1115/notes"));
    assert.deepEqual(errors, []);
    console.log("Verified one-shard search, retry, composition, keyboard focus, filters on Back and direct note reload");
  } finally {
    await page.close();
  }
}
