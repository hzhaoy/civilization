# Wiki 精编模型与单期预览

将密钥放在本地未跟踪的 `.env` 或 GitHub Actions 的 **Secrets**。不要把它填进普通变量、命令行、提交或日志。只有出现待精编文稿或主动预览时才会调用模型，可能使用付费额度。

| WIKI_MODEL_PROVIDER | 密钥 | 可选模型变量 |
| --- | --- | --- |
| `openai`（本地默认） | `OPENAI_API_KEY` | `OPENAI_MODEL`（默认 `gpt-5.6`） |
| `gemini` | `GEMINI_API_KEY` | `GEMINI_MODEL`（默认 `gemini-4-hydrogen`，不加 `models/`） |
| `auto`（定时任务默认） | 优先 OpenAI，只有 Gemini 密钥时使用 Gemini | 由所选服务决定 |

在 GitHub Actions **Variables** 中显式设置 `WIKI_MODEL_PROVIDER` 可锁定服务。模型请求一旦发出，失败后不会改用另一家服务。问答脚本仍使用 OpenAI。

## 只读预览

在 **Update latest Civilization Journey episode** 中选择 `main` 和 `preview`。输入四位节目年份，留空会选库内最后一篇原稿。已发布和未发布的年份都能验证。预览固定使用 Gemini，校验内容、五条原稿证据和受影响页面，在日志中显示用量、耗时和涉及的文件。它不抓取、不落盘、不推送。工作流结束前还会检查 Git 工作区。

本地在配置好密钥后运行 `WIKI_MODEL_PROVIDER=gemini bun run refine:wiki --preview-year 1117`。

## 发布

仅 `main` 的定时任务或手动选择 `publish` 且年份留空时才发布。依次同步官方文稿、精编全部缺失年份、更新导航、编译数据并执行全量检查和在线核对。任一环节失败都不会推送，内容不变时不会提交。整批通过后，如主分支已前移，普通 Git 推送会拒绝覆盖新提交，此时请在最新 main 重跑。
