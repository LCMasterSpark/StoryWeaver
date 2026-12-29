
# 计划

> 目标模式怎么管见 [GOAL.md](GOAL.md)；当前进度与阻塞看 [DEVLOG.md](DEVLOG.md)；纪律见 [DISCIPLINE.md](DISCIPLINE.md)。

## 第一阶段长期计划（本 mod 开发完成；AI ADD MODS 未动工）

**阶段目标**：交付「StoryWeaver」——AI 驱动的 FTB 模组：玩家边玩，LLM 边发展世界观、派任务、写剧情，并做播报与玩家交流。只走 DSH（不做通用 API），端点只在本机 127.0.0.1+token，面向个人玩家与小规模联机（不做专用服务器）。FTB 侧通过 DSH 插件 / MCP 工具，不用「LLM 直接产出任务建议」；预设提示词、播报 / 交流设置都放进 mod 设置。1.20.1 Forge 先行；1.21.1 NeoForge 按用户 m11996 列为 beta 后 backlog（不占轮次预算）。

**阶段结束线**：下面 S1–S7 全部验收；AI ADD MODS（第二阶段）不动工。

| 里程碑 | 内容 | 验收标准 | 对应轮次 |
|---|---|---|---|
| S1 地基 | 仓库 / 文档 / 五轮节奏；环境（JDK21、Forge 1.20.1 实例、FTB Quests/Library/Teams）；`mod/` 脚手架（modid `storyweaver`、`/storyweaver status`） | 流程文档在位；PCL 实例启动并加载 6 个 mod；`compileJava` 成功；`runClient` 进游戏且命令有输出 | R1–R3 |
| S2 模组骨架与通信层 | 配置项（桥地址 / token / 预设 / 播报开关等）；本地 HTTP（127.0.0.1+token，`/state`、`/events`、`/tool/*`）；事件采集最小集（进出服、死亡、进度、任务完成、聊天）；`say` / `title`；core DTO + 单元测试 | JUnit 通过；HTTP 端点签名与存活；游戏事件被采集到；`say`/`title` 在游戏内生效 | R4 |
| S3 DSH 桥与预设 | `bridge/` Node MCP server（stub 后端）+ 事件唤醒器（复用 qq-bridge 的 DSH Web API 协议思路：`session/create` → `session/prompt` → 事件流）；`dsh-plugin/storyweaver-dsh`（preset + `dsh-mcp-client`）；端到端往返 | 一次 stub 往返通过；插件安装进 DSH；会话里能看到并调用工具；事件能唤醒会话 | R5 |
| S4 FTB 接入（插件 / MCP） | FTB Quests 工具：只读（章节 / 任务 / 进度）；写任务走「生成 `.snbt` + `/ftbquests reload`」，不热改运行中任务；任务完成事件回传剧情 | MCP 工具实测能读真实任务数据；生成的章节 / 任务能在游戏内加载并被完成；完成事件触发剧情推进 | 块 2 |
| S5 剧情、播报与设置 | `story.json` 世界书 / 章节 / 摘要记忆；世界观发展、派任务、写剧情的预设提示词首版；播报 / 交流（频道、频率、语言、开关；玩家聊天入口、游戏内配置界面） | 一段真实游戏流程跑通：游戏事件 → 剧情推进 → 新任务 → 播报 / 交流；提示词与播报项在 mod 设置里可改并生效 | 块 2–4 |
| S6 稳定性与联机验收 | 小规模联机（FTB Teams）、断连 / 失败处理、快照与回滚（存档 / 配置 / 任务备份）、日志与排查文档 | 双人联机跑通一次主线流程；崩溃 / 重连不丢剧情；回滚恢复验证通过 | 块 3–4、块 5 R24 |
| S7 1.21.1 NeoForge 适配（用户 m11996：移出块 8，列为 beta 后 backlog） | 只换模组壳（Forge 1.20.1 → NeoForge 1.21.1），逻辑 / 桥 / 剧情层不动 | 1.21.1 实例能启动、mod 加载、核心命令与 HTTP 桥存活、一次主线流程通过 | beta 后 backlog（触发条件：1.21.1 NeoForge 出现 FTB Quests 实际需求；不占轮次预算） |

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

**进度（截至 2026-12-26）**：R1 ✅ R2 ✅ R3 ✅ R4 ✅ R5 ✅ R6 ✅ R7 ✅ R8 ✅ R9 ✅ **R10 ✅**（闭环「事件→剧情→新任务→完成→新剧情」真机走通；narration/language/channels 三组设置验证：Run A 默认全开、Run B 只留 chat+en_us、Run C narration=false 拒播；`ftb_list_quests` 增加 `code` 修 64 位 id 精度）；**块 2 全部轮次完成并已汇报；块 3（mcbot 接入与试玩，R11–R15）已由用户 m05047 开工**：R11 ✅（mcbot bundle 装入 DSH，`include:mcbot` active，DSH 会话看到并调用 `mcp__mcbot__*`）；**R12 ✅**（bot 真实进 Forge 1.20.1 LAN 世界（`/publish true survival` 端口 51076），`get-position`/`find-blocks`/`list-inventory`/`read-chat` 返回真实数据、`send-chat` 在玩家聊天栏可见，mineflayer 4.39.1 兼容无需换分支），**R13 ✅**（用户 m06058/m06097 调整验收：不追求抵达下界，把现阶段能测的都测了；mcbot vendor 修 craft-raw/furnace smelt-all/use-block/equip 精确匹配；bot 真实玩到钻石镐+钻石×3+铁桶×2+打火石+水桶×2，事件 329 条：advancement 279、quest_completed 9、chat 13、player_join 11、player_leave 9、player_death 7）；**R14 ✅**（narration=true、language=zh_cn 重启 runClient19，`/publish true survival` 端口 54720，启动 mcp-server + waker；bot 真实事件 seq1–13 驱动同一 storyweaver 会话：player_join/quest_completed/advancement(Hot Stuff)/player_death(lava)/player_leave/chat；AI 写章「第二夜」+ ftb_reload（6 章 16 任务）+ 中文 say/title/story 更新；证据 `docments/evidence/R14-*`）；**R15 ✅**（`scripts/start-storyweaver.sh` 一键起 mcp-server+waker+driver、`stop-storyweaver.sh`、仓库版 `mcbot-driver.mjs`/`mcbot-call.py`、`docments/MCBOT.md`（LAN 端口/工具/排查/接管范围），实测重启后 bot 重连并触发 waker 唤醒，证据 `docments/evidence/R15-start-script.txt`）；**块 3（R11–R15）全部完成并已汇报；用户 m06563 确认完成，块 3 goal 已标 complete（goal-2276c77e rev9）；块 4 详案见下，用户 m06786 已确认开工（goal 见 DEVLOG）**。 **R16 ✅**（mod 配置页：F9 快捷键全屏哥特中世纪 × Metro 自绘页，常规/高级/关于 3 页；播报/频道/语言/collectChat 保存即生效、`/state` 与 TOML 同步；非法端口/非回环 host/空 token 被拒；Esc/F9 关闭；按键绑定页可见 StoryWeaver 分类 F9；证据 `docments/evidence/R16-*`）；**R17 ✅**（快照与回滚：`bridge/snapshots.mjs` + MCP `snapshot_create`/`snapshot_list`/`snapshot_restore`（快照 `mod/run/.snapshots/<world>/<name>/` = story + ftb/quests + config；名字与 scopes 校验；坏 live story 拒建；restore 仅 story 只重载 story、默认三域全恢复）；mod `POST /story/reload`（坏 JSON 400 且内存旧书保留）；`StoryBookReloadTest` 3 例 + `node bridge/test.mjs` 全绿；runClient23 实机：pre-r17 → 改章+写章+reload（7 章 17 任务）→ 写坏 story.json（/story/reload 400 unreadable，story_get 仍旧书）→ snapshot_restore（6 章 16 任务与快照前一致、测试章消失）→ 任务书可开；证据 `docments/evidence/R17-*`）；**R18 ✅**（waker 韧性：state 增 `world`/`wokenQuestKeys`、`latestSeq<lastSeq` 纪元重置、世界变化重建会话、>512 分页、quest 按 code+players 去重、prompt 失败重建重试一次且不推进 lastSeq、state 原子写；`node bridge/test.mjs` 与新增 mock 用例全绿；`docments/TROUBLESHOOTING.md` 入库；runClient23/24 实机停启 mcp-server、waker、runClient 各一次，seed lastSeq 999/3 触发纪元重置并唤醒/复用 `session-fa77…`；证据 `docments/evidence/R18-waker-live.txt`）；**R19 ✅**（S5 遗留：`chat.triggerPrefix` 默认 `!` 聊天→`player_message`+`/storyweaver ask`；`NarrationLimiter` 支持 `narration.cooldownSeconds`/`narration.maxPerMinute`，say/title 超限返回 `narration rate limited`，`/state` 暴露三字段；`/storyweaver config reload` 用 nightconfig `TomlParser` 校验热加载，非法值拒且旧值保留（port 80、cooldownSeconds 9999 实测）；配置页新增「节奏」4 页签、保存即生效；waker 增 `STORYWEAVER_MIN_WAKE_INTERVAL_MS`（默认 30000）defer/合并唤醒 + `player_message` 默认唤醒类型 + prompt 新提示；`bridge/test.mjs` 与 15 个 JUnit 全绿；runClient25/26 实机：`!` 唤醒与 AI 回应、defer 合并、限流、reload、配置页保存与恢复；证据 `docments/evidence/R19-*`）；**R20 ✅**（S1–S7 核对表 + 块 4 汇报 + S7 迁移代价评估写入 DEVLOG R20 条目；证据 `docments/evidence/R20-status.txt`）；**块 4（R16–R20）全部完成并已汇报；用户 m07598 预先授权后进入块 5（R21–R25）**。 **R21 ✅**（storyweaver-dsh 由 bundle 升级为 host/client 插件：row `storyweaver` active；Config 7 字段 + `.volatile()`；`/api/storyweaver/{describe,mutate,test}` 带准入/同源守卫且 token 脱敏；`storyweaver_get_state` 原生工具经 DSH 会话实测返回完整 /state；`./client` 注册 settings.section / plugins.row.config / plugins.bundle.config 三槽，合并 bundle stub 验证通过；A/B 结论选 A；证据 `docments/evidence/R21-architecture.txt`；偏差：DSH 设置页截图因 CUA 授权超时暂缺待补）；**R22 ✅**（工具层与 waker 迁入插件：`lib/modtools.js` 13 原生工具 + `lib/snapshots.js` 3 快照工具 → 16 个 `storyweaver_*`；`lib/waker.js` 进程内 waker（`sessionController` 建会话/选默认模型/prompt，状态 `$DSH_HOME/storyweaver/waker-state.json`，R18/R19 逻辑全带）；`test/test.mjs` 47 checks；实机：重载后真实 `player_join` 自动唤醒并登记工具全部成功 + `!R22 wake test` `player_message` 现场唤醒回应 + 手动会话 16 工具全 isError=false 并快照回滚；证据 `docments/evidence/R22-*`）；**R23 ✅**（退休独立 `bridge/` 与 :25586/旧启停脚本（`git rm -r bridge`，新增 `scripts/run-client.sh`）；`storyweaver-mcp` legacy 行移除、`locale/en.json`+`locale/zh.json` 元数据；mod 地址/token 来源定案（settings `modUrl`；token 只写不读→`STORYWEAVER_TOKEN`→mod TOML）；文档产品化（TROUBLESHOOTING 重写、MCBOT/README 更新）；当前 profile `remove_bundle`→`install_bundle` 绝对目录一次 applied；`test/test.mjs` 47 checks；无 MCP 行/无 25586/无独立 node 进程下 `!` 现场唤醒并由原生工具回应；干净 profile 首次安装未实测记遗留；证据 `docments/evidence/R23-reinstall-wake.txt`）；**R24 ✅**（FTB Teams 双人联机（产品形态）：第二客户端 `runClient --args='--username Dev2'` 共用 `mod/run` 经 LAN 10.12.44.95:52657 进服（`/publish true survival` → `Dev2 joined the game`）；Dev `/ftbteams party create` + `invite Dev2`，Dev2 接受 → 同队 `Dev_s_Party#e888abaf`、teamId `e888abaf-…`，`/ftb/progress` 两端一致（9→10→12）；共享任务完成 seq11 种下第一垄、seq14 收第一茬麦子、seq15 一扇能关上的门，`quest_completed.players` 均 ["Dev","Dev2"]，waker 去重键 `code|Dev,Dev2` 并 defer/合并唤醒；AI 用 storyweaver_* 工具读 Dev/Dev2 progress、写 summary/say/title，两段中文播报两客户端聊天可见；`/ftbquests open_book <hex>` 定位第二夜，两客户端任务书共享进度可见；证据 `docments/evidence/R24-*`）；**R25 ✅**（全链路复验：真实 `!` player_message 触发 AI 写新章 third_night + ftb_reload（7 章 19 题）+ 双端中文播报；故障路径：插件重载 state 保持不重复唤醒、mod 未起 `/test` 优雅报错、重启世界新 LAN 端口 52625 seq 纪元重置后正常唤醒；遗留：ftb_reload 后刚完成「打一把铁镐」进度回退 0/1 待修）；**块 5（R21–R25）全部完成并已汇报，用户 m09121 确认后 complete goal（rev10）；块 5 四待办全部完成（① d648af7 ② b274626 ③ 0f2d9b3 ④ 8ed0715）；块 6（R26–R30）详案由用户 m09155–m09188 规划，用户 m09565 确认开工（goal `goal-7061a55f-…` rev1）：**R26 ✅**（高级设置页 6 页签 + 8 一键预设 + 频率/对话策略 + 严格语言校验；`/config` 与 `/state` 新字段往返、预设 apply/undo、非 Dev `[DS]` 清洗 vs Dev 保留、zh_cn 拒英文 / en_us 拒中文实测；JUnit 19 + 插件 69 checks；证据 `docments/evidence/R26-*`）；**R27 ✅**（FTB 写安全（AI 章节归属 manifest + 非 AI 原章拒绝 + 显式开关 + 写前自动快照/审计/diff）+ 任务条件语汇（`storyweaver_ftb_guide` 手册 + writeChapter 扩展 + 校验器）+ 原任务 code 嵌合；JUnit 28 + 插件 74 checks；实机 HTTP 全过/AI 流程/快照 restore/任务书前置未完成隐藏；证据 `docments/evidence/R27-*`）；**R28 ✅**（奖励与时机规则 + 感知其他 mod 与事件：writeChapter 章节时机 + rewards 真字段、RewardRules 上限/白黑名单/autoclaim、/state mods/dimensions/eventSwitches(18)/eventSampling/rewardRules、GameEvents 扩 11 类新事件（高频默认关，EventSampler 采样 + event_summary）；JUnit 35 + 插件 75 checks + 实机 39 项全 PASS；证据 `docments/evidence/R28-*`）；**R29 ✅**（生成质量门 + 学习闭环：插件 `qualitygate.js`（写入前统一校验，按 mod `rewardRules` 上限/黑白名单，拒绝给出 path+reason 供 AI 修正，重试预算 `qualityGateRetries`，超预算不写入）；`learning.js` 世界级经验库（`saves/<world>/storyweaver/learnings.json`，版本/回滚/上限/压缩/待审/停用/清空）+ `storyweaver_learn` 工具 + 每轮唤醒按相关性注入 + 学习开关；`metrics.js` `$DSH_HOME/storyweaver/metrics.json` + `storyweaver_metrics`；waker 提示升级（提纲→自检→生成→复盘、质量门提示、经验库段）；插件 **103 checks**；实机：AI 空任务坏输入被质量门拒绝（`quests[0].tasks: tasks must contain at least 1 task`，attempt 1/3，AI 未重试）并 learn 写入 → 合法章 `r29_verified` 通过（自动快照、reload 11 章 30 题）→ 唤醒提示注入经验库并经 `storyweaver_learn` list/update/add 修订；证据 `docments/evidence/R29-*`）；**R30 ✅**（测试样本整合包「逆转未来2.3.3」（237 jar / mods 257 / 48 章）：真实 `player_join` 唤醒 → AI 按预设 `storyweaver` 写章 `arctic_echo`「冰原的余温」3 题（含前置原任务 code `3B585DE77EC6BEBD`、xp/item 奖励、optional 支线）→ 自动快照 `auto-arctic_echo-…` + 质量门通过 → reload（49 章 2192 题）→ 任务书内打开章节可见（`R30-questbook.png`）+ `[DS]` 清洗播报（`R30-log-ds.txt`）；学习对照：质量门拒缺 tasks → learn pitfall l2 → wake3 提示注入经验 → 首试写新章 `echo_beneath_ice` 2 题（含 8 火把前置、奖励）→ reload（50 章 2194 题）+ learn pattern l4，`writeFirstTrySuccess` 1→2、`learningInjected` 1→2；故障路径：快照 create/restore 三域恢复 + 校验器 HTTP 循环/未知/自依赖 400 且不写盘，新章冷却 120s 规则命中；S1–S7 核对表（S1–S6 通过，S7 移至块 7）；插件 103 checks + JUnit 35 tests；偏差：样本双客户端因内存未复测、wake2 注入 runDir bug 已修；证据 `docments/evidence/R30-*`）；**块 6（R26–R30）全部轮次完成并已汇报，等用户确认后 complete goal**；**用户 m11957 给出新方向并开工块 7（R31–R35：R31 工程质量与规范专题 + 开源项目调研；R32 奖励增强 + 模组物品奖励学习；R33 FTB 大章/任务线组；R34 逆转未来兼容性 + 模组内容感知实测；R35 GitHub 主页修缮 + beta release + 收口汇报）；S7 顺延块 8（R36–R40；后按 m11996 改列 beta 后 backlog，不占轮次）**；**R31 ✅**（工程质量与规范专题：接入 Checkstyle 10.21.4 + SpotBugs 6.5.15，首轮 164 Checkstyle errors（7 文件）+ 13 SpotBugs findings 收敛到 0；`scripts/check.sh` 一键门禁真机 EXIT=0；JUnit 35→51（+16：BridgeServerParseTest 6、FtbQuestsHelpersTest 4、StoryBookTest 6），插件 103 checks passed；`.github/workflows/ci.yml`（远端运行待验证）、`.editorconfig`、`CHANGELOG.md`、调研笔记 `docments/QUALITY.md`；证据 `docments/evidence/R31-*`）；**R32 ✅**（奖励增强 + 模组物品奖励学习 + 插件会话分组：`/ftb/items` 物品目录 + 奖励上限默认 128/1000/50/16；`storyweaver_ftb_list_items` + 奖励 tier 数值提示 + 质量门同步；样本 AI 写 `r32_gem_vow`（apotheosis:gem×2/xp_levels 4 autoclaim 实测 xp 等级 0→4）→ reload 51 章 2196 题；修 `quest_completed` NPE（ServerPlayer 直取 profile 名 + 反射全判空）并实测事件/唤醒；`lib/workspace.js` + waker 以 `workspaceId` 建会话 → DSH 工作区 StoryWeaver（path `<runDir>/storyweaver`）；JUnit 54 + 插件 113 checks + Checkstyle/SpotBugs 0；证据 `docments/evidence/R32-*`）；**R33 ✅**（FTB 大章/任务线组：`chapters` 输出 groups（排除默认组）、`writeChapter` 支持 group 16hex/groupTitle 新建（互斥、空白/重名/未知拒绝、新组追加 `chapter_groups.snbt` 保留原组）、SNBT `group` 字段、diff/out/质量门/guide/schema 同步；实机 HTTP 31 PASS/0 FAIL（非法 400 不写盘、原章拒绝覆盖/改组、`r33_aurora` 新建组+`r33_guide` 入原组、reload 组不变）；AI 实机写 `r33_ai_echo`「极光中的回声」入新组「极光任务线」→ reload 56 章 2202 题 → 任务书侧栏可见（`R33-groups.png`/`R33-questbook.png`）→ 自动快照 `auto-r33_ai_echo-…` 含写前 chapter_groups → `snapshot_restore` 回滚（55 章 10 组、新组消失、`r33_aurora` 保留、chapter_groups 逐字节回写前）；JUnit 58、插件 118 checks、Checkstyle/SpotBugs 0；证据 `docments/evidence/R33-*`）；**R34 ✅**（逆转未来样本兼容性 + 模组内容感知：新增 `GET /ftb/entities` + `ftb_list_entities`（MOD_TOOLS 16）与 `ItemCatalog.registry` 通用目录；实机 `/ftb/entities` 1174 实体（minecraft 124、alexsmobs 116、cataclysm 104…）、`/ftb/items` 过滤；`r34_test.py` 20 PASS（高频事件采样 event_summary、开关关闭不采集、聊天 waker）；AI 写 `r34_mod_echo` 引用 `cataclysm:abyss_blast`、`apotheosis:gem`、`bf_dimension:arctic_base`，groupTitle「模组感知·R34」，reload 56 章 2203 题，任务书截图 `R34-questbook.png`；DSH 侧栏 StoryWeaver 分组截图 `R34-dsh-sidebar.png`；运行窗无崩溃、crash-reports 空；JUnit 59 + 插件 120 checks + Checkstyle/SpotBugs 0；证据 `docments/evidence/R34-*`）；**R35 ✅**（GitHub 主页 `README.md` + `LICENSE` MIT + `docments/RELEASE_v0.2.0-beta.md` + `CHANGELOG.md` 0.2.0-beta；版本 0.2.0-beta（mod build.gradle/gradle.properties/StoryWeaverMod.VERSION/插件 package.json）；`dist/storyweaver-0.2.0-beta.jar`（139337 B sha `b41e61b8…`）+ `dist/storyweaver-dsh-0.2.0-beta.tar.gz`（66404 B sha `cd4b772c…`）；门禁 JUnit 59 / 插件 120 checks / Checkstyle·SpotBugs 0；样本实机加载 `StoryWeaver 0.2.0-beta loaded` 并桥接就绪；tag `v0.2.0-beta` 推送，GitHub Release 页因无 API 凭据未自动创建（手动步骤）；S1–S6 通过、S7 backlog；块 7 汇报完毕，等用户确认后 complete goal）**（块 7 全部轮次完成）

**R36（用户 m13583 追加单轮）✅**：完善 CI 流程（`ci.yml` 增加 wrapper 校验 / 多 JDK / 报告上传 / package 产物；新增 `release.yml` 推 tag 自动建 GitHub Release，可在 Actions 手动 Run workflow 指定已有 tag `v0.2.0-beta`）；GitHub 主页 README 重写为「简介 → 效果截图与三步上手 → 系统介绍」+ `RELEASE_v0.2.0-beta.md` 更新；证据 `docments/evidence/R36-*`；Actions 远端待用户在有凭据/启用的环境验证。

**R37 ✅（块 8 第 1 轮）**：世界书 + 剧情书——mod 新增 `GET /ftb/book` 分页读全任务书（56 章/2203 题）与 `progressJson.unlocked`（completed 或 canStartTasks+isVisible）；插件新增 `lib/codex.js`（codex.json：storybook 主线 8/支线 39/教程 9 卷 + worldbook 72 条目，来源/剧透 requires/关键词/常驻/优先级）、工具 `storyweaver_ftb_book` / `codex_write` / `codex_query`（工具总数 17+4=21）、`codexProvider` 与 R37 prompt 段、`codexAutoBuild`、`readNextOffset` 断点续读；样本实机 AI 首次唤醒自动分页通读（初版 32/56 章，续读至 56/56，完成播报），`/ftb/book`、`unlocked` 与 `codex_query` 过滤实机/探针验证；JUnit 59、插件 136 checks；证据 `docments/evidence/R37-*`。**R38 ✅（块 8 第 2 轮）**：记忆神殿（`lib/memory.js`，`runDir/saves/<world>/storyweaver/memory.json`）——短期事件/对话缓冲（waker 自动写入、跳过 chat/event_summary、consolidate 整理成中期摘要）、中期摘要时间线、长期 13 类实体卡/事实/偏好/踩坑（低置信<0.6→pending，重复拒，archive/history 回滚）；`storyweaver_memory` 15 个 action；`migrate` 幂等导入旧 learnings 14 条 + story 摘要 14 条；作者 `codex.json` sha 操作前后不变（只读分离）；waker prompt 注入【记忆神殿（R38）】；插件测试 160 checks（+24）、JUnit 59 回归通过；样本实机 `R38-memory-session/wake-prompt/wake-session/memory.json/metrics` 等 12 份证据。**R39 ✅（块 8 第 3 轮）**：世界书式检索注入——新增 `lib/recall.js`（常驻 + 关键词命中 + 近期相关记忆，解锁过滤 `entryVisible`、仅 active 记忆，世界书 60%/记忆 40% 预算默认 4000 字符，标签含来源/作者或 AI/解锁状态；CJK 词元打分）、原生工具 `storyweaver_recall`、waker `recallProvider` 与 prompt【检索注入（R39）】段、cordis persona、guide；插件测试 177 checks（+17）；样本实机 `storyweaver_recall`（worldbook 8、unlocked 1596、lockedWorldbook 21）与真实聊天 `!R39 拉普拉斯是谁？` 唤醒（prompt 8248 字符含检索注入段，metrics recallInjected 1）证据 `docments/evidence/R39-*`。**R40 ✅（块 8 第 4 轮）**：四层内容模型 + 追加节点——mod `SnbtAppender`（括号/字符串感知追加）、`FtbQuests.writeChapter` `appendTo`（仅作者章/AI 章、锚点校验、强制 optional+hide_until_deps_complete、只增不改、layer `ai_appended`）、`FtbWriteStore.recordAppended`（manifest appendedChapters + audit `append-node`）、`/ftb/chapters`/`/ftb/book` 输出 origin/layer/appendedNodeCount/appendedNodes；插件 qualitygate append 分支、`appendTo` schema、`appendRewardsEnabled`、guide/waker/cordis 四层模型；`snapshots.js` 备份/恢复 `storyweaver-manifest.json`、旧快照 reconcile、审计 `restore-snapshot`；JUnit 64、Checkstyle/SpotBugs 0、插件 188 checks；样本实机 HTTP 43/43（9 类拒绝 + 追加 3 节点 diff added3/removed0/changed0 + 锚点可见性 + 原文保留）、AI 会话 `snapshot_create → ftb_guide → ftb_write_chapter appendTo → ftb_reload → snapshot_restore` 回滚一致、legacy 快照实机对账；证据 `docments/evidence/R40-*`。**R41 ✅（块 8 第 5 轮）**：剧透/文风门 + 7 角色卡 + 试听——插件新增 `lib/roles.js`（7 卡：炉边陪伴、守夜人并长线史诗、硬核挑战、防火女（默认，按魂三，不并抽象派）、网文系统风、DEV、空角色；每卡描述/persona/正反例 3/试听 3 句/文风上限）、`lib/stylegate.js`（26 条模板腔、字数/感叹号/重复/近期复述、章节与任务字段上限、锁定世界书条目与全锁剧情卷词表 `buildSpoilerTerms`/`validateSpoilers`）；`presets.js` 8→7（删 quiet/epic/abstract，全部 `styleRole`+`persona:''`）；`say/title` 每唤醒计数（按 wakeMs/roleId 重置）+ 文风/剧透门拒绝并要求重写；`ftb_write_chapter` 质量门合并章节文风+剧透；waker prompt【角色卡（R41）】；client 设置页角色卡与 3 试听按钮；cordis 默认 styleRole+persona；插件 206 checks。实机：`/presets list` 7 预设/7 卡；防火女会话（模板腔拒→剧透拒→合规通过 delivered=1→每唤醒上限拒）；切网文系统风后双感叹号 say 通过、含 `作为AI`+锁词章节被质量门拒绝且未落盘，恢复 firekeeper。**R42 ✅（块 8 第 6 轮）**：玩家向设置重构 + 文案统一「StoryWeaver · AI 导演」——插件新增 `lib/catalog.js`（7 类共用清单：role/voice/writing/pack/narration/memory/advanced；plugin 26 项 + mod 37 项，名称/默认/说明同源），新字段 `writeAiChapters`/`appendAuthorMain`/`appendAuthorSide`/`mapViewEnabled`/`loreStrictness` 与真实门禁（地图查看关闭拒绝 ftb_book/list_chapters/list_quests；写作范围按作者/AI 章归属拒绝；严格考据拒未知模组命名空间；修 `layer=ai_appended` 误判 AI 章 bug），新路由 `/api/storyweaver/{catalog,modconfig,diagnose}` 与 6 项体检，waker prompt【写作范围与尊重整合包（R42）】，`client.js` 数据驱动 7 分类页（角色卡试听、预设差异、插件+游戏内同页保存/失败人话提示、恢复推荐默认、测试连接、体检），locale/package 升 0.3.0-beta 与玩家向描述；mod `StoryWeaverConfigScreen` 整页重写为 7 页签玩家向 + 滚轮滚动 + 通用行 + 保存逐键 `applySetting` 失败回滚 + 短文案；构建 JUnit 64 / Checkstyle·SpotBugs 0 / jar 152094 B 部署样本；`test/test.mjs` 215 checks；实机：catalog 7 类与 describe/`/config` 默认值逐项一致性 mismatches=0、diagnose 6 项 ok、F9 7 页签（播报开关与回应模式实改并写进 TOML 后恢复、记忆页滚动、高级动态行）、DSH 插件页 7 页签截图（headless Edge CDP）、AI 门禁 3 类拒绝 + 写章 scope+lore 拒绝（旧误写经快照恢复）、`R42-*` 证据；根 README/说明文案清扫（历史日志不改）。**R43 ✅（块 8 第 7 轮）**：管理面板 + 状态卡——插件新增 `POST /api/storyweaver/manage`：`status`（世界/在线/角色/唤醒/播报/写作状态、codex 与 memory 摘要、旧数据、路径）；`pause`/`mute`/`stopWriting` 分别映射 `wakerEnabled`、mod `settings.narration`、三个写作范围开关；`codex`/`codex_edit`/`codex_volume_edit`/`codex_delete`/`codex_clear`（先备份 `codex.backup.json`）/`codex_rebuild`（重置通读）/`codex_restore`；`memory`/`memory_op`（委派 `runMemoryAction`）/`migrate`；修复 `/manage` memory 响应覆盖问题，`codex` 响应补 `summary`；`client.js` 新增「管理」页签（状态卡 + 暂停/静音/停止写作 + 世界书条目/剧情卷编辑 + 记忆神殿操作）；插件测试 **225 checks**；样本实机 **32/32 PASS**（状态与开关往返、编辑持久化、删除/清空/重建→备份恢复、记忆编辑/回滚/压缩/迁移，结束后 codex.json/memory.json 逐字节还原）；DSH 管理页截图与 UI 暂停→继续唤醒验证；证据 `R43-*`。**R44 ✅（块 8 第 8 轮，部分实机遗留至 R45）**：首启向导 + 一键善后——插件新增 `lib/r44.js`（`scanInstances` 扫描 PCL/官方实例与 FTB Quests/StoryWeaver/Forge；`installToInstance` 一键复制 mod jar 并写 runDir；`createBaseline`/`cleanupToBaseline` 安装前基准备份与一键清理回安装前+当前数据备份；`exportDiagnostics`；`humanizeError` 人话报错）、`POST /api/storyweaver/setup`（scan/install/baseline/cleanup/diagnose/status）、manage `codex_skip`、waker `firstReadProvider`+`autoFirstReadKey` 首次进世界欢迎与自动通读（可跳过可重建）、`client.js` 向导页签 + 精简/人话提示与跳过按钮；临时目录自检 baseline/cleanup/install/diagnostics 通过，scan 实机发现「逆转未来2.3.3」（238 jar/FTB Quests/已装 StoryWeaver）、diagnose 导出成功；`test/test.mjs` 225 checks；R44 补测（2026-12-29）：mod 0.3.0-beta 构建/部署；干净样本自动欢迎播报+首读 4 章→codex_skip→codex_rebuild 自动再触发（6 章）；真实样本一键清理（48 章哈希与基线/冻结一致、备份保留、story reload 离线预期 400）后还原测试前样本；向导页截图 `R44-dsh-wizard.png`；F9 端口非法输入人话报错 `R44-f9-error.png`；修 findModJar（fileURLToPath/最新 jar/父目录）、client 向导页作用域、waker 每 tick 重读 state（rebuild 生效）；证据 `R44-first-read.txt`、`R44-live-cleanup.txt`、`R44-plugin-tests.txt`。**R45 ✅（文档收口）**：块 8 收口文档、发布说明 `RELEASE_v0.3.0-beta.md`、README/CHANGELOG 0.3.0-beta 条目、走查清单；R44 遗留已于补测实机完成（见 R44）；插件 225 checks、JUnit 64、静态检查 0（沿用最新构建日志）。**R45 交付（用户 m16794「确认+github+桌面交付」）**：块 8 goal 已 complete（rev13）；GitHub tag `v0.3.0-beta` + Release 工作流产物（mod jar + 插件 tar.gz + SHA256SUMS）；桌面 `StoryWeaver-0.3.0-beta.zip`（含超详细安装教程）；README/CHANGELOG/RELEASE 文档升 0.3.0-beta。**块 9 已开工（用户 m16996 确认通过、指令模式默认关）：R46 API 模式核心进行中。**

块 2 结束汇报：完成 / 证据 / 偏差 / 遗留 / 下一块建议。**块 2 状态（2026-12-26）**：R6–R10 全部完成并已汇报；块 3 已由用户 m05047 确认开工（goal goal-0b0b9d7e-f01d-4130-a4b0-ba918b1dc208），R11 完成。

### 五轮块 3（R11–R15）：「mcbot 接入与试玩」（已完成；用户 m06563 确认）

| 轮次 | 目标 | 验收标准 |
|---|---|---|
| R11 | **安装 mcbot 插件**：拉取 `yuniko-software/minecraft-mcp-server`（Mineflayer + stdio MCP）并封装为 DSH bundle `dsh-plugin/mcbot-dsh`（`@deepseek-ai/dsh-mcp-client` stdio transport，node 用 DSH runtime 依赖），安装进 DSH | `plugin_manager install_bundle` 应用成功且 enabled；DSH 会话能看到 `mcp__mcbot__*` 工具 |
| R12 | **mcbot 功能测试**：runClient 世界「Open to LAN」，bot 加入；实测 `get-position` / `find-blocks` / `list-inventory` / `read-chat` / `send-chat` 等核心工具 | bot 真实进入 Forge 1.20.1 LAN 世界；读取类工具返回真实数据、`send-chat` 在玩家聊天栏可见；若 1.20.1 协议/Forge 不兼容（README 测试版本为 1.21.11）则记录错误并改试 AhmadTariq1337 或 Kagurazaka135 的分支，结论写 DEVLOG |
| R13 | **用 mcbot 试玩 MC（用户 m06058/m06097 调整：不追求下界，把现阶段能测的都测了）**：让 bot/我单纯玩这个存档，从现有世界一路玩到点燃并进入下界（采集、工具、挖矿、传送门材料、下界传送门）；顺便观察它卡在哪、对事件流的影响 | 真实游玩有记录（进度/位置/日志；进下界不再要求）；试玩观察（能做什么/卡在哪、bot 动作触发的 `chat`/`advancement`/`player_death` 入 `/events`）；结论写 DEVLOG |
| R14 | **mcbot 驱动真实事件验收**：用 bot 动作（聊天、采集、死亡、进度、任务完成）代替手工 `posttype` 触发 `/events` 与 waker，跑一次会话唤醒与播报 | 事件流出现真实 `chat` / `advancement` / `player_death` / `quest_completed`；waker 唤醒会话并播报；不再依赖手工桌面输入；证据入 DEVLOG |
| R15 | **mcbot 收尾与评估**：一键启动脚本 / bot 参数与 LAN 端口说明 / 排查记录；评估它对主线验收的接管范围；块 3 汇报 | 启动与排查文档齐备；块汇报并等用户确认块 4 |

块 3 说明：`mcbot` 是自用验收/试玩工具，不占 S1–S7 里程碑。 R13 验收经用户 m06058/m06097 调整：不追求抵达下界，把现阶段能测的都测了；R14 起以 AI FTB 主线测试（开启 narration/language 重启 + mcp-server/waker + bot 真实事件驱动）。

### 五轮块 4（R16–R20）：「配置页、快照回滚、韧性与阶段核对」（详案 2026-12-26 修订；用户 m06786 确认开工）

块方向：补齐 S5 遗留的「游戏内配置页」（按用户 m06754/m06786：YSM/TaCZ 式快捷键全屏界面，背景与控件 = 哥特中世纪 × Metro；替代原定的 Forge 内置配置界面）、闭合 S6 的「快照回滚」「桥/唤醒器韧性」「排查文档」，最后按 S1–S7 阶段结束线逐项核对并决定是否进入 S7。原 R18 的「FTB Teams 双人联机」顺延到块 5 R24（块 5 含产品插件化、插件配置页与双人联机），R20 的 S1–S7 核对如实标注该缺口。每轮纪律不变：先读 GOAL.md，轮首写 DEVLOG（目标/不做/验收），轮末证据 + DEVLOG + commit `R#:`；块内全部轮次验收通过、用户确认后才 complete 块 4 goal。顺序 R16 → R17 → R18 → R19 → R20（可依实机风险微调顺序，不改范围）。

| 轮次 | 子系统 | 目标 | 验收标准 |
|---|---|---|---|
| R16 | S5 配置页：mod 自绘快捷键全屏配置页 | 游戏内按快捷键（默认 F9，可改键）打开全屏配置页：哥特中世纪 × Metro 风格（自绘背景/磁贴控件，无原版灰按钮外观、无 Mods 菜单入口）；编辑 `settings.narration`、`settings.channels`、`settings.language`、`collectChat` 并「保存并生效」，高级页签校验桥接 host/port/token；关于页显示状态 | 实机 runClient：F9 打开（截图），改 narration/语言/频道/collectChat 保存后 `/state` 立即回读新值、TOML 落盘；非法端口/非回环 host/空 token 被拒并显示错误；Esc 关闭回游戏；按键绑定页可见 StoryWeaver 分类与可改的 F9；证据 `evidence/R16-*` + DEVLOG + commit `R16:` |
| R17 | S6 稳定性 I：快照与回滚 | 剧情书 / 任务书 / 配置 的「快照 → 破坏 → 回滚 → 在线生效」闭环 | 快照/列表/回滚经 MCP 实测；破坏 story.json / 新增章节后 restore + reload 与原状一致、坏 JSON 可恢复；无快照/越界报错；证据 `evidence/R17-*` + DEVLOG |
| R18 | S6 稳定性 II：桥 / 唤醒器韧性、去重、排查文档 | 游戏 / 桥 / DSH 任一段停启不丢事件与剧情；重复事件不二次唤醒；排查文档齐备 | mock 与实机验证：seq 纪元重置、>512 分页、quest 去重、会话丢失重建、失败不推进 lastSeq；停启桥/waker/游戏各一次续接正确；`docments/TROUBLESHOOTING.md` 入库；证据 + DEVLOG |
| R19 | S5 遗留：玩家聊天入口 / 播报频率 / 配置页扩展 / 配置 reload | 关闭块 2 遗留的 S5 设置项 | 玩家聊天 `!`（或 `/storyweaver ask`）→ `player_message` → waker → AI 回应；say/title 频率上限（`narration.cooldownSeconds` / `narration.maxPerMinute`）与 waker 最小唤醒间隔生效（`narration rate limited` 拒绝）；新字段并入 R16 配置页（磁贴/输入框）；`/storyweaver config reload` 从磁盘重读配置无需重启；language/channels 校验补齐；证据 + DEVLOG |
| R20 | 阶段收尾检查 | 按 S1–S7 阶段结束线逐项核对并做块 4 汇总，决定 S7 | DEVLOG R20 条目含 S1–S7 核对表（每项有轮次/证据或明确缺口；S6 的 FTB Teams 双人缺口标「块 5 R24」）；块 4 汇报；用户确认后 complete 块 4 goal；证据 `evidence/R20-*` + DEVLOG |

**R16 细案（mod 配置页：快捷键全屏 · 哥特中世纪 × Metro）**
- 入口（用户 m06754）：`RegisterKeyMappingsEvent`（mod 总线）注册 `KeyMapping`，默认 `GLFW_KEY_F9`、分类 `key.categories.storyweaver`、名称 `key.storyweaver.config`（lang zh_cn/en_us）；`TickEvent.ClientTickEvent`（END）且 `mc.screen == null && mc.player != null` 时 `consumeClick()` → `mc.setScreen(new StoryWeaverConfigScreen())`；不在 Mods 菜单加 Config 入口；按键出现在 选项→控制→按键绑定 可改。客户端代码只放 `com.storyweaver.client`，由 `FMLEnvironment.dist.isClient()`（或 `@Mod.EventBusSubscriber(value = Dist.CLIENT)`）保护，服务端不加载。
- 视觉（用户 m06786）：背景深炭/暗石（如 `#201C1A`、`#2A2521`）+ 暗角 + 左右分栏；哥特中世纪元素：砌石/尖拱/菱形饰线（黄铜金 `#C9A24B`）、牛血红 `#5A1F1F`、羊皮纸字色 `#E8DCC0`；Metro 元素：左侧竖排方形磁贴页签（常规 / 高级 / 关于；选中 = 金边 + 左侧色条 + 深棕填色）、平铺磁贴式自定义 Toggle（开 = 黄铜金底深字 / 关 = 暗石底灰字）、语言分段磁贴（zh_cn / en_us）、频道复选磁贴（chat / title）、底部「保存并生效」金底深字主按钮 + 「关闭」暗石描金次按钮；hover/focus 高亮；标题 `STORYWEAVER` 大写字距 + 页签标题双线菱形饰。绘制用原版 `GuiGraphics`（fill/hLine/vLine/渐变/文本 + 需要时自带少量 `assets/storyweaver/textures/gui/*.png` 自绘贴图，不引第三方库/资源包）；字体用原版 font，中文依赖 unicode 字体渲染（实机确认无方块）。相对布局适配窗口尺寸（编辑框 `EditBox` 在 `Screen.init()` 中按面板布局定位）。
- 常规页签：`settings.narration` 总开关；`settings.channels`（chat / title）；`settings.language`（zh_cn / en_us）；`collectChat`。保存：写运行时 `ConfigValue.set(...)` + 落盘（`ForgeConfigSpec.save()` 或对应 ModConfig 保存；实机核对 TOML 文件同步更新）；`/state` 立刻回读新值，无需重启（narration/language/channels/collectChat 均由请求时 get 读取）。
- 高级页签：桥接 host（仅回环：`127.0.0.1`/`localhost`/`::1`，否则拒存）、端口（1024–65535）、token（非空、默认掩码显示、可切换明文）；保存前校验，错误红字提示不保存；注明桥接三项改动需重启 runClient 并若用独立桥需重连 MCP 客户端。
- 关于页签：版本、桥状态（127.0.0.1:25585 在线与否）、世界名、在线玩家数、`/state` 关键字段；提示「F9 打开 · Esc 关闭」与「剧情预设提示词在 DSH 插件侧维护」。
- `story.preset`：按 m06744/m06754 的结论不在 mod 页出现（人格/提示词归 DSH 插件侧单源；保留 TOML 兼容字段并在注释/文档标注 dead）。`/storyweaver status` 不新增设置编辑，仅保留状态输出。
- 不做：不引第三方 GUI 库/新依赖/资源包；不改 mod HTTP 契约与 POST 语义；不把提示词编辑放进 mod 页；不做 Forge 自带配置界面（m06754 否定）。
- 测试与验收：`./gradlew test compileJava` 通过；runClient 实机：F9 打开截图 → 切页签 → 改 narration / language / channels / collectChat → 保存并生效 → `/state` 新值 + TOML 新值（截图 + 文本证据）→ 非法输入被拒（截图）→ Esc 关闭 → 按键绑定页看到 StoryWeaver 分类/F9 可改（截图）→ 恢复原设置。证据 `docments/evidence/R16-*.png/txt`、DEVLOG R16 条目、commit `R16:`。

**R17 细案（快照与回滚）**
- 新增 `bridge/snapshots.mjs`，在 25586 MCP server 上加 3 个工具：`snapshot_create {name}`、`snapshot_list`、`snapshot_restore {snapshot, scopes?}`。快照落 `mod/run/.snapshots/<world>/<name>/`：`manifest.json` + `story/story.json` + `ftb/quests/`（`chapters/*.snbt` + `data.snbt`）+ `config/storyweaver-common.toml`；world 名取自 `GET /state` 的 `world`；`name` 白名单 `[A-Za-z0-9_-]{1,64}`，越界/不存在返回错误。
- mod 新增 `POST /story/reload`：`StoryBook` 从磁盘重读（坏 JSON 返回错误且不破坏内存中的旧书）；任务书沿用 `POST /ftb/reload`；配置恢复后需重启 runClient（文档注明）。
- 不拍 `saves/` 整存档（区块 / level.dat 运行中复制不安全）：文档说明「关游戏后整体备份 `saves/`」。
- 测试：`bridge/test.mjs` 加快照往返 / 名字越界 / 缺快照；mod JUnit 加 `StoryBook` 重读与坏文件。
- 验收实机：建快照 `pre-r17` → 写新章 + 改剧情 + `reload` 生效 → 破坏 `story.json`（非法 JSON）→ `snapshot_restore` + reload → `story_get`/`ftb_list_chapters` 与快照前一致；证据 `evidence/R17-*` + DEVLOG + commit；`./gradlew test`、`node bridge/test.mjs` 全绿。

**R18 细案（桥/唤醒器韧性、去重与排查）**
- `waker.mjs`：
  1. 事件纪元：`/state` 的 `latestSeq < state.lastSeq`（游戏重启后 EventStore seq 归 1）→ 重置 `lastSeq=0`；state 增 `world` 字段，世界变化时新建会话。
  2. 分页：`/events` 单次上限 512 → 循环拉页（since 推进到最后一条 seq）直到返回不足 512，再筛 WAKE_TYPES。
  3. 去重：`quest_completed` 按 `code + 排序后的 players` 记入 state `wokenQuestKeys`（每纪元清空，上限 1000）；重复事件不再二次唤醒并打日志。
  4. 失败重试：`promptSession` 失败（会话丢失/DSH 错误）→ 清 `sessionId` 重建会话+选模型后重试一次；任何失败都不推进 `lastSeq`（下一 tick 重来）；`saveState` 改原子写（tmp + rename）。
  5. 日志带时间戳；mod/DSH 不可达只记错不退出；`start-storyweaver.sh` 确认三服务输出落 `scripts/.run/*.log`。
- 新增 `docments/TROUBLESHOOTING.md`：启动顺序与端口（25585 mod / 25586 MCP / LAN）、进程定位（Win32_Process 命令行匹配）、MCP 工具消失（`include:storyweaver-mcp` disable→enable）、waker 不唤醒/重复唤醒、config 不热重载、seq 归 1、日志与取证路径（`gradle-home/runclient*.log`、`mod/run/logs/`、`scripts/.run/`）、LAN 端口重取；README 加链接。
- 测试：`bridge/test.mjs` mock 覆盖纪元重置、>512 分页、quest 去重、会话重建、失败不推进、原子 state；实机停启 mcp-server / waker / runClient 各一次验证续接与唤醒正确。

**R19 细案（S5 遗留：聊天入口 / 播报频率 / 配置页扩展）**
- mod 配置新增（`StoryWeaverConfig`）：`narration.cooldownSeconds`（say/title 最小间隔，0=关）、`narration.maxPerMinute`（每分播报上限）、`chat.triggerPrefix`（默认 `!`，玩家对主持人说话前缀）；`/state` 暴露当前值；新字段并入 R16 配置页（常规/高级页签补「播报节奏」「聊天入口」磁贴/输入框，校验非负整数、前缀 1–4 字符）。
- `/storyweaver config reload`：从磁盘重读 `storyweaver-common.toml` 到运行时（无需重启 runClient；手工改 TOML 后可热生效）；`/storyweaver status` 显示语言/频道/频率/前缀概览。
- 玩家聊天入口：玩家聊天以 `!` 开头（或 `/storyweaver ask <text>`）→ mod 发 `player_message` 事件 `{player, message}`（前缀剥离）；默认 `WAKE_TYPES` 加 `player_message`；普通 `chat` 事件保留；bot 自说话不以 `!` 开头因此不触发。AI 用 say/title 回应。
- 播报频率：mod 侧 `/tool/say`、`/tool/title` 超过 `maxPerMinute`/`cooldownSeconds` 返回 `{ok:false, error:"narration rate limited"}`；waker 侧 `STORYWEAVER_MIN_WAKE_INTERVAL_MS`（默认 30000）内突发事件攒一批、到点一次唤醒；`DEFAULT_PRESET` 与 DSH preset 提示词同步更新（新增 player_message/频率说明）。
- 语言/频道：非法 `language`（非 zh_cn/en_us）拒绝；`channels` 过滤未知值；`/state` 回读。
- 测试：`bridge/test.mjs`（player_message 唤醒、频率节流、waker 合并间隔）、mod JUnit（频率/前缀解析）、实机（配置页新字段截图 + 改配置/reload 生效 + `!` 对话触发 AI 回应 + 节流拒绝）；证据 + DEVLOG。

**R20 细案（阶段收尾检查）**
- 不新建独立阶段报告文件（DEVLOG 是单一记录与证据入口）：S1–S7 核对表（里程碑 / 验收标准 / 对应轮次与证据 / 结论 通过或缺口 / 遗留）写进 DEVLOG 的 R20 条目，并同步 PLAN 进度表。
- 核对中已知缺口：S6「FTB Teams 双人联机」顺延到块 5 R24（如实标注）；其余未闭环项与风险列进该条目：世界存档不做在线快照（离线备份文档化）、keepInventory、mcbot 自用不占 S、DSH 0.3 engines 范围、AI ADD MODS 未动工。
- 块 4 汇报：完成 / 证据 / 偏差 / 遗留 / 块 5 计划；S7 迁移代价评估（Forge 1.20.1 → NeoForge 1.21.1：Gradle MDK → NeoGradle/ModDevGradle、mappings、FTB 四件套 1.21.1 版本与 DevRemap 重做、mineflayer/项目版本兼容、共享逻辑与 core 的影响面），待用户决定 S7 是否另起块。
- 验收：DEVLOG R20 条目含 S1–S7 逐项核对与证据或明确缺口；块 4 全部轮次验收 + 汇报，等用户确认后 complete 块 4 goal；证据 `evidence/R20-*` + DEVLOG + commit。

**块 4 假设与边界**
- 不引入新依赖（R16 仅用原版 `GuiGraphics`/`EditBox`/`KeyMapping` 与可选少量自绘贴图；R19 不用 Forge 配置界面）；R16 配置页替代原 R19 策划中的 Forge 内置配置界面（用户 m06754/m06786）；R19 的 `chat.triggerPrefix` 与 `!` 入口保持简单（单前缀，不做多前缀/正则）；FTB Teams 双人移块 5 R24；S7 迁移不在块 4 实施；快照不含区块/level.dat；每轮一次只做本轮目标。
- 块 4 goal 覆盖 R16–R20；用户 m06786 已确认开工，建 goal 后开始 R16；全部轮次验收 + 汇报 + 用户确认后 `update_goal complete`。

### 五轮块 5（R21–R25）：「桥并入 DSH 插件（产品化）+ 双人联机收尾」（规划 2026-12-26；用户 m07598 授权开工 2026-12-27）

**动机**：现在 `bridge/` 是独立 Node 进程（MCP server :25586 + waker + dsh-api）加手工启停脚本；「把工具递给 AI」和「盯住事件叫醒 AI」这两件事本质是 DSH 侧职责，最终产品不应多带一个中间层（另开端口、mint DSH cookie、多一套启停/排查）。目标形态只剩两件安装物：**Forge mod**（游戏内核：事件 / FTB / 剧情书 / 播报 / 游戏内配置页 / `127.0.0.1:25585` HTTP 契约）＋ **一个 DSH bundle**（`storyweaver` 预设 + 工具 + 插件配置页 + 工具/唤醒器，全在 DSH 进程或 DSH 拉起的子进程里）。mod 的 loopback HTTP 保留为稳定分界：插件只依赖它，不依赖 DSH 内部；mod 不认识 DSH，DSH 也不需要知道 FTB 细节。

| 轮次 | 子系统 | 目标 | 验收标准 |
|---|---|---|---|
| R21 | 插件产品化架构试定 + 插件配置页 | 读 `dsh-doc`/参考 `dsh-free-search`、`dsh-plugin-wallpaper-engine` 主流形态：确定 A 原生插件工具 vs B bundle 内 stdio MCP 子进程；`storyweaver-dsh` 变成真正插件模块：host 入口注册配置 schema（mod 地址/token 来源、waker 开关与唤醒类型/轮询/最小唤醒间隔、预设/人格文本设定、测试连接）+ `./client` 设置页注入 DSH Web 设置界面（schemastery Config + `ctx.settings.describe/mutate`；`inject = ["slots","commandUi"]`）；配置页可视、可改、可持久化 | 结论 A/B 入 `evidence/R21-*` + DEVLOG；DSH Web 设置里出现 StoryWeaver 插件页（截图）；改字段保存后生效并回读；「测试连接」调 mod `/state`；最小证据（工具走通 mod `/state`） |
| R22 | 工具层 + 唤醒器迁入 bundle | 13 个工具（`get_state/get_events/say/title/ftb_*/story_*`）按 R21 选型搬进插件（共用 mod HTTP 客户端；行为/错误语义不动）；轮询 `/state`+`/events` 的 waker 进程内化，带 R18 的纪元重置/分页/quest 去重/失败重试/原子 state 与 R19 的频率/最小唤醒间隔/player_message；状态存插件数据目录；唤醒走 DSH 运行时 API（无 cookie、无 `dsh-api.mjs`、无 25586） | 测试（由 `bridge/test.mjs` 迁移为插件测试，mock mod HTTP + mock DSH 运行时）覆盖工具与纪元/分页/去重/重建/频控；`storyweaver` 会话手动调用全部工具成功；实机真实事件唤醒一次 |
| R23 | 退休独立桥 + 打包分发 | 删 `bridge/` 独立进程入口（git 历史保留；测试与脚本客户端迁入 bundle）；`scripts/` 只留启动 runClient/验收用或删；bundle 单包安装（预设 + 工具 + 唤醒器 + 配置页）；mod 地址/token 来源定案（插件配置或读 mod 配置）；文档改为产品形态（安装 / 端口 / LAN / 排查） | 干净 profile 下 `install_bundle` 一次 + 放 mod 即用；无 25586 端口、无手工 node 进程；README / TROUBLESHOOTING 更新；证据 |
| R24 | FTB Teams 双人联机（产品形态） | 两个真实玩家客户端（Dev + Dev2；同机第二客户端 `runClient --args '--username Dev2'` 直连 LAN，不行则退化用 bot 并记录）组队；任务进度归属正确；主线双人跑通 | 两人进世界、各自看到任务进度与组队共享；Dev 完成任务 → `quest_completed` 带队伍与 players → 插件唤醒 → AI 播报两人可见 + 新章两客户端可见；截图/JSON/DEVLOG 证据 |
| R25 | 全链路复验 + 阶段结束线收口 + 块 5 汇报 | 真实游玩事件 → 插件唤醒 → AI 调工具写章节 + reload → 中文 say/title；故障路径（mod 未起、DSH 中途重启、LAN 端口变更）；S1–S7 核对收口；块 5 汇报 | 证据 `evidence/R25-*`；与 R14/R15 同等验收；S1–S7 全部通过；块 5 汇报等用户确认 |

- 不做：不动 mod 的 HTTP 契约（S7 迁移时插件零改动）；不引入 npm 新依赖（除 DSH 插件本身所需）；不把 DSH 会话/LLM 逻辑塞进 mod；mcbot 不并入产品插件（自用脚手架，保留）。
- 假设：DSH 0.3 插件 API 支持上述能力（R21 验证；失败退 B 方案并记录）；插件配置页跟随 DSH 主流（参考 `dsh-free-search` / `dsh-plugin-wallpaper-engine`：exports `./client`、inject slots/commandUi、settings schema + 路由）；`core/` 已是纯 Java 不动；插件区分：`storyweaver-dsh` 是**产品插件**，`mcbot-dsh` 是**自用脚手架插件**（不进产品安装物，不并入产品 bundle）。
- **产品人格/预设单源**：提示词人格文本归 `storyweaver-dsh`（预设/patch 或插件配置页）；mod 的 `story.preset` 仅兼容留档。
- 验收节奏：R21 → R22 → R23 → R24 → R25；块 5 汇报后经用户确认再新建下块 goal。

### 五轮块 6（R26–R30）：「AI FTB 的可控性、安全、质量与学习」（用户 m09155–m09188 规划 2026-12-27；S7 移至块 7）

**动机**：块 5 收口后两件安装物已成型（Forge mod + storyweaver-dsh），但用户指出一组一直没被系统考虑的问题：两端 GUI 太简陋，玩家需要更底层、权限更多的高级设置页；大型整合包下 AI 会不会乱改 FTB、剧情质量如何、能否与原 FTB 路线嵌合；能否感知其他 mod 的事件与 mod 本身；生成的 FTB 任务要有明确且可调的奖励物品与时机规则；与玩家对话的频率、事件并发时派新任务的频率能否调；AI 还要响应玩家发送的消息；AI 应能随使用逐渐变好（经验沉淀而非模型微调）；面向不想细调的玩家提供一键风格预设；并要求让 AI 学会任务条件（前置任务等）的运用。块 6 解决这些；S7（1.21.1 NeoForge）按用户 m09155 移到块 7。

**测试样本整合包**：块 6 需要一份 1.20.1 Forge + FTB Quests 任务书 + 多 mod 的大型整合包样本（含既有任务章节/任务/奖励，供 R27 写保护与嵌合、R28 ID 校验与 mod/事件感知、R29 质量门与学习对照、R30 全链路复验反复使用）。样本独立存放（`tools/samples/<pack>/` 副本或独立游戏目录），每次实验从模板副本重置；优先用用户提供的目标整合包（仓库名「拼好整合包」），否则 R26 内选型（候选 All the Mods 9 等，先验证下载可达）并记录版本与哈希。块 6 期间不污染 `mod/run` 开发世界；样本接入用独立 run 目录或副本。若样本下载不可达，则退化用本地现有世界 + 人工构造的多章任务书样本并在 DEVLOG 记录。

**不做**：NeoForge 迁移（块 7）；AI ADD MODS；换 bot 工具层；模型权重微调（学习仅做经验库/提示注入/校验规则）；把 DSH/LLM 逻辑塞进 mod；不改既有 mod HTTP 端点的语义（只新增端点/字段，保持向后兼容）；不做专用服务器。

**假设与边界**：两端预设目录集中定义（同一份名称/数值/说明，插件侧与 mod 侧各自应用自己那侧参数；插件页一键套用经新 mod 配置接口同时写 mod 侧，mod 未连则只改插件侧并提示）；连接项（host/port/token）不属于预设；特殊标签清洗在非 Dev 预设下对 say/title 生效、只保留纯文本/统一前缀；经验库为世界级数据 + 版本/回滚/上限；FTB 条件/奖励/时机以 1.20.1 FTB Quests 2001.4.22 jar 真实字段为准（无 1.20.2+ 独立 condition 对象）；AI 写 FTB 默认只能写 AI 归属章节，原章节写保护，放开需显式高级开关+自动快照；质量门失败不写入。

| 轮次 | 子系统 | 目标 | 验收标准 |
|---|---|---|---|
| R26 | 高级设置页 + 一键风格预设 + 频率/对话策略 | 两端配置页升级为可细调的高级设置（分组/页签）：事件感知开关矩阵、FTB 写入权限（关/只写 AI 章节/允许覆盖原章节）、聊天响应模式（全部/仅前缀/关闭，前缀可改）、对话回复频率、唤醒合并窗口与最小间隔、新任务生成冷却与每轮/每小时上限、奖励规则预设、学习库开关/管理入口、调试项（含特殊标签保留/剥离开关）；同一参数在 `/state`（mod）与 `/api/storyweaver/describe`（插件）暴露并校验回读。预设目录集中定义 8 个一键风格：炉边陪伴、守夜人·标准、长线史诗、硬核挑战、安静低打扰、防火女、抽象派（破坏性预警）、Dev 模式（带全部特殊 token/调试信息，仅开发用）；点选即套用且显示将改项、可撤销，不碰连接项；非 Dev 预设的 say/title 清洗为纯文本（统一前缀 `[DS]`，如 `[DS]你得去找点铁了`；`[seq N]`/`<debug>`/`[[...]]` 等特殊标签剥离，Dev 保留）；聊天触发“全部/前缀/关闭”与回复/派新任务频率逻辑落地（过滤 bot 自身/系统消息，事件并发批合并与上限）。 | 两端高级页实机截图/字段往返（保存→回读、非法值拒绝）；8 预设逐一应用后两端数值正确、可撤销、连接项不变；Dev 保留标签 vs 非 Dev 清洗在实机 say 验证；全聊/前缀/关闭触发与回复频率、新任务生成冷却/上限在 mock/实机验证；**严格语言校验**（用户 m09884）：按 language 设定——zh_cn 拒纯英文/低中文占比、en_us 拒任何中文字符，say/title 不符抛错让 AI 重写，prompt+persona 同步【语言严格】条款；单测通过；证据 `evidence/R26-*` |
| R27 | FTB 写安全 + 条件语汇 + 嵌合 | AI 章节归属清单（如 `<world>/ftbquests/storyweaver-manifest.json`，记录 AI 写入的章节/文件名/时间）；`writeChapter` 默认仅允许创建/修改 AI 归属章节，非 AI 章节覆盖被拒并返回明确错误（高级开关可放开，需显式确认）；写前自动快照（复用快照机制）+ 返回 diff 摘要（章节/任务/依赖变化）+ 审计日志；写一份 FTB 1.20.1 任务语汇手册（`storyweaver_ftb_guide` 工具 + 预设摘要）：`dependencies`、`dependencyRequirement`、`minRequiredDependencies`/`maxCompletableDeps`、`optional`、`canRepeat`+`repeatCooldown`、`requireSequentialTasks`、`progressionMode`、`hideUntilDepsComplete/Visible`、`hideDetailsUntilStartable`、`invisibleUntilCompleted`、`quest_links` 等真实字段与取值/示例；`writeChapter` 扩展支持这些字段；校验器：引用的前置任务 code 必须存在（原任务或同批）、无循环依赖、条件不会不可达、字段合法；AI 先读任务图（现有 ftb_list_chapters/quests 的 code）再设计；支持依赖原整合包已有任务 code 嵌合原路线。 | 在现有 7 章 19 题 + 测试样本上：覆盖原章节被拒（或需显式开关）、AI 章节可写可改；写前自动快照生成并可 restore；生成带前置/隐藏/可选的章节→reload 后任务书可见、前置未完成时隐藏/不可开始；循环依赖/不存在的前置 code 被校验拒绝；依赖原任务 code 的嵌合任务可用；手册工具被 AI 调通；单测+实机证据 `evidence/R27-*` |
| R28 | 奖励与时机规则 + 感知其他 mod 与事件 | `writeChapter` 支持显式奖励与可调时机（先按 2001.4.22 jar 字段实现并验证）：奖励至少 item / xp / xp_levels / loot / choice（其余如 random/all_table/command/custom/advancement/stage/toast 按可行性与校验能力开放），奖励字段含数量/随机加成/自动领取（autoclaim）/排除一键领取等真实字段；奖励规则预设与上限（物品白名单/黑名单、数量/经验上限、领取时机默认）可调；任务/章节时机规则可调：前置满足后显示、完成前置才显示、隐藏/可选/可重复/冷却/顺序任务、章节可见性与 progressionMode 等；物品/实体/维度 ID 必须存在于当前注册表/整合包（校验）；`/state`（或新端点）暴露已加载 mod 列表（id/名称/版本，AI 上下文按需摘要）；事件感知扩展 Forge 事件（每类可配开关，默认高噪声关/采样+聚合）：维度切换、合成、熔炼、拾取/获得物品、击杀（含 Boss/新 mod 怪，记录 entity id）、睡眠、夜晚/黎明/新一天、方块放置/破坏；新事件类型入 `/events`，默认 `WAKE_TYPES` 仍为六类、新类型可加入。 | 生成带 item/xp 等奖励 + 时机条件的任务：实机完成并在游戏内成功领取/获得奖励（物品/经验/进度记录），违规奖励被校验拒；`/state` mod 列表与 mods 目录一致；各新事件触发一次进入 `/events`，关闭开关后不采集；高频事件聚合/采样阈值生效；单测+实机证据 `evidence/R28-*` |
| R29 | 生成质量门 + 学习闭环 | 质量门（写入前统一校验）：ID 存在性/数量合理/奖励合规/依赖合法/路线嵌合/不重复/文案长度/非空任务；失败返回具体字段与原因给 AI，允许重试 N 次（可调），仍失败不写入；提示词升级（先提纲/检查表：读任务图+进度+故事记忆+经验库→生成→自检）；质量评估清单（固定场景/字段：一次通过率、重试次数、错误类别）。学习闭环：世界级经验库（`saves/<world>/storyweaver/` 下，版本化/可回滚/条数上限/定期压缩）；原生工具 `storyweaver_learn`（或 remember）写入经验条目（kind：玩家偏好/世界事实/踩坑/有效套路；带 tags、证据、置信度、状态）；复盘：每轮唤醒/每章收尾由 AI 依据校验结果、FTB progress 差值、玩家反馈（player_message）提炼 0–2 条；注入：每轮 prompt 注入相关经验（按标签/相关性，限条数/token）；护栏：高影响/低置信进入待审、可编辑/停用/清空/回滚、学习开关可关、不覆盖安全规则；指标记录（唤醒/写章成功失败重试/章节完成率/玩家响应率延迟）存插件数据可查。 | 坏输入被质量门拒绝并反馈重试（mock/单测）；经验库读写/注入/上限/回滚/待审单测；实机“越用越好”对照：同一场景两次生成（第一次出错或玩家纠正→复盘写入经验→第二次不再犯，校验一次通过/错误类别对比）；玩家消息被提炼为经验；指标有记录；证据 `evidence/R29-*` |
| R30 | 全链路复验 + 阶段收口 + 块 6 汇报 | 以测试样本整合包实机：真实事件→唤醒→AI 按预设（非 Dev，标签已清洗）写一章（含前置/奖励/嵌合原路线）→自动快照+质量门通过→reload→双端可见；再做一次学习对照；故障路径抽测（坏章节/校验失败/回滚）；S1–S7 核对（S7 标注移至块 7）；块 6 汇报 | 证据 `evidence/R30-*`；全链路数据与截图；S1–S7 核对表；块 6 汇报等用户确认；全部轮次验收后建下一块 goal |

- 验收节奏：R26 → R27 → R28 → R29 → R30；块 6 goal 在用户确认开工后创建，覆盖全部五轮；块 6 汇报经用户确认后再 `update_goal complete`。
- 后续：块 7（R31–R35）工程质量 + 奖励/任务线组 + 逆转未来兼容性 + GitHub 主页/beta（用户 m11957，见下）；块 8+ 待与用户再定（S7 已按 m11996 移出排期，列为 beta 后 backlog；AI ADD MODS 不排期）。

### 五轮块 7（R31–R35）：「工程质量、奖励与任务线组、兼容性实测、GitHub 主页与 beta 发布」（用户 m11957，2026-12-28；含 m09894 工程质量专题 + m10506 留言）

**动机**：用户 m09894 要求块 6 后补「代码质量与工程规范保障」并上网学习大型典范开源项目；m10506 留言要求修缮 GitHub 主页并发布 beta release；m11957 进一步指定三项：① 工程质量专题；② GitHub 主页 + beta release；③ 主流 mod/热门整合包兼容性测试就用「逆转未来」样本——测会不会崩溃、LLM 能不能感知模组内容；并加三项功能：增强基础奖励幅度、学习奖励模组物品、FTB 设置大章（任务线组）。

**不做**：S7 1.21.1 NeoForge 迁移（用户 m11996 移出块 8，列为 beta 后 backlog，不占轮次预算）；AI ADD MODS（块 9+）；不改既有 mod HTTP 契约语义（只新增字段/端点）；静态检查不引运行时依赖；不破坏原整合包任务书（AI 默认只写 AI 归属章节）；不把含旧凭据的历史公开（beta 发布前检查）。

| 轮次 | 目标 | 验收标准 |
|---|---|---|
| R31 | 代码质量与工程规范保障专题（含大型开源项目调研）：静态检查（Checkstyle + SpotBugs，镜像可达；ErrorProne 视可达性/收益可选）、`scripts/check.sh` 一键门禁、补强自动化测试（BridgeServer/FtbQuests 可测化或启动自检）、CI（可行则加）、仓库卫生（不做无谓格式化大重构） | 调研笔记 `docments/QUALITY.md`（典范项目做法+可落地项）；`scripts/check.sh` 单命令通过；静态检查报告；新增测试数与 JUnit/插件 checks 全绿；证据 `evidence/R31-*` + DEVLOG + commit `R31:` push |
| R32 | 奖励增强 + 模组物品奖励学习：上调基础奖励幅度（config/预设/prompt 推荐幅度）；让 AI/系统学习模组物品（`/state` 或新端点暴露模组物品候选/常见奖励物品，从已加载注册表/原任务奖励采集；`storyweaver_learn`/guide 能利用；模组物品作奖励实机通过并被领取） | 实机（样本整合包）用模组物品作奖励写章并被玩家/命令领取；`/state`（或新端点）返回模组物品候选/规则生效；单测+插件 checks 全覆盖；另并入用户 m12232/m12247 会话分组需求（插件 workspaceRegistry 自动建 StoryWeaver 工作区、waker 以 workspaceId 创建、既有同 cwd 会话一次性 attach）；证据 `evidence/R32-*` |
| R33 | FTB 大章 / 任务线组（chapter groups）：读/写 group（chapter_groups.snbt + chapter 的 group 归属），AI 可新建/归类 AI 章节到新大章；写保护/快照/审计/diff 覆盖 group；`storyweaver_ftb_guide` 语汇 + 质量门 + 读工具显示 group | 实机样本整合包：AI 新建大章并把 AI 章节归入，任务书侧栏可见；原 48 章组不变；非法组/无权改组被拒；快照回滚含 chapter_groups；证据 `evidence/R33-*` |
| R34 | 逆转未来样本兼容性 + 模组内容感知实测：崩溃/稳定性测试（加载、长时运行、高频事件、waker/工具调用）；LLM 模组内容感知（mods/dimensions/物品/实体/任务书内容、在 AI 章节中引用模组专属内容并验证），感知缺口增强（如 mod 内容摘要端点）；记录异常与修复 | 样本实机无崩溃/致命错误（日志摘要与异常记录）；AI 写出的章节/任务引用模组物品/维度/实体并可验证（`/ftb/quests`、reload、任务书截图）；感知输出证据；偏差如实记录；证据 `evidence/R34-*` |
| R35 | GitHub 主页修缮 + beta release + 阶段收口：README/主页（简介/特性/安装/截图/配置/兼容性/已知问题/许可证/致谢/路线/Beta 说明）、CHANGELOG、版本号与打包产物（mod jar 0.2.0-beta? + 插件包）、GitHub Release/tag（实测可达性，凭据不足则记录）、S1–S7 核对更新、块 7 汇报 | GitHub 主页/文档实际更新并推送；tag/Release 或受限说明；打包产物校验（jar 可加载）；块 7 汇报（完成/证据/偏差/遗留/下一块建议）；证据 `evidence/R35-*`；等用户确认后 complete 块 7 goal |

**预算精简（用户 m11988/m11996）**：1.20.1 Forge 仍是主战场、S7 迁移难度不大可缓做；块 7 内 R31 只上 Checkstyle/SpotBugs + 关键单测 + check.sh + CI（不做无谓格式化大重构），R34 仍只围绕逆转未来（不扩样本），R35 合并 GitHub 主页/beta/收口；省下预算给 R32/R33 新功能与 beta 打磨。

- 验收节奏：R31 → R32 → R33 → R34 → R35；块 7 goal 覆盖全部五轮；块内不 complete，块末汇报经用户确认后 `update_goal complete`。
- **m10506 留言归档**：“”此处是老板写的，待编辑：第六块完事了你记得修缮一下github主页然后发布一版beta release，然后一个待商议的项是广大各类主流mod和热门整合包的适配性和兼容性的测试不知道多会做比较好
  - 已读 m10506 与 m11957：GitHub 主页修缮 + beta release 排入 R35；兼容性测试已由 m11957 定为「用逆转未来样本做」排入 R34。

### 块 8（R37–R45，九轮）：「产品化：StoryWeaver · AI 导演」（用户 m13806/m13810/m13811/m13814/m13815 确认开工；不强行卡五轮）

**动机**（用户 m13785/m13789/m13796/m13799/m13802）：产品化不足（轻度玩家难用；DSH 官方源 / Modrinth 上架由用户做，我负责产品本体与素材齐备）；AI 章节与作者章节平级违和、未告知主线支线、编造剧情；两侧设置不够细而通俗；预设角色质量差；「炉火协议/住在火边」等说辞要统一为 **AI 导演**。

**本块固化规则**：① 作者内容是只读的；四层模型 = 作者主线 / 作者支线 / AI 自写支线 / AI 追加节点。② 只能向作者章节追加**可选子节点**，且仅当锚点**已完成**或**依赖已满足 + 任务已可见可开始**；只增不改、锚点完成后可见、奖励为选项；禁止重写/删除原节点、提前追加、冒充作者主线、AI 另起与作者主线平级的主线。③ 主线/支线地图参考酒馆（SillyTavern）LLM RP 圈的 **记忆神殿 / 世界书（World Info·Lorebook）/ 剧情书** 结构（用户 m13806；称呼统一为「世界书」，m13810）：作者侧 世界书+剧情书 只读，AI 侧 记忆神殿 可写，检索注入走关键词+标签/相关度+预算。

**默认值（用户 m13814 确认）**：版本 **0.3.0-beta**；默认角色 **防火女**；写作范围默认 **四层全开**（AI 支线 + 追加作者主线/支线）；追加节点默认 **允许小奖励、可关**；默认话量 **标准**；首次通读在 **首次进世界自动触发**（可跳过，设置里可重建）；检索先做 **关键词+标签**（不引向量/新依赖）。

**附加任务（m13815，不划到轮内，做了即可）**：修改 GitHub 主页（README）声明本模组最终效果受所用 LLM 模型决定，开发基准模型为 `deepseek-v4.1-flash-1214`，且 LLM 特性导致质量天然浮动。

| 轮次 | 主题 | 目标 / 关键改动 | 验收标准 |
|---|---|---|---|
| R37 | 世界书 + 剧情书 | AI 通读全任务书（分页读取）生成：**世界书**条目（人物/地点/势力/物品/概念/规则/历史/术语；名称、关键词 keys、正文、来源 chapter/quest/mod、剧透等级=按节点解锁状态、常驻或关键词触发、优先级、启用开关；作者只读）；**剧情书**（AI 一次性自动分类主线卷/支线卷/教程；各章摘要、关键节点、前置链；动态状态实时取自任务书进度——已解锁/进行中/已完成/已见未见）；缓存于 `<runDir>/saves/<world>/storyweaver/codex.json`，可重建、可人工修正；未解锁内容不注入；自动通读触发 + 可跳过可重建 | 样本 48 章出可追溯的世界书+剧情书（主线/支线分类合理）；每条来源可追、未解锁内容不被注入；重建/修正可用；单测+插件测试+实机证据 `R37-*` |
| R38 | 记忆神殿 | 三层记忆：短期（本轮事件/对话缓冲→自动整理）、中期（按章/按日剧情摘要时间线）、长期（实体卡/关系/事实/偏好/踩坑条目）；AI 可写记忆（来源/置信度/重要度/状态 active·pending·disabled·archived/关键词）；作者只读区与 AI 记忆分离；查看/编辑/停用/删除/清空/回滚；迁移 `story.json` 摘要与 `learnings.json` | 记忆条目可写可管可回滚；作者世界书不可被改；旧数据迁移不丢；单测+实机证据 `R38-*` |
| R39 | 世界书式检索注入 | 每次唤醒 = 常驻（世界总览、当前章节、进度）+ 关键词命中条目 + 近期相关记忆；按条数/token 预算裁剪；每条带「来源 + 作者世界书/AI 记忆 + 剧透等级」标签；默认只注入已解锁/可见；`storyweaver_recall` 类工具；waker 接入 | 玩家消息命中关键词时相关条目进入提示（transcript 证据）；预算/剧透过滤生效；提示词反映；证据 `R39-*` |
| R40 | 四层内容模型 + 追加节点 | 四层叫法与规则贯通 prompt / guide / schema / 质量门 / 工具；向作者章追加可选节点：锚点判定（已完成 或 依赖已满足+可见可开始）、只增不改原文、锚点完成前隐藏、optional、追加奖励配置选项、快照/diff/审计/回滚；AI 自写支线保持 AI 归属 | 样本追加成功且 diff 仅新增；未解锁/未完成锚点、改原节点被拒；锚点完成后可见；回滚一致；证据 `R40-*` |
| R41 | 剧透/文风门 + 7 角色卡 + 试听 | 剧透门（播报/章节不得泄漏未解锁世界书与剧情书内容）；文风门（长度/感叹号/模板腔禁语/复述检测/每唤醒 say 上限/沉默规则）；7 角色卡（相对 R26 现有 8 预设的调整口径，用户 m14819）：**新增「网文系统风」「空角色（自定义起点）」；删除「安静低打扰」「抽象派」；「长线史诗」并入「守夜人」不再单列；保留「炉边陪伴」「硬核挑战」「DEV（调试，保留 `[seq]`/`<debug>`/`[[...]]`）」；默认角色仍为「防火女」，按《黑暗之魂3》防火女的设定与气质做，不并抽象派**；最终 7 卡 = 炉边陪伴、守夜人（并长线史诗）、硬核挑战、防火女（默认，按魂三，不并抽象派）、网文系统风、DEV、空角色；完整卡片+正反例+试听 3 句 | 违规播报/章节被拒并要求重写；角色切换可感知；试听可用；单测+实机证据 `R41-*` |
| R42 | 两侧设置重构 + 文案清扫 | 按玩家问题拆设置：角色 / 何时开口 / 写作范围（四层开关）/ 尊重整合包（地图查看、考据严格度）/ 播报 / 记忆神殿 / 高级诊断；F9 可滚动分页；DSH 插件页全量+连接诊断；共用一份设置清单（名称/默认/说明）；**现行文案统一「StoryWeaver · AI 导演」**（历史日志不改） | 初始界面无工程词；两侧名称/默认一致；每个开关实机生效；F9 与插件页截图；文案清扫结果；证据 `R42-*` |
| R43 | 管理面板 + 状态卡 | 世界书/剧情书/记忆管理面板（查看/编辑/停用/清空/回滚/重建通读）；状态卡、暂停/静音/停止写作；旧世界数据兼容迁移 | 管理操作实机可用；兼容迁移验证；证据 `R43-*` |
| R44 | 首启安装向导 + 一键善后 | 首启向导（扫描 PCL/官方启动器实例→依赖检查→一键复制 mod jar/自动 runDir/token/工作区/预设会话→状态卡）；首次进世界欢迎提示、首次通读自动触发（可跳过可重建）；一键清理 AI 内容/记忆/地图并备份；人话报错+诊断导出 | 零命令行/TOML 从安装到第一句播报（模拟干净环境）；清理后回到安装前状态；证据 `R44-*` |
| R45 | 轻度玩家验收 + 收口 | 10 分钟轻度玩家端到端走查（发现→安装→首启→防火女默认→通读→播报→追加节点→设置→回滚/清理→卸载）；全量回归（JUnit、插件测试、Checkstyle/SpotBugs、CI、样本 0.3.0-beta 装载）；README/CHANGELOG/RELEASE/截图/上架素材齐备；块 8 汇报 | 走查记录+证据齐备；门禁与 CI 全绿；等用户确认后 complete goal |

**不做**：重写/删除作者原节点与原文、提前追加、改历史 DEVLOG、模型微调、S7 NeoForge、AI ADD MODS、把 DSH 逻辑塞进 mod、公开旧凭据；上传 DSH 官方源 / Modrinth 由用户负责。

**测试样本**：`D:\PCL\.minecraft\versions\逆转未来2.3.3`（冻结副本 `D:\JAVA项目\tools\samples\逆转未来2.3.3`）；独立 run 目录，不污染 `mod/run`。

### 块 9（已确认开工，v2，R46–R51，六轮）：「易用性（拆箱即用 + 设置页大改）+ API 模式 + 创哥/理赔 + 指令模式」（用户 m16964 草案；m16989 修订；m16996 确认通过并开工，指令模式默认关）

**动机**（用户 2026-12-29 `docments/老板留言.txt`）：易用性提升上日程、尽量拆箱即用（产品化一部分）；API 模式开始做，自己填 key 就能用；人格和奖励幅度各新增一套：「创哥」人格（极其 OP、任务炸裂、奖励倾向离谱）与「理赔」奖励倾向（奖品丰厚到荒谬），面向用户不加特殊描述；AI 自动响应播报最好给出下一步任务建议；按数轮播报优化预设提示词（防火女味道怪，其他角色未试）；新增指令模式：AI 可直接使用 MC 命令；已知问题等 0.3b 实测后用户补充。

**用户修订（m16989）**：①API 模式需要“不装 DSH 的独立宿主”；②独立宿主形态可以，但**启动要由 mod 内完成**（在游戏里一键启动/自动拉起，不在文件夹找 cmd 双击）；③两侧设置页要大改；④新角色卡和奖励等级不要卡太死，尽可能 OP/炸裂；⑤指令模式白/黑名单做成可编辑项——白名单默认留空、黑名单默认填入危险指令，删除黑名单条目时给提示确认，黑名单命令直接拒绝、不申请（与写作范围-物品奖励黑白名单同款）。

**本块固化规则（v2，已确认）**：
- API/独立模式与 DSH 插件模式并存，共用工具/门禁/提示词/记忆/状态/预设；DSH 模式零回归。独立模式无需 DSH：便携运行时 + 宿主 `storyweaver-host` + 本机设置/向导页；由 mod 在游戏内一键启动/自动拉起宿主（F9 按钮/进世界自动），不要求玩家找 cmd。
- API key 只写不回显、不进日志/仓库/Release，UI 掩码 + 测试连接；默认 OpenAI 兼容 Chat Completions（base URL / model 可配，填 key 即用）。
- 「创哥」「理赔」界面仅显示名字、不加特殊描述；且不要用紧 cap 卡死：只保留游戏必需的序列化/合法性边界 + 危险物品黑名单；理赔档将 mod 奖励上限调到允许的最大值、提示词鼓励荒谬丰厚；创哥风格门显著放宽/接近不拦，鼓励 OP、炸裂任务与离谱奖励。
- 指令模式：`commands.enabled`（用户 m16996：默认关、可开）+ 可编辑 `commands.whitelist`（默认空 = 不启用白名单限制）+ 可编辑 `commands.blacklist`（默认填入危险指令，实施时定稿，如 stop/ban/ban-ip/pardon/op/deop/kick/whitelist/reload/debug/jfr/function/datapack/save-off 等）；黑名单命中直接拒绝并给出人话原因（无申请/审批流程）；删除黑名单条目时 UI 给一次提示确认（不锁死，删后生效）；白名单非空时仅允许名单内命令（黑名单仍优先）；`execute ... run` 等嵌套命令按嵌套根解析；全部执行进审计；不能绕过 FTB 写保护（演出/场面用命令，任务推进走 FTB 工具）。
- 两侧设置页大改：mod F9 + 导演侧（DSH 插件页 / 独立宿主本机页共用同一份 catalog 与界面结构）统一信息架构，覆盖模型与连接（API/DSH/独立宿主状态与启动开关/测试连接）、角色与风格（含创哥/试听/播报下一步提示）、何时开口、写作与奖励（写作范围 + 奖励档位含理赔）、指令模式（开关 + 白/黑名单编辑器 + 删除提示）、尊重整合包、播报、记忆神殿、高级与诊断（桥/事件/采样/硬上限/导出诊断/管理入口）；F9 侧栏/滚动适配新类别；文案玩家向、无工程词。
- 播报优化：自动响应播报给出下一步任务建议（已解锁/进度相关、不剧透、自然口吻、禁机械重复）；按 0.3b 日志重构 7 卡 + 创哥提示词（重点防火女：去重复/减省略号与过度文艺/长度与正反例），试听同步。
- 不做：重写/删除作者原节点与原文、改历史 DEVLOG、模型微调、S7 NeoForge、AI ADD MODS、把 DSH 逻辑塞进 mod、公开旧凭据、Electron/Tauri 重壳、上传 Modrinth/DSH 官方源（用户做）。

**用户 m16996 确认**：块 9 六轮编排通过并开工建 goal；指令模式默认关；0.3b 实测已知问题清单待 R51 前汇总（不明确先记录暂跳）。

| 轮次 | 主题 | 目标 / 关键改动 | 验收标准 |
|---|---|---|---|
| R46 | API 模式（核心） | 抽「模型会话宿主」抽象：`modelSource = dsh / api`；API 宿主走 OpenAI 兼容 `/chat/completions`，自填 base URL/model/key（secret 掩码 + 测试连接、超时/每唤醒步数上限）、系统/用户提示复用 buildPrompt、工具 schema 复用 26 工具并多轮 tool_call 回收、错误人话、API 对话/摘要落 `storyweaver/api-*`（不污染 DSH 会话）；DSH 模式不变 | mock OpenAI 兼容服务单测（工具多轮、超时、步数上限、无 key/错 key 人话报错）；describe/catalog/diagnose 不回显 key；实机 waker 用 API 模式完成「事件→工具→say/title」（真实 provider 若用户给 key，否则 mock 实机 + 记偏差）；DSH 225+ checks 回归；证据 R46-* |
| R47 | 拆箱即用（独立宿主 + mod 内启动 + 一键安装） | 核心（工具/门禁/waker/catalog/管理）与 DSH 运行时解耦；独立宿主 `storyweaver-host`（便携运行时 + 本机设置/向导页，API 模式）；**mod 内一键启动/进世界自动拉起宿主**（F9 显示宿主未安装/未启动/运行中/端口，可启动/停止/打开导演设置页，自动发现路径或首次释放）；分发方案先 spike（便携运行时随包/首次释放的体积、许可与零手动步骤）；一键扫描/安装 mod jar/自动 runDir/token/首启；桌面 zip + 教程 | 无 DSH 环境（隔离 DSH 路径 + 全新实例）从游戏内启动宿主→填 key→一键装 mod→进游戏首句播报全链路；F9 宿主状态/一键启动/自动启动可用；向导/清理/诊断；DSH 插件回归通过；记录包体积/启动耗时；证据 R47-* |
| R48 | 创哥 + 理赔 + 播报下一步 + 提示词优化 | 角色卡第 8 卡「创哥」+ 一键预设（极 OP/任务炸裂/奖励倾向离谱，风格门大幅放宽）；奖励幅度新档「理赔」（提示词+预设+mod 奖励上限抬到允许最大值/必要序列化边界，界面无特殊描述，黑名单危险物品保留）；播报硬规则：自然收尾给下一步任务建议（不剧透/不机械重复）；按 0.3b 实机日志调校 7 卡（重点防火女）与试听；质量门/奖励校验适配 | 创哥/理赔在 UI 可选、试听/预设生效；实机产生炸裂任务/离谱高奖励且过质量门 + mod `RewardRules` 并成功领取；播报含自然下一步建议实机+单测；提示词前后对比与 0.3b 日志引用；证据 R48-* |
| R49 | 指令模式（AI 用 MC 命令） | mod `commands.enabled`（用户 m16996：默认关，可开）、`commands.whitelist`（默认空）、`commands.blacklist`（默认危险指令，均为可编辑列表，同物品奖励黑白名单）；`POST /tool/command` 经服务器命令分发执行；黑名单直接拒绝（不申请/不审批）、白名单非空仅允许名单且黑名单优先；嵌套 `execute ... run` 按根解析；结果回传 AI；审计 `storyweaver-audit.jsonl` 增 command 行；AI 工具 `storyweaver_run_command`；waker 提示「演出用命令、任务推进走 FTB，不绕过写保护」；`/state` 暴露设置 | 实机：safe 常用命令成功回传；默认黑名单命令直接拒绝且无申请流程；白名单生效；删除黑名单条目（UI/API）有提示确认、删后可执行；嵌套绕过被拦；审计落盘；AI 工具演出与 FTB 任务互不绕过；单测+实机证据 R49-* |
| R50 | 两侧设置页大改（F9 + 导演页） | 统一信息架构与共用 catalog：mod F9 与 DSH 插件页/独立宿主设置页同结构——连接与模型（API/DSH/独立宿主状态+启动/停止+测试连接）、角色与风格（含创哥/试听/播报下一步）、何时开口、写作与奖励（含理赔档位/奖励上限）、指令模式（开关+白/黑名单编辑器+删除黑名单提示确认）、尊重整合包、播报、记忆神殿、高级与诊断（桥/事件/采样/硬上限/导出诊断/管理入口）；F9 侧栏/滚动适配新类别；文案玩家向、无工程词；保存校验/回滚保持 | 初始界面无工程词；两侧名称/默认一致（parity=0 mismatches）；每个新增开关/黑白名单/API/宿主按钮实机生效（F9 与导演页）；删除黑名单提示；F9 与导演页截图；证据 R50-* |
| R51 | 0.3b 反馈修复 + 全量回归 + 0.4.0-beta 交付 | 汇总用户 0.3b 实测反馈（已知问题清单；未明确先记录）逐项修复或记录；全量 JUnit/插件 checks/Checkstyle/SpotBugs；样本整合包端到端（独立/DSH + API、创哥/理赔、指令模式）；版本 0.4.0-beta（mod jar/插件/独立包）、RELEASE_v0.4.0-beta.md、GitHub Release v0.4.0-beta（tag 推送）、桌面 zip + 教程更新（API/独立宿主与 mod 内启动/新角色奖励/指令模式/安全与限制/0.3b 迁移）；块 9 汇报等用户确认 goal complete | 用户确认的 0.3b 问题已修或记录；全量回归通过；v0.4.0-beta Release 附件与桌面 zip sha 校验一致；10 分钟轻度玩家走查（独立模式 + API 模式）；证据 R51-* |

- 验收节奏：R46 → R47 → R48 → R49 → R50 → R51；块 9 goal 在用户确认开工后创建（覆盖全部六轮）；块内不 complete，块末汇报经用户确认后 `update_goal complete`。
- 若 R47 独立宿主/首次释放超预期：优先保 R46（API 核心）、R48、R49、R50，按 m07598 记录偏差并回报。

## 更远期规划（未定，块 8 之后）

- **beta 后 backlog（用户 m11996 定）：原 S7 适配 1.20.1 Forge → 1.21.1 NeoForge**——已移出块 8 排期，不占任何轮次预算；触发条件：1.21.1 NeoForge 出现 FTB Quests 实际用户/整合包需求，或用户要面向 1.21 发布时再立项。判断依据（m11988）：1.20.1 仍是 FTB 任务书/整合包主战场；我们与版本无关的逻辑（StoryBook、QuestGraphValidator、RewardRules、FtbWriteStore、EventSampler 与整个 DSH 插件）占大头，迁移只需换 Forge API 壳（事件、Screen、Config、FTB 反射字段），约数天级且不会因等待变难。方略：只换 mod 壳（NeoForge 1.21.1、FTB 1.21.1 四件套、DevRemap / 映射重做、mixin），`core/` 与 HTTP 契约不动；DSH bundle 预期零改动。S7 预检（2026-12-27）：JDK21 已有（`D:/Tools/jdk21/jdk-21.0.13.1+2` + Adoptium 21）；ModDevGradle 2.0.152 可达、`NeoForgeMDKs/MDK-1.21.1-ModDevGradle` 存在；**拦路点：`maven.neoforged.net` 本机 DNS 被污染（157.240.3.50 / 31.83.2 同）直连超时，NeoForge 依赖暂不可下载，需镜像/代理/本地搬运**；FTB Quests (NeoForge) 1.21.1 存在、Architectury 13.x NeoForge 1.21.1 存在、`maven.ftb.dev` 可达；FTB Library/Teams 1.21.1 文件待确认。
- **后续第二阶段（不排期）：AI ADD MODS**：如上方描述（Modrinth 官方 API 搜索 / 计划 / 确认 / 暂存 → 下载依赖 + 哈希校验 + 快照回滚 → 启动失败自动回滚 → 新 mod 内容读取与剧情引导）；第一阶段验收 + 用户确认后立项。
- **不占轮次的备选 / 遗留**：bot 工具层是否换 `whale-craft` / `dsh-mc-agent`（已调研，不整体换；待块 6 后再看）；mcbot 可在 R24 双人客户端跑通后退为纯调试插件；专用服务器（现在明确不做；若做则 mod 端需改造：服务端事件 / 命令与 HTTP 去向）。
