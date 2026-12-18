import { searchCatalog } from "../library.ts";
import type { EpisodeHeading } from "../types.ts";

type Render = (items: readonly EpisodeHeading[]) => string;

// Store only the current directory entry's filters. The search dialog is
// ephemeral and never replaces the list beneath it or writes to the shelf.
export function bindFilters(root: HTMLElement, render: Render, remember = false) {
  const input = root.querySelector("input")!;
  const [decade, topic] = root.querySelectorAll("select");
  const results = root.querySelector<HTMLElement>(".results")!;
  const status = root.querySelector<HTMLElement>("[data-result-count]")!;
  const reset = root.querySelector<HTMLButtonElement>("[data-reset-search]")!;
  const restored = remember && history.state?.journeyFilters;
  if (typeof restored?.text === "string") input.value = restored.text;
  for (const [picker, value] of [[decade, restored?.decade], [topic, restored?.topic]] as const) {
    if (picker && typeof value === "string" && [...picker.options].some((opt) => opt.value === value)) {
      picker.value = value;
    }
  }

  function save(year?: number) {
    if (!remember) return;
    const journeyFilters = { text: input.value, decade: decade?.value, topic: topic?.value, year };
    try {
      history.replaceState({ ...history.state, journeyFilters }, "");
    } catch { /* Searching still works if the browser restricts history. */ }
  }
  let version = 0;
  function update(returnTo?: number) {
    const request = ++version;
    const from = Number(decade?.value);
    reset.hidden = !input.value && !topic?.value && !from;
    const current = () => results.isConnected && request === version;
    const renderResults = (matches: EpisodeHeading[]) => {
      if (!current()) return;
      const found = from ? matches.filter(({ year }) => year >= from && year < from + 10) : matches;
      results.removeAttribute("aria-busy");
      results.inert = false;
      results.innerHTML = render(found.reverse());
      results.scrollTop = 0;
      status.textContent = "共 " + found.length + " 集";
      if (Number.isInteger(returnTo)) {
        const entry = results.querySelector<HTMLAnchorElement>('[href="#read/' + returnTo + '"]');
        entry?.focus({ preventScroll: true });
        entry?.scrollIntoView({ block: "nearest" });
      }
    };
    const matches = searchCatalog({ theme: "全部", searchTerm: input.value, topic: topic?.value });
    if (Array.isArray(matches)) return renderResults(matches);
    results.inert = true;
    results.setAttribute("aria-busy", "true");
    status.textContent = "正在检索…";
    matches.then(renderResults).catch(() => {
      if (!current()) return;
      results.inert = false;
      results.removeAttribute("aria-busy");
      status.textContent = "检索内容暂时无法载入";
      results.innerHTML = '<button class="btn" type="button">重新检索</button>';
      results.querySelector("button")!.onclick = () => update(returnTo);
    });
  }

  const changed = (event: Event) => {
    if (event instanceof InputEvent && event.isComposing) return;
    save();
    update();
  };
  input.addEventListener("input", changed);
  input.addEventListener("compositionend", changed);
  for (const picker of [decade, topic]) picker?.addEventListener("change", changed);
  reset.onclick = () => {
    input.value = "";
    if (decade) decade.value = "";
    if (topic) topic.value = "";
    save();
    update();
    input.focus();
  };
  results.addEventListener("click", (event) => {
    const entry = event.target instanceof Element && event.target.closest<HTMLAnchorElement>("a.entry");
    if (entry && !event.ctrlKey && !event.metaKey && !event.shiftKey) save(Number(entry.hash.split("/")[1]));
  });
  input.onkeydown = (event) => {
    if (event.isComposing || event.keyCode === 229 || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "Escape" && root instanceof HTMLDialogElement) {
      event.preventDefault();
      root.close();
      return;
    }
    if (results.inert || !["Enter", "ArrowDown"].includes(event.key)) return;
    const first = results.querySelector<HTMLAnchorElement>("a.entry");
    if (!first) return;
    event.preventDefault();
    if (event.key === "Enter" && results.childElementCount === 1) first.click();
    else first.focus();
  };
  update(restored?.year);
}
