# StoryWeaver · AI 导演 0.4.0-beta

开箱即用的 AI 导演：装一个 mod，进世界就有一位住在火边的导演读你的进度、写任务、续故事；DSH 插件变为可选项。

## 主要特性
- **独立宿主（随 mod 内置）**：进入世界后自动把便携 Node 宿主释放到 `<实例>/storyweaver-host/` 并启动 `127.0.0.1:25584`，浏览器打开即可用 9 类设置页、首启向导与管理面板；用 OpenAI 兼容 API（Base URL / 模型 / API Key，本机保存、不回显）直接驱动 AI，无需安装 DSH。
- **DSH 插件模式（可选）**：仍可用 DSH 会话与插件页运行同一套工具、角色与安全门，两侧共享同一份 9 类设置目录（`lib/catalog.js`）。
- **统一 9 类设置**：连接与模型 / 角色与风格 / 何时开口 / 写作与奖励 / 指令模式 / 尊重整合包 / 播报 / 记忆神殿 / 高级与诊断；F9 9 页签（连接页含宿主状态与启动/打开/停止按钮）、独立宿主本机页与 DSH 插件页一致。
- **第 8 角色「创哥」 + 奖励档「理赔」**：极 OP 风格与丰厚奖励，但单任务物品总量默认 ≤4096（新建 `rewards.maxTotalItemCount`，含随机额外；XP 上限保持 100000/10000 不变）；理赔档上限 32 份 / 单份 128 / 随机额外 16 / 总量 4096。
- **全局开发中/占位物品规则**：所有角色禁用裸翻译键、无数据空壳物品、可疑占位物品（如 `item.apotheosis.gem`、空 GunId 枪）作为奖励或任务物品；写入校验、质量门与物品目录三重拦截，合法锻造/升级/扩展模板豁免。
- **指令模式（默认关闭）**：`commands.enabled=false`；黑名单直拒 14 个危险根，`ftbquests`/`ftbteams` 永远拒绝，白名单可选且黑名单优先，`execute ... run` 按内层根解析，每条指令写入审计日志。
- **播报与安全**：自然收尾给下一步任务建议；剧透/文风门；严格语言校验（中文预设不吐英文、英文预设不吐中文）；写入前自动快照、manifest 与审计；`[DS]` 前缀与预设清洗。
- **测试**：JUnit 76 / Checkstyle 0 / SpotBugs 0、插件 263 checks、宿主 35 checks 全绿；样本整合包「逆转未来 2.3.3」0.4.0-beta 实机：独立宿主 `:25584`、API 模式（mock OpenAI）连接测试与 `!` 唤醒、say/title 投递与风格门复述拦截、DSH 插件 `get_state` + `say`、指令默认关拒绝、向导 status/scan；证据见 `docments/evidence/R51-final-*`、`R51-*`。

## 已知限制（beta 谨慎项）
- 最终效果受所用 LLM 模型影响：开发基准模型 `deepseek-v4.1-flash-1214`，LLM 特性导致质量天然浮动。
- 独立宿主只监听本机回环 `127.0.0.1:25584`；`host-config.json` 含你的 API Key，请勿分享该文件；DSH 或独立宿主二选一即可，配置可共用一部分设置但各有入口。
- 指令模式默认关闭；打开前请确认你知道它在做什么。
- 开发中/占位物品检测为启发式规则（id/显示名/token），可能漏判或误杀，欢迎带样本反馈。
- 0.3b 实测已知问题清单用户尚未提供，本轮按计划记录暂跳；有具体清单将继续修。
- 未包含 S7 1.21.1 NeoForge、AI ADD MODS、模型微调、作者内容重写/删除、提前追加。

## 下载与校验（v0.4.0-beta）

- GitHub Release 附件（由 Release 工作流构建）：`storyweaver-0.4.0-beta.jar`（模组，内含独立宿主包，约 35 MB）、`storyweaver-dsh-0.4.0-beta.tar.gz`（DSH 插件，可选；解压为 `storyweaver-dsh/` 目录后在 DSH 插件页安装）、`SHA256SUMS.txt`。CI 会下载 Node 24.22.3 win-x64 并重建内嵌宿主包；因构建时间戳，jar/tar 的 SHA-256 以 Release 页面与 `SHA256SUMS.txt` 为准。
- 桌面交付压缩包：`StoryWeaver-0.4.0-beta.zip`，内含同样两个产物 + 解压好的 `storyweaver-dsh/` + `SHA256SUMS.txt` + 超详细《安装教程.md / 安装教程.txt》（已更新独立宿主与 API 模式）。
- 本地构建参考（2026-12-30，桌面 zip 内同款）：`storyweaver-0.4.0-beta.jar` 35008883 B sha256 `77ec1fdaf0dd7d585877626046fca1c1a8df271d433e163dff4e0bc9946d5a65`；`storyweaver-dsh-0.4.0-beta.tar.gz` 151275 B sha256 `aa19eba87465455312d283cf551c3e5a3c2851e980731edb042a1a21ce257b71`。
- GitHub Release CI 实际构建（2026-12-30，workflow run 52661209667）：`storyweaver-0.4.0-beta.jar` 34836341 B sha256 `481404d5b7cfedd52a3724a1691c3482cc5cbe4ccc16c859bf277bf10d25d59f`；`storyweaver-dsh-0.4.0-beta.tar.gz` 150838 B sha256 `9ac1dfd800c776a415df13141bf01a4702a7fac9d9dcc37bfe7b5176843299e5`；`SHA256SUMS.txt` 274 B sha256 `6fa4b6a2668ca5eb277277451174d18967a9e4778fd880fd9caefec35b53bc8e`。
- 对应源码 tag：`v0.4.0-beta`（基于 main R51 提交与发布文档提交）。
