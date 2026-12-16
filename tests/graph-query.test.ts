import { describe, expect, test } from "bun:test";

import { wikiData } from "../data/wiki-data.ts";
import {
  buildGraphIndex,
  filterGraphNodes,
  filterGraphView,
  getEpisodeNeighborhood,
  getFocusedNeighborhood,
  getThemeOverview,
  searchGraphNodes,
} from "../src/graph-query.ts";
import type { GraphData, GraphEdge, GraphNode, GraphNodeType } from "../src/types.ts";

const index = buildGraphIndex(wikiData.overview.graph);

function countTypes(nodes: readonly { readonly type: GraphNodeType }[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const node of nodes) counts[node.type] = (counts[node.type] ?? 0) + 1;
  return counts;
}

function buildStarGraph(neighbors: readonly GraphNode[]): GraphData {
  const focus: GraphNode = {
    id: "event:focus",
    type: "event",
    label: "Focus",
    subtitle: "事件",
    weight: 1,
    linkedEpisodeYears: [],
  };
  const edges: GraphEdge[] = neighbors.map((node) => ({
    id: `${focus.id}|mentions_person|${node.id}`,
    source: focus.id,
    target: node.id,
    type: "mentions_person",
  }));
  const adjacency = Object.fromEntries([
    [focus.id, neighbors.map((node) => node.id)],
    ...neighbors.map((node) => [node.id, [focus.id]] as const),
  ]);
  return { nodes: [focus, ...neighbors], edges, adjacency };
}

function makeNodes(type: GraphNodeType, count: number): GraphNode[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `${type}:${String(index).padStart(2, "0")}`,
    type,
    label: String(index).padStart(2, "0"),
    subtitle: type,
    weight: count - index,
    linkedEpisodeYears: [],
  }));
}

describe("graph queries", () => {
  test("caps episode 1000 neighbors by type and reports truncated totals", () => {
    const view = getEpisodeNeighborhood(index, 1000);
    const neighborCounts = countTypes(view.nodes.filter((node) => node.id !== view.focus?.id));

    expect(view.focus?.id).toBe("episode:1000");
    expect(neighborCounts).toEqual({
      event: 4,
      institution: 4,
      person: 6,
      place: 3,
      theme: 3,
    });
    expect(view.hiddenCounts).toEqual({ person: 2, place: 1 });
    expect(view.edges.every((edge) => view.nodes.some((node) => node.id === edge.source))).toBeTrue();
    expect(view.edges.every((edge) => view.nodes.some((node) => node.id === edge.target))).toBeTrue();
  });

  test("keeps episode neighborhoods to direct focus edges for readable local graphs", () => {
    const view = getEpisodeNeighborhood(index, 1023);
    const focusId = view.focus?.id;
    if (!focusId) throw new Error("Expected episode 1023 to have a focus node");

    expect(view.nodes.length).toBeGreaterThan(1);
    expect(view.edges.length).toBeGreaterThan(0);
    expect(view.edges.every((edge) => edge.source === focusId || edge.target === focusId)).toBeTrue();
  });

  test("omits related episodes from episode-local graphs", () => {
    const view = getEpisodeNeighborhood(index, 1023);

    expect(view.focus?.id).toBe("episode:1023");
    expect(view.nodes.filter((node) => node.type === "episode").map((node) => node.id)).toEqual([
      "episode:1023",
    ]);
    expect(view.edges.every((edge) => !edge.source.startsWith("episode:") || edge.source === "episode:1023")).toBeTrue();
    expect(view.edges.every((edge) => !edge.target.startsWith("episode:") || edge.target === "episode:1023")).toBeTrue();
    expect(view.hiddenCounts.episode).toBeUndefined();
  });

  test("returns a bounded direct neighborhood for 王安石", () => {
    const view = getFocusedNeighborhood(index, "person:王安石");

    expect(view.focus?.id).toBe("person:王安石");
    expect(view.nodes.map((node) => node.id)).toContain("episode:1069");
    expect(view.nodes.length).toBeLessThanOrEqual(41);
    expect(
      view.edges.every(
        (edge) =>
          view.nodes.some((node) => node.id === edge.source) &&
          view.nodes.some((node) => node.id === edge.target),
      ),
    ).toBeTrue();
  });

  test("hard-caps focused neighborhoods and normalizes non-finite limits", () => {
    const syntheticIndex = buildGraphIndex(buildStarGraph(makeNodes("person", 60)));

    for (const limit of [1_000, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(getFocusedNeighborhood(syntheticIndex, "event:focus", limit).nodes).toHaveLength(41);
    }
    expect(getFocusedNeighborhood(syntheticIndex, "event:focus", -1).nodes).toHaveLength(1);
  });

  test("prioritizes higher-weight focused neighbors across node types", () => {
    const neighbors: GraphNode[] = [
      {
        id: "theme:low",
        type: "theme",
        label: "Low",
        subtitle: "主题",
        weight: 1,
        linkedEpisodeYears: [],
      },
      {
        id: "event:high",
        type: "event",
        label: "High",
        subtitle: "事件",
        weight: 100,
        linkedEpisodeYears: [],
      },
    ];
    const syntheticIndex = buildGraphIndex(buildStarGraph(neighbors));

    expect(
      getFocusedNeighborhood(syntheticIndex, "event:focus", 1).nodes.map((node) => node.id),
    ).toEqual(["event:focus", "event:high"]);
  });

  test("selects the same bounded neighbors across input and adjacency permutations", () => {
    const neighbors: GraphNode[] = [
      {
        id: "episode:1000",
        type: "episode",
        label: "1000",
        subtitle: "Episode",
        year: 1000,
        weight: 1,
        linkedEpisodeYears: [1000],
      },
      {
        id: "episode:1001",
        type: "episode",
        label: "1001",
        subtitle: "Episode",
        year: 1001,
        weight: 100,
        linkedEpisodeYears: [1001],
      },
      {
        id: "person:middle",
        type: "person",
        label: "Middle",
        subtitle: "人物",
        weight: 50,
        linkedEpisodeYears: [1000],
      },
    ];
    const forward = buildStarGraph(neighbors);
    const reversed = buildStarGraph(neighbors.toReversed());

    expect(
      getFocusedNeighborhood(buildGraphIndex(forward), "event:focus", 2).nodes.map(
        (node) => node.id,
      ),
    ).toEqual(
      getFocusedNeighborhood(buildGraphIndex(reversed), "event:focus", 2).nodes.map(
        (node) => node.id,
      ),
    );
  });

  test("returns an empty view for an unknown focus", () => {
    expect(getFocusedNeighborhood(index, "person:不存在")).toEqual({
      focus: null,
      nodes: [],
      edges: [],
      hiddenCounts: {},
    });
  });

  test("builds a bounded overview containing all four themes", () => {
    const view = getThemeOverview(index);

    expect(view.nodes.filter((node) => node.type === "theme")).toHaveLength(4);
    expect(view.nodes.length).toBeLessThanOrEqual(80);
    expect(new Set(view.nodes.map((node) => node.id)).size).toBe(view.nodes.length);
  });

  test("selects higher-weight overview episodes before earlier lower-weight episodes", () => {
    const graph: GraphData = {
      nodes: [
        {
          id: "episode:1000",
          type: "episode",
          label: "1000",
          subtitle: "Earlier",
          year: 1000,
          weight: 1,
          linkedEpisodeYears: [1000],
        },
        {
          id: "episode:1001",
          type: "episode",
          label: "1001",
          subtitle: "Heavier",
          year: 1001,
          weight: 9,
          linkedEpisodeYears: [1001],
        },
        {
          id: "theme:测试主题",
          type: "theme",
          label: "测试主题",
          subtitle: "主题",
          weight: 2,
          linkedEpisodeYears: [1000, 1001],
        },
      ],
      edges: [
        {
          id: "episode:1000|has_theme|theme:测试主题",
          source: "episode:1000",
          target: "theme:测试主题",
          type: "has_theme",
        },
        {
          id: "episode:1001|has_theme|theme:测试主题",
          source: "episode:1001",
          target: "theme:测试主题",
          type: "has_theme",
        },
      ],
      adjacency: {
        "episode:1000": ["theme:测试主题"],
        "episode:1001": ["theme:测试主题"],
        "theme:测试主题": ["episode:1000", "episode:1001"],
      },
    };

    expect(getThemeOverview(buildGraphIndex(graph), 2).nodes.map((node) => node.id)).toEqual([
      "theme:测试主题",
      "episode:1001",
    ]);
  });

  test("caps caller-provided overview limits at 80 nodes", () => {
    const theme: GraphNode = {
      id: "theme:synthetic",
      type: "theme",
      label: "Synthetic",
      subtitle: "主题",
      weight: 100,
      linkedEpisodeYears: Array.from({ length: 100 }, (_, year) => year),
    };
    const episodes: GraphNode[] = Array.from({ length: 100 }, (_, year) => ({
      id: `episode:${year}`,
      type: "episode",
      label: String(year),
      subtitle: "Episode",
      year,
      weight: 100 - year,
      linkedEpisodeYears: [year],
    }));
    const edges: GraphEdge[] = episodes.map((episode) => ({
      id: `${episode.id}|has_theme|${theme.id}`,
      source: episode.id,
      target: theme.id,
      type: "has_theme",
    }));
    const graph: GraphData = {
      nodes: [theme, ...episodes],
      edges,
      adjacency: Object.fromEntries([
        [theme.id, episodes.map((episode) => episode.id)],
        ...episodes.map((episode) => [episode.id, [theme.id]] as const),
      ]),
    };

    expect(getThemeOverview(buildGraphIndex(graph), 1_000).nodes).toHaveLength(80);
  });

  test("ranks exact search matches first and applies the default bound", () => {
    const results = searchGraphNodes(index, " 王安石 ");

    expect(results[0]?.id).toBe("person:王安石");
    expect(results.length).toBeLessThanOrEqual(20);
    expect(searchGraphNodes(index, "   ")).toEqual([]);
  });

  test("caps search limits at 20 and handles non-positive limits", () => {
    const syntheticIndex = buildGraphIndex(buildStarGraph(makeNodes("person", 30)));

    expect(searchGraphNodes(syntheticIndex, "person", 1_000)).toHaveLength(20);
    expect(searchGraphNodes(syntheticIndex, "person", 0)).toEqual([]);
    expect(searchGraphNodes(syntheticIndex, "person", -5)).toEqual([]);
  });

  test("combines type, theme, and year filters while preserving input order", () => {
    const source = index.data.nodes.toReversed();
    const filtered = filterGraphNodes(source, {
      theme: "制度演化",
      types: new Set<GraphNodeType>(["person"]),
      from: 1069,
      to: 1070,
    });
    const themeYears = new Set(
      index.nodesById.get("theme:制度演化")?.linkedEpisodeYears ?? [],
    );

    expect(filtered.map((node) => node.id)).toContain("person:王安石");
    expect(filtered.every((node) => node.type === "person")).toBeTrue();
    expect(
      filtered.every((node) =>
        node.linkedEpisodeYears.some(
          (year) => year >= 1069 && year <= 1070 && themeYears.has(year),
        ),
      ),
    ).toBeTrue();
    expect(filtered).toEqual(source.filter((node) => filtered.includes(node)));
  });

  test("does not require linked years when filtering by type alone", () => {
    const detachedPerson = {
      id: "person:测试",
      type: "person",
      label: "测试",
      subtitle: "人物",
      weight: 0,
      linkedEpisodeYears: [],
    } as const;

    expect(
      filterGraphNodes([detachedPerson], { types: new Set<GraphNodeType>(["person"]) }),
    ).toEqual([detachedPerson]);
  });

  test("applies year ranges to selected themes while retaining in-range related nodes", () => {
    const theme = {
      id: "theme:测试",
      type: "theme",
      label: "测试",
      subtitle: "主题",
      weight: 2,
      linkedEpisodeYears: [1000, 1001],
    } as const;
    const relatedPerson = {
      id: "person:相关",
      type: "person",
      label: "相关",
      subtitle: "人物",
      weight: 1,
      linkedEpisodeYears: [1001],
    } as const;
    const unrelatedPerson = {
      id: "person:无关",
      type: "person",
      label: "无关",
      subtitle: "人物",
      weight: 1,
      linkedEpisodeYears: [1002],
    } as const;
    const nodes = [theme, relatedPerson, unrelatedPerson];

    expect(filterGraphNodes(nodes, { theme: "测试", from: 1001, to: 1001 })).toEqual([
      theme,
      relatedPerson,
    ]);
    expect(filterGraphNodes(nodes, { theme: "测试", from: 1002, to: 1002 })).toEqual([]);
  });

  test("filters focused views through full-index episode theme relationships", () => {
    const view = getFocusedNeighborhood(index, "person:王安石");
    const filtered = filterGraphView(index, view, { theme: "制度演化" });
    const ids = filtered.nodes.map((node) => node.id);

    expect(filtered.focus?.id).toBe("person:王安石");
    expect(ids).toContain("episode:1069");
    expect(
      filtered.nodes
        .filter((node) => node.type === "episode")
        .every((node) => index.data.adjacency[node.id]?.includes("theme:制度演化")),
    ).toBeTrue();
    expect(
      filtered.edges.every((edge) => ids.includes(edge.source) && ids.includes(edge.target)),
    ).toBeTrue();
  });

  test("requires theme and year filters to match through the same episode", () => {
    const nodes: GraphNode[] = [
      {
        id: "theme:Selected",
        type: "theme",
        label: "Selected",
        subtitle: "主题",
        weight: 1,
        linkedEpisodeYears: [1000],
      },
      {
        id: "theme:Other",
        type: "theme",
        label: "Other",
        subtitle: "主题",
        weight: 1,
        linkedEpisodeYears: [1001],
      },
      {
        id: "episode:1000",
        type: "episode",
        label: "1000",
        subtitle: "Selected occurrence",
        year: 1000,
        weight: 1,
        linkedEpisodeYears: [1000],
      },
      {
        id: "episode:1001",
        type: "episode",
        label: "1001",
        subtitle: "Other occurrence",
        year: 1001,
        weight: 1,
        linkedEpisodeYears: [1001],
      },
      {
        id: "person:shared",
        type: "person",
        label: "Shared",
        subtitle: "人物",
        weight: 2,
        linkedEpisodeYears: [1000, 1001],
      },
    ];
    const edges: GraphEdge[] = [
      {
        id: "episode:1000|has_theme|theme:Selected",
        source: "episode:1000",
        target: "theme:Selected",
        type: "has_theme",
      },
      {
        id: "episode:1001|has_theme|theme:Other",
        source: "episode:1001",
        target: "theme:Other",
        type: "has_theme",
      },
      {
        id: "episode:1000|mentions_person|person:shared",
        source: "episode:1000",
        target: "person:shared",
        type: "mentions_person",
      },
      {
        id: "episode:1001|mentions_person|person:shared",
        source: "episode:1001",
        target: "person:shared",
        type: "mentions_person",
      },
    ];
    const graph: GraphData = {
      nodes,
      edges,
      adjacency: {
        "theme:Selected": ["episode:1000"],
        "theme:Other": ["episode:1001"],
        "episode:1000": ["person:shared", "theme:Selected"],
        "episode:1001": ["person:shared", "theme:Other"],
        "person:shared": ["episode:1000", "episode:1001"],
      },
    };
    const syntheticIndex = buildGraphIndex(graph);
    const view = getFocusedNeighborhood(syntheticIndex, "person:shared");

    expect(
      filterGraphView(syntheticIndex, view, {
        theme: "Selected",
        from: 1001,
        to: 1001,
      }),
    ).toEqual({
      focus: null,
      nodes: [],
      edges: [],
      hiddenCounts: {},
    });
    expect(
      filterGraphView(syntheticIndex, view, {
        theme: "Selected",
        from: 1000,
        to: 1000,
      }).nodes.map((node) => node.id),
    ).toEqual(["person:shared", "episode:1000"]);
  });
});
