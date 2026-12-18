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

test("renders local graph as a museum-style radial relation map", () => {
  const markup = renderGraphMarkup(view, { mode: "local" });

  expect(markup).toContain('class="local-radial-map"');
  expect(markup).toContain('class="local-radial-field"');
  expect(markup).toContain('class="local-radial-edges"');
  expect(markup).toContain('preserveAspectRatio="none"');
  expect(markup).toContain('data-draggable-graph="local"');
  expect(markup).toContain('data-graph-edge-source="episode:1000"');
  expect(markup).toContain('data-graph-edge-target="person:吕端"');
  expect(markup).toContain('marker-end="url(#local-radial-arrow)"');
  expect(markup).toContain('data-graph-node="person:吕端"');
  expect(markup).toContain('data-local-radial-node="person:吕端"');
  expect(markup).toContain('title="吕端，人物"');
  expect(markup).toContain("<span>吕端</span>");
  expect(markup).not.toContain('aria-label="吕端，人物"');
  expect(markup).toContain("共同出现于 1000");
  expect(markup).not.toContain("local-relation-group");
  expect(markup).not.toContain("relation-canvas");

  const targetNode = markup.match(
    /data-local-radial-node="person:吕端"[\s\S]*?--node-x:\s*([0-9.]+)%; --node-y:\s*([0-9.]+)%/,
  );
  const targetLine = markup.match(
    /data-graph-edge-target="person:吕端"[\s\S]*?x2="([0-9.]+)"[\s\S]*?y2="([0-9.]+)"/,
  );
  expect(targetLine?.[1]).toBe(targetNode?.[1]);
  expect(targetLine?.[2]).toBe(targetNode?.[2]);
});

test("escapes node content and identifiers in canvas and list markup", () => {
  const unsafeView: GraphView = {
    focus: {
      id: 'person:<focus "id">',
      type: "person",
      label: "<王&安石>",
      subtitle: '人物 "改革者"',
      weight: 1,
      linkedEpisodeYears: [1069],
    },
    nodes: [
      {
        id: 'person:<focus "id">',
        type: "person",
        label: "<王&安石>",
        subtitle: '人物 "改革者"',
        weight: 1,
        linkedEpisodeYears: [1069],
      },
      {
        id: "episode:1069",
        type: "episode",
        label: "1069",
        subtitle: "<变法>",
        year: 1069,
        weight: 1,
        linkedEpisodeYears: [1069],
      },
    ],
    edges: [],
    hiddenCounts: {},
  };

  const markup = renderGraphMarkup(unsafeView, { mode: "local" });
  expect(markup).not.toContain("<王&安石>");
  expect(markup).not.toContain("<变法>");
  expect(markup).toContain("&lt;王&amp;安石&gt;");
  expect(markup).toContain("person:&lt;focus &quot;id&quot;&gt;");
  expect(markup).toContain("共同出现于 1069");
});

test("renders positioned SVG edges and hidden-count controls", () => {
  const markup = renderGraphMarkup(
    { ...view, hiddenCounts: { person: 2 } },
    {
      mode: "global",
      positions: [
        { ...view.nodes[0]!, x: 50, y: 50 },
        { ...view.nodes[1]!, x: 75, y: 25 },
      ],
    },
  );

  expect(markup).toContain('<svg aria-hidden="true"');
  expect(markup).toContain('viewBox="0 0 100 100" preserveAspectRatio="none"');
  expect(markup).toContain('data-draggable-graph="global"');
  expect(markup).toContain('data-graph-edge-source="episode:1000"');
  expect(markup).toContain('data-graph-edge-target="person:吕端"');
  expect(markup).toContain('x1="50"');
  expect(markup).toContain('y2="25"');
  expect(markup).toContain('data-graph-expand-type="person"');
  expect(markup).toContain("另有 2 个");
  expect(markup).toContain('class="graph-equivalent-list"');
});

test("renders a reset control for empty graph views", () => {
  const markup = renderGraphMarkup(
    { focus: null, nodes: [], edges: [], hiddenCounts: {} },
    { mode: "local" },
  );

  expect(markup).toContain("暂无可展示关系");
  expect(markup).toContain("data-graph-reset");
});

test("exposes graph type and weight without relying on color", () => {
  const markup = renderGraphMarkup(view, { mode: "local" });

  expect(markup).toContain("人物 · 1 集");
  expect(markup).toContain('type="button"');
});
