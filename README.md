<div align="center">

# StoryWeaver · 炉火协议

**给你的 Minecraft 整合包，接上一位住在火边的 AI 导演。**

[![version](https://img.shields.io/badge/version-0.3.0--beta-orange)](CHANGELOG.md)
[![Minecraft](https://img.shields.io/badge/Minecraft-1.20.1%20Forge%2047.x-brightgreen)](#兼容性)
[![DSH](https://img.shields.io/badge/DeepSeek%20Harness-0.3.x-blue)](#系统介绍)
[![tests](https://img.shields.io/badge/tests-JUnit%2064%20%7C%20plugin%20225%20checks-success)](.github/workflows/ci.yml)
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

**开放试用中：`0.3.0-beta`（2026-12-29）** · Minecraft 1.20.1 Forge · DeepSeek Harness 桌面版 · 已在 257 个 mod 的整合包「逆转未来 2.3.3」上端到端实测，块 8「产品化：StoryWeaver · AI 导演」（R37–R45）已完成。

> **⚠️ 效果取决于你使用的 LLM**：本模组的最终效果由你使用的 LLM 模型决定。开发时的基准模型为 **deepseek-v4.1-flash-1214**；同时由于 LLM 的特性，其质量会有天然浮动——不同模型、不同时间、不同存档下的剧情与任务质量可能不同。建议使用能力较强的模型，并善用快照与回滚。

---

## 它玩起来是什么样

| 你在聊天栏说话，AI 用剧情接上 | AI 把新章节写进 FTB 任务书 |
|:---:|:---:|
| ![聊天播报](docments/evidence/R24-chat-dev.png) | ![AI 写的新章节](docments/evidence/R34-questbook.png) |

| 在整合包里新建「任务线组」 | 双人联机：队伍进度同步，两端都能看见 |
|:---:|:---:|
| ![任务线组](docments/evidence/R33-groups.png) | ![双人联机](docments/evidence/R24-chat-dev2.png) |

| 游戏内 `F9` 配置页（0.3 角色页） | DSH 插件设置页（角色卡 + 试听） |
|:---:|:---:|
| ![F9 配置页](docments/evidence/R42-f9-role.png) | ![DSH 插件设置页](docments/evidence/R42-dsh-role.png) |

| DSH 插件首页（角色与试听） | 管理面板 + 状态卡 |
|:---:|:---:|
| ![插件角色页](docments/evidence/R42-dsh-voice.png) | ![管理面板](docments/evidence/R43-dsh-manage.png) |

| 首启安装向导 | DSH 侧栏里它自己的工作区 |
|:---:|:---:|
| ![首启向导](docments/evidence/R44-dsh-wizard.png) | ![DSH 侧栏](docments/evidence/R34-dsh-sidebar.png) |

更多实机截图与日志在 [`docments/evidence/`](docments/evidence/)：每轮真实测试留下的截图、HTTP 输出、会话记录与快照。

## 三步开始玩

**你需要**：Minecraft 1.20.1 + Forge 47.x；FTB Quests 2001.4.22 + FTB Library 2001.2.13 + FTB Teams 2001.3.2 + Architectury 9.1.12；DeepSeek Harness 桌面版 0.3.x。

1. **装 DSH 插件** — 解压 [`storyweaver-dsh-0.3.0-beta.tar.gz`](dist/storyweaver-dsh-0.3.0-beta.tar.gz)，在 DSH 的 **插件 → Add plugin（安装本地插件）** 里选择解压后的 `storyweaver-dsh/` 目录并启用 `storyweaver`。
2. **装 mod** — 在插件设置顶部的 **向导** 页点「重新扫描实例」，选中你的整合包实例（例如 `D:/PCL/.minecraft/versions/逆转未来2.3.3`）点「一键安装到这里」；它会复制 `storyweaver-0.3.0-beta.jar` 到 `mods/` 并自动写好 `runDir`。也可以手动把 [`storyweaver-0.3.0-beta.jar`](dist/storyweaver-0.3.0-beta.jar) 放进整合包的 `mods/` 目录，再把 **runDir** 填成实例目录。
3. **进游戏** — 第一次进入世界会自动播报欢迎并开始通读任务书建立世界书/剧情书（可在 **管理** 页跳过或重建通读）；之后事件与聊天 `! 这句话` 会唤醒 AI。游戏内按 **F9** 打开 7 页签配置页，DSH 插件页有完整的 7 类设置 + 向导 + 管理。

第一次装、连不上或想改默认行为：看 [TROUBLESHOOTING.md](docments/TROUBLESHOOTING.md)；下载产物、校验和与版本说明见 [RELEASE_v0.3.0-beta.md](docments/RELEASE_v0.3.0-beta.md) 与 [GitHub Releases v0.3.0-beta](https://github.com/LCMasterSpark/StoryWeaver/releases/tag/v0.3.0-beta)；桌面交付压缩包 `StoryWeaver-0.3.0-beta.zip` 内附超详细《安装教程.md / .txt》。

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
- **DSH 插件侧**：进程内 waker 轮询事件并唤醒会话、提供 26 个 `storyweaver_*` 原生工具、剧透/文风门、质量门、世界书/剧情书/记忆神殿、检索注入、首启向导、管理面板、指标与 DSH 设置页（7 类 + 向导 + 管理，8 张角色卡与试听）；会话自动归入 DSH 侧栏的 `StoryWeaver` 工作区。
- 没有独立 Node 进程、没有额外端口对外暴露；所有写入经 mod 校验，默认带 AI 章节清单（`storyweaver-manifest.json`）、自动快照、diff 与审计日志（`storyweaver-audit.jsonl`）。

### 一次真实的夜晚（来自样本实测）

1. 玩家 `LCMasterSpark` 进入「逆转未来 2.3.3」的存档 → mod 记录 `player_join` → 插件 waker 在几秒内唤醒 AI 会话。
2. AI 依次读 `/state`、`/events`、剧情书、`ftb_list_chapters`（48 章原任务书）、物品/实体目录，并调用 `storyweaver_ftb_guide` 查看可用的任务语汇。
3. 它写下新章节 `arctic_echo`「冰原的余温」：3 个任务，依赖原整合包已有任务的 code，带 `item`/`xp` 奖励与 `optional` 支线。
4. 质量门放行 → 自动快照 → 清单/审计落盘 → `ftb_reload`（49 章 2192 题）→ 中文标题/聊天播报（非 Dev 预设自动带 `[DS] ` 前缀）。
5. 玩家完成新任务 → `quest_completed` 事件（FTB Teams 下两名队员都会记入）→ 下一次唤醒继续写剧情；聊天栏发 `!` 同样能把它叫醒。

### 能做什么

- **事件感知 → 唤醒 AI**：玩家进出、死亡、成就、聊天（响应模式：全部/仅前缀/关闭，支持忽略名单）、任务完成；扩展事件：维度切换、合成、熔炼、拾取/获得物品、击杀（含 Boss/模组怪 entity id）、睡眠、夜晚/黎明/新一天、方块放置/破坏。高频事件默认关闭，可开启采样并在窗口结束时收到 `event_summary` 汇总。
- **AI 记忆与世界书**：首次进入世界自动通读任务书生成作者只读的「世界书 / 剧情书」（`codex.json`，按玩家解锁进度过滤剧透；可跳过、重建、编辑），并拥有可写可回滚的「记忆神殿」（短期事件缓冲 / 中期剧情摘要 / 长期实体卡·事实·偏好·踩坑）；waker 唤醒时自动注入相关世界书与记忆摘要，并支持世界书式检索注入（`storyweaver_recall`：关键词 + 常驻 + 近期 + 预算，仅注入已解锁条目，带来源/归属/剧透标签）。
- **AI 剧情与任务**：读写剧情书（`storyworldview/tone/chapters/summaries`）与 FTB 章节/任务/条件/奖励/任务线组；聊天栏与屏幕标题播报；内置 8 张角色卡（防火女（默认，按《黑暗之魂3》防火女，不并抽象派）、炉边陪伴、守夜人（并长线史诗）、硬核挑战、网文系统风、DEV、空角色、创哥（极 OP、任务炸裂、奖励离谱））；播报默认自然收尾给下一步任务建议（基于已解锁/进度、不剧透、不机械重复）；每张卡有正反例、3 句试听与文风上限，配合剧透门（锁定世界书/剧情卷词不入播报与章节）与严格语言校验（中文预设拒绝整段英文，英文预设拒绝中文）；每唤醒 say/title 次数上限，可沉默。
- **FTB 写安全**：默认 `ftb.writePermission=ai_only`，AI 只能创建或修改自己写入的章节；覆盖原章节需显式 `all` + `confirmOverwriteOriginal:true`；每次写入前自动快照；返回 diff 摘要（章节/任务/依赖/大章变化）；未知依赖、自依赖、循环依赖、未知物品、超限奖励与不支持的奖励类型被校验/质量门拒绝。
- **四层内容模型 + 追加节点**：作者主线 / 作者支线 / AI 自写支线 / AI 追加节点；`appendTo` 只能向作者章追加可选子节点（锚点=已完成或依赖满足+可见可开始），只增不改原文、锚点完成前隐藏；追加奖励默认允许可关；写前快照/审计/回滚一致；写作范围门禁可分别关闭 AI 自写章、追加作者主线/支线。
- **首启向导 + 一键善后 + 管理面板**：DSH 插件页「向导」扫描 PCL/官方启动器实例、一键安装 mod jar 并自动写 `runDir`、安装前基准备份、一键清理 AI 内容回安装前（先备份当前 AI 数据）、诊断报告导出与人话报错；「管理」状态卡可暂停唤醒/静音/停止写作，编辑/停用/删除世界书条目与剧情卷，查看/编辑/回滚/清空/压缩/迁移记忆神殿，清空/重建前自动备份 `codex.backup.json` 并可从备份恢复。
- **真实 FTB 任务语汇**：`dependencies`（16-hex code 或同章 `key`）、`dependencyRequirement`、`minRequiredDependencies`、`optional`、`canRepeat`+`repeatCooldown`、`requireSequentialTasks`、`progressionMode`、`hideUntilDepsComplete/Visible`、`hideDetailsUntilStartable`、`hideTextUntilComplete`、`invisibleUntilCompleted` + `invisibleUntilTasks`、`maxCompletableDeps`、`questLinks`，以及大章 `group`/`groupTitle`（新建并追加 `chapter_groups.snbt`，保留原文）。AI 先读任务图再嵌合原整合包任务。
- **奖励与时机**：`item / xp / xp_levels / choice / loot / random / all_table / toast / advancement`（`command/custom/stage` 有意不支持）；支持 `autoclaim`、`teamReward`、`excludeFromClaimAll`、`ignoreRewardBlocking`、数量/随机加成；奖励上限与物品白/黑名单可调（默认每任务 8 个、物品 128、经验 1000、等级 50、随机加成 16）；奖励尺度新增「理赔」档，选档自动抬上限到允许最大值 32/9999/100000/10000/9999（保留 5 项危险物品黑名单）。
- **模组内容感知**：`GET /ftb/items` 与 `storyweaver_ftb_list_items`（注册表物品 + 原任务奖励用量排序）、`GET /ftb/entities` 与 `storyweaver_ftb_list_entities`；`/state` 带 `mods` 与 `dimensions`。实测 AI 在任务中引用了模组实体 `cataclysm:abyss_blast`、维度 `bf_dimension:arctic_base` 与物品 `apotheosis:gem`。
- **质量与学习**：生成质量门（路径化 `issues` 反馈 + 有限重试预算）、世界级经验库（`learnings.json`：active/pending/disabled、相关度注入、更新/回滚/归档）、指标落盘（`$DSH_HOME/storyweaver/metrics.json`）。
- **两端配置（0.3 玩家向重构）**：游戏内 F9 全屏自绘配置页 7 页签（角色 / 何时开口 / 写作范围 / 尊重整合包 / 播报 / 记忆神殿 / 高级诊断，滚轮滚动、保存即写回 TOML 与 `/state`）；DSH 插件设置页 7 类全量 + 向导 + 管理；两侧共用同一份设置清单（`lib/catalog.js`，名称/默认/说明一致）；书写范围、地图查看、考据严格度门禁即时生效；`POST /config` 热更新与 `/storyweaver config reload`。
- **样本实测**：在「逆转未来 2.3.3」（1.20.1 Forge，257 mods，48 章既有任务书）上完成端到端复验：真实 `player_join` 唤醒写章、模组物品奖励领取、模组实体/维度引用、大章创建、聊天唤醒、快照回滚，约 40 分钟运行无崩溃；块 8 追加：四层追加节点实机 43/43（HTTP）与 AI 工具流 append→reload→snapshot_restore 回滚一致、角色门禁 / 剧透门 / 文风门 / 每唤醒上限实机、F9 与 DSH 页面 7 类截图、Trait/switch 门禁、首启向导干净样本安装到首句播报、首次通读触发/跳过/重建、真实样本一键清理（48 章基线哈希一致）与 F9 人话报错。

<details>
<summary><b>查看 26 个原生工具与 HTTP 端点</b></summary>

**插件工具（`storyweaver_*`）**：`get_state`、`get_events`、`say`、`title`、`ftb_list_chapters`、`ftb_list_quests`、`ftb_get_progress`、`ftb_list_items`、`ftb_list_entities`、`ftb_guide`、`ftb_write_chapter`、`ftb_reload`、`story_get`、`story_set_worldview`、`story_open_chapter`、`story_add_summary`、`ftb_book`、`codex_write`、`codex_query`、`recall`、`memory`、`snapshot_create`、`snapshot_list`、`snapshot_restore`、`learn`、`metrics`。

**mod HTTP（loopback + Bearer token）**：`GET /state /events /config /story /ftb/chapters /ftb/quests /ftb/progress /ftb/items /ftb/entities /ftb/book`；`POST /config /ftb/chapters /ftb/reload /story/reload /story/worldview /story/chapter /story/summary /tool/say /tool/title`。

**DSH 插件 HTTP**：`POST /api/storyweaver/{describe, mutate, test, presets, catalog, modconfig, diagnose, manage, setup}`（0.3 新增 catalog / modconfig / diagnose / manage / setup）。字段详见 [TROUBLESHOOTING.md](docments/TROUBLESHOOTING.md) 与 [DEVLOG.md](docments/DEVLOG.md)。

</details>

### 配置一览

- **游戏内 F9 配置页（7 页签）**：角色 / 何时开口（聊天回应方式 全部·仅前缀·不回、触发前缀、忽略玩家）/ 写作范围（AI 写任务书的权限、单个任务最多奖励、物品叠加、经验/等级/随机加成上限、autoclaim、白/黑名单）/ 尊重整合包（地图查看提示、考据严格度提示）/ 播报（总开关、语言 中文·English、播报方式 聊天栏·屏幕标题、冷却、每分钟上限、聊天栏事件开关）/ 记忆神殿（17 个事件开关 + 采样窗口与数量）/ 高级诊断（桥接 host / port / token 掩码，保存校验与中文人话报错）；滚轮查看更多，角色/尊重整合包中由 DSH 插件管理的项显示说明。
- **DSH 插件设置页（7 类 + 向导 + 管理）**：角色（8 张角色卡/附加人格/保留标记/试听/一键风格预设）、何时开口（唤醒开关、事件类型、轮询、间隔、话量、新任务配额、奖励预设（含理赔档）、经验学习）、写作范围（`writeAiChapters`、`appendAuthorMain`、`appendAuthorSide`、`appendRewardsEnabled`、奖励与写保护）、尊重整合包（`mapViewEnabled`、`loreStrictness standard/strict/loose`）、播报（语言/频道等）、记忆神殿（经验库/注入上限/记忆）、高级诊断（连接、测试、排错体检、`modUrl`、`token`、`runDir`、`pollMs`、`keepSpecialTags`、`qualityGateRetries`、`learningMaxEntries`、`learningInjectLimit`、`codexAutoBuild`、`styleRole`）；向导（扫描实例/一键安装/基准备份/一键清理/诊断导出）；管理（状态卡、暂停/静音/停止写作、世界书/剧情卷/记忆、重建/跳过通读、迁移）。
- **mod TOML 关键键**（`config/storyweaver-common.toml`）：`settings.narration/language/channels`、`chat.triggerPrefix/responseMode/ignoredPlayers`、`events.*`（18 项）、`events.sampleMaxPerTypePerWindow/sampleWindowSeconds`、`narration.cooldownSeconds/maxPerMinute`、`ftb.writePermission`（off/ai_only/all）、`rewards.*`（maxPerQuest / maxItemCount / maxXp / maxXpLevels / maxRandomBonus / autoclaimDefault / itemWhitelist / itemBlacklist）。

### 兼容性

| 项目 | 状态 |
|---|---|
| Minecraft 1.20.1 + Forge 47.x | ✅ 主战场（47.4.29 实测） |
| FTB Quests 2001.4.22 / Teams 2001.3.2 / Library 2001.2.13 / Architectury 9.1.12 | ✅ 实测 |
| 样本整合包「逆转未来 2.3.3」（257 mods，48 章既有任务书） | ✅ 端到端实测（R30 / R32 / R33 / R34 / R37–R45）；约 40 分钟运行无崩溃、无 StoryWeaver 日志异常；37 类设置默认一致性、写作范围/剧透门/文风门、首启向导、一键清理（48 章基线哈希一致）与首次通读/跳过/重建已实测 |
| FTB Teams 双人联机（同队共享进度 + 播报） | ✅ 实测（R24） |
| 1.21.1 NeoForge | ⏳ 未开始，beta 后 backlog（触发条件：1.21.1 NeoForge 有 FTB Quests 实际需求，或要面向 1.21 发布） |
| Linux / macOS | 未验证（工具链与脚本目前在 Windows 上验证） |

### 已知问题 / 限制

- 桥接只绑 loopback（`127.0.0.1:25585`），暂不支持跨机联机/专用服务器（房主本机运行 DSH）。
- 默认只允许 AI 写新建章节或自己在 manifest 里的章节；覆盖原章节需显式打开 `ftb.writePermission=all` 且 `confirmOverwriteOriginal=true`。
- 不支持 `command`/`custom`/`stage` 奖励类型（有意为之：可审计、可回滚、避免绕过安全边界）。
- 0.2.0-beta 之前用 cwd 创建的历史 DSH 会话仍属「未分组」，未做自动迁移（新会话会进 StoryWeaver 工作区 `<runDir>/storyweaver`）；`manage` 的 `migrate` 可迁移旧 `learnings.json` / `story.json` 摘要到记忆神殿。
- 0.3.0-beta 首次通读：单次会话可能只读完部分章节（样本实测 6/48 章），任务书很大时可在管理页续读/重建通读（下次唤醒按 `readNextOffset` 继续）；AI 章节首次追加后作者章的 `origin` 仍为 `author`、`layer` 变为 `ai_appended`。
- 世界存档（区块 / `level.dat`）不做在线快照；快照只含 `story.json` + FTB 任务书（含 `chapter_groups.snbt`、`reward_tables` 若存在）+ mod 配置。
- 高频事件默认关闭；开启后按 `sampleMaxPerTypePerWindow` / `sampleWindowSeconds` 采样并在窗口结束发 `event_summary`。
- 严格语言校验覆盖 `say`/`title`（硬拒并要求重写），章节/任务正文的语言质量提供文风门提示与长度/禁语/感叹号校验（`roles.js` 文风上限）；完整语义质量仍取决于所用模型。
- 地图查看关闭（`mapViewEnabled=false`）会拒绝 AI 调用任务书地图读取工具（`ftb_book`/`ftb_list_chapters`/`ftb_list_quests`），写范围门禁拒绝对应写入；考据严格度 `strict` 检查未知模组命名空间/物品。
- 兼容性测试目前只围绕「逆转未来 2.3.3」一套整合包；其他整合包/主流 mod 未逐个验证。

### 路线图

- **进行中（块 9，R46–R51）**：R46 API 模式核心、R47 拆箱即用（独立宿主随 mod 内置，进世界自动拉起 + 7 页签本机 UI + 一键安装向导）、R48 创哥/理赔/播报下一步/提示词调校、R49 指令模式（默认关、黑名单直拒、白名单可选、FTB 永远禁、审计）、R50 两侧设置页大改（共用 9 类目录；F9 9 页签含宿主状态按钮，独立宿主目录驱动 9 类+向导+管理，DSH 插件页 0.4.0-beta 9 类+向导+管理）已完成（版本 0.4.0-beta 开发中，详见 [DEVLOG.md](docments/DEVLOG.md)）；R51 前置修复（创哥/理赔安全上限 + 开发中/占位物品规则：单任务物品总量默认 ≤4096、XP 上限不变、全局禁用裸翻译键/空壳物品并过滤列表）已完成；接下来 R51 0.3b 反馈修复 + 0.4.0-beta 交付。
- **Beta 后（待确认）**：AI ADD MODS（与玩家协商找 mod、装 mod，玩家确认重启；未排期）；S7 1.21.1 NeoForge（beta 后 backlog）；更多整合包兼容性测试。
- **已完成**：R1–R35（块 1–7）、CI / 主页完善（R36）、块 8 产品化「StoryWeaver · AI 导演」（R37–R45，0.3.0-beta，2026-12-29 GitHub Release + 桌面交付）；详见 [DEVLOG.md](docments/DEVLOG.md)、[PLAN.md](docments/PLAN.md)、[CHANGELOG.md](CHANGELOG.md)。

### 开发文档

- [docments/README.md](docments/README.md) —— 开发/状态总览
- [docments/DEVLOG.md](docments/DEVLOG.md) —— 每轮目标 / 改动 / 验收证据 / 决策日志
- [docments/PLAN.md](docments/PLAN.md) —— 五轮块计划与路线
- [docments/TROUBLESHOOTING.md](docments/TROUBLESHOOTING.md) —— 排查手册
- [docments/QUALITY.md](docments/QUALITY.md) —— 工程质量与开源项目调研
- [docments/evidence/](docments/evidence/) —— 每轮验收证据
- [docments/RELEASE_v0.3.0-beta.md](docments/RELEASE_v0.3.0-beta.md) —— 本版发布说明（0.3.0-beta）；历史 [v0.2.0-beta](docments/RELEASE_v0.2.0-beta.md)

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

0.3.0-beta（2026-12-29）是产品化后的公开测试版：产品名统一为「StoryWeaver · AI 导演」，包含 7 张角色卡与剧透/文风门、四层内容模型与追加节点、世界书/剧情书/记忆神殿与检索注入、玩家向 7 类设置（F9 + DSH 插件页）、管理面板、首启安装向导/一键善后与首次通读；自动化测试（JUnit 64 + 插件 225 checks）与静态检查（Checkstyle/SpotBugs）全绿，R37–R45 均有实机证据（`docments/evidence/`）。但工具 schema、配置键、存档结构与角色文案仍可能随反馈调整；试用前请备份存档；遇到问题请附带 `/state`、`/events` 与日志片段。GitHub Release 附件由 `.github/workflows/release.yml`（tag 触发）构建，发布说明为 `docments/RELEASE_v0.3.0-beta.md`。
