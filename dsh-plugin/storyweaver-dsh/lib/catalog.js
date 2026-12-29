// Player-facing settings catalog shared by the DSH plugin page and the in-game F9 page.
// Surfaces: 'plugin' = stored in the DSH plugin config; 'mod' = flat keys of StoryWeaverConfig.snapshot().

const bool = (key, label, def, desc, surface = 'plugin') => ({ key, surface, kind: 'bool', label, def, desc });
const int = (key, label, def, min, max, desc, surface = 'plugin') => ({ key, surface, kind: 'int', label, def, min, max, desc });
const text = (key, label, def, desc, surface = 'plugin') => ({ key, surface, kind: 'text', label, def, desc });
const enumOf = (key, label, def, options, desc, surface = 'plugin') => ({ key, surface, kind: 'enum', label, def, options, desc });
const list = (key, label, def, desc, surface = 'plugin') => ({ key, surface, kind: 'list', label, def, desc });
const multi = (key, label, def, options, desc, surface = 'plugin') => ({ key, surface, kind: 'multiselect', label, def, options, desc });
const opt = (value, label) => ({ value, label });

const ROLE_OPTIONS = [
  opt('firekeeper', '防火女（默认）'),
  opt('hearth', '炉边陪伴'),
  opt('watcher', '守夜人（并长线史诗）'),
  opt('hardcore', '硬核挑战'),
  opt('webnovel', '网文系统风'),
  opt('dev', 'DEV（调试）'),
  opt('blank', '空角色（自定义起点）'),
  opt('chuangge', '创哥'),
];

const WAKE_OPTIONS = [
  opt('player_join', '玩家加入'),
  opt('player_leave', '玩家离开'),
  opt('player_death', '玩家倒下'),
  opt('advancement', '达成进度'),
  opt('quest_completed', '完成任务'),
  opt('player_message', '玩家直接对 AI 说话'),
];

const EVENT_ITEMS = [
  bool('events.player_join', '玩家加入', true, '记录玩家加入世界。', 'mod'),
  bool('events.player_leave', '玩家离开', true, '记录玩家离开世界。', 'mod'),
  bool('events.player_death', '玩家倒下', true, '记录玩家死亡。', 'mod'),
  bool('events.advancement', '达成进度', true, '记录达成原版/模组进度。', 'mod'),
  bool('events.player_message', '玩家直接对 AI 说话', true, '记录用触发前缀/@ 直接对 AI 说的话（必须回应）。', 'mod'),
  bool('events.quest_completed', '完成任务', true, '记录 FTB 任务完成。', 'mod'),
  bool('events.dimension_change', '换维度', true, '记录切换维度。', 'mod'),
  bool('events.craft', '合成（高频，采样）', false, '记录合成；默认关闭，开启后按时间窗采样。', 'mod'),
  bool('events.smelt', '冶炼（高频，采样）', false, '记录冶炼；默认关闭，开启后按时间窗采样。', 'mod'),
  bool('events.item_pickup', '拾取物品（高频，采样）', false, '记录拾取；默认关闭，开启后按时间窗采样。', 'mod'),
  bool('events.mob_kill', '击杀生物', true, '记录玩家击杀生物（采样）。', 'mod'),
  bool('events.sleep', '睡觉', true, '记录上床睡觉。', 'mod'),
  bool('events.night_start', '入夜', true, '主世界进入夜晚时记录。', 'mod'),
  bool('events.dawn_start', '天亮', true, '主世界进入黎明时记录。', 'mod'),
  bool('events.new_day', '新的一天', true, '主世界天数递增时记录。', 'mod'),
  bool('events.block_place', '放置方块（高频，采样）', false, '记录放置方块；默认关闭，开启后按时间窗采样。', 'mod'),
  bool('events.block_break', '破坏方块（高频，采样）', false, '记录破坏方块；默认关闭，开启后按时间窗采样。', 'mod'),
];

/** Default dangerous command roots, kept in sync with CommandPolicy.DEFAULT_BLACKLIST in the mod. */
export const DEFAULT_COMMAND_BLACKLIST = [
  'stop', 'restart', 'ban', 'ban-ip', 'pardon', 'op', 'deop', 'kick', 'whitelist',
  'reload', 'save-off', 'datapack', 'function', 'advancement',
];

/** The single source of truth for player-facing setting names, defaults and explanations. */
export const CATALOG = [
  {
    id: 'connection', title: '连接与模型', subtitle: '连上游戏与模型', hint: '先把游戏和模型接上：游戏桥接、自己填 API 还是用 DSH 会话；这里有测试连接与独立宿主状态。',
    items: [
      text('modUrl', '游戏桥接地址', 'http://127.0.0.1:25585', '连接游戏内「StoryWeaver · AI 导演」服务的位置；默认本机。'),
      { key: 'token', surface: 'plugin', kind: 'secret', label: '连接口令', def: '', desc: '留空则自动读取游戏配置里的口令；只有你改过端口或口令时才需填写。' },
      enumOf('modelSource', '谁在思考 AI', 'dsh', [opt('dsh', 'DeepSeek Harness 会话（默认）'), opt('api', '自己填 API（OpenAI 兼容）')], '用 DSH 内置会话驱动 AI，还是填自己的 API Key 直连模型服务。选「自己填 API」后填好下面几项，再点「测试 AI 连接」。'),
      text('apiBaseUrl', 'API 地址（OpenAI 兼容）', 'https://api.deepseek.com/v1', '填写模型服务的接口地址，通常以 /v1 结尾。'),
      text('apiModel', 'API 模型名称', 'deepseek-chat', '服务商文档里的模型名，例如 deepseek-chat。'),
      { key: 'apiKey', surface: 'plugin', kind: 'secret', label: 'API Key（写后不回显）', def: '', desc: '自己填写的模型服务密钥；留空则不启用 API 模式。密钥只保存本机，不会回显在设置页或诊断里。' },
      int('apiTimeoutSeconds', 'API 请求超时（秒）', 60, 5, 300, '一次模型调用最多等多久；超时会以人话提示并跳过本轮。'),
      int('apiMaxSteps', '每轮唤醒最多问模型几次', 8, 1, 32, '一次唤醒里模型最多来回几次工具调用；到达上限就结束本轮。'),
      bool('host.autoStart', '进入世界时自动启动导演宿主', true, '进入世界后自动释放并启动导演宿主，不需要手动点。', 'mod'),
      int('host.port', '导演宿主端口', 25584, 1024, 65535, '导演宿主的本机端口，默认 25584，一般不用改。', 'mod'),
    ],
  },
  {
    id: 'role', title: '角色与风格', subtitle: '谁在陪你说话', hint: '选择 AI 以谁的口吻讲述、播报与写任务；切换后下一次开口就是新口吻。附带角色卡、试听与一键风格预设。',
    items: [
      enumOf('styleRole', '角色卡', 'firekeeper', ROLE_OPTIONS, '决定 AI 的性格、口吻与写作风格；默认防火女（按《黑暗之魂3》防火女的气质）。'),
      text('persona', '附加人格 / 偏好', '', '写一句你希望它记住的说话偏好（留空则只用角色卡）。'),
      bool('keepSpecialTags', '保留播报里的特殊标记（[DS] 前缀）', false, '默认会清洗掉调试标记并加上 [DS]；开启后原样播出（调试用）。'),
    ],
  },
  {
    id: 'voice', title: '何时开口', subtitle: '什么动静叫醒它、多久说一次', hint: '这里决定 AI 什么时候醒来、多久听一次游戏、玩家聊天怎么回应。',
    items: [
      bool('wakerEnabled', '允许 AI 被游戏事件唤醒', true, '关闭后 AI 不再自动醒来，也不会主动播报或写任务。'),
      multi('wakeTypes', '哪些动静会叫醒 AI', WAKE_OPTIONS.map((o) => o.value), WAKE_OPTIONS, '勾选会唤醒 AI 的事件类型。'),
      int('pollMs', '监听事件的间隔（毫秒）', 5000, 500, 60000, '数字越小反应越快，但请求也更频繁。'),
      int('minWakeIntervalMs', '最短唤醒间隔（毫秒）', 30000, 0, 3600000, '两次自动唤醒之间至少间隔这么久。'),
      int('dialogueMinIntervalSeconds', '对话最短间隔（秒）', 0, 0, 3600, '玩家连续说话时，AI 至少隔这么久才再回应（0=不限制）。'),
      int('newTaskCooldownSeconds', '新任务冷却（秒）', 120, 0, 86400, '两次自动写新章节之间至少间隔。'),
      int('maxNewTasksPerWake', '每次唤醒最多写几章', 2, 0, 20, '一次唤醒里 AI 最多新开几章。'),
      int('maxNewTasksPerHour', '每小时最多写几章', 6, 0, 60, '一小时内 AI 最多新开几章。'),
      enumOf('chat.responseMode', '玩家聊天回应方式', 'prefix', [opt('all', '每条都回'), opt('prefix', '只回带前缀的'), opt('off', '不回')], 'AI 在聊天栏里回应哪些玩家发言。', 'mod'),
      text('chat.triggerPrefix', '触发前缀', '!', '玩家在聊天里用这个前缀直接对 AI 说话（1-4 个字符）。', 'mod'),
      list('chat.ignoredPlayers', '忽略的玩家名', ['ClaudeBot'], '这些玩家的聊天不触发 AI（用逗号分隔）。', 'mod'),
    ],
  },
  {
    id: 'writing', title: '写作与奖励', subtitle: 'AI 能写什么、奖励给多大', hint: '作者原文永远只读；这里控制 AI 新写支线、向作者章追加节点与奖励尺度（含「理赔」档位）。',
    items: [
      bool('writeAiChapters', '允许 AI 自己写支线章节', true, '关闭后 AI 只能在作者章节下追加，不再开新章。'),
      bool('appendAuthorMain', '允许在作者主线章节追加节点', true, '关闭后不能在作者主线章节末尾追加可选子节点。'),
      bool('appendAuthorSide', '允许在作者支线章节追加节点', true, '关闭后不能在作者支线/教程章节末尾追加可选子节点。'),
      bool('appendRewardsEnabled', '追加节点可带小奖励', true, '关闭后 AI 追加的节点不能带奖励（仍可带完成条件）。'),
      enumOf('rewardRulePreset', '奖励尺度', 'standard', [opt('none', '不给奖励'), opt('standard', '标准'), opt('generous', '慷慨'), opt('strict', '严格'), opt('claim', '理赔')], '限制 AI 写任务时能给的奖励大小。'),
      enumOf('ftb.writePermission', 'AI 写任务书的权限', 'ai_only', [opt('off', '完全禁止'), opt('ai_only', '仅 AI 自己的章'), opt('all', '任何章（作者章仍不可改）')], 'AI 能写哪些任务章节。', 'mod'),
      int('rewards.maxPerQuest', '单个任务最多几个奖励', 8, 1, 32, '一个任务里奖励条目的上限。', 'mod'),
      int('rewards.maxItemCount', '物品奖励最多叠多少', 128, 1, 9999, '一次物品奖励的最大数量。', 'mod'),
      int('rewards.maxXp', '经验点奖励上限', 1000, 1, 100000, 'xp 奖励的上限。', 'mod'),
      int('rewards.maxXpLevels', '经验等级奖励上限', 50, 1, 10000, 'xp_levels 奖励的上限。', 'mod'),
      int('rewards.maxRandomBonus', '随机额外奖励上限', 16, 0, 9999, '物品奖励 random_bonus 的上限。', 'mod'),
      int('rewards.maxTotalItemCount', '单任务物品总量上限', 4096, 1, 100000, '一个任务全部物品奖励加起来（含随机额外）最多给多少个物品；默认 4096，防止堆量卡死。', 'mod'),
      enumOf('rewards.autoclaimDefault', '奖励默认自动领取', 'default', [opt('default', '按 FTB 默认'), opt('disabled', '关闭'), opt('enabled', '开启'), opt('no_toast', '开启（无提示）'), opt('invisible', '静默开启')], '没有单独设置时奖励是否自动领取。', 'mod'),
      list('rewards.itemWhitelist', '物品奖励白名单', [], '非空时只允许这些物品（ns:item 或 ns:*，逗号分隔）。', 'mod'),
      list('rewards.itemBlacklist', '物品奖励黑名单', ['minecraft:command_block', 'minecraft:barrier', 'minecraft:structure_block', 'minecraft:jigsaw', 'minecraft:bedrock'], '命中则拒绝（ns:item 或 ns:*，逗号分隔）。', 'mod'),
    ],
  },
  {
    id: 'commands', title: '指令模式', subtitle: '让 AI 用游戏指令帮你', hint: '默认关闭。开启后 AI 可以执行服务器指令；黑名单命中直接拒绝，白名单非空时只允许名单内指令；/execute ... run 按内层指令判断，任务与进度仍走任务书。',
    items: [
      bool('commands.enabled', '允许 AI 执行游戏指令', false, '开启后 AI 可以用「执行指令」工具运行服务器指令；默认关闭，关闭时调用会被直接拒绝。', 'mod'),
      list('commands.whitelist', '指令白名单（留空 = 不限制）', [], '非空时只有名单里的指令名可以执行（逗号分隔，如 weather, time, say）；黑名单优先。', 'mod'),
      list('commands.blacklist', '指令黑名单（直接拒绝）', DEFAULT_COMMAND_BLACKLIST, '命中黑名单的指令直接拒绝、不申请；删除条目时会要求确认。/execute ... run 按内层指令判断；ftbquests/ftbteams 永远禁止。', 'mod'),
    ],
  },
  {
    id: 'pack', title: '尊重整合包', subtitle: '不抢戏、不瞎编', hint: '让 AI 配合你的整合包，而不是把作者的任务书当草稿。',
    items: [
      bool('mapViewEnabled', '允许 AI 查看整合包任务地图', true, '关闭后 AI 不能翻任务书与章节列表，只能靠世界书与记忆，避免提前看全图。'),
      enumOf('loreStrictness', '考据严格度', 'standard', [opt('strict', '严格：只用已装模组与已解锁资料'), opt('standard', '标准'), opt('loose', '宽松：允许少量氛围发挥')], 'AI 写剧情与任务时对整合包设定有多谨慎。'),
    ],
  },
  {
    id: 'narration', title: '播报', subtitle: 'AI 怎么把话说出来', hint: '播报开关、语言、渠道与频率；超限时 AI 会安静下来等下一次唤醒。',
    items: [
      bool('settings.narration', 'AI 播报总开关', true, '关闭后 AI 不会在聊天栏或标题上说话。', 'mod'),
      enumOf('settings.language', '播报语言', 'zh_cn', [opt('zh_cn', '中文'), opt('en_us', 'English')], 'AI 播报与写任务使用的语言。', 'mod'),
      multi('settings.channels', '播报方式', ['chat', 'title'], [opt('chat', '聊天栏'), opt('title', '屏幕标题')], 'AI 可以用哪些方式把话说出来。', 'mod'),
      int('narration.cooldownSeconds', '两次播报最短间隔（秒）', 0, 0, 3600, '播报之间的冷却时间（0=不限制）。', 'mod'),
      int('narration.maxPerMinute', '每分钟最多几条播报', 0, 0, 100000, '每分钟播报次数上限（0=不限制）。', 'mod'),
      bool('events.chat', '收集玩家聊天', true, '记录聊天栏里的玩家发言，作为 AI 的上下文。', 'mod'),
    ],
  },
  {
    id: 'memory', title: '记忆神殿', subtitle: 'AI 记住什么、听哪些事件', hint: '经验库让 AI 记住你的偏好与踩过的坑；首次通读建世界书也在这一页；事件开关决定它平时「听得到」什么。',
    items: [
      bool('learningEnabled', '让 AI 从经历里总结经验', true, '开启后 AI 会把偏好、踩坑与套路记入经验库，下次唤醒时参考。'),
      int('learningMaxEntries', '经验库最多记多少条', 80, 1, 500, '超过上限时淘汰最不重要/最旧的条目。'),
      int('learningInjectLimit', '每次唤醒最多注入几条经验', 5, 0, 30, '每次唤醒时最多带上几条相关经验。'),
      bool('codexAutoBuild', '首次通读后自动建立世界书', true, '让 AI 读完作者任务书后自动整理世界书与剧情书（可重建）。'),
      ...EVENT_ITEMS,
      int('events.sampleMaxPerTypePerWindow', '同类事件采样上限（每条时间窗）', 30, 0, 10000, '高频事件在时间窗内每种最多记录几条。', 'mod'),
      int('events.sampleWindowSeconds', '采样时间窗（秒）', 60, 5, 3600, '高频事件采样的时间窗长度。', 'mod'),
    ],
  },
  {
    id: 'advanced', title: '高级与诊断', subtitle: '数据目录与排错', hint: '平时不用动；连不上游戏、看世界数据或导出诊断时再打开这里。',
    items: [
      text('runDir', '整合包运行目录', '', '游戏 run 目录（里面有 config/storyweaver-common.toml）；填了才能读写剧情书与做快照。'),
      int('qualityGateRetries', '质量门被拒后最多重写几次', 2, 0, 10, 'AI 写的章节不过质量门时，最多自动重写几次。'),
    ],
  },
];

/** Items for one surface ('plugin' | 'mod'), grouped by category. */
export function catalogFor(surface) {
  return CATALOG.map((c) => ({ ...c, items: c.items.filter((it) => it.surface === surface) }));
}

/** Flat default map for one surface. */
export function catalogDefaults(surface) {
  const out = {};
  for (const c of CATALOG) {
    for (const it of c.items) {
      if (it.surface === surface) out[it.key] = Array.isArray(it.def) ? [...it.def] : it.def;
    }
  }
  return out;
}

export function catalogItem(key) {
  for (const c of CATALOG) {
    for (const it of c.items) if (it.key === key) return it;
  }
  return null;
}
