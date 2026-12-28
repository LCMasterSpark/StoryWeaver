# 工程质量与规范调研笔记（R31）

日期：2026-12-28。目标（用户 m09894 / m11957）：向大型开源项目学习工程化经验，落到 StoryWeaver 仓库；按用户 m11996 预算精简——只上 Checkstyle + SpotBugs（ErrorProne 可选）、补关键单测、加 `check.sh` + CI，**不做**无谓格式化大重构、不引运行时依赖、不动既有逻辑与 HTTP 契约。

## 1. 典范项目观察（GitHub API 实取，样本存 `D:/JAVA项目/tools/tmp/oss/`）

| 项目 | 做法 | 可借鉴点 | 我们落地 |
|---|---|---|---|
| [FTBTeam/FTB-Quests](https://github.com/FTBTeam/FTB-Quests) | Gradle 多加载器（fabric-loom + NeoForge moddev）；`build.gradle` 用 `apply from: https://raw.githubusercontent.com/FTBTeam/mods-meta/v1/gradle/{maven,publishing-2,utils,changelog}.gradle` 共享构建约定；CI `.github/workflows/build.yml` 调 reusable workflow `FTBTeam/mods-meta/.github/workflows/standard-release.yml@main`（JDK25、secrets 注入） | 构建约定集中复用；changelog 自动化；CI 与发布同源 | 单项目单加载器，不抽共享 meta 脚本；有 `CHANGELOG.md`、独立 CI；发版留给 R35 |
| [creators-of-create/Create](https://github.com/creators-of-create/Create) | `.github/workflows/build.yml`：push/PR/dispatch → checkout@v4 → JDK21 → `gradle/actions/setup-gradle@v4` → `./gradlew build` → 非 release 跑 `runGameTestServer` → 仅 release 输入才 `publishMods`；另有 `SECURITY.md`、`Jenkinsfile`、`AGENTS.md`（注意：其 AGENTS 声明「no LLM contributions」——仅借其「把规则显式化」的结构，不照搬政策；我们的协作规则在 `docments/DISCIPLINE.md`/`SUBAGENTS.md`） | CI 分阶段（build / test / release gate）；gametest server 作自动验收；发布需显式触发 | CI 拆 `mod` + `plugin` 两个 job；`workflow_dispatch`；发布 R35 用显式输入加 workflow |
| [PrismarineJS/mineflayer](https://github.com/PrismarineJS/mineflayer) | `package.json`：`test` → mocha，`pretest` → `standard && standard-markdown`（lint 即测试前置）；`engines node >=22`；`.github/workflows/ci.yml`：concurrency cancel-in-progress、Lint job、按 `testedVersions` 分 matrix、起真实 MC server 的集成任务 | 零框架小项目用 plain-node 自测就够；lint 放测试前置；并发取消省额度 | 插件自测保持 `node test/test.mjs`（无 npm 依赖）；`scripts/check.sh` 把 mod 与插件检查串成单命令；CI 加 `concurrency: cancel-in-progress` |
| [Architectury/architectury-api](https://github.com/Architectury/architectury-api) | 每个 MC 版本一条分支一份 workflow（`1.19_push.yml`）；`gradle/wrapper-validation-action` 校验 wrapper；`licenser` `licenseCheck`；`setup-java` temurin；`--no-daemon`；上传 artifacts | 版本分支隔离；wrapper 校验与许可证检查；产物上传 | 单版本仓库；wrapper 校验/许可证/产物校验并入 R35 发布清单 |

## 2. 静态检查选型与落地

- **Checkstyle 10.21.4**（`mod/config/checkstyle/checkstyle.xml`，阿里云 maven 可达）：高信号规则 `UnusedImports / RedundantImport / AvoidStarImport / EqualsHashCode / StringLiteralEquality / SimplifyBoolean* / EmptyStatement / FallThrough / OuterTypeFilename / ModifierOrder`，以及 `FileTabCharacter / NewlineAtEndOfFile / FileLength(≤2000) / LineLength(≤200)`。**刻意不启用** `NeedBraces / LeftCurly / RightCurly / OneStatementPerLine`（现有代码大量单行 `if`，首轮 164 条中 160+ 是这三类纯格式噪声——预算精简下不做格式化重构）。
- **SpotBugs 4.10.5**（Gradle 插件 `com.github.spotbugs` 6.5.15，`effort=max`、`reportLevel=medium`、`mod/config/spotbugs/exclude.xml`）：首轮 13 条发现 → 修复真实问题 9 处、白名单排除 4 类（均写明理由）。
  - 修复：`StoryWeaverConfigScreen.editBox` 先 `Component.literal(value)` 后再判空（可能 NPE）→ 先算 `safe`；删除未读字段 `contentW`；`StoryBook.save` / `FtbWriteStore.writeAtomic` 对 `Path.getParent()` 判空；`FtbQuests.writeChapter` 章节逃逸检查改用 `startsWith`（并对 `chaptersDir.getParent()` 判空）；`GameEvents` 去掉恒真的 `instanceof LivingEntity` 与恒假的 `overworld == null`；`RewardRules.SUPPORTED` 改为不可变集合。
  - 排除：`FtbQuests.boolOrNull` 的 `NP_BOOLEAN_RETURN_NULL`（`null` = 字段缺省，对应 FTB Tristate 缺省继承章节）；`GameEvents`/`StoryBook` 的 `EI_EXPOSE_REP2`（共享的 `EventStore` 是设计意图）；`StoryWeaverMod.MS_EXPOSE_REP`（live `StoryBook` 访问器）。
- **仓库顺序坑**：阿里云 public 能供 JUnit / Checkstyle / SpotBugs，但 `bmclapi2` 对 Maven Central 组会 302 到 `cmcc.mirrors.ustc.edu.cn/bmclapi/...`（本机 connection refused）→ 把阿里云仓库排在 bmcl 之前，Forge/MC 依赖仍走 mavenizer + bmcl，静态检查与 JUnit 走阿里云。
- **ErrorProne**：未接入。原因：需插到 ForgeGradle 的 javac 参数链，JDK17 + ErrorProne 2.3x 在可用环境未验证；SpotBugs 已覆盖 NPE/空指针/不可变集合/无效检查等缺陷类。列为 backlog（有明确需要再评估）。

## 3. 测试补强（自动化测试数：35 → 51，增加 16）

- 为把「无 MC 依赖的桥/反射层辅助逻辑」纳入 JUnit，把 `BridgeServer` 的纯参数辅助（`round2` / `stringField` / `intField` / `parseLong` / `parseId` / `parseQuery`）与 `FtbQuests` 的纯辅助（`hex` / `normCode` / `resolveQuestTarget` / `esc`）从 `private` 放宽为包内可见，行为不变。
- 新增：`BridgeServerParseTest`（6）、`FtbQuestsHelpersTest`（4）、`StoryBookTest`（6：默认书、落盘/拷贝、篇章切换、摘要上限、非法入参、坏 JSON 与 reload 保留旧书）。
- 反射层无法脱游戏运行做单测：继续依赖**启动自检**（`StoryWeaverMod` 注册 / `FtbQuests.hookCompletionEvents` 日志 / `/storyweaver status`）与 R27–R30 实机证据（HTTP 400/快照/restore/AI 全链路）。

## 4. 一键门禁与 CI

- `scripts/check.sh`：① `mod`：`bash gradlew test compileJava checkstyleMain spotbugsMain --console=plain --no-configuration-cache`；② 插件：`node test/test.mjs`；③ 打印报告路径。自动补 `JAVA_HOME`/`GRADLE_USER_HOME`/`JAVA_TOOL_OPTIONS`（本机 Windows 兜底，CI/Linux 走 PATH）与 node 路径。
- `.github/workflows/ci.yml`：`mod` job（ubuntu-latest + temurin 17 + `gradle/actions/setup-gradle@v4`，跑上面四任务）与 `plugin` job（node 24，`node test/test.mjs`）；`push main` / `pull_request` / `workflow_dispatch`；`concurrency cancel-in-progress`。
- 仓库卫生：`.editorconfig`、根 `CHANGELOG.md`、本文件；根 README / GitHub 主页 / SECURITY / 发布产物校验留 R35。

## 5. 偏差与未落地

- ErrorProne 未接（理由见 §2）；`ftb` 包 `REC_CATCH_EXCEPTION` 等反射噪声未开规则（未引入那个全局过滤——先只留 3 条针对性排除）。
- CI 远端运行结果见 `docments/evidence/R31-ci.txt`（push 后查 GitHub Actions API；若 Actions 未启用/网络受限，如实记录）。
- 静态检查报告存 `docments/evidence/R31-*`（Checkstyle/SpotBugs 报告摘要 + `check.sh` 输出）。
