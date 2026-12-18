import { createAtlasSearch } from "../src/journey/atlas-search.ts";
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

test("atlas ranks exact names and aliases above prefixes, and supports full-width years", () => {
  const item = (name: string, aliases: string[] = [], years = [1000], type = "person", summary = "") =>
    ({ name, aliases, years, type, summary });
  const person = item("王安石", ["王荆公"]);
  const event = item("王荆公的著作", [], [1001, 1002], "event");
  const episode = item("1115", [], [1115], "episode", "金朝崛起为什么这么快？");
  const names = Array.from({ length: 80 }, (_, i) => item("提到王荆公" + i));
  const find = createAtlasSearch([...names, episode, event, person]);
  expect(find(" １１１５ ")).toEqual([episode]);
  expect(find("金朝崛起")).toEqual([episode]);
  expect(find("王荆公").slice(0, 2)).toEqual([person, event]);
  expect(find("王荆公")).toHaveLength(60);
  expect(find("安石")[0]).toBe(person);
  expect(find(" ")).toEqual([]);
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

import { escapeHtml, officialLink, readStep, restoreJourney } from "../src/journey/state.ts";

test("invalid reading positions, stale years and malformed local state cannot break the reader", () => {
  const restore = (s: string | null) => restoreJourney(s, readerData.episodes);
  expect(restore('bad json')).toEqual(restore(null));
  expect(restore('{"read":"1000","done":false}')).toEqual(restore(null));
  const state = restore(JSON.stringify({
    read: [1115, 1115, 900, 9999], saved: [1000], notes: { 1115: "笔记", 1100: 1 },
    steps: { 1000: -1, 1115: 5, 1001: 0 }, places: { 1115: "0" }, lastMode: "other",
    answers: { 1115: 0, 1116: 3 },
  }));
  expect(state).toEqual({
    read: [1115], saved: [1000], done: [], notes: { 1115: "笔记" }, steps: { 1001: 0 },
    places: {}, lastMode: "read", answers: { 1115: 0 },
  });
  expect(readStep("0", 5)).toBe(0);
  expect(readStep("4", 5)).toBe(4);
  for (const key of ["5", "-1", "map", "constructor", "__proto__", "", "3.1", undefined]) {
    expect(readStep(key, 5)).toBeUndefined();
  }
});

test("journey renders content as text and only links to the official HTTPS course", () => {
  expect(escapeHtml('"<测试>&')).toBe("&quot;&lt;测试&gt;&amp;");
  const source = readerData.episodes[0]!.sourceUrls.officialCourse;
  if (!source) throw new Error("Expected the official course URL");
  expect(officialLink(source)).toBe(source);
  for (const value of ["javascript:alert(0)", "https://www.dedao.cn.example.com", "https://user@www.dedao.cn/fake"]) {
    expect(officialLink(value)).toBe("https://www.dedao.cn/");
  }
});
