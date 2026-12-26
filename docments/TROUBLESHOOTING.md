# StoryWeaver 排查手册（TROUBLESHOOTING）

面向本地单机/小型局域网：Forge 1.20.1 `runClient` + mod HTTP 桥（25585）+ Node MCP server（25586）+ waker + DSH 预设 `storyweaver`。

## 1. 端口与启动顺序

| 端口 | 服务 | 谁拉起 | 说明 |
|---|---|---|---|
| 25585 | mod HTTP 桥（Bearer token） | 游戏内 mod（进世界后） | 日志 `StoryWeaver bridge bound to http://127.0.0.1:25585`；`/state` `/events` `/story` `/ftb/*` `/tool/*` |
| 25586 | MCP server（streamable-http `/mcp`） | DSH 插件 `include:storyweaver-mcp`（`storyweaver-dsh` bundle）或 `scripts/start-storyweaver.sh` | 给 AI 会话提供 `mcp__storyweaver__*` 工具 |
| 随机 | 局域网 LAN（`/publish true survival`） | 游戏暂停菜单/命令 | 只给 mcbot 自用；AI FTB 产品链路不需要（见 MCBOT.md） |

启动顺序：runClient 进世界（25585 起来）→ mcp-server（25586）→ 在 DSH 里把 `include:storyweaver-mcp` disable 再 enable（让 MCP client 重连 25586）→ waker（轮询 `/events` 唤醒 DSH 预设会话）。

快捷：`bash scripts/start-storyweaver.sh [LAN 端口]` 起 mcp-server + waker + mcbot driver（日志在 `scripts/.run/*.log`）；`bash scripts/stop-storyweaver.sh` 停。仅 AI FTB 链路可只起前两个（脚本不传 LAN 端口时只起 mcp-server + waker）。

## 2. 进程定位（Windows）

MSYS 的 `$!` / `kill` 不是 Windows PID；用 PowerShell 命令行匹配：

```bash
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { \$_.CommandLine -like '*bridge/waker.mjs*' } | Select-Object ProcessId,CommandLine"
```

- MCP server：命令行含 `bridge/mcp-server.mjs`
- waker：命令行含 `bridge/waker.mjs`
- mcbot driver（自用）：`scripts/mcbot-driver.mjs` 或 vendor `minecraft-mcp-server/dist/main.js`
- 游戏：`Get-CimInstance Win32_Process -Filter "Name='java.exe'"`；窗口标题 `Minecraft* Forge 1.20.1 ...`（单一世界时 `- Singleplayer`，LAN 时 `- Multiplayer (LAN)`）

## 3. MCP 工具消失 / `mcp__storyweaver__*` 调用失败

- 现象：DSH 会话里没有 `mcp__storyweaver__*` → 查 `netstat -ano | findstr :25586` 与 `scripts/.run/mcp-server.log`（独立 mcp-server 时）。
- 修复：`plugin_manager set_plugin include:storyweaver-mcp enabled=false`，再 `enabled=true`（MCP client 重连）。注意别误操作 `include:mcbot`。
- `mod bridge HTTP 401: unauthorized`：token 不一致。核对 `mod/run/config/storyweaver-common.toml` 的 `token`（或 `STORYWEAVER_TOKEN` / `STORYWEAVER_CONFIG` 指向的 TOML）。
- `fetch failed` / `ECONNREFUSED 127.0.0.1:25585`：mod 没起来（未进世界/世界还在加载）。先进世界，等日志 `bridge bound to ...`。
- 插件列表里 `better-sidebar` 的 import 报错与本项目无关，可忽略。

## 4. waker 不唤醒 / 重复唤醒

不唤醒，按顺序查：

1. 看 waker 日志（`scripts/.run/waker.log` 或后台 job 输出）：带时间戳 `[ISO] [storyweaver-waker] ...`；失败会打 `tick failed: ...`（mod/DSH 不可达只记错不退出）。
2. state 文件 `bridge/.waker-state.json`（`STORYWEAVER_WAKER_STATE` 可改路径）：`world`、`lastSeq`、`sessionId`、`wokenQuestKeys`。`lastSeq` 已到 `/state` 的 `latestSeq` 且没有新事件 → 本来就不会唤醒。
3. 唤醒类型：`STORYWEAVER_WAKE_TYPES` 默认 `player_join,player_leave,player_death,advancement,quest_completed`；`chat` 不在默认内（聊天对话入口见 R19 的 `player_message`）。
4. DSH 地址：waker 用 `STORYWEAVER_DSH_URL || DSH_WEB_URL || http://127.0.0.1:56532`。DSH 0.3 的 GUI 端口每次启动会变，务必让 waker 从 DSH 环境继承 `DSH_WEB_URL`（或显式设 `STORYWEAVER_DSH_URL`）。
5. 会话 prompt 失败：自动清 `sessionId` 重建会话 + 选模型后重试一次（日志 `prompt failed (...); recreating session and retrying once`）；两次都失败则抛错，**不推进 `lastSeq`**，下一 tick 重来。
6. 事件分页：`/events` 单次最多 512 条，waker 会自动翻页到返回不足 512 条；不用手工改 limit。

重复唤醒：

- `quest_completed` 按 `code + 排序后的 players` 去重（state `wokenQuestKeys`，上限 1000，纪元重置时清空）；重复事件不再唤醒并打日志 `ignored duplicate quest_completed: ...`。不同 code/players 属于新事件，正常唤醒。
- 游戏重启/换世界：`/state` 的 `latestSeq < state.lastSeq` → 纪元重置（`lastSeq=0`、quest keys 清空）；世界名变化还会清空 `sessionId`（下次唤醒新建会话）。若重启后 `latestSeq` 恰好等于旧 `lastSeq`（事件数刚好一样且无新事件），不会触发重置/唤醒；等新事件即可，需要立刻重放就停 waker、删 state 文件再启动。
- 不要同时跑两个 waker（两个进程共用一个 state 会重复唤醒）。

## 5. 配置不热重载

- 手工改 `mod/run/config/storyweaver-common.toml` **不会**热重载。
- 桥接三项（`bridge.host` / `bridge.port` / `bridge.token`）：改后需重启 runClient；独立 mcp-server 需重启 + DSH 里 `include:storyweaver-mcp` disable→enable；waker 也要重启（重新读 token）。
- `settings.narration` / `settings.channels` / `settings.language` / `collectChat`：在游戏内按 **F9** 打开 StoryWeaver 配置页保存，写回 TOML 并即时生效（`/state` 立刻回读新值）。R19 起另有 `/storyweaver config reload`（本阶段手工改 TOML 仍需 F9 保存或重启）。
- 快照 `snapshot_restore` 的 `config` 域：只写回 TOML，不热生效（返回的 `notes` 会提示重启 runClient）。
- 预设/人格文案：在 `dsh-plugin/storyweaver-dsh/cordis.patch.yml`（DSH 侧单源）；改后重载/重启 DSH 插件。mod TOML 的 `story.preset` 是遗留兼容字段（dead）。

## 6. 事件 seq 归 1 与事件历史

- mod 的 EventStore 只在内存（ring 512 条），每次进世界/重启服务器 seq 从 1 重新计数；重启前的旧事件消失。
- `/state` 的 `latestSeq` 是当前最高 seq；`/events?since=<seq>&limit=512` 只返回 `seq > since` 的内存事件（需 Bearer token）。
- waker 的纪元重置（上节）是应对 seq 归 1 的机制；排障时别手工把 `lastSeq` 改成未来值。

## 7. 日志与取证路径

- runClient / Gradle 日志：`D:/JAVA项目/tools/gradle-home/runclient*.log`（取编号最大的最新一份）；游戏日志 `mod/run/logs/latest.log`（含 `StoryWeaver bridge ...`、`StoryWeaver hooked FTB Quests ...`、`StoryWeaver reloaded story book ...`）。
- 一键脚本日志：`scripts/.run/{mcp-server,waker,mcbot-driver}.log`。
- 剧情书：`mod/run/saves/<world>/storyweaver/story.json`；任务书章节：`mod/run/config/ftbquests/quests/chapters/*.snbt`（`/ftb_reload` 后重载）；快照：`mod/run/.snapshots/<world>/<name>/`（`manifest.json` + `story/` + `ftb/quests/` + `config/`）。
- DSH 会话转录（查 AI 到底调了什么工具）：`C:/Users/lenovo/.dsh/sessions/--D-JAVA~9879~76EE-~62FC~597D~6574~5408~5305--/<sessionId>/session.v4.jsonl.zstd`，用 `tools/tw/sessionlog.mjs <zstd> <out>` 解码。
- 截图（CUA）：`C:/Users/lenovo/.dsh/attachments/v1/objects/<sha2>/<sha256>`；证据统一复制到 `docments/evidence/R*-*`。
- 记录入口：`docments/DEVLOG.md`（每轮条目 + 决策日志）。

## 8. LAN 端口重取（mcbot 自用）

- 每次进世界后在玩家聊天框发 `/publish true survival`（世界需 cheats/允许命令；第一参必须是 boolean，第二参是 gamemode）。成功后日志出现 `Started serving on <port>`，聊天栏出现 `Local game hosted on port [<port>]`。
- 把新端口写进 `dsh-plugin/mcbot-dsh/cordis.patch.yml` 的 `--port`（DSH mcp client 引用的 mcbot 配置），或 `bash scripts/start-storyweaver.sh <port>` 重启 driver。详见 MCBOT.md。
- 本机发聊天/命令可用 `tools/tw/posttype.py <hwnd> '<text>'`（PostMessage，无需前台）。

## 9. 常见报错速查

| 报错 / 现象 | 原因 | 处理 |
|---|---|---|
| `mod bridge HTTP 401: unauthorized` | token 不一致（TOML / `STORYWEAVER_TOKEN`） | 核对并统一 token；重启 mcp-server/waker |
| `fetch failed` / `ECONNREFUSED 127.0.0.1:25585` | mod 未进世界或桥未绑定 | 进世界，等日志 `bridge bound` |
| `mod bridge HTTP 503` | FTB Quests 未就绪/不可用 | 等世界加载完再试 |
| `mod bridge HTTP 400: story book is unreadable: ...` | `POST /story/reload` 时磁盘 story.json 坏 | 内存旧书仍保留；修文件或 `snapshot_restore` 回滚后再 reload |
| `snapshot not found: <name>` / `snapshot name must match` | 名字不存在或不符 `[A-Za-z0-9_-]{1,64}` | 先 `snapshot_list`，用合法名 |
| `story files restored, but the mod story reload failed` | restore 写回后 mod reload 失败（mod 不在线/旧接口） | 看 mod 日志，`/story/reload` 或重启 runClient |
| `DSH session/create returned no sessionId` / DSH 401 | DSH 未运行/未登录、`DSH_WEB_URL` 不对、`~/.dsh/.credentials.yaml` 缺 browser-session | 确认 DSH GUI 可访问；设对 `DSH_WEB_URL`/`STORYWEAVER_DSH_URL` |
| `both prompt attempts failing`（`tick failed: DSH session/prompt failed: ...`） | DSH 回合失败/会话丢失 | waker 下 tick 自动重建会话重试；查 DSH 是否在运行 |
| MCP 工具报 `Unknown tool` | mcp-server 是旧进程（无 snapshot 工具） | 重启 mcp-server，DSH disable→enable `include:storyweaver-mcp` |
| F9 没反应 | 焦点不在游戏 / 被其他 Screen 占用 | 先 Esc 回 HUD 再按 F9；按键绑定在 Options → Controls → Key Binds 的 StoryWeaver 分类 |
