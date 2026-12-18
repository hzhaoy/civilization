import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { commitFiles } from "./commit-files.ts";
import { shouldReplaceRawEpisode } from "./episode-sync.ts";
import { promotionFile } from "./entity-registry.ts";

// Only Markdown, the entity registry and compiled data participate.
function snapshot(root: string): Map<string, string> {
  const files = new Map<string, string>();
  function walk(directory: string) {
    const folder = path.join(root, directory);
    if (fs.lstatSync(folder).isSymbolicLink()) throw new Error(`Unexpected symlink: ${directory}`);
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      if (entry.name.startsWith(".")) continue;
      const name = directory + "/" + entry.name;
      if (entry.isDirectory()) walk(name);
      else if (name === promotionFile || name.endsWith(name.startsWith("data/") ? ".ts" : ".md")) {
        if (!entry.isFile()) throw new Error(`Expected a regular file: ${name}`);
        files.set(name, fs.readFileSync(path.join(root, name), "utf8"));
      }
    }
  }
  walk("knowledge");
  if (fs.existsSync(path.join(root, "data"))) walk("data");
  return files;
}

export async function archiveTransaction(root: string, work: (stage: string) => Promise<void>) {
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), "civilization-archive-"));
  try {
    const before = snapshot(root);
    for (const [name, text] of before) {
      const file = path.join(stage, name);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, text);
    }
    await work(stage);
    const after = snapshot(stage);
    const current = snapshot(root);
    if (current.size !== before.size || [...before].some(([name, text]) => current.get(name) !== text)) {
      throw new Error("Archive changed during update. No files installed. Please retry.");
    }
    for (const name of before.keys()) {
      if (!after.has(name)) throw new Error(`Unexpected deletion: ${name}`);
    }
    const outputs = new Map<string, string>();
    for (const [name, text] of after) {
      const original = before.get(name);
      if (text === original) continue;
      if (name.startsWith("knowledge/raw/") &&
          (!/^knowledge\/raw\/episodes\/\d{4}\.md$/.test(name) ||
            (original !== undefined && !shouldReplaceRawEpisode(original)))) {
        throw new Error(`Protected original: ${name}`);
      }
      outputs.set(path.join(root, name), text);
    }
    return commitFiles(outputs);
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
}

// Reuse the exact command-line compilers and gates. Only source code, installed
// dependencies and the candidate archive are available in the temporary workspace.
export async function validateArchive(stage: string) {
  const project = path.resolve(import.meta.dir, "..");
  for (const name of ["scripts", "src"]) {
    fs.cpSync(path.join(project, name), path.join(stage, name), { recursive: true });
  }
  fs.symlinkSync(path.join(project, "node_modules"), path.join(stage, "node_modules"), "junction");
  for (const [script, ...args] of [
    ["update-wiki-navigation"], ["build-wiki-data"], ["check-raw-episodes"], ["lint-wiki"],
    ["check-wiki-health"], ["update-wiki-navigation", "--check"], ["build-wiki-data", "--check"],
  ]) {
    const child = Bun.spawn([process.execPath, `scripts/${script}.ts`, ...args], {
      cwd: stage, stdout: "inherit", stderr: "inherit", env: { PATH: process.env.PATH },
    });
    if (await child.exited !== 0) throw new Error(`Failed archive validation: ${script}`);
  }
}
