# 电脑操控纪律（桌面 + 浏览器）

适用场景：PCL 启动游戏、游戏内输入与验收、桌面应用/对话框、以及命令行下载极慢或不通时的浏览器通道下载。能靠 bash/python 完成的事不启动电脑操控。

## 1. 通道选择

- **浏览器通道（browserLane）**：网页打开/查询/下载，尤其是 CurseForge、Modrinth、Microsoft 下载页、需要登录态或带防盗链的源。先 `list_windows` 看 `browserLane.browsers`：
  - 用户 Edge（extension，保留用户登录态）：用 `set_value(elementId:"new-tab", value:"<url>")` 开**新**标签；已有标签需用户在该站点的扩展弹窗里允许后才可操作。
  - DSH 代理浏览器（agent-browser）：无头/独立 profile 时用 `dsh:new-tab`。
  - 遵循 browserTab 授权：只操作自己开的或用户点名的标签；不要在用户标签间乱切。
- **桌面通道**：PCL、Minecraft 窗口、文件保存/打开对话框、系统设置等原生窗口，调用 wincu 时**不带** `browserTab`，用 `nativeWindowHandle` / `windowTitle` / `processId` 定位。
- 操作 DSH 自身页面/GUI 时优先浏览器通道（`browserTab`），不要拿桌面坐标去点 Web 内容。

- **桌面操控引擎（同一对话互斥，2026-12-26 DSH 0.3.0-rc.5）**：
  - **CUWin 插件**：`wincu` 系列工具（`windows_computer_use_*`，插件页「电脑操控」v0.7.2）。本会话引擎可在插件页「默认操控引擎」或对话内「电脑操控」按钮切换；本会话也可用 wincu 的会话级接口 `POST /dsh-computer-use-win/api/session-tools`（带浏览器 session cookie + `x-wcu-request: 1`）传 `{sessionId, desktopEngine:'official'|'wincu'}`。
  - **DSH 官方 / 自动电脑操作**：`cua_run_code` + `cua` API（插件页「自动电脑操作」，@deepseek-ai/dsh-cua）。切到官方后 wincu 桌面工具返回 `WCU_ENGINE_OFFICIAL_ACTIVE`；切回 CUWin 后 `cua_run_code` 返回 `WCU_ENGINE_WINCU_ACTIVE`；切换过渡期报 `WCU_ENGINE_BUSY`。**同一对话一次只用一套引擎，不混用两套输入。**

## 2. 浏览器安全与边界

- 绝不输入密码、验证码、支付信息；登录/验证码由用户在已打开的浏览器里自己完成，然后再读页面。
- 发送、提交、购买、删除、修改账号设置前必须得到用户明确授权——除非用户要的正是这一步。
- 不自动接受/点击可疑弹窗；用户说停（USER_STOPPED、Esc、点「暂停并接管」）立即停手，等用户重新授权。
- 下载后先把文件落到下载目录（DSH 浏览器：`C:\Users\lenovo\.dsh\dsh-computer-use-win\downloads`），核对文件名与大小，再移动到项目目录；需要校验的资产算 sha1 或 `zipfile.testzip()`。
- 用户名、token、cookie、凭据不写进文档、日志或回复。

## 3. 桌面操作

- 动手前 `list_windows` 确认目标窗口存在且未最小化；每次操作前截图核对当前界面，**不沿用旧坐标**（窗口会重开、移动、缩放）。
- wincu 坐标是**物理屏幕像素**（2560x1600，DPI 1.5，逻辑 1707x1067）；截图自带 origin/缩放说明时按截图坐标换算。
- 一步一核对：关键步骤设置 `expectEffect` / `expectDialog`；完成后回读文件、日志或窗口状态确认，不假设成功。
- 同一时间只操作一个目标窗口；不主动碰无关窗口（用户正在用的浏览器、聊天软件等）。
- 前台输入受 failsafe 保护：鼠标移到屏幕左上角（0,0）或按 Esc 会中止。不要绕过或重复重试被拒绝的操作。
- 完成验收后收尾：关闭游戏窗口、停掉后台 job、确认没有遗留的对话框或全屏窗口。

## 4. 下载困境的升级路径

命令行下载慢/超时时，按顺序换路，不原地死等：

1. 换镜像（bmcl、TUNA、aliyun 等已知可用源）。
2. 仍不通 → 浏览器通道：打开页面/直链让浏览器下载，或取真实下载链接后再用 curl `-L` 带重定向续传。
3. 浏览器也不行 → 请用户协助（登录/点击下载/发文件），并说明卡在哪一步。

禁止：多连接并发猛撞同一 CDN 反复超时；下载后不校验就覆盖缓存；静默重试卡死而不换路。

## 5. 游戏与 PCL 专项

- PCL 实例启用版本隔离：模组必须放 `D:\PCL\.minecraft\versions\1.20.1-forge-47.4.29\mods\`，放 `.minecraft\mods\` 不生效；`runClient` 用 `mod/run/mods`，两边不混。
- 启动前确认 JDK/实例名/模组数；进主菜单先看「N 个 Mod 已加载」与 `logs/latest.log` 无致命错误，再进世界。
- wincu keypress（SendInput）对 MC 不稳定时，用 `D:\JAVA项目\tools\tw\postkey.py`、`posttype.py`（PostMessageW：T 只发 WM_KEYDOWN 开聊天 → 每字符 WM_CHAR → Enter 用 WM_KEYDOWN 0x0D；F2 截图）。先取当前窗口 hwnd。
- 验收要落证据：日志关键行、命令输出、截图存 `docments/evidence/`，并写进 DEVLOG；不凭「看起来对」一句带过。

## 6. 计划与回报

- 首次调用 wincu 时用 `plan` 给出 3–6 条中文短任务，`task` 从 1 开始递增；同一任务内不重复下发计划。
- 失败/被拒时先报告事实与下一步（或换路方案），不悄悄换 shell 或绕过。

## 7. DSH 官方操控（自动电脑操作 / cua_run_code，2026-12-26 实测）

- 每次先 `await cua.getCapabilities()` 确认能力：本机 Windows 报 accessibility/screenRecording true、systemInput true、keyboard ['window']、sessionLocked false、browser false；坐标用 screenshot-pixels。
- 层级从低到高（能用低的就别升）：Level 4 后台无障碍树、invoke、窗口消息；Level 3 `window.show()` 背景还原最小化窗口；Level 2 `app.activate()` 需前台（先告知用户/说明必要性）；Level 1 `useSystemInput:true` 系统键鼠（会打断用户输入，每次显式传 true，首次可能触发审批）。
- **应用访问授权**：`cua.getApp(id)` 会弹出 User Questions 授权请求，用户同意后才返回 App；超时/被拒 → `APP_ACCESS_TIMED_OUT`，此时**不得自行重试或绕过**，只能报告并等用户允许（用户明确说「发申请吧」才可再次发起）。只对任务所需的应用发申请，不碰无关窗口和密码管理器。
- 取应用用 `cua.listApps()` / `findApps` 返回的准确 id（本次：explorer=`C:\Windows\explorer.exe`，DeepSeek Harness=`D:\dsh\DeepSeek Harness.exe`）；`getWindows()` 的 `windowId` 是不透明字符串，原样传 `app.getWindow(id)`。
- 观察与操作：`getAccessibilityTree({maxElements, maxDepth})` 后，元素 id 必须取自最新一次成功读取的树；先用 `listActions`/patterns 确认可用动作，能用 `invoke(id)`/`performAction` 就不发坐标点击；`getScreenshot()` 只对可见窗口有效——最小化窗口读树可以，截图报 `WINDOW_MINIMIZED: Cannot capture a minimized window`，先 `window.show()` 等约 1 秒再截图。
- 本次实测（2026-12-26 17:09–17:12）：`getCapabilities`/`listApps` 正常 → `getApp(explorer)` 获准 → 最小化窗口可读树 → `window.show()` 背景还原（`foregroundChanged:false`，2560x1528，不抢焦点）→ 读树（48 项目、ListItem 可 invoke）+ 截图成功 → 用 `performAction('42/2166468','Window.SetWindowVisualState','Minimized')` 恢复最小化（该动作回报了 foregroundChanged:true）。**验收后把窗口恢复原状态。**
- 错误按提示换路，不盲目重放输入：`WINDOW_OBSCURED`（换路/先激活/告知用户）、`WINDOW_MINIMIZED`（show 后重读）、`FOREGROUND_REQUIRED`（先看能否后台完成；必须前台再 activate 并重新观察）、`WINDOW_CHANGED`/`STALE_SNAPSHOT`/`SCREENSHOT_REQUIRED`（重新观察/截图后再动）、`USER_ACTIVE`（安静间隔预算耗尽，稍后或改后台）。
- 输入约束：`typeText`/`paste`/`scroll`/`useSystemInput` 需 500ms 安静间隔；`sendKeyEvent`/`toggleMouse` 必须成对并在结束时释放；不自己拼一串系统输入脚本，不绕过被拒绝的操作。
- DSH 0.3.0-rc.5 更新影响（2026-12-26）：HTTP API `session/modelCatalog` → `models/catalog`；DSH 向子进程导出 `DSH_WEB_URL`（waker 默认优先用它，其次 `STORYWEAVER_DSH_URL`，最后旧 56532）；端口会变（当前 54209），不写死旧端口。插件页的「电脑操控」是 CUWin 插件设置，「自动电脑操作」是 DSH 官方 CUA 设置，两页都要看。
