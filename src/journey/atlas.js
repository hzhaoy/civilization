import { createAtlasSearch } from "./atlas-search.ts";
import { cameraChange } from "./camera.ts";
import { escapeHtml as esc, officialLink } from "./state.ts";
import face0 from "../../assets/journey/face0.webp";
import face1 from "../../assets/journey/face1.webp";
import face2 from "../../assets/journey/face2.webp";
import face3 from "../../assets/journey/face3.webp";
import face4 from "../../assets/journey/face4.webp";
import face5 from "../../assets/journey/face5.webp";
import face6 from "../../assets/journey/face6.webp";
import face7 from "../../assets/journey/face7.webp";
import face8 from "../../assets/journey/face8.webp";
import { catalog as episodes, loadEpisode, peekEpisode } from "../library.ts";
const firstYear = episodes[0].year,
  lastYear = episodes.at(-1).year;
import { network as ATLAS, positions } from "../../data/graph-page-data.ts";
const portraits = [face0, face1, face2, face3, face4, face5, face6, face7, face8];
const byYear = new Map(episodes.map((e) => [e.year, e]));
document.querySelector("#bounds").textContent = firstYear + " 至 " + lastYear;
(() => {
  "use strict";
  const $ = (s) => document.querySelector(s),
    stage = $("#stage"),
    svg = $("#universe"),
    world = $("#world"),
    artLayer = $("#atlas-art"),
    side = $("#details");
  const shapes = {
    logic: "M3 4h6v6H3ZM15 14h6v6h-6ZM10 7h8v4m-3-3 3 3 3-3M6 13v4h6",
    search: "M15 15l6 6M17 10a7 7 0 1 0-14 0 7 7 0 1 0 14 0",
    help: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4.2 2.75Q12 12 12 14M12 17h.01",
    close: "M5 5l14 14M5 19 19 5",
    bookmark: "M5 3h14v18l-7-5-7 5Z",
    globe: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2Q3 12 12 22Q21 12 12 2",
    back: "M10 5l-7 7 7 7M3 12h18",
    minus: "M5 12h14",
    plus: "M5 12h14M12 5v14",
    fit: "M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
    full: "M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5",
    next: "M9 5l7 7-7 7",
    person: "M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-1a8 7 0 0 1 16 0v1Z",
    place: "M12 22S4 14 4 10a8 8 0 0 1 16 0c0 4-8 12-8 12ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
    event: "M5 22V3m0 1c6-5 9 4 15 0v11c-6 4-9-5-15 0",
    institution: "M2 9h20L12 3ZM5 12v6m5-6v6m4-6v6m5-6v6M2 21h20",
    theme: "M12 2l10 10-10 10L2 12Zm0 6 4 4-4 4-4-4Z",
    episode: "M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1v14",
    expand: "M12 3l3 3-3 3-3-3ZM6 15l3 3-3 3-3-3Zm12 0 3 3-3 3-3-3ZM12 9v3H6v3m6-3h6v3",
  };
  const ico = (k) =>
    '<svg class="ico" aria-hidden="true" viewBox="0 0 24 24"><path d="' + shapes[k] + '"/></svg>';
  document.querySelectorAll("[data-i]").forEach((e) => (e.outerHTML = ico(e.dataset.i)));
  const types = {
    person: "人物",
    event: "事件",
    institution: "制度",
    place: "地点",
    episode: "篇章",
    theme: "主题",
  };
  const colors = {
    person: "#f0ca83",
    event: "#fc9479",
    institution: "#70d2b8",
    place: "#83bbed",
    episode: "#dfd8bc",
    theme: "#cbabe7",
  };
  const faces = ["王安石", "苏轼", "司马光", "宋神宗", "范仲淹", "宋徽宗", "欧阳修", "宋仁宗", "完颜阿骨打"];
  const art = (i) => portraits[i];
  const N = ATLAS.nodes.map(([key, summary = "", aliases = []], i) => {
    const split = key.indexOf(":");
    const type = key.slice(0, split), name = key.slice(split + 1);
    return {
      i,
      key,
      name,
      type,
      summary,
      aliases,
      face: type === "person" ? faces.indexOf(name) : -1,
      years: [],
      adj: new Set(),
      c: colors[type],
    };
  });
  const byKey = new Map(N.map((n) => [n.key, n]));
  const edges = ATLAS.edges.map(([i, j]) => {
    const a = N[i],
      b = N[j];
    a.adj.add(b);
    b.adj.add(a);
    if (a.type === "episode" && b.type !== "episode") b.years.push(+a.name);
    return [a, b];
  });
  N.forEach((n) => {
    if (n.type === "episode") n.years = [+n.name];
  });
  const episode = (y) => byKey.get("episode:" + y);
  const details = (y) => peekEpisode(y) ?? byYear.get(y);
  function evidence(y) {
    if (peekEpisode(y)) return peekEpisode(y);
    const token = navigation;
    void loadEpisode(y).then(() => {
      if (token === navigation && mode === "all") dossier();
    }).catch(() => {}); // The question and original reading link are always available.
    return byYear.get(y);
  }
  const label = (n) => n.name + (n.type === "episode" ? " 年" : "");
  const dot = (n) => '<i class="dot" style="--tone:' + n.c + '"></i>';
  const common = (a, b) => a.years.filter((y) => b.years.includes(y));
  const home = byKey.get("person:王安石") || episode(lastYear);
  const editorial = [
    [
      "王安石",
      "苏轼",
      1086,
      "王安石去世后，苏轼奉命起草《王安石赠太傅制》。如何在同一篇文字中，既肯定故人，又保留政治分歧？",
      "起草赠制",
    ],

    ["王安石", "宋神宗", 1069, "神宗任命王安石主持变法，理财主张由此进入地方实践。"],
    ["王安石", "司马光", 1069, "在延和殿的财政争论中，两人对国家能否通过理财增加社会财富有不同判断。"],
    ["王安石", "青苗法", 1069, "王安石希望农户在青黄不接时借到低息贷款。节目追问，为什么执行中出现了摊派？"],
    ["王安石", "王安石变法", 1076, "从王安石罢相这一年，回看变法如何在他离开后继续。"],
    ["苏轼", "乌台诗案", 1079, "苏轼的诗文经过印刷广泛流传。批评新法的文字为何成了政治案件的证据？"],
    ["苏轼", "黄州", 1082, "被贬黄州后，苏轼如何在困境中重新安排自己的生活？"],
    ["苏轼", "雕版印刷", 1079, "印刷扩大了诗文的读者范围，也改变了朝廷看待批评的方式。"],
    ["完颜阿骨打", "金朝建国", 1115, "1115 年完颜阿骨打建国称金，北方诸国的力量对比开始改变。"],
    ["完颜阿骨打", "猛安谋克", 1115, "节目将基层生活与军事组织放在一起，解释为什么熟人之间更易维持协作。"],
    ["宋徽宗", "开封", 1113, "从北宋的都城看宋徽宗如何用礼制与艺术塑造盛世形象。"],
    ["范仲淹", "庆历新政", 1044, "庆历年间的改革，把选官、考核与士大夫的政治责任联系起来。"],
  ];
  function note(a, b) {
    return editorial.find(
      ([x, y, z]) =>
        ((a.name === x && b.name === y) || (a.name === y && b.name === x)) &&
        a.years.includes(z) &&
        b.years.includes(z),
    );
  }
  function related(a) {
    if (a.cache) return a.cache;
    const counts = new Map();
    for (const y of a.years)
      for (const b of episode(y).adj) {
        if (b === a || b.type === "episode") continue;
        counts.set(b, (counts.get(b) || 0) + 1);
      }
    const ranked = [...counts.keys()].sort((x, y) => {
      const score = (n) =>
        (note(a, n) ? 100 : 0) +
        (counts.get(n) * 2) / Math.sqrt(n.years.length) +
        Number(n.face >= 0) * 1.5 +
        Number(!!n.major);
      return score(y) - score(x);
    });
    const keys = ["person", "event", "institution", "place", "theme"];
    const groups = keys.map((t) => ranked.filter((n) => n.type === t));
    const first = ranked.filter((n) => note(a, n));
    for (let k = 0; k < 3; k++) for (const g of groups) if (g[k] && !first.includes(g[k])) first.push(g[k]);
    a.cache = [...new Set([...first, ...ranked])];
    return a.cache;
  }
  // Layout is deterministic and compiled once with the graph.
  const hubs = [];
  for (const n of N) {
    const [x, y, radius] = positions[n.i];
    n.x = x / 10;
    n.y = y / 10;
    n.r = radius ?? Math.min(5.5, 1.65 + Math.sqrt(n.years.length) * 0.69 + (n.type === "episode" ? 1.4 : 0));
    if (radius) { n.major = true; hubs.push(n); }
  }
  const bridges = [];
  for (const a of hubs)
    for (const b of hubs) {
      if (a.i >= b.i || !common(a, b).length) continue;
      if (
        note(a, b) ||
        Math.hypot(a.x - b.x, a.y - b.y) < 245 ||
        ((a === home || b === home) && Math.abs(a.x - b.x) < 290)
      )
        bridges.push([a, b]);
    }
  let W,
    H,
    view,
    scale,
    tx,
    ty,
    filter = "all",
    selected = home,
    previous = null,
    expanded = false,
    part = 0,
    tab = "relations",
    batch = 12,
    category = "all",
    trail = [],
    pool = [],
    links = [],
    placedLabels = [],
    moved = new Map(),
    activeList = [];
  const compactView = matchMedia("(max-width: 820px), (min-width: 480px) and (max-height: 609px)");
  const compact = () => compactView.matches;
  const origin = () => ({ x: W / 2, y: H / 2 });
  const pt = (p) => ({ x: (p.x - tx) / scale, y: (p.y - ty) / scale });
  const limit = (v, min, max) => Math.max(min, Math.min(max, v));
  const tall = () => mode === "all" && !expanded && H > W * 1.07;
  const moveKey = (n) => (mode === "all" ? n : n.source.key);
  const position = (n) => moved.get(moveKey(n)) || (tall() ? { x: n.y, y: 1000 - n.x } : n);
  const radius = (n) => n.rr || limit(n.r * scale, n.major ? (n.face >= 0 ? 15 : 8) : 0.9, n.major ? 46 : 10);
  function controls() {
    bar();
    $("#stats").textContent = expanded
      ? "正在探索 · " + label(selected) + "　/　" + activeList.length + " 个关联"
      : (compact() ? "" : firstYear + " — " + lastYear + " 年　·　") +
        N.length.toLocaleString("zh-CN") +
        " 个节点　·　" +
        edges.length.toLocaleString("zh-CN") +
        " 条关系";
    $("#filters").innerHTML = Object.entries({ all: "全部", ...types })
      .map(
        ([k, t]) =>
          '<button data-kind="' +
          k +
          '" aria-pressed="' +
          (k === filter) +
          '">' +
          (k === "all" ? "" : dot({ c: colors[k] })) +
          t +
          "</button>",
      )
      .join("");
    $("#back").disabled = !trail.length;
    $("#all").title = expanded ? "回到全局" : "恢复全图和默认位置";
  }
  function layout(reset = true) {
    W = stage.clientWidth;
    H = stage.clientHeight;
    if (mode !== "all") {
      detailLayout(reset);
      return;
    }
    const small = W < 590 || H < 365;
    const pageSize = small ? 6 : 10;
    if (expanded) {
      activeList = [...related(selected), ...[...selected.adj].filter((n) => n.type === "episode")].filter(
        (n) => filter === "all" || filter === n.type,
      );
      if (part * pageSize >= activeList.length) part = 0;
      const slice = activeList.slice(part * pageSize, (part + 1) * pageSize);
      const center = { ...selected, x: 0, y: 0, rr: small ? 28 : 39, major: true, source: selected };
      pool = [center];
      links = [];
      slice.forEach((n, j) => {
        const angle = (Math.PI * 2 * j) / slice.length + (slice.length % 2 ? -Math.PI / 2 : 0);
        const x = Math.cos(angle) * Math.max(96, W * 0.35),
          y = Math.sin(angle) * Math.max(68, Math.min(H * 0.35, H / 2 - 55));
        const q = {
          ...n,
          x,
          y,
          rr: n.face < 0 ? (small ? 16 : 20) : small ? 22 : 27,
          major: true,
          source: n,
        };
        pool.push(q);
        links.push([center, q]);
      });
      view = 1;
      if (reset) {
        scale = 1;
        tx = W / 2;
        ty = H / 2 - 8;
      }
    } else {
      pool = N;
      links = edges;
      view = tall() ? Math.min(W / 620, H / 1000) : Math.min(W / 1000, H / 620);
      if (reset) {
        scale = view;
        tx = W / 2 - (tall() ? 310 : 500) * scale;
        ty = H / 2 - (tall() ? 500 : 310) * scale;
      }
    }
    controls();
    draw();
  }

  const camera = () => ({ tx, ty, scale });
  const padding = () => Math.min(260, Math.max(120, Math.round(Math.max(W, H) / 4)));
  let frame = 0, settle = 0, needsLayout = false, painted = null, projected = null;
  let screen = [];

  function redraw(changedNode = false) {
    needsLayout ||= changedNode;
    clearTimeout(settle);
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!painted || needsLayout) return draw();
      const delta = cameraChange(painted, camera());
      // Only the world map culls off-screen objects. Refresh the geometry
      // before any clipped boundary would become visible during a gesture.
      if (mode === "all" && !delta.covers(W, H, padding())) return draw();
      projected = delta;
      artLayer.style.transform = delta.transform;
      $("#zoom").textContent = Math.round(scale / view * 100) + "%";
      settle = setTimeout(draw, 130);
    });
  }

  function draw() {
    cancelAnimationFrame(frame);
    clearTimeout(settle);
    frame = 0;
    needsLayout = false;
    projected = null;
    painted = camera();
    artLayer.style.transform = "";
    const active = document.activeElement;
    const key = world.contains(active) && (active.dataset.idx ?? active.dataset.card);
    renderWorld();
    if (key) {
      const restored = [...world.querySelectorAll("[data-idx], [data-card]")]
        .find((node) => (node.dataset.idx ?? node.dataset.card) === key);
      (restored ?? svg).focus({ preventScroll: true });
    }
  }

  const path = (d, c, o, w = 1, dash = "") =>
    '<path fill="none" stroke="' +
    c +
    '" opacity="' +
    o +
    '" stroke-width="' +
    w +
    '" ' +
    (dash ? 'stroke-dasharray="' + dash + '"' : "") +
    ' d="' +
    d +
    '"/>';
  const circle = (r, c, o = 1, stroke = "none", sw = 1) =>
    '<circle r="' +
    r +
    '" fill="' +
    c +
    '" opacity="' +
    o +
    '" stroke="' +
    stroke +
    '" stroke-width="' +
    sw +
    '"/>';
  const txt = (s, x, y, size, color, weight = 500) =>
    '<text x="' +
    x +
    '" y="' +
    y +
    '" text-anchor="middle" font-size="' +
    size +
    '" font-family="Noto Serif CJK SC,Songti SC,serif" fill="' +
    color +
    '" font-weight="' +
    weight +
    '" stroke="#102323" stroke-width="4" stroke-linejoin="round" paint-order="stroke">' +
    esc(s) +
    "</text>";
  function emblem(n, r, chosen) {
    const c = n.c;
    let str = chosen
      ? '<g pointer-events="none">' + circle(r + 40, "url(#halo)") +
        circle(r + 10, "none", 0.63, "#e7c180") +
        circle(r + 6, "none", 0.8, "#ffe2a5", 1.3) + "</g>"
      : "";
    if (n.face >= 0)
      str +=
        circle(r + 2, "#162a27", 1, c, 1.6) +
        '<g transform="scale(' +
        r +
        ')"><image xlink:href="' +
        art(n.face) +
        '" x="-1" y="-1" width="2" height="2" clip-path="url(#crop)"/></g>';
    else
      str +=
        circle(r + 3, "none", 0.45, c) +
        circle(r, "#1d3533", 1, c, 1.4) +
        '<path transform="scale(' +
        r / 18 +
        ') translate(-12 -12)" d="' +
        shapes[n.type] +
        '" fill="none" stroke="' +
        c +
        '" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>';
    return str;
  }
  function renderWorld() {
    const z = scale / view;
    const pad = padding();
    $("#zoom").textContent = Math.round(z * 100) + "%";
    if (mode !== "all") {
      detailDraw();
      return;
    }
    const coords = new Map();
    screen = [];
    const dots = new Map(),
      parts = [],
      hero = [],
      captions = [],
      paths = ["", "", "", ""];
    const isLit = (n) => expanded || filter === "all" || n.type === filter;
    for (const n of pool) {
      const pos = position(n),
        x = Math.round(pos.x * scale + tx),
        y = Math.round(pos.y * scale + ty),
        r = radius(n),
        on = isLit(n);
      const p = { n, x, y, r, on };
      coords.set(n, p);
      if (x < -pad || x > W + pad || y < -pad || y > H + pad) continue;
      if (on) screen.push(p);
    }
    for (const [a, b] of links) {
      const p = coords.get(a),
        q = coords.get(b);
      if (!p || !q || (!p.on && !q.on)) continue;
      if ((p.x < -pad && q.x < -pad) || (p.y < -pad && q.y < -pad) ||
          (p.x > W + pad && q.x > W + pad) || (p.y > H + pad && q.y > H + pad))
        continue;
      const d = "M" + p.x + " " + p.y + "L" + q.x + " " + q.y;
      if (expanded) {
        parts.push(path(d, b.c, 0.69, 1.5, a.type === "episode" || b.type === "episode" ? "" : "6 5"));
        if (W > 600 && H >= 365 && z > 0.74) {
          const years = common(a, b),
            entry = note(a, b);
          const legend = {
            1069: { 宋神宗: "君臣推行新法", 司马光: "延和殿论财", 青苗法: "理财经世" },
            1076: "罢相与变法",
            1079: "印刷与诗案",
            1082: "贬居黄州",
            1115: "金朝兴起",
            1044: "庆历改革",
          };
          const hint = entry && (entry[4] || (entry[2] === 1069 ? legend[1069][entry[1]] : legend[entry[2]]));
          const desc = hint
            ? hint
            : a.type === "episode"
              ? b.type === "episode"
                ? "对读篇章"
                : "本集提及"
              : b.type === "episode"
                ? "收录于"
                : years.length + " 集共现";
          parts.push(txt(desc, (p.x + q.x) / 2, (p.y + q.y) / 2, 12, "#c4d0b9"));
        }
      } else {
        const mag = Math.hypot(a.x - b.x, a.y - b.y);
        const k = mag < 155 ? 0 : mag < 300 ? 1 : 2;
        paths[k] += d;
      }
    }
    if (!expanded) {
      parts.push(
        path(paths[2], "#9bb7ac", 0.066, 0.65),
        path(paths[1], "#a2bdad", 0.135, 0.8),
        path(paths[0], "#a8c8ba", 0.24, 0.85),
      );
      for (const [a, b] of bridges) {
        const p = coords.get(a),
          q = coords.get(b);
        if (!p.on || !q.on) continue;
        const active = a === selected || b === selected;
        parts.push(
          path(
            "M" +
              p.x +
              " " +
              p.y +
              "Q" +
              ((p.x + q.x) * 0.5 + (q.y - p.y) * 0.1) +
              " " +
              ((p.y + q.y) * 0.5 + (p.x - q.x) * 0.1) +
              " " +
              q.x +
              " " +
              q.y,
            "#f4cf87",
            active ? 0.8 : 0.38,
            active ? 1.5 : 1,
            "5 4",
          ),
        );
      }
    }
    placedLabels = [];
    const sorted = screen
      .slice()
      .sort((a, b) => Number(b.n.i === selected.i) - Number(a.n.i === selected.i) || b.r - a.r);
    const obstacles = [];
    const intersects = (x, y, w, h) =>
      obstacles.some((o) => Math.abs(o.x - x) * 2 < w + o.w + 4 && Math.abs(o.y - y) * 2 < h + o.h + 3);
    for (const p of sorted) {
      const { n, x, y, r } = p;
      p.big = n.major && (expanded || z >= 0.54) && (!intersects(x, y, r * 2, r * 2) || expanded);
      if (p.big) obstacles.push({ x, y, w: r * 2 + 3, h: r * 2 + 3 });
    }
    for (const p of sorted) {
      const { n, x, y, r } = p,
        sel = n.i === selected.i;
      if (p.big) {
        hero.push(
          '<g transform="translate(' +
            x +
            " " +
            y +
            ')" data-idx="' +
            n.i +
            '" role="button" tabindex="0" aria-label="' +
            esc(types[n.type] + " " + label(n)) +
            '">' +
            emblem(n, r, sel) +
            "</g>",
        );
      } else {
        const d = n.major ? 4.5 : r;
        const k = n.c + ":" + d.toFixed(1);
        dots.set(k, (dots.get(k) || "") + "M" + x + " " + y + "h.01");
      }
      if (x < -r || x > W + r || y < -r || y > H + r) continue;
      if (!p.big && z < 1.38 && filter === "all" && !sel) continue;
      if (!p.big && placedLabels.length > 90) continue;
      if (!p.big && z < 0.54) continue;
      let title = label(n);
      const maxLen = expanded ? (W < 590 ? 5 : Math.min(10, Math.floor(W / 98))) : 13;
      if (title.length > maxLen) title = title.slice(0, maxLen - 1) + "…";
      const size = p.big ? (sel ? 20 : n.face >= 0 ? 17 : 15) - (W < 550 ? 2 : 0) : 13;
      const w = size * title.length + 6,
        h = size + 5;
      const xx = limit(x, w / 2 + 3, W - w / 2 - 3),
        yy = y + (p.big ? r : Math.min(6, r)) + (sel ? 25 : 18);
      const y2 = y - r - 18;
      const ly = limit(
        (yy > H - 18 || intersects(xx, yy, w, h)) && y2 > 18 && !intersects(xx, y2, w, h) ? y2 : yy,
        18,
        H - 18,
      );
      if ((!expanded && intersects(xx, ly, w, h)) || (!p.big && (x < 0 || x > W || y < 0 || y > H))) continue;
      obstacles.push({ x: xx, y: ly, w, h });
      placedLabels.push({ x: xx, y: ly, w, h, n });
      captions.push(
        '<g data-idx="' +
          n.i +
          '">' +
          txt(
            title,
            xx,
            ly + size * 0.34,
            size,
            sel ? "#ffe1a0" : p.big ? (n.face >= 0 ? "#fff0cc" : n.c) : "#d7e4d7",
            p.big ? 700 : 500,
          ) +
          "</g>",
      );
    }
    if (expanded && !links.length)
      captions.push(txt("该类别暂无关联，请切换筛选", W / 2, H / 2 + 95, 15, "#f1cd94"));
    const field = [...dots].map(([key, d]) => {
      const [c, r] = key.split(":");
      return (
        '<path d="' +
        d +
        '" stroke="' +
        c +
        '" opacity="' +
        (c === colors.episode ? 0.57 : 0.67) +
        '" stroke-width="' +
        r * 2 +
        '" stroke-linecap="round" fill="none"/>'
      );
    });
    world.innerHTML = parts.join("") + field.join("") + hero.join("") + captions.join("");
  }
  function cardAt(target) {
    const code = target.closest("[data-card]")?.dataset.card;
    if (!code) return;
    const i = +code.slice(1);
    return code[0] === "r" ? { edge: i, name: wires[i]?.text } : pool[i];
  }
  function hit(point) {
    const p = projected ? projected.inverse(point) : point;
    const l = placedLabels.find((b) => Math.abs(b.x - p.x) < b.w / 2 && Math.abs(b.y - p.y) < b.h / 2);
    if (l) return l.n;
    let best = null,
      score = Infinity;
    for (const q of screen) {
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d > (q.big ? q.r + 5 : compact() ? 12 : 7)) continue;
      const s = q.big ? d - q.r - 40 : d;
      if (s < score) {
        best = q.n;
        score = s;
      }
    }
    if (!best && mode !== "all") {
      for (const { a, b, n } of edgeHit) {
        const dx = b.x - a.x,
          dy = b.y - a.y;
        const t = limit(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
        if (Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy) < 7) return n;
      }
    }
    return best;
  }
  const token = (n) =>
    n.face >= 0 ? '<img src="' + art(n.face) + '" alt="">' : '<span class="token">' + ico(n.type) + "</span>";
  const relButton = (n, caption) =>
    '<button class="rel" data-pick="' +
    n.i +
    '">' +
    token(n) +
    '<span class="name">' +
    esc(label(n)) +
    "</span><small>" +
    caption +
    "</small>" +
    ico("next") +
    "</button>";
  const reading = (y) => "./journey#read/" + y;
  const archive = (y) => "#local/" + y;
  const readLink = (y) =>
    '<a href="' + reading(y) + '">读 ' + y + " 年 · " + esc(details(y).title) + " ↗</a>";
  function proof(n, old) {
    if (!old || old === n) return "";
    const ys = common(n, old);
    if (!ys.length)
      return old.adj.has(n)
        ? '<div class="evidence">项目将这两集列为延伸阅读。' + readLink(+old.name) + "</div>"
        : "";
    const insight = note(n, old);
    const y = insight?.[2] || ys.find((y) => details(y).title.includes(n.name)) || ys[0];
    const e = insight ? details(y) : evidence(y);
    const step = e.argumentSteps?.find((s) => s.detail.includes(n.name) && s.detail.includes(old.name));
    const reason =
      insight?.[3] ||
      step?.detail ||
      (old.type === "episode" || n.type === "episode"
        ? "本集提及「" + (old.type === "episode" ? n.name : old.name) + "」。"
        : "「" + old.name + "」与「" + n.name + "」在 " + ys.length + " 集中共同出现。") +
        " " +
        e.coreQuestion;
    return (
      '<div class="evidence"><b>' +
      esc(label(old)) +
      " · " +
      esc(label(n)) +
      "</b><br>" +
      esc(reason) +
      readLink(y) +
      "</div>"
    );
  }
  function dossier(open = side.classList.contains("open")) {
    if (mode !== "all") {
      inspectPanel(open);
      return;
    }
    const a = selected,
      eps =
        a.type === "episode"
          ? [+a.name, ...[...a.adj].filter((n) => n.type === "episode").map((n) => +n.name)]
          : a.years;
    const summary =
      a.summary ||
      evidence(a.years[0]).argumentSteps?.find((s) => s.detail.includes(a.name))?.detail ||
      "在 " + a.years[0] + " 年篇章中出现。" + details(a.years[0]).coreQuestion;
    const items = related(a).filter((n) => category === "all" || n.type === category);
    const count = tab === "relations" ? items.length : eps.length;
    const adjacent = items
      .slice(0, batch)
      .map((n) => relButton(n, types[n.type] + " · " + common(a, n).length + " 集"))
      .join("");
    const list = eps
      .slice(0, batch)
      .map(
        (y) =>
          '<div class="rel"><b>' +
          y +
          '</b><a href="' +
          reading(y) +
          '">' +
          esc(details(y).title) +
          '</a><button class="jump" data-year="' +
          y +
          '">图谱</button></div>',
      )
      .join("");
    side.classList.toggle("open", open);
    const pages = Math.ceil(activeList.length / (W < 590 || H < 365 ? 6 : 10)),
      pagination = pages > 1;
    side.innerHTML =
      '<div class="dossier"><div class="cap"><span>节点档案</span><button class="sideAll" data-do="all">' +
      (expanded ? "返回全局" : "全图概览") +
      '</button><button id="pull" data-do="pull" aria-expanded="' + open + '">' +
      (open ? "收起" : "看详情") +
      ico(open ? "close" : "next") +
      '</button></div><div class="ident">' +
      (a.face >= 0
        ? '<img class="face" src="' + art(a.face) + '" alt="人物示意画像">'
        : '<div class="face">' + ico(a.type) + "</div>") +
      '<div><h2 class="' +
      (a.name.length > 6 ? "long" : "") +
      '">' +
      esc(label(a)) +
      '</h2><div class="sub"><b>' +
      types[a.type] +
      "</b> · " +
      (a.type === "episode"
        ? "第 " + details(+a.name).episodeNo + " 集"
        : "出现于 " + a.years.length + " 集") +
      '</div></div></div></div><div class="content"><p class="desc">' +
      esc(summary) +
      "</p>" +
      (a.type === "episode"
        ? '<div class="trail"><a class="source" href="' +
          reading(+a.name) +
          '">阅读本集</a><a href="' +
          archive(+a.name) +
          '">单集图谱</a></div>'
        : "") +
      '<div class="trail"><button class="expand" data-do="' +
      (!expanded ? "expand" : pagination ? "page" : "all") +
      '">' +
      ico("expand") +
      (!expanded ? "展开关联" : pagination ? "换一组 " + (part + 1) + "/" + pages : "返回全局") +
      '</button><button data-do="copy">' +
      ico("bookmark") +
      "复制链接</button></div>" +
      proof(a, previous) +
      '<div class="tabbar"><button data-do="relations" class="' +
      (tab === "relations" ? "active" : "") +
      '">关联节点<small>' +
      related(a).length +
      '</small></button><button data-do="episodes" class="' +
      (tab === "episodes" ? "active" : "") +
      '">' +
      (a.type === "episode" ? "本集与对读" : "相关篇章") +
      "<small>" +
      eps.length +
      "</small></button></div>" +
      (tab === "relations"
        ? '<div class="row">按同集线索探索<select aria-label="关联类型" id="subtype">' +
          Object.entries({ all: "全部类型", ...types })
            .filter(([k]) => k !== "episode")
            .map(
              ([k, s]) =>
                '<option value="' + k + '" ' + (category === k ? "selected" : "") + ">" + s + "</option>",
            )
            .join("") +
          "</select></div>" +
          adjacent
        : list) +
      (count > batch
        ? '<button class="more" data-do="more">查看更多（余 ' + (count - batch) + " 条）</button>"
        : count
          ? ""
          : '<p class="muted">没有这个类型的关联。</p>') +
      '<p class="muted">同集出现仅作对读线索。画像为 AI 示意。</p></div>';
    if ($("#subtype"))
      $("#subtype").onchange = (ev) => {
        category = ev.target.value;
        batch = 12;
        dossier();
      };
  }

  const tip = $("#tip"),
    matches = $("#matches"),
    input = $("#query");
  function sync() {
    const hash = modeURL();
    try {
      history.replaceState(null, "", hash);
    } catch {}
  }
  function snapshot() {
    trail.push({
      mode,
      year,
      focus,
      currentStep,
      selected,
      expanded,
      part,
      previous,
      filter,
      moved,
      width: W,
      height: H,
      scale,
      tx,
      ty,
    });
    if (trail.length > 80) trail.shift();
  }
  function resetPanel() {
    tab = "relations";
    batch = 12;
    category = "all";
    tip.hidden = true;
    matches.hidden = true;
    input.value = "";
    side.scrollTop = 0;
  }
  let navigation = 0;
  function nextNavigation() {
    stage.removeAttribute("aria-busy");
    $("#atlas-retry").hidden = true;
    return ++navigation;
  }
  function selectNode(a, relatedLink = false) {
    if (!a) return;
    nextNavigation();
    if (mode === "all" && expanded && selected === a) {
      dossier(true);
      return;
    }
    snapshot();
    previous =
      mode === "all" && (relatedLink || (expanded && pool.some((n) => n.i === a.i))) ? selected : null;
    mode = "all";
    if (!a.years.includes(year)) {
      year = a.years[a.years.length - 1];
      focus = "";
      currentStep = 0;
    }
    if (a.type !== "theme" && a.type !== "episode") focus = a.key;
    selected = a;
    expanded = true;
    part = 0;
    filter = "all";
    moved = new Map();
    resetPanel();
    layout();
    dossier(false);
    sync();
  }
  function overview(clear = true) {
    nextNavigation();
    mode = "all";
    expanded = false;
    filter = "all";
    selected = home;
    previous = null;
    part = 0;
    moved = new Map();
    if (clear) trail = [];
    resetPanel();
    layout();
    dossier(false);
    sync();
  }
  function undo() {
    nextNavigation();
    const s = trail.pop();
    if (!s) return;
    ({ mode, year, focus, currentStep, selected, expanded, part, previous, filter, moved, scale, tx, ty } =
      s);
    resetPanel();
    // A snapshot uses the original stage's pixel coordinates. A phone may
    // have rotated since then, changing both the camera and the node layout.
    const resized = s.width !== stage.clientWidth || s.height !== stage.clientHeight;
    if (resized) moved = new Map();
    layout(resized);
    dossier(false);
    sync();
  }
  function page() {
    part++;
    moved = new Map();
    layout();
    dossier(false);
  }
  $("#filters").onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    filter = filter === b.dataset.kind ? "all" : b.dataset.kind;
    part = 0;
    if (expanded) moved = new Map();
    layout(expanded);
    dossier(false);
  };
  side.onclick = async (e) => {
    const el = e.target.closest("button");
    if (!el) {
      if (compact() && !side.classList.contains("open") && !e.target.closest("a,select")) dossier(true);
      return;
    }
    if (extraClick(el)) return;
    if (el.dataset.pick) {
      selectNode(N[+el.dataset.pick], true);
      return;
    }
    const op = el.dataset.do;
    if (op === "pull") {
      const restore = el === document.activeElement;
      dossier(!side.classList.contains("open"));
      side.scrollTop = 0;
      if (restore) $("#pull").focus({ preventScroll: true });
    }
    if (op === "episode") switchView("local");
    if (op === "expand") selectNode(selected);
    if (op === "all") overview();
    if (op === "page") page();
    if (op === "more") {
      batch += 24;
      dossier();
    }
    if (op === "relations" || op === "episodes") {
      tab = op;
      batch = 12;
      dossier();
    }
    if (op === "copy") {
      const url =
        location.href.split("#")[0] +
        (mode === "all" && !expanded ? "#" + encodeURIComponent(selected.key) + "/" + year : modeURL());
      try {
        await navigator.clipboard.writeText(url);
        el.textContent = "已复制";
        setTimeout(() => {
          el.innerHTML = ico("bookmark") + "复制链接";
        }, 1500);
      } catch {
        const field = document.createElement("input");
        field.value = url;
        field.style = "width:100%;color:#433c2c";
        el.replaceWith(field);
        field.select();
      }
    }
  };
  const searchNodes = createAtlasSearch(N);
  function search() {
    if (!input.value.trim()) {
      matches.hidden = true;
      return;
    }
    const results = searchNodes(input.value);
    matches.innerHTML =
      results
        .map(
          (n) =>
            '<button data-pick="' +
            n.i +
            '"><small style="color:' +
            n.c +
            '">' +
            types[n.type] +
            "</small>" +
            esc(label(n) + (n.type === "episode" ? " · " + n.summary : "")) +
            "</button>",
        )
        .join("") || "<p>没有匹配项，试试「苏东坡」。</p>";
    matches.hidden = false;
    matches.scrollTop = 0;
  }
  input.oninput = search;
  input.onfocus = search;
  matches.onclick = (e) => {
    const b = e.target.closest("button");
    if (b) {
      matches.hidden = true;
      input.value = "";
      selectNode(N[+b.dataset.pick]);
    }
  };
  input.onkeydown = (e) => {
    if (e.isComposing) return;
    if (e.key === "Escape") {
      e.stopPropagation();
      input.blur();
      matches.hidden = true;
    }
    if (matches.hidden || !input.value.trim()) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      matches.querySelector("button")?.focus();
    }
    if (e.key === "Enter") {
      matches.querySelector("button")?.click();
      input.blur();
    }
  };
  matches.onkeydown = (e) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      input.focus();
      matches.hidden = true;
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      (e.key === "ArrowDown"
        ? e.target.nextElementSibling
        : e.target.previousElementSibling || input
      )?.focus();
    }
  };
  document.addEventListener("pointerdown", (e) => {
    if (!e.target.closest(".search")) matches.hidden = true;
    if (!e.target.closest("aside") && side.classList.contains("open")) dossier(false);
  });
  function magnify(f, p = origin()) {
    const q = pt(p);
    scale = limit(scale * f, view * 0.38, view * (expanded ? 5 : 24));
    tx = p.x - q.x * scale;
    ty = p.y - q.y * scale;
    tip.hidden = true;
    redraw();
  }
  function fit() {
    if (mode !== "all") {
      moved = new Map();
      layout();
      return;
    }
    const pts = pool.filter((n) => expanded || filter === "all" || n.type === filter).map(position);
    if (!pts.length) return;
    const xs = pts.map((p) => p.x),
      ys = pts.map((p) => p.y);
    const a = Math.min(...xs),
      b = Math.max(...xs),
      c = Math.min(...ys),
      d = Math.max(...ys);
    scale = limit(Math.min((W - 110) / Math.max(1, b - a), (H - 120) / Math.max(1, d - c)), 0.01, 3 * view);
    tx = W / 2 - ((a + b) * scale) / 2;
    ty = H / 2 - ((c + d) * scale) / 2 - 8;
    draw();
  }
  $("#all").onclick = () => switchView("all");
  $("#back").onclick = undo;
  $("#fit").onclick = fit;
  $("#zoom").onclick = () => layout();
  $("#minus").onclick = () => magnify(1 / 1.33);
  $("#plus").onclick = () => magnify(1.33);
  $("#full").onclick = () => {
    document.body.classList.toggle("immersive");
    layout();
  };
  $("#help").onclick = () => $("#manual").showModal();
  $("#close").onclick = () => $("#manual").close();
  function local(e) {
    const r = svg.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  svg.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const amount = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
      magnify(Math.exp(-limit(amount, -180, 180) * (e.ctrlKey ? 0.012 : 0.0022)), local(e));
    },
    { passive: false },
  );
  const pointers = new Map();
  let gesture = null;
  function pinch() {
    const [a, b] = pointers.values();
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
  }
  svg.onpointerdown = (e) => {
    if (e.button !== 0) return;
    tip.hidden = true;
    const p = local(e);
    pointers.set(e.pointerId, p);
    svg.setPointerCapture(e.pointerId);
    if (pointers.size > 1) {
      gesture = { pinch: pinch(), drag: true };
      return;
    }
    const n = cardAt(e.target) ?? hit(p),
      q = pt(p);
    gesture = {
      p,
      n,
      tx,
      ty,
      dx: n && n.edge == null ? position(n).x - q.x : 0,
      dy: n && n.edge == null ? position(n).y - q.y : 0,
      drag: false,
    };
  };
  svg.onpointermove = (e) => {
    const p = local(e);
    if (!pointers.has(e.pointerId) || !gesture) {
      if (e.pointerType === "touch") return;
      const a = cardAt(e.target) ?? hit(p);
      svg.style.cursor = a ? "pointer" : "grab";
      tip.hidden = !a;
      if (a) {
        tip.textContent =
          mode !== "all"
            ? a.name
            : types[a.type] +
              " · " +
              label(a) +
              (a.type === "episode" ? " " + a.summary : " · " + a.years.length + " 集");
        tip.style.left = Math.max(2, Math.min(W - tip.offsetWidth - 4, p.x + 12)) + "px";
        tip.style.top = Math.max(2, p.y - tip.offsetHeight - 12) + "px";
      }
      return;
    }
    pointers.set(e.pointerId, p);
    const g = gesture;
    if (pointers.size > 1) {
      const mid = pinch();
      magnify(mid.d / g.pinch.d, g.pinch);
      tx += mid.x - g.pinch.x;
      ty += mid.y - g.pinch.y;
      g.pinch = mid;
      return;
    }
    const dx = p.x - g.p.x,
      dy = p.y - g.p.y;
    if (!g.drag && Math.hypot(dx, dy) < (e.pointerType === "touch" ? 8 : 5)) return;
    g.drag = true;
    svg.style.cursor = "grabbing";
    if (g.n && g.n.edge == null) {
      const q = pt(p);
      moved.set(moveKey(g.n), { x: q.x + g.dx, y: q.y + g.dy });
    } else {
      tx = g.tx + dx;
      ty = g.ty + dy;
    }
    redraw(Boolean(g.n && g.n.edge == null));
  };
  function release(e) {
    if (!pointers.delete(e.pointerId)) return;
    if (pointers.size === 1) {
      gesture = { p: [...pointers.values()][0], drag: true, tx, ty };
      return;
    }
    if (pointers.size) return;
    const g = gesture;
    gesture = null;
    svg.style.cursor = "grab";
    if (g && !g.drag && g.n && e.type === "pointerup") detailPick(g.n);
  }
  svg.onpointerup = release;
  svg.onpointercancel = release;
  svg.onlostpointercapture = release;
  svg.onpointerleave = () => {
    tip.hidden = true;
  };
  document.addEventListener("keydown", (e) => {
    if ($("#manual").open || e.target.matches("input,select,textarea")) return;
    if (e.key === "Escape") {
      matches.hidden = true;
      document.body.classList.remove("immersive");
      if (side.classList.contains("open")) {
        const restore = side.contains(document.activeElement);
        dossier(false);
        if (restore) $("#pull").focus({ preventScroll: true });
      }
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "/") {
      e.preventDefault();
      if (compact() && side.classList.contains("open")) dossier(false);
      input.focus();
    }
    if (e.key === "+" || e.key === "=") magnify(1.3);
    if (e.key === "-") magnify(1 / 1.3);
    if (e.target.closest("#universe")) {
      const k = e.key;
      if (k.startsWith("Arrow")) {
        e.preventDefault();
        tx += k === "ArrowRight" ? -45 : k === "ArrowLeft" ? 45 : 0;
        ty += k === "ArrowDown" ? -45 : k === "ArrowUp" ? 45 : 0;
        redraw();
      }
      if (k === "Enter" || k === " ") {
        e.preventDefault();
        if (mode === "all") selectNode(N[Number(e.target.closest("[data-idx]")?.dataset.idx)] || selected);
        else {
          const item = cardAt(e.target);
          if (item) detailPick(item);
        }
      }
    }
  });
  // The three views share the same pan, zoom, keyboard, source and selection controls.
  let mode = "all",
    year = 1115,
    focus = "",
    currentStep = 0,
    items = [],
    wires = [],
    localMembers = [],
    edgeHit = [],
    sectionW,
    sectionH;
  const which = $("#year"),
    board = $(".board");
  which.innerHTML = episodes
    .slice()
    .reverse()
    .map((d) => '<option value="' + d.year + '">' + d.year + " 年　" + esc(d.title) + "</option>")
    .join("");
  const views = { all: "全局图谱", local: "单集图谱", argument: "论证图谱" };
  const cGold = "#f1ce88",
    cJade = "#8edfc8",
    cRose = "#f7a488";
  const localURL = (k = focus) => "#local/" + year + (k ? "/" + encodeURIComponent(k) : "");
  const modeURL = () =>
    mode === "local"
      ? localURL()
      : mode === "argument"
        ? "#argument/" + year + "/" + currentStep
        : expanded
          ? "#" + encodeURIComponent(selected.key) + "/" + year
          : "#all/" + year;
  function bar() {
    board.dataset.view = mode;
    document
      .querySelectorAll("[data-mode]")
      .forEach((b) => b.setAttribute("aria-pressed", b.dataset.mode === mode));
    which.value = year;
    $("#older").disabled = year === firstYear;
    $("#newer").disabled = year === lastYear;
    document.title = views[mode] + " · " + year + " 年 · 文明之旅";
    $(".hint").textContent =
      mode === "all"
        ? "拖动节点或画布　·　滚轮缩放　·　点击展开"
        : mode === "local"
          ? "点击节点或关系读解说　·　拖动和缩放"
          : "点击步骤查看论据　·　拖动和缩放";
    $("#back").disabled = !trail.length;
  }
  function memberList(y) {
    return [...episode(y).adj].filter((n) => n.type !== "episode" && n.type !== "theme");
  }
  const curated = {
    1115: {
      names: [
        "完颜阿骨打",
        "金朝建国",
        "护步达冈之战",
        "天祚帝",
        "辽朝灭亡",
        "宁江州之战",
        "宁江州",
        "基本团体",
        "猛安谋克",
      ],
      edges: [
        [0, 1, "建国称金", 0, "1115 年，完颜阿骨打建立金朝。此后短短十二年间，辽和北宋相继灭亡。"],
        [
          0,
          2,
          "集中兵力",
          3,
          "节目把护步达冈之战作为观察局部动员的例子。比较交战双方时，关键在于能否在具体地点集中力量。",
        ],
        [
          2,
          3,
          "重创中军",
          3,
          "护步达冈之败打击了天祚帝赖以维持统治的核心骑兵。下一集继续讨论这场战败对辽朝的影响。",
          1116,
        ],
        [
          3,
          4,
          "被俘亡国",
          6,
          "1125 年天祚帝被俘，辽朝灭亡。节目以此为终点，回看军力、中枢与政治忠诚如何相继失效。",
          1116,
        ],
        [
          2,
          4,
          "冲击与瓦解",
          4,
          "一次战败并不足以解释亡国。下一集讨论的是，军事上的冲击如何波及各地赖以协作的政治中枢。",
          1116,
        ],
        [0, 5, "率军攻取", 3, "从宁江州到护步达冈，节目追问所谓“以少胜多”是否忽略了局部战场的兵力对比。"],
        [5, 6, "战场所在", 3, "把整个政权的账面兵力，换成在宁江州一地实际能投入的兵力，胜负的解释就会变化。"],
        [
          8,
          7,
          "日常协作",
          5,
          "节目用“基本团体”解释猛安谋克的作用。日常生活中彼此熟悉的人，在压力下也较容易继续协作。",
        ],
        [8, 0, "组织基础", 5, "节目从基层组织理解金军的动员能力。猛安谋克把生活共同体与作战共同体联系起来。"],
        [
          7,
          5,
          "韧性视角",
          4,
          "这条线是节目的解释视角。熟人之间的信任可能帮助队伍在混战中保持阵型，单靠人数难以说明这一点。",
        ],
      ],
    },
    1114: {
      names: ["开封", "北宋沿袭开封为都", "禁军", "祖宗之法", "坊市制", "夜市", "瓦子", "洛阳", "水运"],
      edges: [
        [0, 1, "定都", 2],
        [0, 2, "集中驻防", 3],
        [2, 3, "防范割据", 2],
        [2, 4, "需求与市场", 3],
        [4, 5, "限制松动", 4],
        [5, 6, "都市服务", 4],
        [0, 5, "夜间交易", 4],
        [8, 7, "交通对比", 2],
        [8, 0, "物资输入", 3],
        [1, 2, "军政集聚", 2],
      ],
    },
    1116: {
      names: [
        "天祚帝",
        "大辽",
        "护步达冈之战",
        "护步达冈",
        "辽朝灭亡",
        "东京陷落",
        "东京辽阳",
        "四时捺钵",
        "斡鲁朵制",
      ],
      edges: [
        [0, 1, "统治中枢", 2],
        [0, 2, "中军受创", 3],
        [2, 3, "战场所在", 3],
        [2, 4, "败局扩大", 4],
        [0, 5, "失去东京", 0],
        [5, 6, "所在地区", 0],
        [8, 7, "支撑巡行", 2],
        [8, 0, "核心武力", 3],
        [1, 2, "军事冲击", 3],
        [5, 4, "崩解过程", 5],
      ],
    },
    1069: {
      names: [
        "王安石",
        "宋神宗",
        "延和殿财政争论",
        "司马光",
        "延和殿",
        "青苗法",
        "青苗法推行",
        "提举常平司",
        "制置三司条例司",
      ],
      edges: [
        [0, 1, "受命变法", 1],
        [0, 2, "主张理财", 2],
        [2, 3, "财政分歧", 2],
        [2, 4, "议事地点", 2],
        [0, 5, "理财主张", 3],
        [5, 6, "地方实践", 4],
        [8, 7, "中央与地方", 1],
        [8, 0, "改革机构", 1],
        [7, 6, "执行环节", 4],
      ],
    },
    1079: {
      names: ["苏轼", "宋神宗", "乌台诗案", "御史台", "黄州", "雕版印刷", "杭州", "湖州", "苏辙"],
      edges: [
        [0, 1, "诗文批评", 2],
        [0, 2, "因诗获罪", 1],
        [2, 3, "案件审讯", 1],
        [2, 4, "贬谪去向", 1],
        [0, 5, "诗集流传", 3],
        [5, 6, "印刷市场", 3],
        [8, 0, "兄弟", 1],
        [7, 0, "任所", 1],
      ],
    },
  };
  function evidenceSteps(n) {
    if (n.type === "episode") return [];
    return details(year)
      .argumentSteps.map((s, i) => (s.detail.includes(n.name) || s.label.includes(n.name) ? i + 1 : 0))
      .filter(Boolean);
  }
  function buildLocal() {
    localMembers = memberList(year);
    const e = details(year),
      manual = curated[year],
      get = (name) => localMembers.find((n) => n.name === name);
    const members = manual?.names.map(get);
    if (manual && members.every(Boolean)) {
      items = members.slice();
      wires = manual.edges.map(([a, b, text, step, why, target]) => ({
        a,
        b,
        text,
        step,
        why: why || stepText(step),
        target,
      }));
    } else {
      const groups = ["person", "event", "institution", "place"].map((type) =>
        localMembers.filter((n) => n.type === type).sort((a, b) => score(b) - score(a)),
      );
      function score(n) {
        return (
          Number(e.title.includes(n.name)) * 10 +
          Number(e.thesis.includes(n.name)) * 4 +
          evidenceSteps(n).length * 2 +
          Number(n.face >= 0)
        );
      }
      items = [episode(year)];
      wires = [];
      for (let i = 0; i < 4; i++) {
        const [a, b] = groups[i];
        if (!a) continue;
        const k = items.push(a) - 1;
        const step = evidenceSteps(a)[0] || 0;
        wires.push({
          a: 0,
          b: k,
          text: ["人物", "事件", "制度", "地点"][i],
          step,
          why: step ? stepText(step) : e.chinaContext,
        });
        if (b) {
          const both = evidenceSteps(a).find((t) => evidenceSteps(b).includes(t));
          wires.push({
            a: k,
            b: items.push(b) - 1,
            text: both ? "同段提及" : "同集提及",
            step: both || 0,
            why: both
              ? stepText(both)
              : "这两个条目都出现在本集的" + types[a.type] + "索引中。连线仅供对照，不能据此推断直接关系。",
          });
        }
      }
      for (const [a, b] of [
        [1, 3],
        [3, 5],
        [5, 7],
        [7, 1],
      ]) {
        if (!items[a] || !items[b]) continue;
        const step = evidenceSteps(items[a]).find((t) => evidenceSteps(items[b]).includes(t));
        if (step) wires.push({ a, b, text: "第 " + step + " 段", step, why: stepText(step) });
      }
    }
    const extra = localMembers.find((n) => n.key === (focus.split("|")[1] || focus));
    if (extra && !items.includes(extra)) {
      const k = items.push(extra) - 1;
      const step = evidenceSteps(extra)[0] || 0;
      wires.push({
        a: 0,
        b: k,
        text: "同集提及",
        step,
        why: step ? stepText(step) : e.chinaContext,
        extra: extra.key,
      });
    }
    if (!items.some((n) => n.key === focus) && !focusedEdge()) focus = "";
  }
  function edgeKey(i) {
    return "edge:" + i + (wires[i]?.extra ? "|" + wires[i].extra : "");
  }
  function focusedEdge() {
    return focus.startsWith("edge:") ? wires[Number(focus.slice(5).split("|")[0])] : null;
  }
  const stepText = (k) =>
    k === 0
      ? details(year).coreQuestion
      : k === 6
        ? details(year).thesis
        : details(year).argumentSteps[k - 1].detail;
  const stepTitle = (k) =>
    k === 0 ? "核心问题" : k === 6 ? "节目结论" : details(year).argumentSteps[k - 1].label;
  const stepCode = (k) => (k === 0 ? "问" : k === 6 ? "论" : "0" + k);
  function localCoordinates(narrow) {
    const coords = narrow
      ? [
          [205, 321],
          [147, 48],
          [329, 206],
          [333, 49],
          [336, 415],
          [210, 512],
          [60, 611],
          [50, 417],
          [49, 186],
          [328, 614],
        ]
      : [
          [469, 234],
          [454, 55],
          [727, 222],
          [876, 67],
          [892, 438],
          [515, 451],
          [260, 474],
          [93, 356],
          [186, 133],
          [696, 501],
        ];
    const generic = narrow
      ? [
          [200, 320],
          [102, 197],
          [84, 54],
          [298, 197],
          [318, 54],
          [305, 443],
          [316, 595],
          [97, 443],
          [84, 595],
          [200, 590],
        ]
      : [
          [500, 255],
          [298, 146],
          [87, 56],
          [702, 146],
          [911, 56],
          [702, 379],
          [910, 480],
          [298, 379],
          [87, 480],
          [500, 482],
        ];
    if (!curated[year]) return generic;
    if (narrow && year === 1115)
      return [
        [166, 321],
        [112, 49],
        [270, 175],
        [333, 42],
        [314, 405],
        [206, 508],
        [53, 618],
        [48, 431],
        [48, 169],
        [325, 615],
      ];
    return coords;
  }
  function detailLayout(reset = true) {
    const narrow = (W < 610 && H >= W) || H > W * 1.1;
    if (sectionW && sectionW < 600 !== narrow) moved = new Map();
    const logic = mode === "argument";
    const coords = logic
      ? narrow
        ? Array.from({ length: 7 }, (_, i) => [190, 51 + 95 * i])
        : [
            [500, 56],
            [178, 203],
            [500, 203],
            [822, 203],
            [822, 395],
            [500, 395],
            [178, 395],
          ]
      : localCoordinates(narrow);
    sectionW = narrow ? (logic ? 380 : 400) : 1000;
    sectionH = narrow ? (logic ? 672 : 685) : logic ? 500 : 550;
    if (logic) {
      items = Array.from({ length: 7 }, (_, k) => ({
        key: "step:" + k,
        name: stepTitle(k),
        type: "step",
        i: k,
      }));
      wires = items
        .slice(1)
        .map((_, k) => ({ a: k, b: k + 1, text: "接着读", step: k + 1, why: stepText(k + 1) }));
    } else buildLocal();
    pool = items.map((n, j) => ({
      source: n,
      i: j,
      x: coords[j][0],
      y: coords[j][1],
      name: label(n),
      type: n.type,
    }));
    view = Math.min(W / sectionW, H / sectionH);
    if (reset) {
      scale = view;
      tx = (W - sectionW * scale) / 2;
      ty = (H - sectionH * scale) / 2;
    }
    $("#stats").textContent = logic
      ? "问题 · 5 段论证 · 结论"
      : localMembers.length + " 个条目 · " + wires.length + " 条精选关系";
    $("#filters").innerHTML = logic
      ? "<span>沿箭头读节目论证，点击步骤查看依据</span>"
      : Object.keys(types)
          .slice(0, 4)
          .map((t) => "<span>" + dot({ c: colors[t] }) + types[t] + "</span>")
          .join("") + "<span>点连线看依据</span>";
    bar();
    draw();
  }
  function detailDraw() {
    const logic = mode === "argument",
      narrow = sectionW < 600;
    const all = pool.map((n, j) => {
      const p = position(n);
      return { x: p.x, y: p.y, r: j ? 26 : 41, n };
    });
    const center = logic ? null : focusedEdge();
    const shapes = [],
      tags = [],
      bodies = [];
    const font = (str, x, y, size, color = cGold, bold = 500) =>
      '<text x="' +
      x +
      '" y="' +
      y +
      '" text-anchor="middle" font-family="Noto Serif CJK SC,Songti SC,serif" font-weight="' +
      bold +
      '" font-size="' +
      size +
      '" fill="' +
      color +
      '">' +
      esc(str) +
      "</text>";
    const box = (x, y, w, h, fill, border, r = 8, sw = 1) =>
      '<rect x="' +
      x +
      '" y="' +
      y +
      '" width="' +
      w +
      '" height="' +
      h +
      '" rx="' +
      r +
      '" fill="' +
      fill +
      '" stroke="' +
      border +
      '" stroke-width="' +
      sw +
      '"/>';
    const point = (p) => ({ x: tx + p.x * scale, y: ty + p.y * scale });
    const addHit = (n, p, w, h) => {
      const a = point(p);
      placedLabels.push({ ...a, w: w * scale, h: h * scale, n });
    };
    screen = [];
    placedLabels = [];
    edgeHit = [];
    const arrow = (x, y, angle, c) =>
      '<path transform="translate(' +
      x +
      " " +
      y +
      ") rotate(" +
      angle +
      ')" d="M-10 -5L0 0L-10 5Z" fill="' +
      c +
      '"/>';
    const keybox = (k) => (narrow ? [336, 70] : k === 0 ? [650, 80] : [266, 118]);
    for (const [i, w] of wires.entries()) {
      const a = all[w.a],
        b = all[w.b];
      const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      if (logic) {
        const glow = w.b <= currentStep,
          c = glow ? cGold : "#8dada0";
        const [aw, ah] = keybox(w.a),
          [bw, bh] = keybox(w.b);
        const vertical = narrow || i === 0 || i === 3;
        const sign = vertical ? Math.sign(b.y - a.y) || 1 : Math.sign(b.x - a.x) || 1;
        const x1 = a.x + (vertical ? 0 : (sign * aw) / 2),
          x2 = b.x - (vertical ? 0 : sign * (bw / 2 + 3)),
          y1 = a.y + (vertical ? (sign * ah) / 2 : 0),
          y2 = b.y - (vertical ? sign * (bh / 2 + 3) : 0);
        const d =
          "M" +
          x1 +
          " " +
          y1 +
          (vertical ? " V" + middle.y + " H" + x2 : " H" + middle.x + " V" + y2) +
          " L" +
          x2 +
          " " +
          y2;
        shapes.push(path(d, c, 0.89, 2.3) + arrow(x2, y2, vertical ? sign * 90 : sign === 1 ? 0 : 180, c));
        edgeHit.push({
          a: point({ x: x1, y: y1 }),
          b: point({ x: x2, y: y2 }),
          n: { edge: i, name: "下一步" },
        });
      } else {
        const adjacent = center
          ? w === center
          : [w.a, w.b].some((k) => items[k].key === (focus || items[0].key));
        const col = adjacent ? cGold : "#a2bbb0";
        const bend = narrow && year === 1115 && i === 3;
        const midX = bend ? Math.min(356, middle.x + 39) : middle.x;
        const d = bend ? "Q" + (2 * midX - middle.x) + " " + middle.y + " " : "L";
        shapes.push(
          path(
            "M" + a.x + " " + a.y + d + b.x + " " + b.y,
            col,
            adjacent ? 0.94 : 0.65,
            adjacent ? 2 : 1.4,
            /同集|同段|视角|第 /.test(w.text) ? "6 5" : "",
          ),
        );
        const marker = scale < 0.64 && center !== w;
        const typeSize = Math.min(24, Math.max(narrow ? 14 : 15, Math.ceil(10 / scale)));
        const width = marker ? 24 : w.text.length * typeSize + 20;
        const target = { edge: i, name: w.text };
        const m = { x: midX, y: middle.y };
        if (Math.abs(a.x - b.x) < 110) m.y += 8;
        if (narrow && year === 1115 && i === 4) m.x -= 14;
        if (narrow && year === 1115 && i === 1) m.y += 10;
        if (narrow && year === 1115 && i === 6) m.y += 12;
        if (narrow && year !== 1115 && curated[year] && w.a === 5 && w.b === 6) m.y += 11;
        m.x = limit(m.x, width / 2 + 5, sectionW - width / 2 - 5);
        addHit(target, m, Math.max(width, 22 / scale), Math.max(33, 22 / scale)); // Touch target around the marker.
        if (bend)
          edgeHit.push({ a: point(a), b: point(m), n: target }, { a: point(m), b: point(b), n: target });
        else edgeHit.push({ a: point(a), b: point(b), n: target });
        tags.push(
          '<g data-card="r' +
            i +
            '" tabindex="0" role="button" aria-label="' +
            esc(label(items[w.a]) + " · " + w.text + " · " + label(items[w.b])) +
            '" transform="translate(' +
            m.x +
            " " +
            m.y +
            ')">' +
            (marker
              ? circle(11, "#102827", 1, adjacent ? cGold : "#85ada1") +
                circle(4, adjacent ? cGold : "#85ada1")
              : box(
                  -width / 2, -14, width, 28,
                  center === w ? "#72532c" : "#132928",
                  adjacent ? "#bc9354" : "#527166", 14,
                ) + font(w.text, 0, typeSize * 0.35, typeSize, adjacent ? "#ffe1a0" : "#d4e0cd")) +
            "</g>",
        );
      }
    }
    for (const [i, p] of all.entries()) {
      const n = items[i],
        x = p.x,
        y = p.y;
      let html = "";
      if (logic) {
        const active = i === currentStep,
          c = i === 0 ? cGold : i === 6 ? cRose : cJade;
        const [bw, bh] = keybox(i);
        html = box(
          -bw / 2,
          -bh / 2,
          bw,
          bh,
          active ? "#304940" : i === 6 ? "#362c26" : "#142e2c",
          active ? c : "#65796a",
          10,
          active ? 2.5 : 1.2,
        );
        if (active) html += box(-bw / 2 - 5, -bh / 2 - 5, bw + 10, bh + 10, "none", "#9eab85", 14, 0.9);
        const code = stepCode(i);
        const prompts = [
          "金朝崛起为什么这么快？",
          "十二年改变辽宋格局",
          "只靠对手衰弱就够吗？",
          "谁能在战场集中力量？",
          "一处溃散为何波及全军？",
          "熟人如何成为作战伙伴？",
          "组织凝聚力让局部优势延续",
        ];
        const title =
          i === 0 ? details(year).title : i === 6 && year === 1115 ? "多重因素共同作用" : stepTitle(i);
        const sub = year === 1115 ? prompts[i] : stepText(i);
        const short = (s, n) => (s.length <= n ? s : s.slice(0, n - 1) + "…");
        if (scale < 0.75) {
          // A short viewport leaves too little room for multi-line excerpts.
          // Reserve the card for the step and title. Its content is in the dossier.
          const size = Math.min(31, Math.ceil(13 / scale));
          if (narrow) {
            html += font(code, -136, 7, size, c, 700) +
              font(short(title, Math.floor(258 / size)), 19, 7, size, "#fff1d2", 700);
          } else {
            const heading = i === 0 ? "问 · " : i === 6 ? "论" : "第 " + code + " 步";
            if (i) html += font(heading, 0, -10, size * 0.85, c, 600);
            const text = (i ? "" : heading) + title;
            html += font(short(text, Math.floor((bw - 18) / size)), 0, i ? 30 : 9, size, "#fff1d2", 700);
          }
        } else if (narrow) {
          html +=
            '<g transform="translate(-136 0)">' +
            circle(19, "#122320", 1, c) +
            font(code, 0, 6, 16, c, 600) +
            "</g>" +
            font(short(title, 14), 17, i && year === 1115 ? -6 : 6, 18, "#f9eed6", 700) +
            (i && year === 1115 ? font(sub, 17, 19, 15, "#d4d8c7") : "");
        } else if (i === 0) {
          html += font("核心问题", 0, -10, 15, c) + font(short(title, 24), 0, 21, 23, "#fff1d2", 700);
        } else {
          html +=
            font(i === 6 ? "节目观点" : "第 " + code + " 步", 0, -30, 15, c) +
            font(short(title, 12), 0, 3, 19, "#fff0d2", 700) +
            font(short(sub, 15), 0, 34, 15, "#d4d8c7");
        }
        addHit(p.n, p, bw, bh);
      } else {
        const isActive = center ? i === center.a || i === center.b : n.key === (focus || items[0].key);
        const r = (narrow ? 0.82 : 1) * (i === 0 ? 43 : n.face >= 0 ? 33 : 25);
        html = emblem(n, r, isActive);
        const title = label(n),
          size = Math.min(35, Math.max(narrow ? 16 : i === 0 ? 22 : 18, Math.ceil(12 / scale))),
          cap = Math.min(narrow ? 7 : 10, Math.floor((narrow ? 152 : 207) / size));
        const name = title.length > cap ? title.slice(0, cap - 1) + "…" : title;
        const dx = limit(x, (name.length * size) / 2 + 6, sectionW - (name.length * size) / 2 - 6) - x;
        const dy = Math.min(sectionH - y - size * 0.35, r + Math.max(isActive ? 31 : 25, size));
        html += txt(name, dx, dy, size, isActive ? "#ffe0a0" : n.c, 700);
        addHit(p.n, { x: x + dx, y: y + dy - size * 0.35 }, size * name.length + 6, Math.max(27, size + 4));
        screen.push({ ...point(p), n: p.n, r: r * scale + 1, big: true });
      }
      bodies.push(
        '<g role="button" tabindex="0" data-card="n' +
          i +
          '" aria-description="' +
          esc(p.n.name) +
          '" transform="translate(' +
          x +
          " " +
          y +
          ')">' +
          html +
          "</g>",
      );
    }
    world.innerHTML =
      '<g transform="translate(' +
      tx +
      " " +
      ty +
      ") scale(" +
      scale +
      ')">' +
      shapes.join("") +
      tags.join("") +
      bodies.join("") +
      "</g>";
    // SVG buttons expose the words shown in the diagram to speech input.
    for (const card of world.querySelectorAll("[data-card^=n]")) {
      const words = [...card.querySelectorAll("text")].map((node) => node.textContent);
      card.setAttribute("aria-label", words.join(" "));
    }
  }
  function stepChip(k) {
    return (
      '<button class="lineBtn ' +
      (currentStep === k ? "current" : "") +
      '" data-step="' +
      k +
      '">' +
      stepCode(k) +
      "　" +
      esc(stepTitle(k)) +
      "</button>"
    );
  }
  function nodeChip(n) {
    return '<button class="inlineTag" data-local="' + n.i + '">' + dot(n) + esc(label(n)) + "</button>";
  }
  function inspectPanel(open = side.classList.contains("open")) {
    const e = details(year),
      logic = mode === "argument";
    const edge = focusedEdge();
    const n = byKey.get(focus) || items[0];
    const heading = logic ? stepTitle(currentStep) : edge ? edge.text : label(n);
    const caption = logic
      ? "论证图谱　·　" +
        (currentStep === 0 ? "提问" : currentStep === 6 ? "结论" : "第 " + currentStep + " / 5 步")
      : edge
        ? "关系依据"
        : types[n.type] + " · 单集图谱";
    // The default local view represents the whole episode. A year inside a
    // quote or the first illustrated person is not a selected argument step.
    const k = logic ? currentStep : edge ? edge.step : focus ? evidenceSteps(n)[0] || 0 : 0;
    const intro = logic
      ? stepText(k)
      : edge
        ? edge.why
        : n.summary && n.type !== "episode"
          ? n.summary
          : k
            ? stepText(k)
            : n === items[0]
              ? e.chinaContext
              : "本集收录的" + types[n.type] + "条目。" + e.coreQuestion;
    const icon = logic
      ? '<span class="stepCode">' + stepCode(k) + "</span>"
      : edge
        ? ico("expand")
        : ico(n.type);
    const badge =
      !logic && !edge && n.face >= 0
        ? '<img class="face" src="' + art(n.face) + '" alt="">'
        : '<div class="face">' + icon + "</div>";
    let content = "";
    if (logic) {
      const mentions = memberList(year).filter((v) => intro.includes(v.name));
      content =
        '<div class="pair"><button data-step="' +
        (k - 1) +
        '" ' +
        (!k ? "disabled" : "") +
        ">上一步</button><small>" +
        (k + 1) +
        ' / 7</small><button data-step="' +
        (k + 1) +
        '" ' +
        (k === 6 ? "disabled" : "") +
        ">下一步</button></div>";
      if (mentions.length)
        content += '<h3 class="eyebrow">在本集图谱中查看</h3>' + mentions.map(nodeChip).join("");
      content +=
        '<h3 class="eyebrow">完整论证</h3>' + Array.from({ length: 7 }, (_, j) => stepChip(j)).join("");
    } else {
      if (edge) content += "<div>" + [items[edge.a], items[edge.b]].map(nodeChip).join("") + "</div>";
      if (!edge) {
        const incident = wires
          .map((w, i) => ({ ...w, i }))
          .filter((w) => items[w.a] === n || items[w.b] === n);
        if (incident.length)
          content +=
            '<h3 class="eyebrow">沿连线看依据</h3>' +
            incident
              .map(
                (w) =>
                  '<button class="lineBtn" data-wire="' +
                  w.i +
                  '">' +
                  esc(w.text) +
                  "　·　" +
                  esc(label(items[w.a] === n ? items[w.b] : items[w.a])) +
                  "</button>",
              )
              .join("");
        const others = n.years.filter((y) => y !== year);
        if (others.length)
          content +=
            '<h3 class="eyebrow">跨集对读</h3>' +
            others
              .slice()
              .sort((a, b) => Math.abs(a - year) - Math.abs(b - year))
              .slice(0, 4)
              .map(
                (y) =>
                  '<button class="lineBtn" data-year="' +
                  y +
                  '">' +
                  y +
                  " · " +
                  esc(details(y).title) +
                  "</button>",
              )
              .join("");
      }
      content +=
        '<h3 class="eyebrow">本集全部条目 · ' +
        localMembers.length +
        "</h3>" +
        localMembers.map(nodeChip).join("");
    }
    const read = reading(year) + (k > 0 ? "/" + Math.min(4, k - 1) : "");
    const point = logic
      ? '<button class="solid" data-do="episode">看单集图谱</button>'
      : '<button class="solid" data-step="' +
        k +
        '">' +
        (k && k < 6 ? "看论证 · 第 " + k + " 步" : "看论证图谱") +
        "</button>";
    const further =
      edge && edge.target
        ? '<button data-year="' + edge.target + '">对读 ' + edge.target + " 年</button>"
        : !logic && !edge
          ? '<button data-global="' + n.i + '">全局展开</button>'
          : "";
    side.classList.toggle("open", open);
    side.innerHTML =
      '<div class="dossier"><div class="cap"><span>' +
      caption +
      '</span><button class="sideAll" data-do="copy">复制链接</button><button id="pull" data-do="pull" aria-expanded="' + open + '">' +
      (open ? "收起" : "看详情") +
      ico(open ? "close" : "next") +
      '</button></div><div class="ident">' +
      badge +
      '<div><h2 class="' +
      (heading.length > 5 ? "long" : "") +
      '">' +
      esc(heading) +
      '</h2><div class="sub">' +
      year +
      " 年 · 第 " +
      e.episodeNo +
      ' 集</div></div></div></div><div class="content">' +
      (edge
        ? '<p class="keytext">' + esc(label(items[edge.a])) + "　·　" + esc(label(items[edge.b])) + "</p>"
        : "") +
      '<p class="desc">' +
      esc(intro) +
      '</p><a class="sourceLink" href="' +
      officialLink(e.sourceUrls.officialCourse) +
      '" target="_blank" rel="noopener">核对节目原稿 ↗</a><div class="mapActions">' +
      point +
      further +
      '<a href="' +
      read +
      '">回到阅读</a></div>' +
      content +
      '<p class="muted">内容据节目笔记整理。图中年份为节目编年，人物画像为示意。</p></div>';
  }

  async function switchView(next, y = year, key, open = false, remember = true) {
    if (!details(y)) return;
    const token = nextNavigation();
    if (next !== "all" && !peekEpisode(y)) {
      stage.setAttribute("aria-busy", "true");
      which.value = y;
      try {
        await loadEpisode(y);
      } catch {
        if (token !== navigation) return;
        which.value = year;
        const retry = $("#atlas-retry");
        retry.hidden = false;
        retry.onclick = () => switchView(next, y, key, open, remember);
        return;
      } finally {
        if (token === navigation) stage.removeAttribute("aria-busy");
      }
      if (token !== navigation) return;
    }
    if (remember) snapshot();
    const retain = mode === next && year === y;
    if (year !== y) {
      focus = "";
      currentStep = 0;
    }
    mode = next;
    year = y;
    if (next === "all") {
      overview(false);
      return;
    }
    if (mode === "argument" && key != null) currentStep = limit(Number.parseInt(key, 10) || 0, 0, 6);
    if (mode === "local" && key != null) focus = key;
    if (!retain) moved = new Map();
    expanded = false;
    resetPanel();
    layout(!retain);
    dossier(open);
    sync();
  }
  function detailPick(n) {
    if (!n) return;
    if (mode === "all") {
      selectNode(n.source || n);
      return;
    }
    if (mode === "argument") {
      switchView(mode, year, n.edge != null ? n.edge + 1 : n.i, true);
      return;
    }
    switchView(mode, year, n.edge != null ? edgeKey(n.edge) : n.source.key, true);
  }
  function extraClick(el) {
    const d = el.dataset;
    if (d.step != null)
      switchView("argument", year, d.step, mode === "argument" && side.classList.contains("open"));
    else if (d.local != null) switchView("local", year, N[d.local]?.key || "");
    else if (d.wire != null) switchView("local", year, edgeKey(d.wire), true);
    else if (d.year != null) switchView("local", Number(d.year));
    else if (d.global != null) selectNode(N[d.global]);
    else return false;
    return true;
  }
  function changeYear(y) {
    switchView(mode === "all" ? "local" : mode, y, "");
  }
  $(".switch").onclick = (e) => {
    const t = e.target.closest("[data-mode]")?.dataset.mode;
    if (!t || (mode === t && !stage.hasAttribute("aria-busy"))) return;
    if (t === "argument" && mode === "local" && focus) {
      const node = byKey.get(focus);
      const step = focusedEdge()?.step ?? (node ? evidenceSteps(node)[0] : null);
      switchView(t, year, step);
    } else switchView(t);
  };
  which.onchange = () => changeYear(+which.value);
  $("#older").onclick = () => changeYear(+which.value - 1);
  $("#newer").onclick = () => changeYear(+which.value + 1);

  function start() {
    let key = [];
    try {
      key = location.hash.slice(1).split("/").map(decodeURIComponent);
    } catch {}
    const [v, y, k] = key;
    const valid = episode(+y) ? +y : 1115;
    if (v === "argument" || v === "local") {
      return switchView(v, valid, k || "", false, false);
    }
    year = valid;
    const n = byKey.get(v);
    if (n) selectNode(n);
    else overview();
  }
  addEventListener("hashchange", start);
  Promise.resolve(start()).then(() => {
    new ResizeObserver(() => {
      if (stage.clientWidth !== W || stage.clientHeight !== H) layout();
    }).observe(stage);
  });
})();
