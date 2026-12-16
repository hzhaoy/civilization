import { describe, expect, test } from "bun:test";

import { wikiData } from "../data/wiki-data.ts";
import {
  GRAPH_LAYOUT_VIEWPORT,
  getGraphNodeFootprint,
  layoutRadialGraph,
  layoutThemeOverview,
} from "../src/graph-layout.ts";
import {
  buildGraphIndex,
  filterGraphView,
  getEpisodeNeighborhood,
  getFocusedNeighborhood,
  getThemeOverview,
} from "../src/graph-query.ts";
import type { GraphNode, GraphNodeType } from "../src/types.ts";

const index = buildGraphIndex(wikiData.overview.graph);

function makeNode(id: string, type: GraphNode["type"], years: readonly number[]): GraphNode {
  return {
    id,
    type,
    label: id,
    subtitle: type,
    weight: 1,
    linkedEpisodeYears: years,
  };
}

function coordinateKey(node: { readonly x: number; readonly y: number }): string {
  return `${node.x},${node.y}`;
}

function distanceFromCenter(node: { readonly x: number; readonly y: number }): number {
  return Math.hypot(node.x - 50, node.y - 50);
}

function minimumSeparation(nodes: readonly { readonly x: number; readonly y: number }[]): number {
  let minimum = Number.POSITIVE_INFINITY;
  for (let left = 0; left < nodes.length; left += 1) {
    for (let right = left + 1; right < nodes.length; right += 1) {
      const first = nodes[left];
      const second = nodes[right];
      if (!first || !second) continue;
      minimum = Math.min(minimum, Math.hypot(first.x - second.x, first.y - second.y));
    }
  }
  return minimum;
}

function overlappingPairs(
  nodes: readonly (GraphNode & { readonly x: number; readonly y: number })[],
  focusId?: string,
): string[] {
  const overlaps: string[] = [];
  for (let left = 0; left < nodes.length; left += 1) {
    for (let right = left + 1; right < nodes.length; right += 1) {
      const first = nodes[left];
      const second = nodes[right];
      if (!first || !second) continue;
      const firstFootprint = getGraphNodeFootprint(first, focusId);
      const secondFootprint = getGraphNodeFootprint(second, focusId);
      const deltaX = Math.abs(first.x - second.x) * GRAPH_LAYOUT_VIEWPORT.width / 100;
      const deltaY = Math.abs(first.y - second.y) * GRAPH_LAYOUT_VIEWPORT.height / 100;
      if (
        deltaX < (firstFootprint.width + secondFootprint.width) / 2 &&
        deltaY < (firstFootprint.height + secondFootprint.height) / 2
      ) {
        overlaps.push(`${first.id}|${second.id}`);
      }
    }
  }
  return overlaps;
}

describe("graph layouts", () => {
  test("keeps radial output stable with the focus at the center", () => {
    const nodes = getEpisodeNeighborhood(index, 1000).nodes;
    const first = layoutRadialGraph(nodes, "episode:1000");
    const second = layoutRadialGraph(nodes.toReversed(), "episode:1000");

    expect(first).toEqual(second);
    expect(first.find((node) => node.id === "episode:1000")).toMatchObject({ x: 50, y: 50 });
  });

  test("keeps every radial position within the viewport bounds", () => {
    const positioned = layoutRadialGraph(
      getEpisodeNeighborhood(index, 1000).nodes,
      "episode:1000",
    );

    expect(positioned.every((node) => node.x >= 5 && node.x <= 95)).toBeTrue();
    expect(positioned.every((node) => node.y >= 8 && node.y <= 92)).toBeTrue();
  });

  test("keeps radial neighbors within the planned 24 to 38 radius band", () => {
    const focus = makeNode("event:focus", "event", []);
    const types: readonly GraphNode["type"][] = [
      "theme",
      "person",
      "institution",
      "event",
      "place",
      "episode",
    ];
    const neighbors = Array.from({ length: 40 }, (_, index) =>
      makeNode(
        `${types[index % types.length]}:${String(index).padStart(2, "0")}`,
        types[index % types.length]!,
        [],
      ),
    );
    const positioned = layoutRadialGraph([focus, ...neighbors], focus.id);
    const radii = positioned
      .filter((node) => node.id !== focus.id)
      .map(distanceFromCenter);

    expect(Math.min(...radii)).toBeGreaterThanOrEqual(24);
    expect(Math.max(...radii)).toBeLessThanOrEqual(38);
    expect(overlappingPairs(positioned, focus.id)).toEqual([]);
  });

  test("gives 40 same-type radial neighbors unique well-separated coordinates", () => {
    const focus = makeNode("event:focus", "event", []);
    const neighbors = Array.from({ length: 40 }, (_, index) =>
      makeNode(`person:${String(index).padStart(2, "0")}`, "person", []),
    );
    const positioned = layoutRadialGraph([focus, ...neighbors], focus.id);
    const neighborPositions = positioned.filter((node) => node.id !== focus.id);

    expect(new Set(neighborPositions.map(coordinateKey)).size).toBe(40);
    expect(minimumSeparation(neighborPositions)).toBeGreaterThanOrEqual(2);
  });

  test("avoids footprint overlap in the densest real focused views", () => {
    const candidates = [
      getEpisodeNeighborhood(index, 1098),
      ...index.data.nodes.map((node) =>
        node.type === "episode" && node.year !== undefined
          ? getEpisodeNeighborhood(index, node.year)
          : graphFocusedView(node.id),
      ),
    ];
    const densest = candidates.toSorted((left, right) => right.nodes.length - left.nodes.length)[0];
    if (!densest?.focus) throw new Error("expected a focused production graph view");

    const episode1098 = getEpisodeNeighborhood(index, 1098);
    for (const view of [episode1098, densest]) {
      if (!view.focus) throw new Error("expected a focused production graph view");
      expect(overlappingPairs(layoutRadialGraph(view.nodes, view.focus.id), view.focus.id)).toEqual(
        [],
      );
    }
  });

  function graphFocusedView(id: string) {
    const node = index.nodesById.get(id);
    return node?.type === "episode" && node.year !== undefined
      ? getEpisodeNeighborhood(index, node.year)
      : getFocusedNeighborhood(index, id);
  }

  test("avoids footprint overlap for synthetic 40-neighbor radial views", () => {
    const focus = makeNode("event:focus", "event", []);
    const sameType = Array.from({ length: 40 }, (_, index) =>
      makeNode(`person:${String(index).padStart(2, "0")}`, "person", []),
    );
    const types: readonly GraphNode["type"][] = [
      "theme",
      "person",
      "institution",
      "event",
      "place",
      "episode",
    ];
    const mixed = Array.from({ length: 40 }, (_, index) =>
      makeNode(
        `${types[index % types.length]}:${String(index).padStart(2, "0")}`,
        types[index % types.length]!,
        [],
      ),
    );

    for (const neighbors of [sameType, mixed]) {
      expect(
        overlappingPairs(layoutRadialGraph([focus, ...neighbors], focus.id), focus.id),
      ).toEqual([]);
    }
  });

  test("places deterministically sorted themes at the four fixed centers", () => {
    const nodes = getThemeOverview(index).nodes;
    const themeAnchors = index.data.nodes.filter((node) => node.type === "theme");
    const first = layoutThemeOverview(nodes, themeAnchors);
    const second = layoutThemeOverview(nodes.toReversed(), themeAnchors.toReversed());
    const themes = first
      .filter((node) => node.type === "theme")
      .toSorted((left, right) => left.label.localeCompare(right.label, "zh-CN"));

    expect(first).toEqual(second);
    expect(themes.map(({ x, y }) => ({ x, y }))).toEqual([
      { x: 25, y: 28 },
      { x: 75, y: 28 },
      { x: 25, y: 72 },
      { x: 75, y: 72 },
    ]);
    expect(new Set(first.map((node) => node.id)).size).toBe(first.length);
    expect(first.every((node) => node.x >= 5 && node.x <= 95)).toBeTrue();
    expect(first.every((node) => node.y >= 8 && node.y <= 92)).toBeTrue();
  });

  test("lays out type-only overview nodes with stable hidden theme anchors", () => {
    const overview = getThemeOverview(index);
    const themeAnchors = index.data.nodes.filter((node) => node.type === "theme");
    const filtered = filterGraphView(index, overview, {
      types: new Set<GraphNodeType>(["person"]),
    });
    const first = layoutThemeOverview(filtered.nodes, themeAnchors);
    const second = layoutThemeOverview(filtered.nodes.toReversed(), themeAnchors.toReversed());

    expect(filtered.nodes.length).toBeGreaterThan(0);
    expect(filtered.nodes.every((node) => node.type === "person")).toBeTrue();
    expect(first).toEqual(second);
    expect(first.map((node) => node.id).toSorted()).toEqual(
      filtered.nodes.map((node) => node.id).toSorted(),
    );
    expect(overlappingPairs(first)).toEqual([]);
  });

  test("lays out theme, type, and year filtered overview nodes without exposing hidden themes", () => {
    const overview = getThemeOverview(index);
    const themeAnchors = index.data.nodes.filter((node) => node.type === "theme");
    const filtered = filterGraphView(index, overview, {
      theme: "制度演化",
      types: new Set<GraphNodeType>(["person"]),
      from: 1069,
      to: 1070,
    });
    const positioned = layoutThemeOverview(filtered.nodes, themeAnchors);

    expect(filtered.nodes.length).toBeGreaterThan(0);
    expect(positioned).toHaveLength(filtered.nodes.length);
    expect(positioned.every((node) => node.type === "person")).toBeTrue();
    expect(positioned.some((node) => node.type === "theme")).toBeFalse();
    expect(overlappingPairs(positioned)).toEqual([]);
  });

  test("gives a skewed 80-node theme overview unique well-separated coordinates", () => {
    const themes = [
      makeNode("theme:a", "theme", Array.from({ length: 76 }, (_, year) => year)),
      makeNode("theme:b", "theme", [100]),
      makeNode("theme:c", "theme", [101]),
      makeNode("theme:d", "theme", [102]),
    ];
    const entities = Array.from({ length: 76 }, (_, index) =>
      makeNode(`person:${String(index).padStart(2, "0")}`, "person", [index]),
    );
    const positioned = layoutThemeOverview([...themes, ...entities], themes);

    expect(positioned).toHaveLength(80);
    expect(new Set(positioned.map(coordinateKey)).size).toBe(80);
    expect(minimumSeparation(positioned)).toBeGreaterThanOrEqual(4);
    expect(overlappingPairs(positioned)).toEqual([]);
  });

  test("load-balances deterministic ownership for equal-overlap themes", () => {
    const themes = [
      makeNode("theme:a", "theme", [1000]),
      makeNode("theme:b", "theme", [1000]),
    ];
    const tiedNodes = Array.from({ length: 8 }, (_, index) =>
      makeNode(`person:${index}`, "person", [1000]),
    );
    const positioned = layoutThemeOverview([...themes, ...tiedNodes], themes);
    const centers = [
      { x: 25, y: 28 },
      { x: 75, y: 28 },
    ];
    const ownership = [0, 0];

    for (const node of positioned.filter((candidate) => candidate.type !== "theme")) {
      const distances = centers.map((center) => Math.hypot(node.x - center.x, node.y - center.y));
      const owner = distances[0]! <= distances[1]! ? 0 : 1;
      ownership[owner] = (ownership[owner] ?? 0) + 1;
    }

    expect(ownership).toEqual([4, 4]);
    expect(
      layoutThemeOverview(
        [...tiedNodes.toReversed(), ...themes.toReversed()],
        themes.toReversed(),
      ),
    ).toEqual(positioned);
  });
});

if (false) {
  // @ts-expect-error Theme overview layout requires stable theme anchors.
  layoutThemeOverview([]);
}
