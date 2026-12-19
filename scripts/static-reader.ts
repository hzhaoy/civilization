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
  const graph = new Map<string, Set<string>>();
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
    const assets = new Set<string>();
    graph.set(name, assets);
    if ([".html", ".css", ".js", ".svg"].includes(extension)) {
      const text = data.toString("utf8");
      if (restricted.some((pattern) => pattern.test(text))) {
        throw new Error("Private material in public output: " + name);
      }
      if (extension === ".html") {
        for (const [, key, value] of text.matchAll(/\b(href|src|srcset)=["']([^"']*)["']/g)) {
          for (const item of key === "srcset" ? value!.split(",") : [value!]) {
            const url = item.trim().split(/[?#\s]/, 1)[0]!;
            if (!url || /^(?:https?:|data:|\/\/)/i.test(url)) continue;
            if (url.startsWith("/")) throw new Error("Reader URL escapes the project path: " + url);
            const file = url.replace(/^\.\//, "");
            if (file) assets.add(pages.includes(file) ? file + ".html" : file);
          }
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
  // Start from the four published pages. A stale chunk or even two unlinked
  // files referencing each other should never be copied to the public host.
  const reachable = new Set(pages.map((page) => page + ".html"));
  for (const name of reachable) {
    if (!files.has(name)) throw new Error("Missing public asset: " + name);
    for (const dependency of graph.get(name)!) reachable.add(dependency);
  }
  for (const name of files) {
    if (!reachable.has(name)) throw new Error("Unreferenced public file: " + name);
  }
  return { files, bytes, digest: hash.digest("hex") };
}

if (import.meta.main) {
  const { files, bytes, digest } = validateStaticReader(process.argv[2] ?? buildRoot);
  console.log(`Verified static reader: ${files.size} files, ${bytes} bytes, SHA-256 ${digest}`);
}
