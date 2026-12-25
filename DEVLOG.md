# 开发日记

记录每轮的目标、改动、验收证据和遗留问题。一轮一条，按时间倒序（最新在上）。

---

## R2 — 环境准备（2026-12-25）

**目标**：JDK 21；`D:\PCL\.minecraft` 1.20.1 Forge 47.4.x 实例可启动；FTB Quests/Library/Teams 放入实例 `mods/` 并实测加载。
**不做**：不写模组代码、不建 `mod/` 脚手架。

**改动**
- `winget install EclipseAdoptium.Temurin.21.JDK` → JDK 21.0.13.1（`C:\Program Files\Eclipse Adoptium\jdk-21.0.13.10002-hotspot`），未加 PATH（PCL 自选 JDK）。
- Forge 1.20.1-47.4.29 客户端：官方 installer 里 maven URL 改指 bmclapi 镜像后 `--installClient "D:\PCL\.minecraft"` 安装成功。
- 补 `versions\1.20.1\1.20.1.json`（原实例只有 jar 没有 JSON，PCL 显示「未找到可用的游戏版本」）。
- `versions\1.20.1-forge-47.4.29\mods\`：`architectury-9.1.12-forge.jar`、`ftb-library-forge-2001.2.13.jar`、`ftb-teams-forge-2001.3.2.jar`、`ftb-quests-forge-2001.4.22.jar`。

**验收证据**
- `java -version` → 21.0.13.1 LTS。
- 实例版本 JSON、libraries 125 jar、assets index 5 齐全。
- 4 个模组 jar sha1 校验通过（quests `70f3bd77…`、library `a5427d5f…`、teams `c49023f5…`、architectury `f99d8f8d…`）。
- PCL 启动 `1.20.1-forge-47.4.29` → 主菜单截图显示 Forge 47.4.29 / Minecraft 1.20.1 / **6 个 Mod 已加载**；`logs\latest.log` 无 ERROR/Exception（仅 Forge 官方版本检查超时警告）。
- 验收结论：通过。

**失败与回退**
- 版本隔离陷阱：PCL 此实例 gameDir=`versions\1.20.1-forge-47.4.29`，放 `.minecraft\mods` 不生效；已移动到版本目录 `mods\` 并重启验证。
- FTB jar 来源：CurseForge 全线路不可达（edge/mediafilez 超时、api 403）；Modrinth 无官方 FTB；BBSMC/MineUniverse 只是跳 CF。最终从 `maven.ftb.dev` 下：默认线路 2–35KB/s 且卡死；用 `--resolve maven.ftb.dev:443:103.31.4.1 --http1.1`（换 Cloudflare 节点）达 ~500KB/s，`--speed-limit/--speed-time` 防卡死，sha1 复核。

**下一轮候选**：R3 Forge MDK 脚手架（`mod/`，mod id `storyweaver`，`/storyweaver status`，`runClient`）；Gradle 用 wrapper，依赖下载同样要 bmclapi 镜像。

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
- 2026-12-25：PCL 开版本隔离，本实例 `mods/` = `versions\1.20.1-forge-47.4.29\mods\`，后续脚本和文档都按版本目录写。
- 2026-12-25：FTB 模组依赖链 = FTB Quests → FTB Library + FTB Teams + Architectury；版本锁定上面四个 sha1，不追最新。
