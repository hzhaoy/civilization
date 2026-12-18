import type { JourneyShelf } from "./shelf.ts";

export function bindNoteEditor(root: HTMLElement, shelf: JourneyShelf, year: number, notice: () => void) {
  const field = root.querySelector("textarea")!;
  const prompt = root.querySelector<HTMLDivElement>("[data-note-conflict]")!;
  const saved = root.querySelector<HTMLElement>("[data-note-saved]")!;
  const status = root.querySelector<HTMLElement>("[data-note-status]")!;
  const value = () => shelf.state.notes[year] ?? "";
  let base = value();
  field.value = shelf.drafts.get(year) ?? base;

  function render() {
    notice();
    const conflict = shelf.drafts.has(year);
    prompt.hidden = !conflict;
    saved.textContent = conflict ? value() || "另一页清空了笔记。" : "";
    const message = conflict ? "另一页改动了同一篇笔记。你的草稿尚未合并。"
      : !shelf.persistent ? "浏览器未能保存。离开本页前请复制笔记或到书房导出。"
      : base !== value() ? "另一页更新了笔记。这里的编辑会作为草稿保留。"
      : base ? "已保存到此浏览器" : "输入后自动保存到此浏览器";
    if (status.textContent !== message) status.textContent = message;
  }

  field.oninput = () => {
    if (shelf.recordNote(year, base, field.value)) base = field.value;
    render();
  };
  for (const button of prompt.querySelectorAll<HTMLButtonElement>("[data-resolve-note]")) {
    button.onclick = () => {
      shelf.resolveNote(year, button.dataset.resolveNote === "merge");
      field.value = base = value();
      render();
      field.focus({ preventScroll: true });
    };
  }
  render();
  return () => {
    if (!field.isConnected) return;
    if (document.activeElement !== field && !shelf.drafts.has(year)) field.value = base = value();
    render();
  };
}

export function downloadNotes(shelf: JourneyShelf) {
  // Plain text is safe to open even if a note contains markup.
  const file = new Blob([shelf.exportNotes()], { type: "text/plain;charset=utf-8" });
  const anchor = document.createElement("a");
  anchor.href = URL.createObjectURL(file);
  anchor.download = "文明之旅-我的笔记.txt";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 30_000);
}
