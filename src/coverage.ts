export interface CoverageCopy {
  readonly range: string;
  readonly sidebar: string;
  readonly overview: string;
}

export function buildCoverageCopy(
  firstYear: number,
  lastYear: number,
  episodeCount: number,
): CoverageCopy {
  return {
    range: `${firstYear}-${lastYear}`,
    sidebar: `已整理公元${firstYear}年至${lastYear}年的${episodeCount}集节目，一年一集，从具体历史问题进入人物、制度与文明选择。`,
    overview: `这里把《文明之旅》已发布的${episodeCount}集按年份展开：先看这一年的世界和中国，再跟着节目追问人物、制度与选择为什么会走到这一步。`,
  };
}
