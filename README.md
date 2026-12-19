# 文明之旅

按年份阅读《文明之旅》的个人知识库。每篇纪年节目有摘要、五步论证、复看问题和官方入口。导读与宣传片在「节目入口」单列。网页只依赖静态文件，读者无需模型密钥。

| 入口 | 适合怎样使用 |
| --- | --- |
| `/` | 搜索年份、人物与别名，按主题和年代筛选。按 `/` 聚焦搜索，用 `/?year=1115#reader` 分享某集 |
| `/journey` | 翻阅图文长卷、做题、收藏、写笔记。书房数据保存在当前浏览器的当前站点 |
| `/graph` | 从年份范围、主题和实体类型筛选关系，逐个节点追踪 |
| `/atlas` | 在全局、单集和论证图谱之间切换，例如 `/atlas#argument/1115/3` |

在纪年长卷中按 `/` 定位搜索框，输入年份、人物、别名或关键词。按回车可打开唯一结果，方向键 ↓ 定位第一项。读完用浏览器返回，长卷会保留搜索词、年代和专题。

在 `/journey#study/1135` 选择复习年份，先回答问题，再展开主旨、核对节目原稿或写下想法。用 `/journey#read/1135/notes` 可直达笔记。

书房记录只保存在当前站点和浏览器。遇到同一篇笔记的编辑冲突，可以对照两份内容再决定是否合并。待合并草稿保留在当前标签页，请在关闭前处理。若浏览器禁用存储或配额不足，新内容可能仅保留到离开本页。在 `/journey#shelf/notes` 选择某集可直接编辑笔记。点击「导出笔记 .txt」可下载笔记和当前页的待合并草稿。

## 开发与检查

使用 Bun 1.3.9 和本机 Chrome 或 Chromium。项目依赖 `playwright-core`，不会在安装时下载浏览器。浏览器不在默认路径时可设置 `CHROME_PATH` 指向可执行文件。

```sh
bun install --frozen-lockfile
bun run dev
```

提交前在项目根目录依次运行下列命令。两项检查都可以离线运行。

```sh
bun run check
bun run test:browser
```

第一项核验原稿、知识库、覆盖账本和编译数据，运行 TypeScript、单元与集成测试，再构建四个页面并检查发布目录。第二项在临时本地服务器上检查每一集的阅读和图谱入口，覆盖四种视口、搜索、键盘导航、书房、图谱与可访问性。设置 `BROWSER_SCREENSHOTS=browser-checks` 可保留截图。

## 内容与更新

1. `knowledge/raw/` 保存原稿。先读 [维护约定](knowledge/AGENTS.md)，不要覆盖已有文稿。
2. `knowledge/wiki/` 保存经过出处核验的整理页、主题、专题与实体。手动编辑整理页后运行 `bun run sync:wiki-nav` 和 `bun run build:data`，再执行完整检查。
3. `data/` 由脚本生成。网站按需加载十年一卷的正文、检索索引、实体索引和图谱数据。原稿、内部引文和凭据不属于部署包。

核对官方目录可用 `bun run check:health:online`。追加 `--transcripts` 会下载并对照所有在线文稿。执行 `bun run update:latest` 会在临时目录处理新内容，通过校验后写入本地工作区。**存在待精编单集时会调用模型，可能产生费用。** 密钥只放在本地忽略的 `.env` 或 GitHub Actions Secrets 中。参见 [模型设置、单集预览及故障恢复](docs/wiki-model-providers.md)。

## 自动检查与部署

- [Verify archive and reader](.github/workflows/check.yml) 在面向 `main` 的 PR 和 `main` 更新时检查数据、构建及浏览器效果，保存截图和静态包。
- [Update latest Civilization Journey episode](.github/workflows/update-latest-episode.yml) 计划在每周三北京时间 12:00 及 16:00 检查新节目。也可手动选择 `preview` 只读验证单集或演练实体建页，或在 `main` 选择 `publish` 并留空两个预览输入。没有变更就不提交。
- [GitHub Pages](.github/workflows/pages.yml) 发布地址为 <https://hzhaoy.github.io/civilization/>。首次使用需在 [Settings → Pages](https://github.com/hzhaoy/civilization/settings/pages) 将 Source 设为 **GitHub Actions**。主分支检查成功或节目任务推送新内容后，直接部署同一次运行中验证过的静态包。PR、模型预览和无变化的节目检查不会发布。
- 在 [Verify archive and reader](https://github.com/hzhaoy/civilization/actions/workflows/check.yml) 选择 **Run workflow → main** 可以重新部署，无需调用模型。独立的 Sites 预览保持原样。见 [部署、回滚和性能复测](docs/reader-release.md)。
