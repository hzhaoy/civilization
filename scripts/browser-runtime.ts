import assert from "node:assert/strict";
import path from "node:path";
import { chromium } from "playwright-core";
import { buildRoot, validateStaticReader } from "./static-reader.ts";

export function launchReaderBrowser() {
  const executablePath = process.env.CHROME_PATH || Bun.which("google-chrome") || Bun.which("chromium");
  assert(executablePath, "Set CHROME_PATH to a locally installed Chromium or Google Chrome.");
  return chromium.launch({ executablePath, headless: true });
}

export function serveReader(root = buildRoot, prefix = "") {
  const { files } = validateStaticReader(root);
  const base = prefix + "/";
  return Bun.serve({
    hostname: "127.0.0.1", port: 0,
    fetch(request) {
      const { pathname } = new URL(request.url);
      if (!pathname.startsWith(base)) return new Response("Outside reader", { status: 404 });
      const route = pathname.slice(base.length) || "index";
      // Serve the same HTML files as the portable artifact on a clean-URL host.
      const name = route.includes(".") ? route : route + ".html";
      if (!files.has(name)) return new Response("Missing asset", { status: 404 });
      return new Response(Bun.file(path.join(root, name)));
    },
  });
}
