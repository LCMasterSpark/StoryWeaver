# StoryWeaver · AI 导演 0.3.0-beta

让 AI 演员住进你的 Minecraft 整合包：读你的进度、写任务、续故事，也记得你说过的话。

## 主要特性
- 世界书 + 剧情书：首次进世界自动通读 FTB 任务书（56 章样本实测），可按进度解锁检索。
- 记忆神殿：短期/中期/长期三层记忆，可查看、编辑、停用、回滚、清空。
- 四层内容模型：作者主线/作者支线/AI 自写支线/AI 追加节点；只增不改原文，锚点完成前隐藏，写前快照、审计与回滚。
- 剧透/文风门 + 7 角色卡：防火女（默认，按《黑暗之魂3》防火女）、炉边陪伴、守夜人（并长线史诗）、硬核挑战、网文系统风、DEV、空角色；试听 3 句。
- 玩家向设置：DSH 插件页与游戏内 F9 共用 7 类清单；写作范围、地图查看、考据严格度门禁即时生效。
- 管理面板：暂停唤醒/静音/停止写作、世界书/剧情卷/记忆管理、旧数据迁移。
- 首启向导：扫描整合包实例、一键装 mod jar、安装前基准备份与一键清理、诊断导出。
- 首次进入世界：自动中文欢迎播报并开始通读任务书建立世界书/剧情书（样本 6/48 章）；管理页可跳过（`codex_skip`）或重建通读（`codex_rebuild`）。
- 世界书式检索注入：关键词 + 常驻 + 近期 + 预算，仅按解锁进度注入并带来源/剧透标签（`storyweaver_recall`）。
- 人话报错、严格语言校验（中文不吐英文、反之亦然）、`[DS]` 标记与预设清洗。

## 已知限制（beta 谨慎项）
- 最终效果受所用 LLM 模型影响：开发基准模型 `deepseek-v4.1-flash-1214`，LLM 特性导致质量天然浮动。
- 由 AI 写入的画面/自动追加节点依赖模型遵循质量门；违规会被拒绝并要求重写（重试预算耗尽即停止并报告）。
- 实测整合包样本：1.20.1 Forge 47.4.29 + FTB Quests 2001.4.22 + Teams 2001.3.2「逆转未来 2.3.3」。
- R44 遗留项已于 2026-12-29 补做实机：干净样本（mod 0.3.0-beta）安装→首次欢迎播报、首次通读自动触发（4/48 章）、`codex_skip` 跳过、`codex_rebuild` 自动再触发（6/48 章）、真实样本一键清理（48 章基线哈希一致、当前 AI 数据备份到 `storyweaver-cleanup-backup-*`）、向导页截图、F9 非法端口人话报错；证据 `docments/evidence/R44-first-read.txt`、`R44-live-cleanup.txt`、`R44-dsh-wizard.png`、`R44-f9-error.png`。已知限制：单次首次通读会话可能只读完部分章节（本次 6/48），可在管理面板「重建通读」或续读；测试后样本已还原测试前世界。
- 未包含 S7 1.21.1 NeoForge、AI ADD MODS、模型微调、作者内容重写/删除、提前追加。

## 安装包校验（历史 0.2.0-beta 包，见桌面 StoryWeaver-0.2.0-beta.zip 教程）
## 下载与校验（v0.3.0-beta）

- GitHub Release 附件（由 Release 工作流构建）：`storyweaver-0.3.0-beta.jar`（模组）、`storyweaver-dsh-0.3.0-beta.tar.gz`（DSH 插件；解压为 `storyweaver-dsh/` 目录后在 DSH 插件页安装）、`SHA256SUMS.txt`。SHA-256 以 Release 页面与 `SHA256SUMS.txt` 为准。
- 桌面交付压缩包：`StoryWeaver-0.3.0-beta.zip`，内含同样两个产物 + 解压好的 `storyweaver-dsh/` + `SHA256SUMS.txt` + 超详细《安装教程.md / 安装教程.txt》。
- 本地构建参考（2026-12-29）：`storyweaver-0.3.0-beta.jar` 152094 B sha256 `86e7e9399681150462dd9b6c3164585d133ff461d89f35370046e736a5110d84`；`storyweaver-dsh-0.3.0-beta.tar.gz` 131641 B sha256 `14d8f53b90da341a1fbaae97a5c2426b1dd8f973a2e48b309f4b30a75fff37df`（GitHub Actions 重新打包的 tar 因时间戳不同，SHA-256 以 Release 页面为准）。
- 对应源码 tag：`v0.3.0-beta`（基于 main `325bdf2` 与发布文档提交）。
