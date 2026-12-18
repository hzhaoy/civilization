# Wiki 精编模型与单期预览

- 默认仍走 OpenAI Responses API（`OPENAI_API_KEY` 和可选的 `OPENAI_MODEL`）。
- 要使用 Gemini，在 GitHub Actions 的 **Secrets** 设置 `GEMINI_API_KEY`。如需覆盖默认模型，在 **Variables** 设置 `GEMINI_MODEL`（默认 `gemini-4-hydrogen`）。
- 先在 **Update latest Civilization Journey episode** 工作流里选择包含本变更的分支，在 **Run workflow** 填入尚待精编的年份，例如 `1117`。预览固定用 Gemini，可能消耗 API 配额或产生费用。它会验证同一份精编结果和原文引证，并在日志中列出耗时、可用的 token 用量和计划变更的文件；不会同步原文、写入 Wiki 或推送。非 main 分支不能触发正常发布。
- 预览通过后，只有在明确要切换正式发布模型时，才把 **Variables** 中的 `WIKI_MODEL_PROVIDER` 设为 `gemini`。留空或设为 `openai` 则继续使用 OpenAI。
- 在 main 手动运行时，显式选择 `publish` 并将年份留空才会执行完整更新：可能处理全部待精编原文并消耗相应配额，验证和 RSS 检查通过后才推送。

本地预览：在受信任的本地终端设置 `WIKI_MODEL_PROVIDER=gemini` 和 `GEMINI_API_KEY`（不要提交到 Git），再运行 `bun run refine:wiki --preview-year 1117`。
