import { expect, test } from "bun:test";
import { createShelf, shelfKey } from "../src/journey/shelf.ts";

const archive = [{ year: 1115, title: "金朝" }, { year: 1135, title: "宋徽宗" }];
function memory() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
  };
}

test("two open books preserve one another's bookmarks, progress and notes", () => {
  const disk = memory();
  const a = createShelf(archive, disk);
  const b = createShelf(archive, disk);
  a.update((s) => { s.saved.push(1115); s.steps[1115] = 3; });
  b.update((s) => { s.saved.unshift(1135); s.done.push(1135); });
  a.recordNote(1115, "", "出发");
  b.recordNote(1135, "", "完成");
  a.update((s) => { s.places[1115] = 2; });
  const check = createShelf(archive, disk);
  expect(check.state.saved).toEqual([1135, 1115]);
  expect(check.state.steps).toEqual({ 1115: 3 });
  expect(check.state.places).toEqual({ 1115: 2 });
  expect(check.state.done).toEqual([1135]);
  expect(check.state.notes).toEqual({ 1115: "出发", 1135: "完成" });
  expect(check.noteYears()).toEqual([1115, 1135]);
  expect(check.exportNotes()).toContain("1135 年  宋徽宗\n\n完成");
});

test("conflicting note edits stay separate across a reload and merge with the latest revision", () => {
  const disk = memory(), session = memory();
  const a = createShelf(archive, disk);
  const b = createShelf(archive, disk, session);
  a.recordNote(1115, "", "初稿");
  expect(b.recordNote(1115, "", "第二页")).toBeFalse();
  expect(b.exportNotes()).toContain("本页待合并的草稿\n\n第二页");
  const restored = createShelf(archive, disk, session);
  expect(restored.drafts.get(1115)).toBe("第二页");
  expect(createShelf(archive, disk).drafts.has(1115)).toBeFalse();
  a.recordNote(1115, "初稿", "修订");
  restored.resolveNote(1115, true);
  a.refresh();
  expect(a.state.notes[1115]).toBe("修订\n\n第二页");
  expect(createShelf(archive, disk, session).drafts.size).toBe(0);
  expect(restored.recordNote(1115, "初稿", "")).toBeFalse();
  restored.resolveNote(1115, false);
  expect(restored.state.notes[1115]).toBe(a.state.notes[1115]);
});

test("a failed merge still exports both notes and retains the separate draft for recovery", () => {
  const disk = memory(), session = memory();
  createShelf(archive, disk).recordNote(1115, "", "初稿");
  const limited = createShelf(archive, {
    getItem: disk.getItem, setItem: () => { throw new Error("QuotaExceededError"); },
  }, session);
  limited.recordNote(1115, "", "新想法");
  limited.resolveNote(1115, true);
  expect(limited.persistent).toBeFalse();
  expect(limited.exportNotes()).toContain("初稿\n\n新想法");
  const recovered = createShelf(archive, disk, session);
  expect(recovered.drafts.get(1115)).toBe("新想法");
  expect(recovered.state.notes[1115]).toBe("初稿");
});

test("blocked browser storage keeps edits in memory with an explicit export path", () => {
  const fail = () => { throw new Error("unavailable"); };
  const blocked = createShelf(archive, { getItem: fail, setItem: fail });
  blocked.recordNote(1135, "", "暂存");
  expect(blocked.persistent).toBeFalse();
  expect(blocked.exportNotes()).toContain("暂存");
  const disk = memory();
  disk.setItem(shelfKey, '{"saved":[1115],"notes":{"1115":"保存的内容"}}');
  const quota = createShelf(archive, { getItem: disk.getItem, setItem: fail });
  quota.recordNote(1135, "", "不能写入");
  expect(quota.persistent).toBeFalse();
  expect(quota.state.saved).toEqual([1115]);
  expect(quota.exportNotes()).toContain("不能写入");
  expect(disk.getItem(shelfKey)).not.toContain("不能写入");
});
