# 开发日记

记录每轮的目标、改动、验收证据和遗留问题。一轮一条，按时间倒序（最新在上）。

---

## R1 — 建仓与流程文档（2026-12-25）

**目标**：建立 git 仓库「拼好整合包」，写编程纪律与验收流程、开发日记、五轮计划、README，提交初始 commit。
**不做**：不写代码、不安装 JDK、不准备 Minecraft 实例（R2 开始）。

**改动**
- 新建仓库 `D:\JAVA项目\拼好整合包\`（`git init -b main`）
- `README.md`、`DISCIPLINE.md`、`DEVLOG.md`、`PLAN.md`、`.gitignore`

**验收证据**
- `git rev-parse --show-toplevel` → `D:/JAVA项目/拼好整合包`
- `git log --oneline` → `R1: init repo, process docs, five-round plan`
- 初始 commit 已完成；git 全局 user.name/email 已配置（lenovo / lenovo@localhost），未改 git 配置
- 验收结论：通过

**失败与回退**：无

**下一轮候选**：R2 环境准备——JDK 21、`D:\PCL\.minecraft` 1.20.1 Forge 47.4.x 实例、FTB Quests/Library/Teams 放入 `mods/`。

---

## 决策日志

- 2026-12-25：立项方向 = 客户端/服务端一体的 Forge/NeoForge 模组 + DSH；1.20.1 Forge 先做，1.21.1 只做 NeoForge，core 纯 Java 复用。
- 2026-12-25：砍掉 API 模式，只走本机 DSH（桌面版 + 独立桥进程）。
- 2026-12-25：FTB 侧走 DSH 插件 + MCP 工具（直接操作 FTB/播报/聊天），不是 LLM 输出任务 JSON 再落地。
- 2026-12-25：播报与和玩家交流做进模组设置。
- 2026-12-25：远期 M6「AI ADD MODS」：玩家与 agent 协商找 mod、玩家确认、重启生效；来源限 Modrinth 官方 API。
- 2026-12-25：范围限定个人玩家与小规模联机（房主权威），不做专用服务器。
- 2026-12-25：起点先跑通「现有 1.20.1 Forge 整合包」，同一套工具兼容「空白包从 0 造世界」。
- 2026-12-25：开发节奏改为少量多次：每轮 确认目标→开发→验收→记录→commit；每 5 轮阶段汇报并修订计划。
