import assert from "node:assert/strict";
import type { Page } from "playwright-core";

async function checkReachable(page: Page) {
  const issues = await page.evaluate(async () => {
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    const failed: string[] = [];
    const doc = document.documentElement;
    if (doc.scrollHeight > innerHeight || doc.scrollWidth > innerWidth) failed.push("page overflow");
    const controls = ".board button, .board input, .board select, #pull";
    for (const element of document.querySelectorAll(controls)) {
      const { x, y, right, bottom, width, height } = element.getBoundingClientRect();
      if (width === 0 || height === 0) continue;
      const target = document.elementFromPoint(x + width / 2, y + height / 2);
      if (x < 0 || y < 0 || right > innerWidth + 0.5 || bottom > innerHeight + 0.5 || !element.contains(target)) {
        failed.push(element.id || element.textContent || element.tagName);
      }
    }
    return failed;
  });
  assert.deepEqual(issues, [], "Touch controls clipped or obscured at " + page.viewportSize()!.width);
}

export async function checkRotation(page: Page, origin: string, snapshot: (page: Page, name: string) => Promise<void>) {
  await page.goto(origin + "/atlas#argument/1115/3");
  await page.waitForSelector('#world [data-card="n3"]', { state: "attached" });
  await page.tap('[data-mode="local"]');
  await page.waitForSelector('#world [data-card="r0"]', { state: "attached" });
  await page.setViewportSize({ width: 844, height: 390 });
  await checkReachable(page);
  await page.tap("#back");
  await page.waitForSelector('.board[data-view="argument"]');
  await checkReachable(page);
  assert(page.url().endsWith("#argument/1115/3"));
  const visible = await page.locator('#world [data-card^="n"]').evaluateAll((nodes) => {
    const stage = document.querySelector("#stage")!.getBoundingClientRect();
    return nodes.filter((node) => {
      const r = node.getBoundingClientRect();
      return r.left >= stage.left && r.top >= stage.top && r.bottom <= stage.bottom && r.right <= stage.right;
    }).length;
  });
  assert.equal(visible, 7, "Back must reframe the previous view after changing the device orientation");
  await snapshot(page, "atlas-landscape");
  await page.tap('#world [data-card="n1"]');
  await page.waitForSelector("#details.open");
  assert(page.url().endsWith("#argument/1115/1"));
  await page.focus("#pull");
  await page.keyboard.press("Escape");
  assert(await page.locator("#pull").evaluate((button) => document.activeElement === button));
  assert.equal(await page.getAttribute("#pull", "aria-expanded"), "false");
  await page.tap('[data-mode="local"]');
  await page.tap('#world [data-card="r0"]');
  await page.waitForSelector("#details.open");
  assert.equal(await page.locator("#details h2").innerText(), "建国称金");
  await page.keyboard.press("/");
  const input = page.locator("#query");
  assert(await input.evaluate((element) => document.activeElement === element));
  await input.fill("王荆公");
  await input.press("ArrowDown");
  await page.keyboard.press("Escape");
  assert(await page.locator("#matches").isHidden());
  await input.fill("１１１５");
  await input.press("Enter");
  await page.waitForFunction(() => decodeURIComponent(location.hash).includes("episode:1115"));
  await page.tap("#all");
  for (const [width, height] of [[680, 320], [480, 320], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await checkReachable(page);
    await page.tap("#full");
    await page.waitForSelector("body.immersive");
    await checkReachable(page);
    await page.tap("#full");
    await page.waitForSelector("body.immersive", { state: "detached" });
    await checkReachable(page);
  }
  console.log("Verified landscape controls, touch, search and rotation history");
}
