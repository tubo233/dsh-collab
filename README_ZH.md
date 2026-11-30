# `@tubo233/dsh-collab`

[English](README.md) | 中文文档

专为 **DeepSeek Harness (DSH)** 打造的**原生多智能体与混合模型协同工作台**。

将当前 DSH 对话作为**宿主主持人（Host Coordinator）**，在严格计划契约与独立工作区隔离下，统一编排 **DSH 内置大模型** 与 **本机外部 Coding Agent CLI**（Codex、Claude Code、Grok、AGY、Qwen、OpenCode、Gemini、Pi、ACP），并在 DSH 界面内实时可视化展示完整执行流程。

## 安装方式

```bash
dsh plugin --profile web add @tubo233/dsh-collab
```

或从 GitHub 仓库直接安装：

```bash
dsh plugin --profile web add git+https://github.com/tubo233/dsh-collab.git
```

## 常用命令

```bash
npm run check         # ESLint + UI 术语与配色检查 + TS 类型检查 + esbuild 构建 + 全量集成测试
npm run market:index  # 生成符合 DSH Format 1 规范的 market-index.json
npm run doctor        # 诊断本机 Node、Git、DSH 与 CLI 就绪情况（零密钥读取）
```

## 开源与社区插件市场上架指南

1. 将仓库推送至 `https://github.com/tubo233/dsh-collab` 并为 GitHub 仓库添加 **`dsh-plugin`** Topic，社区插件发现平台（如 `dshfind.com`、`dsh-plugin.org`）即可自动索引。
2. 在 DSH 客户端「插件市场 -> 添加插件源」中填入本仓库内置的 Format-1 索引链接即可订阅安装：
   `https://raw.githubusercontent.com/tubo233/dsh-collab/main/market-index.json`

## 社区目录收录授权

This project authorizes [DSH Plugin](https://dsh-plugin.org/) to list this repository and display its plugin information.

## 许可证

Apache-2.0 — Copyright 2026 wangbo
