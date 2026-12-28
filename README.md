<div align="center">

# StoryWeaver · 炉火协议

**给你的 Minecraft 整合包，接上一位住在火边的 AI 导演。**

[![version](https://img.shields.io/badge/version-0.2.0--beta-orange)](CHANGELOG.md)
[![Minecraft](https://img.shields.io/badge/Minecraft-1.20.1%20Forge%2047.x-brightgreen)](#兼容性)
[![DSH](https://img.shields.io/badge/DeepSeek%20Harness-0.3.x-blue)](#系统介绍)
[![tests](https://img.shields.io/badge/tests-JUnit%2064%20%7C%20plugin%20215%20checks-success)](.github/workflows/ci.yml)
[![CI](https://github.com/LCMasterSpark/StoryWeaver/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/LCMasterSpark/StoryWeaver/actions/workflows/ci.yml)
[![FTB addon](https://img.shields.io/badge/FTB%20Quests-unofficial%20add--on-orange)](#ftb-附属声明)
[![license](https://img.shields.io/badge/license-MIT-yellow)](LICENSE)

</div>

> 你照常玩 Minecraft。AI 在旁边读着你身上发生的事——进出世界、死亡、成就、聊天、完成任务、击杀、入夜……然后续写世界观、在 FTB 任务书里写新章节和任务、用聊天栏与屏幕标题播报剧情，也会接你的话。
>
> **不用写提示词，不用离开游戏。** 它的每一次写入都带着安全边界：默认只能改自己写的章节、写前自动快照、返回 diff 摘要、全程审计日志。

> **📢 FTB 附属声明**：StoryWeaver 是 **FTB Quests 的非官方附属（unofficial FTB Quests add-on）**——它依赖 FTB Quests / FTB Library / FTB Teams / Architectury 运行，向任务书写入章节、任务与任务线组。本项目与 **FTB 团队（FTB Team）没有任何关联，亦未获其认可或支持**；FTB Quests、FTB Teams、FTB Library 的版权与商标归各自作者所有。
>
> *StoryWeaver is an unofficial add-on to FTB Quests. It is not affiliated with, endorsed by, or supported by the FTB Team.*

**开放试用中：`0.2.0-beta`（2026-12-28）** · Minecraft 1.20.1 Forge · DeepSeek Harness 桌面版 · 已在 257 个 mod 的整合包「逆转未来 2.3.3」上端到端实测。

> **⚠️ 效果取决于你使用的 LLM**：本模组的最终效果由你使用的 LLM 模型决定。开发时的基准模型为 **deepseek-v4.1-flash-1214**；同时由于 LLM 的特性，其质量会有天然浮动——不同模型、不同时间、不同存档下的剧情与任务质量可能不同。建议使用能力较强的模型，并善用快照与回滚。

---

## 它玩起来是什么样

| 你在聊天栏说话，AI 用剧情接上 | AI 把新章节写进 FTB 任务书 |
|:---:|:---:|
| ![聊天播报](docments/evidence/R24-chat-dev.png) | ![AI 写的新章节](docments/evidence/R34-questbook.png) |

| 在整合包里新建「任务线组」 | 双人联机：队伍进度同步，两端都能看见 |
|:---:|:---:|
| ![任务线组](docments/evidence/R33-groups.png) | ![双人联机](docments/evidence/R24-chat-dev2.png) |

| 游戏内按 F9 自绘配置页 | DSH 侧栏里它自己的工作区 |
|:---:|:---:|
| ![F9 配置页](docments/evidence/R26-config-general.png) | ![DSH 侧栏](docments/evidence/R34-dsh-sidebar.png) |

更多实机截图与日志在 [`docments/evidence/`](docments/evidence/)：每轮真实测试留下的截图、HTTP 输出、会话记录与快照。

## 三步开始玩

**你需要**：Minecraft 1.20.1 + Forge 47.x；FTB Quests 2001.4.22 + FTB Library 2001.2.13 + FTB Teams 2001.3.2 + Architectury 9.1.12；DeepSeek Harness 桌面版 0.3.x。

1. **装 mod** — 把 [`storyweaver-0.2.0-beta.jar`](dist/storyweaver-0.2.0-beta.jar)（或 Releases 里的同名文件）放进整合包的 `mods/` 目录。
2. **装 DSH 插件** — 解压 [`storyweaver-dsh-0.2.0-beta.tar.gz`](dist/storyweaver-dsh-0.2.0-beta.tar.gz)，在 DSH 的 **插件 → Add plugin** 里选择解压后的 `storyweaver-dsh/` 目录并启用 `storyweaver`。打开插件设置，把 **runDir** 填成你的整合包实例目录（例如 `D:/PCL/.minecraft/versions/逆转未来2.3.3`）。
3. **进游戏** — 进入世界后自动唤醒 AI；也可以在聊天栏发 `! 这句话`（前缀可配）。游戏内按 **F9** 打开配置页。

第一次装、连不上或想改默认行为：看 [TROUBLESHOOTING.md](docments/TROUBLESHOOTING.md)；下载产物与校验和见 [RELEASE_v0.2.0-beta.md](docments/RELEASE_v0.2.0-beta.md)。

---

## 系统介绍

### 它是怎么工作的

```mermaid
flowchart LR
    P["玩家 / 整合包"] -->|"Forge 事件"| M["StoryWeaver mod<br/>1.20.1 Forge"]
    M -->|"回环 HTTP 127.0.0.1:25585<br/>/state /events /ftb/* /story/*"| D["DSH 插件<br/>storyweaver-dsh"]
    D -->|"waker 事件唤醒"| A["AI 导演<br/>storyweaver agent"]
    A -->|"storyweaver_* 工具"| D
    D -->|"质量门 · 写保护 · 自动快照"| M
    M -->|"writeChapter / reload"| Q["FTB Quests 任务书"]
    M -->|"say / title"| P
```

- **mod 侧**（1.20.1 Forge）：监听游戏事件、维护 `/state` 与 `/events`、提供只绑回环的 HTTP 桥、读写 FTB 任务书与剧情书、承载 F9 配置页与播报。
- **DSH 插件侧**：进程内 waker 轮询事件并唤醒会话、提供 26 个 `storyweaver_*` 原生工具、质量门、经验库、指标、DSH 设置页与 7 张角色卡 / 一键预设；会话自动归入 DSH 侧栏的 `StoryWeaver` 工作区。
- 没有独立 Node 进程、没有额外端口对外暴露；所有写入经 mod 校验，默认带 AI 章节清单（`storyweaver-manifest.json`）、自动快照、diff 与审计日志（`storyweaver-audit.jsonl`）。

### 一次真实的夜晚（来自样本实测）

1. 玩家 `LCMasterSpark` 进入「逆转未来 2.3.3」的存档 → mod 记录 `player_join` → 插件 waker 在几秒内唤醒 AI 会话。
2. AI 依次读 `/state`、`/events`、剧情书、`ftb_list_chapters`（48 章原任务书）、物品/实体目录，并调用 `storyweaver_ftb_guide` 查看可用的任务语汇。
3. 它写下新章节 `arctic_echo`「冰原的余温」：3 个任务，依赖原整合包已有任务的 code，带 `item`/`xp` 奖励与 `optional` 支线。
4. 质量门放行 → 自动快照 → 清单/审计落盘 → `ftb_reload`（49 章 2192 题）→ 中文标题/聊天播报（非 Dev 预设自动带 `[DS] ` 前缀）。
5. 玩家完成新任务 → `quest_completed` 事件（FTB Teams 下两名队员都会记入）→ 下一次唤醒继续写剧情；聊天栏发 `!` 同样能把它叫醒。

### 能做什么

- **事件感知 → 唤醒 AI**：玩家进出、死亡、成就、聊天（响应模式：全部/仅前缀/关闭，支持忽略名单）、任务完成；扩展事件：维度切换、合成、熔炼、拾取/获得物品、击杀（含 Boss/模组怪 entity id）、睡眠、夜晚/黎明/新一天、方块放置/破坏。高频事件默认关闭，可开启采样并在窗口结束时收到 `event_summary` 汇总。
- **AI 记忆与世界书**：AI 通读任务书生成作者只读的「世界书 / 剧情书」（`codex.json`，按玩家解锁进度过滤剧透），并拥有可写可回滚的「记忆神殿」（短期事件缓冲 / 中期剧情摘要 / 长期实体卡·事实·偏好·踩坑）；waker 唤醒时自动注入相关世界书与记忆摘要。
- **AI 剧情与任务**：读写剧情书（`storyworldview/tone/chapters/summaries`）与 FTB 章节/任务/条件/奖励/任务线组；聊天栏与屏幕标题播报；内置 8 个一键预设（炉边陪伴、守夜人·标准、长线史诗、硬核挑战、安静低打扰、防火女、抽象派·破坏性预警、Dev 模式）；严格语言校验（中文预设拒绝整段英文，英文预设拒绝中文）。
- **FTB 写安全**：默认 `ftb.writePermission=ai_only`，AI 只能创建或修改自己写入的章节；覆盖原章节需显式 `all` + `confirmOverwriteOriginal:true`；每次写入前自动快照；返回 diff 摘要（章节/任务/依赖/大章变化）；未知依赖、自依赖、循环依赖、未知物品、超限奖励与不支持的奖励类型被校验/质量门拒绝。
- **真实 FTB 任务语汇**：`dependencies`（16-hex code 或同章 `key`）、`dependencyRequirement`、`minRequiredDependencies`、`optional`、`canRepeat`+`repeatCooldown`、`requireSequentialTasks`、`progressionMode`、`hideUntilDepsComplete/Visible`、`hideDetailsUntilStartable`、`hideTextUntilComplete`、`invisibleUntilCompleted` + `invisibleUntilTasks`、`maxCompletableDeps`、`questLinks`，以及大章 `group`/`groupTitle`（新建并追加 `chapter_groups.snbt`，保留原文）。AI 先读任务图再嵌合原整合包任务。
- **奖励与时机**：`item / xp / xp_levels / choice / loot / random / all_table / toast / advancement`（`command/custom/stage` 有意不支持）；支持 `autoclaim`、`teamReward`、`excludeFromClaimAll`、`ignoreRewardBlocking`、数量/随机加成；奖励上限与物品白/黑名单可调（默认每任务 8 个、物品 128、经验 1000、等级 50、随机加成 16）。
- **模组内容感知**：`GET /ftb/items` 与 `storyweaver_ftb_list_items`（注册表物品 + 原任务奖励用量排序）、`GET /ftb/entities` 与 `storyweaver_ftb_list_entities`；`/state` 带 `mods` 与 `dimensions`。实测 AI 在任务中引用了模组实体 `cataclysm:abyss_blast`、维度 `bf_dimension:arctic_base` 与物品 `apotheosis:gem`。
- **质量与学习**：生成质量门（路径化 `issues` 反馈 + 有限重试预算）、世界级经验库（`learnings.json`：active/pending/disabled、相关度注入、更新/回滚/归档）、指标落盘（`$DSH_HOME/storyweaver/metrics.json`）。
- **两端配置**：游戏内 F9 全屏自绘配置页（常规/对话/事件/节奏/高级/关于，保存即写回 TOML 与 `/state`）；DSH 插件设置页与预设面板；`POST /config` 热更新与 `/storyweaver config reload`。
- **样本实测**：在「逆转未来 2.3.3」（1.20.1 Forge，257 mods，48 章既有任务书）上完成端到端复验：真实 `player_join` 唤醒写章、模组物品奖励领取、模组实体/维度引用、大章创建、聊天唤醒、快照回滚，约 40 分钟运行无崩溃。

<details>
<summary><b>查看 26 个原生工具与 HTTP 端点</b></summary>

**插件工具（`storyweaver_*`）**：`get_state`、`get_events`、`say`、`title`、`ftb_list_chapters`、`ftb_list_quests`、`ftb_get_progress`、`ftb_list_items`、`ftb_list_entities`、`ftb_guide`、`ftb_write_chapter`、`ftb_reload`、`story_get`、`story_set_worldview`、`story_open_chapter`、`story_add_summary`、`ftb_book`、`codex_write`、`codex_query`、`recall`、`memory`、`snapshot_create`、`snapshot_list`、`snapshot_restore`、`learn`、`metrics`。

**mod HTTP（loopback + Bearer token）**：`GET /state /events /config /story /ftb/chapters /ftb/quests /ftb/progress /ftb/items /ftb/entities`；`POST /config /ftb/chapters /ftb/reload /story/reload /story/worldview /story/chapter /story/summary /tool/say /tool/title`。字段详见 [TROUBLESHOOTING.md](docments/TROUBLESHOOTING.md) 与 [DEVLOG.md](docments/DEVLOG.md)。

</details>

### 配置一览

- **游戏内 F9 配置页（6 页签）**：常规（播报总开关 / 聊天栏 say / 标题 title / 语言 中文·English）、对话（响应模式 全部·仅前缀·关闭、触发前缀、忽略玩家）、事件（7 个基础 + 11 个扩展事件开关，FTB 写入权限）、节奏（播报冷却、每分钟上限）、高级（桥接 host / port / token 掩码）、关于（运行状态与当前设置）。
- **DSH 插件设置页**：`modUrl`、`token`、`runDir`、`wakerEnabled`、`wakeTypes`、`pollMs`、`minWakeIntervalMs`、`persona`、`dialogueMinIntervalSeconds`、`newTaskCooldownSeconds`、`maxNewTasksPerWake`、`maxNewTasksPerHour`、`rewardRulePreset`（none/standard/generous/strict）、`learningEnabled`、`learningMaxEntries`、`learningInjectLimit`、`keepSpecialTags`、`qualityGateRetries`；8 个一键预设支持 preview / apply / undo，不改连接配置。
- **mod TOML 关键键**（`config/storyweaver-common.toml`）：`settings.narration/language/channels`、`chat.triggerPrefix/responseMode/ignoredPlayers`、`events.*`、`events.sampleMaxPerTypePerWindow/sampleWindowSeconds`、`narration.cooldownSeconds/maxPerMinute`、`ftb.writePermission`、`rewards.*`（maxPerQuest / maxItemCount / maxXp / maxXpLevels / maxRandomBonus / autoclaimDefault / itemWhitelist / itemBlacklist）。

### 兼容性

| 项目 | 状态 |
|---|---|
| Minecraft 1.20.1 + Forge 47.x | ✅ 主战场（47.4.29 实测） |
| FTB Quests 2001.4.22 / Teams 2001.3.2 / Library 2001.2.13 / Architectury 9.1.12 | ✅ 实测 |
| 样本整合包「逆转未来 2.3.3」（257 mods，48 章既有任务书） | ✅ 端到端实测（R30 / R32 / R33 / R34）；约 40 分钟运行无崩溃、无 StoryWeaver 日志异常 |
| FTB Teams 双人联机（同队共享进度 + 播报） | ✅ 实测（R24） |
| 1.21.1 NeoForge | ⏳ 未开始，beta 后 backlog（触发条件：1.21.1 NeoForge 有 FTB Quests 实际需求，或要面向 1.21 发布） |
| Linux / macOS | 未验证（工具链与脚本目前在 Windows 上验证） |

### 已知问题 / 限制

- 桥接只绑 loopback（`127.0.0.1:25585`），暂不支持跨机联机/专用服务器（房主本机运行 DSH）。
- 默认只允许 AI 写新建章节或自己在 manifest 里的章节；覆盖原章节需显式打开 `ftb.writePermission=all` 且 `confirmOverwriteOriginal=true`。
- 不支持 `command`/`custom`/`stage` 奖励类型（有意为之：可审计、可回滚、避免绕过安全边界）。
- 0.2.0-beta 之前用 cwd 创建的历史 DSH 会话仍属「未分组」，未做自动迁移（新会话会进 StoryWeaver 工作区 `<runDir>/storyweaver`）。
- 世界存档（区块 / `level.dat`）不做在线快照；快照只含 `story.json` + FTB 任务书（含 `chapter_groups.snbt`、`reward_tables` 若存在）+ mod 配置。
- 高频事件默认关闭；开启后按 `sampleMaxPerTypePerWindow` / `sampleWindowSeconds` 采样并在窗口结束发 `event_summary`。
- 严格语言校验主要覆盖 `say`/`title`；章节/任务正文的语言质量在质量门里未做硬拒（只校验结构/数值/引用）。
- 兼容性测试目前只围绕「逆转未来 2.3.3」一套整合包；其他整合包/主流 mod 未逐个验证。

### 路线图

- **Beta 后（待确认）**：AI ADD MODS（与玩家协商找 mod、装 mod，玩家确认重启；未排期）；S7 1.21.1 NeoForge（beta 后 backlog）；更多整合包兼容性测试；CI 远端验证与 GitHub Release 凭据确认。
- **已完成**：R1–R35（块 1–7）及 CI / 主页完善（R36），详见 [DEVLOG.md](docments/DEVLOG.md)、[PLAN.md](docments/PLAN.md)。

### 开发文档

- [docments/README.md](docments/README.md) —— 开发/状态总览
- [docments/DEVLOG.md](docments/DEVLOG.md) —— 每轮目标 / 改动 / 验收证据 / 决策日志
- [docments/PLAN.md](docments/PLAN.md) —— 五轮块计划与路线
- [docments/TROUBLESHOOTING.md](docments/TROUBLESHOOTING.md) —— 排查手册
- [docments/QUALITY.md](docments/QUALITY.md) —— 工程质量与开源项目调研
- [docments/evidence/](docments/evidence/) —— 每轮验收证据
- [docments/RELEASE_v0.2.0-beta.md](docments/RELEASE_v0.2.0-beta.md) —— 本版发布说明

---

## FTB 附属声明

StoryWeaver 是 **FTB Quests 的非官方附属模组（unofficial add-on）**，不是 FTB 团队的官方产品：

- **依赖**：FTB Quests `2001.4.22`、FTB Library `2001.2.13`、FTB Teams `2001.3.2`（以及 Architectury `9.1.12`）；通过其公开 API 与数据文件读写任务书、监听任务完成事件、共享队伍进度。
- **非官方**：本项目不是 FTB 官方项目，也未被 FTB 团队背书或支持。FTB、FTB Quests、FTB Teams、FTB Library 的商标与版权归 FTB Team 及其各自作者所有。
- **代码边界**：本仓库以 MIT 许可证发布（见 [LICENSE](LICENSE)），不包含任何 FTB 模组的代码或资源文件；运行时依赖由用户按各自许可证自行安装。
- 本项目与 FTB 团队无隶属、赞助或合作关系；相关名称仅用于说明兼容目标与依赖关系。

## 许可证

[MIT](LICENSE)。FTB Quests/Teams/Library、Architectury、DeepSeek Harness、Forge 等第三方组件遵循各自许可证，与本仓库无包含关系。

## 致谢

- FTB Quests / FTB Teams / FTB Library / Architectury 团队（StoryWeaver 是它们的非官方附属）
- DeepSeek Harness（DSH）与插件体系
- Minecraft Forge / Mojang
- 开源项目调研对象：FTB Quests、Create、mineflayer、Architectury API（见 [QUALITY.md](docments/QUALITY.md)）
- 「逆转未来 2.3.3」整合包（兼容性实测样本）

## 效果取决于你使用的 LLM

StoryWeaver 的 mod 与插件提供事件感知、工具、校验、快照与提示词框架，**最终剧情、任务与播报的质量取决于你为 DSH 会话选择的 LLM 模型**。

- **开发与验收基准模型**：`deepseek-v4.1-flash-1214`（DeepSeek Harness 会话模型）。
- LLM 具有随机性与上下文敏感性：同一输入在不同时间也可能出现质量波动；更换模型、推理档位或上下文长度后，效果可能明显不同。出现跑题、空话或漏用工具时，可改用更强的模型、调低唤醒频率，或回滚后重试。
- 本文档与发布说明中的示例截图来自基准模型，不代表所有模型都能达到同样表现。

## Beta 说明

0.2.0-beta 是第一个对外试用/验证的 beta：链路已打通，自动化测试（JUnit 59 + 插件 120 checks）与静态检查（Checkstyle/SpotBugs）全绿，并在「逆转未来 2.3.3」上完成端到端实测。但工具 schema、配置键、存档结构与预设文案仍可能随反馈调整；试用前请备份存档；遇到问题请附带 `/state`、`/events` 与日志片段。CI 流程见 `.github/workflows/`（`ci.yml` 与 tag 触发的 `release.yml`）；首次可在 Actions 页面手动 Run workflow 发布当前 tag。
