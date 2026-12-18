import { readerContext as readerData } from "../data/reader-context.ts";
import { createEntityIndex } from "./entity-index.ts";
import { catalog as episodes, searchCatalog, loadEpisode, peekEpisode, loadEntities } from "./library.ts";
import { displayTitle, heroContent, landingOptions, milestoneYears, programSpecials, yearCards } from "./landing.ts";
import { escapeHtml, officialLink } from "./journey/state.ts";
import { enableDraggableGraphs } from "./graph-drag.ts";
import { renderGraphMarkup } from "./graph-markup.ts";
import {
  buildGraphIndex,
  getEpisodeNeighborhood,
  getFocusedNeighborhood,
  type GraphIndex,
} from "./graph-query.ts";
import type { Entity, GraphNode, GraphNodeType, EpisodeHeading, Theme, Topic } from "./types.ts";

export function selectInitialEpisode<T extends EpisodeHeading>(
  episodes: readonly T[],
  requestedYear?: string | number | null,
): T {
  const latestEpisode = episodes.at(-1);
  if (!latestEpisode) throw new Error("The wiki must contain at least one episode");

  if (requestedYear === undefined || requestedYear === null || requestedYear === "") {
    return latestEpisode;
  }

  return episodes.find((episode) => episode.year === Number(requestedYear)) ?? latestEpisode;
}

export function buildYearSearch(search: string, year: number): string {
  const params = new URLSearchParams(search);
  params.set("year", String(year));
  return `?${params.toString()}`;
}

export interface ContentBasisPresentation {
  readonly title: string;
  readonly description: string;
}

export function getContentBasis(): ContentBasisPresentation {
  return {
    title: "据官方文稿整理",
    description: "本页忠实结构化节目官方文稿，并已通过页面结构和逐字引用校验。",
  };
}

export interface DisclosureState {
  readonly visibleCount: number;
  readonly hiddenCount: number;
  readonly expanded: boolean;
}

export function getDisclosureState(
  total: number,
  limit: number,
  expanded: boolean,
): DisclosureState {
  const canExpand = total > limit;
  const isExpanded = canExpand && expanded;
  const visibleCount = isExpanded ? total : Math.min(total, limit);
  return {
    visibleCount,
    hiddenCount: total - visibleCount,
    expanded: isExpanded,
  };
}

function requiredElement<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`Missing required element: ${selector}`);
  return element;
}

function dataValue(element: HTMLElement, key: string): string {
  const value = element.dataset[key];
  if (value === undefined) throw new Error(`Missing data-${key} on interactive element`);
  return value;
}

function closestButton(event: Event, selector: string): HTMLButtonElement | null {
  return event.target instanceof Element ? event.target.closest<HTMLButtonElement>(selector) : null;
}

function moveGraphKeyboardFocus(event: KeyboardEvent, container: HTMLElement): void {
  if (event.target instanceof HTMLInputElement) return;
  const keys = ["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"];
  if (!keys.includes(event.key)) return;

  const buttons = [...container.querySelectorAll<HTMLButtonElement>("[data-graph-node]")];
  if (buttons.length === 0) return;

  event.preventDefault();
  const currentIndex = buttons.indexOf(document.activeElement as HTMLButtonElement);
  const delta = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : -1;
  const nextIndex = currentIndex < 0 ? 0 : (currentIndex + delta + buttons.length) % buttons.length;
  buttons[nextIndex]?.focus();
}

function initializeReader(): void {
const earlier = requiredElement<HTMLButtonElement>("#earlier");
const later = requiredElement<HTMLButtonElement>("#later");
const programStats = requiredElement<HTMLElement>("#program-stats");
const programScreenContent = requiredElement<HTMLElement>("#program-screen-content");
const episodeDecade = requiredElement<HTMLSelectElement>("#episode-decade");
const programYearAxis = requiredElement<HTMLElement>("#program-year-axis");
const episodeSearch = requiredElement<HTMLInputElement>("#episode-search");
const episodeThemeFilter = requiredElement<HTMLSelectElement>("#episode-theme-filter");
const episodeFilterClear = requiredElement<HTMLButtonElement>("#episode-filter-clear");
const episodeFilterStatus = requiredElement<HTMLElement>("#episode-filter-status");
const episodeTopicFilter = requiredElement<HTMLButtonElement>("#episode-topic-filter");
const heroMiniTimeline = requiredElement<HTMLElement>("#hero-mini-timeline");
const entitySearch = requiredElement<HTMLInputElement>("#entity-search");
const episodeDetail = requiredElement<HTMLElement>("#episode-detail");
const relationGraph = requiredElement<HTMLElement>("#relation-graph");
const localGraphDetail = requiredElement<HTMLElement>("#local-graph-detail");
const atlasLink = requiredElement<HTMLAnchorElement>("#atlas-link");
const globalGraphLink = requiredElement<HTMLAnchorElement>("#global-graph-link");
const localGraphHome = requiredElement<HTMLButtonElement>("[data-local-graph-home]");
const themeMap = requiredElement<HTMLElement>("#theme-map");
const themePaths = requiredElement<HTMLElement>("#theme-paths");
const topicPaths = requiredElement<HTMLElement>("#topic-paths");
const entityIndex = requiredElement<HTMLElement>("#entity-index");
const entityDrawer = requiredElement<HTMLElement>("#entity-drawer");
const drawerBackdrop = requiredElement<HTMLElement>("#drawer-backdrop");
const backgroundRoots = [
  requiredElement<HTMLElement>("header.site-header"),
  requiredElement<HTMLElement>("main"),
  requiredElement<HTMLElement>("footer.site-footer"),
];

const byYear = new Map(episodes.map((entry) => [entry.year, entry]));
const themes: readonly Theme[] = readerData.themes;
const topics: readonly Topic[] = readerData.topics;
const firstPublishedEpisode = episodes[0];
if (!firstPublishedEpisode) throw new Error("The wiki must contain at least one episode");
const initialEpisode = selectInitialEpisode(
  episodes,
  new URLSearchParams(window.location.search).get("year"),
);
const firstPublishedYear = firstPublishedEpisode.year;
const latestPublishedYear = episodes.at(-1)?.year ?? firstPublishedYear;

let directory: ReturnType<typeof createEntityIndex> | undefined;
let pendingDirectory: Promise<void> | undefined;
let drawerRequest = 0;
let activeYear: number = initialEpisode.year;
atlasLink.href = `./atlas#local/${activeYear}`;
let activeEntity: Entity | null = null;
let localGraphFocusId: string | null = null;
let expandedGraphType: GraphNodeType | null = null;
let drawerReturnFocus: HTMLElement | null = null;
let selectedTheme = "全部";
let selectedTopic: string | null = null;
let searchTerm = "";
let entityLimit = 6;
let graphIndex: GraphIndex | null = null;
let graphLoadPromise: Promise<GraphIndex> | null = null;
let graphObserver: IntersectionObserver | null = null;

function truncateText(value: string, maxLength = 42): string {
  const normalized = value.replace(/\s+/g, " ").trim();
  return normalized.length > maxLength ? `${normalized.slice(0, maxLength)}…` : normalized;
}

function formatSourceLabel(key: string): string {
  const labels: Record<string, string> = {
    officialCourse: "得到课程",
    xiaoyuzhou: "小宇宙",
    applePodcasts: "Apple Podcasts",
  };
  return labels[key] ?? key;
}

function getEpisode(year: string | number): EpisodeHeading {
  return byYear.get(Number(year)) ?? initialEpisode;
}

function updateYearHistory(year: number, target: string): void {
  const search = buildYearSearch(window.location.search, year);
  if (window.location.search === search && window.location.hash === target) return;
  window.history.pushState({ year }, "", window.location.pathname + search + target);
}

function setActiveYear(
  year: string | number,
  target: "#top" | "#reader" | "#program-timeline" | null = "#reader",
): void {
  const episode = selectInitialEpisode(episodes, year);
  activeYear = episode.year;
  atlasLink.href = `./atlas#local/${activeYear}`;
  if (target) updateYearHistory(activeYear, target);
  localGraphFocusId = null;
  expandedGraphType = null;
  renderHeroBrowser();
  renderProgramTimeline();
  renderRelationGraph();
  renderDetail();
  if (target === "#reader") episodeDetail.focus({ preventScroll: true });
  if (target && target !== "#top") document.querySelector(target)?.scrollIntoView({ block: "start" });
}

function focusTheme(themeName: string): void {
  const theme = themes.find((item) => item.name === themeName);
  if (!theme) return;
  const year = theme.linkedYears.includes(activeYear) ? activeYear : theme.linkedYears[0];
  if (year === undefined) return;
  selectedTheme = episodeThemeFilter.value = theme.name;
  searchTerm = episodeSearch.value = episodeDecade.value = "";
  selectedTopic = null;
  if (activeEntity) closeEntityDrawer({ restoreFocus: false });
  setActiveYear(year, "#program-timeline");
}

function focusTopic(topicName: string): void {
  const topic = topics.find((item) => item.name === topicName);
  if (!topic) return;
  if (activeEntity) closeEntityDrawer({ restoreFocus: false });
  searchTerm = episodeSearch.value = episodeDecade.value = "";
  selectedTheme = episodeThemeFilter.value = "全部";
  selectedTopic = topic.name;
  const targetYear = topic.linkedYears.includes(activeYear) ? activeYear : topic.linkedYears[0];
  setActiveYear(targetYear ?? activeYear, "#program-timeline");
}

function selectHeroYear(year: string | number): void {
  if (activeEntity) closeEntityDrawer({ restoreFocus: false });
  setActiveYear(year);
}

function renderHeroBrowser(): void {
  const episode = getEpisode(activeYear);
  if (programScreenContent.dataset.year !== String(activeYear)) {
    programScreenContent.innerHTML = heroContent(episode, latestPublishedYear);
    programScreenContent.dataset.year = String(activeYear);
    heroMiniTimeline.innerHTML = milestoneYears(episodes, activeYear);
  }
  const chosen = heroMiniTimeline.querySelector<HTMLElement>('[aria-current="true"]');
  if (chosen) heroMiniTimeline.scrollLeft = chosen.offsetLeft - (heroMiniTimeline.clientWidth - chosen.offsetWidth) / 2;
  document.title = `${episode.year} 年 · ${episode.title} | 文明之旅`;
}

function renderProgramHero() {
  // Production HTML contains the latest cover and program guides. In dev,
  // assemble the same markup directly from the generated catalog.
  if (!programStats.textContent?.trim()) {
    const options = landingOptions(episodes, themes);
    programStats.textContent = options.stats;
    episodeThemeFilter.innerHTML = options.themes;
    episodeDecade.innerHTML = options.decades;
    requiredElement("#program-specials").innerHTML = programSpecials(readerData.specials, episodes);
  }
  programScreenContent.addEventListener("click", (event) => {
    if (!(event.target instanceof Element) || !event.target.closest("[data-hero-latest]") ||
        event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    selectHeroYear(activeYear);
  });
  heroMiniTimeline.addEventListener("click", (event) => {
    const button = closestButton(event, "[data-hero-preview-year]");
    if (!button) return;
    setActiveYear(dataValue(button, "heroPreviewYear"), "#top");
    heroMiniTimeline.querySelector<HTMLElement>('[aria-current="true"]')?.focus({ preventScroll: true });
  });
  renderHeroBrowser();
  renderProgramTimeline();
}

let results: readonly EpisodeHeading[] = [];
let start = 0;
let searchVersion = 0;
const pageSize = () => window.innerWidth < 561 ? 2 : window.innerWidth < 820 ? 3 : window.innerWidth < 1180 ? 4 : 6;
let size = pageSize();

function showYears(offset?: number) {
  const selected = results.findIndex(({ year }) => year === activeYear);
  const max = Math.max(0, results.length - size);
  start = Math.max(0, Math.min(offset ?? (selected < 0 ? 0 : selected - Math.floor(size / 2)), max));
  const visible = results.slice(start, start + size);
  const filter = searchTerm.trim() || selectedTheme !== "全部" || selectedTopic || episodeDecade.value;
  const count = filter ? `${results.length} 集符合条件` : "按年份选读";
  episodeFilterStatus.textContent = visible.length
    ? `${count} · ${visible[0]!.year} — ${visible.at(-1)!.year} 年` : "未找到匹配的节目";
  earlier.disabled = start === 0;
  later.disabled = start >= max;
  programYearAxis.innerHTML = yearCards(visible, activeYear) ||
    '<div class="episode-filter-empty"><p>换个关键词，或清除筛选后查看全部节目。</p></div>';
}

function renderProgramTimeline() {
  const token = ++searchVersion;
  episodeFilterClear.hidden = selectedTheme === "全部" && !selectedTopic && !episodeDecade.value && !searchTerm.trim();
  episodeTopicFilter.hidden = !selectedTopic;
  episodeTopicFilter.textContent = selectedTopic ? `${selectedTopic} ×` : "";
  episodeTopicFilter.setAttribute("aria-label", selectedTopic ? "清除专题筛选 " + selectedTopic : "清除专题筛选");
  const show = (items: EpisodeHeading[]) => {
    if (token !== searchVersion) return;
    programYearAxis.removeAttribute("aria-busy");
    const from = Number(episodeDecade.value);
    results = from ? items.filter(({ year }) => year >= from && year < from + 10) : items;
    showYears();
  };
  const filtered = searchCatalog({ theme: selectedTheme, searchTerm, topic: selectedTopic });
  if (Array.isArray(filtered)) return show(filtered);
  programYearAxis.setAttribute("aria-busy", "true");
  episodeFilterStatus.textContent = "正在检索全文…";
  filtered.then(show).catch(() => {
    if (token !== searchVersion) return;
    show([]);
    episodeFilterStatus.textContent = "全文未能载入";
    programYearAxis.innerHTML = '<button type="button" data-retry-search>重新加载全文</button>';
  });
}

function bindEpisodeFilters() {
  const jump = () => {
    document.getElementById("program-timeline")?.scrollIntoView({ block: "start" });
    episodeSearch.focus({ preventScroll: true });
  };
  requiredElement("#jump-search").addEventListener("click", jump);
  document.addEventListener("keydown", (event) => {
    if (event.isComposing || event.metaKey || event.altKey || event.ctrlKey || event.key !== "/" || activeEntity ||
        (event.target instanceof Element && event.target.closest("input,textarea,select,[contenteditable]"))) return;
    event.preventDefault();
    jump();
  });
  earlier.addEventListener("click", () => showYears(start - size));
  later.addEventListener("click", () => showYears(start + size));
  window.addEventListener("resize", () => {
    if (size === pageSize()) return;
    size = pageSize();
    showYears(start);
  });
  programYearAxis.addEventListener("click", (event) => {
    const button = closestButton(event, "[data-hero-year]");
    if (button) selectHeroYear(dataValue(button, "heroYear"));
    if (closestButton(event, "[data-retry-search]")) renderProgramTimeline();
  });
  const searchChanged = (event: Event) => {
    if (event instanceof InputEvent && event.isComposing) return;
    if (searchTerm === episodeSearch.value) return;
    searchTerm = episodeSearch.value;
    renderProgramTimeline();
  };
  episodeSearch.addEventListener("input", searchChanged);
  episodeSearch.addEventListener("compositionend", searchChanged);
  episodeThemeFilter.addEventListener("change", () => {
    selectedTheme = episodeThemeFilter.value;
    renderProgramTimeline();
  });
  episodeDecade.addEventListener("change", renderProgramTimeline);
  episodeFilterClear.addEventListener("click", () => {
    searchTerm = episodeSearch.value = episodeDecade.value = "";
    selectedTheme = episodeThemeFilter.value = "全部";
    selectedTopic = null;
    renderProgramTimeline();
    renderDetail();
    episodeSearch.focus();
  });
  episodeTopicFilter.addEventListener("click", () => {
    selectedTopic = null;
    renderProgramTimeline();
    renderDetail();
    episodeSearch.focus();
  });
}

function renderThemeMap() {
  themeMap.innerHTML = themes
    .map(
      (theme) => `
        <button class="theme-card" type="button" data-theme-jump="${escapeHtml(theme.name)}">
          <span>${escapeHtml(theme.name)}</span>
          <strong>${theme.linkedYears.length} 集</strong>
          <p>${escapeHtml(theme.summary)}</p>
        </button>
      `,
    )
    .join("");

  themeMap.querySelectorAll<HTMLButtonElement>("[data-theme-jump]").forEach((button) => {
    button.addEventListener("click", () => focusTheme(dataValue(button, "themeJump")));
  });
}

function renderGraphPlaceholder(message = "关系图将在滚动到这里时加载。", retry = false): void {
  relationGraph.innerHTML = `
    <div class="graph-empty-note" role="status" aria-live="polite">
      <p>${escapeHtml(message)}</p>
      <button type="button" data-load-relation-graph>${retry ? "重新加载关系图" : "立即加载关系图"}</button>
    </div>
  `;
  localGraphDetail.innerHTML = "<p>关系数据加载后，可查看本集关联的人物、地点、制度、事件和主题。</p>";
  globalGraphLink.href = `./graph?focus=${encodeURIComponent(`episode:${activeYear}`)}`;
}

async function loadRelationGraphData(): Promise<GraphIndex> {
  if (graphIndex) return graphIndex;
  if (graphLoadPromise) return graphLoadPromise;

  relationGraph.setAttribute("aria-busy", "true");
  graphLoadPromise = import("../data/graph-page-data.ts")
    .then(({ graphPageData }) => {
      graphIndex = buildGraphIndex(graphPageData.graph);
      graphObserver?.disconnect();
      graphObserver = null;
      renderRelationGraph();
      return graphIndex;
    })
    .catch((error: unknown) => {
      graphLoadPromise = null;
      renderGraphPlaceholder("关系图加载失败，请重试。", true);
      throw error;
    })
    .finally(() => relationGraph.removeAttribute("aria-busy"));

  return graphLoadPromise;
}

function requestRelationGraphLoad(): void {
  void loadRelationGraphData().catch(() => undefined);
}

function initializeLazyRelationGraph(): void {
  renderGraphPlaceholder();
  if (!("IntersectionObserver" in window)) {
    requestRelationGraphLoad();
    return;
  }

  graphObserver = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      graphObserver?.disconnect();
      requestRelationGraphLoad();
    },
    { rootMargin: "0px" },
  );
  graphObserver.observe(relationGraph);
}

function renderRelationGraph(): void {
  if (!graphIndex) {
    renderGraphPlaceholder();
    return;
  }
  const view = localGraphFocusId
    ? getFocusedNeighborhood(graphIndex, localGraphFocusId, 40)
    : getEpisodeNeighborhood(graphIndex, activeYear);
  const focusId = view.focus?.id ?? `episode:${activeYear}`;

  relationGraph.innerHTML = renderGraphMarkup(view, { mode: "local" });
  enableDraggableGraphs(relationGraph);
  globalGraphLink.href = `./graph?focus=${encodeURIComponent(focusId)}`;
  renderLocalGraphDetail(view.focus, expandedGraphType);
}

const graphTypeLabels: Readonly<Record<GraphNodeType, string>> = {
  episode: "剧集",
  theme: "主题",
  person: "人物",
  place: "地点",
  institution: "制度",
  event: "事件",
};

function renderLocalGraphDetail(focus: GraphNode | null, expandedType: GraphNodeType | null): void {
  if (!graphIndex) return;
  const index = graphIndex;
  if (!focus) {
    localGraphDetail.innerHTML = "<p>当前年份没有可展示的图谱节点。</p>";
    return;
  }

  const linkedEpisodes = focus.linkedEpisodeYears
    .map((year) => index.nodesById.get(`episode:${year}`))
    .filter((node): node is GraphNode => node?.type === "episode");
  const expandedNodes = expandedType
    ? (index.data.adjacency[focus.id] ?? [])
        .map((nodeId) => index.nodesById.get(nodeId))
        .filter((node): node is GraphNode => node?.type === expandedType)
    : [];

  localGraphDetail.innerHTML = `
    <div>
      <span>${escapeHtml(graphTypeLabels[focus.type])}</span>
      <strong>${escapeHtml(focus.label)}</strong>
      <p>${escapeHtml(focus.subtitle)}</p>
    </div>
    <div class="local-graph-episodes">
      <span>关联剧集</span>
      ${linkedEpisodes
        .map(
          (episode) => `
            <button type="button" data-local-graph-year="${episode.year}">
              ${episode.year} · ${escapeHtml(episode.subtitle)}
            </button>
          `,
        )
        .join("") || "<p>暂无关联剧集。</p>"}
    </div>
    ${
      expandedType
        ? `
          <div class="local-graph-expanded">
            <span>全部${escapeHtml(graphTypeLabels[expandedType])}</span>
            ${expandedNodes
              .map(
                (node) => `
                  <button type="button" data-local-graph-node="${escapeHtml(node.id)}">
                    ${escapeHtml(node.label)}
                  </button>
                `,
              )
              .join("") || "<p>暂无更多节点。</p>"}
          </div>
        `
        : ""
    }
  `;
}

function resetLocalGraph(): void {
  localGraphFocusId = null;
  expandedGraphType = null;
  renderRelationGraph();
}

relationGraph.addEventListener("click", (event) => {
  if (closestButton(event, "[data-load-relation-graph]")) {
    requestRelationGraphLoad();
    return;
  }

  if (!graphIndex) return;
  const nodeButton = closestButton(event, "[data-graph-node]");
  if (nodeButton) {
    const nodeId = dataValue(nodeButton, "graphNode");
    const node = graphIndex.nodesById.get(nodeId);
    if (node?.type === "episode" && node.year !== undefined) {
      setActiveYear(node.year);
      return;
    }
    localGraphFocusId = nodeId;
    expandedGraphType = null;
    renderRelationGraph();
    return;
  }

  const expandButton = closestButton(event, "[data-graph-expand-type]");
  if (expandButton) {
    expandedGraphType = dataValue(expandButton, "graphExpandType") as GraphNodeType;
    renderRelationGraph();
    return;
  }

  if (closestButton(event, "[data-graph-reset]")) resetLocalGraph();
});

relationGraph.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    event.preventDefault();
    resetLocalGraph();
    return;
  }
  moveGraphKeyboardFocus(event, relationGraph);
});

localGraphDetail.addEventListener("click", (event) => {
  if (!graphIndex) return;
  const yearButton = closestButton(event, "[data-local-graph-year]");
  if (yearButton) {
    setActiveYear(dataValue(yearButton, "localGraphYear"));
    return;
  }

  const nodeButton = closestButton(event, "[data-local-graph-node]");
  if (nodeButton) {
    localGraphFocusId = dataValue(nodeButton, "localGraphNode");
    expandedGraphType = null;
    renderRelationGraph();
  }
});

localGraphHome.addEventListener("click", resetLocalGraph);

function renderThemePaths() {
  themePaths.innerHTML = themes
    .map((theme) => {
      const years = theme.linkedYears.slice(0, 5)
        .map((year) => {
          const episode = getEpisode(year);
          return `
            <button type="button" data-path-year="${year}">
              <strong>${year}</strong>
              <span>${escapeHtml(episode.title)}</span>
            </button>
          `;
        })
        .join("");

      return `
        <article class="theme-path">
          <div>
            <span>${escapeHtml(theme.name)}</span>
            <p>${escapeHtml(theme.summary)}</p>
            <button class="topic-filter-button" type="button" data-theme-filter="${escapeHtml(theme.name)}">筛选全部 ${theme.linkedYears.length} 集</button>
          </div>
          <div class="theme-path-years">${years}</div>
        </article>
      `;
    })
    .join("");

  themePaths.querySelectorAll<HTMLButtonElement>("[data-theme-filter]").forEach((button) => {
    button.addEventListener("click", () => focusTheme(dataValue(button, "themeFilter")));
  });
  themePaths.querySelectorAll<HTMLButtonElement>("[data-path-year]").forEach((button) => {
    button.addEventListener("click", () => selectHeroYear(dataValue(button, "pathYear")));
  });
}

function renderTopicPaths() {
  topicPaths.innerHTML = topics
    .map((topic) => {
      const visibleYears = topic.linkedYears.slice(0, 4);
      const years = visibleYears
        .map((year) => {
          const episode = getEpisode(year);
          return `
            <button type="button" data-topic-year="${year}">
              <strong>${year}</strong>
              <span>${escapeHtml(episode.title)}</span>
            </button>
          `;
        })
        .join("");
      const hiddenCount = topic.linkedYears.length - visibleYears.length;

      return `
        <article class="theme-path topic-path">
          <div>
            <span>${escapeHtml(topic.name)}</span>
            <small>${escapeHtml(topic.parentTheme)} · ${topic.linkedYears.length} 集</small>
            <p>${escapeHtml(topic.summary)}</p>
            <button class="topic-filter-button" type="button" data-topic-filter="${escapeHtml(topic.name)}">
              筛选全部 ${topic.linkedYears.length} 集
            </button>
          </div>
          <div class="theme-path-years">
            ${years}
            ${hiddenCount > 0 ? `<small>另有 ${hiddenCount} 集</small>` : ""}
          </div>
        </article>
      `;
    })
    .join("");

  topicPaths.querySelectorAll<HTMLButtonElement>("[data-topic-year]").forEach((button) => {
    button.addEventListener("click", () => selectHeroYear(dataValue(button, "topicYear")));
  });
  topicPaths.querySelectorAll<HTMLButtonElement>("[data-topic-filter]").forEach((button) => {
    button.addEventListener("click", () => focusTopic(dataValue(button, "topicFilter")));
  });
}

function requestDirectory(): Promise<void> {
  if (directory) return Promise.resolve();
  if (pendingDirectory) return pendingDirectory;
  entityIndex.setAttribute("aria-busy", "true");
  pendingDirectory = loadEntities().then((entities) => {
    directory = createEntityIndex(entities);
    renderEntityIndex();
  }).catch(() => {
    entityIndex.innerHTML = '<button type="button" data-load-directory>实体索引加载失败，点击重试</button>';
  }).finally(() => {
    entityIndex.removeAttribute("aria-busy");
    pendingDirectory = undefined;
  });
  return pendingDirectory;
}

function initializeDirectory() {
  if (!("IntersectionObserver" in window)) return void requestDirectory();
  const observer = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    observer.disconnect();
    void requestDirectory();
  }, { rootMargin: "250px" });
  observer.observe(entitySearch);
}

function renderEntityIndex() {
  const current = directory;
  if (!current) return void requestDirectory();
  const entityTypes = ["人物", "地点", "制度", "事件"];
  const perTypeLimit = entityLimit;
  const groups = entityTypes.map((type) => ({
    type,
    items: current.group(type, entitySearch.value),
  }));
  const visibleCount = groups.reduce((count, group) => count + Math.min(group.items.length, perTypeLimit), 0);
  const canExpand = groups.some((group) => group.items.length > perTypeLimit);
  const total = groups.reduce((n, group) => n + group.items.length, 0);

  entityIndex.innerHTML = `
      <div class="entity-directory">
        ${groups
          .map(
            ({ type, items }) => `
              <section class="entity-directory-group" aria-label="${escapeHtml(type)}实体">
                <header>
                  <strong>${escapeHtml(type)}</strong>
                  <span>${items.length} 项</span>
                </header>
                <div class="entity-directory-list">
                  ${items
                    .slice(0, perTypeLimit)
                    .map(
                      (entity) => `
                        <button class="entity-directory-item" type="button" data-entity="${escapeHtml(entity.name)}" data-entity-type="${escapeHtml(type)}">
                          <span>${escapeHtml(entity.name)}</span>
                          <small>${entity.years.length} 集</small>
                        </button>
                      `,
                    )
                    .join("")}
                </div>
              </section>
            `,
          )
          .join("")}
      </div>
      <div class="list-disclosure-row">
        <p role="status">找到 ${total} 项，已显示 ${visibleCount} 项。</p>
        ${canExpand ? '<button type="button" data-toggle-entities>显示更多</button>' : ""}
        ${perTypeLimit > 6 ? '<button type="button" data-collapse-entities>收起</button>' : ""}
      </div>
    `;

}
entitySearch.addEventListener("input", () => {
  entityLimit = 6;
  renderEntityIndex();
});
entityIndex.addEventListener("click", (event) => {
  if (closestButton(event, "[data-load-directory]")) void requestDirectory();
  const button = closestButton(event, "[data-entity]");
  if (button) openEntityDrawer(dataValue(button, "entity"), dataValue(button, "entityType"));
  if (closestButton(event, "[data-toggle-entities]")) {
    entityLimit += 12;
    renderEntityIndex();
    entityIndex.querySelector<HTMLElement>("[data-toggle-entities], [data-collapse-entities]")?.focus({ preventScroll: true });
  }
  if (closestButton(event, "[data-collapse-entities]")) {
    entityLimit = 6;
    renderEntityIndex();
    entitySearch.focus();
  }
});

function renderDetail() {
  const episode = peekEpisode(activeYear);
  if (!episode) {
    const year = activeYear;
    episodeDetail.setAttribute("aria-busy", "true");
    episodeDetail.dataset.requested = String(year);
    episodeDetail.innerHTML = `<div class="detail-top"><h2>${year} 年 · ${escapeHtml(getEpisode(year).title)}</h2><p>正在载入本集…</p></div>`;
    void loadEpisode(year).then(() => {
      if (year === activeYear) renderDetail();
    }).catch(() => {
      if (year !== activeYear) return;
      episodeDetail.removeAttribute("aria-busy");
      episodeDetail.innerHTML = '<p role="alert">本集暂时无法载入。</p><button type="button">重新加载</button>';
      episodeDetail.querySelector("button")!.onclick = renderDetail;
    });
    return;
  }
  episodeDetail.removeAttribute("aria-busy");
  const contentBasis = getContentBasis();
  const officialCourse = episode.sourceUrls.officialCourse;
  const sources = Object.entries(episode.sourceUrls)
    .map(
      ([key, url]) => `
        <a href="${key === "officialCourse" ? officialLink(url) : escapeHtml(url)}" target="_blank" rel="noreferrer">${escapeHtml(formatSourceLabel(key))}</a>
      `,
    )
    .join("");

  episodeDetail.innerHTML = `
    <div class="detail-top">
      <div class="detail-meta">
        <span class="eyebrow">第 ${episode.episodeNo} 集</span>
      </div>
      <h2>公元${episode.year}年 · ${escapeHtml(displayTitle(episode.title))}</h2>
      <p>${escapeHtml(episode.coreQuestion)}</p>
      <div class="episode-topics" aria-label="二级专题">
        ${[episode.primaryTopic, ...episode.secondaryTopics]
          .map(
            (topic, index) => `
              <button
                type="button"
                data-episode-topic="${escapeHtml(topic)}"
                aria-pressed="${selectedTopic === topic}"
              >${index === 0 ? "主 · " : ""}${escapeHtml(topic)}</button>
            `,
          )
          .join("")}
      </div>
    </div>

    <section class="content-basis">
      <div>
        <span>内容依据</span>
        <strong>${escapeHtml(contentBasis.title)}</strong>
      </div>
      <p>${escapeHtml(contentBasis.description)}</p>
      ${
        officialCourse
          ? `<a href="${officialLink(officialCourse)}" target="_blank" rel="noreferrer">查看本集官方文稿</a>`
          : ""
      }
    </section>

    <section class="episode-summary" id="episode-summary">
      <span>内容摘要</span>
      <p>${escapeHtml(episode.summary)}</p>
    </section>

    <section class="thesis-block">
      <span>一句话主旨</span>
      <strong>${escapeHtml(episode.thesis)}</strong>
    </section>

    <section class="context-grid">
      <div id="episode-world">
        <span>世界局势</span>
        <p>${escapeHtml(episode.worldContext)}</p>
      </div>
      <div id="episode-china">
        <span>中国现场</span>
        <p>${escapeHtml(episode.chinaContext)}</p>
      </div>
    </section>

    <section class="argument-map" id="episode-argument">
      <div class="section-title compact">
        <span>论证地图</span>
        <strong>从问题到判断</strong>
      </div>
      <ol>
        ${episode.argumentSteps
          .map(
            (step) => `
              <li>
                <strong>${escapeHtml(step.label)}</strong>
                <span>${escapeHtml(step.detail)}</span>
              </li>
            `,
          )
          .join("")}
      </ol>
    </section>

    <section class="entity-blocks">
      ${renderEntityBlock("人物", episode.people)}
      ${renderEntityBlock("地点", episode.places)}
      ${renderEntityBlock("制度", episode.institutions)}
      ${renderEntityBlock("事件", episode.events)}
    </section>

    <section class="review-block">
      <div class="section-title compact">
        <span>复看问题</span>
        <strong>带着问题回看</strong>
      </div>
      <ul>
        ${episode.reviewPrompts.map((prompt) => `<li>${escapeHtml(prompt)}</li>`).join("")}
      </ul>
    </section>

    <div class="detail-actions">
      <div class="source-links">${sources}</div>
      <div class="related-years">
        ${episode.relatedYears
          .map((year) => `<button type="button" data-related-year="${year}">${year}</button>`)
          .join("")}
      </div>
    </div>
  `;

  episodeDetail.querySelectorAll<HTMLButtonElement>("[data-related-year]").forEach((button) => {
    button.addEventListener("click", () => selectHeroYear(dataValue(button, "relatedYear")));
  });
}

function renderEntityBlock(label: string, values: readonly string[]): string {
  return `
    <div>
      <span>${escapeHtml(label)}</span>
      <p>${values.map((value) => `<button type="button" data-entity-type="${escapeHtml(label)}" data-entity-inline="${escapeHtml(value)}">${escapeHtml(value)}</button>`).join("")}</p>
    </div>
  `;
}

function bindInlineEntitySearch(): void {
  episodeDetail.addEventListener("click", (event) => {
    const topicButton = closestButton(event, "[data-episode-topic]");
    if (topicButton) {
      focusTopic(dataValue(topicButton, "episodeTopic"));
      return;
    }

    const button = closestButton(event, "[data-entity-inline]");
    if (!button) return;
    openEntityDrawer(dataValue(button, "entityInline"), dataValue(button, "entityType"));
  });
}

function setBackgroundInert(inert: boolean): void {
  for (const root of backgroundRoots) root.inert = inert;
}

function closeEntityDrawer({ restoreFocus = true }: { readonly restoreFocus?: boolean } = {}): void {
  drawerRequest++;
  activeEntity = null;
  entityDrawer.setAttribute("aria-hidden", "true");
  entityDrawer.innerHTML = "";
  drawerBackdrop.hidden = true;
  document.body.classList.remove("drawer-open");
  setBackgroundInert(false);
  if (restoreFocus && drawerReturnFocus?.isConnected) drawerReturnFocus.focus();
  drawerReturnFocus = null;
}

async function openEntityDrawer(name: string, type: string): Promise<void> {
  const request = ++drawerRequest;
  const source = document.activeElement;
  if (!directory) {
    await requestDirectory();
    if (drawerRequest !== request || (source && !source.isConnected)) return;
    if (!directory) {
      entityIndex.querySelector<HTMLElement>("[data-load-directory]")?.focus();
      return;
    }
  }
  const entity = directory.get(type, name);
  if (!entity) return;
  if (!activeEntity && document.activeElement instanceof HTMLElement) {
    drawerReturnFocus = document.activeElement;
  }
  activeEntity = entity;
  entityDrawer.scrollTop = 0;
  renderEntityDrawer();
  drawerBackdrop.hidden = false;
  entityDrawer.setAttribute("aria-hidden", "false");
  document.body.classList.add("drawer-open");
  setBackgroundInert(true);
  entityDrawer.querySelector<HTMLElement>("[data-drawer-close]")?.focus();
}

function renderEntityDrawer(): void {
  if (!activeEntity || !directory) return;

  const entity = activeEntity;
  const matchedEpisodes = entity.years.map(getEpisode);
  const relatedItems = directory.related(entity).slice(0, 18);
  const relatedThemes = themes.filter((theme) => matchedEpisodes.some((episode) => episode.themes.includes(theme.name)));
  const relatedTopics = topics.filter((topic) =>
    matchedEpisodes.some(
      (episode) =>
        episode.primaryTopic === topic.name || episode.secondaryTopics.includes(topic.name),
    ),
  );
  const type = entity.type;

  entityDrawer.innerHTML = `
    <div class="drawer-header">
      <div>
        <span class="eyebrow">${escapeHtml(type)}</span>
        <h2 id="entity-drawer-title">${escapeHtml(entity.name)}</h2>
      </div>
      <button class="drawer-close" type="button" data-drawer-close aria-label="关闭实体关系详情">×</button>
    </div>

    ${
      entity?.summary
        ? `<section class="drawer-section entity-summary">
            <span>规范实体</span>
            <p>${escapeHtml(entity.summary)}</p>
            ${(entity.aliases?.length ?? 0) > 0 ? `<small>别名：${escapeHtml(entity.aliases?.join("、") ?? "")}</small>` : ""}
            ${(entity.includes?.length ?? 0) > 0 ? `<small>包含：${escapeHtml(entity.includes?.join("、") ?? "")}</small>` : ""}
            ${(entity.relatedConcepts?.length ?? 0) > 0 ? `<small>相关概念：${escapeHtml(entity.relatedConcepts?.join("、") ?? "")}</small>` : ""}
          </section>`
        : ""
    }

    ${
      entity?.lens
        ? `<section class="drawer-section entity-lens">
            <span>观察视角</span>
            <p>${escapeHtml(entity.lens)}</p>
          </section>`
        : ""
    }

    <section class="drawer-section entity-basis">
      <span>内容依据 · ${matchedEpisodes.length} 个关联单集</span>
      <p>${
        entity?.summary
          ? `本页综合说明来自以下关联单集及其官方文稿。它们把“${escapeHtml(entity.name)}”放进不同问题现场，实体页据此建立跨集理解。`
          : `以下单集记录了“${escapeHtml(entity.name)}”的出现位置，可从具体问题和官方文稿继续核对。`
      }</p>
      <div class="drawer-year-list">
        ${matchedEpisodes
          .map(
            (episode) => `
              <button type="button" data-drawer-year="${episode.year}">
                <strong>${episode.year}</strong>
                <small>${escapeHtml(episode.title)}</small>
              </button>
            `,
          )
          .join("")}
      </div>
      <small>实体页负责聚合不同单集中的相关内容，所有判断均回到节目及官方文稿。</small>
    </section>

    <section class="drawer-section">
      <span>关联主题</span>
      <div class="drawer-chip-list">
        ${relatedThemes
          .map((theme) => `<button type="button" data-drawer-theme="${escapeHtml(theme.name)}">${escapeHtml(theme.name)}</button>`)
          .join("") || "<p>暂无主题关联。</p>"}
      </div>
    </section>

    <section class="drawer-section">
      <span>相关专题</span>
      <div class="drawer-chip-list">
        ${relatedTopics
          .map(
            (topic) =>
              `<button type="button" data-drawer-topic="${escapeHtml(topic.name)}">${escapeHtml(topic.name)}</button>`,
          )
          .join("") || "<p>暂无专题关联。</p>"}
      </div>
    </section>

    <section class="drawer-section">
      <span>相关人物 / 地点 / 制度 / 事件</span>
      <div class="drawer-chip-list">
        ${relatedItems
          .map(
            (item) => `
              <button type="button" data-entity-type="${escapeHtml(item.type)}" data-drawer-entity="${escapeHtml(item.name)}">
                ${escapeHtml(item.name)}
                <small>${escapeHtml(item.type)} · ${item.years.join("/")}</small>
              </button>
            `,
          )
          .join("") || "<p>暂无更多关联。</p>"}
      </div>
    </section>

    <section class="drawer-section">
      <span>关联问题</span>
      <ul class="drawer-question-list">
        ${matchedEpisodes
          .map(
            (episode) => `
              <li>
                <button type="button" data-drawer-year="${episode.year}">${episode.year}</button>
                <p>${escapeHtml(episode.coreQuestion)}</p>
              </li>
            `,
          )
          .join("")}
      </ul>
    </section>

  `;
}

function bindEntityDrawer(): void {
  drawerBackdrop.addEventListener("click", () => closeEntityDrawer());

  entityDrawer.addEventListener("click", (event) => {
    const closeButton = closestButton(event, "[data-drawer-close]");
    if (closeButton) {
      closeEntityDrawer();
      return;
    }

    const yearButton = closestButton(event, "[data-drawer-year]");
    if (yearButton) {
      const year = dataValue(yearButton, "drawerYear");
      closeEntityDrawer({ restoreFocus: false });
      selectHeroYear(year);
      return;
    }

    const themeButton = closestButton(event, "[data-drawer-theme]");
    if (themeButton) {
      const theme = dataValue(themeButton, "drawerTheme");
      closeEntityDrawer({ restoreFocus: false });
      focusTheme(theme);
      return;
    }

    const topicButton = closestButton(event, "[data-drawer-topic]");
    if (topicButton) {
      const topic = dataValue(topicButton, "drawerTopic");
      closeEntityDrawer({ restoreFocus: false });
      focusTopic(topic);
      return;
    }

    const entityButton = closestButton(event, "[data-drawer-entity]");
    if (entityButton) {
      openEntityDrawer(dataValue(entityButton, "drawerEntity"), dataValue(entityButton, "entityType"));
      return;
    }

  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && activeEntity) {
      event.preventDefault();
      closeEntityDrawer();
      return;
    }

    if (event.key === "Tab" && activeEntity) {
      const focusable = [...entityDrawer.querySelectorAll<HTMLElement>(
        'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )];
      const first = focusable[0];
      const last = focusable.at(-1);
      if (!first || !last) return;

      if (event.shiftKey && (document.activeElement === first || !entityDrawer.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !entityDrawer.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    }
  });
}

bindInlineEntitySearch();
bindEntityDrawer();
bindEpisodeFilters();
renderProgramHero();
initializeLazyRelationGraph();
renderThemeMap();
renderThemePaths();
renderTopicPaths();
initializeDirectory();
renderDetail();

// Fragment targets below an asynchronous article can move during startup.
// Repeat the native jump once data has arrived, unless the reader has moved.
async function restoreFragment() {
  const hash = location.hash;
  if (!/^#(?:episode-|entity-section|themes|topic-section|sources|special-)/.test(hash)) return;
  const controller = new AbortController();
  for (const event of ["wheel", "touchstart", "pointerdown", "keydown"]) {
    window.addEventListener(event, () => controller.abort(), { once: true, signal: controller.signal });
  }
  const requests: Promise<unknown>[] = [loadEpisode(activeYear)];
  if (!hash.startsWith("#episode-") || hash === "#episode-graph") requests.push(loadRelationGraphData());
  if (hash === "#entity-section" || hash === "#sources" || hash.startsWith("#special-")) requests.push(requestDirectory());
  await Promise.allSettled(requests);
  // Let the browser commit the article's layout before jumping to its fragment.
  await new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
  if (hash === location.hash && !controller.signal.aborted) {
    const target = document.getElementById(hash.slice(1));
    if (target instanceof HTMLDetailsElement) target.open = true;
    if (target) {
      const top = target.getBoundingClientRect().top;
      if (top < 0 || top > 190) target.scrollIntoView({ block: "start", behavior: "instant" });
    }
  }
  controller.abort();
}
void restoreFragment();

window.addEventListener("popstate", () => {
  const episode = selectInitialEpisode(
    episodes,
    new URLSearchParams(window.location.search).get("year"),
  );
  if (activeEntity) closeEntityDrawer({ restoreFocus: false });
  if (episode.year !== activeYear) {
    setActiveYear(episode.year, null);
    void restoreFragment();
  }
});
}

if (typeof document !== "undefined") {
  initializeReader();
}
