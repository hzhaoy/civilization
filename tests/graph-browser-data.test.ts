import { describe, expect, test } from "bun:test";
import { graphPageData, network, positions } from "../data/graph-page-data.ts";
import { catalog } from "../data/catalog.ts";
import { readerData } from "../data/reader-data.ts";
import { createEntityIndex } from "../src/entity-index.ts";
import { graphGrid, fitGraphToGrid } from "../src/graph-fit.ts";
import { layoutRadialGraph, layoutThemeOverview } from "../src/graph-layout.ts";
import { compactNeighborhood, renderGraphMarkup } from "../src/graph-markup.ts";
import {
  buildGraphIndex, getEpisodeNeighborhood, getFocusedNeighborhood,
  getThemeOverview, searchGraphNodes,
} from "../src/graph-query.ts";
import { parseGraphState, serializeGraphState } from "../src/graph-state.ts";
import type { GraphNodeType } from "../src/types.ts";

const graph = graphPageData.graph;
const aliases = new Map(network.nodes.flatMap(([id, , names]) => names ? [[id, names] as const] : []));
const index = buildGraphIndex(graph, aliases);

describe("complete graph exploration", () => {
  test("applies eligibility before page limits for every year, including the newest years", () => {
    for (const { year } of catalog) {
      const view = getThemeOverview(index, 9, { from: year, to: year });
      expect(view.nodes.some((node) => node.id === "episode:" + year)).toBeTrue();
      expect(view.nodes.every((node) => node.linkedEpisodeYears.includes(year))).toBeTrue();
      expect(view.nodes.length).toBeLessThanOrEqual(9);
    }
  });

  test("can navigate every filtered match once, without an unreachable tail", () => {
    const types = new Set<GraphNodeType>(["person", "institution"]);
    const theme = graphPageData.themes[0]!;
    const eligible = theme.linkedYears.filter((year) => year >= 1070 && year <= 1120);
    const expected = graph.nodes.filter((node) => types.has(node.type) &&
      node.linkedEpisodeYears.some((year) => eligible.includes(year)));
    const filters = { theme: theme.name, types, from: 1070, to: 1120 };
    const pages = getThemeOverview(index, 15, filters).pagination!.pages;
    const actual = Array.from({ length: pages }, (_, i) => getThemeOverview(index, 15, filters, i + 1))
      .flatMap((page) => page.nodes);
    expect(actual).toHaveLength(expected.length);
    expect(new Set(actual.map((node) => node.id))).toEqual(new Set(expected.map((node) => node.id)));
    expect(getThemeOverview(index, 15, filters, 9999).pagination?.page).toBe(pages);
    expect(getThemeOverview(index, 15, { theme: "不存在" }).nodes).toHaveLength(0);
    const state = { focus: "person:王安石", page: 3, ...filters };
    expect(parseGraphState(serializeGraphState(state))).toEqual(state);
  });

  test("returns a focused episode beyond the original first 40 results and pins the anchor", () => {
    const focus = index.nodesById.get("place:开封")!;
    const year = focus.linkedEpisodeYears.at(-1)!;
    const limited = getFocusedNeighborhood(index, focus.id, 40);
    expect(limited.nodes.some((node) => node.year === year)).toBeFalse();
    const view = getFocusedNeighborhood(index, focus.id, 1, {
      from: year, to: year, types: new Set(["episode"]),
    });
    expect(view.nodes.map((node) => node.id)).toEqual([focus.id, "episode:" + year]);
    expect(view.edges).toHaveLength(1);
    expect(view.hiddenCounts).toEqual({});
  });

  test("resolves aliases and full-width years and never returns a mutable cache reference", () => {
    expect(searchGraphNodes(index, "王荆公")[0]?.id).toBe("person:王安石");
    expect(searchGraphNodes(index, "１１３５")[0]?.id).toBe("episode:1135");
    const first = searchGraphNodes(index, "宋", 2);
    first.length = 0;
    expect(searchGraphNodes(index, "宋")).toHaveLength(20);
    expect(searchGraphNodes(buildGraphIndex(graph), "王荆公")).toHaveLength(0);
  });
});

describe("bounded layouts", () => {
  test("packs finite positions for every node and preserves the tagged hub identities", () => {
    expect(positions).toHaveLength(graph.nodes.length);
    expect(positions.every((row) => row.length >= 2 && row.every(Number.isFinite))).toBeTrue();
    const hub = graph.nodes.findIndex((node) => node.id === "person:王安石");
    expect(positions[hub]).toEqual([5000, 3070, 45]);
  });

  test("accounts for every hidden and visible node in the compact reader", () => {
    for (const { year } of catalog) {
      const full = getEpisodeNeighborhood(index, year);
      const view = compactNeighborhood(full);
      expect(view.nodes.length).toBeLessThanOrEqual(13);
      expect(view.focus?.year).toBe(year);
      expect(view.nodes.length + Object.values(view.hiddenCounts).reduce((n, count) => n + count, 0))
        .toBe(full.nodes.length + Object.values(full.hiddenCounts).reduce((n, count) => n + count, 0));
      expect(new Set(view.nodes.map((node) => node.type))).toEqual(new Set(full.nodes.map((node) => node.type)));
      const html = renderGraphMarkup(view, { mode: "global", surface: "list" });
      expect(html).not.toContain("<svg");
      expect(html).toContain("graph-equivalent-list");
    }
  });

  test("keeps the largest circles within the actual canvas and reserves one slot per node", () => {
    for (const width of [416, 508, 714, 828, 1240]) {
      for (const focus of ["", "theme:制度演化"]) {
        const grid = graphGrid(width, 540, !!focus);
        const view = focus ? getFocusedNeighborhood(index, focus, grid.capacity - 1) : getThemeOverview(index, grid.capacity);
        const ideal = focus ? layoutRadialGraph(view.nodes, focus) :
          layoutThemeOverview(view.nodes, graph.nodes.filter((node) => node.type === "theme"));
        const points = fitGraphToGrid(ideal, grid);
        expect(points).toHaveLength(view.nodes.length);
        expect(new Set(points.map(({ x, y }) => x + "/" + y)).size).toBe(points.length);
        if (focus) expect(points[0]).toMatchObject({ x: 50, y: 50, id: focus });
        for (const { x, y } of points) {
          expect(Math.min(x, 100 - x) * width / 100).toBeGreaterThan(50);
          expect(Math.min(y, 100 - y) * 540 / 100).toBeGreaterThan(50);
        }
      }
    }
  });
});

test("the reader distinguishes types sharing a name, indexes aliases and excludes self-links", () => {
  const directory = createEntityIndex(readerData.entities);
  const shared = readerData.entities.filter((entity) => entity.name === "北宋");
  expect(shared.length).toBeGreaterThan(1);
  for (const entity of shared) {
    expect(directory.get(entity.type, "北宋")).toBe(entity);
    expect(directory.related(entity).some((item) => item.type === entity.type && item.name === "北宋")).toBeFalse();
  }
  expect(directory.group("人物", "王荆公").map((entity) => entity.name)).toContain("王安石");
});
