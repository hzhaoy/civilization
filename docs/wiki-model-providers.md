# Wiki 精编模型与单期预览

将密钥放在本地未跟踪的 `.env` 或 GitHub Actions 的 **Secrets**。不要把它填进普通变量、命令行、提交或日志。生成新单集、主动预览和跨集查询会调用模型，可能使用付费额度。整库无缺集时运行更新流程不需要密钥。

| WIKI_MODEL_PROVIDER | 密钥 | 可选模型变量 |
| --- | --- | --- |
| `openai`（本地默认） | `OPENAI_API_KEY` | `OPENAI_MODEL`（默认 `gpt-5.6`） |
| `gemini` | `GEMINI_API_KEY` | `GEMINI_MODEL`（默认 `gemini-4-hydrogen`，不加 `models/`） |
| `auto`（定时任务默认） | 优先 OpenAI，只有 Gemini 密钥时使用 Gemini | 由所选服务决定 |

在 GitHub Actions **Variables** 中显式设置 `WIKI_MODEL_PROVIDER` 可锁定服务。模型请求一旦发出，失败后不会改用另一家服务。精编和跨集查询共用这套配置。

## 只读预览

在 **Update latest Civilization Journey episode** 中选择 `main` 和 `preview`。输入四位节目年份，留空会选库内最后一篇原稿。已发布和未发布的年份都能验证。预览固定使用 Gemini，校验内容、五条原稿证据和受影响页面，在日志中显示用量、耗时和涉及的文件。它读取本地已有原稿，逐条核对每个主题、专题、实体的引文年份。预览不会写入或推送任何文件。工作流结束前还会检查 Git 工作区。

本地在配置好密钥后运行 `WIKI_MODEL_PROVIDER=gemini bun run refine:wiki --preview-year 1117`。

## 发布

仅 `main` 的定时任务或手动选择 `publish` 且年份留空时才发布。依次同步官方文稿、精编全部缺失年份、更新导航、编译数据并执行全量检查和在线核对。任一环节失败都不会推送，内容不变时不会提交。整批通过后，如主分支已前移，普通 Git 推送会拒绝覆盖新提交，此时请在最新 main 重跑。

## 本地更新与故障恢复

- `bun run update:latest` 在临时目录准备整批文稿和模型输出，重新生成导航、覆盖账本与数据，并逐项执行离线检查。提交到工作区前会检查期间是否有人改动过归档。文件安装失败会逆序恢复原文件，未变化的文件保持时间戳。单个文件的替换是原子的，多个文件同时写入时断电或强制终止进程仍需要通过 Git 核对差异。
- 单独执行 `bun run sync:episodes` 会保存核验过的新增原稿。随后执行 `bun run refine:wiki` 可继续处理。发现元数据变化、未登记的导览或达到晋升门槛但没有实体页时，检查会阻止发布。按 [维护约定](../knowledge/AGENTS.md) 核实来源、完成策展后重试。
- `bun run check:health:online` 逐页对照得到课程的所有年份、文章编号、标题、日期、时长和非纪年节目。播客只读取小宇宙 RSS 中的单集标题；RSS 请求或解析失败时核对同一节目的 Apple Podcasts 目录。播客出现本地缺失的年份时失败，滞后或播客自身缺集时给出提示。
- `bun run check:health:online --transcripts` 会另行下载全部官方文稿并核对规范化 SHA-256。公元 1096 至 1125 年的在线稿比归档多一行位于参考文献前的“独家冠名赞助播出”。脚本单列这种差异，其他内容变化会报错。检查永不覆盖历史原稿。

## 跨集查询

运行 `bun run query:wiki -- --type comparison --question "两次改革怎样改变政策执行？"` 可预览有单集出处的回答。也可用 `--type synthesis`。只有模型判定内容具有长期复用价值，且命令显式带有 `--write --slug reform-feedback` 时，才会在校验通过后保存查询页、目录、日志和编译数据。已有的同名页面受保护。
