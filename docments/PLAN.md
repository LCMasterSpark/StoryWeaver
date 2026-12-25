# 计划

> 目标模式怎么管见 [GOAL.md](GOAL.md)；当前进度与阻塞看 [DEVLOG.md](DEVLOG.md)；纪律见 [DISCIPLINE.md](DISCIPLINE.md)。

## 第一阶段长期计划（本 mod 开发完成；AI ADD MODS 未动工）

**阶段目标**：交付「StoryWeaver」——AI 驱动的 FTB 模组：玩家边玩，LLM 边发展世界观、派任务、写剧情，并做播报与玩家交流。只走 DSH（不做通用 API），端点只在本机 127.0.0.1+token，面向个人玩家与小规模联机（不做专用服务器）。FTB 侧通过 DSH 插件 / MCP 工具，不用「LLM 直接产出任务建议」；预设提示词、播报 / 交流设置都放进 mod 设置。1.20.1 Forge 先行，1.21.1 NeoForge 作阶段尾部适配。

**阶段结束线**：下面 S1–S7 全部验收；AI ADD MODS（第二阶段）不动工。

| 里程碑 | 内容 | 验收标准 | 对应轮次 |
|---|---|---|---|
| S1 地基 | 仓库 / 文档 / 五轮节奏；环境（JDK21、Forge 1.20.1 实例、FTB Quests/Library/Teams）；`mod/` 脚手架（modid `storyweaver`、`/storyweaver status`） | 流程文档在位；PCL 实例启动并加载 6 个 mod；`compileJava` 成功；`runClient` 进游戏且命令有输出 | R1–R3 |
| S2 模组骨架与通信层 | 配置项（桥地址 / token / 预设 / 播报开关等）；本地 HTTP（127.0.0.1+token，`/state`、`/events`、`/tool/*`）；事件采集最小集（进出服、死亡、进度、任务完成、聊天）；`say` / `title`；core DTO + 单元测试 | JUnit 通过；HTTP 端点签名与存活；游戏事件被采集到；`say`/`title` 在游戏内生效 | R4 |
| S3 DSH 桥与预设 | `bridge/` Node MCP server（stub 后端）+ 事件唤醒器（复用 qq-bridge 的 DSH Web API 协议思路：`session/create` → `session/prompt` → 事件流）；`dsh-plugin/storyweaver-dsh`（preset + `dsh-mcp-client`）；端到端往返 | 一次 stub 往返通过；插件安装进 DSH；会话里能看到并调用工具；事件能唤醒会话 | R5 |
| S4 FTB 接入（插件 / MCP） | FTB Quests 工具：只读（章节 / 任务 / 进度）；写任务走「生成 `.snbt` + `/ftbquests reload`」，不热改运行中任务；任务完成事件回传剧情 | MCP 工具实测能读真实任务数据；生成的章节 / 任务能在游戏内加载并被完成；完成事件触发剧情推进 | 块 2 |
| S5 剧情、播报与设置 | `story.json` 世界书 / 章节 / 摘要记忆；世界观发展、派任务、写剧情的预设提示词首版；播报 / 交流（频道、频率、语言、开关；玩家聊天入口、游戏内配置界面） | 一段真实游戏流程跑通：游戏事件 → 剧情推进 → 新任务 → 播报 / 交流；提示词与播报项在 mod 设置里可改并生效 | 块 2–3 |
| S6 稳定性与联机验收 | 小规模联机（FTB Teams）、断连 / 失败处理、快照与回滚（存档 / 配置 / 任务备份）、日志与排查文档 | 双人联机跑通一次主线流程；崩溃 / 重连不丢剧情；回滚恢复验证通过 | 块 3–4 |
| S7 1.21.1 NeoForge 适配（阶段末） | 只换模组壳（Forge 1.20.1 → NeoForge 1.21.1），逻辑 / 桥 / 剧情层不动 | 1.21.1 实例能启动、mod 加载、核心命令与 HTTP 桥存活、一次主线流程通过 | 阶段末 |

**第二阶段（不动工、未排期）：AI ADD MODS**——玩家与 LLM 协商找 mod 并加入游戏，玩家只需确认并重启；分「搜索 / 计划 / 确认 / 暂存 → 下载依赖 + 哈希校验 + 快照回滚 → 启动失败自动回滚 → 新 mod 内容读取与剧情引导」；来源 Modrinth 官方 API。第一阶段验收通过并获用户确认后才立项。

## 每 5 轮一个块（执行节奏）

每 5 轮一个五轮块，块结束阶段汇报并修订下一块；每个块必须落在上面 S1–S7 的里程碑之内。

### 五轮块 1（R1–R5）：地基与最小骨架（S1–S3）

| 轮次 | 目标 | 验收标准 |
|------|------|----------|
| R1 | 建仓与流程文档 | 仓库存在、文档齐全、R1 commit 提交 |
| R2 | 环境准备：JDK 21；`D:\PCL\.minecraft` 1.20.1 Forge 47.4.x 实例；FTB Quests/Library/Teams 放入 mods/ | `java -version` 为 21；实例版本 JSON/库齐全；三个 FTB jar 在位；用户 PCL 启动确认 |
| R3 | 模组脚手架：`mod/` Forge 1.20.1 MDK，mod id `storyweaver`，`/storyweaver status`，runClient | `runClient` 进游戏；游戏内执行命令有输出 |
| R4 | 最小骨架：配置项、本地 HTTP API（127.0.0.1+token）、事件采集最小集、say/title、core DTO + 测试 | JUnit 通过；HTTP 端点存活；游戏内事件被采到；say/title 生效 |
| R5 | DSH 配套：`bridge/` MCP server（stub 后端）+ `dsh-plugin/storyweaver-dsh` preset + MCP client，安装并跑通一次往返 | stub 往返通过；插件安装成功；DSH 中能看到并调用工具（可用手动会话验证） |

**进度（截至 2026-12-25）**：R1 ✅ R2 ✅ R3 ✅ R4 ✅ R5 ✅；五轮块 1 完成，待用户确认块 2。

块结束汇报内容：完成 / 证据 / 偏差 / 遗留 / 下一块计划建议。

### 五轮块 2 方向（占位，R5 汇报后细化）：S4–S5 起步

- FTB Quests 工具（`ftb_list_chapters/list_quests/get_progress`）打通；实测 1.20.1 写任务：生成 `.snbt` + `/ftbquests reload`。
- 事件唤醒 DSH 会话（`session/create` → `session/prompt`）打通端到端。
- `storyweaver` 预设提示词首版（故事主持人职责、工具纪律、播报 / 聊天规范）。
- 播报 / 交流设置项落地成可配置（开关、频道、频率、语言）。
- `story.json` 世界观章节存取 + 摘要记忆。
