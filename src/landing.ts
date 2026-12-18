import type { EpisodeHeading, ProgramSpecial, Theme } from "./types.ts";
import { escapeHtml as esc, officialLink } from "./journey/state.ts";

export function displayTitle(title: string) {
  return title.replace(/【第[^】]+季完更】$/, "");
}

export function heroContent(episode: EpisodeHeading, latest: number): string {
  const { title, year, coreQuestion, episodeNo, duration } = episode;
  const endTag = title.match(/【(第[^】]+季完更)】$/)?.[1];
  const heading = displayTitle(title);
  const [hours, minutes, seconds] = duration.split(":").map(Number);
  const time = (hours ?? 0) * 60 + (minutes ?? 0) + Math.round((seconds ?? 0) / 60);
  return `<div class="program-meta">
      <span>公元 <strong>${year}</strong> 年</span>
      <span>第 ${episodeNo} 集</span>
      <span>${time} 分钟</span>
      ${endTag ? `<span class="season-end">${esc(endTag)}</span>` : year === latest ? "<span>最新一集</span>" : ""}
    </div>
    <h1${heading.length > 16 ? ' class="long"' : ""}>${esc(heading)}</h1>
    <p id="overview-description">${esc(coreQuestion)}</p>
    <div class="editorial-actions">
      <a class="read-year" href="?year=${year}#reader" data-hero-latest="${year}">
        阅读本集 <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M3 12h17m-7-7 7 7-7 7"/></svg>
      </a>
      <a href="./atlas#local/${year}">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" aria-hidden="true"><circle cx="12" cy="5" r="3"/><circle cx="5" cy="18" r="3"/><circle cx="19" cy="18" r="3"/><path d="M10 7.5 6 15m8-7.5 4 7.5M8 18h8"/></svg>
        本集图谱
      </a>
    </div>`;
}

const milestones = new Map([
  [1000, "五代余波"], [1033, "刘后临朝"], [1069, "王安石变法"],
  [1082, "苏轼黄州"], [1115, "金朝崛起"], [1127, "靖康之变"],
]);

export function milestoneYears(episodes: readonly EpisodeHeading[], active: number) {
  const latest = episodes.at(-1)!.year;
  return episodes.filter(({ year }) => milestones.has(year) || year === active || year === latest)
    .map(({ year, title }) => {
      const label = milestones.get(year) ?? (year === latest ? "最新一集" : "当前单集");
      const selected = year === active;
      return `<button type="button" class="hero-mini-year" title="${esc(title)}"
        data-hero-preview-year="${year}" aria-label="公元${year}年，${esc(title)}"${selected ? ' aria-current="true"' : ""}>
        <strong>${year}</strong><span>${label}</span>
      </button>`;
    }).join("");
}

export function yearCards(episodes: readonly EpisodeHeading[], active: number) {
  return episodes.map(({ year, title, primaryTopic }) => `
    <button class="program-year-card${year === active ? " is-active" : ""}" type="button"
      data-hero-year="${year}"${year === active ? ' aria-current="true"' : ""}>
      <span>${year}<small>年</small></span>
      <strong>${esc(displayTitle(title))}</strong>
      <small>${esc(primaryTopic)}</small>
    </button>`).join("");
}

export function landingOptions(episodes: readonly EpisodeHeading[], themes: readonly Theme[]) {
  const latest = episodes.at(-1)!.year;
  const decades = [...new Set(episodes.map(({ year }) => year - year % 10))];
  return {
    stats: `公元 ${episodes[0]!.year} — ${latest} 年 · 全 ${episodes.length} 集`,
    themes: '<option value="全部">全部主题</option>' + themes
      .map(({ name }) => `<option>${esc(name)}</option>`).join(""),
    decades: '<option value="">全部年代</option>' + decades
      .map((year) => `<option value="${year}">${year} — ${Math.min(year + 9, latest)}</option>`).join(""),
  };
}

export function programSpecials(entries: readonly ProgramSpecial[], catalog: readonly EpisodeHeading[]) {
  return entries.map((entry) => `
    <details id="special-${esc(entry.slug)}">
      <summary>${esc(entry.title)} <small>${esc(entry.duration)}</small></summary>
      <h3>${esc(entry.coreQuestion)}</h3>
      <p>${esc(entry.summary)}</p>
      <ol>${entry.argumentSteps.map(({ label, detail }) =>
        `<li><strong>${esc(label)}</strong>　${esc(detail)}</li>`).join("")}</ol>
      <div class="special-links">
        <a href="${officialLink(entry.sourceUrl)}" target="_blank" rel="noopener noreferrer">得到原文 ↗</a>
        ${entry.relatedYears.map((year) => {
          const episode = catalog.find((entry) => entry.year === year);
          return episode ? `<a href="?year=${year}#reader" title="${esc(episode.title)}">${year} 年</a>` : "";
        }).join("")}
      </div>
    </details>`).join("");
}
