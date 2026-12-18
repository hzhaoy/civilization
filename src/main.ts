import { readerData } from "../data/reader-data.ts";
import { buildCoverageCopy } from "./coverage.ts";
import { enableDraggableGraphs } from "./graph-drag.ts";
import { renderGraphMarkup } from "./graph-markup.ts";
import {
  buildGraphIndex,
  getEpisodeNeighborhood,
  getFocusedNeighborhood,
  type GraphIndex,
} from "./graph-query.ts";
import { filterEpisodes } from "./search.ts";
import type { Entity, GraphNode, GraphNodeType, ReaderEpisode, Theme, Topic } from "./types.ts";

interface EntityItem {
  readonly name: string;
  readonly type: string;
  readonly field?: "people" | "places" | "institutions" | "events";
  readonly kind: "entity" | "theme" | "year";
  readonly year?: number;
}

interface RelatedEntityItem extends EntityItem {
  readonly years: readonly number[];
}

export function selectInitialEpisode(
  episodes: readonly ReaderEpisode[],
  requestedYear?: string | number | null,
): ReaderEpisode {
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
const programMeta = requiredElement<HTMLElement>("#program-meta");
const programStats = requiredElement<HTMLElement>("#program-stats");
const programScreenContent = requiredElement<HTMLElement>("#program-screen-content");
const programRange = requiredElement<HTMLElement>("#program-range");
const programYearAxis = requiredElement<HTMLElement>("#program-year-axis");
const episodeSearch = requiredElement<HTMLInputElement>("#episode-search");
const episodeThemeFilter = requiredElement<HTMLSelectElement>("#episode-theme-filter");
const episodeFilterClear = requiredElement<HTMLButtonElement>("#episode-filter-clear");
const episodeFilterStatus = requiredElement<HTMLElement>("#episode-filter-status");
const episodeTopicFilter = requiredElement<HTMLButtonElement>("#episode-topic-filter");
const heroBrowserYear = requiredElement<HTMLElement>("#hero-browser-year");
const heroBrowserTitle = requiredElement<HTMLElement>("#hero-browser-title");
const heroBrowserMeta = requiredElement<HTMLElement>("#hero-browser-meta");
const heroBrowserRead = requiredElement<HTMLButtonElement>("#hero-browser-read");
const heroQuestionTiles = requiredElement<HTMLElement>("#hero-question-tiles");
const heroAxisEnd = requiredElement<HTMLElement>("#hero-axis-end");
const heroMiniTimeline = requiredElement<HTMLElement>("#hero-mini-timeline");
const overviewDescription = requiredElement<HTMLElement>("#overview-description");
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

const episodes: readonly ReaderEpisode[] = readerData.episodes;
const themes: readonly Theme[] = readerData.themes;
const topics: readonly Topic[] = readerData.topics;
const entities: readonly Entity[] = readerData.entities;
const firstPublishedEpisode = episodes[0];
if (!firstPublishedEpisode) throw new Error("The wiki must contain at least one episode");
const initialEpisode = selectInitialEpisode(
  episodes,
  new URLSearchParams(window.location.search).get("year"),
);
const firstPublishedYear = firstPublishedEpisode.year;
const latestPublishedYear = episodes.at(-1)?.year ?? firstPublishedYear;

const hiddenSourceKeys = new Set(["raw"]);
const entityFields = [
  ["people", "人物"],
  ["places", "地点"],
  ["institutions", "制度"],
  ["events", "事件"],
] as const;

const heroBaseYears = [firstPublishedYear, 1025, 1050, 1075, 1100, latestPublishedYear];

let activeYear: number = initialEpisode.year;
atlasLink.href = `./atlas#local/${activeYear}`;
let activeEntity: string | null = null;
let localGraphFocusId: string | null = null;
let expandedGraphType: GraphNodeType | null = null;
let drawerReturnFocus: HTMLElement | null = null;
let selectedTheme = "全部";
let selectedTopic: string | null = null;
let searchTerm = "";
let entityIndexExpanded = false;
let graphIndex: GraphIndex | null = null;
let graphLoadPromise: Promise<GraphIndex> | null = null;
let graphObserver: IntersectionObserver | null = null;

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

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

function getEpisode(year: string | number): ReaderEpisode {
  const episode = episodes.find((item) => item.year === Number(year)) ?? episodes[0];
  if (!episode) throw new Error("The wiki must contain at least one episode");
  return episode;
}

function getTheme(name: string): Theme | undefined {
  return themes.find((theme) => theme.name === name);
}

function getEpisodeEntityItems(episode: ReaderEpisode | undefined): EntityItem[] {
  if (!episode) return [];
  return entityFields.flatMap(([field, type]) =>
    episode[field].map((name): EntityItem => ({ name, type, field, kind: "entity" })),
  );
}

function getEntityType(name: string): string {
  if (getTheme(name)) return "主题";
  const entity = entities.find((item) => item.name === name);
  return entity?.type ?? "线索";
}

function getEpisodesForEntity(name: string): ReaderEpisode[] {
  return episodes.filter((episode) => {
    if (episode.themes.includes(name)) return true;
    return getEpisodeEntityItems(episode).some((item) => item.name === name);
  });
}

function getRelatedEntityItems(name: string): RelatedEntityItem[] {
  const byName = new Map<string, RelatedEntityItem>();

  for (const episode of getEpisodesForEntity(name)) {
    const linkedItems: EntityItem[] = [
      ...episode.themes.map((theme): EntityItem => ({ name: theme, type: "主题", kind: "theme" })),
      ...getEpisodeEntityItems(episode),
    ];

    for (const item of linkedItems) {
      if (item.name === name) continue;
      const current = byName.get(item.name);
      byName.set(item.name, {
        ...item,
        years: [...(current?.years ?? []), episode.year],
      });
    }
  }

  return [...byName.values()]
    .map((item) => ({
      ...item,
      years: [...new Set(item.years)].sort((a, b) => a - b),
    }))
    .sort((a, b) => b.years.length - a.years.length || a.name.localeCompare(b.name, "zh-CN"));
}

function updateYearHistory(year: number): void {
  const search = buildYearSearch(window.location.search, year);
  window.history.pushState({ year }, "", `${window.location.pathname}${search}${window.location.hash}`);
}

function scrollActiveYearIntoView(behavior: ScrollBehavior): void {
  window.requestAnimationFrame(() => {
    const activeCard = programYearAxis.querySelector<HTMLElement>(".program-year-card.is-active");
    if (!activeCard) return;
    const centeredLeft = activeCard.offsetLeft - (programYearAxis.clientWidth - activeCard.offsetWidth) / 2;
    programYearAxis.scrollTo({ left: Math.max(0, centeredLeft), behavior });
  });
}

function setActiveYear(
  year: string | number,
  options: { readonly updateHistory?: boolean; readonly scrollBehavior?: ScrollBehavior } = {},
): void {
  const episode = selectInitialEpisode(episodes, year);
  const yearChanged = episode.year !== activeYear;
  activeYear = episode.year;
  atlasLink.href = `./atlas#local/${activeYear}`;
  if (options.updateHistory !== false && yearChanged) updateYearHistory(activeYear);
  localGraphFocusId = null;
  expandedGraphType = null;
  renderHeroBrowser();
  renderProgramTimeline();
  scrollActiveYearIntoView(options.scrollBehavior ?? "smooth");
  renderRelationGraph();
  renderDetail();
}

function focusTheme(themeName: string): void {
  const theme = themes.find((item) => item.name === themeName);
  const year = theme?.linkedYears[0];
  if (year === undefined) return;
  if (activeEntity) closeEntityDrawer({ restoreFocus: false });
  setActiveYear(year);
  document.querySelector("#reader")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function focusTopic(topicName: string): void {
  const topic = topics.find((item) => item.name === topicName);
  if (!topic) return;
  if (activeEntity) closeEntityDrawer({ restoreFocus: false });
  selectedTopic = topic.name;
  const targetYear = topic.linkedYears.includes(activeYear) ? activeYear : topic.linkedYears[0];
  if (targetYear !== undefined && targetYear !== activeYear) {
    setActiveYear(targetYear);
  } else {
    renderProgramTimeline();
    renderDetail();
  }
  document.querySelector("#program-timeline")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function focusYearInTheme(year: string | number): void {
  if (activeEntity) closeEntityDrawer({ restoreFocus: false });
  setActiveYear(year);
  document.querySelector("#reader")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function selectHeroYear(year: string | number): void {
  if (activeEntity) closeEntityDrawer({ restoreFocus: false });
  setActiveYear(year);
  document.querySelector("#reader")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function getHeroTimelineYears(episode: ReaderEpisode): number[] {
  return [...new Set([...heroBaseYears, episode.year])]
    .filter((year) => year >= firstPublishedYear && year <= latestPublishedYear)
    .sort((a, b) => a - b);
}

function renderHeroBrowser(): void {
  const episode = getEpisode(activeYear);
  const themeLabel = episode.themes.slice(0, 2).join(" / ") || "文明现场";

  heroBrowserYear.textContent = String(episode.year);
  heroBrowserTitle.textContent = episode.title;
  heroBrowserMeta.textContent = `第 ${episode.episodeNo} 集 · ${themeLabel}`;
  heroBrowserRead.textContent = "进入本年全部单集";
  heroAxisEnd.textContent = String(latestPublishedYear);

  const questionTiles = [
    { label: "看问题", text: episode.coreQuestion, target: "#reader" },
    { label: "看摘要", text: episode.summary, target: "#episode-summary" },
    { label: "看走向", text: episode.thesis, target: "#episode-argument" },
  ];

  heroQuestionTiles.innerHTML = questionTiles
    .map(
      (tile) => `
        <button class="hero-question-tile" type="button" data-hero-anchor="${escapeHtml(tile.target)}">
          <span>${escapeHtml(tile.label)}</span>
          <strong>${escapeHtml(truncateText(tile.text))}</strong>
        </button>
      `,
    )
    .join("");

  heroMiniTimeline.innerHTML = getHeroTimelineYears(episode)
    .map((year) => {
      const item = getEpisode(year);
      const isActive = item.year === activeYear;
      return `
        <button
          class="hero-mini-year${isActive ? " is-active" : ""}"
          type="button"
          data-hero-preview-year="${item.year}"
          ${isActive ? 'aria-current="true"' : ""}
        >
          <span>公元</span>
          <strong>${item.year}</strong>
          <small>${escapeHtml(truncateText(item.title, 16))}</small>
        </button>
      `;
    })
    .join("");

  heroMiniTimeline.querySelectorAll<HTMLButtonElement>("[data-hero-preview-year]").forEach((button) => {
    button.addEventListener("click", () => setActiveYear(dataValue(button, "heroPreviewYear")));
  });

  heroQuestionTiles.querySelectorAll<HTMLButtonElement>("[data-hero-anchor]").forEach((button) => {
    button.addEventListener("click", () => {
      document.querySelector(dataValue(button, "heroAnchor"))?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });
}

function renderSpecials() {
  const target = document.getElementById("program-specials");
  if (!target) return;
  target.innerHTML = readerData.specials.map((entry) => `
    <details id="special-${entry.slug}">
      <summary>${escapeHtml(entry.title)} <small>${entry.duration}</small></summary>
      <h3>${escapeHtml(entry.coreQuestion)}</h3>
      <p>${escapeHtml(entry.summary)}</p>
      <ol>${entry.argumentSteps.map(({ label, detail }) =>
        `<li><strong>${escapeHtml(label)}</strong>　${escapeHtml(detail)}</li>`).join("")}</ol>
      <div class="special-links">
        <a href="${escapeHtml(entry.sourceUrl)}" target="_blank" rel="noopener noreferrer">得到原文 ↗</a>
        ${entry.relatedYears.map((year) => `<a href="?year=${year}#reader" title="${escapeHtml(getEpisode(year).title)}">${year} 年</a>`).join("")}
      </div>
    </details>`).join("");
}

function renderProgramHero() {
  const latest = episodes.at(-1);
  if (!latest) return;
  const coverage = buildCoverageCopy(firstPublishedYear, latest.year, episodes.length);

  const totalDurationMinutes = episodes.reduce((total, episode) => {
    const match = String(episode.duration ?? "").match(/(\d+):(\d+):(\d+)/);
    if (!match) return total;
    const [, hours, minutes, seconds] = match;
    return total + Number(hours) * 60 + Number(minutes) + Math.round(Number(seconds) / 60);
  }, 0);
  const approximateHours = Math.max(1, Math.round(totalDurationMinutes / 60));
  const sourceCount = episodes.reduce(
    (total, episode) => total + Object.keys(episode.sourceUrls).filter((key) => !hiddenSourceKeys.has(key)).length,
    0,
  );

  programMeta.innerHTML = `
    <span>更新至公元${latest.year}年</span>
    <span>一集一问</span>
    <span>每集约 1 小时</span>
  `;

  programStats.innerHTML = [
    [readerData.program.seedRange, "已开放年份"],
    [episodes.length, "可读单集"],
    [themes.length, "长期主题"],
    [entities.length, "人物制度"],
    [sourceCount, "收听入口"],
    [`${approximateHours}+`, "小时内容"],
  ]
    .map(
      ([value, label]) => `
        <div>
          <strong>${escapeHtml(value)}</strong>
          <span>${escapeHtml(label)}</span>
        </div>
      `,
    )
    .join("");

  programScreenContent.innerHTML = `
    <span class="editorial-kicker">公元 · ${escapeHtml(latest.year)}</span>
    <strong>${latest.year}</strong>
    <h1>${escapeHtml(latest.title)}</h1>
    <p>${escapeHtml(latest.coreQuestion)}</p>
    <div class="editorial-actions">
      <button type="button" data-hero-latest="${latest.year}">阅读本年</button>
      <a href="./graph?focus=${encodeURIComponent(`episode:${latest.year}`)}">查看关系图</a>
    </div>
  `;

  const latestButton = programScreenContent.querySelector<HTMLButtonElement>("[data-hero-latest]");
  latestButton?.addEventListener("click", () => selectHeroYear(dataValue(latestButton, "heroLatest")));

  programRange.textContent = `（${readerData.program.seedRange}）`;
  overviewDescription.textContent = coverage.overview;
  heroBrowserRead.addEventListener("click", () => selectHeroYear(activeYear));
  episodeThemeFilter.innerHTML = ["全部", ...themes.map((theme) => theme.name)]
    .map((theme) => `<option value="${escapeHtml(theme)}">${escapeHtml(theme)}</option>`)
    .join("");
  episodeThemeFilter.value = selectedTheme;
  renderHeroBrowser();
  renderProgramTimeline();
  scrollActiveYearIntoView("auto");
}

function renderProgramTimeline() {
  const visibleEpisodes = filterEpisodes(episodes, {
    theme: selectedTheme,
    searchTerm,
    topic: selectedTopic,
  });
  const hasFilters = selectedTheme !== "全部" || selectedTopic !== null || searchTerm.trim() !== "";
  episodeFilterClear.hidden = !hasFilters;
  episodeTopicFilter.hidden = selectedTopic === null;
  episodeTopicFilter.textContent = selectedTopic ? `专题：${selectedTopic} ×` : "";
  episodeTopicFilter.setAttribute(
    "aria-label",
    selectedTopic ? `清除专题筛选：${selectedTopic}` : "清除专题筛选",
  );
  episodeFilterStatus.textContent = hasFilters
    ? `找到 ${visibleEpisodes.length} 集（全部 ${episodes.length} 集）${selectedTopic ? ` · 当前专题：${selectedTopic}` : ""}`
    : `共 ${episodes.length} 集，可按标题、问题、专题、人物或主题查找`;

  programYearAxis.innerHTML = visibleEpisodes
    .map(
      (episode) => `
        <button class="program-year-card${episode.year === activeYear ? " is-active" : ""}" type="button" data-hero-year="${episode.year}">
          <span>公元${episode.year}年</span>
          <strong>${escapeHtml(episode.title)}</strong>
          <small>${escapeHtml(episode.themes.slice(0, 2).join(" / ") || "未分类")}</small>
          <i aria-hidden="true">▶</i>
        </button>
      `,
    )
    .join("") || `
      <div class="episode-filter-empty" role="status">
        <strong>没有找到匹配的节目</strong>
        <span>换个关键词或清除主题筛选后再试。</span>
      </div>
    `;

  programYearAxis.querySelectorAll<HTMLButtonElement>("[data-hero-year]").forEach((button) => {
    button.addEventListener("click", () => selectHeroYear(dataValue(button, "heroYear")));
  });
}

function bindEpisodeFilters(): void {
  episodeSearch.addEventListener("input", () => {
    searchTerm = episodeSearch.value;
    renderProgramTimeline();
  });

  episodeThemeFilter.addEventListener("change", () => {
    selectedTheme = episodeThemeFilter.value;
    renderProgramTimeline();
  });

  episodeFilterClear.addEventListener("click", () => {
    searchTerm = "";
    selectedTheme = "全部";
    selectedTopic = null;
    episodeSearch.value = "";
    episodeThemeFilter.value = "全部";
    renderProgramTimeline();
    renderDetail();
    scrollActiveYearIntoView("auto");
    episodeSearch.focus();
  });

  episodeTopicFilter.addEventListener("click", () => {
    selectedTopic = null;
    renderProgramTimeline();
    renderDetail();
    scrollActiveYearIntoView("auto");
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
    { rootMargin: "240px 0px" },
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
      const years = theme.linkedYears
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
          </div>
          <div class="theme-path-years">${years}</div>
        </article>
      `;
    })
    .join("");

  themePaths.querySelectorAll<HTMLButtonElement>("[data-path-year]").forEach((button) => {
    button.addEventListener("click", () => focusYearInTheme(dataValue(button, "pathYear")));
  });
}

function renderTopicPaths() {
  topicPaths.innerHTML = topics
    .map((topic) => {
      const visibleYears = topic.linkedYears.slice(0, 8);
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
            ${hiddenCount > 0 ? `<small>另有 ${hiddenCount} 集，可用专题名搜索。</small>` : ""}
          </div>
        </article>
      `;
    })
    .join("");

  topicPaths.querySelectorAll<HTMLButtonElement>("[data-topic-year]").forEach((button) => {
    button.addEventListener("click", () => focusYearInTheme(dataValue(button, "topicYear")));
  });
  topicPaths.querySelectorAll<HTMLButtonElement>("[data-topic-filter]").forEach((button) => {
    button.addEventListener("click", () => focusTopic(dataValue(button, "topicFilter")));
  });
}

function renderEntityIndex() {
  const entityTypes = ["人物", "地点", "制度", "事件"];
  const defaultLimit = 6;
  const perTypeLimit = entityIndexExpanded ? 12 : defaultLimit;
  const groups = entityTypes.map((type) => ({
    type,
    items: entities.filter((entity) => entity.type === type),
  }));
  const visibleCount = groups.reduce((count, group) => count + Math.min(group.items.length, perTypeLimit), 0);
  const canExpand = groups.some((group) => group.items.length > defaultLimit);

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
                        <button class="entity-directory-item" type="button" data-entity="${escapeHtml(entity.name)}">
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
        <p>按类型展示高频实体，当前显示 ${visibleCount} 项；点击名称查看相关年份与节目。</p>
        ${
          canExpand
            ? `<button type="button" data-toggle-entities aria-expanded="${entityIndexExpanded}">
                ${entityIndexExpanded ? "收起" : "每类显示更多"}
              </button>`
            : ""
        }
      </div>
    `;

  entityIndex.querySelectorAll<HTMLButtonElement>("[data-entity]").forEach((button) => {
    button.addEventListener("click", () => openEntityDrawer(dataValue(button, "entity")));
  });

  entityIndex.querySelector<HTMLButtonElement>("[data-toggle-entities]")?.addEventListener("click", () => {
    entityIndexExpanded = !entityIndexExpanded;
    renderEntityIndex();
    if (!entityIndexExpanded) entityIndex.closest(".knowledge-entities")?.scrollIntoView({ block: "start" });
  });
}

function renderDetail() {
  const episode = getEpisode(activeYear);
  const contentBasis = getContentBasis();
  const officialCourse = episode.sourceUrls.officialCourse;
  const sources = Object.entries(episode.sourceUrls)
    .filter(([key]) => !hiddenSourceKeys.has(key))
    .map(
      ([key, url]) => `
        <a href="${escapeHtml(url)}" target="_blank" rel="noreferrer">${escapeHtml(formatSourceLabel(key))}</a>
      `,
    )
    .join("");

  episodeDetail.innerHTML = `
    <div class="detail-top">
      <div class="detail-meta">
        <span class="eyebrow">第 ${episode.episodeNo} 集</span>
      </div>
      <h2>公元${episode.year}年：${escapeHtml(episode.title)}</h2>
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
          ? `<a href="${escapeHtml(officialCourse)}" target="_blank" rel="noreferrer">查看本集官方文稿</a>`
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
    button.addEventListener("click", () => setActiveYear(dataValue(button, "relatedYear")));
  });
}

function renderEntityBlock(label: string, values: readonly string[]): string {
  return `
    <div>
      <span>${escapeHtml(label)}</span>
      <p>${values.map((value) => `<button type="button" data-entity-inline="${escapeHtml(value)}">${escapeHtml(value)}</button>`).join("")}</p>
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
    openEntityDrawer(dataValue(button, "entityInline"));
  });
}

function setBackgroundInert(inert: boolean): void {
  for (const root of backgroundRoots) root.inert = inert;
}

function closeEntityDrawer({ restoreFocus = true }: { readonly restoreFocus?: boolean } = {}): void {
  activeEntity = null;
  entityDrawer.setAttribute("aria-hidden", "true");
  entityDrawer.innerHTML = "";
  drawerBackdrop.hidden = true;
  document.body.classList.remove("drawer-open");
  setBackgroundInert(false);
  if (restoreFocus && drawerReturnFocus?.isConnected) drawerReturnFocus.focus();
  drawerReturnFocus = null;
}

function openEntityDrawer(name: string): void {
  if (!activeEntity && document.activeElement instanceof HTMLElement) {
    drawerReturnFocus = document.activeElement;
  }
  activeEntity = name;
  renderEntityDrawer();
  drawerBackdrop.hidden = false;
  entityDrawer.setAttribute("aria-hidden", "false");
  document.body.classList.add("drawer-open");
  setBackgroundInert(true);
  entityDrawer.querySelector<HTMLElement>("[data-drawer-close]")?.focus();
}

function renderEntityDrawer(): void {
  if (!activeEntity) return;

  const matchedEpisodes = getEpisodesForEntity(activeEntity);
  const relatedItems = getRelatedEntityItems(activeEntity).slice(0, 18);
  const relatedThemes = themes.filter((theme) => matchedEpisodes.some((episode) => episode.themes.includes(theme.name)));
  const relatedTopics = topics.filter((topic) =>
    matchedEpisodes.some(
      (episode) =>
        episode.primaryTopic === topic.name || episode.secondaryTopics.includes(topic.name),
    ),
  );
  const type = getEntityType(activeEntity);
  const entity = entities.find((item) => item.name === activeEntity);

  entityDrawer.innerHTML = `
    <div class="drawer-header">
      <div>
        <span class="eyebrow">${escapeHtml(type)}</span>
        <h2 id="entity-drawer-title">${escapeHtml(activeEntity)}</h2>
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
          ? `本页综合说明来自以下关联单集及其官方文稿。它们把“${escapeHtml(activeEntity)}”放进不同问题现场，实体页据此建立跨集理解。`
          : `以下单集记录了“${escapeHtml(activeEntity)}”的出现位置，可从具体问题和官方文稿继续核对。`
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
              <button type="button" data-drawer-entity="${escapeHtml(item.name)}">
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
      focusYearInTheme(year);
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
      openEntityDrawer(dataValue(entityButton, "drawerEntity"));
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
renderSpecials();
renderProgramHero();
initializeLazyRelationGraph();
renderThemeMap();
renderThemePaths();
renderTopicPaths();
renderEntityIndex();
renderDetail();

window.addEventListener("popstate", () => {
  const episode = selectInitialEpisode(
    episodes,
    new URLSearchParams(window.location.search).get("year"),
  );
  setActiveYear(episode.year, { updateHistory: false, scrollBehavior: "auto" });
});
}

if (typeof document !== "undefined") {
  initializeReader();
}
