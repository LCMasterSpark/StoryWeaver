# StoryWeaver（拼好整合包）— AI 驱动的 FTB 剧情主持人

**Minecraft 1.20.1 · Forge 47.x · FTB Quests 2001.4.22（+ Library / Teams / Architectury） · DeepSeek Harness 0.3.x · 0.2.0-beta**

> 你照常玩 Minecraft 整合包；本机 DSH 里的 AI 实时看着游戏事件，发展世界观、写章节任务、派任务、播报剧情、回你聊天。所有 FTB 写入带清单保护、自动快照、diff 摘要与审计日志。

> 状态：**Beta**（0.2.0-beta，2026-12-28）。面向个人玩家与小规模联机（房主权威），不做专用服务器。当前仅 1.20.1 Forge 可用；1.21.1 NeoForge 列入 beta 后 backlog。

## 特性

- **事件感知 → 唤醒 AI**：玩家进出、死亡、成就、聊天（可配前缀/响应策略）、头像任务完成、维度切换、合成、熔炼、拾取、击杀（含 Boss/模组怪 entity id）、睡眠、夜晚/黎明/新一天、方块放置/破坏；高频事件默认关闭，可开启采样并在窗口结束后收到 `event_summary` 汇总。`/state` 暴露已加载 mod 列表（257 个实测）、维度列表、事件开关、奖励规则。
- **AI 剧情与任务**：内置 waker 在进程内唤醒 `storyweaver` 会话（DSH 原生插件，不走独立 Node/端口），通过 20 个 `storyweaver_*` 原生工具读写剧情书（`story.json`）与 FTB Quests 任务书（章节/任务/条件/奖励/任务线组）、播报 `say`/`title`、经验库 `learn`、指标 `metrics`；85–120 字风格预设（8 个一键预设：炉边陪伴、守夜人·标准、长线史诗、硬核挑战、安静低打扰、防火女、抽象派·破坏性预警、Dev 模式）。
- **FTB 写安全**：默认 `ftb.writePermission=ai_only`——AI 只能创建/修改自己写入的章节（`storyweaver-manifest.json` 清单）；覆盖原章节需显式高级开关 `all` + `confirmOverwriteOriginal:true`；每次写入前插件自动快照，返回 diff 摘要（章节/任务/依赖/大章变化）并追加审计日志 `storyweaver-audit.jsonl`；非法字段、未知依赖、循环依赖、未知物品、超上限奖励被校验/质量门拒绝。
- **真实 FTB 任务语汇**：前置 `dependencies`（原任务 16-hex code 或同章 `key`）、`dependencyRequirement`（all_completed/one_completed/all_started/one_started）、`minRequiredDependencies`、`optional`、`canRepeat`+`repeatCooldown`、`requireSequentialTasks`、`progressionMode`、`hideUntilDepsComplete/Visible`、`hideDetailsUntilStartable`、`hideTextUntilComplete`、`invisibleUntilCompleted` + `invisibleUntilTasks`、`maxCompletableDeps`、`questLinks`、大章 `group`/`groupTitle`（新建并追加 `chapter_groups.snbt`，保留原文）；AI 可先读任务图再嵌合原整合包任务。
- **奖励与时机**：item / xp / xp_levels / choice / loot / random / all_table / toast / advancement（`command/custom/stage` 刻意不支持）；支持 `autoclaim`（default/disabled/enabled/no_toast/invisible）、`teamReward`、`excludeFromClaimAll`、`ignoreRewardBlocking`、物品数量/随机加成等；奖励上限与物品白/黑名单可调（默认每任务 8 个、物品 128、经验 1000、等级 50、随机加成 16）。
- **模组内容感知**：`GET /ftb/items` + `storyweaver_ftb_list_items`（注册表物品、常见奖励物品用量排序、命名空间过滤）、`GET /ftb/entities` + `storyweaver_ftb_list_entities`（模组实体目录）；`/state` 带 mods/dimensions；`storyweaver_ftb_guide` 提供完整语汇手册与奖励幅度 tiers（standard/generous/strict）。
- **质量与学习**：生成质量门（路径化 `issues` 反馈、`qualityGateRetries` 有限重试预算、拒绝/成功计数）、世界级经验库（`learnings.json`：active/pending/disabled、相关度注入、更新/回滚/归档）、指标落盘（`$DSH_HOME/storyweaver/metrics.json`）；严格语言校验（`zh_cn` 必须中文占主体、`en_us` 拒绝中文）；非 Dev 预设自动清洗调试标签并加 `[DS] ` 前缀。
- **两端配置**：游戏内 F9 全屏自绘配置页（6 页签：常规/对话/事件/节奏/高级/关于，保存即写回 TOML 与 `/state`）；DSH 插件设置页（modUrl/token/runDir/waker/persona/预设面板/测试连接）；`POST /config` 热更新 + `/storyweaver config reload`；`/state` 与 `/events` 完整可观测。
- **DSH 工作区集成**：插件自动为 `<runDir>/storyweaver` 确保 `StoryWeaver` 工作区，waker 创建的会话自动分组在侧栏（不再落「未分组」）。
- **样本实测**：在「逆转未来 2.3.3」（1.20.1 Forge，257 mods，48 章既有任务书）上端到端通过：真实 `player_join` 唤醒 AI 写章、模组物品奖励领取、模组实体/维度在章节中引用、大章创建、聊天唤醒、快照回滚、约 40 分钟运行无崩溃。

## 截图

| 游戏内 F9 配置页（常规） | DSH 侧栏「StoryWeaver」工作区分组 |
|---|---|
| ![F9 配置页](docments/evidence/R16-config-general.png) | ![DSH 侧栏分组](docments/evidence/R34-dsh-sidebar.png) |

| FTB 任务书：大章/任务线组 | 样本实机章节「模组感知·R34」 |
|---|---|
| ![任务线组](docments/evidence/R33-groups.png) | ![任务书](docments/evidence/R34-questbook.png) |

| DSH 插件设置页 | 样本世界截图 |
|---|---|
| ![插件设置页](docments/evidence/R21-dsh-settings-page.png) | ![样本世界](docments/evidence/R32-ingame.png) |

更多证据见 `docments/evidence/R1-*` … `R35-*`（每轮日志、HTTP 输出、会话解码、任务书与配置页截图）。

## 安装

### 环境要求

- Minecraft **1.20.1** + **Forge 47.x**（实测 ForgeGradle 47.4.29；样本整合包亦用 47.4.29 运行）
- **FTB Quests 2001.4.22** + **FTB Library 2001.2.13** + **FTB Teams 2001.3.2** + **Architectury 9.1.12**（1.20.1 Forge）
- **DeepSeek Harness（DSH）桌面版 0.3.x**（0.3.0-rc.5 实测）

### 1) 装 mod

把 `dist/storyweaver-0.2.0-beta.jar`（或 Release 里的同名 jar）放进整合包的 `mods/` 目录。首次进入世界会在 `config/storyweaver-common.toml` 生成配置（桥接默认只绑 `127.0.0.1:25585`，token 随机生成）。

### 2) 装 DSH 插件

在 DSH 的 Plugins 页面选择 Add plugin，指向解压后的 `storyweaver-dsh` 目录（或 `plugin_manager install_bundle` 指向该绝对目录）。安装后会出现插件行 `storyweaver`，同时内置 `storyweaver` agent 预设。也附带 `dist/storyweaver-dsh-0.2.0-beta.tar.gz`（解压后即 `storyweaver-dsh/` 目录）。

在 DSH 插件设置页填写：mod 地址（默认 `http://127.0.0.1:25585`）、访问 token（可留空以沿用 mod TOML / 环境变量 `STORYWEAVER_TOKEN`）、runDir（留空 = 仓库 `mod/run`；玩样本整合包时填实例目录，如 `D:/PCL/.minecraft/versions/逆转未来2.3.3`）、唤醒器与 persona 等。

### 3) 开始玩

进入世界后 `player_join` 会唤醒 AI；也可以在游戏聊天里发 `! 这句话`（前缀可配）触发。AI 会在任务书里写新章节/任务、在聊天栏与标题播报剧情。游戏内按 **F9** 打开配置页。

## 配置

- **游戏内 F9 配置页**（6 页签）：常规（播报总开关/聊天栏 say/标题 title/语言 中文·English）、对话（聊天响应模式 全部·仅前缀·关闭、触发前缀、忽略玩家）、事件（7 个基础事件 + 11 个扩展事件开关，FTB 写入权限）、节奏（播报冷却、每分钟上限）、高级（桥接 host/port/token 掩码）、关于（运行状态与当前设置）。保存校验后立即写回 `config/storyweaver-common.toml` 并热生效。
- **DSH 插件设置页**：`modUrl`、`token`、`runDir`、`wakerEnabled`、`wakeTypes`、`pollMs`、`minWakeIntervalMs`、`persona`、`dialogueMinIntervalSeconds`、`newTaskCooldownSeconds`、`maxNewTasksPerWake`、`maxNewTasksPerHour`、`rewardRulePreset`（none/standard/generous/strict）、`learningEnabled`、`learningMaxEntries`、`learningInjectLimit`、`keepSpecialTags`、`qualityGateRetries`；另有 8 个一键预设（preview/apply/undo，不触碰连接配置）。
- **mod TOML 关键键**：`settings.narration`、`settings.language`（zh_cn/en_us）、`settings.channels`（chat/title）、`chat.triggerPrefix`、`chat.responseMode`、`chat.ignoredPlayers`、`events.*`、`events.sampleMaxPerTypePerWindow`、`events.sampleWindowSeconds`、`narration.cooldownSeconds`、`narration.maxPerMinute`、`ftb.writePermission`（off/ai_only/all）、`rewards.*`（maxPerQuest/maxItemCount/maxXp/maxXpLevels/maxRandomBonus/autoclaimDefault/itemWhitelist/itemBlacklist）。也可 `POST /config`（`{"patch":{...}}`）或 `/storyweaver config reload`。
- **HTTP 契约**（loopback + Bearer token，插件与 mod 唯一契约）：`GET /state /events /config /story /ftb/chapters /ftb/quests /ftb/progress /ftb/items /ftb/entities`；`POST /config /ftb/chapters /ftb/reload /story/reload /story/worldview /story/chapter /story/summary /tool/say /tool/title`。详细字段见 `docments/TROUBLESHOOTING.md` 与 `docments/DEVLOG.md`。

## 兼容性

| 项目 | 状态 |
|---|---|
| Minecraft 1.20.1 + Forge 47.x | ✅ 主战场（47.4.29 实测） |
| FTB Quests 2001.4.22 / Teams 2001.3.2 / Library 2001.2.13 / Architectury 9.1.12 | ✅ 实测（反射挂点 + DevRemap 运行态 jar） |
| 样本整合包「逆转未来 2.3.3」（257 mods，48 章既有任务书） | ✅ 端到端实测（R30/R32/R33/R34）；约 40 分钟运行无崩溃、无 StoryWeaver 日志异常 |
| FTB Teams 双人联机（同队共享进度 + 播报） | ✅ 开发整合包实测（R24） |
| 1.21.1 NeoForge（S7） | ⏳ 未开始，beta 后 backlog（触发条件：1.21.1 NeoForge 有 FTB Quests 实际需求，或要面向 1.21 发布） |
| Linux / macOS | 未验证（工具链与脚本目前在 Windows 上验证） |

## 已知问题 / 限制

- 桥接只绑 loopback（`127.0.0.1:25585`），暂不支持跨机联机（房主本机运行 DSH）。
- 默认只允许 AI 写新建章节或自己在 manifest 里的章节；覆盖原章节要显式打开 `ftb.writePermission=all` 且 `confirmOverwriteOriginal=true`。
- 不支持 `command`/`custom`/`stage` 奖励类型（有意为之：可审计、可回滚、避免绕过安全边界）。
- 版本 0.2.0-beta 之前用 cwd 创建的历史 DSH 会话仍属「未分组」，未做自动迁移（新会话会进 StoryWeaver 工作区 `<runDir>/storyweaver`）。
- 世界存档（区块/`level.dat`）不做在线快照；快照只含 `story.json` + FTB 任务书（含 `chapter_groups.snbt`、`reward_tables` 若存在）+ mod 配置。
- 高频事件（craft/smelt/item_pickup/block_place/block_break）默认关闭；开启后按 `sampleMaxPerTypePerWindow` / `sampleWindowSeconds` 采样并在窗口结束发 `event_summary`。
- 严格语言校验主要覆盖 `say`/`title`；章节/任务文本的语言质量在质量门里未做硬拒（只校验结构/数值/引用）。
- GitHub Actions CI 工作流已写好（`.github/workflows/ci.yml`），但当前环境没有 GitHub API 凭据（私有仓库 API 404），远端运行结果尚未确认。
- 兼容性测试目前只围绕「逆转未来 2.3.3」一套整合包；其他整合包/主流 mod 未逐个验证。

## 路线图

- **Beta 后（待用户确认）**：AI ADD MODS（与玩家协商找 mod、装 mod，玩家确认重启；块 9+ 未排期）；S7 1.21.1 NeoForge（beta 后 backlog，不占轮次预算）；更多整合包兼容性测试；CI 远端验证与 GitHub Release 凭据确认。
- **已完成**：R1–R35（块 1–7），详见 `docments/DEVLOG.md`、`docments/PLAN.md`。

## 许可证

[MIT](LICENSE)。FTB Quests/Teams/Library、Architectury、DeepSeek Harness、Forge、Mineflayer 等第三方组件各自遵循其许可证与本仓库无包含关系。

## 致谢

- FTB Quests / FTB Teams / FTB Library / Architectury 团队
- DeepSeek Harness（DSH）与插件体系
- Minecraft Forge / MCP 配置 / Mojang
- mineflayer 与 minecraft-mcp-server（开发期自用验收脚手架，不并入产品插件）
- 「逆转未来 2.3.3」整合包（兼容性实测样本）
- `docments/QUALITY.md` 中调研的开源项目：FTB Quests、Create、mineflayer、Architectury API

## 开发文档

- [docments/README.md](docments/README.md) —— 开发/状态总览
- [docments/DEVLOG.md](docments/DEVLOG.md) —— 每轮目标/改动/验收证据/决策日志
- [docments/PLAN.md](docments/PLAN.md) —— 五轮块计划与路线
- [docments/TROUBLESHOOTING.md](docments/TROUBLESHOOTING.md) —— 排查手册（安装、工具、waker、配置与日志）
- [docments/QUALITY.md](docments/QUALITY.md) —— 工程质量与开源项目调研
- [docments/MCBOT.md](docments/MCBOT.md)、[docments/COMPUTER-USE.md](docments/COMPUTER-USE.md)、[docments/GOAL.md](docments/GOAL.md)、[docments/DISCIPLINE.md](docments/DISCIPLINE.md)、[docments/SUBAGENTS.md](docments/SUBAGENTS.md)
- [docments/evidence/](docments/evidence/) —— 每轮验收证据
- [docments/RELEASE_v0.2.0-beta.md](docments/RELEASE_v0.2.0-beta.md) —— 本版发布说明

## Beta 说明

0.2.0-beta 是第一个对外试用/验证的 beta：功能链路已打通、有自动化测试（JUnit 59 + 插件 120 checks）与静态检查（Checkstyle/SpotBugs），并在「逆转未来 2.3.3」上完成端到端实测。但工具 schema、配置键、存档结构与预设文案仍可能随反馈调整；试用前请备份存档；遇到问题请附带 `docments/evidence` 风格日志、`/state` 与 `/events` 片段。CI 远端尚未验证，Release 页若未生成请按 `docments/RELEASE_v0.2.0-beta.md` 中的说明由维护者从 tag `v0.2.0-beta` 创建。
