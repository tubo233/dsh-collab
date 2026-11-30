# DSH 多智能体与模型协同工作台（`@tubo233/dsh-collab`）

将当前 **DeepSeek Harness (DSH)** 对话升级为**宿主主持人（Host Coordinator）**，统一编排 DSH 内置已配置的全部大模型与本地外部 Coding Agent（Codex CLI、Claude Code、Grok、Antigravity、Qwen、OpenCode、Gemini、Pi、ACP），在右侧原生协同画布中实时呈现执行流程、改动校验与接力状态。

## 核心特性

1. **宿主主持人模式（非黑盒 MCP 代理）**
   - 直接通过 `/collab` 斜杠命令与 `collab_*` 原生工具发起协作。
   - **方案未获用户按钮批准前绝不启动任何后台子代理**；批准后按计划哈希（SHA-256）与修订号锁定执行。
   - 主对话内嵌进度卡片，标题栏快捷入口与右侧原生长连接面板一键双向直达。

2. **DSH 内置模型 + 外部 CLI 混合编排**
   - 动态读取 DSH 的 `ctx.llm` 服务商/模型目录及推理档位，完整保留带冒号的模型 ID（如 `cn:deepseek-v4.1-flash`）。
   - 同时支持 Codex、Claude Code、Grok、AGY、Qwen、OpenCode、Gemini、Pi 及标准 stdio ACP 代理。
   - 热监听 DSH 5 类配置更新事件，自动刷新可用候选名录。

3. **安全隔离与可靠恢复**
   - **独立工作区（Git Worktree CAS）**：子任务无法直接触碰主仓库分支；验收命令必须在隔离目录及合并集成树内通过后，方才原子发布到 `collab/<runId>`。
   - **受保护路径阻断与跨家交叉审查**：任何越界改动自动挂起等待人工确认；支持独立只读模型对产物进行最多 2 轮步骤内审查返工。
   - **4 窗口崩溃与热重载自愈**：结合 `events.jsonl` 与物理仓库锁，无缝续接中断现场并按 `noticeId` 幂等唤醒主持人。
   - **全程零密钥落盘**：日志、回放 `.acbundle` 与 Git 对象在写入前按原文/Base64/URL/Hex 四重脱敏。

4. **社区提交与自建市场**
   - 本仓库已按 DSH **Plugin Market Index Format 1** 提供 `market-index.json` 与 `npm run market:index`。
   - 推送至 GitHub 并添加主题标签 `dsh-plugin` 后，即可被 DSH 社区索引站收录；也可直接在 DSH 设置中订阅自定义索引链接。
