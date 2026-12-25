# 电脑操控纪律（桌面 + 浏览器）

适用场景：PCL 启动游戏、游戏内输入与验收、桌面应用/对话框、以及命令行下载极慢或不通时的浏览器通道下载。能靠 bash/python 完成的事不启动电脑操控。

## 1. 通道选择

- **浏览器通道（browserLane）**：网页打开/查询/下载，尤其是 CurseForge、Modrinth、Microsoft 下载页、需要登录态或带防盗链的源。先 `list_windows` 看 `browserLane.browsers`：
  - 用户 Edge（extension，保留用户登录态）：用 `set_value(elementId:"new-tab", value:"<url>")` 开**新**标签；已有标签需用户在该站点的扩展弹窗里允许后才可操作。
  - DSH 代理浏览器（agent-browser）：无头/独立 profile 时用 `dsh:new-tab`。
  - 遵循 browserTab 授权：只操作自己开的或用户点名的标签；不要在用户标签间乱切。
- **桌面通道**：PCL、Minecraft 窗口、文件保存/打开对话框、系统设置等原生窗口，调用 wincu 时**不带** `browserTab`，用 `nativeWindowHandle` / `windowTitle` / `processId` 定位。
- 操作 DSH 自身页面/GUI 时优先浏览器通道（`browserTab`），不要拿桌面坐标去点 Web 内容。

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
