// StoryWeaver in-process waker (ported from bridge/waker.mjs in R22).
// Polls the mod's /events feed and prompts the StoryWeaver agent preset session through an
// injected client ({createSession, selectModel, promptSession}) backed by DSH's
// sessionController + agentDefaultModel services. No cookie, no HTTP API to DSH.
// Keeps the R18/R19 hardening: epoch reset, 512 paging, quest dedupe, session rebuild +
// one retry, atomic state, min wake interval coalescing.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findRole, DEFAULT_ROLE } from './roles.js';

export const WAKE_TYPES = ['player_join', 'player_leave', 'player_death', 'advancement', 'quest_completed', 'player_message'];
export const MIN_WAKE_INTERVAL_MS = 30000;
export const MAX_QUEST_KEYS = 1000;
const PAGE_LIMIT = 512;
const MAX_PAGES = 40; // ponytail: 40 pages = ~20k events per tick; raise only if a tick ever starves the 512-event ring

const stamp = () => new Date().toISOString();
export function defaultLog(msg) { console.log(`[${stamp()}] [storyweaver-dsh] ${msg}`); }
export function defaultLogError(msg) { console.error(`[${stamp()}] [storyweaver-dsh] ${msg}`); }

export function defaultStateFile(env = process.env, home = os.homedir()) {
  const dshHome = env.DSH_HOME || path.join(home, '.dsh');
  return path.join(dshHome, 'storyweaver', 'waker-state.json');
}

export function loadState(file) {
  try {
    const s = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!s || typeof s !== 'object' || Array.isArray(s)) throw new Error('state is not an object');
    return {
      lastSeq: Number.isFinite(s.lastSeq) ? s.lastSeq : 0,
      sessionId: typeof s.sessionId === 'string' && s.sessionId ? s.sessionId : null,
      world: typeof s.world === 'string' && s.world ? s.world : null,
      wokenQuestKeys: Array.isArray(s.wokenQuestKeys) ? s.wokenQuestKeys.filter((k) => typeof k === 'string') : [],
      lastWakeMs: Number.isFinite(s.lastWakeMs) ? s.lastWakeMs : 0,
      lastDialogueMs: Number.isFinite(s.lastDialogueMs) ? s.lastDialogueMs : 0,
      autoFirstReadKey: typeof s.autoFirstReadKey === 'string' ? s.autoFirstReadKey : '',
    };
  } catch {
    return { lastSeq: 0, sessionId: null, world: null, wokenQuestKeys: [], lastWakeMs: 0, lastDialogueMs: 0, autoFirstReadKey: '' };
  }
}

export function saveState(file, state) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
  fs.renameSync(tmp, file);
}

async function fetchEvents(modUrl, token, since, limit) {
  const res = await fetch(modUrl + '/events?since=' + since + '&limit=' + limit, {
    headers: token ? { Authorization: 'Bearer ' + token } : {},
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error('mod /events HTTP ' + res.status);
  const data = await res.json();
  return Array.isArray(data.events) ? data.events : [];
}

async function fetchAllEvents(modUrl, token, since) {
  const all = [];
  let cursor = since || 0;
  for (let pages = 0; pages < MAX_PAGES; pages++) {
    const page = await fetchEvents(modUrl, token, cursor, PAGE_LIMIT);
    if (!page.length) break;
    all.push(...page);
    const last = page.reduce((m, e) => Math.max(m, Number(e.seq) || 0), cursor);
    if (page.length < PAGE_LIMIT || last <= cursor) break;
    cursor = last;
  }
  return all;
}

async function fetchState(modUrl, token) {
  try {
    const res = await fetch(modUrl + '/state', {
      headers: token ? { Authorization: 'Bearer ' + token } : {},
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return {};
    return await res.json();
  } catch {
    return {};
  }
}

export function buildPrompt(events, state = {}, policy = {}, learnings = '', codex = '', memory = '', recall = '') {
  const language = state.language || 'zh_cn';
  const channels = Array.isArray(state.channels) ? state.channels : ['chat', 'title'];
  const channelText = channels.length
    ? '当前启用的播报频道：' + channels.join(', ') + '。只能使用已启用的频道，未启用的 say/title 会被拒绝。'
    : '当前没有启用的播报频道（say/title 会被拒绝），只更新剧情书与任务书。';
  const extra = [];
  if (policy && policy.maxNewTasksPerWake != null) {
    extra.push(`本轮最多新建 ${policy.maxNewTasksPerWake} 个任务章节（新章冷却 ${policy.newTaskCooldownSeconds || 0}s，每小时上限 ${policy.maxNewTasksPerHour || 0}）。`);
  }
  const rewardText = {
    none: '本轮奖励规则：不发奖励，只写剧情与任务。',
    standard: '本轮奖励规则：标准奖励——普通任务给 8–24 个物品或 1–2 个关键物品，经验 50–150（或 2–4 级经验等级），短互动取下限、主线节点取上限。',
    generous: '本轮奖励规则：慷慨——16–48 个物品或 2–4 个关键物品，经验 120–400（或 4–10 级经验等级）；主线节点可再加一份 choice/loot 多选一或随机奖励。',
    strict: '本轮奖励规则：严格——只给恰好够用的少量奖励：2–6 个物品或 1 个关键物品，经验 10–40。',
    claim: '本轮奖励规则：理赔——顶格丰厚但守安全上限：按 storyweaver_get_state 返回的 rewardRules 当前上限尽量给满（每任务最多 32 份奖励、单份物品最多 128 个、单任务物品总量不超过 4096（含随机额外）、经验 100000、经验等级 10000、随机额外 16；若上限被调低则以 rewardRules 为准），可叠 choice/loot/random 与 item/xp/xp_levels；不碰物品黑名单、不选开发中/占位/未翻译物品、不给会让玩家卡死的巨大堆量，在安全上限内越离谱、越丰厚越好。',
  }[policy && policy.rewardRulePreset];
  if (rewardText) extra.push(rewardText);
  if (policy && policy.keepSpecialTags === false) {
    extra.push('播报（storyweaver_say / storyweaver_title）只需给纯文本正文，插件会自动整理并加「[DS] 」前缀；不要包含 [seq N]、<debug>、[[...]] 等特殊标签。');
  }
  if (policy && policy.learningEnabled === false) {
    extra.push('学习模式已关闭：不要调用 storyweaver_learn，本轮也不会注入经验库。');
  } else {
    extra.push('复盘与学习：在完成本轮回应前，依据校验错误、任务进度差、玩家消息（player_message）与剧情结果，用 storyweaver_learn 沉淀 0–2 条经验（kind: player_preference / world_fact / pitfall / pattern，附简短证据与置信度）；高影响或低置信条目会进入待审。');
  }
  // R41: role card + style/spoiler gate instructions.
  const role = findRole(policy && policy.styleRole) || findRole(DEFAULT_ROLE);
  const style = role.style || {};
  const roleLines = [
    '【角色卡（R41）】',
    `当前角色：${role.name}${role.source ? '（' + role.source + '）' : ''}。${role.description}`,
    role.persona ? '口吻与写作准则：' + role.persona : '（空角色：未预设口吻，请按「附加人格 / 偏好」与基本规则书写，不套角色外皮。）',
    '正例：' + role.positive.map((x) => '「' + x + '」').join(' '),
    '反例（禁止）：' + role.negative.map((x) => '「' + x + '」').join(' '),
  ];
  if (policy && typeof policy.persona === 'string' && policy.persona.trim()) {
    roleLines.push('玩家附加人格 / 偏好（优先遵守）：' + policy.persona.trim());
  }
  if (style.gate === false) {
    roleLines.push(`文风门：本角色不启用文风限制（单句建议 ≤ ${style.maxChars || 600} 字）；剧透门与语言严格仍生效。`);
  } else {
    roleLines.push(
      `文风门：say 单句 ≤ ${style.maxChars} 字、感叹号 ≤ ${style.maxExclamations}，禁止模板腔（如「作为AI」「在这个充满」「让我们一起」「命运的齿轮」等）与复述（同一句或与最近播报重复）；` +
      `每唤醒最多 say ${style.maxSayPerWake} 次、title ${style.maxTitlePerWake} 次（超出会被拒绝）；章节标题 ≤ ${style.maxChapterTitle} 字、任务标题 ≤ ${style.maxQuestTitle} 字、任务描述 ≤ ${style.maxQuestDescription} 字。无话可说时可保持沉默，不强制播报。`,
    );
  }
  roleLines.push('剧透门：不得在播报或任务文本中提及未解锁的世界书条目（名称/关键词）或前置未解锁的剧情书卷标题；违规播报会被拒并要求重写，违规章节会被质量门拒绝。');
  roleLines.push('播报下一步建议（R48 硬规则）：每次用 storyweaver_say 播报剧情或任务后，必须自然收尾并给出一条下一步任务建议——指向与玩家当前进度/已解锁内容相关的任务、目标或地点，绝不剧透未解锁内容；换个贴合角色口吻的说法，不要机械重复「下一步我建议你」之类的套话；本轮没有合适建议时用一句简短引导代替，不得编造未解锁任务。');
  roleLines.push('安全底线（所有角色，R51）：不要选开发中/占位/未翻译物品当奖励或任务物品——例如显示名像 item.xxx 的裸翻译键、无加成宝石（Errored gem with no bonus!）、空枪（GunId 为空）之类；只从 storyweaver_ftb_list_items 返回且名字正常的物品里挑；单任务的物品奖励总量不得超过 rewardRules.maxTotalItemCount（默认 4096，含随机额外），不要用巨大堆量卡死玩家；任务/进度仍走 FTB 工具，不要绕过。');
  // R42: player-facing scope switches.
  const policyScope = policy || {};
  const scopeLines = [
    '【写作范围与尊重整合包（R42）】',
    policyScope.writeAiChapters === false
      ? 'AI 自写支线章节：关闭（不得新建 AI 章节；只能向作者章节追加可选节点，或保持沉默）。'
      : 'AI 自写支线章节：开启。',
    policyScope.appendAuthorMain === false
      ? '作者主线章节追加节点：关闭（不得向作者主线章节 appendTo）。'
      : '作者主线章节追加节点：开启（只能 appendTo 追加可选子节点，不能改原文）。',
    policyScope.appendAuthorSide === false
      ? '作者支线/教程章节追加节点：关闭（不得向作者支线/教程章节 appendTo）。'
      : '作者支线/教程章节追加节点：开启。',
  ];
  if (policyScope.appendRewardsEnabled === false) scopeLines.push('追加节点不允许带 rewards（appendRewardsEnabled=false）。');
  if (policyScope.mapViewEnabled === false) {
    scopeLines.push('地图查看：关闭（mapViewEnabled=false）。不得调用 storyweaver_ftb_book / storyweaver_ftb_list_chapters / storyweaver_ftb_list_quests 翻任务地图；只用 storyweaver_codex_query、storyweaver_memory、storyweaver_get_state/ftb_get_progress 了解进度，必要时直接问玩家。');
  } else {
    scopeLines.push('地图查看：开启（可按需查看任务书地图）。');
  }
  scopeLines.push({
    strict: '考据严格度：严格——只使用整合包中已加载模组与已解锁的世界书/原文资料；不得编造未加载模组的机制、物品或设定，物品/实体只能引用 get_state.mod / ftb_list_items / ftb_list_entities 能查到的内容。',
    standard: '考据严格度：标准——以整合包世界书与已加载模组为准，允许少量不冲突的氛围补充。',
    loose: '考据严格度：宽松——可做氛围发挥，但不得与已解锁剧情/设定矛盾，不得剧透未解锁内容。',
  }[policyScope.loreStrictness] || '考据严格度：标准。');
  scopeLines.push('');
  // R49: command mode status (state.commands comes from the mod /state response).
  const commandLines = [];
  if (state && state.commands && typeof state.commands === 'object') {
    const cmds = state.commands;
    if (cmds.enabled === true) {
      commandLines.push('【指令模式（R49）】指令模式已开启：可以用 storyweaver_run_command 执行服务器指令（一次一条，直接传指令文本，如 "weather clear"）。黑名单命中会被直接拒绝、不会审批；白名单非空时只允许名单内指令（当前白名单：' + ((Array.isArray(cmds.whitelist) && cmds.whitelist.length) ? cmds.whitelist.join(', ') : '无限制') + '；当前黑名单：' + ((Array.isArray(cmds.blacklist) && cmds.blacklist.length) ? cmds.blacklist.join(', ') : '空') + '；ftbquests/ftbteams 永远禁止。/execute ... run 按内层指令判断。任务完成、进度与奖励仍必须走 storyweaver_ftb_* 工具，禁止用指令绕过任务书。');
    } else {
      commandLines.push('【指令模式（R49）】指令模式当前关闭（commands.enabled=false）：不要调用 storyweaver_run_command（会被直接拒绝）；任务与进度一律走 storyweaver_ftb_* 工具。');
    }
    commandLines.push('');
  }
  return [
    '【StoryWeaver 事件】',
    ...events.map((e) => '- [seq ' + e.seq + '] ' + e.type + ': ' + JSON.stringify(e.data)),
    '',
    ...(events.some((e) => e.type === 'first_read') ? ['【首次进入世界】先用 storyweaver_say 向玩家做一句简短欢迎（一两句，不要长文），然后开始第一次通读：调用 storyweaver_ftb_book 分页读完全部章节并建立世界书/剧情书；若玩家不想现在通读，可在管理面板跳过或之后重建。', ''] : []),
    ...((policy && policy.learningEnabled !== false) && learnings
      ? ['【经验库（按相关性注入，供参考；过时或错误的内容可用 storyweaver_learn 更新或停用）】', learnings, '']
      : (policy && policy.learningEnabled !== false ? ['【经验库】暂无活跃经验条目。', ''] : [])),
    ...(codex ? ['【世界书与剧情书（R37）】', codex, ''] : []),
    ...(memory ? [memory, ''] : []),
    ...(recall ? [recall, ''] : []),
    ...roleLines,
    ...scopeLines,
    ...commandLines,
    '',
    '检索注入（R39）：上方【检索注入（R39）】是世界书/剧情书与 AI 记忆按关键词+常驻+预算检索的结果（只含已解锁世界书条目与 active 记忆）；如需更多上下文可调用 storyweaver_recall（参数 query、limit、budget）。',
    '语言设置：' + language + '。严格语言校验：所有输出（storyweaver_say / storyweaver_title / 剧情书 / 任务文本）必须只用该语言书写；设为中文（zh_cn）时不得整段英文，设为英文（en_us）时不得出现中文字符（专有名词、玩家名、ID 可保留原文）；say/title 不符合语言设定会被拒绝并提示重写。' + channelText,
    '四层内容模型（R40）：任务书四层——作者主线/作者支线（origin=author，只读，禁止改写原节点）、AI 自写支线（origin=ai，可 overwrite=true 改写）、AI 追加节点（layer=ai_appended，用 appendTo 模式向已有章节追加可选子节点）。追加时只传 appendTo（目标章节 filename，可用 storyweaver_ftb_list_chapters 查）+ quests（不要传 filename/title/subtitle/overwrite/group 等章节级字段）；每个新节点必须带 dependencies 且至少一个为目标章节现有任务的 16-hex code（锚点），系统强制 optional=true、hideUntilDepsComplete=true，锚点对某队伍已完成或可见可开始时才允许；写前自动快照，diff 只增不改原文，可 storyweaver_snapshot_restore 回滚。',
    '你是 StoryWeaver 剧情主持人。先用 storyweaver_get_state（含 mods 已加载模组列表、dimensions、eventSwitches 与 rewardRules）和 storyweaver_get_events 看看当前世界和玩家（必要时 storyweaver_ftb_list_chapters / storyweaver_ftb_list_quests / storyweaver_ftb_get_progress 看任务书），再用 storyweaver_story_get 读当前剧情书并按预设维护 story.json（storyweaver_story_set_worldview / storyweaver_story_open_chapter / storyweaver_story_add_summary），然后为上面的事件续写剧情或派发任务；需要写任务章节时先看 storyweaver_ftb_guide（可写显式 rewards 与章节级时机字段；写前自动快照；只能写新建或 AI 归属章节，覆盖原章会被拒绝），写奖励时用 storyweaver_ftb_list_items 查现有奖励物品与模组物品（namespaces / rewardItems / q），引用模组实体/怪物用 storyweaver_ftb_list_entities（namespace / q / limit），再 storyweaver_ftb_write_chapter + storyweaver_ftb_reload；想归入任务线大章（chapter group，大章）时先看 storyweaver_ftb_list_chapters 的 groups，写章时传 group（已有大章 code）或 groupTitle（新建大章，仅追加不动原组）；需要时用 storyweaver_say / storyweaver_title 播报给玩家。记忆神殿（R38，记忆）用 storyweaver_memory 查看/写入/整理（短期事件缓冲可用 consolidate 整理成中期；长期记 character/place/faction/item/concept/rule/history/term/relation/fact/player_preference/pitfall/pattern）。只回一句简短总结，不要长文。',
    '事件列表可能包含新事件（dimension_change/craft/smelt/item_pickup/mob_kill/sleep/night_start/dawn_start/new_day/block_place/block_break 及高频事件汇总 event_summary）；只有上面实际出现的事件才需要回应。',
    '世界书与剧情书（R37）：首次进入新世界或任务书大改后，先用 storyweaver_ftb_book 分页读完全部章节（offset 从 0 起，每次用 limit=2（不要超过 3，太大易被工具输出上限截断/溢出），按 nextOffset 翻页直到 done=true；不要尝试用 cua、bash 或文件工具读取溢出文件），通读后自动判断主线卷 / 支线卷 / 教程（storybook.mainline/sideline/tutorial：code 为章节 code，keyNodes 为关键任务 code），并把重要人物/地点/势力/物品/概念/规则/历史/术语提取为世界书条目（worldbook.entries：name/type/keys/text/sources/spoiler.requires/constant/priority），调用 storyweaver_codex_write 增量保存（可分批；replace=true 全量重建）。世界书正文只能从原文提取，不得编造设定；spoiler.requires 填解锁后才可公开的节点 code。之后需要设定或剧情提示时用 storyweaver_codex_query（query 关键词或 keys）。未解锁内容只用于规划，不得向玩家或任务文本剧透。每读完一页就在 storyweaver_codex_write 里传 readNextOffset=下一页 nextOffset（读到 done=true 时传 0），若本轮没能读完，下一轮会提示你从该 offset 继续。',
    'player_message 是玩家直接对你说话（聊天前缀开头或 /storyweaver ask），优先回应。若 storyweaver_say / storyweaver_title 返回 narration rate limited，不要重试，等下一条事件再播报。',
    '质量门：storyweaver_ftb_write_chapter 写入前会先做统一校验（任务非空、奖励合规、依赖与字段合法、无重复、文案不过长）；若返回「quality gate rejected」，严格按列出的 path 逐条修正后再调一次（每轮重试次数有限，用尽则停止写入并等下一轮唤醒）；通过后才会自动快照并真正写入。',
    '工作顺序（提纲→自检→生成→复盘）：先读状态/任务图/进度/剧情/经验库，再列要点与检查表（非空任务、奖励类型与上限、依赖合法且不嵌合循环、文案别过长、不重复），生成后按质量门自检，写入并 reload，播报后复盘。',
    ...extra,
  ].join('\n');
}

export function questKey(event) {
  const d = event?.data || {};
  const players = Array.isArray(d.players) ? d.players : (d.player ? [d.player] : []);
  return String(d.code || '') + '|' + [...new Set(players.map(String))].sort().join(',');
}

// Keep the state coherent with a (possibly restarted) game server:
// - world change -> new world: reset seq, drop the old session, clear quest dedupe keys
// - latestSeq < lastSeq -> EventStore seq restarted (game restart): reset seq + clear quest keys
export function syncEpoch(state, stateInfo, { logChanges = true, log: emit = defaultLog } = {}) {
  const notes = [];
  if (!Array.isArray(state.wokenQuestKeys)) state.wokenQuestKeys = [];
  const world = stateInfo && typeof stateInfo.world === 'string' && stateInfo.world ? stateInfo.world : null;
  if (world && state.world && state.world !== world) {
    notes.push(`world changed (${state.world} -> ${world}): resetting lastSeq, session and quest keys`);
    state.world = world;
    state.lastSeq = 0;
    state.sessionId = null;
    state.wokenQuestKeys = [];
  } else if (world && !state.world) {
    state.world = world;
  }
  const latestSeq = Number.isFinite(stateInfo?.latestSeq) ? stateInfo.latestSeq : null;
  if (latestSeq !== null && latestSeq < (state.lastSeq || 0)) {
    notes.push(`seq epoch reset (latestSeq ${latestSeq} < lastSeq ${state.lastSeq})`);
    state.lastSeq = 0;
    state.wokenQuestKeys = [];
  }
  if (logChanges) for (const n of notes) emit(n);
  return notes;
}

/**
 * One poll tick. opts.client: { createSession({cwd, agentPreset}) -> sessionId,
 * selectModel(sessionId) -> void, promptSession(sessionId, text) -> void }.
 */
export async function wakeOnce(opts) {
  const { state, modUrl, token, client } = opts;
  const wakeTypes = opts.wakeTypes ?? WAKE_TYPES;
  const quiet = opts.log === false;
  const emit = typeof opts.log === 'function' ? opts.log : defaultLog;
  const sayLog = (m) => { if (!quiet) emit(m); };
  const stateInfo = await fetchState(modUrl, token);
  const notes = syncEpoch(state, stateInfo, { logChanges: !quiet, log: emit });
  const events = await fetchAllEvents(modUrl, token, state.lastSeq || 0);
  const latest = events.reduce((m, e) => Math.max(m, e.seq || 0), state.lastSeq || 0);
  const seen = new Set(state.wokenQuestKeys || []);
  const hits = [];
  for (const e of events) {
    if (!wakeTypes.includes(e.type)) continue;
    if (e.type === 'quest_completed') {
      const k = questKey(e);
      if (seen.has(k)) {
        sayLog('ignored duplicate quest_completed: ' + k);
        continue;
      }
      seen.add(k); // also collapse duplicates inside the same batch
    }
    hits.push(e);
  }
  let firstRead = null;
  if (!hits.length && typeof opts.firstReadProvider === 'function') {
    try {
      firstRead = await opts.firstReadProvider(stateInfo, state);
      if (firstRead && firstRead.event) hits.push(firstRead.event);
    } catch (e) { sayLog('first read provider failed: ' + (e?.message ?? e)); }
  }
  if (!hits.length) { state.lastSeq = latest; return { woke: false, events: [], notes }; }
  const now = opts.now ?? Date.now();
  const hasDialogue = hits.some((e) => e.type === 'player_message');
  const dialogueMs = opts.dialogueMinIntervalMs ?? 0;
  if (hasDialogue && dialogueMs > 0 && state.lastDialogueMs && now - state.lastDialogueMs < dialogueMs) {
    sayLog(`deferring ${hits.length} event(s): dialogue min interval ${dialogueMs}ms (last dialogue ${now - state.lastDialogueMs}ms ago)`);
    return { woke: false, deferred: true, events: hits, notes };
  }
  const minInterval = opts.minWakeIntervalMs ?? MIN_WAKE_INTERVAL_MS;
  if (minInterval > 0 && state.lastWakeMs && now - state.lastWakeMs < minInterval) {
    sayLog(`deferring ${hits.length} event(s): min wake interval ${minInterval}ms (last wake ${now - state.lastWakeMs}ms ago)`);
    return { woke: false, deferred: true, events: hits, notes };
  }
  // A wake epoch must be visible to tools while the prompt is still executing:
  // API mode runs tools synchronously before wakeOnce returns, so waiting to
  // save lastWakeMs at the end would leave per-wake style limits on the old epoch.
  state.lastWakeMs = now;
  if (typeof opts.persistState === 'function') {
    try { opts.persistState(state); } catch (e) { sayLog('state persist failed: ' + (e?.message ?? e)); }
  }
  let learningsText = '';
  if (typeof opts.learningProvider === 'function') {
    try {
      learningsText = (await opts.learningProvider(stateInfo, hits)) || '';
    } catch (e) {
      sayLog('learning provider failed: ' + (e?.message ?? e));
      learningsText = '';
    }
  }
  let codexText = '';
  if (typeof opts.codexProvider === 'function') {
    try {
      codexText = (await opts.codexProvider(stateInfo, hits)) || '';
    } catch (e) {
      sayLog('codex provider failed: ' + (e?.message ?? e));
      codexText = '';
    }
  }
  let memoryText = '';
  if (typeof opts.memoryProvider === 'function') {
    try {
      memoryText = (await opts.memoryProvider(stateInfo, hits)) || '';
    } catch (e) {
      sayLog('memory provider failed: ' + (e?.message ?? e));
      memoryText = '';
    }
  }
  let recallText = '';
  if (typeof opts.recallProvider === 'function') {
    try {
      recallText = (await opts.recallProvider(stateInfo, hits)) || '';
    } catch (e) {
      sayLog('recall provider failed: ' + (e?.message ?? e));
      recallText = '';
    }
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      if (!state.sessionId) {
        state.sessionId = await client.createSession({ cwd: opts.cwd, agentPreset: opts.preset || 'storyweaver' });
        if (!state.sessionId) throw new Error('client.createSession returned no session id');
        await client.selectModel(state.sessionId);
      }
      await client.promptSession(state.sessionId, buildPrompt(hits, stateInfo, opts.policy || {}, learningsText, codexText, memoryText, recallText));
      break;
    } catch (e) {
      state.sessionId = null;
      if (attempt === 0) {
        sayLog('prompt failed (' + (e?.message ?? e) + '); recreating session and retrying once');
        continue;
      }
      throw e;
    }
  }
  state.lastSeq = latest;
  if (firstRead && firstRead.key) state.autoFirstReadKey = firstRead.key;
  state.lastWakeMs = now;
  if (hasDialogue) state.lastDialogueMs = now;
  for (const e of hits) {
    if (e.type !== 'quest_completed') continue;
    const k = questKey(e);
    if (!state.wokenQuestKeys.includes(k)) state.wokenQuestKeys.push(k);
  }
  if (state.wokenQuestKeys.length > MAX_QUEST_KEYS) state.wokenQuestKeys = state.wokenQuestKeys.slice(-MAX_QUEST_KEYS);
  return { woke: true, events: hits, sessionId: state.sessionId, notes };
}

/**
 * In-process loop: each tick re-reads the plugin config (so edits apply live), polls when
 * wakerEnabled, then schedules the next tick after pollMs. Returns a stop function.
 * opts.getConfig() -> { modUrl, token, wakerEnabled, wakeTypes, pollMs, minWakeIntervalMs }
 */
export function startWakerLoop(opts) {
  const { stateFile, client, getConfig, cwd, preset } = opts;
  const emit = opts.log || defaultLog;
  const emitErr = opts.logError || defaultLogError;
  let state = loadState(stateFile);
  let stopped = false;
  let timer = null;
  let busy = false;
  const tick = async () => {
    if (stopped) return;
    let delay = 5000;
    try {
      const cfg = getConfig();
      delay = Math.max(500, Number(cfg.pollMs) || 5000);
      if (cfg.wakerEnabled) {
        state = loadState(stateFile); // re-read: manage actions (codex_rebuild, reset) edit the state file externally
        const tickClient = typeof opts.resolveClient === 'function' ? opts.resolveClient(cfg) : client;
        const r = await wakeOnce({
          state,
          modUrl: cfg.modUrl,
          token: cfg.token,
          client: tickClient,
          persistState: (s) => saveState(stateFile, s),
          wakeTypes: cfg.wakeTypes,
          minWakeIntervalMs: cfg.minWakeIntervalMs,
          dialogueMinIntervalMs: Math.max(0, Number(cfg.dialogueMinIntervalSeconds) || 0) * 1000,
          policy: {
            styleRole: cfg.styleRole,
            persona: cfg.persona,
            rewardRulePreset: cfg.rewardRulePreset,
            maxNewTasksPerWake: cfg.maxNewTasksPerWake,
            newTaskCooldownSeconds: cfg.newTaskCooldownSeconds,
            maxNewTasksPerHour: cfg.maxNewTasksPerHour,
            keepSpecialTags: cfg.keepSpecialTags,
            learningEnabled: cfg.learningEnabled,
            writeAiChapters: cfg.writeAiChapters,
            appendAuthorMain: cfg.appendAuthorMain,
            appendAuthorSide: cfg.appendAuthorSide,
            mapViewEnabled: cfg.mapViewEnabled,
            loreStrictness: cfg.loreStrictness,
            appendRewardsEnabled: cfg.appendRewardsEnabled,
          },
          firstReadProvider: opts.firstReadProvider,
          cwd,
          preset,
          learningProvider: opts.learningProvider,
          codexProvider: opts.codexProvider,
          memoryProvider: opts.memoryProvider,
          recallProvider: opts.recallProvider,
          log: emit,
        });
        saveState(stateFile, state);
        if (typeof opts.onResult === 'function') {
          try { opts.onResult(r); } catch { /* metrics must never break the loop */ }
        }
        if (r.woke) emit(`woke session ${r.sessionId} for ${r.events.map((e) => e.type).join(', ')} (lastSeq=${state.lastSeq})`);
      }
    } catch (e) {
      emitErr('tick failed: ' + (e?.message ?? e));
      if (typeof opts.onResult === 'function') {
        try { opts.onResult({ error: e }); } catch { /* ignore */ }
      }
      try { saveState(stateFile, state); } catch (se) { emitErr('state save failed: ' + (se?.message ?? se)); }
    }
    busy = false;
    if (!stopped) timer = setTimeout(tick, delay);
  };
  busy = true;
  tick();
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    timer = null;
  };
}
