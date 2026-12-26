# mcbot：自用验收 / 试玩工具

> 不占 S1–S7 里程碑（Agent Play 的临时替代）。R11–R15 用它验证「玩家边玩，AI 边发展世界/派任务/写剧情」并提供真实事件源。
> 实机证据见 [DEVLOG.md](DEVLOG.md) 的 R11–R15 与 `evidence/R12-*`、`R13-*`、`R14-*`、`R15-*`。

## 组成

| 件 | 位置 | 说明 |
|---|---|---|
| vendor（Mineflayer + stdio MCP） | `dsh-plugin/mcbot-dsh/vendor/minecraft-mcp-server/` | `yuniko-software/minecraft-mcp-server` v2.0.4，pnpm 装依赖、DSH runtime node 编译 `dist/`；含 1.20.1 实测补丁（见下） |
| DSH bundle | `dsh-plugin/mcbot-dsh/` | `include:mcbot`（`@deepseek-ai/dsh-mcp-client` stdio）→ 工具名 `mcp__mcbot__<tool>` |
| 文件协议驱动 | `scripts/mcbot-driver.mjs` + `scripts/mcbot-call.py` | 脚本化调用 bot（R12–R15 实机用的方式） |
| 启动游戏 | `scripts/run-client.sh` | 只起 Forge runClient（不进任何 Node 服务） |

## 启动（自用）

```bash
bash scripts/run-client.sh                 # 只起 Forge runClient（日志 scripts/.run/runclient.log）
node scripts/mcbot-driver.mjs 54720        # 另开终端：连 LAN 127.0.0.1:54720 的 ClaudeBot driver
python scripts/mcbot-call.py get-position '{}'
```

- 日志 / 文件队列在 `scripts/.run/`（gitignore）：`runclient.log`、`mcbot-driver.log`、`mcbot_driver.log`（mineflayer 日志）。
- 环境变量：`NODE_BIN`（默认 DSH runtime node）、`MCBOT_TMP`（默认 `scripts/.run`）、`MCBOT_VENDOR`。
- 产品链路（16 个 `storyweaver_*` 工具 + 进程内 waker）已在 DSH 插件 `storyweaver-dsh` 内，不需要 mcp-server / waker 进程，也没有 :25586（R23 已退休独立 `bridge/`）。
- 前提：`mod/run/config/storyweaver-common.toml` 的桥接开启、`narration=true`、`language=zh_cn`；游戏内世界已进、cheats 开。
- 停 driver：用 PowerShell `Get-CimInstance Win32_Process -Filter "Name='node.exe'"` 按命令行含 `scripts/mcbot-driver.mjs` 或 vendor `minecraft-mcp-server/dist/main.js` 查 PID 后 `Stop-Process`（MSYS `$!`/`kill` 不是 Windows PID）。

## 游戏侧准备（每次重启 runClient 后）

1. 进世界（Singleplayer → New World → Play Selected World）。
2. 以 Dev 在游戏内执行 `/publish true survival`（1.20.1 语法 `publish [<allowCommands>] [<gameMode>]`；`/publish 25565`、`/publish true 25565` 都会报错）。聊天栏显示 `[Dev: Local game hosted on port [N]]`、日志 `Started serving on N`。
3. 把 N 传给 driver：`node scripts/mcbot-driver.mjs N`（连 `127.0.0.1:N`）。若改走 DSH 内建 `include:mcbot`：改 `dsh-plugin/mcbot-dsh/cordis.patch.yml` 的 `--port` 为 N，然后 `plugin_manager set_plugin include:mcbot enabled=false` → `enabled=true` 重连。
4. 集成服务器是离线模式，bot `ClaudeBot` 不需要正版会话。夜间与刷怪控制：`/time set day`、`/gamerule doDaylightCycle false`、`/gamerule doMobSpawning false`（旧世界已持久开启）；`keepInventory` 也是开的。

## bot 参数

- host `127.0.0.1`，port = LAN 端口，username `ClaudeBot`（写死在脚本与 `cordis.patch.yml` 里，改用户名两边一起改）。
- 协议：mineflayer 4.39.1 实测兼容 Forge 1.20.1 集成服务器（上游 README 的 1.21.11 只是其测试版本）。
- 同一时间只能有一个 `ClaudeBot` 在线：要么 DSH 内建 `include:mcbot`，要么文件协议 driver；切换前先 `plugin_manager set_plugin include:mcbot enabled=false` 或结束之前的 driver 进程。

## 文件协议调用

```bash
python scripts/mcbot-call.py <tool> '<json args>' [timeoutSec=120]
```

- driver 轮询 `scripts/.run/mcbot_cmd.json`，写 `mcbot_resp.json`（按 id 匹配），打印 MCP `tools/call` 的文本结果，末行 `[ok=… ms]`；exit 0 成功 / 2 工具报错 / 3 超时。
- R13–R15 的辅助脚本（`mine_stairs.py`、`mine_tunnel.py`、`collect_seeds.py` 等）在 `D:\JAVA项目\tools\tw\`，旧脚本读 `D:\JAVA项目\tools\tmp` 队列；新脚本请用 `scripts/mcbot-call.py`。

## 工具清单（23 个）

| 组 | 工具 |
|---|---|
| 位置/移动 | `get-position`、`move-to-position {x,y,z,range?,timeoutMs?}`（pathfinder GoalNear；超时停）、`look-at {x,y,z}`、`jump`、`move-in-direction {direction,duration?}` |
| 方块 | `find-blocks {blockType,count?,maxDistance?}`、`dig-block {x,y,z}`（够不到先走近；**不自动换工具**，先 `equip-item` 镐）、`place-block {x,y,z,faceDirection?}`（**用当前手持方块**）、`get-block-info`、`use-block {x,y,z,face?}`（右键方块 / 装水桶、岩浆桶） |
| 聊天 | `send-chat {message}`、`read-chat {count?}` |
| 合成/熔炉 | `list-recipes`、`get-recipe`、`can-craft`、`craft-item {outputItem,amount?}`（参数名是 `outputItem`，不是 `item`）、`smelt-item {x,y,z,inputItem,inputCount?,fuelItem,fuelCount?,takeOutput?,timeoutMs?}` |
| 背包 | `list-inventory`、`find-item {nameOrType}`、`equip-item {itemName,destination?}`（精确名优先再 includes） |
| 实体/其它 | `find-entity {type?,maxDistance?}`、`fly-to {x,y,z}`、`detect-gamemode` |

## vendor 补丁（R13 实机验证后保留，源码已入库）

- `src/tools/craft-raw.ts`（新）+ `crafting-tools.ts`：`craft-item` 改用自写 `craftRaw`（raw `window_click` + `bot._syncWindow` + `stateId` 跟踪，每次点击后同步窗口），修 1.20.1 Forge 上 mineflayer 多格配方（如 木板→stick）`Event updateSlot:0 did not fire within timeout of 20000ms`、丢物品、误出按钮的问题；单格配方原本可用。
- `src/tools/furnace-tools.ts`：`smelt-item` 改为全烧循环（取完输出继续等，直到无输入/无输出）；原来只取第一个。
- `src/tools/use-tools.ts`（新）+ `main.ts`：加 `use-block`；对水 / 熔岩方块 `lookAt + activateItem`，重试 3 次（装桶必须对**源方块**；流动水/熔岩装不起）；其它方块 `_genericPlace`。
- `src/tools/inventory-tools.ts`：`equip-item` 精确名优先再 `includes`（原来 `bucket` 会先命中 `water_bucket`）。
- 重编（在 vendor 目录）：`node node_modules/typescript/bin/tsc -p tsconfig.build.json`（node 用 DSH runtime 绝对路径；PATH 里没有 node / npm）。`dist/` 与 `node_modules/` 不入库。

## 排查记录（R12–R15 实测）

| 现象 | 原因 | 处理 |
|---|---|---|
| `Failed to craft stick: Event updateSlot:0 did not fire within timeout of 20000ms` / 材料消失 / 误出 `birch_button` | mineflayer craft 的 clickWindow 预测在 Forge 1.20.1 多格配方上失步 | 已换 `craftRaw`；单格配方原本可用 |
| `place-block ... No suitable reference block found`，log `Server refused to place ... the block is still air` | 手持的是镐而不是要放的方块 | 先 `equip-item {itemName:'crafting_table'}` 再 `place-block` |
| 放方块被拒（自己站格 / 头上） | 目标格是 bot 所在格或其头顶 | 换相邻格 + 实心参考面（`faceDirection:'down'` 时参考块在下方） |
| `equip-item 'bucket'` 装上了 `water_bucket` | `includes` 先命中槽位靠前者 | 已改精确名优先 |
| 熔炉只出一个锭 | 原 smelt 只 takeOutput 一次 | 已改 smelt-all |
| 木镐挖 `iron_ore` 无掉落 | 需石 / 铁 / 钻石镐才有掉落；挖到的掉落物还要走近（1–2 s）才拾取 | 先做石镐；注意走近拾取 |
| 铁镐在钻石层耐久耗尽 | 250 耐久挖石类约 190+ 次（脚本按库存有无镐判断是否死亡） | 带备用镐或途中重做 |
| 隧道挖到熔岩旁被烧死 | `mine_tunnel.py` HAZARD 检查太晚：挖开的格被相邻熔岩流入，bot 走进了流出的格 | 见 HAZARD 立即停手/退后；这次触发了 R14 的 player_death seq9（cause lava），keepInventory 开着，背包保留、重生 (7,86,0) |
| 重连后 bot 在旧位置（如 (90,8,-11)） | 集成服务器存档写盘滞后（上次退出位置） | 重连后先 `move-to-position` 到已知点 |
| `use-block` 对 level 6/4 的流动熔岩装桶无效 | 装桶只对源方块 | 对 level 2 的源（(92,32,-16)）成功拿 `lava_bucket`（Hot Stuff） |
| DSH prompt 里 64 位 questId 被舍入 | JS JSON 精度 | 工具只用 `code` 字符串，无影响 |
| 同一 quest 连续完成两次（R14 seq7/seq8） | FTB reload 后完成事件重复发出 | 已知噪声；AI 多播报一次，未重复奖励；后续可去重 |
| bot 自动开场聊天 `LLM-powered bot ready to receive instructions!` 进入 /events 的 chat | 上游 spawn 时自动发 | `chat` 不在默认 WAKE_TYPES，不会误唤醒 |
| `/publish 25565`、`/publish true 25565` 报错 | 1.20.1 语法是 `/publish [<allowCommands>] [<gameMode>]`，没有端口参数 | 用 `/publish true survival`，端口从日志/聊天取（每次随机） |
| `stop-storyweaver.sh` 说 stopped 但端口仍被占 | MSYS `$!` / `kill` 不等同 Windows PID，杀不到 node.exe | 已改 PowerShell `Get-CimInstance Win32_Process` 匹配 `CommandLine` + `Stop-Process`（R15 实测） |

## 接管范围评估（对主线验收）

能接管：
- 真实事件源：`chat`、`advancement`、`player_death`、`quest_completed`、`player_join` / `player_leave`（R12–R14 实证）→ waker 唤醒触发 + `/events` 数据。
- 真实游玩产生的进度：挖矿 / 合成 / 熔炼 / 任务完成（不做作弊式 change_progress；`/ftbquests change_progress` 本身也不触发完成事件）。
- 任务书 / 聊天截图与结构化状态核对（`get_state` / `get_events` / `ftb_*` / `story_get`）。
- R14 起：bot 驱动真实事件 → waker → storyweaver 会话 → say/title/story/ftb_write_chapter + reload 全链路，不再依赖手工桌面 `posttype`。

不能 / 不建议接管：
- 玩家本人的操作与体验：Dev 在线、双人 FTB Teams 验收仍需真实第二客户端 / 好友；bot 只能客串。
- `/publish`、`/time`、`/gamerule` 等管理命令：仍由玩家（Dev）输入；`python tools/tw/posttype.py <hwnd> '<text>'` 可临时代替。
- 剧情质量、语言、频道、频率由预设与 mod 配置决定，bot 只是事件源（`chat` 默认不唤醒）。
- AI ADD MODS（第二阶段）未动工。

## 证据索引

`docments/evidence/`：R11-mcbot-session.txt / R11-install.txt；R12-*（原木/背包/聊天/截图/日志）；R13-mcbot-play.txt（里程碑/事件数据/卡点）；R14-*（events/chapters/story/waker-state/ai-session/narration-log/chat 截图/任务书截图）；R15-start-script.txt（一键启动实测）。
