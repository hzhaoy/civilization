# Museum Editorial Knowledge Graph Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the reader in the approved museum-editorial style and make the LLM Wiki relationships explorable through a bounded local graph and a dedicated global graph page.

**Architecture:** Keep `knowledge/wiki/` as the only authored relationship source, compile stable graph nodes, edges, and bidirectional adjacency into `data/wiki-data.ts`, and render only bounded graph views in the browser. Share pure query, layout, URL-state, and markup modules between the episode-local graph and `graph.html`; keep `src/main.ts` responsible for the chronicle reader and `src/graph-page.ts` responsible for global exploration.

**Tech Stack:** Bun 1.3, strict TypeScript, generated static data, semantic HTML, CSS, DOM APIs, SVG, Bun test.

---

## Execution Preconditions

The current worktree contains the verified 111-episode ingestion changes and they overlap files this plan will modify. Before graph implementation:

1. Preserve all existing changes; do not reset, restore, or overwrite them.
2. Confirm the current baseline with:

```bash
bun run check
```

Expected baseline:

```text
raw episodes are complete: 111 official transcripts (1000-1110)
wiki data is current
18 pass
0 fail
Bundled 7 modules
```

3. Commit the verified ingestion baseline separately before Task 1, or use interactive staging for every later commit. Do not mix the ingestion changes into graph-specific commits.
4. Do not hand-edit `data/wiki-data.ts`; regenerate it with `bun run build:data`.

## File Structure

### Existing files to modify

- `src/types.ts`: graph data contracts added to `WikiData`.
- `scripts/wiki-data.ts`: compile graph nodes, edges, and adjacency from episode frontmatter.
- `data/wiki-data.ts`: generated result; never manually edited.
- `index.html`: museum-editorial chronicle shell and local graph entry points.
- `styles.css`: shared museum-editorial visual system and reader/local-graph styles.
- `src/main.ts`: chronicle interactions and local graph orchestration.
- `package.json`: build both HTML entry points.
- `tests/wiki-data.test.ts`: compiler contract coverage.
- `tests/layout.test.ts`: museum shell and responsive layout regression coverage.

### New files

- `src/graph-query.ts`: pure node lookup, search, filtering, overview, and focused-neighborhood selection.
- `src/graph-layout.ts`: deterministic radial and theme-cluster positioning.
- `src/graph-markup.ts`: semantic graph and equivalent-list markup.
- `src/graph-state.ts`: parse and serialize `graph.html` query state.
- `src/graph-page.ts`: global graph controller.
- `graph.html`: dedicated global graph entry point.
- `graph.css`: global graph page layout.
- `tests/graph-query.test.ts`: query and bounded-view contracts.
- `tests/graph-layout.test.ts`: deterministic layout contracts.
- `tests/graph-markup.test.ts`: semantic markup and accessibility contracts.
- `tests/graph-state.test.ts`: URL-state contracts.

## Task 1: Compile a Stable Bidirectional Graph Contract

**Files:**

- Modify: `src/types.ts`
- Modify: `scripts/wiki-data.ts`
- Modify: `tests/wiki-data.test.ts`
- Generate: `data/wiki-data.ts`

- [ ] **Step 1: Write failing graph compiler tests**

Append these imports and tests to `tests/wiki-data.test.ts`:

```ts
import type { GraphNodeType } from "../src/types.ts";

function graphNodeId(type: GraphNodeType, label: string): string {
  return `${type}:${label}`;
}

test("compiles stable graph nodes, edges, and bidirectional adjacency", () => {
  const data = buildWikiData(rootDir);
  const graph = data.overview.graph;
  const episodeId = graphNodeId("episode", "1000");
  const personId = graphNodeId("person", "吕端");
  const themeId = graphNodeId("theme", "制度演化");

  expect(graph.nodes.find((node) => node.id === episodeId)?.year).toBe(1000);
  expect(graph.nodes.find((node) => node.id === personId)?.linkedEpisodeYears).toContain(1000);
  expect(graph.nodes.find((node) => node.id === themeId)?.linkedEpisodeYears).toContain(1000);
  expect(graph.adjacency[episodeId]).toContain(personId);
  expect(graph.adjacency[personId]).toContain(episodeId);
  expect(graph.adjacency[episodeId]).toContain(themeId);
  expect(graph.edges.some((edge) => edge.source === episodeId && edge.target === personId)).toBeTrue();
});

test("keeps same-label nodes separate across graph types", () => {
  const data = buildWikiData(rootDir);
  const ids = new Set(data.overview.graph.nodes.map((node) => node.id));

  for (const node of data.overview.graph.nodes) {
    expect(node.id).toBe(`${node.type}:${node.label}`);
  }

  expect(ids.size).toBe(data.overview.graph.nodes.length);
});

test("never emits graph edges with missing endpoints", () => {
  const data = buildWikiData(rootDir);
  const ids = new Set(data.overview.graph.nodes.map((node) => node.id));

  for (const edge of data.overview.graph.edges) {
    expect(ids.has(edge.source)).toBeTrue();
    expect(ids.has(edge.target)).toBeTrue();
    expect(data.overview.graph.adjacency[edge.source]).toContain(edge.target);
    expect(data.overview.graph.adjacency[edge.target]).toContain(edge.source);
  }
});
```

- [ ] **Step 2: Run the tests and verify the contract is absent**

Run:

```bash
bun test tests/wiki-data.test.ts
```

Expected: TypeScript/runtime failure because `GraphNodeType` and `overview.graph` do not exist.

- [ ] **Step 3: Add the graph types**

Add to `src/types.ts` before `WikiData`:

```ts
export type GraphNodeType =
  | "episode"
  | "theme"
  | "person"
  | "place"
  | "institution"
  | "event";

export type GraphEdgeType =
  | "has_theme"
  | "mentions_person"
  | "mentions_place"
  | "mentions_institution"
  | "mentions_event"
  | "related_episode";

export interface GraphNode {
  readonly id: string;
  readonly type: GraphNodeType;
  readonly label: string;
  readonly subtitle: string;
  readonly year?: number;
  readonly weight: number;
  readonly linkedEpisodeYears: readonly number[];
}

export interface GraphEdge {
  readonly id: string;
  readonly source: string;
  readonly target: string;
  readonly type: GraphEdgeType;
}

export interface GraphData {
  readonly nodes: readonly GraphNode[];
  readonly edges: readonly GraphEdge[];
  readonly adjacency: Readonly<Record<string, readonly string[]>>;
}
```

Add this property to `WikiData.overview`:

```ts
readonly graph: GraphData;
```

- [ ] **Step 4: Implement graph compilation from episode frontmatter**

Update the import in `scripts/wiki-data.ts`:

```ts
import type {
  Episode,
  Entity,
  GraphData,
  GraphEdge,
  GraphEdgeType,
  GraphNode,
  GraphNodeType,
  Theme,
  WikiData,
  WikiLogEntry,
} from "../src/types.ts";
```

Add these helpers after `buildEntityIndex`:

```ts
const graphEntityFields = [
  ["people", "person", "mentions_person", "人物"],
  ["places", "place", "mentions_place", "地点"],
  ["institutions", "institution", "mentions_institution", "制度"],
  ["events", "event", "mentions_event", "事件"],
] as const;

function makeGraphNodeId(type: GraphNodeType, label: string): string {
  return `${type}:${label}`;
}

function buildGraphData(episodes: readonly Episode[], themes: readonly Theme[]): GraphData {
  const nodes = new Map<string, GraphNode>();
  const edges = new Map<string, GraphEdge>();
  const adjacency = new Map<string, Set<string>>();
  const themeByName = new Map(themes.map((theme) => [theme.name, theme]));

  const addNode = (node: GraphNode): void => {
    const current = nodes.get(node.id);
    if (!current) {
      nodes.set(node.id, node);
      adjacency.set(node.id, new Set());
      return;
    }

    nodes.set(node.id, {
      ...current,
      weight: Math.max(current.weight, node.weight),
      linkedEpisodeYears: [...new Set([...current.linkedEpisodeYears, ...node.linkedEpisodeYears])].sort(
        (a, b) => a - b,
      ),
    });
  };

  const addEdge = (source: string, target: string, type: GraphEdgeType): void => {
    const id = `${source}|${type}|${target}`;
    edges.set(id, { id, source, target, type });
    adjacency.get(source)?.add(target);
    adjacency.get(target)?.add(source);
  };

  for (const episode of episodes) {
    const episodeId = makeGraphNodeId("episode", String(episode.year));
    addNode({
      id: episodeId,
      type: "episode",
      label: String(episode.year),
      subtitle: episode.title,
      year: episode.year,
      weight: 1,
      linkedEpisodeYears: [episode.year],
    });

    for (const themeName of episode.themes) {
      const themeId = makeGraphNodeId("theme", themeName);
      const theme = themeByName.get(themeName);
      addNode({
        id: themeId,
        type: "theme",
        label: themeName,
        subtitle: theme?.summary ?? "长期主题",
        weight: theme?.linkedYears.length ?? 1,
        linkedEpisodeYears: theme?.linkedYears ?? [episode.year],
      });
      addEdge(episodeId, themeId, "has_theme");
    }

    for (const [field, nodeType, edgeType, label] of graphEntityFields) {
      for (const name of episode[field]) {
        const nodeId = makeGraphNodeId(nodeType, name);
        addNode({
          id: nodeId,
          type: nodeType,
          label: name,
          subtitle: label,
          weight: 1,
          linkedEpisodeYears: [episode.year],
        });
        addEdge(episodeId, nodeId, edgeType);
      }
    }

    for (const relatedYear of episode.relatedYears) {
      const relatedId = makeGraphNodeId("episode", String(relatedYear));
      const relatedEpisode = episodes.find((item) => item.year === relatedYear);
      if (!relatedEpisode) {
        throw new Error(`Graph relation points to unpublished year: ${episode.year} -> ${relatedYear}`);
      }
      addNode({
        id: relatedId,
        type: "episode",
        label: String(relatedYear),
        subtitle: relatedEpisode.title,
        year: relatedYear,
        weight: 1,
        linkedEpisodeYears: [relatedYear],
      });
      addEdge(episodeId, relatedId, "related_episode");
    }
  }

  const normalizedNodes = [...nodes.values()]
    .map((node) => ({
      ...node,
      weight: node.linkedEpisodeYears.length,
    }))
    .sort((a, b) => a.type.localeCompare(b.type) || a.label.localeCompare(b.label, "zh-CN"));

  return {
    nodes: normalizedNodes,
    edges: [...edges.values()].sort((a, b) => a.id.localeCompare(b.id, "zh-CN")),
    adjacency: Object.fromEntries(
      [...adjacency.entries()]
        .sort(([a], [b]) => a.localeCompare(b, "zh-CN"))
        .map(([id, linkedIds]) => [id, [...linkedIds].sort((a, b) => a.localeCompare(b, "zh-CN"))]),
    ),
  };
}
```

In `buildWikiData`, compute and return the graph:

```ts
const graph = buildGraphData(episodes, themes);
```

```ts
overview: {
  seedYears: episodes.map((episode) => episode.year),
  episodeCount: episodes.length,
  themes,
  entities,
  graph,
  log: readRecentLogEntries(rootDir),
},
```

- [ ] **Step 5: Generate data and run graph compiler tests**

Run:

```bash
bun run build:data
bun test tests/wiki-data.test.ts
bun run typecheck
```

Expected: generated data is updated, all wiki-data tests pass, and TypeScript reports no errors.

- [ ] **Step 6: Commit only graph-contract changes**

```bash
git add src/types.ts scripts/wiki-data.ts tests/wiki-data.test.ts data/wiki-data.ts
git commit -m "feat: make wiki relationships available as stable graph data" \
  -m "Compile typed nodes, explicit episode edges, and bidirectional adjacency from the existing episode frontmatter." \
  -m "Constraint: knowledge/wiki remains the only authored relationship source
Rejected: Parse arbitrary Markdown backlinks | frontmatter already provides the stable relationship contract
Confidence: high
Scope-risk: moderate
Directive: Do not hand-edit data/wiki-data.ts or infer semantic entity-to-entity predicates
Tested: bun test tests/wiki-data.test.ts; bun run typecheck
Co-authored-by: OmX <omx@oh-my-codex.dev>"
```

## Task 2: Build Pure Graph Query and Deterministic Layout Modules

**Files:**

- Create: `src/graph-query.ts`
- Create: `src/graph-layout.ts`
- Create: `tests/graph-query.test.ts`
- Create: `tests/graph-layout.test.ts`

- [ ] **Step 1: Write failing bounded-query tests**

Create `tests/graph-query.test.ts`:

```ts
import { describe, expect, test } from "bun:test";

import { wikiData } from "../data/wiki-data.ts";
import {
  buildGraphIndex,
  getEpisodeNeighborhood,
  getFocusedNeighborhood,
  getThemeOverview,
  searchGraphNodes,
} from "../src/graph-query.ts";

const index = buildGraphIndex(wikiData.overview.graph);

describe("graph queries", () => {
  test("limits the local episode graph by node type", () => {
    const view = getEpisodeNeighborhood(index, 1000);
    const counts = view.nodes.reduce<Record<string, number>>((result, node) => {
      result[node.type] = (result[node.type] ?? 0) + 1;
      return result;
    }, {});

    expect(counts.theme ?? 0).toBeLessThanOrEqual(4);
    expect(counts.person ?? 0).toBeLessThanOrEqual(6);
    expect(counts.institution ?? 0).toBeLessThanOrEqual(4);
    expect(counts.event ?? 0).toBeLessThanOrEqual(4);
    expect(counts.place ?? 0).toBeLessThanOrEqual(3);
  });

  test("focuses an entity through reverse adjacency", () => {
    const view = getFocusedNeighborhood(index, "person:王安石", 40);
    expect(view.focus?.id).toBe("person:王安石");
    expect(view.nodes.some((node) => node.id === "episode:1069")).toBeTrue();
    expect(view.nodes.length).toBeLessThanOrEqual(41);
  });

  test("builds a bounded four-theme overview", () => {
    const view = getThemeOverview(index, 80);
    expect(view.nodes.filter((node) => node.type === "theme")).toHaveLength(4);
    expect(view.nodes.length).toBeLessThanOrEqual(80);
  });

  test("searches all graph node labels but returns at most twenty results", () => {
    const results = searchGraphNodes(index, "王安石", 20);
    expect(results[0]?.id).toBe("person:王安石");
    expect(results.length).toBeLessThanOrEqual(20);
  });
});
```

- [ ] **Step 2: Write failing deterministic-layout tests**

Create `tests/graph-layout.test.ts`:

```ts
import { describe, expect, test } from "bun:test";

import { layoutRadialGraph, layoutThemeOverview } from "../src/graph-layout.ts";
import type { GraphNode } from "../src/types.ts";

const nodes: GraphNode[] = [
  { id: "episode:1000", type: "episode", label: "1000", subtitle: "中心", year: 1000, weight: 1, linkedEpisodeYears: [1000] },
  { id: "theme:制度演化", type: "theme", label: "制度演化", subtitle: "主题", weight: 8, linkedEpisodeYears: [1000] },
  { id: "person:吕端", type: "person", label: "吕端", subtitle: "人物", weight: 2, linkedEpisodeYears: [1000, 1001] },
];

describe("graph layout", () => {
  test("returns stable radial positions for the same input", () => {
    expect(layoutRadialGraph(nodes, "episode:1000")).toEqual(layoutRadialGraph(nodes, "episode:1000"));
    expect(layoutRadialGraph(nodes, "episode:1000").find((node) => node.id === "episode:1000")).toMatchObject({
      x: 50,
      y: 50,
    });
  });

  test("keeps every positioned node inside the canvas", () => {
    for (const node of layoutThemeOverview(nodes)) {
      expect(node.x).toBeGreaterThanOrEqual(5);
      expect(node.x).toBeLessThanOrEqual(95);
      expect(node.y).toBeGreaterThanOrEqual(8);
      expect(node.y).toBeLessThanOrEqual(92);
    }
  });
});
```

- [ ] **Step 3: Run the tests and verify both modules are missing**

Run:

```bash
bun test tests/graph-query.test.ts tests/graph-layout.test.ts
```

Expected: module resolution failures for `src/graph-query.ts` and `src/graph-layout.ts`.

- [ ] **Step 4: Implement graph indexing and bounded selection**

Create `src/graph-query.ts` with these exported contracts:

```ts
import type { GraphData, GraphEdge, GraphNode, GraphNodeType } from "./types.ts";

export interface GraphIndex {
  readonly data: GraphData;
  readonly nodesById: ReadonlyMap<string, GraphNode>;
  readonly edgesByNodeId: ReadonlyMap<string, readonly GraphEdge[]>;
}

export interface GraphView {
  readonly focus: GraphNode | null;
  readonly nodes: readonly GraphNode[];
  readonly edges: readonly GraphEdge[];
  readonly hiddenCounts: Readonly<Partial<Record<GraphNodeType, number>>>;
}

const episodeLimits: Readonly<Partial<Record<GraphNodeType, number>>> = {
  theme: 4,
  person: 6,
  institution: 4,
  event: 4,
  place: 3,
  episode: 3,
};

export function buildGraphIndex(data: GraphData): GraphIndex;
export function getEpisodeNeighborhood(index: GraphIndex, year: number): GraphView;
export function getFocusedNeighborhood(index: GraphIndex, focusId: string, limit?: number): GraphView;
export function getThemeOverview(index: GraphIndex, limit?: number): GraphView;
export function searchGraphNodes(index: GraphIndex, term: string, limit?: number): GraphNode[];
export function filterGraphNodes(
  nodes: readonly GraphNode[],
  filters: {
    readonly theme?: string;
    readonly types?: ReadonlySet<GraphNodeType>;
    readonly from?: number;
    readonly to?: number;
  },
): GraphNode[];
```

Implementation rules:

- Build maps once; do not scan all nodes on every click.
- Rank non-episode nodes by `weight` descending, then label.
- Rank episode nodes by year.
- `getEpisodeNeighborhood` uses `episodeLimits` and reports omitted totals in `hiddenCounts`.
- `getFocusedNeighborhood` returns the focus plus at most 40 direct neighbors.
- `getThemeOverview` always includes all four themes, then fills each theme region with its highest-weight episodes and entities without exceeding 80 nodes.
- `searchGraphNodes` normalizes with `trim().toLocaleLowerCase("zh-CN")`, puts exact matches first, then prefix matches, then substring matches.
- Return only edges whose two endpoints are visible.

- [ ] **Step 5: Implement deterministic layouts**

Create `src/graph-layout.ts`:

```ts
import type { GraphNode, GraphNodeType } from "./types.ts";

export interface PositionedGraphNode extends GraphNode {
  readonly x: number;
  readonly y: number;
}

const typeAngles: Readonly<Record<GraphNodeType, number>> = {
  theme: -90,
  person: -25,
  institution: 35,
  event: 100,
  place: 165,
  episode: 220,
};

export function layoutRadialGraph(
  nodes: readonly GraphNode[],
  focusId: string,
): PositionedGraphNode[];

export function layoutThemeOverview(nodes: readonly GraphNode[]): PositionedGraphNode[];
```

Implementation rules:

- Place the focus at `{ x: 50, y: 50 }`.
- Group neighbors by type and position each group around its fixed angle.
- Use radii from 24 to 38 and deterministic offsets derived from sorted node IDs.
- Clamp every coordinate to `x: 5..95`, `y: 8..92`.
- Theme overview centers are fixed:

```ts
const themeCenters = [
  { x: 25, y: 28 },
  { x: 75, y: 28 },
  { x: 25, y: 72 },
  { x: 75, y: 72 },
] as const;
```

- Distribute each theme's non-theme nodes in concentric deterministic rings around its center.
- Never use `Math.random`.

- [ ] **Step 6: Run pure graph tests**

Run:

```bash
bun test tests/graph-query.test.ts tests/graph-layout.test.ts
bun run typecheck
```

Expected: all new tests pass and TypeScript reports no errors.

- [ ] **Step 7: Commit the graph engine**

```bash
git add src/graph-query.ts src/graph-layout.ts tests/graph-query.test.ts tests/graph-layout.test.ts
git commit -m "feat: keep graph exploration readable at wiki scale" \
  -m "Add indexed bounded queries and deterministic layouts for local and global graph views." \
  -m "Constraint: The browser must not render all 1231 entities at once
Rejected: Random force layout | unstable positions make historical exploration harder to follow
Confidence: high
Scope-risk: narrow
Directive: Keep local views at one hop and global overview at or below 80 nodes
Tested: bun test tests/graph-query.test.ts tests/graph-layout.test.ts; bun run typecheck
Co-authored-by: OmX <omx@oh-my-codex.dev>"
```

## Task 3: Rebuild the Chronicle Reader in the Approved Museum Style

**Files:**

- Modify: `index.html`
- Modify: `styles.css`
- Modify: `src/main.ts`
- Modify: `tests/layout.test.ts`

- [ ] **Step 1: Add failing structural tests for the approved shell**

Extend `tests/layout.test.ts`:

```ts
const indexHtml = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("uses chronology as the primary museum-editorial navigation", () => {
  expect(indexHtml).toContain('href="#program-timeline">编年</a>');
  expect(indexHtml).toContain('href="#themes">主题</a>');
  expect(indexHtml).toContain('href="./graph.html">知识图谱</a>');
  expect(indexHtml).toContain('class="editorial-year"');
  expect(indexHtml).toContain('class="reading-entry-grid"');
});

test("uses the light museum palette rather than the previous dark player shell", () => {
  expect(styles).toMatch(/--paper:\s*#f3eee2/);
  expect(styles).toMatch(/--ink:\s*#25231f/);
  expect(styles).toMatch(/--cinnabar:\s*#a33a2b/);
  expect(indexHtml).not.toContain('class="program-player"');
});
```

- [ ] **Step 2: Run layout tests and verify the museum shell is absent**

Run:

```bash
bun test tests/layout.test.ts
```

Expected: new tests fail on missing navigation, classes, and palette.

- [ ] **Step 3: Restructure `index.html` without breaking data hooks**

Keep these existing IDs because `src/main.ts` owns them:

```text
program-meta
program-stats
program-screen-content
program-range
program-year-axis
reader-range
reader-summary
episode-search
theme-filters
year-list
overview-description
overview-metrics
relation-graph
theme-map
theme-paths
entity-index
gap-list
log-list
episode-detail
entity-drawer
drawer-backdrop
```

Change the visible shell to:

```html
<header class="site-header" aria-label="主导航">
  <a class="brand" href="#top">
    <strong>文明之旅</strong>
    <small>从公元 1000 年出发，逐年讲述文明史</small>
  </a>
  <nav class="desktop-nav">
    <a href="#program-timeline">编年</a>
    <a href="#themes">主题</a>
    <a href="./graph.html">知识图谱</a>
    <a href="#sources">关于</a>
  </nav>
</header>
```

Replace the dark player hero with an editorial hero that keeps `program-screen-content`:

```html
<section class="program-landing" aria-label="文明之旅节目首页">
  <div class="program-hero-copy">
    <span class="eyebrow">从一年进入文明</span>
    <div class="editorial-year" id="program-screen-content"></div>
    <div class="program-meta" id="program-meta"></div>
    <div class="program-stats" id="program-stats"></div>
  </div>
  <figure class="editorial-hero-art">
    <img src="./assets/civilization-map-hero.png" alt="公元 1000 年欧亚文明地图意象" />
  </figure>
  <section class="program-timeline" id="program-timeline" aria-label="文明时间线">
    <div class="program-section-title">
      <h2>文明时间线 <span id="program-range"></span></h2>
      <a href="./graph.html">进入全局图谱</a>
    </div>
    <div class="program-year-axis" id="program-year-axis"></div>
  </section>
</section>
```

Add a three-card reading entry block with anchors to the existing detail sections:

```html
<section class="reading-entry-grid" aria-label="本集阅读入口">
  <a href="#episode-world"><span>01</span><strong>世界局势</strong></a>
  <a href="#episode-china"><span>02</span><strong>中国现场</strong></a>
  <a href="#episode-argument"><span>03</span><strong>论证地图</strong></a>
</section>
```

Add `id="themes"` to the theme section.

- [ ] **Step 4: Replace the visual tokens and main layout**

At the top of `styles.css`, use:

```css
:root {
  --paper: #f3eee2;
  --paper-strong: #e8deca;
  --paper-soft: #faf7f0;
  --ink: #25231f;
  --ink-soft: #5d584f;
  --muted: #80776a;
  --line: rgba(83, 68, 48, 0.22);
  --line-strong: rgba(83, 68, 48, 0.42);
  --cinnabar: #a33a2b;
  --mineral: #486f70;
  --mineral-soft: #dce7e3;
  --gold: #a17b43;
  --shadow: 0 18px 48px rgba(66, 50, 31, 0.12);
  --radius-sm: 4px;
  --radius-md: 10px;
  --page-pad: clamp(18px, 4vw, 64px);
  color-scheme: light;
}
```

Apply these layout contracts:

```css
body {
  margin: 0;
  min-width: 320px;
  background: var(--paper);
  color: var(--ink);
  font-family: "Noto Serif SC", "Songti SC", "STSong", serif;
}

.site-header {
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 76px;
  padding: 0 var(--page-pad);
  border-bottom: 1px solid var(--line);
  background: rgba(250, 247, 240, 0.94);
  backdrop-filter: blur(18px);
}

.program-landing {
  display: grid;
  grid-template-columns: minmax(360px, 0.9fr) minmax(520px, 1.1fr);
  gap: clamp(32px, 6vw, 96px);
  padding: 56px var(--page-pad) 32px;
  background: var(--paper-soft);
}

.editorial-year strong {
  display: block;
  font: 500 clamp(92px, 13vw, 210px) / 0.88 Georgia, serif;
  letter-spacing: -0.07em;
}

.editorial-hero-art img {
  width: 100%;
  min-height: 430px;
  object-fit: cover;
  filter: saturate(0.68) contrast(0.94) sepia(0.12);
  mask-image: linear-gradient(90deg, transparent 0, black 12%, black 100%);
}

.program-timeline {
  grid-column: 1 / -1;
  border-top: 1px solid var(--line);
  padding-top: 24px;
}

.reading-entry-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}
```

Restyle all existing panels from dark translucent surfaces to `var(--paper-soft)` with `var(--line)` borders. Remove the fixed background image, player chrome, neon effects, and dark `color-scheme`.

- [ ] **Step 5: Adapt hero rendering to the new markup**

Update `renderProgramHero` in `src/main.ts` so `program-screen-content` renders:

```ts
programScreenContent.innerHTML = `
  <span class="editorial-kicker">公元 · ${escapeHtml(latestEpisode.year)}</span>
  <strong>${latestEpisode.year}</strong>
  <h1>${escapeHtml(latestEpisode.title)}</h1>
  <p>${escapeHtml(latestEpisode.coreQuestion)}</p>
  <div class="editorial-actions">
    <button type="button" data-hero-latest="${latestEpisode.year}">阅读本年</button>
    <a href="./graph.html?focus=${encodeURIComponent(`episode:${latestEpisode.year}`)}">查看关系图</a>
  </div>
`;
```

Delete player-only markup and rendering assumptions. Preserve year selection, search, theme filtering, entity drawer behavior, and source links.

- [ ] **Step 6: Run layout, type, and regression tests**

Run:

```bash
bun test tests/layout.test.ts
bun run typecheck
bun test
```

Expected: all tests pass and the existing reader behavior remains covered.

- [ ] **Step 7: Commit the museum shell**

```bash
git add index.html styles.css src/main.ts tests/layout.test.ts
git commit -m "feat: make chronology the visual center of the reader" \
  -m "Replace the dense dark player shell with the approved museum-editorial hierarchy while retaining the existing reader hooks." \
  -m "Constraint: Chronology remains primary and the map stays a supporting yearly context
Rejected: Preserve the video-player hero | it competes with the reader and graph information hierarchy
Confidence: high
Scope-risk: broad
Directive: Keep program data hooks stable when refining the presentation
Tested: bun test tests/layout.test.ts; bun run typecheck; bun test
Co-authored-by: OmX <omx@oh-my-codex.dev>"
```

## Task 4: Add a Reusable Semantic Graph Renderer and Local Episode Graph

**Files:**

- Create: `src/graph-markup.ts`
- Create: `tests/graph-markup.test.ts`
- Modify: `index.html`
- Modify: `src/main.ts`
- Modify: `styles.css`

- [ ] **Step 1: Write failing semantic graph markup tests**

Create `tests/graph-markup.test.ts`:

```ts
import { expect, test } from "bun:test";

import { renderGraphMarkup } from "../src/graph-markup.ts";
import type { GraphView } from "../src/graph-query.ts";

const view: GraphView = {
  focus: {
    id: "episode:1000",
    type: "episode",
    label: "1000",
    subtitle: "宋代如何走出五代阴影？",
    year: 1000,
    weight: 1,
    linkedEpisodeYears: [1000],
  },
  nodes: [
    {
      id: "episode:1000",
      type: "episode",
      label: "1000",
      subtitle: "宋代如何走出五代阴影？",
      year: 1000,
      weight: 1,
      linkedEpisodeYears: [1000],
    },
    {
      id: "person:吕端",
      type: "person",
      label: "吕端",
      subtitle: "人物",
      weight: 1,
      linkedEpisodeYears: [1000],
    },
  ],
  edges: [
    {
      id: "episode:1000|mentions_person|person:吕端",
      source: "episode:1000",
      target: "person:吕端",
      type: "mentions_person",
    },
  ],
  hiddenCounts: {},
};

test("renders keyboard-focusable graph nodes and an equivalent list", () => {
  const markup = renderGraphMarkup(view, { mode: "local" });
  expect(markup).toContain('data-graph-node="person:吕端"');
  expect(markup).toContain('aria-label="吕端，人物"');
  expect(markup).toContain('class="graph-equivalent-list"');
  expect(markup).toContain("共同出现于 1000");
});
```

- [ ] **Step 2: Run the test and verify the renderer is missing**

Run:

```bash
bun test tests/graph-markup.test.ts
```

Expected: module resolution failure for `src/graph-markup.ts`.

- [ ] **Step 3: Implement safe graph markup**

Create `src/graph-markup.ts` exporting:

```ts
import type { GraphView } from "./graph-query.ts";
import type { PositionedGraphNode } from "./graph-layout.ts";

export interface GraphMarkupOptions {
  readonly mode: "local" | "global";
  readonly positions?: readonly PositionedGraphNode[];
}

export function renderGraphMarkup(view: GraphView, options: GraphMarkupOptions): string;
```

Implementation requirements:

- Escape every node label, subtitle, and ID before interpolation.
- Render visible edges in one `<svg aria-hidden="true">`.
- Render every node as:

```html
<button
  class="knowledge-node knowledge-node-person"
  type="button"
  data-graph-node="person:吕端"
  aria-label="吕端，人物"
>
  <span>吕端</span>
  <small>人物 · 1 集</small>
</button>
```

- Render a `.graph-equivalent-list` after the canvas with the same buttons in document order.
- For a non-episode focus, label episode neighbors as `共同出现于 <year>`; do not invent semantic predicates.
- Render hidden counts as buttons with `data-graph-expand-type`.
- Render an empty state with `data-graph-reset` when the view has no visible nodes.

- [ ] **Step 4: Add the local graph shell**

Replace the existing relation section in `index.html` with:

```html
<section class="overview-section relation-section" id="episode-graph">
  <div class="section-title graph-section-title">
    <div>
      <span>本集关系图</span>
      <strong>从当前年份向外看</strong>
    </div>
    <div class="graph-actions">
      <button type="button" data-local-graph-home>返回本集</button>
      <a id="global-graph-link" href="./graph.html">在全局图谱中查看</a>
    </div>
  </div>
  <div class="relation-graph" id="relation-graph" aria-live="polite"></div>
  <aside class="local-graph-detail" id="local-graph-detail" aria-live="polite"></aside>
</section>
```

- [ ] **Step 5: Replace the old fixed relation renderer in `src/main.ts`**

Import:

```ts
import { layoutRadialGraph } from "./graph-layout.ts";
import { renderGraphMarkup } from "./graph-markup.ts";
import { buildGraphIndex, getEpisodeNeighborhood, getFocusedNeighborhood } from "./graph-query.ts";
```

Initialize once:

```ts
const graphIndex = buildGraphIndex(wikiData.overview.graph);
const localGraphDetail = requiredElement<HTMLElement>("#local-graph-detail");
const globalGraphLink = requiredElement<HTMLAnchorElement>("#global-graph-link");
let localGraphFocusId: string | null = null;
```

Replace `renderRelationGraph` with behavior that:

1. Uses `getEpisodeNeighborhood(graphIndex, activeYear)` when no local focus exists.
2. Uses `getFocusedNeighborhood(graphIndex, localGraphFocusId, 40)` after a node click.
3. Calls `layoutRadialGraph(view.nodes, view.focus?.id ?? \`episode:${activeYear}\`)`.
4. Writes `renderGraphMarkup(view, { mode: "local", positions })`.
5. Updates `globalGraphLink.href` with the encoded focus ID.
6. Shows the focused node type, subtitle, and linked episode buttons in `localGraphDetail`.
7. Clears `localGraphFocusId` whenever `activeYear` changes.

Use one delegated click handler on `relationGraph`:

```ts
relationGraph.addEventListener("click", (event) => {
  const button = closestButton(event, "[data-graph-node]");
  if (!button) return;
  const nodeId = dataValue(button, "graphNode");
  const node = graphIndex.nodesById.get(nodeId);
  if (node?.type === "episode" && node.year !== undefined) {
    setActiveYear(node.year);
    return;
  }
  localGraphFocusId = nodeId;
  renderRelationGraph();
});
```

Bind `[data-local-graph-home]` to clear focus and rerender.

- [ ] **Step 6: Style the local graph in the museum system**

Add:

```css
.relation-canvas {
  position: relative;
  min-height: 460px;
  overflow: hidden;
  border: 1px solid var(--line);
  background:
    linear-gradient(rgba(83, 68, 48, 0.045) 1px, transparent 1px),
    linear-gradient(90deg, rgba(83, 68, 48, 0.04) 1px, transparent 1px),
    var(--paper-soft);
  background-size: 48px 48px;
}

.knowledge-node {
  position: absolute;
  z-index: 2;
  min-width: 88px;
  max-width: 152px;
  padding: 10px 12px;
  border: 1px solid var(--line-strong);
  border-radius: 999px;
  background: var(--paper-soft);
  color: var(--ink);
  transform: translate(-50%, -50%);
}

.knowledge-node-episode { border-color: var(--cinnabar); }
.knowledge-node-theme { border-color: var(--mineral); background: var(--mineral-soft); }
.knowledge-node-person { border-color: var(--gold); }
.knowledge-node-place { border-color: #71828c; }
.knowledge-node-institution { border-color: #56715d; }
.knowledge-node-event { border-color: #9b6547; }

.graph-equivalent-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}
```

Add visible focus styles and a non-color type label.

- [ ] **Step 7: Verify local exploration**

Run:

```bash
bun test tests/graph-markup.test.ts
bun run typecheck
bun test
```

Expected: all tests pass.

- [ ] **Step 8: Commit the local graph**

```bash
git add src/graph-markup.ts tests/graph-markup.test.ts index.html src/main.ts styles.css
git commit -m "feat: reveal each episode through its nearest wiki relationships" \
  -m "Replace the fixed decorative relation view with a bounded, keyboard-accessible graph that can focus entities and return to the episode." \
  -m "Constraint: Local exploration stays one hop from the current focus
Rejected: Expand nodes without a limit | large entities would overwhelm the reader
Confidence: high
Scope-risk: moderate
Directive: Label entity co-occurrence by episode rather than inventing predicates
Tested: bun test tests/graph-markup.test.ts; bun run typecheck; bun test
Co-authored-by: OmX <omx@oh-my-codex.dev>"
```

## Task 5: Implement URL State for Shareable Global Exploration

**Files:**

- Create: `src/graph-state.ts`
- Create: `tests/graph-state.test.ts`

- [ ] **Step 1: Write failing URL-state tests**

Create `tests/graph-state.test.ts`:

```ts
import { expect, test } from "bun:test";

import { parseGraphState, serializeGraphState } from "../src/graph-state.ts";

test("round-trips graph focus and filters", () => {
  const state = {
    focus: "person:王安石",
    theme: "制度演化",
    types: new Set(["episode", "person"] as const),
    from: 1060,
    to: 1080,
  };
  expect(parseGraphState(serializeGraphState(state))).toEqual(state);
});

test("drops invalid years and unsupported node types", () => {
  const state = parseGraphState("?types=person,unknown&from=abc&to=1080");
  expect([...state.types]).toEqual(["person"]);
  expect(state.from).toBeUndefined();
  expect(state.to).toBe(1080);
});
```

- [ ] **Step 2: Run the test and verify the module is missing**

Run:

```bash
bun test tests/graph-state.test.ts
```

Expected: module resolution failure.

- [ ] **Step 3: Implement the URL-state contract**

Create `src/graph-state.ts`:

```ts
import type { GraphNodeType } from "./types.ts";

export interface GraphPageState {
  readonly focus?: string;
  readonly theme?: string;
  readonly types: ReadonlySet<GraphNodeType>;
  readonly from?: number;
  readonly to?: number;
}

const graphNodeTypes = new Set<GraphNodeType>([
  "episode",
  "theme",
  "person",
  "place",
  "institution",
  "event",
]);

export function parseGraphState(search: string): GraphPageState;
export function serializeGraphState(state: GraphPageState): string;
```

Implementation rules:

- Use `URLSearchParams`.
- Preserve Chinese labels through normal URL encoding.
- Accept only known `GraphNodeType` values.
- Accept years only when they are finite integers.
- Omit empty values from serialization.
- Sort `types` before serialization for stable URLs.

- [ ] **Step 4: Run state tests**

Run:

```bash
bun test tests/graph-state.test.ts
bun run typecheck
```

Expected: both tests pass.

- [ ] **Step 5: Commit graph URL state**

```bash
git add src/graph-state.ts tests/graph-state.test.ts
git commit -m "feat: make graph discoveries resumable and shareable" \
  -m "Represent focus, theme, node types, and year range in a validated stable query string." \
  -m "Constraint: Refresh and copied URLs must restore the same graph context
Rejected: Store graph state only in memory | navigation and sharing would lose the user's path
Confidence: high
Scope-risk: narrow
Tested: bun test tests/graph-state.test.ts; bun run typecheck
Co-authored-by: OmX <omx@oh-my-codex.dev>"
```

## Task 6: Build the Dedicated Global Graph Page

**Files:**

- Create: `graph.html`
- Create: `src/graph-page.ts`
- Create: `graph.css`
- Modify: `package.json`
- Modify: `tests/layout.test.ts`

- [ ] **Step 1: Add failing page and build-entry tests**

Extend `tests/layout.test.ts`:

```ts
const graphHtml = readFileSync(new URL("../graph.html", import.meta.url), "utf8");
const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as {
  scripts: Record<string, string>;
};

test("provides a dedicated semantic graph page", () => {
  expect(graphHtml).toContain('id="graph-search"');
  expect(graphHtml).toContain('id="graph-canvas"');
  expect(graphHtml).toContain('id="graph-detail"');
  expect(graphHtml).toContain('id="graph-type-filters"');
  expect(graphHtml).toContain('src="./src/graph-page.ts"');
});

test("builds both static HTML entry points", () => {
  expect(packageJson.scripts.build).toContain("./index.html ./graph.html");
});
```

- [ ] **Step 2: Run layout tests and verify the page is absent**

Run:

```bash
bun test tests/layout.test.ts
```

Expected: missing `graph.html` and unchanged build command failures.

- [ ] **Step 3: Create the global graph HTML shell**

Create `graph.html` with:

```html
<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="description" content="探索《文明之旅》剧集、主题、人物、地点、制度和事件之间的关系。" />
    <title>知识图谱 | 文明之旅</title>
    <link rel="stylesheet" href="./styles.css" />
    <link rel="stylesheet" href="./graph.css" />
  </head>
  <body class="graph-page">
    <header class="site-header">
      <a class="brand" href="./index.html"><strong>文明之旅</strong><small>知识图谱</small></a>
      <nav class="desktop-nav">
        <a href="./index.html#program-timeline">编年</a>
        <a href="./index.html#themes">主题</a>
        <a aria-current="page" href="./graph.html">知识图谱</a>
      </nav>
    </header>
    <main class="graph-shell">
      <aside class="graph-controls" aria-label="图谱筛选">
        <h1>文明知识图谱</h1>
        <label>
          <span>搜索</span>
          <input id="graph-search" type="search" placeholder="年份、剧集、人物、制度或事件" />
        </label>
        <div id="graph-search-results" aria-live="polite"></div>
        <fieldset id="graph-type-filters"><legend>节点类型</legend></fieldset>
        <fieldset id="graph-theme-filters"><legend>主题</legend></fieldset>
        <div class="graph-year-filter">
          <label>从 <input id="graph-year-from" type="number" min="1000" max="1110" /></label>
          <label>到 <input id="graph-year-to" type="number" min="1000" max="1110" /></label>
        </div>
        <button id="graph-reset" type="button">重置视图</button>
      </aside>
      <section class="global-graph-stage">
        <div class="global-graph-toolbar">
          <button id="graph-back" type="button">返回上一步</button>
          <p id="graph-status" aria-live="polite"></p>
        </div>
        <div id="graph-canvas"></div>
      </section>
      <aside id="graph-detail" class="graph-detail" aria-live="polite"></aside>
    </main>
    <script type="module" src="./src/graph-page.ts"></script>
  </body>
</html>
```

- [ ] **Step 4: Implement the global graph controller**

Create `src/graph-page.ts` that:

1. Imports `wikiData`, query helpers, layout helpers, markup, and URL state.
2. Builds one `GraphIndex`.
3. Parses initial state from `location.search`.
4. Validates `state.focus` against `nodesById`; if absent, displays “节点不存在或已更名” and uses the overview.
5. Uses `getThemeOverview(index, 80)` without focus.
6. Uses `getFocusedNeighborhood(index, focus, 40)` with focus.
7. Applies type, theme, and year filters before layout.
8. Renders search results with at most 20 nodes.
9. Maintains a focus history stack for “返回上一步”.
10. Uses `history.replaceState` after every state change.
11. Renders a detail panel with node type, subtitle, linked years, a reader link for episodes, and “共同出现于” episode links for entities.
12. Handles delegated node clicks, filter changes, reset, search selection, and keyboard navigation.

Use these type labels:

```ts
const graphTypeLabels = {
  episode: "剧集",
  theme: "主题",
  person: "人物",
  place: "地点",
  institution: "制度",
  event: "事件",
} as const;
```

When linking to the reader:

```ts
function readerUrl(year: number): string {
  return `./index.html?year=${year}#reader`;
}
```

Update `src/main.ts` initialization to read `?year=` and select that episode when it exists.

- [ ] **Step 5: Add the global graph stylesheet**

Create `graph.css` with:

```css
.graph-page {
  min-height: 100vh;
  background: var(--paper);
}

.graph-shell {
  display: grid;
  grid-template-columns: minmax(250px, 0.25fr) minmax(560px, 1fr) minmax(260px, 0.28fr);
  min-height: calc(100vh - 76px);
}

.graph-controls,
.graph-detail {
  padding: 28px;
  border-right: 1px solid var(--line);
  background: var(--paper-soft);
}

.graph-detail {
  border-right: 0;
  border-left: 1px solid var(--line);
}

.global-graph-stage {
  min-width: 0;
  padding: 24px;
}

#graph-canvas .relation-canvas {
  min-height: calc(100vh - 160px);
}

@media (max-width: 980px) {
  .graph-shell {
    grid-template-columns: 1fr;
  }

  .graph-controls,
  .graph-detail {
    border: 0;
    border-bottom: 1px solid var(--line);
  }

  #graph-canvas .relation-canvas {
    min-height: 620px;
  }
}
```

Complete the controls, search-result, detail, toolbar, selected-node, dimmed-node, and empty-state styles using the shared museum tokens.

- [ ] **Step 6: Build both entry points**

Change `package.json`:

```json
"build": "rm -rf dist && bun build ./index.html ./graph.html --outdir dist --target browser --production"
```

- [ ] **Step 7: Run graph page tests and production build**

Run:

```bash
bun test tests/layout.test.ts tests/graph-state.test.ts tests/graph-query.test.ts tests/graph-layout.test.ts tests/graph-markup.test.ts
bun run typecheck
bun run build
test -f dist/index.html
test -f dist/graph.html
```

Expected: tests pass and both HTML files exist under `dist/`.

- [ ] **Step 8: Commit the global explorer**

```bash
git add graph.html graph.css src/graph-page.ts src/main.ts package.json tests/layout.test.ts
git commit -m "feat: let readers traverse the civilization graph beyond one episode" \
  -m "Add a dedicated shareable graph page with bounded overview, focus history, search, filters, and reader links." \
  -m "Constraint: The site remains a static multi-entry Bun application
Rejected: Put the full graph in a modal | the dataset and controls need a dedicated workspace
Confidence: high
Scope-risk: broad
Directive: Keep URL state backward-compatible when adding future graph filters
Tested: focused graph tests; bun run typecheck; bun run build; dist entry checks
Co-authored-by: OmX <omx@oh-my-codex.dev>"
```

## Task 7: Complete Keyboard, Reduced-Motion, and Responsive Behavior

**Files:**

- Modify: `src/graph-page.ts`
- Modify: `src/main.ts`
- Modify: `styles.css`
- Modify: `graph.css`
- Modify: `tests/graph-markup.test.ts`
- Modify: `tests/layout.test.ts`

- [ ] **Step 1: Add failing accessibility regression tests**

Extend `tests/graph-markup.test.ts`:

```ts
test("exposes graph type and weight without relying on color", () => {
  const markup = renderGraphMarkup(view, { mode: "local" });
  expect(markup).toContain("人物 · 1 集");
  expect(markup).toContain('type="button"');
});
```

Extend `tests/layout.test.ts`:

```ts
const graphStyles = readFileSync(new URL("../graph.css", import.meta.url), "utf8");

test("supports reduced motion and a single-column global graph", () => {
  expect(`${styles}\n${graphStyles}`).toMatch(/prefers-reduced-motion:\s*reduce/);
  expect(graphStyles).toMatch(/@media\s*\(max-width:\s*980px\)/);
  expect(graphStyles).toMatch(/grid-template-columns:\s*1fr/);
});
```

- [ ] **Step 2: Run tests and confirm reduced-motion coverage is absent**

Run:

```bash
bun test tests/graph-markup.test.ts tests/layout.test.ts
```

Expected: reduced-motion assertion fails until styles are added.

- [ ] **Step 3: Add keyboard graph navigation**

In both graph controllers:

- Build an ordered array of visible `[data-graph-node]` buttons.
- `ArrowRight` and `ArrowDown` focus the next button.
- `ArrowLeft` and `ArrowUp` focus the previous button.
- `Enter` uses the button's existing click behavior.
- `Escape` returns local graph focus to the episode or global graph focus to the previous history entry.
- Preserve ordinary keyboard behavior when the event target is an input.

Use:

```ts
function moveGraphKeyboardFocus(event: KeyboardEvent, container: HTMLElement): void {
  if (event.target instanceof HTMLInputElement) return;
  const buttons = [...container.querySelectorAll<HTMLButtonElement>("[data-graph-node]")];
  const currentIndex = buttons.indexOf(document.activeElement as HTMLButtonElement);
  const delta = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : -1;
  if (!["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"].includes(event.key)) return;
  event.preventDefault();
  const nextIndex = currentIndex < 0 ? 0 : (currentIndex + delta + buttons.length) % buttons.length;
  buttons[nextIndex]?.focus();
}
```

- [ ] **Step 4: Add reduced-motion and mobile fallback styles**

Add:

```css
@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    scroll-behavior: auto !important;
    transition-duration: 0.01ms !important;
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
  }
}

@media (max-width: 760px) {
  .program-landing,
  .reading-entry-grid {
    grid-template-columns: 1fr;
  }

  .editorial-hero-art img {
    min-height: 280px;
    mask-image: linear-gradient(180deg, black 70%, transparent);
  }

  .relation-canvas {
    min-height: 540px;
  }

  .graph-equivalent-list {
    display: grid;
    grid-template-columns: 1fr;
  }
}
```

On screens below 760px, show the equivalent list before the visual canvas in reading order.

- [ ] **Step 5: Run accessibility and full unit tests**

Run:

```bash
bun test tests/graph-markup.test.ts tests/layout.test.ts
bun run typecheck
bun test
```

Expected: all tests pass.

- [ ] **Step 6: Commit accessibility completion**

```bash
git add src/graph-page.ts src/main.ts styles.css graph.css tests/graph-markup.test.ts tests/layout.test.ts
git commit -m "fix: keep graph exploration usable without pointer or animation" \
  -m "Add directional keyboard movement, escape navigation, reduced-motion behavior, and list-first mobile fallbacks." \
  -m "Constraint: The graph must have an equivalent non-spatial reading path
Rejected: Treat SVG alone as accessible content | spatial markup is not sufficient for keyboard and screen-reader users
Confidence: high
Scope-risk: moderate
Directive: Preserve button semantics and the equivalent list when changing graph visuals
Tested: accessibility regression tests; bun run typecheck; bun test
Co-authored-by: OmX <omx@oh-my-codex.dev>"
```

## Task 8: Run Full Verification and Visual Acceptance

**Files:**

- Modify only if verification finds a defect.

- [ ] **Step 1: Regenerate and verify all generated data**

Run:

```bash
bun run build:data
bun run check:data
```

Expected:

```text
wrote data/wiki-data.ts
wiki data is current
```

- [ ] **Step 2: Run the complete quality gate**

Run:

```bash
bun run check
```

Expected:

- 111 official transcripts validated.
- generated data current.
- TypeScript clean.
- all tests pass.
- `index.html` and `graph.html` bundled.

- [ ] **Step 3: Inspect generated graph scale**

Run:

```bash
bun -e 'import { wikiData } from "./data/wiki-data.ts"; const graph = wikiData.overview.graph; console.log({ nodes: graph.nodes.length, edges: graph.edges.length, adjacency: Object.keys(graph.adjacency).length });'
```

Expected:

- Node count includes 111 episodes, 4 themes, and all typed entities.
- Every node has an adjacency entry.
- Edge count is finite and derived from explicit episode relationships.

- [ ] **Step 4: Start the local preview**

Run:

```bash
bun --hot --port 4173 ./index.html
```

Keep the process running through visual verification.

- [ ] **Step 5: Verify the reader with the in-app Browser**

Open:

```text
http://localhost:4173/
```

Check:

1. The first viewport matches `design/ui-concepts/concept-a-museum-editorial.png` in hierarchy, palette, spacing, and chronology emphasis.
2. The map supports the year instead of dominating the page.
3. The year axis selects episodes.
4. Search and theme filtering still work.
5. The local graph begins at the selected episode.
6. Clicking an entity shows reverse-linked episodes.
7. “返回本集” and “在全局图谱中查看” work.
8. No horizontal overflow at 1440px, 1024px, and 390px widths.

- [ ] **Step 6: Verify the global graph with the in-app Browser**

Open:

```text
http://localhost:4173/graph.html
```

Check:

1. Initial view contains four theme regions and no more than 80 nodes.
2. Search for `王安石` puts `person:王安石` first.
3. Focusing 王安石 shows linked episodes including 1069.
4. Type, theme, and year filters combine correctly.
5. Refresh preserves query state.
6. Back and reset controls work.
7. Episode links return to the selected reader year.
8. An invalid focus shows the recovery message and overview.
9. Keyboard arrow, Enter, and Escape behavior works.
10. Reduced-motion mode has no layout animation.

- [ ] **Step 7: Stop the preview and prove shutdown**

Stop the Bun process, then run:

```bash
curl --fail --silent http://localhost:4173/ >/dev/null
```

Expected: connection failure because the preview server has stopped.

- [ ] **Step 8: Review the final diff**

Run:

```bash
git diff --check
git status --short
git diff --stat
```

Confirm:

- No hand edits under `data/`.
- No new dependency.
- No unrelated content-file changes introduced by graph work.
- All graph commits contain only their intended scope.

- [ ] **Step 9: Create the final verification commit only if verification required fixes**

When verification caused file changes:

```bash
git add -p
git commit -m "fix: close graph verification gaps before delivery" \
  -m "Resolve defects found by the full data, test, build, responsive, and keyboard acceptance pass." \
  -m "Constraint: Verification fixes must remain inside the approved graph and museum-editorial scope
Confidence: high
Scope-risk: narrow
Tested: bun run check; desktop and mobile browser acceptance; keyboard and URL restoration
Co-authored-by: OmX <omx@oh-my-codex.dev>"
```

If verification changes no files, do not create an empty commit.

## Completion Criteria

Implementation is complete only when all are true:

- The homepage uses the approved museum-editorial direction.
- Chronology remains the main navigation.
- Graph data is compiled from Wiki frontmatter and has bidirectional adjacency.
- Local episode graphs are bounded, focusable, and reversible.
- `graph.html` provides bounded overview, search, filters, focus history, details, and reader links.
- Entity co-occurrence is labeled by shared episodes rather than asserted as a semantic predicate.
- URL state restores global graph context.
- Keyboard, reduced-motion, equivalent-list, desktop, and mobile behaviors are verified.
- `bun run check` passes.
- Both `dist/index.html` and `dist/graph.html` are produced.
