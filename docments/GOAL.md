# GOAL.md — 目标模式管理

只写**怎么管 goal**：怎么写、怎么挂、怎么管理、什么时候暂停、什么时候取消。
进度、计划、阻塞、下一步不写在这里（见 [PLAN.md](PLAN.md) 与 [DEVLOG.md](DEVLOG.md)）。

## 1. 怎么写 goal

一条 goal = 一个**可验收的完成态**，不是步骤清单（步骤属于 PLAN.md）。

- 模板：`目标：<做什么，做到什么程度>；验收：<命令/输出/文件>；产出：<写到哪里>；不做：<边界>。`
- 必须可被客观检查：有命令、有输出、有文件，不写「尽量 / 优化一下 / 完善」这类模糊词。
- 一个 goal 覆盖一个**五轮块**（如块 2：R6–R10），不按单轮拆 goal；块内每轮都是这条 goal 的一轮（每轮照常写本轮目标/验收、DEVLOG、commit `R#:`），只有块内全部轮次验收通过后才 `update_goal complete`。
- 不改范围：执行中发现的新需求写进 DEVLOG「下一步候选」，不偷偷改 goal。

## 2. 怎么挂

- 唯一挂载点：DSH goal 工具（`create_goal` / `get_goal` / `update_goal`），不是另建文件账本。
- `create_goal.objective` 写：按 GOAL.md 规则推进；当前五轮块（块号、覆盖的轮次 R#–R#、本块方向）；块内各轮的目标与验收；每轮先读 GOAL.md；块内全部轮次完成 → `update_goal complete`。
- 项目文档只负责说明与引用：GOAL.md（本文件）、PLAN.md、DEVLOG.md、DISCIPLINE.md。
- 挂好后用 `get_goal` 核对：返回 `phase: active`、`objective` 与本文件规则一致；不一致先修 goal。
- 每轮开工前都读一遍本文件与 `get_goal`，确认没有漂移。

## 3. 怎么管理（每轮循环）

1. **开工（块首轮）**：读 GOAL.md + `get_goal`（没有当前块 goal 就 `create_goal` 挂上整个五轮块）→ 写本轮目标 / 不做 / 验收到 DEVLOG → 对话里报一句。
2. **执行**：块内按顺序一轮一轮推进（每轮仍是一次只做本轮目标）；一切以实际文件与命令输出为准（纪律 m00603），不靠记忆。
3. **验收**：真实执行拿证据（编译、runClient、日志）；失败如实记原因，不标完成。
4. **每轮收尾**：更新 DEVLOG + commit（`R#: ...`）；本轮未达成保持 active；**不要**在本轮结束时 complete —— goal 覆盖整个五轮块。
5. **块末收尾**：第 5 轮 / 块内全部轮次验收通过后，`get_goal` 拿 revision 再 `update_goal complete`；对照 PLAN.md 汇报（完成 / 证据 / 偏差 / 遗留 / 下一块建议），等用户确认后修订下一块，再为下一块新建 goal。
6. 用户新要求：先记 DEVLOG 决策日志，再改文档/代码。

## 4. 什么时候暂停

- 用户说「暂停 / 停一下 / 先别动 / stop」等暂停类话：**立即**放下手头任何工作（停掉正在跑的后台任务、不再开新动作），直接 `update_goal blocked`，报告现状,不辩解。
- 恢复：只有用户明确说继续 / 恢复，才 `update_goal resume`。
- 暂停期间不跑命令、不写文件、不推进 goal。

## 5. 什么时候取消 / 改向 / 阻塞

- 用户明确说「取消 / 放弃 / 不做了」：先确认是放弃整个 goal 还是换方向；确认后 `update_goal pause` 并在 DEVLOG 记原因，不擅自改别的。
- 用户要换目标：用 `update_goal edit` 改写 objective（需用户要求），DEVLOG 记决策。
- 连续 ≥3 轮被同一个具体阻塞卡住：`update_goal blocked` 并写 `blocked_reason`（写清具体条件）。
- 目标达成：只在本五轮块全部轮次验收通过后 `update_goal complete`（先 `get_goal` 取最新 revision）；单轮完成不 complete。
