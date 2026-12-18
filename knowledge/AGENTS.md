# 《文明之旅》LLM Wiki 维护规则

本目录把《文明之旅》整理成一个 LLM 维护的个人 wiki。节目及官方文稿在本项目中作为已经完成史料核验的可信内容依据；LLM 的职责是忠实地结构化、索引和交叉连接这些内容，而不是再次质疑或复核节目中的历史判断。

## 目录职责

- `raw/` 是不可变来源层。每个单集文件只保留最小元数据，并在 `# Transcript` 下存放用户手动录入、官方文稿或自动转写得到的原稿。不要存放音视频文件；完整原稿只用于个人整理和后续 wiki ingest。
- `wiki/` 是 LLM 维护层。可以新增和修改 Markdown 页面，用来综合单集、主题、人物、制度和跨集关系。
- `wiki/overview.md` 与 `wiki/synthesis.md` 是全局复利层；`wiki/contradictions.md` 与 `wiki/open-questions.md` 分别登记跨集张力和开放问题。
- `wiki/comparisons/` 保存跨集比较，`wiki/syntheses/` 保存由明确用户问题触发且通过长期复用价值门槛的专题综合；两者都必须保留原始查询并逐条列出支撑年份。
- `wiki/compounding-ledger.md` 是确定性覆盖账本，逐集列出必须进入复利事务的主题、主/次专题和已晋升实体。它用于证明处理范围，不表示来源可信度或页面状态。
- `../data/` 是编译产物层。不要手写 `data/wiki-data.ts`；必须由 `scripts/build-wiki-data.ts` 从 `wiki/` 生成。

## 非纪年节目

得到目录还包含导读和宣传片。它们各自对应一对 `raw/specials/<slug>.md` 和 `wiki/specials/<slug>.md`，按官方文章链接区分，单独计数。原稿仍然不可改写。整理页的五个论证步骤按顺序标明原稿段号（从 1 起按空行分段）与该段的规范化 SHA-256。编译时校验摘要、段落、来源与延伸阅读年份，浏览器只收到整理文字、官方入口与延伸阅读。

## 单集字段

每个 `wiki/episodes/<year>.md` 必须使用 YAML frontmatter，并包含这些字段：

- `year`
- `episodeNo`
- `title`
- `duration`
- `publishDate`
- `sourceUrls`
- `coreQuestion`
- `summary`
- `thesis`
- `worldContext`
- `chinaContext`
- `argumentSteps`
- `people`
- `places`
- `institutions`
- `events`
- `themes`
- `primaryTopic`
- `secondaryTopics`
- `relatedYears`
- `reviewPrompts`

正文按固定顺序编写：`核心问题`、`内容摘要`、`一句话主旨`、`世界局势`、`中国现场`、`论证地图`、`关键实体`、`关联`、`复看问题`、`出处`。

`summary` 是面向快速浏览的单集摘要，必须用 120–180 个中文字符、分 2–3 句写清“背景—核心机制—结果”。它不能只是重复 `coreQuestion`，也不能机械复制或扩写 `thesis`；`thesis` 继续承担最凝练、最值得记住的核心判断。

`themes` 只使用四个长期入口：`制度演化`、`权力交接`、`文明碰撞`、`人物命运`。每集必须从 `scripts/wiki-taxonomy.ts` 注册项中选择且只选择一个 `primaryTopic`，再选择 0–2 个对论证不可缺少的 `secondaryTopics`。不得用关键词命中直接产出最终分类，也不要为凑满名额添加弱相关专题。

每个 `argumentSteps` 项除了 `label`、`detail`，还必须保存从官方原稿逐字复制的 `evidenceQuote`，以及对去除空白并按 NFKC 规范化后片段计算的 SHA-256 `evidenceHash`。两者属于内部审计证据；编译到阅读页的数据只保留 `label` 与 `detail`。

单集页不保存处理状态。来源身份与可用性由 raw 页的 `sourceType`、`transcriptStatus` 表达；流水线进度由文件是否存在推导：raw 已存在但同年份 wiki 页不存在，表示尚待精编。wiki 页一旦写入，就必须是已经通过 Schema、五步论证、逐字证据和语义校验的完整可发布内容。

## Raw Transcript 模板

每个 `raw/episodes/<year>.md` 使用这个结构：

```markdown
---
year: 1000
title: "宋代如何走出五代阴影？"
sourceType: "rss_metadata"
sourceUrl: "https://..."
duration: "00:58:38"
publishDate: "2024-11-25"
transcriptStatus: "missing"
---

# Transcript

这里粘贴完整文字原稿。自动同步官方发布文字时使用 `sourceType: "官方文稿"` 和 `transcriptStatus: "source_synced"`；它可以直接作为可信内容依据进入 Wiki 构建。手动录入时使用 `sourceType: "手动录入"` 和 `transcriptStatus: "manual_raw"`，逐字对照原始节目后可标为 `reviewed`。
```

`raw/episodes/` 里不维护额外说明区；来源身份由 frontmatter 表达，正文只保存原稿。

`sourceType` 取值：

- `rss_metadata`：只有 RSS/公开入口元数据，还没有原稿。
- `官方文稿`：来自官方文稿或官方发布文本。
- `手动录入`：用户手动听写、粘贴或整理得到的文本。
- `自动转写`：音频自动转写，尚未人工校对。

`transcriptStatus` 取值：

- `missing`：只有元数据，还没有原稿。
- `auto_raw`：自动转写，未人工校对。
- `manual_raw`：手动录入或粘贴原稿，未完成结构校对。
- `source_synced`：已同步官方发布文字，可直接作为可信内容依据构建 wiki。
- `reviewed`：手动录入或转写文本已对照原始节目校对。

## 维护工作流

1. Ingest：先在 `raw/episodes/` 记录最小来源信息；只有 `transcriptStatus` 是 `source_synced`、`manual_raw` 或 `reviewed` 时才允许创建或更新结构化 wiki。`missing` 只保存元数据，不进入发布数据，也不生成 wiki 占位页。
2. Refine：自动更新链路查找“raw 已存在、wiki 尚不存在”的年份，调用模型以严格 JSON Schema 同时生成单集结构、受影响专题/核心实体/主题补丁、全局 overview/synthesis 补丁和问题登记表；整批校验全部通过后才原子写入。模型或校验失败时不得写入任何部分结果。
3. Cross-link：更新相关主题页、`wiki/index.md` 和 `wiki/compounding-ledger.md`。
4. Log：在 `wiki/log.md` 追加一条记录。
5. Compile：运行 `bun run build:data`。
6. Check：运行 `bun run check`，同时检查语义规则、导航保护区块、生成数据、类型、测试与浏览器构建。

用户提出有长期复用价值的比较或综合问题时，可运行 `bun run query:wiki -- --question "<问题>" --type comparison|synthesis` 预览结构化回答。只有模型判断 `durableValue: true`，并且操作者显式增加 `--write --slug <ascii-kebab-case>`，才会把页面、目录索引和 log 作为同一事务写回；普通查询和未达门槛的回答不修改仓库。

## 全自动精编配置

- `bun run update:latest` 会依次执行来源同步、LLM 精编、主题导航同步和数据编译。
- 只有存在“raw 已存在、wiki 尚不存在”的正片时才需要精编密钥。raw/wiki 已齐全时不会调用模型。
- `OPENAI_MODEL` 可覆盖默认模型 `gpt-5.6`，`OPENAI_BASE_URL` 可覆盖默认 Responses API 地址。
- 设置 `WIKI_MODEL_PROVIDER=gemini`、`GEMINI_API_KEY` 可改用 Google Gemini，模型名可用 `GEMINI_MODEL` 覆盖。命令行默认使用 OpenAI。GitHub Actions 发布默认使用 `auto`，仅配置 Gemini 时选 Gemini，两个密钥齐全时选 OpenAI，调用失败不跨服务重试。预览只使用 Gemini。密钥仅配在本地环境或 GitHub Actions Secrets，禁止写进仓库或日志。
- 自动精编采用整批事务式写入：全部模型结果和原稿证据校验通过后才创建页面；任一单集失败则整次任务失败，不提交部分结果。
- 专题、实体和主题的模型补丁只能替换 `COMPOUND-SYNTHESIS` 保护区块；`sync:wiki-nav` 只能替换 `AUTO-GENERATED BACKLINKS` 区块，两条写入边界不得互相覆盖。
- 新单集事务必须同时重建覆盖账本；账本必须与所有单集 frontmatter 和核心实体注册表精确一致，不能手写“已处理”结论替代逐集映射。
- 每个补丁必须是吸收既有内容后的完整综合，不得把目标页退化成按年份追加的更新日志。主题与专题补丁必须完整覆盖新单集 frontmatter 选中的集合；核心实体补丁必须覆盖本集涉及且已建立独立页面的实体。
- 每条综合判断都必须在同一行列出精确支撑年份；禁止用区块末尾的一组“依据单集”笼统覆盖多条判断。复利区块必须保存 `COMPOUND-UPDATED-THROUGH` 水位，并与该页当前关联单集的最新年份一致。
- contradiction 条目只记录单集解释之间值得继续处理的表面张力，不把它表述成官方文稿的事实错误；open question 必须链接具体单集，并在后续事务中保留，直到有明确内容可以关闭或改写。

## 主题、专题和实体页

- `wiki/themes/` 是四个长期主题入口；`wiki/topics/` 是 12 个稳定二级专题；`wiki/entities/` 保存达到晋升规则或经人工策展保留的实体。
- 这些页面的综合正文由 LLM 或人工维护。`<!-- AUTO-GENERATED BACKLINKS:START -->` 与 `<!-- AUTO-GENERATED BACKLINKS:END -->` 之间由 `sync:wiki-nav` 自动更新，脚本不得覆盖标记区块之外的正文。
- `<!-- COMPOUND-SYNTHESIS:START -->` 与 `<!-- COMPOUND-SYNTHESIS:END -->` 之间是模型事务维护的累积综合。模型必须读取旧区块并返回完整替换版本，不能只追加本集摘要。
- 1000—1135 年历史语料已经完成主/次专题语义策展。门禁要求每集恰有一个主专题、最多两个次专题，全部三个名额的单集不得超过总量 25%，平均专题数不得超过 2.25，并且 12 个专题都必须实际承担过主专题。
- 实体晋升硬阈值是跨 4 集出现：达到阈值就必须在 `scripts/wiki-taxonomy.ts` 注册并创建实体页；阈值以下仍可因策展价值人工晋升。当前图谱的实体节点只直接连接单集，degree 与出现次数等价，因此在增加实体间关系边之前不伪设独立的中心度阈值。
- 实体使用“类型 + 规范名”作为身份，别名定义在注册表并同步展示。例如地点“汴京”“汴梁”归一到“开封”；不同类型的同名实体仍保持独立。聚合实体还可用 `includes` 声明子事件/组成项，用 `relatedConcepts` 声明相关概念；两者不是别名，不参与强制归一。
- `scripts/wiki-taxonomy.ts` 同时登记人工策展实体和 `wiki/entity-promotions.json` 中的自动晋升实体。新增登记只含规范名、类型、简介、观察视角。精编事务按类型和规范名计算不同年份数，核对模型补充的综合和引文，将新实体页与单集、登记数据和账本一起提交。文件名冲突、别名变更或同名异类需要人工策展，模型不得修改脚本或覆盖已有页面。
- 第三季归档后共建立 87 个晋升实体页。所有页面都必须保有复利区块，并由覆盖账本证明每集的影响范围。
- 阅读页中的专题必须作为独立精确筛选条件，并标明主专题，不得只依靠关键词模糊匹配；实体抽屉应展示简介、别名、包含范围、相关概念、观察视角、相关专题和关联单集依据链。

## 段落出处

- 单集正文的 `核心问题`、`内容摘要`、`一句话主旨`、`世界局势`、`中国现场`、`论证地图`、`关键实体`中，每个段落或列表项都必须带 `[^raw]`。
- `## 出处` 必须同时链接官方发布页和 `raw/episodes/<year>.md#transcript`。这个标记说明段落来自节目官方文稿，而节目及官方文稿在本项目中按已完成史料核验处理。
- 主题、专题和晋升实体页的综合正文必须带 `[^episodes]`，其脚注定义放在自动反向链接区块内，明确综合判断来自哪些单集及其官方文稿。
- 比较页和查询驱动综合页的每个结论、分析条目必须各自带 `[^episodes]`，并在同一行使用 `（依据：[[年份]]）` 指向精确支撑单集。
- 前端不直接展示 `[^raw]` 或 `[^episodes]` 源码标记，而应说明内容“据官方文稿整理”。
- `bun run check:wiki` 会拒绝 raw/wiki 年份不齐、官方元数据漂移、缺少出处、主/次专题不合法、专题饱和度超标、达到阈值却未晋升的实体、别名或聚合边界冲突、覆盖账本不一致、复利区块缺失、出现 `contentStatus`、包含待核验/待补声明或保护标记损坏的内容。
- `bun run check:health` 额外检查论证证据片段及哈希、复利页新鲜度、逐条年份、孤儿页、比较/综合查询出处、高频实体缺页、专题失衡、近义名称漂移和单集关系的反向导航。`relatedYears` 保留编辑者的定向关联判断，`sync:wiki-nav` 则为所有入边生成 `AUTO-GENERATED RELATED-BACKLINKS`，健康检查要求两者精确对应；近义名称漂移属于需策展的启发式告警，其余确定性问题会阻断构建。`bun run check:health:online` 还会比较小宇宙 RSS 最新年份与本地 raw/wiki 边界，供定时任务使用。

## 内容边界

- 结构化内容必须忠实于节目及官方文稿，不得添加文稿没有表达的事实、数字或因果判断。
- 不生成“需要对照原始史料”“尚待独立核验”“内容缺口”“待补充”等额外免责声明。
- 外部观看入口优先使用官方课程页、小宇宙 RSS 链接或 Apple Podcasts 页面。
