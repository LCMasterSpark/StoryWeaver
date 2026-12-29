# 拼好整合包

StoryWeaver · AI 导演：AI 驱动的 FTB 剧情与任务导演。你正常玩 Minecraft 整合包，本机 DSH 里的 agent 边看边发展世界观、派任务、播报剧情、和你聊天。远期支持「AI ADD MODS」：和玩家协商后由 agent 找 mod、装 mod，玩家只确认和重启。

面向个人玩家与小规模联机（局域网/好友房），不做专用服务器。

## 架构（两件安装物）

```
MC mod (Forge 1.20.1 → 1.21.1 NeoForge)  ←HTTP 127.0.0.1:25585 + token→  DSH 桌面版 + storyweaver-dsh 插件
采集/执行/FTB/播报/设置/游戏内配置页                                 26 个 storyweaver_* 原生工具 + 进程内 waker + 配置页 + 角色卡与预设
```

- `mod/`：Forge/NeoForge 模组（游戏内核）。采集事件与玩家进度；本地 HTTP API（`127.0.0.1:25585` + Bearer token）；经白名单工具读/改 FTB Quests、剧情书、播报、聊天；播报/交流行为做进模组设置；游戏内自绘全屏配置页（默认 F9 快捷键，不挂 Mods 菜单；哥特中世纪 × Metro 风格）。
- `core/`：纯 Java 内核（无 MC 依赖，便于 1.21.1 移植）。
- `dsh-plugin/storyweaver-dsh/`：**产品插件**（DSH host/client bundle，row `storyweaver`）：26 个 `storyweaver_*` 原生工具、进程内事件唤醒器（每 tick 轮询 `/events`，经 DSH `sessionController` 唤醒 `storyweaver` 会话）、玩家向 7 分类配置页（`/api/storyweaver/{describe,mutate,test,catalog,modconfig,presets,diagnose}` + `./client` 的 settings/row/bundle 三槽）、`Config` schema 与 `storyweaver` agent preset。
- `dsh-plugin/mcbot-dsh/`：**脚手架测试插件**（mineflayer MCP，给我下场玩 MC、验收用；不并入产品插件）。
- 默认走 DSH 会话；R46 起核心支持 API 模式（OpenAI 兼容自填 key；不装 DSH 的独立宿主在 R47）。
- **安装**：游戏侧放入 mod jar（开发环境 `mod/run/mods/`）；DSH 侧 Plugins → Add plugin 选 `dsh-plugin/storyweaver-dsh` 目录（或 `plugin_manager install_bundle` 指向该绝对目录）。只此两件；没有独立 Node 进程、没有 :25586、没有手工启停脚本。mod 的 loopback HTTP 是两边唯一契约。详见 [TROUBLESHOOTING.md](TROUBLESHOOTING.md)。

## 文档

- [GOAL.md](GOAL.md) —— 目标模式管理（怎么写 / 怎么挂 / 怎么管 / 暂停 / 取消）
- [DISCIPLINE.md](DISCIPLINE.md) —— 编程纪律与验收流程
- [SUBAGENTS.md](SUBAGENTS.md) —— 子代理编队纪律（何时派 / 怎么派 / 怎么核对）
- [COMPUTER-USE.md](COMPUTER-USE.md) —— 电脑操控纪律（桌面 + 浏览器）
- [DEVLOG.md](DEVLOG.md) —— 开发日记（每轮记录 + 决策日志）
- [PLAN.md](PLAN.md) —— 五轮计划
- [MCBOT.md](MCBOT.md) —— mcbot 自用验收/试玩工具（启动、LAN 端口、工具、排查、接管范围）
- [TROUBLESHOOTING.md](TROUBLESHOOTING.md) —— 排查手册（安装与启动、无独立 node 进程、`storyweaver_*` 工具、waker 设置与状态、配置重载、事件 seq、日志与取证、LAN 端口、报错速查）

## 当前状态

R1–R25 已完成（块 1：S1–S3 地基与最小骨架；块 2 方向一 R6：FTB 只读接入；R7：FTB 写任务；R8：任务完成事件回传；R9：剧情书起步；R10：闭环验收与播报设置最小集）：仓库/流程文档；PCL 1.20.1 Forge 实例 + FTB 三件套；`mod/` Forge 脚手架（modid `storyweaver`）；本地 HTTP 桥（127.0.0.1:25585 + Bearer token，`/state`、`/events`、`/tool/say`、`/tool/title`）、事件采集（join/leave/death/advancement/chat）、core JUnit 测试；`bridge/` Node MCP server + 事件唤醒器；`dsh-plugin/storyweaver-dsh`（`storyweaver` preset + `mcp__storyweaver__*` 工具）。端到端已验证：加入世界/进度事件唤醒 DSH 会话，宿主调用工具并向游戏内 say/title（见 [DEVLOG.md](DEVLOG.md)）。

R6 已完成：FTB Quests 只读工具 `ftb_list_chapters` / `ftb_list_quests` / `ftb_get_progress`（mod 侧 `GET /ftb/*` + MCP 工具，Bearer 鉴权），runClient 加载 FTB 四件套读真实任务书（实测 7 mods）。

R7 已完成：写任务工具 `ftb_write_chapter`（只落盘 `chapters/<filename>.snbt`，filename 白名单 + 路径越界校验 + overwrite 保护）与 `ftb_reload`（`ftbquests reload` 命令）；runClient 实测写入 ember/dawn 章节、reload 后任务书可见、游戏内完成任务进度回读 100%。

R8 已完成：`ObjectCompletedEvent.QUEST` 经 Architectury 反射注册（`hookCompletionEvents`）→ 客户端 `quest_completed` 事件入流；waker 默认唤醒类型含 `quest_completed`，真机 give 4 个橡木完成 First Fire → 事件流 → 唤醒 DSH → MCP 工具调用与 say/title 播报（见 [DEVLOG.md](DEVLOG.md)）。

R9 已完成：逐世界剧情书 `story.json` 与 `story_*` 工具（`story_get` / `story_set_worldview` / `story_open_chapter` / `story_add_summary`）；真机两段事件（player_join → quest_completed）由 DSH 会话写入世界观、开启章节、生成新任务书并连续推进摘要；预设提示词正式版写入 mod 默认配置与 DSH persona。

R10 已完成：游戏内完整闭环「事件 → 剧情 → 新任务（after_dawn 章「天亮之后」）→ 完成 → 新剧情」；播报设置最小集 `settings.language`（zh_cn/en_us）、`settings.channels`（chat/title，受 `narration` 约束）经 `/state` 暴露并注入唤醒提示，say/title 对未启用频道与 narration=false 返回明确错误；`ftb_list_quests` 增加 `code` 参数修 64 位 id 精度。块 2（R6–R10）全部完成，证据见 [DEVLOG.md](DEVLOG.md)。

R11 已完成：mcbot 接入——把 `yuniko-software/minecraft-mcp-server` v2.0.4（Mineflayer + stdio MCP）封装成 DSH bundle `dsh-plugin/mcbot-dsh`（`@deepseek-ai/dsh-mcp-client` stdio，DSH runtime node 起 `vendor/minecraft-mcp-server/dist/main.js`，`--host 127.0.0.1 --port 25565 --username ClaudeBot`），安装后 `include:mcbot` active；DSH 会话（standard preset）可见并调用 21 个 `mcp__mcbot__*` 工具（无 MC 时 `get-position` 按预期回传连接错误）。

R12 已完成：runClient 世界 `/publish true survival` 开 LAN（端口 51076，1.20.1 语法 `publish [<allowCommands>] [<gameMode>]`，端口随机），ClaudeBot 真实进入 Forge 1.20.1 LAN 世界（integrated server 离线模式）；DSH `standard` 会话通过 `mcp__mcbot__*` 调 `get-position` → `(0, 90, -5)`、`find-blocks oak_log` → 5 个原木、`list-inventory` → 空、`read-chat` 读到 Dev 聊天、`send-chat` 消息出现在玩家聊天栏与 mod 事件流（seq3 player_join / seq4 advancement / seq5–7 chat）。mineflayer 4.39.1 兼容 1.20.1，无需换分支。


R13 已完成（用户 m06058/m06097 调整验收：不追求抵达下界，把现阶段能测的都测了）：mcbot vendor 修 4 处（`craft-raw.ts` raw window_click 合成修 1.20.1 上 mineflayer 多格配方 updateSlot:0 超时/丢物品；smelt-item 全烧循环；`use-block` 装水/右键）；bot 真实游玩伐木→工作台→木/石/铁/钻石镐、铁桶×2、水桶×2、打火石、钻石×3；事件累计 329 条（advancement 279、chat 13、player_join 11、player_leave 9、quest_completed 9、player_death 7），ClaudeBot 完成 AI 任务 8 次。详见 [DEVLOG.md](DEVLOG.md)。

R14 已完成（AI FTB 主线实机）：`narration=true`、`language=zh_cn` 重启 runClient19，`/publish true survival`（端口 54720），启动 `bridge/mcp-server.mjs`（:25586）与 `bridge/waker.mjs`；bot 真实事件驱动同一 storyweaver 会话（`session-46a233a1-8916-42aa-a375-7ca168c7cf3a`，47 次 tool/call）：player_join / quest_completed（护住这点火、种下第一垄）/ advancement（Hot Stuff）/ player_death（lava）/ player_leave 全部唤醒并中文播报；seq7 当轮 AI 经 MCP 写新章「第二夜」+ `ftb_reload`（6 章 16 任务）+ 改剧情（story.json），游戏内任务书可见；chat 入 /events（默认不唤醒）。证据 `docments/evidence/R14-*`（events、会话解码、日志、聊天截图、任务书截图、chapters/story/waker 状态）。

R15 已完成（mcbot 收尾）：`scripts/start-storyweaver.sh` 一键起 MCP server + waker + driver（`stop-storyweaver.sh` 停），仓库版文件协议驱动脚本入库；`docments/MCBOT.md` 固化 LAN `/publish true survival`、bot 参数、23 工具、vendor 补丁、排查表、接管范围评估；停旧 job 后一键启动实测：bot 重连 (95,32,-16) → player_leave/player_join 唤醒 AI → `get-position` 走脚本队列返回真实数据（证据 `docments/evidence/R15-start-script.txt`）。

R16 已完成（mod 配置页）：游戏内 F9（可改键，不进 Mods 菜单）打开全屏自绘配置页（哥特中世纪 × Metro：石砖底/金线菱饰/磁贴页签与开关）；常规页编辑播报总开关、聊天栏/标题播报、语言（中文/English）、收集玩家聊天；高级页校验桥接 host/port/token（默认掩码，可切换明文）；保存即写回运行时配置 + `storyweaver-common.toml`，`/state` 即时回读；非法端口/非回环 host/空 token 被拒并红字提示；关于页显示桥接/世界/在线/当前设置。证据 `docments/evidence/R16-*`。

R17 已完成（快照与回滚）：MCP 新增 `snapshot_create` / `snapshot_list` / `snapshot_restore`（`bridge/snapshots.mjs`），快照 `mod/run/.snapshots/<world>/<name>/` 含 `manifest.json` + `story/story.json` + `ftb/quests/` + `config/storyweaver-common.toml`；支持按 `scopes` 只回滚 story/ftb/config；mod 新增 `POST /story/reload`（坏 JSON 报 400 且内存旧书保留）；runClient23 实测：建 `pre-r17` → 开测试章 + 写测试章节 + reload（7 章 17 任务）→ 写坏 `story.json` → reload 400、`story_get` 仍旧书 → restore 后 `story_get` / `ftb_list_chapters` 与快照前完全一致且测试章消失，任务书正常打开；错误用例（未知快照/越界名/坏 scopes/坏 live story）均有明确报错。`node bridge/test.mjs` 与 `./gradlew test compileJava` 全绿（11 tests）。证据 `docments/evidence/R17-*`。

R18 已完成（桥/唤醒器韧性与排查文档）：`bridge/waker.mjs` 增 `world`/`wokenQuestKeys` state（原子写、坏/缺失容错），`latestSeq < lastSeq` 纪元重置、世界变化重建会话、事件 512 分页拉全、quest_completed 按 `code + 排序 players` 去重、prompt 失败清 sessionId 重建重试一次且失败不推进 lastSeq；`bridge/test.mjs` 新增 mock 用例全绿；`docments/TROUBLESHOOTING.md` 入库；实机停启 mcp-server（16 工具重连）、waker、runClient23/24（新纪元 latestSeq 2 配合 seed lastSeq 999/3 触发 epoch reset，首轮新建 `session-fa77…`、重启后复用之续接 player_join）。证据 `docments/evidence/R18-waker-live.txt`。

R19 已完成（S5 遗留：聊天入口、播报频率、配置页扩展）：`chat.triggerPrefix`（默认 `!`）+ `/storyweaver ask <text>` → `player_message` 事件（`chat` 仍采集）；`NarrationLimiter` 使 `narration.cooldownSeconds` / `narration.maxPerMinute` 生效，`/tool/say`、`/tool/title` 超限返回 `narration rate limited`，`/state` 暴露 `narrationCooldownSeconds`/`narrationMaxPerMinute`/`chatTriggerPrefix`；`/storyweaver config reload` 用 nightconfig `TomlParser` 解析校验后热加载（非法值被拒、旧值保留）；配置页新增「节奏」4 页签并保存即生效；waker 增加 `STORYWEAVER_MIN_WAKE_INTERVAL_MS`（默认 30000）窗口内合并唤醒、`player_message` 入默认唤醒类型、prompt 加优先回应与限流不重试提示；`bridge/test.mjs` 与 15 个 JUnit 全绿；实机 runClient25/26 验证 `!` 唤醒 + AI 回应、defer 合并、限流、reload 与配置页保存/恢复。证据 `docments/evidence/R19-*`、`R19-waker-live.txt`。

R20 已完成（阶段收尾检查）：DEVLOG 的 R20 条目给出 S1–S7 逐项核对表（S1–S4 通过；S5 基本通过，预设提示词在 DSH 插件而非 mod 配置的偏差已记；S6 部分通过：快照/韧性/排查文档已验，FTB Teams 双人联机缺口顺延块 5 R24；S7 未开始）、块 4（R16–R20）汇报与 S7 迁移代价评估（构建链/映射/DevRemap/FTB 1.21.1/影响面，建议块 5 收尾后再决定是否立项）；不新建 STAGE-REPORT.md；证据 `docments/evidence/R20-status.txt`。

R21 已完成（插件产品化 + 插件配置页）：`dsh-plugin/storyweaver-dsh` 由 bundle 升级为真正的 DSH host/client 插件（row `storyweaver` active）。host 提供 Config（modUrl/token/wakerEnabled/wakeTypes/pollMs/minWakeIntervalMs/persona，`.volatile()`）+ `/api/storyweaver/{describe,mutate,test}`（connection 准入 + 同源守卫；token 脱敏只写不读）+ 原生工具 `storyweaver_get_state`（经 DSH 会话实测返回完整 `/state`）；`./client` 注册 `settings.section` / `plugins.row.config` / `plugins.bundle.config` 三个槽（React.createElement 表单：保存 / 测试连接 / 状态行）。架构选 A（宿主进程内原生工具 + settings/webServer，waker 迁入留 R22）；B（bundle 内 stdio MCP 子进程）不采用。偏差：DSH Web 设置页截图因 CUA 授权超时（`APP_ACCESS_TIMED_OUT`）暂缺，待用户授权补拍；证据 `docments/evidence/R21-architecture.txt`。

R22 已完成（工具层与 waker 迁入插件）：`@local/storyweaver-dsh` 原生提供 16 个 `storyweaver_*` 工具（13 mod 工具 + 3 快照工具，参数校验与原 MCP 版一致），进程内 waker 每 tick 轮询 mod `/events` 并带纪元重置/512 分页/quest 去重/失败重建重试/最小唤醒间隔合并/`player_message`；唤醒经 DSH `sessionController.create({cwd, agentPreset:'storyweaver'})` + `agentDefaultModel.currentSelection()` + `selectModel` + `prompt`，不再需要 :25586 MCP 与 cookie；状态存 `$DSH_HOME/storyweaver/waker-state.json`；`cordis.patch.yml` 预设提示词工具名改为 `storyweaver_*`。自测 `node dsh-plugin/storyweaver-dsh/test/test.mjs` 47 checks；实机重载 bundle 后自动因 `player_join` 唤醒新会话并用原生工具播报，随后 `!R22 wake test` 现场 `player_message` 唤醒同一会话回应；手动 standard 会话按序调用 16 个工具全 isError=false 且 `snapshot_restore r22-check` 回滚世界与任务书；证据 `docments/evidence/R22-*`。

R23 已完成（退休独立桥 + 打包分发）：删除 `bridge/`（dsh-api/mcp-server/snapshots/waker/test）与旧启停脚本 `scripts/start-storyweaver.sh`/`stop-storyweaver.sh`，新增 `scripts/run-client.sh`（只起 runClient）；`storyweaver-dsh` 的 `cordis.patch.yml` 移除 legacy `storyweaver-mcp`（:25586）行，只剩产品 row `storyweaver` + `preset-storyweaver`；package description 更新，新增 `locale/en.json`、`locale/zh.json` 显示元数据；mod 地址/token 来源定案（settings `modUrl`；token 只写不读 → `STORYWEAVER_TOKEN` → mod TOML）；TROUBLESHOOTING/MCBOT/README 改产品形态。实机验证：`test/test.mjs` 47 checks；当前 profile 中 `remove_bundle` → `install_bundle`（绝对目录）一次 applied；重装后 `/api/storyweaver/{describe,test}` 200，`!R23 reinstall wake test` 现场唤醒同一会话并以原生工具回应；监听仅 `127.0.0.1:25585`，无 :25586、无独立 node 进程。证据 `docments/evidence/R23-reinstall-wake.txt`。

R24 已完成（FTB Teams 双人联机，产品形态）：第二客户端 `runClient --args='--username Dev2'` 与 Dev 共用 `mod/run`，经 LAN `10.12.44.95:52657` 进入世界（playerCount 2）；Dev `/ftbteams party create` + `/ftbteams party invite Dev2`，Dev2 接受邀请后同队 `Dev_s_Party#e888abaf`（`/ftb/progress` 两端一致）；Dev 用 `/give` 完成三个共享任务（种下第一垄 / 收第一茬麦子 / 一扇能关上的门），`quest_completed` 均带 `teamId` 与 `players:["Dev","Dev2"]`，waker 去重后合并唤醒 AI；AI 用原生 `storyweaver_*` 工具读两队进度并中文 `say`/`title`，两客户端聊天可见；两客户端任务书均可打开「第二夜」章并看到共享进度。证据 `docments/evidence/R24-*`。


R25 已完成（全链路复验 + 故障路径 + 阶段收口）：真实 `!` player_message（seq20/21）触发进程内 waker → AI 以原生工具写新章「第三夜」（third_night，3 quests）+ `ftb_reload`（7 章 19 题）+ 中文 say/title，双端可见；故障路径验证：插件重载（state 保持不重复唤醒、后续事件正常唤醒）、mod 未起（`/api/storyweaver/test` → `{"ok":false,"error":"fetch failed"}`、`/describe` 存活、waker 不崩溃不推进）、重开世界并换 LAN 端口 52625（seq 纪元重置 → 正常唤醒并播报）；S1–S7 核对表与块 5 汇报见 [DEVLOG.md](DEVLOG.md) R25 条目；块 5 四待办收尾已全部完成：① `ftb_reload` 进度回退修复（reload 前 `saveNow()`，d648af7）；② DSH 插件页真机截图（`evidence/R21-dsh-settings-page.png`，b274626）；③ 当前 profile remove→install 重装等价实测（0f2d9b3）；④ S7 立项建议（8ed0715）。S7 按用户 m09155 移至块 7；证据 `docments/evidence/R25-*`。

R26 已完成（高级设置页 + 8 一键风格预设 + 频率/对话策略 + 严格语言校验）：mod 配置页扩为 6 页签（常规/对话/事件/节奏/高级/关于；7 事件开关、FTB 写入权限、聊天响应模式/触发前缀/忽略玩家、节奏；切页签重算布局修掉事件页与底栏重叠）；`POST /config` 扁平 patch 与 `/state` 回读新字段（`chat.responseMode`/`chat.ignoredPlayers`/`events.*`/`ftb.writePermission`）。插件 `@local/storyweaver-dsh` 0.2.0：`lib/presets.js` 8 预设（炉边陪伴/守夜人·标准/长线史诗/硬核挑战/安静低打扰/防火女/抽象派·破坏性预警/Dev 模式）+ `/api/storyweaver/presets`（list/preview/apply/undo，不碰连接项）；`lib/narration.js` 非 Dev 清洗特殊标签并加 `[DS] ` 前缀、Dev 保留（`keepSpecialTags`），以及严格语言校验（zh_cn 拒纯英文/低中文占比、en_us 拒任何中文字符，不符抛错让 AI 改写）；waker 与 persona 增【语言严格】和 `dialogueMinIntervalSeconds`；新配置字段与每轮/每小时新章配额（`newTaskCooldownSeconds` 等 7 项）。`./gradlew test compileJava` 19 JUnit 通过、`test/test.mjs` 69 checks；实机 runClient 验证新字段往返、6 页签截图（`evidence/R26-config-*.png`）、zh_cn 拒英文 / en_us 拒中文（`evidence/R26-lang-*.txt`）、预设 apply/undo 与 `[DS]` 清洗。证据 `docments/evidence/R26-*`。

R27 已完成（FTB 写安全 + 条件语汇 + 嵌合）：`writeChapter` 写保护（AI 章节归属清单 `saves/<world>/ftbquests/storyweaver-manifest.json` + 审计 `storyweaver-audit.jsonl`；默认 `ai_only` 允许新建/改 AI 章，覆盖非 AI 原章拒绝，`all` + `confirmOverwriteOriginal=true` 才放开；写前自动快照 `auto-<filename>-<时间>` + 响应含 diff 摘要）；新纯逻辑 `QuestGraphValidator`（原任务 code/同批 key 存在性、自依赖/重复/循环、枚举与范围校验）+ `FtbWriteStore`；`writeChapter` 扩展 `dependencies`、`dependencyRequirement`、`minRequiredDependencies`/`maxCompletableDeps`、`optional`、`canRepeat`/`repeatCooldown`、`requireSequentialTasks`、`progressionMode`、`hideUntilDepsComplete/Visible`、`hideDetailsUntilStartable`、`invisibleUntilCompleted`/`invisibleUntilTasks`、`hideTextUntilComplete`、`hideDependencyLines/DependentLines`、`ignoreRewardBlocking`、`questLinks`、`key`/`x`/`y`/`shape`/`size` 等真字段；`reload()` 改为仅 TeamData `saveIfChanged`（避免 `saveNow()` 覆盖新写章节）；插件 `storyweaver-dsh` 新增 `storyweaver_ftb_guide` 任务语汇手册（MOD_TOOLS 14）与写前自动快照；JUnit 28 全过、插件 74 checks；实机 HTTP/AI 流程/快照 restore/任务书前置未完成隐藏（`docments/evidence/R27-*`）。

R28 已完成（奖励与时机规则 + 感知其他 mod 与事件）：`writeChapter` 支持章节时机字段（`alwaysInvisible`/`chapterProgressionMode`/`defaultQuestShape`/`defaultQuestSize`/`hideQuestUntilDepsComplete` 等）与 quest `rewards`（item/xp/xp_levels/choice/loot/random/all_table/toast/advancement + `autoclaim`/`teamReward`/`excludeFromClaimAll`/`ignoreRewardBlocking`；`command`/`custom`/`stage` 明确拒绝），物品按 `ForgeRegistries.ITEMS` 校验；新增 `RewardRules` 与 `rewards.*` 配置（上限、autoclaim 默认、白/黑名单）与 `events.sampleMaxPerTypePerWindow`/`events.sampleWindowSeconds`；`GameEvents` 扩 11 类新事件（维度切换/合成/熔炼/拾取/击杀（含 boss 旗标）/睡眠/夜晚/黎明/新一天/方块放置/破坏，高频默认关，经 `EventSampler` 采样并在窗口滚动时汇总 `event_summary`）；`/state` 增 `mods`、`dimensions`、`eventSampling`、`rewardRules` 与 18 项 `eventSwitches`；插件 `ftbguide`/`modtools` schema/`waker` prompt/persona 同步。JUnit 35 全过、插件 75 checks、实机 39 项全 PASS（实机完成带奖励任务并自动领取 xp_levels、item_pickup/dimension_change/mob_kill/时间事件/采样与开关实测）。证据 `docments/evidence/R28-*`。

R29 已完成（生成质量门 + 学习闭环）：插件新增 `lib/qualitygate.js`（`ftb_write_chapter` 写入前统一校验：任务非空、标题/文案长度、依赖 16-hex 或本章 key、自依赖/重复、奖励类型/上限/黑白名单/权重/autoclaim，返回 path+reason 供 AI 修正，重试预算 `qualityGateRetries`，超预算不写入）、`lib/learning.js`（世界级经验库 `saves/<world>/storyweaver/learnings.json`，kind=player_preference/world_fact/pitfall/pattern，自动/显式待审、上限、history 回滚、clear/compact、按 tags/token 注入）与 `lib/metrics.js`（`$DSH_HOME/storyweaver/metrics.json` 唤醒/写章/质量门/学习指标）；新增原生工具 `storyweaver_learn`（add/list/update/set_status/remove/clear/rollback/compact/inject_preview）与 `storyweaver_metrics`（get/reset），工具总数 19；唤醒提示升级（提纲→自检→生成→复盘、质量门说明、经验库注入段）。插件 103 checks；实机 AI 写空任务坏输入被拒（attempt 1/3，AI 未重试）且 learn 写入并落盘 → 合法章 `r29_verified` 通过质量门（自动快照、reload 11 章 30 题）→ 聊天 `!R29 wake test` 唤醒提示注入经验库 `[world_fact 0.90]` → AI 用 `storyweaver_learn` list/update/add 修订经验并记录 metrics。证据 `docments/evidence/R29-*`。

R30 已完成（样本整合包「逆转未来2.3.3」全链路复验 + S1–S7 核对 + 块 6 汇报）：插件新增 `runDir` 设置（绝对路径，空白回退 `mod/run`）使 token/快照/经验库跟随样本 run 目录；修复 `learningProvider` 未按 runDir 读经验库的 bug。样本整合包（237 jar、mods 257、48 章任务书）中真实 `player_join` 自动唤醒 AI，写 AI 章节 `arctic_echo`「冰原的余温」3 题（依赖原任务 code `3B585DE77EC6BEBD`、xp/item 奖励 `auto:enabled`、optional 支线）、自动快照 `auto-arctic_echo-…`、质量门通过、`ftb_reload`（49 章 2192 题）、游戏内任务书打开可见（`evidence/R30-questbook.png`）、`[DS]` 清洗播报（`evidence/R30-log-ds.txt`）；学习对照：质量门拒缺 tasks 坏输入 → `storyweaver_learn` 记 pitfall → 下一轮 wake 注入经验库（world_fact/pitfall/player_preference）→ 首试写新章 `echo_beneath_ice` 2 题（`ftb_reload` 50 章 2194 题）+ learn pattern，`writeFirstTrySuccess` 1→2；故障路径：快照 create/restore 三域恢复 + mod 校验器循环/未知/自依赖 400 且不写盘；S1–S7 核对表（S1–S6 通过、S7 移至块 7）与块 6 汇报见 [DEVLOG.md](DEVLOG.md) R30 条目；证据 `docments/evidence/R30-*`；插件 103 checks、JUnit 35 tests。

R31 已完成（代码质量与工程规范保障专题 + 大型开源项目调研）：接入 Checkstyle 10.21.4 与 SpotBugs 6.5.15（`mod/config/checkstyle/checkstyle.xml`、`mod/config/spotbugs/exclude.xml`，规则收敛 + 3 条有理由排除），首轮 164 errors/7 files + 13 findings 收敛到 0；补强测试 JUnit 35→51（+16：`BridgeServerParseTest` 6、`FtbQuestsHelpersTest` 4、`StoryBookTest` 6），插件 103 checks passed；新增 `scripts/check.sh` 一键门禁（真机 EXIT=0）与 `.github/workflows/ci.yml`（远端运行待验证）、`.editorconfig`、`CHANGELOG.md`；调研笔记 `docments/QUALITY.md`（FTB Quests / Create / Mineflayer / Architectury 做法与落地项）。

R32 已完成（奖励增强 + 模组物品奖励学习 + 插件会话分组）：mod 新增 `GET /ftb/items`（`ItemCatalog`：已加载 mod 物品命名空间/查询过滤 + 原任务与奖励表 `rewardItems` 用量排序）与 `ItemCatalogTest`（JUnit 54 tests）；奖励默认上限上调 `maxItemCount` 128、`maxXp` 1000、`maxXpLevels` 50、`maxRandomBonus` 16（质量门默认同步）；插件新增 `ftb_list_items`（MOD_TOOLS 15），`ftbguide`/`waker`/persona 给出奖励幅度 tier 数值并引导用模组奖励物品；`lib/workspace.js` + `workspaceRegistry` 注入：waker 以 `workspaceId` 建会话并自动归入 DSH 工作区「StoryWeaver」（目录 `<runDir>/storyweaver`，仿 tacz/光影包），既有同 cwd 会话 attach（旧 cwd 会话暂搁置）；修 `quest_completed` 钩子 NPE（`ServerPlayer.getGameProfile().getName()` 直取 + 反射链判空）。实机：样本 AI 查 `apotheosis:gem` 写章 `r32_gem_vow`（gem 物品 + xp/xp_levels 奖励、自动快照、reload 51 章 2196 题），`/give bread` 领奖 xp 等级 0→4；真实 quest_completed 事件带 players 入 `/events` 并唤醒 waker（不再 NPE）；插件 113 checks、Checkstyle/SpotBugs 0。证据 `docments/evidence/R32-*`。S7 backlog。

R33 已完成（FTB 大章 / 任务线组）：`/ftb/chapters` 增 `groups`（code/title/chapterCount，排除默认组）；`writeChapter` 支持 `group`（已有 16-hex 大章）与 `groupTitle`（新建大章并追加到 `chapter_groups.snbt`，原组与原文不变、并行互斥、空白/重名/未知拒绝）；章节 SNBT 写 `group: "<HEX>"`，响应/审计含 `diff.group`；更新 AI 章节省略 group 时保留原组；默认组全 0 视为不分组。插件 `ftbguide`/`modtools` schema/`qualitygate`/`waker` prompt/persona 同步（MOD_TOOLS 15）。实机样本 31 PASS / 0 FAIL（非 AI 原章不可覆盖/改组、`r33_aurora` 建「R33 任务线组」、`r33_guide` 入《新手指引》、reload 后原章节组不变）；AI 实机创建 `r33_ai_echo`「极光中的回声」入新组「极光任务线」、自动快照含写前 `chapter_groups.snbt`、reload 56 章 2202 题、任务书侧栏截图（`evidence/R33-groups.png`、`R33-questbook.png`）、`snapshot_restore` 回滚（55 章 10 组、新组消失、`r33_aurora` 保留）；JUnit 58 tests、插件 118 checks、Checkstyle/SpotBugs 0。证据 `docments/evidence/R33-*`。

R34 已完成（逆转未来样本兼容性 + 模组内容感知）：新增 `GET /ftb/entities`（`namespace`/`q`/`limit`，命名空间计数排序）与 `ftb_list_entities` 工具（MOD_TOOLS 16），`ItemCatalog.registry` 通用目录复用；`/state` 已含 257 mods / 43 dimensions。样本实机 `r34_test.py` **20 PASS / 0 FAIL**（高频事件采样 cap 5 / window 120s → `event_summary`、开关关闭不采集、`!` 聊天唤醒 `[DS]` 回复、物品/实体过滤）；AI 实测（`R34-ai-flow.txt`）读 guide/entities/items 后写章 `r34_mod_echo`「模组感知·R34」，描述引用 `cataclysm:abyss_blast` 与 `bf_dimension:arctic_base`，奖励 `apotheosis:gem`×2 + xp 200，groupTitle 建大章「模组感知·R34」，reload 56 章 2203 题；任务书截图 `evidence/R34-questbook.png`。约 40 分钟运行无崩溃、无 StoryWeaver 日志异常、crash-reports 空。DSH 侧栏分组确认可见：`evidence/R34-dsh-sidebar.png`（「工作区」下 StoryWeaver 文件夹展开显示 waker 会话；此前「未分组」观感为滚动位置 + 折叠组所致；旧 25 会话按 m12393 暂搁置）。JUnit 59、插件 120 checks、Checkstyle/SpotBugs 0。证据 `docments/evidence/R34-*`。

R35 已完成（GitHub 主页 + beta release + 收口）：根 `README.md`（简介/特性/截图/安装/配置/兼容性/已知问题/路线图/许可证/致谢/Beta 说明）、`LICENSE`（MIT）、`docments/RELEASE_v0.2.0-beta.md` 发布说明；版本号统一 0.2.0-beta（mod build.gradle/gradle.properties/StoryWeaverMod.VERSION/插件 package.json；`StoryWeaverMod.VERSION` 与 build.gradle 原先硬编码 0.1.0 已修）；产物 `dist/storyweaver-0.2.0-beta.jar`（139337 B sha256 `b41e61b8…`）+ `dist/storyweaver-dsh-0.2.0-beta.tar.gz`（66404 B sha256 `cd4b772c…`）；门禁 JUnit 59 tests 0 failures、插件 120 checks、Checkstyle/SpotBugs 0；样本 mods 装入 beta jar 后 latest.log `StoryWeaver 0.2.0-beta loaded`、hook + 桥接就绪、`/state` 正常；tag `v0.2.0-beta` 已推送。GitHub Release 页因本机无 GitHub API 凭据（gh CLI/GH_TOKEN 无，私有仓库 REST 404）未自动创建——已在发布说明写明手动步骤（选 tag、上传 dist 产物）。证据 `docments/evidence/R35-*`。

R36 已完成（用户 m13583 追加：CI 流程完善 + GitHub 主页重写）：`.github/workflows/ci.yml` 重写（wrapper 校验 / JDK 8·17·25 / 报告上传 / package 产物打包 `dist/` + `SHA256SUMS.txt`）；新增 `.github/workflows/release.yml`（推 tag `v*` 自动构建并创建/更新 GitHub Release，可 Actions 手动 Run workflow 指定已有 tag）；根 `README.md` 重写为「简介 → 效果截图与三步上手 → 系统介绍」；发布说明同步自动 Release 说明；YAML 校验通过；证据 `docments/evidence/R36-*`。

块 7（R31–R35，用户 m11957 开工）方向：R31 代码质量与工程规范保障专题（静态检查/check.sh/测试补强/CI + 上网学习大型开源项目，结论写 `docments/QUALITY.md`）；R32 奖励增强 + 模组物品奖励学习；R33 FTB 大章/任务线组（chapter groups）；R34 逆转未来样本兼容性（不崩溃）+ LLM 模组内容感知；R35 GitHub 主页修缮 + beta release + 收口汇报。

R37 已完成（块 8 第 1 轮：世界书 + 剧情书）：`GET /ftb/book` 分页读全任务书、`progressJson.unlocked`、插件 `lib/codex.js`（56 卷/72 条目 codex.json）与 `storyweaver_ftb_book/codex_write/codex_query`（21 工具）、`codexProvider` 与首次通读/续读（`readNextOffset`）；样本实机 56/56 章通读完成；JUnit 59、插件 136 checks；证据 `R37-*`。

R39 已完成（块 8 第 3 轮：世界书式检索注入）：插件 `lib/recall.js` 按「常驻 + 关键词命中 + 近期相关记忆」生成检索注入（只注入已解锁世界书条目与 active AI 记忆，世界书 60% / 记忆 40% 预算默认 4000 字符，行标签带来源/作者世界书/AI 记忆/解锁状态）；新增原生工具 `storyweaver_recall`，waker 每轮唤醒 prompt 增加【检索注入（R39）】段；实机 `!R39 拉普拉斯是谁？` 唤醒 prompt（8248 字符）命中已解锁世界书条目与 AI 记忆并中文播报；插件测试 177 checks（+17），证据 `docments/evidence/R39-*`。

R40 已完成（块 8 第 4 轮：四层内容模型 + 追加节点）：mod `SnbtAppender` + `FtbQuests.writeChapter` `appendTo`（仅作者/AI 章、锚点校验、强制 optional+hide_until_deps_complete、只增不改原文、layer `ai_appended`）+ `FtbWriteStore.recordAppended` + `/ftb/chapters`/`/ftb/book` 元数据；插件质量门 append 分支、`appendTo` schema、`appendRewardsEnabled`、guide/waker/cordis 四层模型、快照备份/恢复 `storyweaver-manifest.json` 与 legacy reconcile + audit `restore-snapshot`；样本实机 HTTP 43/43、AI 工具流追加→reload→快照回滚一致、legacy 快照对账；JUnit 64、插件 188 checks、Checkstyle/SpotBugs 0；证据 `docments/evidence/R40-*`。
R41 已完成（块 8 第 5 轮：剧透/文风门 + 7 角色卡 + 试听）：插件 `lib/roles.js`（炉边陪伴、守夜人并长线史诗、硬核挑战、防火女默认按魂三不并抽象派、网文系统风、DEV、空角色，各含卡片/正反例/试听 3 句/文风上限）与 `lib/stylegate.js`（模板腔 26、字数/感叹号/复述/章节字段上限、锁定世界书与全锁剧情卷剧透词）；`presets.js` 8→7；`say/title` 每唤醒上限+文风门+剧透门（拒绝并改写），`ftb_write_chapter` 合并章节文风/剧透门；waker prompt【角色卡（R41）】；client 角色卡与试听；插件 206 checks；实机门禁与角色切换证据 `docments/evidence/R41-*`。

R45 交付完成（用户 m16794「确认+github+桌面交付」）：块 8 goal complete（rev13）；GitHub Release [`v0.3.0-beta`](https://github.com/LCMasterSpark/StoryWeaver/releases/tag/v0.3.0-beta) 已由 Release 工作流（run 52446509170 ✅）发布（附件 jar 152094 B sha `86e7e939…`、DSH 插件 tar.gz 131332 B sha `770ff945…`、SHA256SUMS.txt）；桌面交付 `C:\Users\lenovo\Desktop\StoryWeaver-0.3.0-beta.zip`（453737 B sha `99c2c02f…`，含 jar/tar/解压插件/校验和/超详细《安装教程.md·.txt》）；提交 `b76bd81` + tag `v0.3.0-beta`。

下一步：**块 9 待用户规划（块 8 已完成并收口）**；块 7 已完成（R31–R35）；R36（CI + 主页）已完成；GitHub Actions 远端已验证（CI + Release 均成功）；beta 后待命；beta 后 backlog：S7 1.21.1 NeoForge（触发条件触发再立项）、AI ADD MODS 块 8+ 待用户确认。S7 1.21.1 NeoForge 按 m11996 列为 beta 后 backlog（不占轮次）；AI ADD MODS 块 9+ 不排期。块 6 已完成（goal complete）。

R38 已完成（块 8 第 2 轮：记忆神殿）：插件 `lib/memory.js` 在 `runDir/saves/<world>/storyweaver/memory.json` 落盘 AI 记忆——短期（本轮事件/对话缓冲，waker 自动写入、consolidate 成中期摘要）、中期（剧情摘要时间线）、长期（13 类实体卡/事实/关系/偏好/踩坑/套路，<0.6 置信进 pending、archive/history 可回滚）；新增 `storyweaver_memory` 工具（统计/增删改/停用/清空/回滚/压缩/迁移）；`migrate` 幂等导入旧 `learnings.json`（14 条）与 `story.json` 摘要（14 条），作者 `codex.json` 保持只读（sha 不变）；waker 唤醒 prompt 注入【记忆神殿（R38）】（短期 1 · 中期 16 · 长期 15），实机 AI 用其查/写/整理并中文播报；插件测试 160 checks（+24），59 JUnit 回归通过，证据 `docments/evidence/R38-*`。


中远期规划（见 [PLAN.md](PLAN.md)）：块 7 之后，S7（1.21.1 NeoForge 迁移）按 m11996 列为 beta 后 backlog（不占轮次，触发条件：1.21.1 NeoForge 出现 FTB Quests 实际需求）；AI ADD MODS 块 9+ 不排期。


R46 已完成（块 9 第 1 轮：API 模式核心）：`lib/api-host.js` 新增 OpenAI 兼容 API 宿主（模型会话宿主抽象 `modelSource=dsh|api`、自填 base URL/model/key 并掩码、测试连接、超时与每唤醒步数上限、26 工具多轮 tool_call、聊天/摘要落 `api-*.jsonl`/`api-*-summary.json` 不写 key）；`POST /api/storyweaver/api-test`；describe/catalog/diagnose 不回显 key；实机样本 + mock OpenAI 跑通 `player_message` → say/title。证据 `docments/evidence/R46-*`。进行中：R47 拆箱即用（独立宿主 + mod 内启动 + 一键安装）。