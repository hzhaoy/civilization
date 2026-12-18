import type { GraphData } from "../src/types.ts";

// Positions use the original 1000 × 620 editorial map. Use typed IDs because
// some featured labels occur as both institutions and historical events.
const anchors = new Map<string, readonly [number, number, number]>([
  ["person:王安石", [500, 307, 45]], ["person:苏轼", [762, 221, 37]],
  ["person:司马光", [313, 270, 34]], ["person:宋神宗", [492, 102, 32]],
  ["person:范仲淹", [146, 158, 30]], ["person:宋徽宗", [726, 478, 31]],
  ["person:欧阳修", [664, 75, 28]], ["person:宋仁宗", [166, 416, 31]],
  ["person:完颜阿骨打", [905, 422, 29]], ["event:庆历新政", [272, 72, 15]],
  ["institution:青苗法", [356, 429, 18]], ["event:王安石变法", [544, 488, 20]],
  ["institution:科举", [359, 146, 16]], ["event:乌台诗案", [875, 105, 17]],
  ["place:开封", [635, 221, 17]], ["place:黄州", [915, 290, 14]],
  ["institution:新旧党争", [652, 363, 16]], ["institution:保甲法", [455, 556, 13]],
  ["place:洛阳", [218, 540, 14]], ["event:澶渊之盟", [72, 298, 15]],
  ["event:金朝建国", [855, 551, 16]], ["event:宋夏和议", [72, 529, 13]],
  ["institution:雕版印刷", [800, 340, 12]],
]);

interface Point { x: number; y: number }
export function placeAtlas(graph: GraphData) {
  const points = new Map<string, Point>();
  const cells = new Map<number, Point[]>();
  let seed = 319;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const cell = (x: number, y: number) => Math.floor(x / 20) + 64 * Math.floor(y / 20);
  const hubs = graph.nodes.flatMap(({ id }) => {
    const anchor = anchors.get(id);
    if (!anchor) return [];
    const [x, y, r] = anchor;
    points.set(id, { x, y });
    return [{ x, y, r }];
  });
  // Only neighbors within sqrt(310) affect the spacing score. A 3 × 3 cell
  // window covers that radius, avoiding a scan of every previously placed dot.
  function clearance(x: number, y: number) {
    let gap = 310;
    for (const hub of hubs) {
      const dx = x - hub.x;
      const dy = y - hub.y;
      if (dx * dx + dy * dy < (hub.r + 16) ** 2 ||
          (Math.abs(dx) < 52 && dy >= hub.r && dy <= hub.r + 35)) return -500;
    }
    const center = cell(x, y);
    for (let row = -1; row <= 1; row++) {
      for (let col = -1; col <= 1; col++) {
        const near = cells.get(center + row * 64 + col);
        if (!near) continue;
        for (const point of near) gap = Math.min(gap, (x - point.x) ** 2 + (y - point.y) ** 2);
      }
    }
    return gap;
  }
  // All episodes must be available before positioning their dependent nodes.
  for (const episode of [true, false]) {
    for (const node of graph.nodes) {
      if ((node.type === "episode") !== episode || points.has(node.id)) continue;
      const targets = episode
        ? (graph.adjacency[node.id] ?? []).filter((id) => anchors.has(id) && id !== "place:开封")
        : node.linkedEpisodeYears.map((year) => "episode:" + year);
      const target = targets[Math.floor(random() * targets.length)];
      const center = (target && points.get(target)) || { x: 100 + random() * 800, y: 100 + random() * 420 };
      let best = -Infinity;
      let point = center;
      for (let j = 0; j < 35; j++) {
        const angle = random() * Math.PI * 2;
        const distance = 18 + random() * (j < 26 ? 111 : 265);
        const x = center.x + Math.cos(angle) * distance;
        const y = center.y + Math.sin(angle) * distance;
        if (x < 17 || x > 983 || y < 14 || y > 606) continue;
        const score = clearance(x, y) - distance * 0.35;
        if (score > best) { point = { x, y }; best = score; }
        if (score > 180) break;
      }
      points.set(node.id, point);
      const key = cell(point.x, point.y);
      const bucket = cells.get(key) ?? [];
      bucket.push(point);
      cells.set(key, bucket);
    }
  }
  return graph.nodes.map(({ id }) => {
    const point = points.get(id)!;
    const pair = [Math.round(point.x * 10), Math.round(point.y * 10)];
    const anchor = anchors.get(id);
    if (anchor) pair.push(anchor[2]);
    return pair;
  });
}
