# Changelog

格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)；版本号与正式 release 说明见 R35。

## [Unreleased]

### Added
- **R52（块 9 完成后，用户 m19551）**：F9「写作与奖励」页新增「删除 AI 内容」按钮（两击确认，经 `/storyweaver purge-ai confirm` 在服务端执行）——删除 manifest 标记的 AI 自写章节，并从作者章节中剥离 AI 追加节点；按括号层级解析 FTB 换行分隔的 quest 元素、保留 CRLF/tab 与作者原文逐字节不变；manifest 清理并写 `purge-ai` 审计；删除后 `ftbquests reload`；`FtbAiCleanup.purge` 新类；JUnit 82 tests（+6）/ Checkstyle 0 / SpotBugs 0；样本实机 API 级（13 章 + 4 节点，作者章 sha 逐字节还原）与 F9 UI 两击确认实测；证据 `docments/evidence/R52-*`。

## [0.4.0-beta] - 2026-12-30

### Added
- **0.4.0-beta 交付（块 9 收口）**：全量回归（JUnit 76 / Checkstyle 0 / SpotBugs 0、插件 263 checks、宿主 35 checks、host bundle 35,064,010 B/24 entries）；样本实机端到端——0.4.0-beta jar 部署后独立宿主自动释放启动于 `127.0.0.1:25584`（`/api/health` 0.4.0-beta），DSH 插件通道 `storyweaver_get_state` 读到 `rewardRules.maxTotalItemCount=4096` 并经 `storyweaver_say` 中文播报含下一步建议；独立宿主 API 模式（mock OpenAI）连接测试、`!` 玩家消息唤醒、say/title 投递与 style gate 复述拦截；指令模式默认关直接拒绝；向导 `status`「一切正常」与实例扫描；`R51-final-*` 证据；新建 `docments/RELEASE_v0.4.0-beta.md`、更新 README/CHANGELOG/PLAN/DEVLOG/安装教程与桌面 `StoryWeaver-0.4.0-beta.zip`；`dist/storyweaver-0.4.0-beta.jar`（35,008,883 B sha256 `77ec1fdaf0dd7d585877626046fca1c1a8df271d433e163dff4e0bc9946d5a65`）、`storyweaver-dsh-0.4.0-beta.tar.gz`（本地 151,275 B sha256 `aa19eba87465455312d283cf551c3e5a3c2851e980731edb042a1a21ce257b71`，CI 附件以 Release 页面 SHA256SUMS 为准）；GitHub Release `v0.4.0-beta`（tag 推送触发）。注：0.3b 实测已知问题清单用户尚未提供，按计划记录暂跳。
- R51 前置修复（块 9，用户 m18829/m18845/m18906/m18948）：创哥/理赔安全上限——新增 `rewards.maxTotalItemCount`（默认 4096，限制单任务全部物品奖励总量含随机额外；XP 上限保持 100000/10000 不变）；创哥预设改为 32 份奖励/单份 128/随机额外 16/总量 4096；所有角色全局禁用开发中/占位/未翻译/空壳物品（裸翻译键 `item.apotheosis.gem`「Errored gem with no bonus!」、`item.tacz.modern_kinetic_gun` GunId 空等），`ItemCatalog` 列表过滤 + `RewardRules`/`FtbQuests`/`qualitygate` 写入校验，合法锻造/升级/扩展模板豁免；`CatalogData`（43 mod 项）与 F9 写作与奖励页显示 `单任务物品总量上限`；JUnit 76、Checkstyle/SpotBugs 0、插件 263 checks、宿主 35 checks；实机 7/7 与 AI 实机 `r51_ai_probe`（32×128=4096 钻石礼包过质量门+mod 校验+reload+播报下一步含建议）；证据 `docments/evidence/R51-*`。
- R50（块 9 第 5 轮）：两侧设置页大改——共用 9 类目录 `lib/catalog.js`（plugin 32 + mod 42 项）并生成 `CatalogData.java`；F9 目录驱动 9 页签（连接页宿主状态/启动·打开·停止按钮，高级页桥接/宿主状态）；独立宿主 `GET /api/catalog` 与目录驱动 `host/ui.html`（宿主状态卡、测试 AI 连接、停止宿主、角色卡试听、黑白名单 chips 删除确认、排错体检、向导、管理）；DSH client 打开向导/管理入口；host bundle 增 catalog.js（24 entries）；插件 257 checks、宿主 35 checks、JUnit 76、Checkstyle/SpotBugs 0；jar 35,003,698 B sha256 `fc4619aa…`；F9 9 页/宿主/DSH 截图与 parity 0 mismatch 证据 `docments/evidence/R50-*`。
- R49（块 9 第 4 轮）：指令模式（默认关）——mod `commands.enabled`（false）/`commands.whitelist`（[]）/`commands.blacklist`（14 危险根，可编辑）；新 `core/CommandPolicy`（黑名单直接拒绝、白名单非空仅允许名单且黑名单优先、`execute ... run` 嵌套按内层根、`ftbquests`/`ftbteams` 永远拒绝）；`POST /tool/command` 经服务器命令分发 + 审计 `command` 行 + `/state.commands`；F9 8 页签「指令模式」（删除黑名单需再点一次保存确认）；插件 catalog 8 类 + 第 18 工具 `storyweaver_run_command` + waker 提示 + client 黑白名单芯片；独立宿主指令模式页；插件 257 checks、宿主 33 checks、JUnit 76、Checkstyle/SpotBugs 0；实机 HTTP 17/17 PASS + AI `say` 成功 + 审计 + F9 截图；证据 `docments/evidence/R49-*`。
- R46（块 9 第 1 轮）：API 模式核心——插件 `lib/api-host.js`（OpenAI 兼容 `/chat/completions`、模型会话宿主抽象 `modelSource=dsh|api`、自填 base URL/model/key（掩码+测试连接）、超时与每唤醒步数上限、多轮 tool_call 复用插件工具、`api-*.jsonl`/summary 记录不写 key、人话错误）；`POST /api/storyweaver/api-test`；describe/catalog/diagnose 不回显 key；`resolveClient` 唤醒分流与 wake epoch 持久化；单测 245 checks；样本 + mock OpenAI 实机 `player_message` → say/title。
- R48（块 9 第 3 轮）：创哥 + 理赔 + 播报下一步 + 提示词优化——新增第 8 张角色卡「创哥」（`chuangge`，风格门放宽）；7 张旧卡提示词/正反例/试听重写（防火女 110 字、去省略号与重复；默认仍防火女）；第 8 预设 `chuangge` 与奖励尺度 `claim` 理赔（选档自动抬 mod rewards 上限；R51 前置修复后改为 32/128/100000/10000/16/总量 4096，保留 5 项危险物品黑名单；插件/host/UI/catalog 同步）；waker 硬规则「自然收尾给下一步任务建议（已解锁/进度相关、不剧透、不重复）」；ftbguide/persona 更新；测试 插件 251 checks、宿主 31 checks；实机创哥任务书 `chuangge_insane_bounty`（96 奖励）过质量门、`r48_claim_probe` 面包任务完成 → quest_completed → 创哥播报含下一步建议，NBT XpLevel 17→10018、钻石 21 组×64；证据 `docments/evidence/R48-*`。
- R47（块 9 第 2 轮）：拆箱即用——独立宿主 `host/`（便携 Node 24.22.3 + host + 15 个纯模块打成 `storyweaver-host.zip` 35,053,262 B 随 mod 内置；首次进世界自动释放到 `<gameDir>/storyweaver-host` 并拉起；7 页签本机 UI、`/api/{health,status,settings,api-test,modconfig,setup,manage,shutdown}`、26 工具门禁、waker API 模式；`host/test.mjs` 31 checks）；`StoryWeaverHost`/`StoryWeaverMod` 自动启动与停止、F9 高级诊断页宿主状态/「打开宿主设置页」按钮、配置 `host.autoStart`/`host.port`；`r44.findModJar` 支持目录；版本号 0.4.0-beta（jar 34,979,610 B sha256 `fe8e82d3…`）；隔离 DSH 的干净 Forge 实例实测一键安装→自动宿主→填 key→首句播报，样本实机 F9/宿主 UI 截图与 `R47-*` 证据。

## [0.3.0-beta] - 2026-12-29

### Added
- **0.3.0-beta 交付（用户 m16794「确认+github+桌面交付」）**：块 8 goal 完成（rev13 complete）；GitHub Release `v0.3.0-beta`（tag 推送触发 `release.yml` 自动构建 mod jar + DSH 插件 tar.gz + SHA256SUMS，发布说明 `docments/RELEASE_v0.3.0-beta.md`）；桌面交付 `StoryWeaver-0.3.0-beta.zip`（含 mod jar、DSH 插件压缩包与解压目录、SHA256SUMS、超详细《安装教程.md/.txt》）；README/CHANGELOG/PLAN/DEVLOG 更新到 0.3.0-beta。Release 附件：`storyweaver-0.3.0-beta.jar`（152094 B sha256 `86e7e939…`）、`storyweaver-dsh-0.3.0-beta.tar.gz`（CI 构建 131332 B sha256 `770ff945…`）、`SHA256SUMS.txt`；桌面压缩包 `StoryWeaver-0.3.0-beta.zip`（453737 B sha256 `99c2c02f541aad66b147da25fd10231cc20f0b7697d65ad13d9467fb9ceea432`）。
- R45（块 8 第 9 轮）：块 8 收口——发布说明 `docments/RELEASE_v0.3.0-beta.md`、README/CHANGELOG 0.3.0-beta 条目与走查清单；R44 遗留（干净环境安装→第一句播报、首次通读触发/跳过/重建、真实样本一键清理、向导页截图、F9 人话报错）已于 2026-12-29 补做实机并通过。
- R44（块 8 第 8 轮）：首启安装向导 + 一键善后——插件 `lib/r44.js`（扫描 PCL/官方实例、一键安装 mod jar 并写 runDir、安装前基准备份与一键清理回安装前（先备份当前）、诊断导出、人话报错）、`POST /api/storyweaver/setup`、首次进世界欢迎与首次通读自动触发（`firstReadProvider`/`autoFirstReadKey`，可跳过可重建、manage `codex_skip`）、DSH 设置页「向导」页签；临时目录自检通过、实机 scan 发现样本（238 jar/含 FTB Quests）与诊断导出成功；遗留干净环境全链路/首次通读/清理实机与向导页截图至 R45。
- R43（块 8 第 7 轮）：管理面板 + 状态卡——插件 `POST /api/storyweaver/manage`（状态卡；暂停/静音/停止写作；世界书条目与剧情卷编辑/删除；清空/重建通读前自动备份 `codex.backup.json` 并可从备份恢复；记忆神殿查看/编辑/停用/删除/清空/回滚/压缩/旧数据迁移）；DSH 设置页新增「管理」页签；插件测试 225 checks；样本实机 32/32 PASS 与 `R43-*` 证据。
- R42（块 8 第 6 轮）：玩家向设置重构 + 文案统一「StoryWeaver · AI 导演」——插件 `lib/catalog.js` 共用设置清单（7 类：角色/何时开口/写作范围/尊重整合包/播报/记忆神殿/高级诊断；插件 26 项 + 游戏内 37 项，名称/默认/说明同一来源）；新开关 `writeAiChapters`/`appendAuthorMain`/`appendAuthorSide`/`mapViewEnabled`/`loreStrictness`（真实门禁：地图查看关闭拒绝读任务书地图，写作范围关闭拒绝相应写入，严格考据拒未知模组命名空间）；`/api/storyweaver/{catalog,modconfig,diagnose}` 与 6 项「排错体检」；waker prompt【写作范围与尊重整合包（R42）】；DSH 设置页按 7 类重写（角色卡试听、一键预设差异预览、插件+游戏内设置同页保存、游戏内改动走 mod `/config` 代理、恢复推荐默认、测试连接、排错体检）；游戏内 F9 配置页按 7 类重写（玩家向文案、滚轮滚动、通用行、保存逐键 `applySetting` 并失败回滚）；locale/package 元数据升 0.3.0-beta；实机证据 `R42-*`（F9 与插件页 7 类截图、门禁会话、一致性/诊断输出、215 checks、JUnit 64）。
- R41（块 8 第 5 轮）：剧透/文风门 + 7 角色卡 + 试听——插件 `lib/roles.js`（炉边陪伴、守夜人并长线史诗、硬核挑战、防火女默认按《黑暗之魂3》防火女不并抽象派、网文系统风、DEV、空角色；正反例、试听 3 句、文风上限）；`lib/stylegate.js`（模板腔 26、字数/感叹号/复述检测、章节字段上限、锁定世界书/全锁剧情卷词表剧透门）；`presets.js` 8→7；`say/title` 每唤醒上限 + 文风/剧透门（违规拒绝并要求重写），`ftb_write_chapter` 章节文风+剧透门；waker prompt【角色卡（R41）】；client 角色卡与试听按钮；实测 206 checks + 防火女/网文系统风角色门禁实机证据。
- R40（块 8 第 4 轮）：四层内容模型 + 追加节点——mod `SnbtAppender` 与 `FtbQuests.writeChapter` `appendTo`（仅向作者/AI 章追加可选节点、锚点需 completed 或 visible+startable、强制 optional+hide_until_deps_complete、只增不改原文、layer `ai_appended`、`appendedNodeCount`/`appendedNodes`）、`FtbWriteStore.recordAppended`（manifest `appendedChapters` + audit `append-node`）；插件质量门 append 分支、`ftb_write_chapter` schema `appendTo`、`appendRewardsEnabled` 配置、guide/waker/cordis 四层模型、快照备份/恢复 `storyweaver-manifest.json`、legacy 快照 reconcile + audit `restore-snapshot`；实机 HTTP 43/43 + AI 工具流 append→reload→snapshot_restore 回滚一致；JUnit 64、插件测试 188 checks、Checkstyle/SpotBugs 0。
- R39（块 8 第 3 轮）：世界书式检索注入（`lib/recall.js`：关键词 + 常驻 + 近期 + 预算，解锁过滤、仅 active 记忆、来源/归属/剧透标签；`storyweaver_recall` 工具；waker `recallProvider` 与【检索注入（R39）】提示段；插件测试 177 checks）
- R38（块 8 第 2 轮）：记忆神殿——插件 `lib/memory.js`（`runDir/saves/<world>/storyweaver/memory.json`；短期事件/对话缓冲、中期剧情摘要时间线、长期实体卡/事实/偏好/踩坑，archive/history 回滚）、`storyweaver_memory` 工具（15 个 action，含幂等 migrate 导入旧 learnings/story 摘要）、waker 事件缓冲与【记忆神殿（R38）】prompt 注入、cordis persona；作者 codex.json 保持只读分离；插件测试 160 checks。
- R37（块 8 第 1 轮）：世界书 + 剧情书（`GET /ftb/book` 分页通读全任务书、`progressJson.unlocked`、`codex.json` 剧情卷/世界书条目 + 来源/剧透 requires、`storyweaver_ftb_book` / `codex_write` / `codex_query`、`codexProvider` 与首次通读/断点续读 `readNextOffset`）。
## [0.2.0-beta] - 2026-12-28

### Added
- R36：CI 流程完善（`.github/workflows/ci.yml` 多 JDK、wrapper 校验、测试报告上传、`dist/` 产物打包；新增 `.github/workflows/release.yml` 推 tag 自动创建/更新 GitHub Release，可在 Actions 手动 Run workflow 指定已有 tag）；根 README 重写为「简介 → 效果截图与三步上手 → 系统介绍」，并声明 StoryWeaver 是 FTB Quests 的非官方附属（unofficial add-on，与 FTB 团队无关联）；修复 `.gitignore` 误忽略 `mod/config/checkstyle`/`spotbugs` 导致 CI 缺配置的问题（现 CI 全绿）；CI 失败时在 check annotations 输出 Gradle 日志尾部便于公开排障。
- Beta 发布打包：`dist/storyweaver-0.2.0-beta.jar` + `dist/storyweaver-dsh-0.2.0-beta.tar.gz`，根目录 GitHub 主页 README、MIT LICENSE、Beta 说明与发布说明（`docments/RELEASE_v0.2.0-beta.md`）。
- R34：`GET /ftb/entities` 模组实体目录与 `ftb_list_entities`（MOD_TOOLS 16）、样本兼容性/高频事件实测、DSH 侧栏 StoryWeaver 分组确认。
- R33：FTB 大章/任务线组（`groups` 读、`group`/`groupTitle` 写、`chapter_groups.snbt` 追加、质量门/guide/schema 同步、快照回滚含分组）。
- R32：奖励幅度增强（默认上限上调 + tier 提示）、`GET /ftb/items` 模组物品目录与奖励用量排序、`ftb_list_items`、插件会话归入 DSH 工作区 StoryWeaver、`quest_completed` NPE 修复。
- R31：Checkstyle + SpotBugs 静态检查（`mod/config/{checkstyle,spotbugs}`）、`scripts/check.sh` 一键门禁、GitHub Actions CI（`.github/workflows/ci.yml`）、`docments/QUALITY.md` 开源项目调研笔记、补强单元测试（BridgeServer 参数辅助 / FtbQuests 纯辅助 / StoryBook 行为）、`.editorconfig`。
- R26–R30：游戏内 6 页签设置页 + 8 一键预设 + 严格语言校验；FTB 写安全（AI 章节清单/审计/自动快照/非 AI 原章保护）；任务条件语汇 + `storyweaver_ftb_guide`；奖励与时机字段 + 模组/事件感知 + 事件采样汇总；生成质量门 + 经验库学习闭环 + 指标；样本整合包全链路复验。
- R21–R25：`@local/storyweaver-dsh` 原生插件化（16→19 个 `storyweaver_*` 工具 + 进程内 waker）、FTB Teams 双人联机复验。
- R1–R20：HTTP 桥、MCP 桥与预设、FTB 读写/回滚/事件、快照与韧性、S5 遗留、游戏内 F9 配置页、S1–S7 核对。

## [0.1.0] - 2026-12-26

### Added
- 初始可运行基线：Forge 1.20.1 mod（`com.storyweaver`）+ DSH 插件（`@local/storyweaver-dsh` 0.1.x→0.2.0）。
