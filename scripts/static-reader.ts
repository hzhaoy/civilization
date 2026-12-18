import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const pages = ["index", "journey", "atlas", "graph"];
const extensions = new Set([".html", ".js", ".css", ".webp", ".avif", ".svg", ".woff2"]);
const restricted = [
  /(?:GEMINI|OPENAI)_API_KEY|AIza[0-9A-Za-z_-]{35}\b|sk-(?:proj-)?[A-Za-z0-9_-]{32,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /knowledge\/raw\/|evidence(?:Hash|Quote)|# Transcript(?:\\n|\n)/,
];

export const buildRoot = path.resolve(import.meta.dir, "../dist");

// Clean-URL hosts resolve /atlas to atlas.html. Keep compatibility copies for
// older servers in dist, but exclude them from the portable artifact and hash.
export function validateStaticReader(root: string) {
  const files = new Set<string>();
  const assets = new Set<string>();
  const hash = createHash("sha256");
  let bytes = 0;
  for (const name of fs.readdirSync(root).sort()) {
    const location = path.join(root, name);
    if (!fs.lstatSync(location).isFile()) throw new Error("Unexpected non-file in reader: " + name);
    const data = fs.readFileSync(location);
    if (pages.includes(name)) {
      const canonical = location + ".html";
      if (!fs.lstatSync(canonical).isFile() || !data.equals(fs.readFileSync(canonical))) {
        throw new Error("Mismatched HTML alias: " + name);
      }
      continue;
    }
    const extension = path.extname(name);
    if (!extensions.has(extension) || !/^[a-zA-Z0-9_-]+\.[a-z0-9]+$/.test(name) || !data.length) {
      throw new Error("Unexpected or empty public file: " + name);
    }
    if ([".html", ".css", ".js", ".svg"].includes(extension)) {
      const text = data.toString("utf8");
      if (restricted.some((pattern) => pattern.test(text))) {
        throw new Error("Private material in public output: " + name);
      }
      if (extension === ".html") {
        for (const [, url] of text.matchAll(/(?:href|src|srcset)="\.\/([^"?#]+)[^"]*"/g)) {
          assets.add(pages.includes(url!) ? url + ".html" : url!);
        }
      } else {
        // Includes assets imported by lazy volumes, portraits and CSS backgrounds.
        for (const [, url] of text.matchAll(/(?:["'(])\.\/([\w-]+\.(?:js|css|webp|avif|svg|woff2))(?=["')])/g)) {
          assets.add(url!);
        }
      }
    }
    files.add(name);
    bytes += data.length;
    hash.update(name + "\0" + createHash("sha256").update(data).digest("hex") + "\n");
  }
  for (const name of [...pages.map((page) => page + ".html"), ...assets]) {
    if (!files.has(name)) throw new Error("Missing public asset: " + name);
  }
  return { files, bytes, digest: hash.digest("hex") };
}

if (import.meta.main) {
  const { files, bytes, digest } = validateStaticReader(process.argv[2] ?? buildRoot);
  console.log(`Verified static reader: ${files.size} files, ${bytes} bytes, SHA-256 ${digest}`);
}
