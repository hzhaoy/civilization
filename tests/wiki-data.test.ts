import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { buildWikiData } from "../scripts/wiki-data.ts";
import {
  entityDefinitions,
  entityPromotionMinEpisodes,
} from "../scripts/wiki-taxonomy.ts";

const rootDir = path.resolve(import.meta.dir, "..");

function readRawField(year: number, field: string): string {
  const rawPath = path.join(rootDir, `knowledge/raw/episodes/${year}.md`);
  const markdown = fs.readFileSync(rawPath, "utf8");
  const value = markdown.match(new RegExp(`^${field}:\\s*(.+)$`, "m"))?.[1];
  if (!value) throw new Error(`${rawPath} is missing ${field}`);
  return JSON.parse(value) as string;
}

function readWikiMarkdown(year: number): string {
  return fs.readFileSync(path.join(rootDir, `knowledge/wiki/episodes/${year}.md`), "utf8");
}

describe("buildWikiData", () => {
  test("builds every locally published episode in chronological order", () => {
    const data = buildWikiData(rootDir);
    const rawYears = fs
      .readdirSync(path.join(rootDir, "knowledge/raw/episodes"))
      .filter((fileName) => /^\d{4}\.md$/.test(fileName))
      .map((fileName) => Number(path.basename(fileName, ".md")))
      .sort((a, b) => a - b);
    const expectedYears = Array.from(
      { length: (rawYears.at(-1) ?? 999) - 999 },
      (_, index) => 1000 + index,
    );

    expect(rawYears).toEqual(expectedYears);
    expect(data.episodes.map((episode) => episode.year)).toEqual(expectedYears);
    expect(data.program.seedRange).toBe(`1000-${expectedYears.at(-1)}`);
    expect(data.overview.episodeCount).toBe(expectedYears.length);
  });

  test("preserves the episode argument and source contract", () => {
    const data = buildWikiData(rootDir);
    const requiredSections = [
      "核心问题",
      "内容摘要",
      "一句话主旨",
      "世界局势",
      "中国现场",
      "论证地图",
      "关键实体",
      "关联",
      "复看问题",
      "出处",
    ];

    for (const episode of data.episodes) {
      expect(episode.episodeNo).toBe(episode.year - 999);
      expect(episode.argumentSteps).toHaveLength(5);
      expect(episode.sourceUrls.raw).toBe(`knowledge/raw/episodes/${episode.year}.md`);
      expect(episode.title).toBe(readRawField(episode.year, "title"));
      expect(episode.duration).toBe(readRawField(episode.year, "duration"));
      expect(episode.publishDate).toBe(readRawField(episode.year, "publishDate"));
      expect("contentStatus" in episode).toBeFalse();
      expect(episode.primaryTopic.length).toBeGreaterThan(0);
      expect(episode.secondaryTopics.length).toBeLessThanOrEqual(2);
      expect([...episode.summary].length).toBeGreaterThanOrEqual(120);
      expect([...episode.summary].length).toBeLessThanOrEqual(180);
      expect([...episode.summary.matchAll(/[。！？]/gu)].length).toBeGreaterThanOrEqual(2);
      expect([...episode.summary.matchAll(/[。！？]/gu)].length).toBeLessThanOrEqual(3);
      expect(episode.sourceUrls.officialCourse).toBe(readRawField(episode.year, "sourceUrl"));
      expect(Object.keys(episode.sections)).toEqual(requiredSections);
      expect("gaps" in episode).toBeFalse();
    }
  });

  test("builds stable secondary topics and canonicalizes registered aliases", () => {
    const data = buildWikiData(rootDir);

    expect(data.overview.themes.every((theme) => !theme.summary.includes("[^"))).toBeTrue();
    expect(data.overview.topics).toHaveLength(12);
    expect(data.overview.topics.every((topic) => topic.linkedYears.length > 0)).toBeTrue();
    expect(data.overview.topics.every((topic) => topic.primaryYears.length > 0)).toBeTrue();
    expect(data.episodes.every((episode) => episode.primaryTopic.length > 0)).toBeTrue();

    const kaifeng = data.overview.entities.find(
      (entity) => entity.type === "地点" && entity.name === "开封",
    );
    expect(kaifeng).toMatchObject({
      aliases: ["汴京", "汴梁"],
      lens: "把城市作为依赖运河、财政与行政协作的系统，而不是静态背景。",
      wikiPath: "knowledge/wiki/entities/开封.md",
    });
    expect(kaifeng?.years).toContain(1000);
    expect(kaifeng?.years).toContain(1115);
    expect(data.overview.entities.some((entity) => entity.name === "汴京")).toBeFalse();
    expect(data.overview.entities.some((entity) => entity.name === "汴梁")).toBeFalse();
  });

  test("keeps semantic topic curation sparse and gives every topic a primary role", () => {
    const data = buildWikiData(rootDir);
    const fullSlots = data.episodes.filter((episode) => episode.secondaryTopics.length === 2);
    const average =
      data.episodes.reduce(
        (total, episode) => total + 1 + episode.secondaryTopics.length,
        0,
      ) / data.episodes.length;

    expect(fullSlots.length / data.episodes.length).toBeLessThanOrEqual(0.25);
    expect(average).toBeLessThanOrEqual(2.25);
    expect(data.overview.topics.every((topic) => topic.primaryYears.length > 0)).toBeTrue();
  });

  test("promotes every entity appearing in at least four episodes", () => {
    const data = buildWikiData(rootDir);
    const registered = new Set(
      entityDefinitions.map((entity) => `${entity.type}:${entity.name}`),
    );

    for (const entity of data.overview.entities) {
      if (entity.years.length < entityPromotionMinEpisodes) continue;
      expect(registered.has(`${entity.type}:${entity.name}`)).toBeTrue();
      expect(entity.wikiPath).toBe(`knowledge/wiki/entities/${entity.name}.md`);
    }

    expect(data.overview.entities.find((entity) => entity.name === "王安石变法")).toMatchObject({
      includes: ["青苗法", "募役法", "市易法", "保甲法", "方田均税法", "科举改革"],
      relatedConcepts: ["王安石", "宋神宗", "新旧党争"],
    });
  });

  test("keeps raw source paths resolvable and related years within the published set", () => {
    const data = buildWikiData(rootDir);
    const publishedYears = new Set(data.episodes.map((episode) => episode.year));

    for (const episode of data.episodes) {
      const wikiPath = path.join(rootDir, episode.wikiPath);
      const rawSource = readWikiMarkdown(episode.year).match(/\braw:\s*"([^"]+)"/)?.[1];
      expect(rawSource).toBeDefined();
      expect(path.resolve(path.dirname(wikiPath), rawSource ?? "")).toBe(
        path.join(rootDir, `knowledge/raw/episodes/${episode.year}.md`),
      );

      for (const relatedYear of episode.relatedYears) {
        expect(publishedYears.has(relatedYear)).toBeTrue();
      }
    }
  });

  test("keeps verified people grounded in their official episode transcripts", () => {
    const episodes = new Map(buildWikiData(rootDir).episodes.map((episode) => [episode.year, episode]));
    const expectedPeople = new Map([
      [1006, ["宋真宗", "殷弘绪"]],
      [1008, ["宋真宗", "王钦若", "杜镐", "周怀政", "皇甫继明"]],
      [1010, ["辽圣宗", "萧太后", "王建"]],
      [1013, ["宋真宗", "王旦", "王钦若", "李神祐"]],
      [1095, ["乌尔班二世", "亨利四世", "克莱芒三世", "曼瑟尔·奥尔森", "宋哲宗", "辽道宗", "完颜阿骨打"]],
      [1109, ["宋徽宗", "章惇", "曾布", "向太后", "赵似", "蔡京", "童贯", "陈瓘", "陈禾"]],
    ] as const);

    for (const [year, people] of expectedPeople) {
      expect(episodes.get(year)?.people).toEqual(people);
    }
  });

  test("builds stable graph nodes, edges, and bidirectional adjacency", () => {
    const firstGraph = buildWikiData(rootDir).overview.graph;
    const secondGraph = buildWikiData(rootDir).overview.graph;

    expect(firstGraph).toEqual(secondGraph);
    expect(firstGraph.nodes.map((node) => node.id)).toEqual(
      firstGraph.nodes.map((node) => node.id).toSorted(),
    );
    expect(firstGraph.edges.map((edge) => edge.id)).toEqual(
      firstGraph.edges.map((edge) => edge.id).toSorted(),
    );

    for (const neighbors of Object.values(firstGraph.adjacency)) {
      expect(neighbors).toEqual(neighbors.toSorted());
    }
  });

  test("connects episode 1000, 吕端, and 制度演化 in both directions", () => {
    const graph = buildWikiData(rootDir).overview.graph;
    const nodesById = new Map(graph.nodes.map((node) => [node.id, node]));

    expect(nodesById.get("episode:1000")).toMatchObject({
      type: "episode",
      label: "1000",
      year: 1000,
      linkedEpisodeYears: [1000],
    });
    expect(nodesById.get("person:吕端")).toMatchObject({
      type: "person",
      label: "吕端",
      subtitle: "人物",
      linkedEpisodeYears: [1000, 1100],
      weight: 2,
    });
    expect(nodesById.get("theme:制度演化")).toMatchObject({
      type: "theme",
      label: "制度演化",
    });

    expect(graph.adjacency["episode:1000"]).toContain("person:吕端");
    expect(graph.adjacency["person:吕端"]).toContain("episode:1000");
    expect(graph.adjacency["episode:1000"]).toContain("theme:制度演化");
    expect(graph.adjacency["theme:制度演化"]).toContain("episode:1000");
  });

  test("uses unique typed node IDs even when labels overlap across types", () => {
    const graph = buildWikiData(rootDir).overview.graph;
    const ids = graph.nodes.map((node) => node.id);

    expect(new Set(ids).size).toBe(ids.length);
    for (const node of graph.nodes) {
      expect(node.id).toBe(`${node.type}:${node.label}`);
    }

    const labelsByType = new Map<string, Set<string>>();
    for (const node of graph.nodes) {
      const types = labelsByType.get(node.label) ?? new Set<string>();
      types.add(node.type);
      labelsByType.set(node.label, types);
    }
    expect([...labelsByType.values()].some((types) => types.size > 1)).toBeTrue();
  });

  test("emits exactly the directed edges authored by episode frontmatter", () => {
    const data = buildWikiData(rootDir);
    const graph = data.overview.graph;
    const expectedEdgeIds = new Set<string>();

    for (const episode of data.episodes) {
      const source = `episode:${episode.year}`;
      const relationships = [
        ["has_theme", "theme", episode.themes],
        ["mentions_person", "person", episode.people],
        ["mentions_place", "place", episode.places],
        ["mentions_institution", "institution", episode.institutions],
        ["mentions_event", "event", episode.events],
      ] as const;

      for (const [edgeType, nodeType, labels] of relationships) {
        for (const label of labels) {
          expectedEdgeIds.add(`${source}|${edgeType}|${nodeType}:${label}`);
        }
      }
      for (const relatedYear of episode.relatedYears) {
        expectedEdgeIds.add(`${source}|related_episode|episode:${relatedYear}`);
      }
    }

    expect(expectedEdgeIds.has("episode:1000|related_episode|episode:1001")).toBeTrue();
    expect(expectedEdgeIds.has("episode:1001|related_episode|episode:1000")).toBeTrue();
    expect(graph.edges.map((edge) => edge.id)).toEqual([...expectedEdgeIds].toSorted());
  });

  test("derives exact bidirectional adjacency without phantom neighbors", () => {
    const graph = buildWikiData(rootDir).overview.graph;
    const nodeIds = new Set(graph.nodes.map((node) => node.id));
    const expectedAdjacency = new Map(graph.nodes.map((node) => [node.id, new Set<string>()]));

    for (const edge of graph.edges) {
      expect(nodeIds.has(edge.source)).toBeTrue();
      expect(nodeIds.has(edge.target)).toBeTrue();
      expect(edge.id).toBe(`${edge.source}|${edge.type}|${edge.target}`);
      expectedAdjacency.get(edge.source)?.add(edge.target);
      expectedAdjacency.get(edge.target)?.add(edge.source);
    }

    const expected = Object.fromEntries(
      [...expectedAdjacency.entries()]
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([id, neighbors]) => [id, [...neighbors].toSorted()]),
    );
    expect(graph.adjacency).toEqual(expected);
  });

  test("rejects related episode edges to unpublished years", () => {
    const fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), "civilization-wiki-data-"));

    try {
      fs.mkdirSync(path.join(fixtureRoot, "knowledge"), { recursive: true });
      fs.cpSync(path.join(rootDir, "knowledge/wiki"), path.join(fixtureRoot, "knowledge/wiki"), {
        recursive: true,
      });

      const episodePath = path.join(fixtureRoot, "knowledge/wiki/episodes/1000.md");
      const markdown = fs.readFileSync(episodePath, "utf8");
      fs.writeFileSync(
        episodePath,
        markdown.replace("relatedYears:\n  - 1001\n  - 1002", "relatedYears:\n  - 1001\n  - 9999"),
      );

      expect(() => buildWikiData(fixtureRoot)).toThrow(
        "knowledge/wiki/episodes/1000.md related year 9999 is unpublished",
      );
    } finally {
      fs.rmSync(fixtureRoot, { recursive: true, force: true });
    }
  });

  test("rejects conflicting immutable metadata for a repeated graph node ID", () => {
    const fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), "civilization-wiki-data-"));

    try {
      fs.mkdirSync(path.join(fixtureRoot, "knowledge"), { recursive: true });
      fs.cpSync(path.join(rootDir, "knowledge/wiki"), path.join(fixtureRoot, "knowledge/wiki"), {
        recursive: true,
      });

      const originalPath = path.join(fixtureRoot, "knowledge/wiki/episodes/1000.md");
      const duplicatePath = path.join(fixtureRoot, "knowledge/wiki/episodes/duplicate-1000.md");
      const duplicate = fs
        .readFileSync(originalPath, "utf8")
        .replace('title: "宋代如何走出五代阴影？"', 'title: "冲突标题"');
      fs.writeFileSync(duplicatePath, duplicate);

      expect(() => buildWikiData(fixtureRoot)).toThrow(
        'graph node episode:1000 metadata conflict: subtitle "宋代如何走出五代阴影？" !== "冲突标题"',
      );
    } finally {
      fs.rmSync(fixtureRoot, { recursive: true, force: true });
    }
  });
});
