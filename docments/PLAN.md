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

**进度（截至 2026-12-26）**：R1 ✅ R2 ✅ R3 ✅ R4 ✅ R5 ✅ R6 ✅ R7 ✅ R8 ✅ R9 ✅ **R10 ✅**（闭环「事件→剧情→新任务→完成→新剧情」真机走通；narration/language/channels 三组设置验证：Run A 默认全开、Run B 只留 chat+en_us、Run C narration=false 拒播；`ftb_list_quests` 增加 `code` 修 64 位 id 精度）；**块 2 全部轮次完成并已汇报；块 3（mcbot 接入与试玩，R11–R15）已由用户 m05047 开工**：R11 ✅（mcbot bundle 装入 DSH，`include:mcbot` active，DSH 会话看到并调用 `mcp__mcbot__*`）；**R12 ✅**（bot 真实进 Forge 1.20.1 LAN 世界（`/publish true survival` 端口 51076），`get-position`/`find-blocks`/`list-inventory`/`read-chat` 返回真实数据、`send-chat` 在玩家聊天栏可见，mineflayer 4.39.1 兼容无需换分支），**R13 ✅**（用户 m06058/m06097 调整验收：不追求抵达下界，把现阶段能测的都测了；mcbot vendor 修 craft-raw/furnace smelt-all/use-block/equip 精确匹配；bot 真实玩到钻石镐+钻石×3+铁桶×2+打火石+水桶×2，事件 329 条：advancement 279、quest_completed 9、chat 13、player_join 11、player_leave 9、player_death 7）；**R14 ✅**（narration=true、language=zh_cn 重启 runClient19，`/publish true survival` 端口 54720，启动 mcp-server + waker；bot 真实事件 seq1–13 驱动同一 storyweaver 会话：player_join/quest_completed/advancement(Hot Stuff)/player_death(lava)/player_leave/chat；AI 写章「第二夜」+ ftb_reload（6 章 16 任务）+ 中文 say/title/story 更新；证据 `docments/evidence/R14-*`）；**R15 ✅**（`scripts/start-storyweaver.sh` 一键起 mcp-server+waker+driver、`stop-storyweaver.sh`、仓库版 `mcbot-driver.mjs`/`mcbot-call.py`、`docments/MCBOT.md`（LAN 端口/工具/排查/接管范围），实测重启后 bot 重连并触发 waker 唤醒，证据 `docments/evidence/R15-start-script.txt`）；**块 3（R11–R15）全部完成并已汇报；用户 m06563 确认完成，块 3 goal 已标 complete（goal-2276c77e rev9）；块 4 详案见下，待确认后建 goal 开工**。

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

### 五轮块 4（R16–R20）：「主线推进 — 稳定性、联机与阶段收尾」（详案 2026-12-26，用户 m06563 确认块 3 完成后给出；待用户确认后建 goal）

块方向：闭合 S6 稳定性（快照回滚、桥/唤醒器韧性、FTB Teams 双人联机）与 S5 遗留（游戏内配置界面/玩家聊天入口/播报频率等），最后按 S1–S7 阶段结束线逐项核对并决定是否进入 S7（1.21.1 NeoForge 适配）。每轮纪律不变：先读 GOAL.md，轮首写 DEVLOG（目标/不做/验收），轮末证据 + DEVLOG + commit `R#:`；块内全部轮次验收通过、用户确认后才 complete 块 4 goal。顺序 R16 → R17 → R18 → R19 → R20（可依实机风险微调顺序，不改范围）。

| 轮次 | 子系统 | 目标 | 验收标准 |
|---|---|---|---|
| R16 | S6 稳定性 I：快照与回滚 | 剧情书 / 任务书 / 配置 的「快照 → 破坏 → 回滚 → 在线生效」闭环 | 快照/列表/回滚经 MCP 实测；破坏 story.json / 新增章节后 restore + reload 与原状一致、坏 JSON 可恢复；无快照/越界报错；证据入 `evidence/R16-*` + DEVLOG |
| R17 | S6 稳定性 II：桥 / 唤醒器韧性、去重、排查文档 | 游戏 / 桥 / DSH 任一段停启不丢事件与剧情；重复事件不二次唤醒；排查文档齐备 | mock 与实机验证：seq 纪元重置、>512 分页、quest 去重、会话丢失重建、失败不推进 lastSeq；停启桥/waker/游戏各一次续接正确；`docments/TROUBLESHOOTING.md` 入库；证据 + DEVLOG |
| R18 | S6 联机验收：FTB Teams 双人 | 两个真实玩家客户端（Dev + Dev2）同 LAN 世界组队，任务进度归属正确，主线流程双人跑通 | 两人进世界、各自看到任务进度与组队共享；Dev 完成任务 → `quest_completed` 带队伍与 players → waker → AI 播报两人可见 + 新章两客户端可见；截图/JSON/DEVLOG 证据 |
| R19 | S5 遗留清零：游戏内配置 / 聊天入口 / 播报频率 | 关闭块 2 遗留的 S5 设置项 | 游戏内配置界面可用且改动生效；`!` 玩家聊天入口（或 `/storyweaver ask`）→ `player_message` → waker → AI 回应；say/title 频率上限与 waker 最小唤醒间隔生效；language/channels 校验补齐；证据 + DEVLOG |
| R20 | 阶段收尾检查 | 按 S1–S7 阶段结束线逐项核对并做块 4 汇总，决定 S7 | DEVLOG R20 条目含 S1–S7 核对表（每项有轮次/证据或明确缺口）；块 4 汇报（完成/证据/偏差/遗留/S7 代价评估）；用户确认后 complete 块 4 goal；证据入 `evidence/R20-*` + DEVLOG |

**R16 细案（快照与回滚）**
- 新增 `bridge/snapshots.mjs`，在 25586 MCP server 上加 3 个工具：`snapshot_create {name}`、`snapshot_list`、`snapshot_restore {snapshot, scopes?}`。快照落 `mod/run/.snapshots/<world>/<name>/`：`manifest.json` + `story/story.json` + `ftb/quests/`（`chapters/*.snbt` + `data.snbt`）+ `config/storyweaver-common.toml`；world 名取自 `GET /state` 的 `world`；`name` 白名单 `[A-Za-z0-9_-]{1,64}`，越界/不存在返回错误。
- mod 新增 `POST /story/reload`：`StoryBook` 从磁盘重读（坏 JSON 返回错误且不破坏内存中的旧书）；任务书沿用 `POST /ftb/reload`；配置恢复后需重启 runClient（写入文档）。
- 不拍 `saves/` 整存档（区块 / level.dat 运行中复制不安全）：文档说明「关游戏后整体备份 `saves/`」。
- 测试：`bridge/test.mjs` 加快照往返 / 名字越界 / 缺快照；mod JUnit 加 `StoryBook` 重读与坏文件。
- 验收实机：建快照 `pre-r16` → 写新章 + 改剧情 + `reload` 生效 → 破坏 `story.json`（非法 JSON）→ `snapshot_restore` + reload → `story_get`/`ftb_list_chapters` 与快照前一致；证据 `evidence/R16-*` + DEVLOG + commit；`./gradlew test`、`node bridge/test.mjs` 全绿。

**R17 细案（桥/唤醒器韧性、去重与排查）**
- `waker.mjs`：
  1. 事件纪元：`/state` 的 `latestSeq < state.lastSeq`（游戏重启后 EventStore seq 归 1）→ 重置 `lastSeq=0`；state 增 `world` 字段，世界变化时新建会话。
  2. 分页：`/events` 单次上限 512 → 循环拉页（since 推进到最后一条 seq）直到返回不足 512，再筛 WAKE_TYPES。
  3. 去重：`quest_completed` 按 `code + 排序后的 players` 记入 state `wokenQuestKeys`（每纪元清空，上限 1000）；FTB reload 重复事件不再二次唤醒并打日志。
  4. 失败重试：`promptSession` 失败（会话丢失/DSH 错误）→ 清 `sessionId` 重建会话+选模型后重试一次；任何失败都不推进 `lastSeq`（下一 tick 重来）；`saveState` 改原子写（tmp + rename）。
  5. 日志带时间戳；mod/DSH 不可达只记错不退出；`start-storyweaver.sh` 确认三服务输出落 `scripts/.run/*.log`。
- 新增 `docments/TROUBLESHOOTING.md`：启动顺序与端口（25585 mod / 25586 MCP / LAN）、进程定位（Win32_Process 命令行匹配）、MCP 工具消失（`include:storyweaver-mcp` disable→enable）、waker 不唤醒/重复唤醒、config 不热重载、seq 归 1、日志与取证路径（`gradle-home/runclient*.log`、`mod/run/logs/`、`scripts/.run/`）、LAN 端口重取；README 加链接。
- 测试：`bridge/test.mjs` mock 覆盖纪元重置、>512 分页、quest 去重、会话重建、失败不推进、原子 state；实机停启 mcp-server / waker / runClient 各一次验证续接与唤醒正确。

**R18 细案（FTB Teams 双人）**
- 第二客户端：同机以另一启动方式（`runClient --args '--username Dev2'` 或第二客户端实例，离线用户名 `Dev2`）直连 LAN `127.0.0.1:<LAN端口>`；若同机双客户端受阻，则退化用 bot ClaudeBot 作为第二名玩家验证 teams 归属并在 DEVLOG 记录偏差。
- FTB Teams：Dev 创建 party（命令树 `/ftbteams ...` 或任务书 Teams 界面，以实机为准）邀请 Dev2，Dev2 接受；核对 `/ftb/progress?player=Dev|Dev2` 同队共享与 `/state players`。
- 主线一轮：Dev 完成一项任务 → `quest_completed`（带队伍名与 players）→ waker → AI say/title 两人可见、写新章 → 两客户端任务书刷到新章。
- 证据：两客户端截图（任务书/聊天/标题）、events/ftb 进度 JSON、进度归属结论写入 DEVLOG。

**R19 细案（S5 遗留：配置界面 / 聊天入口 / 频率）**
- mod 配置新增（`StoryWeaverConfig`）：`narration.cooldownSeconds`（say/title 最小间隔，0=关）、`narration.maxPerMinute`（每分播报上限）、`chat.triggerPrefix`（默认 `!`，玩家对主持人说话前缀）；`/state` 暴露当前值。
- 游戏内配置：Forge COMMON 配置界面（Mods → StoryWeaver → Config，字段说明/校验）+ 命令 `/storyweaver config reload`（或 `set`）使 narration/language/channels/频率/前缀无需重启生效（若内置界面保存即生效则核对并在 DEVLOG 说明）；`/storyweaver status` 显示语言/频道/频率概览；DEFAULT_PRESET 与 DSH preset 提示词同步更新（新增 player_message/频率说明）。
- 玩家聊天入口：玩家聊天以 `!` 开头（或 `/storyweaver ask <text>`）→ mod 发 `player_message` 事件 `{player, message}`；默认 `WAKE_TYPES` 加 `player_message`（不把 bot 自说话当唤醒，防自激；普通 `chat` 事件保留）；AI 用 say/title 回应。
- 播报频率：mod 侧 `/tool/say`、`/tool/title` 超过 `maxPerMinute`/`cooldownSeconds` 时返回 `{ok:false, error:"narration rate limited"}`；waker 侧 `STORYWEAVER_MIN_WAKE_INTERVAL_MS`（默认如 30000）内突发事件攒一批、到点一次唤醒。
- 语言/频道：非法 `language`（非 zh_cn/en_us）拒绝；`channels` 过滤未知值；`/state` 回读。
- 测试：`bridge/test.mjs`（player_message 唤醒、频率节流、waker 合并间隔）、mod JUnit（频率/前缀解析）、实机（配置界面截图 + 改配置生效 / `!` 对话触发 AI 回应 + 节流拒绝）；证据 + DEVLOG。

**R20 细案（阶段收尾检查）**
- 不新建独立阶段报告文件（DEVLOG 已是单一记录与证据入口）：S1–S7 核对表（里程碑 / 验收标准 / 对应轮次与证据 / 结论 通过或缺口 / 遗留）直接写进 DEVLOG 的 R20 条目，并同步 PLAN 进度表。
- 未闭环项与风险列进该条目：世界存档不做在线快照（离线备份文档化）、keepInventory、重复事件噪声已去重、mcbot 自用不占 S、DSH 0.3 engines 范围、AI ADD MODS 未动工。
- 补缺：核对中发现缺证据/小缺口在本轮补齐或如实列为遗留。
- 块 4 汇报：完成 / 证据 / 偏差 / 遗留 / 块 5 建议；S7 迁移代价评估（Forge 1.20.1 → NeoForge 1.21.1：Gradle MDK → NeoGradle/ModDevGradle、mappings、FTB 四件套 1.21.1 版本与 DevRemap 重做、mineflayer/项目版本兼容、共享逻辑与 core 的影响面），待用户决定 S7 是否另起块。
- 验收：DEVLOG R20 条目含 S1–S7 逐项核对与证据或明确缺口；块 4 全部轮次验收 + 汇报，等用户确认后 complete 块 4 goal；证据 `evidence/R20-*` + DEVLOG + commit。

**块 4 假设与边界**
- 不引入新依赖（R19 仅用 Forge 自带配置界面/命令）；R18 若同机第二客户端不可行退化 bot 并记录；S7 迁移不在块 4 实施；快照不含区块/level.dat（离线整体备份文档化）；每轮仍一次只做本轮目标。
- 块 4 goal 覆盖 R16–R20；用户确认本详案后 `create_goal`（块 4）开工；全部轮次验收 + 汇报 + 用户确认后 `update_goal complete`。

### 五轮块 5 草案（R21–R25）：「桥并入 DSH 插件（产品化）」（用户 m06648/m06649 提出，2026-12-26 草案；不在块 4 范围内，待块 4 完成后由用户确认）

**动机**：现在 `bridge/` 是独立 Node 进程（MCP server :25586 + waker + dsh-api）加手工启停脚本；「把工具递给 AI」和「盯住事件叫醒 AI」这两件事本质是 DSH 侧职责，最终产品不应多带一个中间层（另开端口、mint DSH cookie、多一套启停/排查）。目标形态只剩两件安装物：**Forge mod**（游戏内核：事件 / FTB / 剧情书 / 播报 / `127.0.0.1:25585` HTTP 契约）＋ **一个 DSH bundle**（`storyweaver` 预设 + 工具 + 唤醒器，全在 DSH 进程或 DSH 拉起的子进程里）。mod 的 loopback HTTP 保留为稳定分界：插件只依赖它，不依赖 DSH 内部；mod 不认识 DSH，DSH 也不需要知道 FTB 细节。

| 轮次 | 子系统 | 目标 | 验收标准 |
|---|---|---|---|
| R21 | 架构试探（spike） | 读 DSH 插件文档（`dsh-doc`）并实验两件事：自定义插件能否注册原生工具且只对 `storyweaver` 预设可见；能否在进程内用 DSH 运行时 API 建会话/发消息（取代 dsh-api 的 cookie 路） | 结论二选一：A 原生插件工具（首选）或 B bundle 内 stdio MCP 子进程（DSH 自动拉起，waker 仍进程内）；最小证据（`storyweaver_ping` 调 mod `/state`、事件触发一次真实唤醒）入 `evidence/R21-*` + 决策入 DEVLOG |
| R22 | 工具层迁进 bundle | 13 个工具（`get_state/get_events/say/title/ftb_*/story_*`）搬进插件（按 R21 选型），共用一份 mod HTTP 客户端；行为与错误语义不动；只对 storyweaver 预设可见 | 插件自测（由 `bridge/test.mjs` 的工具测试迁移，mock mod HTTP）；`storyweaver` 会话手动调用全部工具成功 |
| R23 | 唤醒器进程内化 | 轮询 `/state` + `/events` 的 waker 进插件；带上 R17 的纪元重置 / 分页 / quest 去重 / 失败重试 / 原子 state、R19 的频率与最小唤醒间隔；状态存插件数据目录；唤醒走运行时 API（无 cookie、无 `dsh-api.mjs`、无 25586） | mock DSH 运行时 + mock mod 的测试覆盖纪元 / 分页 / 去重 / 重建；实机真实事件唤醒一次 |
| R24 | 退休独立桥 + 打包 | 删 `bridge/` 独立进程入口（git 历史保留；测试与脚本客户端迁入 bundle）；`scripts/` 只留启动 runClient 用或删；bundle 单包装安装（预设 + 工具 + 唤醒器）；mod 地址 / token 来源定案（插件配置或读取 mod 配置）；文档改为产品形态（安装要点 / 端口 / LAN / 排查） | 干净 profile 下 `install_bundle` 一次 + 放 mod 即用；无 25586 端口、无手工 node 进程；README / TROUBLESHOOTING 更新 |
| R25 | 全链路复验 | 真实游玩事件 → 插件唤醒 → AI 调工具写章节 + reload → 中文 say/title；故障路径（mod 未起、DSH 中途重启、LAN 端口变更）；块 5 汇报 | 证据 `evidence/R25-*`；与 R14/R15 同等验收；块 5 汇报等用户确认 |

- 不做：不动 mod 的 HTTP 契约（S7 迁移时插件零改动）；不引入 npm 新依赖（除 DSH 插件本身所需）；不把 DSH 会话 / LLM 逻辑塞进 mod（mod 保持纯游戏侧，控制逻辑归 DSH）。
- 假设：DSH 0.3 插件 API 支持上述能力（R21 验证；失败则退 B 方案并记录）；`core/` 已是纯 Java 不动；插件区分：`storyweaver-dsh` 是**产品插件**，`mcbot-dsh` 是**我下场玩 MC 的脚手架插件**（不进产品安装物，不并入产品 bundle）。

## 更远期规划（未定，块 5 草案之后）

- **块 6（R26–R30）S7 适配：1.20.1 Forge → 1.21.1 NeoForge**：只换 mod 壳（NeoForge、FTB 1.21.1 四件套、DevRemap / 映射重做、mixin），`core/` 与 HTTP 契约不动；DSH bundle 预期零改动（或仅调配置 / 端口），顺带验证「桥已并入插件」的分界质量；验收：1.21.1 实例进世界、事件 / FTB / 播报 / 唤醒主线跑通；迁移代价在 R20 评估后决定是否立项。
- **块 7+（第二阶段，不排期）：AI ADD MODS**：如上方描述（Modrinth 官方 API 搜索 / 计划 / 确认 / 暂存 → 下载依赖 + 哈希校验 + 快照回滚 → 启动失败自动回滚 → 新 mod 内容读取与剧情引导）；第一阶段验收 + 用户确认后立项。
- **不占轮次的备选 / 遗留**：bot 工具层是否换 `whale-craft` / `dsh-mc-agent`（已调研，不整体换；待块 6 后再看）；mcbot 可在 R18 双人客户端跑通后退为纯调试插件；专用服务器（现在明确不做；若做则 mod 端需改造：服务端事件 / 命令与 HTTP 去向）。
