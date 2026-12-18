import { graphPageData, network } from "../data/graph-page-data.ts";
import { enableDraggableGraphs } from "./graph-drag.ts";
import { fitGraphToGrid, graphGrid } from "./graph-fit.ts";
import { layoutRadialGraph, layoutThemeOverview } from "./graph-layout.ts";
import { renderGraphMarkup } from "./graph-markup.ts";
import {
  buildGraphIndex,
  getFocusedNeighborhood,
  getThemeOverview,
  searchGraphNodes,
  type GraphFilters,
  type GraphView,
} from "./graph-query.ts";
import { parseGraphState, serializeGraphState, type GraphPageState } from "./graph-state.ts";
import type { GraphNode, GraphNodeType } from "./types.ts";

const graphTypeLabels = {
  episode: "剧集",
  theme: "主题",
  person: "人物",
  place: "地点",
  institution: "制度",
  event: "事件",
} as const satisfies Readonly<Record<GraphNodeType, string>>;

const graphNodeTypes: readonly GraphNodeType[] = [
  "episode",
  "theme",
  "person",
  "place",
  "institution",
  "event",
];

const aliases = new Map<string, readonly string[]>();
const descriptions = new Map<string, string>();
for (const [id, summary, names] of network.nodes) {
  if (names?.length) aliases.set(id, names);
  if (summary) descriptions.set(id, summary);
}
const index = buildGraphIndex(graphPageData.graph, aliases);
const themeAnchors = index.data.nodes.filter((node) => node.type === "theme");

function requiredElement<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`Missing required element: ${selector}`);
  return element;
}

function closestButton(event: Event, selector: string): HTMLButtonElement | null {
  return event.target instanceof Element ? event.target.closest<HTMLButtonElement>(selector) : null;
}

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function readerUrl(year: number): string {
  return `./index.html?year=${year}#reader`;
}

function dataValue(element: HTMLElement, key: string): string {
  const value = element.dataset[key];
  if (value === undefined) throw new Error(`Missing data-${key} on interactive element`);
  return value;
}

function parseInputYear(value: string): number | undefined {
  if (value.trim() === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) && Number.isInteger(parsed) ? parsed : undefined;
}

function effectiveTypes(): ReadonlySet<GraphNodeType> | undefined {
  return state.types.size > 0 ? state.types : undefined;
}

function allTypesSelected(types: ReadonlySet<GraphNodeType>): boolean {
  return types.size === 0 || graphNodeTypes.every((type) => types.has(type));
}

function validateInitialState(parsed: GraphPageState): GraphPageState {
  if (!parsed.focus) return parsed;
  if (index.nodesById.has(parsed.focus)) return parsed;
  statusNotice = "节点不存在或已更名，已切换到图谱总览。";
  return { ...parsed, focus: undefined };
}

const graphSearch = requiredElement<HTMLInputElement>("#graph-search");
const searchResults = requiredElement<HTMLElement>("#graph-search-results");
const typeFilters = requiredElement<HTMLFieldSetElement>("#graph-type-filters");
const themeFilters = requiredElement<HTMLFieldSetElement>("#graph-theme-filters");
const yearFrom = requiredElement<HTMLInputElement>("#graph-year-from");
const yearTo = requiredElement<HTMLInputElement>("#graph-year-to");
const graphReset = requiredElement<HTMLButtonElement>("#graph-reset");
const graphBack = requiredElement<HTMLButtonElement>("#graph-back");
const graphStatus = requiredElement<HTMLElement>("#graph-status");
const graphCanvas = requiredElement<HTMLElement>("#graph-canvas");
const graphDetail = requiredElement<HTMLElement>("#graph-detail");
const toggle = requiredElement<HTMLButtonElement>("#toggle-filters");
const controls = requiredElement<HTMLElement>(".graph-controls");
const previous = requiredElement<HTMLButtonElement>("#graph-prev");
const next = requiredElement<HTMLButtonElement>("#graph-next");
const counter = requiredElement<HTMLElement>("#graph-page");
const phone = window.matchMedia("(max-width: 760px)");
yearFrom.placeholder = String(graphPageData.yearBounds.first);
yearTo.placeholder = String(graphPageData.yearBounds.last);
for (const input of [yearFrom, yearTo]) {
  input.min = String(graphPageData.yearBounds.first);
  input.max = String(graphPageData.yearBounds.last);
}

let statusNotice: string | null = null;
let state: GraphPageState = validateInitialState(parseGraphState(window.location.search));
let renderedGrid = "";
let depth = Number(history.state?.depth) || 0;

function graphFilters(): GraphFilters {
  return {
    theme: state.theme,
    types: effectiveTypes(),
    from: state.from,
    to: state.to,
  };
}

function currentVisibleView(limit: number): GraphView {
  const filters = graphFilters();
  return state.focus
    ? getFocusedNeighborhood(index, state.focus, limit - 1, filters, state.page)
    : getThemeOverview(index, limit, filters, state.page);
}

function currentPositions(view: GraphView) {
  if (state.focus) {
    return layoutRadialGraph(view.nodes, state.focus);
  }
  return layoutThemeOverview(view.nodes, themeAnchors);
}

function replaceUrl(): void {
  const query = serializeGraphState(state);
  history.replaceState({ depth }, "", `${window.location.pathname}${query}`);
}

function renderTypeFilters(): void {
  const selectedTypes = new Set(state.types);
  const everyType = allTypesSelected(selectedTypes);
  typeFilters.innerHTML = `
    <legend>关联类型</legend>
    ${graphNodeTypes
      .map((type) => {
        const checked = everyType || selectedTypes.has(type);
        return `
          <label class="graph-filter-option${checked ? " is-active" : ""}">
            <input type="checkbox" name="graph-type" value="${type}" ${checked ? "checked" : ""} />
            <span>${graphTypeLabels[type]}</span>
          </label>
        `;
      })
      .join("")}
  `;
}

function renderThemeFilters(): void {
  const selectedTheme = state.theme ?? "";
  themeFilters.innerHTML = `
    <legend>主题</legend>
    <label class="graph-filter-option${selectedTheme === "" ? " is-active" : ""}">
      <input type="radio" name="graph-theme" value="" ${selectedTheme === "" ? "checked" : ""} />
      <span>全部主题</span>
    </label>
    ${graphPageData.themes
      .map(
        (theme) => `
          <label class="graph-filter-option${selectedTheme === theme.name ? " is-active" : ""}">
            <input
              type="radio"
              name="graph-theme"
              value="${escapeHtml(theme.name)}"
              ${selectedTheme === theme.name ? "checked" : ""}
            />
            <span>${escapeHtml(theme.name)}</span>
            <small>${theme.linkedYears.length} 集</small>
          </label>
        `,
      )
      .join("")}
  `;
}

function renderControls(): void {
  renderTypeFilters();
  renderThemeFilters();
  yearFrom.value = state.from === undefined ? "" : String(state.from);
  yearTo.value = state.to === undefined ? "" : String(state.to);
}

function renderSearchResults(): void {
  const term = graphSearch.value.trim();
  if (!term) {
    searchResults.replaceChildren();
    return;
  }

  const results = searchGraphNodes(index, term, 20);
  if (results.length === 0) {
    searchResults.innerHTML = '<p class="graph-empty-note">没有匹配节点。</p>';
    return;
  }

  searchResults.innerHTML = results
    .map(
      (node) => `
        <button class="graph-search-result" type="button" data-search-focus="${escapeHtml(node.id)}">
          <span>${escapeHtml(node.label)}</span>
          <small>${escapeHtml(graphTypeLabels[node.type])}</small>
        </button>
      `,
    )
    .join("");
}

function renderStatus(view: GraphView): void {
  const page = view.pagination?.page ?? 1;
  const pages = view.pagination?.pages ?? 1;
  state = { ...state, page: page > 1 ? page : undefined };
  const filters = [state.theme, effectiveTypes() && "类型", (state.from || state.to) && "年份"].filter(Boolean);
  toggle.textContent = filters.length ? "筛选 (" + filters.length + ")" : "筛选";
  const label = state.focus ? "一层关联" : filters.length ? "筛选结果" : "主题总览";
  graphStatus.textContent = statusNotice ?? (state.from && state.to && state.from > state.to
    ? "起始年份应早于或等于结束年份"
    : `${label} · ${view.nodes.length} 个节点`);
  statusNotice = null;
  graphBack.disabled = depth === 0 && !state.focus;
  previous.disabled = page === 1;
  next.disabled = page === pages;
  counter.textContent = page + " / " + pages;
}

function renderEpisodeLinks(node: GraphNode): string {
  const years = node.type === "episode" && node.year !== undefined
    ? [node.year]
    : node.linkedEpisodeYears;
  if (years.length === 0) return "<p>暂无关联剧集。</p>";
  return years
    .map((year) => {
      const episode = index.nodesById.get(`episode:${year}`);
      const label = episode ? `${year} · ${episode.subtitle}` : String(year);
      return `<a href="${readerUrl(year)}">${escapeHtml(label)}</a>`;
    })
    .join("");
}

function renderDetail(): void {
  const focus = state.focus ? index.nodesById.get(state.focus) : null;
  graphDetail.classList.toggle("is-open", !!focus);
  graphDetail.scrollTop = 0;
  if (!focus) {
    graphDetail.innerHTML = `
      <section class="graph-detail-section">
        <small>探索线索</small>
        <h2>从一个节点出发</h2>
        <p>选择一个年份，看看当年登场的人物。再点一个人，沿着他的一生读下去。</p>
        <a class="explore" href="./atlas">浏览全景图谱 ↗</a>
      </section>
      <section class="graph-detail-section">
        <h3>从这里开始</h3>
        <div class="graph-detail-links">
          ${["person:王安石", "event:靖康之变", "episode:" + graphPageData.yearBounds.last]
            .map((id) => index.nodesById.get(id))
            .filter((node): node is GraphNode => !!node)
            .map((node) => `<button type="button" data-search-focus="${escapeHtml(node.id)}">${escapeHtml(node.label)}<small>${graphTypeLabels[node.type]} →</small></button>`).join("")}
        </div>
      </section>
    `;
    return;
  }
  const description = descriptions.get(focus.id);
  const names = aliases.get(focus.id);
  const link = focus.year ? "./atlas#local/" + focus.year : "./atlas";
  graphDetail.innerHTML = `
    <section class="graph-detail-section">
      <small>${graphTypeLabels[focus.type]} · ${focus.linkedEpisodeYears.length} 集</small>
      <h2>${escapeHtml(focus.label)}</h2>
      ${names ? `<p>别名 · ${escapeHtml(names.join("、"))}</p>` : ""}
      ${description ? `<p>${escapeHtml(description)}</p>` : ""}
      <a class="explore" href="${link}">${focus.year ? "探索本集图谱" : "浏览全景图谱"} ↗</a>
    </section>
    <section class="graph-detail-section">
      <h3>${focus.year ? "阅读本集" : "关联剧集"}</h3>
      <div class="graph-detail-links">${renderEpisodeLinks(focus)}</div>
    </section>
  `;
}

function grid() {
  return graphGrid(graphCanvas.clientWidth, graphCanvas.clientHeight, !!state.focus);
}

function renderGraph(): void {
  const size = grid();
  renderedGrid = phone.matches ? "mobile" : JSON.stringify(size);
  const view = currentVisibleView(phone.matches ? 20 : size.capacity);
  graphCanvas.innerHTML = renderGraphMarkup(view, {
    mode: "global",
    surface: phone.matches ? "list" : "canvas",
    positions: phone.matches ? [] : fitGraphToGrid(currentPositions(view), size),
  });
  if (!phone.matches) enableDraggableGraphs(graphCanvas);
  renderDetail();
  renderStatus(view);
  replaceUrl();
}

function renderAll(): void {
  renderControls();
  renderSearchResults();
  renderGraph();
}

function showFilters(open: boolean): void {
  controls.classList.toggle("is-open", open);
  toggle.setAttribute("aria-expanded", String(open));
}

function setFocus(focusId: string): void {
  if (!index.nodesById.has(focusId)) {
    statusNotice = "节点不存在或已更名。";
    renderGraph();
    return;
  }
  if (state.focus !== focusId) {
    history.pushState({ depth: ++depth }, "", location.href);
    state = { ...state, focus: focusId, page: undefined };
  }
  graphSearch.value = "";
  searchResults.replaceChildren();
  showFilters(false);
  renderGraph();
  if (matchMedia("(max-width: 980px)").matches) {
    graphDetail.focus({ preventScroll: true });
    graphBack.scrollIntoView({ block: "start", behavior: "instant" });
  } else {
    graphCanvas.querySelector<HTMLElement>('[aria-current="true"]')?.focus({ preventScroll: true });
  }
}

function resetGraph(): void {
  state = { types: new Set<GraphNodeType>() };
  depth = 0;
  showFilters(false);
  graphSearch.value = "";
  renderAll();
}

function goBack(): void {
  if (depth > 0) return history.back();
  state = { ...state, focus: undefined, page: undefined };
  renderGraph();
}

function refreshFilters(): void {
  for (const input of controls.querySelectorAll<HTMLInputElement>(".graph-filter-option input")) {
    input.closest("label")?.classList.toggle("is-active", input.checked);
  }
  state = { ...state, page: undefined };
  renderGraph();
}

function updateTypesFromControls(): void {
  const checked = [
    ...typeFilters.querySelectorAll<HTMLInputElement>('input[name="graph-type"]:checked'),
  ]
    .map((input) => input.value as GraphNodeType)
    .filter((type) => graphNodeTypes.includes(type));
  if (!checked.length) {
    statusNotice = "请至少保留一种关联类型";
    renderTypeFilters();
    renderGraph();
    return;
  }
  state = {
    ...state,
    types: checked.length === graphNodeTypes.length ? new Set() : new Set(checked),
  };
  refreshFilters();
}

function updateThemeFromControls(): void {
  const checked = themeFilters.querySelector<HTMLInputElement>('input[name="graph-theme"]:checked');
  state = { ...state, theme: checked?.value || undefined };
  refreshFilters();
}

function updateYearRange(): void {
  state = {
    ...state,
    from: parseInputYear(yearFrom.value),
    to: parseInputYear(yearTo.value),
    page: undefined,
  };
  renderGraph();
}

function moveGraphKeyboardFocus(event: KeyboardEvent): void {
  if (event.target instanceof HTMLInputElement) return;
  if (event.key === "Escape") {
    event.preventDefault();
    goBack();
    return;
  }
  const keys = ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"];
  if (!keys.includes(event.key)) return;

  const buttons = [...graphCanvas.querySelectorAll<HTMLButtonElement>("[data-graph-node]")];
  if (buttons.length === 0) return;
  event.preventDefault();
  const currentIndex = buttons.indexOf(document.activeElement as HTMLButtonElement);
  const delta = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : -1;
  const nextIndex = currentIndex < 0 ? 0 : (currentIndex + delta + buttons.length) % buttons.length;
  buttons[nextIndex]?.focus();
}

graphCanvas.addEventListener("click", (event) => {
  const nodeButton = closestButton(event, "[data-graph-node]");
  if (nodeButton) {
    setFocus(dataValue(nodeButton, "graphNode"));
    return;
  }

  if (closestButton(event, "[data-graph-reset]")) resetGraph();
});

graphCanvas.addEventListener("keydown", moveGraphKeyboardFocus);

document.addEventListener("click", (event) => {
  const button = closestButton(event, "[data-search-focus]");
  if (button) setFocus(dataValue(button, "searchFocus"));
  else if (!(event.target instanceof Element && event.target.closest(".graph-search-box"))) searchResults.replaceChildren();
});

graphSearch.addEventListener("input", renderSearchResults);
graphSearch.addEventListener("focus", renderSearchResults);
graphSearch.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || event.isComposing) return;
  const firstResult = searchResults.querySelector<HTMLButtonElement>("[data-search-focus]");
  if (!firstResult) return;
  event.preventDefault();
  setFocus(dataValue(firstResult, "searchFocus"));
});

typeFilters.addEventListener("change", updateTypesFromControls);
themeFilters.addEventListener("change", updateThemeFromControls);
yearFrom.addEventListener("input", updateYearRange);
yearTo.addEventListener("input", updateYearRange);
graphReset.addEventListener("click", resetGraph);
graphBack.addEventListener("click", goBack);

toggle.addEventListener("click", () => showFilters(!controls.classList.contains("is-open")));
requiredElement("#apply-filters").addEventListener("click", () => {
  showFilters(false);
  toggle.focus();
});
for (const [button, step] of [[previous, -1], [next, 1]] as const) {
  button.addEventListener("click", () => {
    state = { ...state, page: (state.page ?? 1) + step };
    renderGraph();
  });
}
window.addEventListener("popstate", () => {
  depth = Number(history.state?.depth) || 0;
  state = validateInitialState(parseGraphState(location.search));
  graphSearch.value = "";
  renderAll();
});
renderAll();
new ResizeObserver(() => {
  const key = phone.matches ? "mobile" : JSON.stringify(grid());
  if (key !== renderedGrid) renderGraph();
}).observe(graphCanvas);
