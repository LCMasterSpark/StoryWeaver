# StoryWeaver v0.2.0-beta — 发布说明

**发布日期**：2026-12-28
**适用**：Minecraft 1.20.1 · Forge 47.x · FTB Quests 2001.4.22（+ Library 2001.2.13 / Teams 2001.3.2 / Architectury 9.1.12） · DeepSeek Harness 0.3.x（0.3.0-rc.5 实测）
**状态**：Beta 首版（面向试用与验证）

> GitHub Release 页说明：本版 git tag `v0.2.0-beta` 已创建并推送。仓库已配置 `.github/workflows/release.yml`：在 GitHub Actions 页面打开 **Release** 工作流 → **Run workflow**，tag 填 `v0.2.0-beta`，即可自动构建产物并创建/更新 Release 页面（需要仓库 Actions 已启用、GITHUB_TOKEN 具备默认 contents: write 权限）；之后推新的 `v*` tag 会自动触发。若希望手动创建：选择 tag `v0.2.0-beta`，标题填 `v0.2.0-beta — StoryWeaver Beta`，正文粘贴本文件，并上传下方两个产物作为 assets。

## 下载产物

| 文件 | 大小 | SHA-256 |
|---|---|---|
| `storyweaver-0.2.0-beta.jar` | 139337 B | `b41e61b808c2ec7f9caf2cefe44c403d27733b78979a845ff04b78e465636afd` |
| `storyweaver-dsh-0.2.0-beta.tar.gz` | 66404 B | `cd4b772ce4856bd3f45b37be4e9c17d49292fc8d4cc7931fd0626c0ce50a3351` |

仓库内位置：`dist/`。插件包解压后为 `storyweaver-dsh/` 目录（含 `package.json`、`cordis.patch.yml`、`lib/`、`locale/`、`icon.svg`），在 DSH 的 Plugins → Add plugin 选该目录安装。

## 本版亮点（R26–R34 累计）

- **事件 → 唤醒 → 剧情/任务闭环**：DSH 原生插件 `@local/storyweaver-dsh`（`storyweaver` 行/预设）内置进程内 waker；真实事件（进出服、死亡、成就、聊天前缀 `!`、任务完成、维度切换、合成、熔炼、拾取、击杀含模组怪 entity id、睡眠、夜晚/黎明/新一天、方块放置/破坏）驱动 AI 写剧情书与 FTB 章节；高频事件默认关闭，可开启采样并收到 `event_summary` 汇总。
- **FTB 写安全**：`ftb.writePermission=ai_only` 默认只允许写新建/AI 自有章节（`storyweaver-manifest.json` 清单）；覆盖原章节需 `all` + `confirmOverwriteOriginal:true`；写前插件自动快照 + 返回 diff 摘要 + 审计日志 `storyweaver-audit.jsonl`；未知依赖/自依赖/循环依赖/未知物品/超限奖励/不支持奖励类型被校验拒绝；`ftb_reload` 仅刷 TeamData（不覆盖刚写章节、不丢玩家进度）。
- **任务语汇**：前置 `dependencies`（原任务 16-hex code 或同批 `key`）、`dependencyRequirement`、`minRequiredDependencies`、`optional`、`canRepeat`+`repeatCooldown`、`requireSequentialTasks`、`progressionMode`、`hideUntilDepsComplete/Visible`、`hideDetailsUntilStartable`、`hideTextUntilComplete`、`invisibleUntilCompleted` + `invisibleUntilTasks`、`maxCompletableDeps`、`questLinks`、章节级时机字段、大章 `group` / `groupTitle`（新建追加 `chapter_groups.snbt`，不改原组）；`storyweaver_ftb_guide` 工具提供完整手册。
- **奖励**：item / xp / xp_levels / choice / loot / random / all_table / toast / advancement（`command/custom/stage` 不支持）；`autoclaim`、`teamReward`、`excludeFromClaimAll`、`ignoreRewardBlocking` 等；奖励上限与物品白/黑名单可调（默认 8 个/任务、128 物品、1000 经验、50 级、随机加成 16）；`autoclaim=enabled` 实测自动发放（xp 等级 0→4）。
- **模组内容感知**：`GET /ftb/items` + `storyweaver_ftb_list_items`、`GET /ftb/entities` + `storyweaver_ftb_list_entities`，`/state` 带 mods/dimensions；实测 AI 在任务中引用 `apotheosis:gem`、`cataclysm:abyss_blast`、`bf_dimension:arctic_base`。
- **质量与学习**：生成质量门（issues 路径反馈 + 有限重试预算）、世界级经验库（`learnings.json`，active/pending/disabled、相关度注入、更新/回滚/归档）、指标 `$DSH_HOME/storyweaver/metrics.json`；严格语言校验（`zh_cn` 拒纯英文、`en_us` 拒任何中文）；非 Dev 预设清洗特殊标签并加 `[DS] ` 前缀；8 个一键预设。
- **配置两侧**：游戏内 F9 6 页签自绘配置页（保存即写回 TOML 与 `/state`）；DSH 插件设置页 + 预设面板；`POST /config` 热更新 + `/storyweaver config reload`。
- **DSH 工作区**：插件自动创建 `StoryWeaver` 工作区（`<runDir>/storyweaver`），waker 会话归组显示；旧会话按用户指示暂不迁移。
- **兼容性实测样本**：逆转未来 2.3.3（1.20.1 Forge，257 mods，48 章既有任务书 + 奖励表）：AI 自动唤醒写章、模组物品/实体/维度引用、大章创建、聊天唤醒、快照回滚、约 40 分钟运行无崩溃、crash-reports 空。

## 安装 / 快速开始

1. 把 `storyweaver-0.2.0-beta.jar` 放入整合包 `mods/`；首次进世界生成 `config/storyweaver-common.toml`（loopback `127.0.0.1:25585`，随机 token）。
2. DSH → Plugins → Add plugin → 选解压后的 `storyweaver-dsh/` 目录（或 `plugin_manager install_bundle` 指向绝对目录）；启用插件行 `storyweaver`。
3. 插件设置页确认/填写：mod 地址（默认 `http://127.0.0.1:25585`）、token（留空=沿用 mod TOML / `STORYWEAVER_TOKEN`）、`runDir`（留空=仓库 `mod/run`；整合包填实例目录，例如 `D:/PCL/.minecraft/versions/逆转未来2.3.3`）。
4. 进世界 → `player_join` 自动唤醒 AI（或游戏聊天发 `! 内容`）→ 看任务书新章节与聊天/标题播报；游戏内按 F9 打开配置页。

## 校验

- 本机门禁：`bash scripts/check.sh` / gradle `test compileJava checkstyleMain spotbugsMain --no-configuration-cache --no-daemon` → BUILD SUCCESSFUL（JUnit **59 tests, 0 failures**；Checkstyle 0；SpotBugs 0），插件 `node test/test.mjs` → **120 checks passed**。
- CI（`.github/workflows/ci.yml`）：wrapper 校验 + mod（JDK 8/17/25、`test compileJava checkstyleMain spotbugsMain`、报告上传）+ plugin（Node 24 `node test/test.mjs`）+ package（`jar renameJar`、`dist/` 产物与 `SHA256SUMS.txt` 上传）；tag 自动发布见 `release.yml`（首次可用 Actions 手动触发）。
- 样本实机：样本 `mods/` 装入 `storyweaver-0.2.0-beta.jar` 后启动，日志出现 `StoryWeaver 0.2.0-beta loaded` 与 `StoryWeaver hooked FTB Quests quest_completed events`，桥接 `127.0.0.1:25585` 就绪（证据 `docments/evidence/R35-jar-loaded.txt`）。
- 详细每轮验收证据：`docments/evidence/R1-*` … `R35-*`；开发日记 `docments/DEVLOG.md`；排查手册 `docments/TROUBLESHOOTING.md`。

## 已知问题 / 限制

- 桥接只绑 loopback；不支持跨机联机/专用服务器。
- 1.21.1 NeoForge 未开始（beta 后 backlog）；Linux/macOS 未验证；兼容性测试目前只围绕逆转未来 2.3.3。
- `command`/`custom`/`stage` 奖励不支持（安全/审计考虑）。
- 世界存档不做在线快照（只拍 story + FTB quests + mod 配置）。
- 严格语言校验覆盖 say/title 播报；章节/任务正文未做硬性语言拒绝。
- 0.2.0-beta 前创建的旧会话仍属 DSH「未分组」（新会话进 StoryWeaver 工作区）。
- GitHub Actions 工作流（`ci.yml` / `release.yml`）已配置并通过 YAML 语法校验（`evidence/R36-yaml-valid.txt`），但本机无 GitHub API 凭据，远端运行结果待验证（见文首）。
- Release 页面由 `release.yml` 在 Actions 页面手动 Run workflow（指定 `v0.2.0-beta`）或后续推 tag 自动创建；也可按文首手动创建。

## 升级说明（从 0.1.0 开发基线）

- mod 版本号 0.1.0 → 0.2.0-beta（`mods.toml` 与产物名；插件 package version 同步 0.2.0-beta）。
- 配置新增键（`events.*` 扩展、`events.sample*`、`rewards.*`、`chat.*`、`ftb.writePermission` 等）首次启动自动补齐默认值；`ftb.writePermission` 默认 `ai_only`。
- 插件新增 `runDir`、`qualityGateRetries`、`learningMaxEntries`、`learningInjectLimit` 等设置；`/api/storyweaver/presets` 可一键套用 8 个预设并 undo。
- 参见 `CHANGELOG.md`。
