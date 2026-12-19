import { afterEach, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { validateStaticReader } from "../scripts/static-reader.ts";

const scratch: string[] = [];
afterEach(() => {
  for (const folder of scratch.splice(0)) fs.rmSync(folder, { recursive: true, force: true });
});

function reader() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "reader-public-"));
  scratch.push(root);
  const put = (name: string, body: string) => fs.writeFileSync(path.join(root, name), body);
  for (const page of ["index", "graph", "journey", "atlas"]) {
    put(page + ".html", '<a href="./atlas#local/1115">查看图谱</a><script src="./app.js"></script>');
  }
  put("app.js", 'const open = () => import("./1130-xyz.js")');
  put("1130-xyz.js", "export const entries = []");
  return { root, put, verify: () => validateStaticReader(root) };
}

test("the portable deployment and the original production build have one stable digest", () => {
  const { root, put, verify } = reader();
  const original = verify();
  fs.copyFileSync(path.join(root, "atlas.html"), path.join(root, "atlas"));
  expect(verify()).toEqual(original);
  put("1130-xyz.js", "export const entries = [1135]");
  expect(verify().digest).not.toBe(original.digest);
  put("atlas", "stale route");
  expect(verify).toThrow("Mismatched HTML alias");
});

test("the deploy gate detects missing chapters, cover images and stylesheet assets", () => {
  const { root, put, verify } = reader();
  put("index.html", '<source srcset="./map.webp"><link href="./main.css">');
  put("main.css", "body{background:url(./bg.webp)}");
  expect(verify).toThrow("Missing public asset");
  put("map.webp", "image");
  put("bg.webp", "image");
  expect(verify().files.size).toEqual(9);
  fs.unlinkSync(path.join(root, "1130-xyz.js"));
  expect(verify).toThrow("1130-xyz.js");
});

test("responsive and clean links resolve even with multiple candidates or a hash", () => {
  const { put, verify } = reader();
  put("index.html", '<source srcset="./a.webp 400w, ./b.webp 800w"><a href="./journey#years">索引</a>');
  put("a.webp", "small");
  expect(verify).toThrow("b.webp");
  put("b.webp", "large");
  expect(verify().files.size).toBe(8);
  put("index.html", '<a href="/journey#years">索引</a>');
  expect(verify).toThrow("escapes the project path");
});

test("source paths, evidence, credential material and extraneous files cannot be distributed", () => {
  const { root, put, verify } = reader();
  for (const value of ["knowledge/raw/episodes/1115.md", "evidenceQuote", "evidenceHash",
    "GEMINI_API_KEY", "OPENAI_API_KEY", "# Transcript\ntext", "AIza" + "x".repeat(35)]) {
    put("asset.js", value);
    expect(verify).toThrow("Private material");
  }
  put("asset.js", "export {}");
  expect(verify).toThrow("Unreferenced public file");
  put("asset.js", "import './unused.js'");
  put("unused.js", "import './asset.js'");
  expect(verify).toThrow("Unreferenced public file");
  put(".env", "private");
  expect(verify).toThrow("Unexpected or empty public file");
  fs.unlinkSync(path.join(root, ".env"));
  fs.symlinkSync("asset.js", path.join(root, "alias.js"));
  expect(verify).toThrow("non-file");
});

test("ordinary CI and archive publication both export only verified web assets", () => {
  const project = path.resolve(import.meta.dir, "..");
  for (const name of ["check.yml", "update-latest-episode.yml"]) {
    const workflow = fs.readFileSync(path.join(project, ".github/workflows", name), "utf8");
    expect(workflow).toContain("path: dist/*.*");
    expect(workflow.indexOf("path: dist/*.*")).toBeGreaterThan(workflow.indexOf("bun run test:browser"));
  }
  const manifest = JSON.parse(fs.readFileSync(path.join(project, "package.json"), "utf8"));
  expect(manifest.scripts.build).toContain("bun run check:dist");
});
