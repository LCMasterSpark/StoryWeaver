# StoryWeaver 排查手册（TROUBLESHOOTING）

面向本地单机/小型局域网：Forge 1.20.1 模组（mod HTTP 127.0.0.1:25585）+ DSH 桌面版 + `storyweaver-dsh` 插件（16 个 `storyweaver_*` 原生工具、进程内 waker、配置页、agent 预设）。
R23 起不再有独立 `bridge/` Node 进程、:25586 端口或手工启停脚本。

## 1. 安装与启动顺序

两件安装物：

1. **StoryWeaver mod**：把 mod jar 放进游戏的 `mods/`（开发环境 `mod/run/mods/` 或 Forge 实例的 `mods/`，FTB Quests 四件套照常安装）。
2. **`dsh-plugin/storyweaver-dsh` DSH bundle**：DSH 里 **Plugins → Add plugin** 选该目录，或在有 `plugin_manager` 时 `install_bundle` 指向绝对目录。装一次即可（本机已安装于 profile `desktop`）。

启动顺序：进入世界 → mod 在 `127.0.0.1:25585` 起 HTTP 桥（日志 `StoryWeaver bridge bound to http://127.0.0.1:25585`）→ DSH 插件内的 waker 每 tick 轮询 mod `/events`，命中唤醒类型时创建/复用 `storyweaver` 会话并调用 `storyweaver_*` 工具。**不需要另开任何 Node 进程，也没有 :25586。**

| 端口 | 服务 | 谁拉起 | 说明 |
|---|---|---|---|
| 25585 | mod HTTP 桥（Bearer token） | 游戏内 mod（进世界后） | `/state` `/events` `/story` `/ftb/*` `/tool/*`；只监听回环 |
| 随机 | 局域网 LAN（`/publish true survival`） | 游戏内命令 | 只给 mcbot 自用（见 MCBOT.md）；产品链路不需要 |

开发环境启动游戏：`bash scripts/run-client.sh`（脚本只起 Forge `runClient`，日志在 `scripts/.run/runclient.log`）。

## 2. 进程定位（Windows）

- 游戏：`Get-CimInstance Win32_Process -Filter "Name='java.exe'"`；窗口标题 `Minecraft* Forge 1.20.1 ...`（单人 `- Singleplayer`，LAN `- Multiplayer (LAN)`）。
- 产品链路**没有**独立 `node.exe`；工具与 waker 都跑在 DSH 宿主进程内。监听端口应只有 `127.0.0.1:25585`（`netstat -ano | findstr :25585`）。
- 如果还能看到命令行含 `bridge/mcp-server.mjs` 或 `bridge/waker.mjs` 的 `node.exe`，那个进程来自 R23 之前的旧版（目录已退休）；关掉它即可，新链路不依赖它。
- 自用脚手架 mcbot（可选）：`scripts/mcbot-driver.mjs` 或 vendor `minecraft-mcp-server/dist/main.js`。

## 3. `storyweaver_*` 工具消失 / 调用失败

- 现象：DSH 会话里没有 `storyweaver_*` 工具 → 确认 `storyweaver-dsh` bundle 已安装且 row `storyweaver` 处于 active（Plugins 页，或 `plugin_manager list_plugins` 查 `include:storyweaver`）。改过磁盘文件后需重载：Plugins 里把它失效→启用，或 `plugin_manager set_bundle @local/storyweaver-dsh enabled=false→true`（触发 profile recomposition；新行为请用**新会话**验证）。
- 工具名是 `storyweaver_<name>`（如 `storyweaver_get_state`）；`mcp__storyweaver__*` 属于 R23 移除的旧 MCP 行，若还出现说明装的是旧版 patch，重载/重装 bundle。
- `mod bridge HTTP 401: unauthorized`：token 不一致。插件设置里的 token 只写不读（响应恒为空）；留空时回退读 `mod/run/config/storyweaver-common.toml` 的 `token`，其次环境变量 `STORYWEAVER_TOKEN`。核对并统一。
- `fetch failed` / `ECONNREFUSED 127.0.0.1:25585`：mod 还没进世界，或 TOML 的桥接 host/port 改过但游戏未重启。进世界后等日志 `bridge bound to ...`；插件设置的 `modUrl` 默认 `http://127.0.0.1:25585`。
- 插件配置页 API：`POST /api/storyweaver/{describe,mutate,test}`；`/test` 就是“测试连接”，会调 mod `/state`。

## 4. waker 不唤醒 / 重复唤醒

- 设置来源：Plugins → **StoryWeaver** 行配置（或设置的 StoryWeaver 节）。字段：`modUrl`、`token`、`wakerEnabled`、`wakeTypes`（默认 `player_join,player_leave,player_death,advancement,quest_completed,player_message`）、`pollMs`（默认 5000）、`minWakeIntervalMs`（默认 30000）、`persona`。保存即生效（`.volatile()`，waker 每 tick 读取）。
- 状态文件：`$DSH_HOME/storyweaver/waker-state.json`（`lastSeq`/`sessionId`/`world`/`wokenQuestKeys`/`lastWakeMs`）。删除后从 `lastSeq=0` 重新处理当前纪元事件，可能重复唤醒一次。
- 常见原因：
  - `wakerEnabled` 关；或事件类型不在 `wakeTypes`。`chat` 默认只采集不唤醒；`!` 前缀聊天（`chat.triggerPrefix`，默认 `!`）或 `/storyweaver ask` 会产生 `player_message`，默认唤醒。
  - 在 `minWakeIntervalMs` 窗口内：新事件不推进 `lastSeq`，延后到窗口结束后合并一次唤醒（日志 `deferring N event(s)`）。
  - 游戏重启后事件 `seq` 从 1 重新开始：waker 检测 `latestSeq < lastSeq` 自动纪元重置；世界变化会新开会话。
  - `prompt` 失败会清 `sessionId` 重建并重试一次；两次失败抛错且不推进 `lastSeq`，下一 tick 重试。
- 重复唤醒：`quest_completed` 按 `code + 排序后的 players` 去重（state `wokenQuestKeys`，上限 1000）；若仍重复，检查是否删过状态文件或还跑着旧版 waker。

## 5. 配置不热重载

- 游戏内 F9 配置页保存是即时的：写回运行时 + `storyweaver-common.toml`，`/state` 同步。
- `/storyweaver config reload` 用 nightconfig `TomlParser` 从磁盘重载 narration/language/channels/cooldown/prefix 等；非法值被拒并保留旧值（日志 `StoryWeaver config reload failed: ...`）。
- 桥接三项（`bridge.host` / `bridge.port` / `bridge.token`）改动仍需**重启 runClient** 重新监听；插件里的 `modUrl` 设置可即时改。
- 游戏设置 vs 插件设置：mod 设置管游戏内行为（播报开关、频道、语言、collectChat、聊天触发前缀、播报频率、F9 配置页）；插件的 `storyweaver` settings 管 mod 地址/token / waker / persona。人格与预设提示词归 `dsh-plugin/storyweaver-dsh/cordis.patch.yml` 的 agent preset；mod 的 `story.preset` 仅兼容留档（dead config）。

## 6. 事件 seq 归 1 与事件历史

- mod `EventStore` 的 `nextSeq` 在每个服务器实例启动时从 1 重新计数（内存 ring 512 条）；`/state.latestSeq` 与 `/events?since=` 都以当前纪元为准。waker 通过 `latestSeq < lastSeq` 识别纪元重置。
- 每页上限 512；waker 自动分页（`MAX_PAGES=40`）。人工排查：`curl -H "Authorization: Bearer <token>" "http://127.0.0.1:25585/events?since=0&limit=512"`。

## 7. 日志与取证路径

- 游戏日志：开发环境 `mod/run/logs/latest.log`（`StoryWeaver ...` 行）；`runClient` 控制台日志 `scripts/.run/runclient.log`（或历史 `/d/JAVA项目/tools/gradle-home/runclient*.log`）。
- 插件日志：DSH 宿主日志里 `[storyweaver-dsh]` 前缀行（host plugin ready、waker 唤醒/defer、失败重建重试等）。
- waker 状态文件：`$DSH_HOME/storyweaver/waker-state.json`（本机 `C:/Users/lenovo/.dsh/storyweaver/waker-state.json`）。
- DSH 会话记录：`$DSH_HOME/sessions/<workspace>/<sessionId>/session.v4.jsonl.zstd`（可用 `tools/tw/sessionlog.mjs` 解码）。
- 快照与会话数据：`mod/run/.snapshots/<world>/<name>/`（`manifest.json` + `story/story.json` + `ftb/quests/` + `config/storyweaver-common.toml`）；游戏存档的离线整备份请在退出世界后直接复制 `saves/<world>/`（运行中不拍整存档）。

## 8. LAN 端口重取（mcbot 自用）

- 每次 `/publish true survival` 的端口随机；看聊天栏 `[Dev: Local game hosted on port [N]]` 或日志 `Started serving on N`。
- 把 N 传给 `node scripts/mcbot-driver.mjs N`（文件协议 driver 直接连 `127.0.0.1:N`，见 MCBOT.md）。与产品链路（mod 25585 + DSH 插件）无关，不需要改插件配置。

## 9. 常见报错速查

| 现象/报错 | 原因 | 处理 |
|---|---|---|
| `mod bridge HTTP 401: unauthorized` | token 不一致 | 核对 mod TOML 的 `token` / 插件设置 token / `STORYWEAVER_TOKEN` |
| `mod bridge HTTP ...` / `ECONNREFUSED` | 25585 未监听或 modUrl 不对 | 进世界；`netstat -ano | findstr :25585`；核对插件 `modUrl` |
| `storyweaver_*` 工具不存在 | bundle 未启用 / 旧会话 / 旧版 patch | 重载 bundle；新开会话 |
| waker 不唤醒 | 见 §4 | 检查设置、唤醒类型、`minWakeIntervalMs`、状态文件 |
| `narration rate limited` | say/title 触发 mod 频率限制 | 等冷却；在游戏 F9 配置页调 cooldown / maxPerMinute |
| 配置页打不开 | 按键冲突或被改键 | Options → Controls → Key Binds → StoryWeaver → Open Storyweaver Config（默认 F9） |
| 配置保存红字 | 端口须 1024-65535 / host 仅回环 / token 非空 | 按提示改 |
| `snapshot already exists` | 同名快照 | 换名，或清理 `mod/run/.snapshots/<world>/<name>/` |
| `snapshot not found` / `scopes must be ...` | 参数错 | 对照工具 schema |
| 新任务不显示 | 只写盘未 reload | 调 `storyweaver_ftb_reload` |
| 插件重装返回 `already-installed` | 同 spec 已安装 | 直接重载（enabled false→true）；要重装先 `remove_bundle` 再 `install_bundle` |
| 插件设置保存后无变化 | waker 已停 / 设置服务问题 | 看 `[storyweaver-dsh]` 日志与 `/api/storyweaver/describe` 返回值 |
