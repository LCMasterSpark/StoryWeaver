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

**自用工具（用户提议 2026-12-26，随轮次迭代，不占 S1–S7 里程碑）：LLM 下场观察/操作工具包（Agent Play）**——为宿主 agent 提供一个可经 MCP 工具调用的「下场玩」模组能力，用来验收与亲眼看，不依赖桌面截图点按：读玩家/世界/背包/附近方块与实体/容器/任务界面状态，读游戏内文本（标题/聊天/任务书屏幕），受控动作（视角、移动、交互、攻击、使用/丢弃物品、开关界面、执行命令），以及把游戏画面/状态直接回传给 agent；仅在开发/调试配置开启，走同一 127.0.0.1+token 桥，对外发布默认关闭；可作为 StoryWeaver 的 `com.storyweaver.play` 模块或独立开发模组。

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

### 五轮块 2（R6–R10）：方向一「FTB 闭环优先」（S4）— 用户确认 2026-12-25

| 轮次 | 目标 | 验收标准 |
|---|---|---|
| R6 | FTB Quests 只读接入：MCP 工具 `ftb_list_chapters` / `ftb_list_quests` / `ftb_get_progress`；runClient 加载 FTB 四件套（Quests/Library/Teams/Architectury）读真实任务书 | 三个工具对真实任务书返回章节/任务/进度；runClient 加载含 FTB 的 9 mods 且桥存活；`./gradlew test` 与 `node bridge/test.mjs` 通过 |
| R7 | FTB 写任务：只走「生成 `.snbt` + `/ftbquests reload`」，不热改运行中对象；写路径白名单 | 生成的章节/任务在任务书可见可完成；reload 失败回传错误 |
| R8 | 任务完成事件回传：订阅 FTB Quests 完成事件入事件流、加入 waker 唤醒类型 | 完成 R7 任务 → 事件出现 → 会话被唤醒并播报 |
| R9 | 剧情书起步：`story.json`（世界观/章节/摘要）+ `story_*` 工具；预设提示词正式版（世界观发展、派任务、写剧情、工具纪律、播报规范） | story.json 落盘可读；连续两段事件推进连贯 |
| R10 | 闭环验收与播报设置最小集：真实流程「事件 → 剧情 → 新任务 → 完成 → 新剧情」；narration/语言/频道设置 | 游戏内完整走一圈；证据入 DEVLOG + commit |

**进度（截至 2026-12-26）**：R1 ✅ R2 ✅ R3 ✅ R4 ✅ R5 ✅ R6 ✅ R7 ✅ R8 ✅ R9 ✅ **R10 ✅**（闭环「事件→剧情→新任务→完成→新剧情」真机走通；narration/language/channels 三组设置验证：Run A 默认全开、Run B 只留 chat+en_us、Run C narration=false 拒播；`ftb_list_quests` 增加 `code` 修 64 位 id 精度）；**块 2 全部轮次完成并已汇报；块 3（mcbot 接入与试玩，R11–R15）已由用户 m05047 开工**：R11 ✅（mcbot bundle 装入 DSH，`include:mcbot` active，DSH 会话看到并调用 `mcp__mcbot__*`）；**R12 ✅**（bot 真实进 Forge 1.20.1 LAN 世界（`/publish true survival` 端口 51076），`get-position`/`find-blocks`/`list-inventory`/`read-chat` 返回真实数据、`send-chat` 在玩家聊天栏可见，mineflayer 4.39.1 兼容无需换分支），**R13 ✅**（用户 m06058/m06097 调整验收：不追求抵达下界，把现阶段能测的都测了；mcbot vendor 修 craft-raw/furnace smelt-all/use-block/equip 精确匹配；bot 真实玩到钻石镐+钻石×3+铁桶×2+打火石+水桶×2，事件 329 条：advancement 279、quest_completed 9、chat 13、player_join 11、player_leave 9、player_death 7）；**R14 ✅**（narration=true、language=zh_cn 重启 runClient19，`/publish true survival` 端口 54720，启动 mcp-server + waker；bot 真实事件 seq1–13 驱动同一 storyweaver 会话：player_join/quest_completed/advancement(Hot Stuff)/player_death(lava)/player_leave/chat；AI 写章「第二夜」+ ftb_reload（6 章 16 任务）+ 中文 say/title/story 更新；证据 `docments/evidence/R14-*`）；**R15 ✅**（`scripts/start-storyweaver.sh` 一键起 mcp-server+waker+driver、`stop-storyweaver.sh`、仓库版 `mcbot-driver.mjs`/`mcbot-call.py`、`docments/MCBOT.md`（LAN 端口/工具/排查/接管范围），实测重启后 bot 重连并触发 waker 唤醒，证据 `docments/evidence/R15-start-script.txt`）；**块 3（R11–R15）全部完成，已汇报，等待用户确认块 4**。

块 2 结束汇报：完成 / 证据 / 偏差 / 遗留 / 下一块建议。**块 2 状态（2026-12-26）**：R6–R10 全部完成并已汇报；块 3 已由用户 m05047 确认开工（goal goal-0b0b9d7e-f01d-4130-a4b0-ba918b1dc208），R11 完成。

### 五轮块 3（R11–R15）：「mcbot 接入与试玩」（进行中；用户 m05047 确认开工）

| 轮次 | 目标 | 验收标准 |
|---|---|---|
| R11 | **安装 mcbot 插件**：拉取 `yuniko-software/minecraft-mcp-server`（Mineflayer + stdio MCP）并封装为 DSH bundle `dsh-plugin/mcbot-dsh`（`@deepseek-ai/dsh-mcp-client` stdio transport，node 用 DSH runtime 依赖），安装进 DSH | `plugin_manager install_bundle` 应用成功且 enabled；DSH 会话能看到 `mcp__mcbot__*` 工具 |
| R12 | **mcbot 功能测试**：runClient 世界「Open to LAN」，bot 加入；实测 `get-position` / `find-blocks` / `list-inventory` / `read-chat` / `send-chat` 等核心工具 | bot 真实进入 Forge 1.20.1 LAN 世界；读取类工具返回真实数据、`send-chat` 在玩家聊天栏可见；若 1.20.1 协议/Forge 不兼容（README 测试版本为 1.21.11）则记录错误并改试 AhmadTariq1337 或 Kagurazaka135 的分支，结论写 DEVLOG |
| R13 | **用 mcbot 试玩 MC（用户 m06058/m06097 调整：不追求下界，把现阶段能测的都测了）**：让 bot/我单纯玩这个存档，从现有世界一路玩到点燃并进入下界（采集、工具、挖矿、传送门材料、下界传送门）；顺便观察它卡在哪、对事件流的影响 | 真实游玩有记录（进度/位置/日志；进下界不再要求）；试玩观察（能做什么/卡在哪、bot 动作触发的 `chat`/`advancement`/`player_death` 入 `/events`）；结论写 DEVLOG |
| R14 | **mcbot 驱动真实事件验收**：用 bot 动作（聊天、采集、死亡、进度、任务完成）代替手工 `posttype` 触发 `/events` 与 waker，跑一次会话唤醒与播报 | 事件流出现真实 `chat` / `advancement` / `player_death` / `quest_completed`；waker 唤醒会话并播报；不再依赖手工桌面输入；证据入 DEVLOG |
| R15 | **mcbot 收尾与评估**：一键启动脚本 / bot 参数与 LAN 端口说明 / 排查记录；评估它对主线验收的接管范围；块 3 汇报 | 启动与排查文档齐备；块汇报并等用户确认块 4 |

块 3 说明：`mcbot` 是自用验收/试玩工具，不占 S1–S7 里程碑。 R13 验收经用户 m06058/m06097 调整：不追求抵达下界，把现阶段能测的都测了；R14 起以 AI FTB 主线测试（开启 narration/language 重启 + mcp-server/waker + bot 真实事件驱动）。

### 五轮块 4（R16–R20）：「主线推进 — 稳定性、联机与阶段收尾」（草案；原块 3 其余轮次顺延，待块 3 结束后按汇报修订）

| 轮次 | 目标 | 验收标准 |
|---|---|---|
| R16 | S6 稳定性 I：配置 / 存档 / 任务书快照与回滚 | 快照 → 破坏 → 回滚验证通过；证据入 DEVLOG |
| R17 | S6 稳定性 II：桥 / 唤醒器异常处理与重连、日志与排查文档（含 `player_leave` 实测等） | 桥停启 / 游戏重连不丢事件与剧情；故障场景有排查文档 |
| R18 | S6 联机验收：FTB Teams 双人（房主+好友或第二客户端/bot 模拟）与任务进度归属 | 双人进入世界并各自看到任务进度；一次主线流程跑通；证据入 DEVLOG |
| R19 | S5 遗留清零：补块 2 遗留的剧情 / 设置项（游戏内配置与聊天入口、播报频率 / 语言 / 频道细化等） | 块 2 遗留清单逐项关闭；证据入 DEVLOG |
| R20 | 阶段收尾检查：按 S1–S7 清单逐项核对阶段结束线 | S1–S7 逐项有验收证据；决定是否进入 S7（1.21.1 NeoForge 适配）或另起块 |

块 4 说明：待块 3 结束后按汇报再修订，最终以用户确认的版本为准。
