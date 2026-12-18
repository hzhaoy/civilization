import { bindFilters } from "./filters.ts";
import { mountReview } from "./study.ts";
import { createShelf, shelfKey } from "./shelf.ts";
import { bindNoteEditor, downloadNotes } from "./notes.ts";
import { readStep, escapeHtml as esc, officialLink } from "./state.ts";
import { catalog as episodes, loadEpisode } from "../library.ts";
import jin from "../../assets/journey/jin.webp";
import scene0 from "../../assets/journey/scene0.webp";
import scene1 from "../../assets/journey/scene1.webp";
import scene2 from "../../assets/journey/scene2.webp";
import scene3 from "../../assets/journey/scene3.webp";
import thumb0 from "../../assets/journey/thumb0.webp";
import thumb1 from "../../assets/journey/thumb1.webp";
import thumb2 from "../../assets/journey/thumb2.webp";
import thumb3 from "../../assets/journey/thumb3.webp";
import thumbJin from "../../assets/journey/jin-compact.webp";
const firstYear = episodes[0].year,
  lastYear = episodes.at(-1).year;
const $ = (s) => document.querySelector(s),
  main = $("#main"),
  box = $("#dialog");
const icons = {
  search: '<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',
  bookmark: '<path d="M6 3h12a1 1 0 0 1 1 1v17l-7-5-7 5V4a1 1 0 0 1 1-1Z"/>',
  book: '<path d="M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1v14"/>',
  light: '<path d="M9 17c0-4-4-4-4-9a7 7 0 0 1 14 0c0 5-4 5-4 9ZM9 20h6m-5 3h4M12 17v-6m-2-2 2 2 2-2"/>',
  right: '<path d="m9 5 7 7-7 7"/>',
  left: '<path d="m15 5-7 7 7 7"/>',
  close: '<path d="m5 5 14 14M5 19 19 5"/>',
  graph:
    '<circle cx="12" cy="5" r="3"/><circle cx="5" cy="18" r="3"/><circle cx="19" cy="18" r="3"/><path d="M6 15l5-7m2 0 5 7M8 18h8"/>',
};
const icon = (i) => '<svg viewBox="0 0 24 24" aria-hidden="true">' + icons[i] + "</svg>";
document.querySelectorAll("[data-i]").forEach((i) => (i.outerHTML = icon(i.dataset.i)));
const byYear = new Map(episodes.map((episode) => [episode.year, episode]));
const ep = (y) => byYear.get(Number(y));
// Accessing the Storage object itself can fail on a restricted origin.
const adapter = (kind) => ({
  getItem: (key) => window[kind].getItem(key),
  setItem: (key, text) => window[kind].setItem(key, text),
});
const library = createShelf(episodes, adapter("localStorage"), adapter("sessionStorage"));
const { state } = library;
let refreshEditor;
const notice = () => { $("#shelf-warning").hidden = library.persistent; };
notice();
addEventListener("storage", (event) => {
  if (event.key === null || event.key === shelfKey) refreshShelf();
});
addEventListener("pageshow", (event) => { if (event.persisted) refreshShelf(); });
function refreshShelf() {
  library.refresh();
  notice();
  if (view === "shelf") {
    const selected = document.activeElement?.dataset?.shelf;
    bookcase();
    if (selected) $('[data-shelf="' + selected + '"]')?.focus({ preventScroll: true });
  } else if (view === "read" && $("#mark")) {
    $("#mark").innerHTML = saveLabel();
    if ($("#finish")) $("#finish").textContent = state.done.includes(year) ? "已读完 · 撤销" : "标记读完";
    refreshEditor?.();
  }
}
let timeout;
function toast(s) {
  $("#toast").textContent = s;
  clearTimeout(timeout);
  timeout = setTimeout(() => ($("#toast").textContent = ""), 2200);
}
function save(change) {
  library.update(change);
  notice();
}
const quiz = {
  1114: {
    intro: "北宋的汴京，白天商船云集，入夜仍灯火通明。后来也有城市水路畅通，为什么难以重现这番景象？",
    q: "另一座城市开通了同样繁忙的运河。要判断它能否重现汴京的繁华，你最想补看哪份记录？",
    a: [
      "常住人口的消费账本和市场开放时段",
      "运河沿线各州县的水深和粮船数量",
      "当地城墙的扩建次数和驻军的规模",
    ],
    right: 0,
    why: [
      "水路能带来货物，城市还得有稳定的买家和交易机会。",
      "它能说明供给能力，还要追问货卖给谁、何时能交易。",
      "驻军能带来消费，但城市的交易条件也同样关键。",
    ],
    step: 2,
  },
  1115: {
    intro: "完颜阿骨打建国称金。一个新兴的北方政权，如何在短短十二年间，先后灭掉辽与北宋？",
    q: "甲国有十万兵，乙国只有两万。双方即将在边境交战，哪条信息最能帮助你判断前线的兵力优势？",
    a: ["两国过去十年边境会战的胜率", "双方三天内能抵达战场的兵力", "两国每年用于供养军队的开支"],
    right: 1,
    why: [
      "战绩说明过往表现，这一次能有多少人及时赶到，还得另算。",
      "同一时间、同一地点能投入多少兵力，才是比较局部优势的起点。",
      "军费能反映长期投入，却无法告诉你开战时谁能在场。",
    ],
    step: 2,
  },
  1116: {
    intro: "辽朝统治北方两百多年。一场战败之后，各地的官员和军队仍在，朝廷为什么逐渐失去了对他们的控制？",
    q: "要判断一次战败为何会让多个地区相继失序，你会先查哪一份记录？",
    a: ["边境各城历年的军粮储备变化", "两军将领的履历和骑兵的装备", "中枢受损后各地调兵令的执行情况"],
    right: 2,
    why: [
      "粮草会影响作战，还需要解释各地为何同时失去协调。",
      "这有助于分析战败原因，却较难解释败后的连锁反应。",
      "命令能否继续生效，直接反映原本依赖中枢的地区还能否协作。",
    ],
    step: 3,
  },
};
const shorts = ["唐宋钱荒", "古文运动", "千里江山", "汴京盛景", "金朝崛起", "大辽崩盘"];
const art = (e, small = false) =>
  e.year === 1115
    ? (small ? thumbJin : jin)
    : (small ? [thumb0, thumb1, thumb2, thumb3] : [scene0, scene1, scene2, scene3])[
        { 1113: 1, 1114: 0, 1116: 2, 1109: 3 }[e.year] ??
          (/战争|秩序/.test(e.primaryTopic)
            ? 2
            : /艺术|宗教/.test(e.primaryTopic)
              ? 1
              : /城市|商业/.test(e.primaryTopic)
                ? 0
                : 3)
      ];

const link = (url, s, cl = "") => {
  const [type, y, k] = url.split("/");
  const map = type === "graph" || type === "argument";
  const href = map
    ? "./atlas#" + (type === "graph" ? "local" : "argument") + "/" + y + (k ? "/" + k : "")
    : "#" + url;
  return (
    '<a class="' +
    cl +
    '" ' +
    (map ? "" : 'data-route="' + url + '" ') +
    'href="' +
    esc(href) +
    '">' +
    s +
    "</a>"
  );
};
const action = (url, s, i = "", p = false) =>
  link(url, (i ? icon(i) : "") + s, "btn" + (p ? " primary" : ""));
const meta = (e) =>
  '<div class="label era">公元 <b>' +
  e.year +
  '</b> 年 <span class="sep"></span>第 ' +
  e.episodeNo +
  " 集</div>";
const head = (title, extra = "") => '<div class="sectionhead"><h2>' + title + "</h2>" + extra + "</div>";
const heading = (title, intro) => '<div class="heading"><h1>' + title + "</h1><p>" + intro + "</p></div>";
const card = (e, route = "read") =>
  link(
    route + "/" + e.year,
    '<div class="thumb"><img loading="lazy" decoding="async" alt="" src="' +
      art(e, true) +
      '"><b>' +
      e.year +
      " 年</b></div><h3>" +
      esc(e.title) +
      "</h3><p>" +
      esc(e.primaryTopic) +
      "</p>",
    "card",
  );
const rows = (es, notes = false) =>
  es
    .map((e) =>
      link(
        "read/" + e.year + (notes ? "/notes" : ""),
        "<b>" +
          e.year +
          "</b><span>" +
          esc(e.title) +
          "</span><small>" +
          esc(e.primaryTopic) +
          "</small>" +
          icon("right"),
        "entry",
      ),
    )
    .join("") || '<p class="empty">没有找到篇章，试试其他年份、人物或关键词。</p>';
let current = 1115,
  year = 1115,
  view = "home",
  mode = "read",
  shelf = "read";
function home() {
  $("#navGraph").href = "./atlas#all/" + current;
  $("#readerHome").href = "./index.html?year=" + current + "#reader";
  const e = ep(current),
    q = quiz[current],
    last = state.read[0];
  const title = current === 1115 ? "金朝崛起，<br>为什么这么快？" : esc(e.title);
  const others = [...new Set([lastYear, 1114, 1113, 1116, 1109, 1115])]
    .filter((y) => y !== current && ep(y)).slice(0, 4);
  main.innerHTML =
    '<section class="hero ' +
    (current === 1115 ? "" : "alt") +
    '"><div class="cover" style="--image:url(' +
    art(e) +
    ');--mobile-image:url(' +
    art(e, true) +
    ')"></div><div class="wrap"><div class="copy">' +
    meta(e) +
    '<h1 class="' +
    (current !== 1115 && title.length > 13 ? "long" : "") +
    '">' +
    title +
    "</h1><p>" +
    esc(q?.intro || e.coreQuestion) +
    '</p><div class="actions">' +
    action(
      "read/" + current,
      state.read.includes(current) && !state.done.includes(current) ? "继续阅读" : "开始阅读",
      "book",
      true,
    ) +
    (q
      ? action("guess/" + current, "先猜一猜", "light") +
        link("graph/" + current, icon("graph") + "本集图谱", "graphLink")
      : action("graph/" + current, "本集图谱", "graph")) +
    '</div></div></div></section><section class="ruler"><div class="wrap timeline"><button class="circle" id="prev" aria-label="上一年" ' +
    (current === firstYear ? "disabled" : "") +
    ">" +
    icon("left") +
    '</button><div class="track"></div><button class="circle" id="next" aria-label="下一年" ' +
    (current === lastYear ? "disabled" : "") +
    ">" +
    icon("right") +
    '</button></div></section><div class="wrap">' +
    (last && last !== current && !state.done.includes(last)
      ? link("read/" + last, "继续上次阅读　" + last + " 年 · " + esc(ep(last).title) + icon("right"), "resume")
      : "") +
    head("新篇与精选", link("years", "全部 " + episodes.length + " 集 " + icon("right"), "mini")) +
    '<div class="cards">' +
    others.map((y) => card(ep(y))).join("") +
    "</div></div>";
  drawTrack();
  $("#prev").onclick = () => choose(current - 1);
  $("#next").onclick = () => choose(current + 1);
}
function choose(y) {
  if (!ep(y)) return;
  const button = document.activeElement?.id;
  current = y;
  try {
    history.replaceState(null, "", "#home/" + y);
  } catch {
    location.hash = "home/" + y;
  }
  home();
  const control = button === "prev" || button === "next" ? $("#" + button) : null;
  (control && !control.disabled ? control : $(".track .tick.on"))?.focus({ preventScroll: true });
}
function drawTrack() {
  if (!$(".track")) return;
  const n = innerWidth < 620 ? 3 : innerWidth < 900 ? 4 : 6;
  const first = Math.max(firstYear, Math.min(current - Math.floor(n / 2), lastYear + 1 - n));
  $(".track").innerHTML = episodes
    .slice(first - firstYear, first - firstYear + n)
    .map(
      (e) =>
        '<button data-select="' +
        e.year +
        '" title="' +
        esc(e.title) +
        '" aria-pressed="' +
        (e.year === current) +
        '" class="tick ' +
        (e.year === current ? "on" : "") +
        '"><span>' +
        e.year +
        "</span><i></i><small>" +
        (shorts[e.year - 1111] || esc(e.title.replace(/[《》？]/g, "").slice(0, innerWidth < 400 ? 4 : 5))) +
        "</small></button>",
    )
    .join("");
}
addEventListener("resize", drawTrack);
const resultsPanel =
  '<div class="row directory-actions"><span role="status" data-result-count></span>' +
  '<button type="button" class="inline" data-reset-search hidden>清除筛选</button></div>' +
  '<div class="results"></div>';
function years() {
  main.innerHTML =
    '<div class="wrap page">' +
    heading("纪年长卷", "公元 " + firstYear + " — " + lastYear + " 年　·　共 " + episodes.length + " 集") +
    '<div class="filters"><input type="search" placeholder="搜索年份、人物、制度或事件" aria-label="搜索篇章"><select aria-label="选择年代"><option value="">全部年代</option>' +
    Array.from(
      { length: Math.ceil((lastYear - firstYear + 1) / 10) },
      (_, i) =>
        '<option value="' +
        (firstYear + i * 10) +
        '">' +
        (firstYear + i * 10) +
        " — " +
        Math.min(firstYear + 9 + i * 10, lastYear) +
        " 年</option>",
    ).join("") +
    '</select><select aria-label="选择专题"><option value="">全部专题</option>' +
    [...new Set(episodes.map((e) => e.primaryTopic))].map((t) => "<option>" + esc(t) + "</option>").join("") +
    '</select></div>' + resultsPanel + '</div>';
  bindFilters(main, rows, true);
}
function popup(html) {
  box.innerHTML = '<button aria-label="关闭" class="close">' + icon("close") + "</button>" + html;
  box.showModal();
  $(".close").onclick = () => box.close();
}
box.onclick = (e) => {
  if (e.target.closest("a")) box.close();
};
$("#search").onclick = () => {
  popup(
    '<h2 id="search-title">搜索文明之旅</h2><input aria-label="搜索" type="search" autofocus placeholder="试试「猛安谋克」「苏轼」或「1115」">' +
    resultsPanel,
  );
  bindFilters(box, rows);
  $("dialog input").focus();
};
document.addEventListener("keydown", (event) => {
  if (event.key !== "/" || event.isComposing || event.metaKey || event.ctrlKey || event.altKey || box.open ||
      (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable]"))) return;
  event.preventDefault();
  if (view === "years") $(".filters input").focus();
  else $("#search").click();
});
function study() {
  main.innerHTML =
    '<div class="wrap page">' +
    heading("研习室", "从 " + episodes.length + " 集中挑一年，先凭记忆作答，再回到节目核对。") +
    '<section id="review" aria-label="逐年复习"></section>' +
    head("北宋末年 · 三道情境题") +
    '<div class="cards triple">' +
    [1114, 1115, 1116]
      .map(
        (y) =>
          "<div>" +
          card(ep(y), "guess") +
          '<p class="status">' +
          (state.answers[y] === undefined
            ? "待研习"
            : state.answers[y] === quiz[y].right
              ? "已答对 · 再试一次"
              : "再想一想") +
          "</p></div>",
      )
      .join("") +
    "</div></div>";
  mountReview($("#review"), year, (nextYear) => {
    year = nextYear;
    setChapterLinks();
    try {
      history.replaceState(null, "", "#study/" + year);
    } catch { /* The picker still works when an embedded browser limits history changes. */ }
  });
}
function guess(e) {
  const q = quiz[e.year];
  main.innerHTML =
    '<div class="narrow page">' +
    meta(e) +
    "<h1>" +
    esc(e.title) +
    '</h1><div class="panel"><h2>先猜一猜</h2><p>' +
    q.q +
    "</p>" +
    q.a
      .map(
        (t, i) => '<button class="answer" data-answer="' + i + '"><b>' + "ABC"[i] + "</b>" + t + "</button>",
      )
      .join("") +
    '<div id="feedback" aria-live="polite"></div></div><div class="actions">' +
    action("read/" + e.year, "阅读本集", "book", true) +
    action("study", "返回研习室") +
    "</div></div>";
}
function answer(i) {
  const q = quiz[year];
  save((current) => { current.answers[year] = i; });
  document.querySelectorAll(".answer").forEach((a, n) => {
    a.classList.toggle("chosen", i === n);
    a.setAttribute("aria-pressed", i === n);
  });
  $("#feedback").innerHTML =
    "<strong>" +
    (q.right === i ? "抓住关键了" : "再想一步") +
    "</strong>　" +
    q.why[i] +
    " " +
    link("read/" + year + "/" + q.step, "查看相关论证", "inline");
}

const saveLabel = () => icon("bookmark") + (state.saved.includes(year) ? "已收藏" : "收藏");
function read(e, index, notes = false) {
  const y = e.year,
    steps = e.argumentSteps,
    q = quiz[y];
  save((current) => {
    current.read = [y, ...current.read.filter((n) => n !== y)];
    if (index !== undefined) current.steps[y] = index;
  });
  if (index !== undefined) mode = "step";
  let k = state.steps[y] || 0;
  main.innerHTML =
    '<div class="narrow page"><div class="row">' +
    meta(e) +
    '<button class="mini" id="mark">' +
    saveLabel() +
    "</button></div><h1>" +
    esc(e.title) +
    '</h1><p class="intro">' +
    esc(q?.intro || e.coreQuestion) +
    '</p><div class="row control"><div class="tabs"><button data-mode="read">连续阅读</button><button data-mode="step">逐段研习</button></div>' +
    '<div class="mapLinks">' +
    link("graph/" + y, icon("graph") + "本集图谱", "mini") +
    link("argument/" + y, "论证图谱", "mini") +
    "</div>" +
    '</div><div id="body"></div></div>';
  function body() {
    if (view === "read") {
      const hash = "#read/" + y + (mode === "step" ? "/" + k : notes ? "/notes" : "");
      try {
        if (location.hash !== hash) history.replaceState(null, "", hash);
      } catch { /* Browsers may restrict updates to the address bar. */ }
    }
    document
      .querySelectorAll("[data-mode]")
      .forEach((b) => {
        b.classList.toggle("active", b.dataset.mode === mode);
        b.setAttribute("aria-pressed", String(b.dataset.mode === mode));
      });
    const full = mode === "read",
      last = full || k === steps.length - 1;
    $("#body").innerHTML =
      (full ? '<section class="passage"><h2>这一年</h2><p>' + esc(e.chinaContext) + "</p></section>" : "") +
      steps
        .map((s, j) =>
          !full && k !== j
            ? ""
            : '<section class="passage" data-step="' +
              j +
              '"><h2><em>' +
              String(j + 1).padStart(2, "0") +
              "</em>" +
              esc(s.label) +
              "</h2><p>" +
              esc(s.detail) +
              "</p></section>",
        )
        .join("") +
      (full
        ? ""
        : '<div class="row"><button class="btn" id="before" ' +
          (k === 0 ? "disabled" : "") +
          '>上一段</button><span class="muted">' +
          (k + 1) +
          " / " +
          steps.length +
          '</span><button class="btn" id="after" ' +
          (last ? "disabled" : "") +
          ">下一段</button></div>") +
      (last
        ? '<section class="panel"><h2>节目观点</h2><p>' +
          esc(e.thesis) +
          '</p><a class="inline" rel="noopener" target="_blank" href="' +
          officialLink(e.sourceUrls.officialCourse) +
          '">核对第 ' +
          e.episodeNo +
          ' 集节目原稿 ↗</a></section><section class="passage reflection"><h2>读完想一想</h2><ol>' +
          e.reviewPrompts.map((text) => "<li>" + esc(text) + "</li>").join("") +
          '</ol><label for="my-note">我的笔记</label>' +
          '<textarea id="my-note" placeholder="写下你的想法…" aria-describedby="note-status"></textarea>' +
          '<small id="note-status" role="status" data-note-status></small>' +
          '<div data-note-conflict hidden><h3>另一页保存的版本</h3><p class="note" data-note-saved></p>' +
          '<div class="actions"><button class="btn primary" data-resolve-note="merge">保留两份内容</button>' +
          '<button class="btn" data-resolve-note="discard">放弃草稿，使用已保存版本</button></div></div></section>'
        : "") +
      '<div class="actions">' +
      (last
        ? '<button class="btn primary" id="finish">' +
          (state.done.includes(y) ? "已读完 · 撤销" : "标记读完") +
          "</button>"
        : "") +
      (q ? action("guess/" + y, "做研习题", "light") : "") +
      action("graph/" + y, "单集图谱", "graph") +
      action("argument/" + y, "论证图谱", "book") +
      "</div>" +
      (last ? head("接着读") + rows([ep(y + 1), ep(y - 1)].filter(Boolean)) : "");
    main
      .querySelectorAll('a[href^="./atlas#argument/"]')
      .forEach((a) => (a.href = "./atlas#argument/" + y + (full ? "" : "/" + (k + 1))));
    if (!full) {
      $("#before").onclick = () => move(-1);
      $("#after").onclick = () => move(1);
    }
    refreshEditor = undefined;
    if (last) {
      refreshEditor = bindNoteEditor(main, library, y, notice);
      $("#finish").onclick = () => {
        toggle("done", y);
        $("#finish").textContent = state.done.includes(y) ? "已读完 · 撤销" : "标记读完";
      };
    }
  }
  function move(n) {
    k += n;
    save((current) => { current.steps[y] = k; });
    body();
    const button = n > 0 ? $("#after") : $("#before");
    (button.disabled ? (n > 0 ? $("#before") : $("#after")) : button).focus({ preventScroll: true });
    $(".control").scrollIntoView({ block: "start" });
  }
  $(".tabs").onclick = (ev) => {
    const tab = ev.target.closest("button[data-mode]");
    if (tab) {
      notes = false;
      mode = tab.dataset.mode;
      body();
      if (mode === "read")
        document.querySelector('[data-step="' + k + '"]').scrollIntoView({ block: "center" });
    }
  };
  $("#mark").onclick = () => {
    toggle("saved", y);
    $("#mark").innerHTML = saveLabel();
    if (library.persistent) toast(state.saved.includes(y) ? "已收藏到我的书房" : "已取消收藏");
  };
  body();
  if (index !== undefined) $(".control").scrollIntoView();
  else if (!state.done.includes(y) && mode === "read" && state.places[y] !== undefined) {
    const b = document.querySelector('[data-step="' + state.places[y] + '"]');
    if (b) b.scrollIntoView({ block: "start" });
  }
}
function toggle(key, y) {
  save((current) => {
    const a = current[key];
    current[key] = a.includes(y) ? a.filter((x) => x !== y) : [y, ...a];
  });
}
const lists = { read: "最近阅读", saved: "我的收藏", notes: "我的笔记", done: "已读完" };
function bookcase() {
  const notes = library.noteYears();
  const items = shelf === "notes" ? notes : state[shelf];
  main.innerHTML =
    '<div class="wrap page">' +
    heading(
      "我的书房",
      "已读完 " + state.done.length + " / " + episodes.length + " 集　·　" +
      (library.persistent ? "记录保存在当前浏览器中" : "新记录暂存在本页"),
    ) +
    '<div class="row shelf-tools"><div class="tabs">' +
    Object.entries(lists)
      .map(
        ([key, label]) =>
          '<button class="' +
          (shelf === key ? "active" : "") +
          '" aria-pressed="' + (shelf === key) + '" data-shelf="' +
          key +
          '">' +
          label +
          "</button>",
      )
      .join("") +
    "</div>" +
    (notes.length ? '<button class="btn export-notes">导出笔记 .txt</button>' : "") +
    "</div>" +
    (items.length
      ? items
          .map(
            (y) =>
              rows([ep(y)], shelf === "notes") + (shelf === "notes" ?
                '<p class="note">' + esc(state.notes[y] || "") + "</p>" +
                (library.drafts.has(y)
                  ? '<p class="note">待合并草稿　' + esc(library.drafts.get(y)) + "</p>" +
                    link("read/" + y + "/notes", "查看并合并", "inline")
                  : "")
                : ""),
          )
          .join("")
      : '<div class="empty">这里还没有记录。' + link("home", "去读一集", "inline") + "</div>") +
    "</div>";
  const button = $(".export-notes");
  if (button) button.onclick = () => downloadNotes(library);
}
function currentPage() {
  return location.hash.slice(1) || "home";
}
function navigate(url) {
  const target = "#" + url;
  try {
    if (currentPage() !== url) history.pushState(null, "", target);
  } catch {
    // A file viewer or embedded browser may restrict history updates.
    try {
      location.hash = url;
    } catch {}
  }
  route(url, true);
}
function setChapterLinks() {
  $("#navGraph").href = "./atlas#all/" + year;
  $("#readerHome").href = "./index.html?year=" + year + "#reader";
}

let routeVersion = 0;
async function route(url = currentPage(), moveFocus = false) {
  const version = ++routeVersion;
  refreshEditor = undefined;
  library.refresh();
  notice();
  main.removeAttribute("aria-busy");
  const [v, y, k] = url.split("/");

  view = v || "home";
  year = ep(y)?.year ?? (view === "study" ? state.read[0] ?? lastYear : 1115);
  setChapterLinks();
  if (box.open) box.close();
  window.scrollTo(0, 0);
  if (view === "home") {
    current = year;
    home();
  } else if (view === "read") {
    main.setAttribute("aria-busy", "true");
    let entry;
    try {
      entry = await loadEpisode(year);
    } catch {
      if (version !== routeVersion) return;
      main.removeAttribute("aria-busy");
      main.innerHTML = '<div class="narrow page" role="alert">篇章暂时无法载入。<button class="btn">重试</button></div>';
      main.querySelector("button").onclick = () => route(url);
      return;
    }
    if (version !== routeVersion) return;
    main.removeAttribute("aria-busy");
    const step = readStep(k, entry.argumentSteps.length);
    mode = k === "notes" ? "read" : step !== undefined ? "step" : state.lastMode;
    read(entry, step, k === "notes");
    if (k === "notes") {
      $(".reflection").scrollIntoView({ block: "start" });
      $("#my-note").focus({ preventScroll: true });
    }
  } else if (view === "years") years();
  else if (view === "graph" || view === "argument") {
    location.replace("./atlas#" + (view === "graph" ? "local" : "argument") + "/" + year);
    return;
  } else if (view === "shelf") {
    if (Object.hasOwn(lists, y)) shelf = y;
    bookcase();
  } else if (view === "guess" && quiz[year]) guess(ep(year));
  else if (view === "study") study();
  else {
    location.replace("#home");
    return;
  }
  document
    .querySelectorAll("nav a,.tools a")
    .forEach((a) => {
      const active = (a.dataset.route || a.hash.slice(1)).split("/")[0] ===
        ({ guess: "study", read: "years" }[view] || view);
      a.classList.toggle("on", active);
      if (active) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });

  if (moveFocus && !main.contains(document.activeElement)) {
    const title = main.querySelector("h1");
    if (title) {
      title.tabIndex = -1;
      title.focus({ preventScroll: true });
    }
  }
  document.title =
    (view === "home" ? "岁月长卷" : main.querySelector("h1")?.textContent || "阅读") + " · 文明之旅";
}
document.addEventListener("click", (ev) => {
  const a = ev.target.closest("a");
  if (
    a &&
    !ev.defaultPrevented &&
    !ev.ctrlKey &&
    !ev.metaKey &&
    !ev.shiftKey &&
    !ev.altKey &&
    ev.button === 0
  ) {
    const url = a.dataset.route || (a.getAttribute("href")?.startsWith("#") ? a.hash.slice(1) : "");
    if (url) {
      ev.preventDefault();
      navigate(url);
      return;
    }
  }
  const d = ev.target.closest("button")?.dataset;
  if (!d) return;
  if (d.select) choose(+d.select);
  if (d.answer !== undefined) answer(+d.answer);
  if (d.shelf && Object.hasOwn(lists, d.shelf)) {
    shelf = d.shelf;
    try {
      history.replaceState(null, "", "#shelf/" + shelf);
    } catch { /* Switching tabs also works without history access. */ }
    bookcase();
    $("[data-shelf].active")?.focus({ preventScroll: true });
  }
  if (d.mode) {
    save((current) => { current.lastMode = d.mode; });
  }
});
let scrollTask;
addEventListener(
  "scroll",
  () => {
    if (view !== "read" || mode !== "read") return;
    const y = year;
    clearTimeout(scrollTask);
    scrollTask = setTimeout(() => {
      if (view !== "read" || mode !== "read" || y !== year) return;
      const passed = [...document.querySelectorAll("[data-step]")].filter(
        (el) => el.getBoundingClientRect().top < innerHeight * 0.35,
      );
      const place = passed.length ? Number(passed.at(-1).dataset.step) : undefined;
      if (state.places[y] === place) return;
      save((current) => {
        if (place === undefined) delete current.places[y];
        else current.places[y] = place;
      });
    }, 150);
  },
  { passive: true },
);
addEventListener("hashchange", () => route());
route();
