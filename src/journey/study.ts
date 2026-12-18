import { catalog, loadEpisode } from "../library.ts";
import { escapeHtml as esc, officialLink } from "./state.ts";

// Mount once per study route. Changing the year keeps the picker focused and
// loads only the requested volume. Late responses cannot replace a newer year.
export function mountReview(root: HTMLElement, initial: number, chooseYear: (year: number) => void) {
  root.innerHTML =
    '<div class="review-toolbar"><h2>逐年复习</h2>' +
    '<div class="review-controls"><button type="button" aria-label="复习上一年">‹</button>' +
    '<select id="review-year" aria-label="选择复习年份"></select>' +
    '<button type="button" aria-label="复习下一年">›</button></div></div>' +
    '<div class="review-body" aria-live="polite"></div>';
  const select = root.querySelector("select")!;
  const previous = root.querySelector<HTMLButtonElement>(".review-controls button:first-child")!;
  const next = root.querySelector<HTMLButtonElement>(".review-controls button:last-child")!;
  const article = root.querySelector<HTMLElement>(".review-body")!;
  for (const item of catalog) select.add(new Option(item.year + " 年　" + item.title, String(item.year)));
  select.value = String(initial);
  let revision = 0;

  async function show(update = true) {
    const version = ++revision;
    const row = catalog[select.selectedIndex]!;
    const { year } = row;
    previous.disabled = select.selectedIndex === 0;
    next.disabled = select.selectedIndex === catalog.length - 1;
    if (update) chooseYear(year);
    article.setAttribute("aria-busy", "true");
    article.textContent = "正在载入复看问题…";
    try {
      const episode = await loadEpisode(year);
      if (!root.isConnected || version !== revision) return;
      article.innerHTML =
        '<div class="review-source"><span>第 ' + episode.episodeNo + ' 集　·　' + esc(episode.primaryTopic) + '</span>' +
        '<h3>' + esc(episode.title).replace(/【第[^】]+季完更】$/, (tag) => "<small>" + tag + "</small>") + '</h3>' +
        '<details><summary>核对本集主旨</summary><p>' + esc(episode.thesis) + '</p>' +
        '<a class="inline" href="' + officialLink(episode.sourceUrls.officialCourse ?? "") +
        '" target="_blank" rel="noopener">查看节目原稿 ↗</a></details></div>' +
        '<div><ol class="review-list">' +
        episode.reviewPrompts.map((question) => "<li>" + esc(question) + "</li>").join("") +
        '</ol><div class="actions"><a class="btn primary" href="#read/' + year + '/notes">写下想法</a>' +
        '<a class="btn" href="#read/' + year + '">阅读本集</a>' +
        '<a class="inline" href="./atlas#argument/' + year + '">论证图谱</a></div></div>';
    } catch {
      if (!root.isConnected || version !== revision) return;
      article.innerHTML = '<div role="alert">本集问题暂时无法载入。<button type="button" class="inline">重试</button></div>';
      article.querySelector("button")!.onclick = () => void show(false);
    } finally {
      if (version === revision) article.removeAttribute("aria-busy");
    }
  }
  select.onchange = () => void show();
  previous.onclick = () => { select.selectedIndex--; void show(); };
  next.onclick = () => { select.selectedIndex++; void show(); };
  void show(false);
}
