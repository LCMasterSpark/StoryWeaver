// FTB Quests 1.20.1 (Forge, FTB Quests 2001.4.22) vocabulary guide returned by storyweaver_ftb_guide.
// Every field listed here is actually supported and validated by the mod's writeChapter (R27/R28).
export const FTB_GUIDE = `StoryWeaver FTB Quests 任务语汇手册（Minecraft 1.20.1 / FTB Quests 2001.4.22，R27/R28/R33/R34）

【写入流程】
1. 先读任务图：storyweaver_ftb_list_chapters → storyweaver_ftb_list_quests（chapter 用 16 位 hex code，不要用长数字 id）。需要按模组/维度/物品构思剧情时，先看 storyweaver_get_state 里的 mods 与 dimensions。
   引用模组实体（怪物、Boss、生物）用 storyweaver_ftb_list_entities（可带 namespace / q / limit），拿实体 id 写进描述或 checkmark 目标；模组维度看 storyweaver_get_state 的 dimensions。
   找模组物品或常见奖励物品用 storyweaver_ftb_list_items（可带 namespace / q / limit）：返回已注册物品总数、namespaces（各命名空间物品数）、rewardItems（现有任务书/奖励表里已用作奖励的物品及使用次数）、以及筛选出的物品 id。挑一个确认存在且未被黑名单拒绝的物品作奖励；用过后可用 storyweaver_learn 记一条经验（例如某模组物品适合当哪类任务的奖励）。
2. 记下要依赖的原有任务 code（16 位大写 hex，如 "0F3A…"），或给本章新任务起 key（[A-Za-z0-9_-]{1,32}）来互相引用。
3. 调用 storyweaver_ftb_write_chapter 写新章节（filename 只含字母、数字、_、-，≤64；插件会在写入前自动创建快照，并在失败时报错中止）。
4. 想把新章放进某个任务线大章（FTB 任务书的 chapter group / 大章 / 任务线组）：先看 storyweaver_ftb_list_chapters 返回的 groups（id/code/title/chapterCount），在 write_chapter 里传 group（已有组 code）或 groupTitle（新组标题，创建新大章）。
5. 再调用 storyweaver_ftb_reload，让任务书加载新章。若未 reload，玩家看不到新任务。

【写保护】
- 默认（ftb.writePermission=ai_only）：只能新建章节，或改写 StoryWeaver 自己写过的章节（记录在 <world>/ftbquests/storyweaver-manifest.json）。
- 改 AI 归属章节必须 overwrite=true；更新会返回 diff（新增/移除/改动的任务与依赖）并记入审计日志 storyweaver-audit.jsonl。
- 覆盖整合包原有非 AI 章节：默认被拒绝并报「refusing to overwrite non-AI chapter …」。只有 ftb.writePermission=all 且请求带 confirmOverwriteOriginal=true、overwrite=true 才允许（慎用，尽量不覆盖原章，而是在新章里用 dependencies 嵌合原路线）。
- 每次写入前插件会自动快照（.snapshots/<world>/auto-<filename>-<时间>/）；写坏了可让玩家用 storyweaver_snapshot_restore 回滚。
- chapter groups（大章/任务线组）：原整合包的 groups 不会被修改或删除；只有传 groupTitle 新建大章时，才会向 chapter_groups.snbt 追加一条新组（保留所有原组条目）。覆盖原章（all 模式）时传 group 可把该章挪到另一组；更新 AI 章节省略 group/groupTitle 时保持原组不变。

【章节字段】
filename、title、subtitle、overwrite、confirmOverwriteOriginal、snapshot（由插件注入，一般不用手填）、
group（已有大章 code，16 位 hex，来自 ftb_list_chapters 的 groups）、groupTitle（新建大章标题，1–200 字符；与 group 互斥）——都能在写章时一次性指定；
questLinks: [{ quest: "已有 task 的 code 或本章任务 key", x: 数字, y: 数字 }] — 章节画布上的连线/链接图标。
章节级时机（可选，作为本章任务默认值）：
- alwaysInvisible：true = 整章在完成前隐藏。
- chapterProgressionMode："default" / "linear" / "flexible"。
- defaultQuestShape（字符串）、defaultQuestSize（0<数值≤32）、defaultHideDependencyLines（布尔）。
- hideQuestDetailsUntilStartable / hideQuestUntilDepsVisible / hideQuestUntilDepsComplete：布尔，章节默认隐藏行为。
- defaultRepeatableQuest（布尔）、requireSequentialTasks（布尔，章节默认顺序完成任务）。
quests: [ 任务… ]（1–100 个）。

【任务字段（quests[] 每一项）】
- key：可选，本章内唯一别名（供同批 dependencies / questLinks 引用）；不写入 FTB。
- title（必填）、subtitle、description（字符串或 ≤50 行字符串数组）。
- x、y：画布坐标（默认 y=0、x 按顺序 2,4,6…）；shape（字符串，如 "rsquare"、"diamond" 等 FTB 形状 id）、size（数字）。
- tasks：最多 20 个，目前支持两种：
  · {"type":"item","item":"minecraft:iron_ingot","count":4,"title":"…"} — 收集物品（count 1..9999；物品 id 必须在当前注册表存在）
  · {"type":"checkmark","title":"…"} — 手动确认/对话节点
- rewards：显式奖励数组（可选，最多 8 个；插件/模组校验上限、白名单、黑名单与注册表）。每个奖励对象都必须有 type：
  · {"type":"item","item":"minecraft:bread","count":2,"randomBonus":0,"autoclaim":"default"} — 物品；count 1..上限，randomBonus 0..上限（额外随机数量），onlyOne 布尔。
  · {"type":"xp","xp":100} — 经验值（1..上限）。
  · {"type":"xp_levels","xpLevels":1} — 经验等级（1..上限）。
  · {"type":"choice","items":[{ "item":"minecraft:diamond", "count":1, "weight":1.0 }, ...]} — 多选一（内嵌权重表；也可用 tableId 指向已有 16 位 hex 奖励表）。
  · {"type":"loot","items":[...]} / {"type":"random","items":[...]} / {"type":"all_table","tableId":"<16位hex>"} — 随机掉落 / 全部发放奖励表。
  · {"type":"toast","description":"…"} — 提示文字奖励。
  · {"type":"advancement","advancement":"minecraft:story/root","criterion":"…"} — 发放成就（命名空间路径；criterion 可选）。
  通用字段：autoclaim（领取时机：default / disabled / enabled / no_toast / invisible，省略用配置默认）、teamReward（布尔）、excludeFromClaimAll（布尔，排除一键领取）、ignoreRewardBlocking（布尔）。
  · 不支持 command / custom / stage 奖励（写前拒绝并说明）。
  · 奖励规则（每个任务上限、单份物品数量上限、单任务物品总量上限 maxTotalItemCount 默认 4096、经验上限、随机加成上限、物品白名单/黑名单、默认 autoclaim）由 mod 配置 rewards.* 控制，可在 /state 的 rewardRules 查看；默认黑名单 minecraft:command_block/barrier/structure_block/jigsaw/bedrock。
  · 开发中/占位物品在所有角色下都禁止：显示成裸翻译键（item.xxx）、名字明显未完成/测试/占位、或无数据空壳（如无加成宝石 Errored gem with no bonus!、GunId 为空的枪）都不要用；storyweaver_ftb_list_items 已过滤这类物品，mod 写入时还会再校验一次。
- dependencies：[ "16位hex code 或本章 key", … ]。可引用原任务书已有任务或本章其它任务，实现嵌合；写前校验：必须存在、不可自依赖、全图不可成环。
- dependencyRequirement：前置满足条件，取值 all_completed（默认：全部完成）/ one_completed（任一完成）/ all_started（全部开始）/ one_started（任一开始）；省略即默认。
- minRequiredDependencies：整数；>0 时表示至少需要这么多个前置满足（需先有 dependencies，且不超过依赖个数；与 dependencyRequirement 共享语义）。
- optional：true = 支线/可选任务，不影响主线完成度。
- canRepeat：true = 可重复完成；repeatCooldown：重复冷却秒数（≥0，>0 时写入 repeat_cooldown）。
- requireSequentialTasks：true = 任务内步骤按顺序完成。
- progressionMode："default" / "linear" / "flexible"（省略用章节默认）。
- maxCompletableDeps（NBT 键 max_completable_dependents）：整数 >0 时表示最多允许完成多少个后续任务（独占路线）。
- invisibleUntilCompleted：true = 完成后才可见（不提前剧透）。
- invisibleUntilTasks：整数；配合 invisibleUntilCompleted，完成至少这么多个任务步骤后才可见（≤ tasks 数量）。
- hideUntilDepsComplete：true = 完成前置前隐藏；hideUntilDepsVisible：true = 见到前置前隐藏。
- hideDetailsUntilStartable：true = 可开始前隐藏详情；hideTextUntilComplete：true = 完成前隐藏文本。
- hideDependencyLines / hideDependentLines：布尔，隐藏依赖连线/被依赖连线。
- ignoreRewardBlocking：布尔，忽略奖励阻塞。
（布尔字段可省略；写 false 表示显式覆盖章节默认。）

【奖励幅度建议（R32）】
按当前 rewardRulePreset 选择幅度；数值为单次任务奖励总量参考，仍需符合 rewardRules 上限与物品白名单/黑名单：
- standard（标准）：普通任务给 8–24 个物品或 1–2 个关键物品，经验 50–150 或 2–4 级经验；短小互动给下限，主线节点给上限。
- generous（慷慨）：16–48 个物品或 2–4 个关键物品，经验 120–400 或 4–10 级经验；可在主线节点加一份多选一（choice）或随机（loot）奖励。
- strict（严格）：2–6 个物品或 1 个关键物品，经验 10–40；只给正好够用的。
- claim（理赔）：按 rewardRules 当前上限顶格给：单任务最多 32 份奖励、单份物品最多 128 个、单任务物品总量不超过 4096（含随机额外）、经验 100000、经验等级 10000、随机额外 16；多叠 item/xp/xp_levels/choice/loot/random，避开物品黑名单、开发中/占位/未翻译物品与无法序列化的值，不用巨大堆量卡死玩家，在安全上限内越丰厚越好。
- none：不写 rewards。
奖励物品优先从 storyweaver_ftb_list_items 的 rewardItems / 对应模组 namespace 中挑模组物品（比全用原版物品更有整合包风味），并确保该物品在注册表中存在（软考：用 q 查一下）。

【播报下一步建议（R48）】每轮 storyweaver_say 播报后自然收尾，给出一条贴合当前进度与已解锁内容的下一步任务建议；不得剧透未解锁内容，不要机械重复同一句式。

【事件与模组感知】
- /events 现在还会记录（可配置开关/采样）：dimension_change、craft、smelt、item_pickup、mob_kill（含 entity、name、boss 标记）、sleep、night_start、dawn_start、new_day、block_place、block_break；高频事件受采样阈值限制，超限部分在窗口结束后汇总为 event_summary。
- 默认唤醒类型仍为 player_join/player_leave/player_death/advancement/chat(按配置)/player_message/quest_completed；要响应新事件需加到 waker 的唤醒类型。
- storyweaver_get_state 返回 mods:[{id,name,version}] 与 dimensions（当前整合包已加载模组与维度），可据此设计相关剧情与任务目标。
- 实体类型（模组生物/Boss/怪物）：storyweaver_ftb_list_entities（namespace / q / limit）返回已注册实体 id、namespaces 与筛选结果；写章节描述或 checkmark 目标可引用真实实体 id。

【校验（写前拒绝并返回 400 错误，按提示修正）】
- 依赖引用必须是已有 16 位 hex code 或本章 key；未知依赖 → unknown dependency…
- 自依赖 → cannot depend on itself；环 → dependency cycle detected: A -> B -> A。
- minRequiredDependencies 超过依赖数或没有依赖 → 报错。
- invisibleUntilTasks 超过 tasks 数 → 报错。
- 物品/奖励物品 id 必须存在于当前注册表；黑名单/白名单、数量/经验/随机加成/奖励个数上限按配置校验。
- 枚举字段只能是上面列出的取值；数值范围、布尔类型、数组类型都会被检查。
- 重复的任务 code / 同章重复 key 会被拒绝。

【嵌合原整合包路线的推荐做法】
- 不要覆盖原章节。新建一个 AI 章节，读取原章节任务 code 后，在新任务里用 dependencies: ["原有任务code"] 让新章围绕原进度展开；
- 若只想把新任务挂到原章画布旁边，用 questLinks 指向原任务 code（不影响原章文件）。
- 原章任务完成时，依赖它的新任务会自动开始/可见（按 hideUntil* / optional 设定）。

【示例：新章接入原任务，带奖励、隐藏与支线】
{
  "filename": "r28_iron_vow",
  "title": "铁誓",
  "subtitle": "炉火旁的约定",
  "quests": [
    { "key": "start", "title": "向铁匠打听", "subtitle": "回应旧路的召唤",
      "description": ["村口的铁匠似乎还记得你的名字。", "先去和他聊聊。"],
      "tasks": [{"type":"checkmark","title":"和铁匠交谈"}],
      "rewards": [{"type":"xp","xp":50}],
      "dependencies": ["<原章节某任务的16位hex code>"],
      "hideUntilDepsComplete": true },
    { "key": "collect", "title": "备齐铁钉", "optional": true,
      "tasks": [{"type":"item","item":"minecraft:iron_nugget","count":8}],
      "rewards": [{"type":"item","item":"minecraft:bread","count":2,"autoclaim":"enabled"},
                  {"type":"xp_levels","xpLevels":1}],
      "dependencies": ["start"], "dependencyRequirement": "all_completed" },
    { "key": "boss", "title": "深处的低语", "progressionMode": "linear",
      "tasks": [{"type":"checkmark","title":"在夜里听清低语"}],
      "rewards": [{"type":"choice","items":[{ "item":"minecraft:diamond", "count":1 }, { "item":"minecraft:emerald", "count":2, "weight":0.5 }]}],
      "dependencies": ["collect"], "invisibleUntilCompleted": true, "invisibleUntilTasks": 1,
      "hideDetailsUntilStartable": true }
  ],
  "questLinks": [{"quest": "start", "x": -2, "y": 2}]
}
写完立刻 storyweaver_ftb_reload。

【R37 世界书与剧情书（codex）】
- 首次进入新世界或任务书大改后：用 storyweaver_ftb_book（offset 从 0 起、每次 limit=2（不要超过 3，避免输出过大被截断/溢出），按 nextOffset 翻页直到 done=true）读完全部章节与任务；不要尝试用 cua/bash/文件工具读取溢出文件。
- 自动分类剧情书：storybook = { mainline:[主线卷], sideline:[支线卷], tutorial:[教程/新手引导卷] }，每卷 { code: 章节 16-hex, title, summary(≤2000), keyNodes: [关键任务 16-hex], order }。
- 世界书（作者只读，AI 只做原文提取、不得编造）：worldbook.entries = [{ name, type: character|place|faction|item|concept|rule|history|term, keys: [关键词...], text(≤4000，只转述原文), sources: ["chapter:<16hex>"|"quest:<16hex>"|"mod:<modid>"], spoiler:{requires:[任务 16-hex...]}, constant: 是否常驻注入, priority: 0-100, enabled }]。
- 用 storyweaver_codex_write 增量保存（同 code/同 id 或同 type+name 覆盖；replace=true 全量重建；可分批写入）。之后需要设定或剧情摘要时，用 storyweaver_codex_query（query 关键词 / keys / limit）——它只返回已启用的条目；带 spoiler.requires 的条目仅当所需任务已解锁或完成时返回（解锁状态取自 storyweaver_ftb_get_progress）。未解锁内容可用于规划但不得向玩家或任务文本剧透。
- 文件位置：<runDir>/saves/<world>/storyweaver/codex.json。

【R39 检索注入】
- 每轮唤醒 prompt 含【检索注入（R39）】：只注入已解锁（无前置/前置已解锁）的世界书条目与 active 的 AI 记忆，按关键词+常驻+预算(默认 4000)裁剪；解锁进度未知时不注入依赖前置的条目。
- 需要更多上下文时可调用 storyweaver_recall（query、limit、budget、includeWorldbook、includeMemory）；返回带标签的 worldbook/memories 及 counts（lockedWorldbook 即被剧透/未解锁过滤掉的条目数）。
- 作者世界书/剧情书只读；AI 记忆由 storyweaver_memory 写入，仅 active 长期与近期短期会进入检索。

【四层内容模型（R40）】
- 任务书分四层：作者主线 / 作者支线（origin=author，只读，原节点不可改写）、AI 自写支线（origin=ai，StoryWeaver 归属，可 overwrite=true 改写）、AI 追加节点（layer=ai_appended，只向原章节末尾追加可选子节点）。
- 向作者章节追加可选子节点：调用 storyweaver_ftb_write_chapter 时传 appendTo（目标章节 filename，可用 storyweaver_ftb_list_chapters 查）+ quests；不要传 filename/title/subtitle/overwrite/confirmOverwriteOriginal/group/groupTitle/questLinks 或任何章节级时机字段。
- 每个追加节点：必须有 dependencies，其中至少一个是「目标章节现有任务的 16-hex code」（锚点，用 storyweaver_ftb_list_quests?code=查）；系统强制 optional=true、hideUntilDepsComplete=true（锚点完成前隐藏）；不能写 code/id，不能传 optional=false 或 hideUntilDepsComplete=false，标题不能与目标章节现有任务重名。
- 锚点校验：至少有一个队伍已把锚点任务完成，或锚点可见且可开始；未解锁/未完成的锚点会被拒绝。
- 写入只把新节点 SNBT 追加到原章节 quests 列表末尾（只增不改原节点）；写前自动快照，diff 只显示 added=N；manifest 记录 layer ai_appended/appendedNodes，审计 operation=append-node、origin=ai-appended；可用 storyweaver_snapshot_restore 回滚。
- 追加节点默认允许小奖励（item/xp/xp_levels 等，受 rewardRules 约束）；插件配置 appendRewardsEnabled=false 会拒绝追加节点带 rewards。
示例：{ "appendTo": "after_dawn", "quests": [ { "key": "extra_lantern", "title": "多留一盏灯", "description": "在夜色里再添一盏灯。", "dependencies": ["<目标章节某个已完成任务的16位hex code>"], "optional": true, "hideUntilDepsComplete": true, "tasks": [ { "type": "checkmark", "title": "点亮灯火" } ], "rewards": [ { "type": "xp", "xp": 10 } ] } ] }
写完立刻 storyweaver_ftb_reload。
`;
