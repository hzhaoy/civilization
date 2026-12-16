import { graphPageData } from "../data/graph-page-data.ts";
import { enableDraggableGraphs } from "./graph-drag.ts";
import { layoutRadialGraph, layoutThemeOverview } from "./graph-layout.ts";
import { renderGraphMarkup } from "./graph-markup.ts";
import {
  buildGraphIndex,
  filterGraphView,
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

const index = buildGraphIndex(graphPageData.graph);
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
for (const input of [yearFrom, yearTo]) {
  input.min = String(graphPageData.yearBounds.first);
  input.max = String(graphPageData.yearBounds.last);
}

let statusNotice: string | null = null;
let state: GraphPageState = validateInitialState(parseGraphState(window.location.search));
let focusHistory: string[] = [];

function graphFilters(): GraphFilters {
  return {
    theme: state.theme,
    types: effectiveTypes(),
    from: state.from,
    to: state.to,
  };
}

function baseView(): GraphView {
  return state.focus
    ? getFocusedNeighborhood(index, state.focus, 40)
    : getThemeOverview(index, 80);
}

function currentVisibleView(): GraphView {
  return filterGraphView(index, baseView(), graphFilters());
}

function currentPositions(view: GraphView) {
  if (state.focus) {
    return layoutRadialGraph(view.nodes, state.focus);
  }
  return layoutThemeOverview(view.nodes, themeAnchors);
}

function replaceUrl(): void {
  const query = serializeGraphState(state);
  history.replaceState(null, "", `${window.location.pathname}${query}`);
}

function renderTypeFilters(): void {
  const selectedTypes = new Set(state.types);
  const everyType = allTypesSelected(selectedTypes);
  typeFilters.innerHTML = `
    <legend>节点类型</legend>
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
    searchResults.innerHTML = '<p class="graph-empty-note">输入关键词后可直接跳转到节点。</p>';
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
  const focus = state.focus ? index.nodesById.get(state.focus) : null;
  const activeFilters = [
    state.theme ? `主题：${state.theme}` : "",
    effectiveTypes() ? `类型：${[...state.types].map((type) => graphTypeLabels[type]).join("、")}` : "",
    state.from !== undefined || state.to !== undefined
      ? `年份：${state.from ?? "最早"}-${state.to ?? "最新"}`
      : "",
  ].filter(Boolean);
  graphStatus.textContent =
    statusNotice ??
    `${focus ? `焦点：${focus.label}` : "主题总览"} · ${view.nodes.length} 个节点 · ${
      view.edges.length
    } 条关系${activeFilters.length > 0 ? ` · ${activeFilters.join(" · ")}` : ""}`;
  statusNotice = null;
  graphBack.disabled = focusHistory.length === 0 && !state.focus;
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
  if (!focus) {
    graphDetail.innerHTML = `
      <section class="graph-detail-section">
        <h2>从主题总览开始</h2>
        <p>点击任意节点可进入一层邻域；筛选条件会同步到 URL，便于刷新或分享。</p>
      </section>
      <section class="graph-detail-section">
        <h3>当前范围</h3>
        <p>剧集、主题、人物、地点、制度和事件之间的双向链接。</p>
      </section>
    `;
    return;
  }

  graphDetail.innerHTML = `
    <section class="graph-detail-section">
      <p>${escapeHtml(graphTypeLabels[focus.type])}</p>
      <h2>${escapeHtml(focus.label)}</h2>
      <p>${escapeHtml(focus.subtitle)}</p>
    </section>
    <section class="graph-detail-section">
      <h3>${focus.type === "episode" ? "阅读入口" : "共同出现于"}</h3>
      <div class="graph-detail-links">${renderEpisodeLinks(focus)}</div>
    </section>
    ${
      focus.type === "episode" && focus.year !== undefined
        ? `
          <section class="graph-detail-section">
            <a href="${readerUrl(focus.year)}">回到 ${focus.year} 年阅读页</a>
          </section>
        `
        : ""
    }
  `;
}

function centerGraphOnNode(nodeId: string | undefined): void {
  if (!nodeId) return;
  window.requestAnimationFrame(() => {
    const graph = graphCanvas.querySelector<HTMLElement>("[data-draggable-graph]");
    const node = [...graphCanvas.querySelectorAll<HTMLElement>("[data-graph-node]")]
      .find((candidate) => candidate.dataset.graphNode === nodeId);
    if (!graph || !node) return;

    const maximumLeft = Math.max(0, graphCanvas.scrollWidth - graphCanvas.clientWidth);
    const maximumTop = Math.max(0, graphCanvas.scrollHeight - graphCanvas.clientHeight);
    graphCanvas.scrollTo({
      left: Math.min(maximumLeft, Math.max(0, node.offsetLeft - graphCanvas.clientWidth / 2)),
      top: Math.min(maximumTop, Math.max(0, node.offsetTop - graphCanvas.clientHeight / 2)),
      behavior: "auto",
    });
  });
}

function renderGraph(): void {
  const view = currentVisibleView();
  const positions = currentPositions(view);
  graphCanvas.innerHTML = renderGraphMarkup(view, { mode: "global", positions });
  enableDraggableGraphs(graphCanvas);
  renderDetail();
  renderStatus(view);
  replaceUrl();
  centerGraphOnNode(view.focus?.id);
}

function renderAll(): void {
  renderControls();
  renderSearchResults();
  renderGraph();
}

function setFocus(focusId: string, recordHistory = true): void {
  if (!index.nodesById.has(focusId)) {
    statusNotice = "节点不存在或已更名。";
    renderGraph();
    return;
  }
  if (recordHistory && state.focus && state.focus !== focusId) {
    focusHistory = [...focusHistory, state.focus];
  }
  state = { ...state, focus: focusId };
  renderGraph();
}

function resetGraph(): void {
  state = { types: new Set<GraphNodeType>() };
  focusHistory = [];
  graphSearch.value = "";
  renderAll();
}

function goBack(): void {
  const previous = focusHistory.at(-1);
  focusHistory = focusHistory.slice(0, -1);
  state = { ...state, focus: previous };
  renderGraph();
}

function updateTypesFromControls(): void {
  const checked = [
    ...typeFilters.querySelectorAll<HTMLInputElement>('input[name="graph-type"]:checked'),
  ]
    .map((input) => input.value as GraphNodeType)
    .filter((type) => graphNodeTypes.includes(type));
  state = {
    ...state,
    types: checked.length === graphNodeTypes.length ? new Set() : new Set(checked),
  };
  renderAll();
}

function updateThemeFromControls(): void {
  const checked = themeFilters.querySelector<HTMLInputElement>('input[name="graph-theme"]:checked');
  state = { ...state, theme: checked?.value || undefined };
  renderAll();
}

function updateYearRange(): void {
  state = {
    ...state,
    from: parseInputYear(yearFrom.value),
    to: parseInputYear(yearTo.value),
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

  const expandButton = closestButton(event, "[data-graph-expand-type]");
  if (expandButton) {
    state = {
      ...state,
      types: new Set([dataValue(expandButton, "graphExpandType") as GraphNodeType]),
    };
    renderAll();
    return;
  }

  if (closestButton(event, "[data-graph-reset]")) resetGraph();
});

graphCanvas.addEventListener("keydown", moveGraphKeyboardFocus);

searchResults.addEventListener("click", (event) => {
  const button = closestButton(event, "[data-search-focus]");
  if (button) setFocus(dataValue(button, "searchFocus"));
});

graphSearch.addEventListener("input", renderSearchResults);
graphSearch.addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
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

renderAll();
