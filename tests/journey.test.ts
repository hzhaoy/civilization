import { expect, test } from "bun:test";
import { readerData } from "../data/reader-data.ts";
import { graphPageData } from "../data/graph-page-data.ts";
import { atlasNetwork } from "../src/journey/network.ts";

const { graph } = graphPageData;
const network = atlasNetwork(graph, readerData.entities);

test("atlas preserves every episode and all graph endpoints", () => {
  const keys = network.nodes.map(([id]) => id);
  expect(keys.filter((key) => key.startsWith("episode:")).sort()).toEqual(
    readerData.episodes.map((e) => "episode:" + e.year).sort(),
  );
  expect(network.edges.map(([i, j]) => [keys[i], keys[j]])).toEqual(
    graph.edges.map((e) => [e.source, e.target]),
  );
});

test("atlas keeps aliases and separates names shared by multiple entity types", () => {
  const nodes = new Map(network.nodes.map(([id, summary, aliases]) => [id, { summary, aliases }]));
  expect(nodes.get("person:王安石")?.aliases).toContain("王荆公");
  expect(nodes.get("place:北宋")?.summary).not.toBe(nodes.get("institution:北宋")?.summary);
  expect(nodes.get("episode:1115")?.summary).toBe(readerData.episodes.find((e) => e.year === 1115)?.title);
});

test("atlas refuses a dangling edge", () => {
  expect(() => atlasNetwork({ nodes: [], edges: graph.edges.slice(0, 1), adjacency: {} }, [])).toThrow(
    "Unknown graph endpoint",
  );
});
