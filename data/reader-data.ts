import type { ReaderData, Volume } from "../src/types.ts";
import { catalog } from "./catalog.ts";
import { readerContext } from "./reader-context.ts";
import { readEntities } from "./graph-page-data.ts";
import { volume as v1000 } from "./volumes/1000.ts";
import { volume as v1010 } from "./volumes/1010.ts";
import { volume as v1020 } from "./volumes/1020.ts";
import { volume as v1030 } from "./volumes/1030.ts";
import { volume as v1040 } from "./volumes/1040.ts";
import { volume as v1050 } from "./volumes/1050.ts";
import { volume as v1060 } from "./volumes/1060.ts";
import { volume as v1070 } from "./volumes/1070.ts";
import { volume as v1080 } from "./volumes/1080.ts";
import { volume as v1090 } from "./volumes/1090.ts";
import { volume as v1100 } from "./volumes/1100.ts";
import { volume as v1110 } from "./volumes/1110.ts";
import { volume as v1120 } from "./volumes/1120.ts";
import { volume as v1130 } from "./volumes/1130.ts";

const all: Volume = { ...v1000, ...v1010, ...v1020, ...v1030, ...v1040, ...v1050, ...v1060, ...v1070, ...v1080, ...v1090, ...v1100, ...v1110, ...v1120, ...v1130 };
export const readerData: ReaderData = {
  ...readerContext,
  entities: readEntities(),
  episodes: catalog.map((entry) => ({ ...entry, ...all[entry.year]! })),
  log: [
  {
    "date": "2026-12-18",
    "action": "llm-wiki",
    "title": "补齐公元1117—1135年及两篇节目导览"
  },
  {
    "date": "2026-12-04",
    "action": "ingest",
    "title": "自动同步公元1134-1135年最新节目"
  },
  {
    "date": "2026-11-18",
    "action": "ingest",
    "title": "自动同步公元1133年最新节目"
  },
  {
    "date": "2026-11-11",
    "action": "ingest",
    "title": "自动同步公元1132年最新节目"
  },
  {
    "date": "2026-11-04",
    "action": "ingest",
    "title": "自动同步公元1131年最新节目"
  },
  {
    "date": "2026-10-29",
    "action": "ingest",
    "title": "自动同步公元1130年最新节目"
  },
  {
    "date": "2026-10-23",
    "action": "ingest",
    "title": "自动同步公元1126-1129年最新节目"
  },
  {
    "date": "2026-09-23",
    "action": "ingest",
    "title": "自动同步公元1121-1125年最新节目"
  },
  {
    "date": "2026-08-19",
    "action": "ingest",
    "title": "自动同步公元1118-1120年最新节目"
  },
  {
    "date": "2026-07-29",
    "action": "ingest",
    "title": "自动同步公元1117年最新节目"
  },
  {
    "date": "2026-07-27",
    "action": "episode-summary",
    "title": "为117集增加统一的快速摘要"
  },
  {
    "date": "2026-07-24",
    "action": "evidence-health",
    "title": "补齐页面类型、逐条证据与健康门禁"
  },
  {
    "date": "2026-07-24",
    "action": "curation",
    "title": "重建117集专题分类与实体晋升覆盖"
  },
  {
    "date": "2026-07-24",
    "action": "backfill",
    "title": "按复利标准回填公元1000—1116年全部历史单集"
  },
  {
    "date": "2026-07-24",
    "action": "compound-wiki",
    "title": "建立随新增单集复利的综合事务"
  },
  {
    "date": "2026-07-24",
    "action": "policy",
    "title": "删除单集页面处理状态"
  },
  {
    "date": "2026-07-24",
    "action": "llm-wiki",
    "title": "精编公元1116年新增单集"
  },
  {
    "date": "2026-07-24",
    "action": "ingest",
    "title": "自动同步公元1116年最新节目"
  },
  {
    "date": "2026-07-16",
    "action": "policy",
    "title": "统一官方内容可信规则"
  },
  {
    "date": "2026-07-15",
    "action": "compile",
    "title": "建立专题、核心实体与段落出处体系"
  },
  {
    "date": "2026-07-15",
    "action": "llm-wiki",
    "title": "精编公元1111-1115年新增单集"
  },
  {
    "date": "2026-07-15",
    "action": "ingest",
    "title": "自动同步公元1115年最新节目"
  },
  {
    "date": "2026-07-13",
    "action": "ingest",
    "title": "自动同步公元1111-1114年最新节目"
  },
  {
    "date": "2026-06-11",
    "action": "compile",
    "title": "修复单集溯源、关联年份与人物实体"
  },
  {
    "date": "2026-06-11",
    "action": "ingest",
    "title": "补齐公元1000-1110年官方文稿与单集知识页"
  },
  {
    "date": "2026-06-09",
    "action": "ingest",
    "title": "用官方文稿校订公元1000年"
  },
  {
    "date": "2026-06-05",
    "action": "ingest",
    "title": "初始化 1000-1009 十集种子"
  }
],
};
