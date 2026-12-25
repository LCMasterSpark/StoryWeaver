# 拼好整合包

AI 驱动 FTB 的故事主持人：你正常玩 Minecraft 整合包，本机 DSH 里的 agent 边看边发展世界观、派任务、播报剧情、和你聊天。远期支持「AI ADD MODS」：和玩家协商后由 agent 找 mod、装 mod，玩家只确认和重启。

面向个人玩家与小规模联机（局域网/好友房），不做专用服务器。

## 架构（三部件）

```
MC mod (Forge 1.20.1 → 1.21.1 NeoForge)  ←HTTP 127.0.0.1+token→  bridge (Node)  ↔  DSH 桌面版
采集/执行/FTB/播报/设置                 MCP server + 事件唤醒器     storyweaver preset + MCP client
```

- `mod/`：Forge/NeoForge 模组。采集事件与玩家进度；本地 HTTP API；经白名单工具读/改 FTB Quests、播报、聊天；播报/交流行为做进模组设置。
- `core/`：纯 Java 内核（无 MC 依赖，便于 1.21.1 移植）。
- `bridge/`：独立 Node 进程，MCP server + 唤醒 DSH 会话。
- `dsh-plugin/`：DSH bundle（`storyweaver` agent preset + MCP client）。
- 只走 DSH，不做 API 模式。

## 文档

- [GOAL.md](GOAL.md) —— 目标模式管理（怎么写 / 怎么挂 / 怎么管 / 暂停 / 取消）
- [DISCIPLINE.md](DISCIPLINE.md) —— 编程纪律与验收流程
- [DEVLOG.md](DEVLOG.md) —— 开发日记（每轮记录 + 决策日志）
- [PLAN.md](PLAN.md) —— 五轮计划

## 当前状态

R1–R4 已完成：仓库/流程文档；PCL 1.20.1 Forge 实例 + FTB 三件套；`mod/` Forge 脚手架（modid `storyweaver`）；本地 HTTP 桥（127.0.0.1:25585 + Bearer token，`/state`、`/events`、`/tool/say`、`/tool/title`）、事件采集（join/leave/death/advancement/chat）、core JUnit 测试，`compileJava`/`test`/`runClient` 通过，say/title 在游戏内已验证（见 [DEVLOG.md](DEVLOG.md)）。下一步：R5 DSH 桥与预设（`bridge/` MCP server stub + 事件唤醒器 + `dsh-plugin/storyweaver-dsh`）。
