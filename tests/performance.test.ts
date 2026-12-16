import { expect, test } from "bun:test";
import fs from "node:fs";
import path from "node:path";

const rootDir = path.resolve(import.meta.dir, "..");

test("keeps shared page data split and serves the compatible optimized hero asset", () => {
  const packageJson = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8")) as {
    scripts: Record<string, string>;
  };
  const html = fs.readFileSync(path.join(rootDir, "index.html"), "utf8");
  const optimizedHero = fs.statSync(path.join(rootDir, "assets/civilization-map-hero.webp"));

  expect(packageJson.scripts.build).toContain("--splitting");
  expect(html).toContain("./assets/civilization-map-hero.webp");
  expect(html).toContain('type="image/webp"');
  expect(html).toContain("./assets/civilization-map-hero.png");
  expect(optimizedHero.size).toBeLessThan(500_000);
});
