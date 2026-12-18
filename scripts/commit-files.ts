import fs from "node:fs";
import path from "node:path";

type Change = { file: string; temporary: string; backup?: string };

/**
 * Prepare every file beside its destination, then rename. On an I/O error restore
 * the previous files in reverse order. Each rename is atomic on one filesystem.
 * Like any multi-file update this cannot cover a power loss or SIGKILL.
 */
export function commitFiles(
  outputs: Iterable<readonly [string, string]>,
  install: (source: string, target: string) => void = fs.renameSync,
): number {
  const prepared: Change[] = [];
  const applied: Change[] = [];
  const paths = new Set<string>();
  const cleanup = new Set<string>();
  try {
    for (const [file, content] of outputs) {
      const absolute = path.resolve(file);
      if (paths.has(absolute)) throw new Error(`Duplicate file in transaction: ${file}`);
      paths.add(absolute);
      const original = fs.lstatSync(file, { throwIfNoEntry: false });
      if (original && !original.isFile()) throw new Error(`Expected a regular file: ${file}`);
      if (original && fs.readFileSync(file, "utf8") === content) continue;
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const temporary = `${file}.${crypto.randomUUID()}.tmp`;
      cleanup.add(temporary);
      fs.writeFileSync(temporary, content, { flag: "wx", mode: original?.mode });
      const change: Change = { file, temporary };
      if (original) {
        change.backup = temporary + ".bak";
        fs.copyFileSync(file, change.backup, fs.constants.COPYFILE_EXCL);
        cleanup.add(change.backup);
      }
      prepared.push(change);
    }
    for (const change of prepared) {
      install(change.temporary, change.file);
      applied.push(change);
    }
    return applied.length;
  } catch (cause) {
    const failures: unknown[] = [];
    for (const { file, backup } of applied.reverse()) {
      try {
        if (backup) fs.renameSync(backup, file);
        else fs.unlinkSync(file);
      } catch (error) {
        if (backup) cleanup.delete(backup); // Keep the original for manual recovery.
        failures.push(error);
      }
    }
    if (failures.length) throw new AggregateError([cause, ...failures], "Rollback failed. Retained original backups.");
    throw cause;
  } finally {
    for (const file of cleanup) {
      try { fs.rmSync(file, { force: true }); }
      catch { console.warn(`Unable to remove transaction file ${file}`); }
    }
  }
}
