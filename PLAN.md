# 五轮计划

每 5 轮一个五轮块，块结束时阶段汇报并修订下一块。

## 五轮块 1（R1–R5）：地基与最小骨架

| 轮次 | 目标 | 验收标准 |
|------|------|----------|
| R1 | 建仓与流程文档 | 仓库存在、文档齐全、R1 commit 提交 |
| R2 | 环境准备：JDK 21；`D:\PCL\.minecraft` 1.20.1 Forge 47.4.x 实例；FTB Quests/Library/Teams 放入 mods/ | `java -version` 为 21；实例版本 JSON/库齐全；三个 FTB jar 在位；用户 PCL 启动确认 |
| R3 | 模组脚手架：`mod/` Forge 1.20.1 MDK，mod id `storyweaver`，`/storyweaver status`，runClient | `runClient` 进游戏；游戏内执行命令有输出 |
| R4 | 最小骨架：配置项、本地 HTTP API（127.0.0.1+token）、事件采集最小集、say/title、core DTO + 测试 | JUnit 通过；HTTP 端点存活；游戏内事件被采到；say/title 生效 |
| R5 | DSH 配套：`bridge/` MCP server（stub 后端）+ `dsh-plugin/storyweaver-dsh` preset + MCP client，安装并跑通一次往返 | stub 往返通过；插件安装成功；DSH 中能看到并调用工具（可用手动会话验证） |

块结束汇报内容：完成/证据/偏差/遗留/下一块计划建议。

## 五轮块 2 方向（占位，R5 汇报后细化）

- FTB Quests 只读工具（`ftb_list_chapters/list_quests/get_progress`）+ 实测 1.20.1 FTB API 热改能力（不行则 `.snbt + /ftbquests reload`）。
- 事件唤醒 DSH 会话（`session/create` → `session/prompt`）打通端到端。
- `storyweaver` 预设提示词首版（故事主持人职责、工具纪律、播报/聊天规范）。
- 播报/交流设置项落地成可配置（开关、频道、频率、语言）。
- `story.json` 世界观章节存取 + 摘要记忆。

## 远期路线（后置，不在近期五轮块）

- 游戏内配置界面；玩家聊天入口。
- 1.21.1 NeoForge 适配（只换模组壳）。
- M6「AI ADD MODS」：搜索/计划/确认/暂存（M6a）→ 下载依赖+哈希校验+快照回滚（M6b）→ 启动失败自动回滚（M6c）→ 新 mod 内容读取与剧情引导（M6d）。
- 空白整合包从 0 造世界的初始生成脚本。
