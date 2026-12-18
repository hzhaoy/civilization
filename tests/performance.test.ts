import { expect, test } from "bun:test";
import fs from "node:fs";
import path from "node:path";

const rootDir = path.resolve(import.meta.dir, "..");

test("serves a small mobile hero with a separate high-resolution desktop preload", () => {
  const packageJson = JSON.parse(fs.readFileSync(path.join(rootDir, "package.json"), "utf8")) as {
    scripts: Record<string, string>;
  };
  const html = fs.readFileSync(path.join(rootDir, "index.html"), "utf8");
  const optimizedHero = fs.statSync(path.join(rootDir, "assets/civilization-map-hero.webp"));

  expect(packageJson.scripts.build).toContain("--splitting");
  expect(html).toContain("./assets/civilization-map-hero.webp");
  expect(html).toContain('type="image/webp"');
  expect(html).toContain('media="(min-width: 761px)"');
  expect(html).toContain('media="(max-width: 760px)" srcset="./assets/map-compact.webp"');
  expect(html).not.toContain("./assets/civilization-map-hero.png");
  const small = fs.statSync(path.join(rootDir, "assets/map-compact.webp"));
  expect(small.size).toBeLessThan(110_000);
  expect(small.size).toBeLessThan(optimizedHero.size / 3);
  expect(optimizedHero.size).toBeLessThan(500_000);
});
