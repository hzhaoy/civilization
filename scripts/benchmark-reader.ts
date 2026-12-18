import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { readerData } from "../data/reader-data.ts";
import { graphPageData, network } from "../data/graph-page-data.ts";
import { buildGraphIndex, searchGraphNodes } from "../src/graph-query.ts";
import { searchCatalog } from "../src/library.ts";
import { filterEpisodes } from "../src/search.ts";

// The reference is pinned. Only these two pure functions are loaded from Git.
// Pass exactly the same current episodes and graph to both implementations.
const revision = "df9c6c40b0ac71224aa3f5cb11b426c025f0efc0";
const temp = mkdtempSync(join(tmpdir(), "civilization-bench-"));
async function reference(file: "search" | "graph-query") {
  const name = file + ".ts";
  const contents = execFileSync("git", ["show", revision + ":src/" + name], {
    cwd: import.meta.dir, encoding: "utf8",
  });
  const path = join(temp, name);
  await Bun.write(path, contents);
  return import(path);
}
let consumed = 0;
type Work = (iteration: number) => number;
function sample(work: Work, length: number) {
  const start = Bun.nanoseconds();
  for (let i = 0; i < length; i++) consumed += work(i);
  return (Bun.nanoseconds() - start) / 1000 / length;
}
function compare(label: string, before: Work, after: Work, cycle = 12) {
  const series = [[], []] as [number[], number[]];
  const iterations = [before, after].map((fn) => {
    sample(fn, cycle);
    const estimate = 60_000 / Math.max(0.01, sample(fn, cycle));
    return cycle * Math.min(Math.floor(300_000 / cycle), Math.max(1, Math.ceil(estimate / cycle)));
  });
  for (let i = 0; i < 9; i++) {
    // Alternate execution order to avoid consistently favoring the second measurement.
    for (const j of i % 2 === 0 ? [0, 1] : [1, 0]) {
      series[j]!.push(sample(j ? after : before, iterations[j]!));
    }
  }
  const [oldTime, newTime] = series.map((values) => values.sort((a, b) => a - b)[4]!) as [number, number];
  console.log(label, oldTime.toFixed(2), "→", newTime.toFixed(2), "µs/op", (oldTime / newTime).toFixed(1) + "×");
}

try {
  const oldSearch: typeof import("../src/search.ts") = await reference("search");
  const oldGraph: typeof import("../src/graph-query.ts") = await reference("graph-query");
  const episodes = readerData.episodes;
  const data = graphPageData.graph;
  const aliases = new Map(network.nodes.flatMap(([id, , names]) => names ? [[id, names] as const] : []));
  const original = oldGraph.buildGraphIndex(data);
  const index = buildGraphIndex(data, aliases);
  const queries = ["王安石", "苏轼", "司马光", "科举", "宋徽宗", "开封", "欧阳修", "黄州", "李清照", "金朝", "战争", "财政"];
  const term = (i: number) => queries[i % queries.length]!;
  const select = (searchTerm: string) => ({ theme: "全部", searchTerm });
  console.log("Bun", Bun.version, episodes.length, "episodes", data.nodes.length, "nodes");
  const coldOld = sample(() => oldGraph.searchGraphNodes(original, queries[0]!).length, 1);
  const coldNew = sample(() => searchGraphNodes(index, queries[0]!).length, 1);
  console.log("First graph search including field preparation", coldOld.toFixed(0), "→", coldNew.toFixed(0), "µs");
  for (const q of ["", ...queries]) {
    const oldHits = oldSearch.filterEpisodes(episodes, select(q)).map((e) => e.year);
    assert.deepEqual(filterEpisodes(episodes, select(q)).map((e) => e.year), oldHits, "Reader: " + q);
    assert.deepEqual(searchGraphNodes(index, q).map((n) => n.id),
      oldGraph.searchGraphNodes(original, q).map((n) => n.id), "Graph: " + q);
  }

  const empty = select("");
  const clear = () => {
    const rows = searchCatalog(empty);
    if (!Array.isArray(rows)) throw new Error("Expected an immediate catalog");
    return rows.length;
  };
  assert.equal(clear(), oldSearch.filterEpisodes(episodes, empty).length);
  compare("Clear episode filters", () => oldSearch.filterEpisodes(episodes, empty).length, clear);
  compare("Full-text matching, data already loaded",
    (i) => oldSearch.filterEpisodes(episodes, select(term(i))).length,
    (i) => filterEpisodes(episodes, select(term(i))).length);
  compare("Repeat a graph search, 12 rotating queries",
    (i) => oldGraph.searchGraphNodes(original, term(i)).length,
    (i) => searchGraphNodes(index, term(i)).length);
  const distinct = data.nodes.filter(({ type, label }) => type === "person" && label.length > 2)
    .slice(0, 96).map(({ label }) => label);
  // Compare the same literal-name search (no additional alias matches).
  const plain = buildGraphIndex(data);
  assert(distinct.length > 48);
  for (const query of distinct) {
    assert.deepEqual(searchGraphNodes(plain, query), oldGraph.searchGraphNodes(original, query));
  }
  // Prove parity for the same name list before measuring the indexed
  // catalog. This is CPU time after loading the relevant lazy search shards.
  const lookup = (term: string) => {
    const rows = searchCatalog(select(term));
    if (!Array.isArray(rows)) throw new Error("Expected a loaded search index");
    return rows;
  };
  for (const query of distinct) {
    await searchCatalog(select(query));
    assert.deepEqual(lookup(query).map((e) => e.year),
      oldSearch.filterEpisodes(episodes, select(query)).map((e) => e.year), "Catalog: " + query);
  }
  compare("Catalog with indexes loaded, " + distinct.length + " distinct people",
    (i) => oldSearch.filterEpisodes(episodes, select(distinct[i % distinct.length]!)).length,
    (i) => lookup(distinct[i % distinct.length]!).length, distinct.length);
  compare("Uncached graph search, " + distinct.length + " distinct people",
    (i) => oldGraph.searchGraphNodes(original, distinct[i % distinct.length]!).length,
    (i) => searchGraphNodes(plain, distinct[i % distinct.length]!).length, distinct.length);
  assert(consumed > 0);
} finally {
  rmSync(temp, { recursive: true, force: true });
}
