import assert from "node:assert/strict";
import type { Browser, Page } from "playwright-core";

export async function checkShelf(browser: Browser, origin: string) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "zh-CN" });
  context.setDefaultTimeout(10_000);
  const errors: string[] = [];
  context.on("page", (page) => page.on("pageerror", (e) => errors.push(e.message)));
  const read = async (page: Page, year: number) => {
    await page.goto(origin + "/journey#read/" + year + "/notes");
    await page.waitForSelector("#my-note");
  };
  const exportText = async (page: Page) => {
    const pending = page.waitForEvent("download");
    await page.click(".export-notes");
    const file = await pending;
    assert.equal(file.suggestedFilename(), "文明之旅-我的笔记.txt");
    return Bun.file(await file.path()).text();
  };
  try {
    const a = await context.newPage(), b = await context.newPage();
    await read(a, 1115);
    await read(b, 1135);
    await a.fill("#my-note", "北方的组织");
    await a.click("#mark");
    await b.fill("#my-note", "北迁");
    await b.click("#mark");
    await a.reload();
    await a.waitForSelector("#my-note");
    assert.equal(await a.inputValue("#my-note"), "北方的组织");
    assert.deepEqual(await a.evaluate(() => JSON.parse(localStorage.getItem("journey-v1")!).saved), [1135, 1115]);

    await read(b, 1115);
    await b.focus("#my-note");
    await a.fill("#my-note", "已修订");
    await b.fill("#my-note", "第二份 <img src=x>");
    await b.waitForSelector("[data-note-conflict]");
    await b.reload();
    await b.waitForSelector("[data-note-conflict]");
    assert.equal(await b.inputValue("#my-note"), "第二份 <img src=x>");
    assert.equal(await b.textContent("[data-note-saved]"), "已修订");
    await b.click('[data-resolve-note="merge"]');
    assert.equal(await b.inputValue("#my-note"), "已修订\n\n第二份 <img src=x>");
    await b.click('a[href="#shelf"]');
    await b.click('[data-shelf="notes"]');
    assert.equal(await b.locator(".note").count(), 2);
    assert.equal(await b.locator(".note img").count(), 0);
    const text = await exportText(b);
    assert(text.includes("已修订\n\n第二份 <img src=x>") && text.includes("北迁"));

    const blocked = await context.newPage();
    await blocked.addInitScript(() => {
      Object.defineProperty(window, "localStorage", { get() { throw new Error("Browser storage disabled"); } });
    });
    await read(blocked, 1000);
    await blocked.fill("#my-note", "仅存本页");
    assert(await blocked.locator("#shelf-warning").isVisible());
    await blocked.click('a[href="#shelf"]');
    assert((await exportText(blocked)).includes("仅存本页"));
    assert.deepEqual(errors, []);
    console.log("Verified notes across tabs, conflict recovery, blocked storage and text export");
  } finally {
    await context.close();
  }
}
