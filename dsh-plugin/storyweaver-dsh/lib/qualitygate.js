// R29 quality gate: plugin-side pre-flight validation for storyweaver_ftb_write_chapter.
// Mirrors the rules the mod's writeChapter enforces that do not need the game registry;
// registry item checks, whole-graph cycle detection and duplicate-title audit stay on the mod.

const CHAPTER_FILENAME = /^[A-Za-z0-9_-]{1,64}$/;
const QKEY = /^[A-Za-z0-9_-]{1,32}$/;
const ITEM_ID = /^[a-z0-9_.-]+:[a-z0-9_/.-]+$/;
const HEX16 = /^[0-9A-Fa-f]{16}$/;
const AUTOCLAIM = ['default', 'disabled', 'enabled', 'no_toast', 'invisible'];
const SUPPORTED_REWARDS = ['item', 'xp', 'xp_levels', 'choice', 'loot', 'random', 'all_table', 'toast', 'advancement'];
const DISABLED_REWARD_TYPES = ['command', 'custom', 'stage'];
const DEPENDENCY_REQUIREMENTS = ['all_completed', 'one_completed', 'all_started', 'one_started'];
const PROGRESSION_MODES = ['default', 'linear', 'flexible'];
// R51: development/placeholder item guard (all roles). Display-name-level checks (raw translation keys like
// "item.apotheosis.gem", empty-data weapons like tacz guns with GunId empty) run on the mod side; this is the
// plugin-side id heuristic mirroring the mod's ItemCatalog.
const SUSPICIOUS_TOKENS = new Set(['test', 'tests', 'testing', 'debug', 'dev', 'development', 'dummy', 'placeholder', 'example', 'demo',
  'sample', 'unused', 'todo', 'tbd', 'nbt', 'undefined', 'null', 'lorem', 'ipsum', 'missing', 'missingno', 'fake', 'wip',
  'draft', 'temp', 'temporary', 'unfinished', 'internal', 'generated']);
function isLegitTemplate(path) {
  return path.includes('smithing_template') || path.includes('upgrade_template') || path.includes('expansion_template') || path.includes('golem_template');
}
export function isSuspiciousItemId(id) {
  if (typeof id !== 'string' || !id.trim()) return true;
  const lower = id.trim().toLowerCase();
  const colon = lower.indexOf(':');
  const ns = colon >= 0 ? lower.slice(0, colon) : '';
  const path = colon >= 0 ? lower.slice(colon + 1) : lower;
  for (const part of [ns, path]) {
    for (const tok of part.split(/[^a-z0-9]+/)) {
      if (tok && SUSPICIOUS_TOKENS.has(tok)) return true;
    }
  }
  for (const tok of path.split(/[^a-z0-9]+/)) {
    if (tok === 'template' && !isLegitTemplate(path)) return true;
  }
  return false;
}

export const DEFAULT_RULES = {
  maxPerQuest: 8,
  maxItemCount: 128,
  maxXp: 1000,
  maxXpLevels: 50,
  maxRandomBonus: 16,
  maxTotalItemCount: 4096,
  autoclaimDefault: 'default',
  itemWhitelist: [],
  itemBlacklist: ['minecraft:command_block', 'minecraft:barrier', 'minecraft:structure_block', 'minecraft:jigsaw', 'minecraft:bedrock'],
};

function isObj(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function nonEmptyString(v) {
  return typeof v === 'string' && v.trim().length > 0;
}

function matchesRule(rule, id) {
  if (rule.endsWith(':*')) return id.startsWith(rule.slice(0, -1));
  return rule === id;
}

function checkItemId(id, rules, path, issues) {
  if (!nonEmptyString(id)) {
    issues.push({ path, reason: 'item id is required' });
    return;
  }
  if (!ITEM_ID.test(id) || id.length > 64) {
    issues.push({ path, reason: `invalid item id: ${id}` });
    return;
  }
  if (isSuspiciousItemId(id)) {
    issues.push({ path, reason: `reward item looks like a development/placeholder item: ${id}` });
    return;
  }
  if ((rules.itemBlacklist || []).some((r) => matchesRule(String(r), id))) {
    issues.push({ path, reason: `reward item is blacklisted: ${id}` });
  } else if ((rules.itemWhitelist || []).length && !(rules.itemWhitelist || []).some((r) => matchesRule(String(r), id))) {
    issues.push({ path, reason: `reward item is not in rewards.itemWhitelist: ${id}` });
  }
}

function checkBoolField(o, name, path, issues) {
  if (o[name] !== undefined && typeof o[name] !== 'boolean') issues.push({ path: `${path}.${name}`, reason: `${name} must be a boolean` });
}

function checkInt(value, path, min, max, issues, what) {
  if (!Number.isInteger(value) || value < min || value > max) {
    issues.push({ path, reason: `${what} must be an integer ${min}-${max} (got ${JSON.stringify(value)})` });
    return false;
  }
  return true;
}

function validateReward(r, p, rules, issues) {
  if (!isObj(r)) { issues.push({ path: p, reason: 'reward must be an object' }); return; }
  const type = r.type;
  if (typeof type !== 'string' || !type) {
    issues.push({ path: `${p}.type`, reason: 'reward type is required' });
    return;
  }
  if (DISABLED_REWARD_TYPES.includes(type)) {
    issues.push({ path: `${p}.type`, reason: `reward type '${type}' is not supported by StoryWeaver (command/custom/stage rewards are disabled)` });
    return;
  }
  if (!SUPPORTED_REWARDS.includes(type)) {
    issues.push({ path: `${p}.type`, reason: `unsupported reward type: ${type} (supported: ${SUPPORTED_REWARDS.join(', ')})` });
    return;
  }
  if (r.autoclaim !== undefined && !AUTOCLAIM.includes(r.autoclaim)) {
    issues.push({ path: `${p}.autoclaim`, reason: `autoclaim must be one of: ${AUTOCLAIM.join(', ')}` });
  }
  for (const b of ['teamReward', 'excludeFromClaimAll', 'ignoreRewardBlocking']) checkBoolField(r, b, p, issues);
  const maxCount = rules.maxItemCount ?? DEFAULT_RULES.maxItemCount;
  const maxRandom = rules.maxRandomBonus ?? DEFAULT_RULES.maxRandomBonus;
  if (type === 'item') {
    checkItemId(r.item, rules, `${p}.item`, issues);
    if (r.count !== undefined && !checkInt(r.count, `${p}.count`, 1, maxCount, issues, 'item reward count')) return;
    if (r.randomBonus !== undefined && !checkInt(r.randomBonus, `${p}.randomBonus`, 0, maxRandom, issues, 'randomBonus')) return;
    if (r.onlyOne !== undefined && typeof r.onlyOne !== 'boolean') issues.push({ path: `${p}.onlyOne`, reason: 'onlyOne must be a boolean' });
    return;
  }
  if (type === 'xp') {
    checkInt(r.xp, `${p}.xp`, 1, rules.maxXp ?? DEFAULT_RULES.maxXp, issues, 'xp');
    return;
  }
  if (type === 'xp_levels') {
    checkInt(r.xpLevels, `${p}.xpLevels`, 1, rules.maxXpLevels ?? DEFAULT_RULES.maxXpLevels, issues, 'xpLevels');
    return;
  }
  if (type === 'choice' || type === 'loot' || type === 'random' || type === 'all_table') {
    const hasTable = r.tableId !== undefined;
    const hasItems = Array.isArray(r.items);
    if (!hasTable && !hasItems) {
      issues.push({ path: p, reason: `${type} reward needs items[] or a 16-hex tableId` });
      return;
    }
    if (hasTable && (typeof r.tableId !== 'string' || !HEX16.test(r.tableId))) {
      issues.push({ path: `${p}.tableId`, reason: 'tableId must be a 16-hex quest table code' });
    }
    if (hasItems) {
      if (r.items.length < 1 || r.items.length > 32) issues.push({ path: `${p}.items`, reason: 'items must contain 1-32 entries' });
      r.items.slice(0, 32).forEach((it, k) => {
        const ip = `${p}.items[${k}]`;
        if (!isObj(it)) { issues.push({ path: ip, reason: 'item entry must be an object' }); return; }
        checkItemId(it.item, rules, `${ip}.item`, issues);
        if (it.count !== undefined) checkInt(it.count, `${ip}.count`, 1, maxCount, issues, 'item count');
        if (it.weight !== undefined && (typeof it.weight !== 'number' || !(it.weight > 0) || it.weight > 1000)) {
          issues.push({ path: `${ip}.weight`, reason: 'weight must be a number 0 < w <= 1000' });
        }
      });
    }
    return;
  }
  if (type === 'toast') {
    if (!nonEmptyString(r.description)) issues.push({ path: `${p}.description`, reason: 'toast reward needs a non-empty description' });
    else if (r.description.length > 200) issues.push({ path: `${p}.description`, reason: 'description must be <= 200 chars' });
    return;
  }
  if (type === 'advancement') {
    if (!nonEmptyString(r.advancement) || !ITEM_ID.test(r.advancement)) issues.push({ path: `${p}.advancement`, reason: 'advancement must be a resource id like minecraft:story/root' });
    if (r.criterion !== undefined && (typeof r.criterion !== 'string' || r.criterion.length > 100)) issues.push({ path: `${p}.criterion`, reason: 'criterion must be a string <= 100 chars' });
  }
}

function rewardItemTotal(r) {
  if (!isObj(r)) return 0;
  if (r.type === 'item') {
    return (Number.isInteger(r.count) ? r.count : 1) + (Number.isInteger(r.randomBonus) ? r.randomBonus : 0);
  }
  if (['choice', 'loot', 'random', 'all_table'].includes(r.type) && Array.isArray(r.items)) {
    return r.items.reduce((sum, it) => sum + (isObj(it) && Number.isInteger(it.count) ? it.count : 1), 0);
  }
  return 0;
}

export function validateChapter(chapter, rulesInput = {}) {
  const rules = { ...DEFAULT_RULES, ...(rulesInput || {}) };
  const issues = [];
  if (!isObj(chapter)) return { ok: false, issues: [{ path: '', reason: 'chapter must be an object' }] };

  const appendToRaw = chapter.appendTo;
  const isAppend = appendToRaw !== undefined && appendToRaw !== null && String(appendToRaw).trim() !== '';
  const APPEND_FORBIDDEN_CHAPTER_FIELDS = ['filename', 'title', 'subtitle', 'overwrite', 'confirmOverwriteOriginal', 'group', 'groupTitle', 'questLinks', 'alwaysInvisible', 'chapterProgressionMode', 'defaultQuestShape', 'defaultQuestSize', 'defaultHideDependencyLines', 'hideQuestDetailsUntilStartable', 'hideQuestUntilDepsVisible', 'hideQuestUntilDepsComplete', 'defaultRepeatableQuest', 'requireSequentialTasks'];
  if (isAppend) {
    if (typeof appendToRaw !== 'string' || !CHAPTER_FILENAME.test(String(appendToRaw).trim())) issues.push({ path: 'appendTo', reason: 'appendTo must be an existing chapter filename matching [A-Za-z0-9_-]{1,64}' });
    for (const f of APPEND_FORBIDDEN_CHAPTER_FIELDS) {
      if (chapter[f] !== undefined) issues.push({ path: f, reason: 'append mode only adds optional nodes to an existing chapter: ' + f + ' is not allowed with appendTo' });
    }
  } else {
  if (typeof chapter.filename !== 'string' || !CHAPTER_FILENAME.test(chapter.filename)) {
    issues.push({ path: 'filename', reason: 'filename must match [A-Za-z0-9_-]{1,64}' });
  }
  if (!nonEmptyString(chapter.title)) issues.push({ path: 'title', reason: 'title is required' });
  else if (chapter.title.length > 200) issues.push({ path: 'title', reason: 'title must be <= 200 chars' });
  if (chapter.subtitle !== undefined && (typeof chapter.subtitle !== 'string' || chapter.subtitle.length > 200)) {
    issues.push({ path: 'subtitle', reason: 'subtitle must be a string <= 200 chars' });
  }
  for (const b of ['alwaysInvisible', 'defaultHideDependencyLines', 'hideQuestDetailsUntilStartable', 'hideQuestUntilDepsVisible', 'hideQuestUntilDepsComplete', 'defaultRepeatableQuest', 'requireSequentialTasks']) {
    checkBoolField(chapter, b, '', issues);
  }
  if (chapter.chapterProgressionMode !== undefined && !PROGRESSION_MODES.includes(chapter.chapterProgressionMode)) {
    issues.push({ path: 'chapterProgressionMode', reason: `chapterProgressionMode must be one of: ${PROGRESSION_MODES.join(', ')}` });
  }
  if (chapter.defaultQuestSize !== undefined && (typeof chapter.defaultQuestSize !== 'number' || !(chapter.defaultQuestSize > 0) || chapter.defaultQuestSize > 32)) {
    issues.push({ path: 'defaultQuestSize', reason: 'defaultQuestSize must be a number 0 < size <= 32' });
  }
  if (chapter.defaultQuestShape !== undefined && (!nonEmptyString(chapter.defaultQuestShape) || chapter.defaultQuestShape.length > 32)) {
    issues.push({ path: 'defaultQuestShape', reason: 'defaultQuestShape must be a non-empty string <= 32 chars' });
  }
  const hasGroup = chapter.group !== undefined && chapter.group !== null && String(chapter.group).trim() !== '';
  const hasGroupTitle = chapter.groupTitle !== undefined && chapter.groupTitle !== null && String(chapter.groupTitle).trim() !== '';
  if (hasGroup && (typeof chapter.group !== 'string' || !/^[0-9A-Fa-f]{16}$/.test(chapter.group.trim()))) {
    issues.push({ path: 'group', reason: 'group must be a 16-hex chapter group code' });
  }
  if (hasGroupTitle && (typeof chapter.groupTitle !== 'string' || chapter.groupTitle.trim().length < 1 || chapter.groupTitle.trim().length > 200)) {
    issues.push({ path: 'groupTitle', reason: 'groupTitle must be 1-200 chars' });
  }
  if (hasGroup && hasGroupTitle) {
    issues.push({ path: 'group', reason: 'group and groupTitle are mutually exclusive' });
  }
  }

  if (!Array.isArray(chapter.quests) || chapter.quests.length < 1) {
    issues.push({ path: 'quests', reason: 'quests must contain at least 1 quest' });
    return { ok: false, issues };
  }
  if (chapter.quests.length > 100) issues.push({ path: 'quests', reason: 'quests must contain at most 100 quests' });

  const batchKeys = new Set();
  const titles = new Map();
  chapter.quests.slice(0, 100).forEach((q, i) => {
    const p = `quests[${i}]`;
    if (!isObj(q)) { issues.push({ path: p, reason: 'quest must be an object' }); return; }
    if (q.key !== undefined) {
      if (typeof q.key !== 'string' || !QKEY.test(q.key)) issues.push({ path: `${p}.key`, reason: 'key must match [A-Za-z0-9_-]{1,32}' });
      else if (batchKeys.has(q.key)) issues.push({ path: `${p}.key`, reason: `duplicate quest key in this chapter: ${q.key}` });
      else batchKeys.add(q.key);
    }
  });
  chapter.quests.slice(0, 100).forEach((q, i) => {
    const p = `quests[${i}]`;
    if (!isObj(q)) return;
    if (isAppend) {
      if (q.code !== undefined || q.id !== undefined) issues.push({ path: p, reason: 'append mode only adds new nodes: code/id cannot be set' });
      if (q.optional !== undefined && q.optional !== true) issues.push({ path: `${p}.optional`, reason: 'appended nodes must be optional=true (optional=false is not allowed)' });
      if (q.hideUntilDepsComplete === false) issues.push({ path: `${p}.hideUntilDepsComplete`, reason: 'appended nodes are always hidden until dependencies complete (false is not allowed)' });
      if (!Array.isArray(q.dependencies) || q.dependencies.length < 1) {
        issues.push({ path: `${p}.dependencies`, reason: 'appended nodes must depend on at least one existing quest code (anchor) of the target chapter' });
      } else if (!q.dependencies.some((d) => typeof d === 'string' && /^[0-9A-Fa-f]{16}$/.test(d))) {
        issues.push({ path: `${p}.dependencies`, reason: 'appended nodes need at least one 16-hex anchor quest code from the target chapter' });
      }
    }
    if (!nonEmptyString(q.title)) issues.push({ path: `${p}.title`, reason: 'quest title is required' });
    else if (q.title.length > 200) issues.push({ path: `${p}.title`, reason: 'quest title must be <= 200 chars' });
    if (nonEmptyString(q.title)) {
      if (titles.has(q.title)) issues.push({ path: `${p}.title`, reason: `duplicate quest title in chapter: ${q.title} (also at quests[${titles.get(q.title)}])` });
      else titles.set(q.title, i);
    }
    if (q.subtitle !== undefined && (typeof q.subtitle !== 'string' || q.subtitle.length > 200)) issues.push({ path: `${p}.subtitle`, reason: 'subtitle must be a string <= 200 chars' });
    if (q.description !== undefined) {
      const d = q.description;
      if (typeof d === 'string') {
        if (!nonEmptyString(d) || d.length > 4000) issues.push({ path: `${p}.description`, reason: 'description string must be 1-4000 chars' });
      } else if (Array.isArray(d)) {
        if (d.length > 50) issues.push({ path: `${p}.description`, reason: 'description array must have <= 50 lines' });
        d.forEach((line, k) => {
          if (typeof line !== 'string' || line.length > 200) issues.push({ path: `${p}.description[${k}]`, reason: 'description line must be a string <= 200 chars' });
        });
      } else issues.push({ path: `${p}.description`, reason: 'description must be a string or an array of strings' });
    }
    for (const n of ['x', 'y']) {
      if (q[n] !== undefined && (typeof q[n] !== 'number' || !Number.isFinite(q[n]))) issues.push({ path: `${p}.${n}`, reason: `${n} must be a finite number` });
    }
    if (q.size !== undefined && (typeof q.size !== 'number' || !(q.size > 0) || q.size > 32)) issues.push({ path: `${p}.size`, reason: 'size must be a number 0 < size <= 32' });
    if (q.shape !== undefined && (!nonEmptyString(q.shape) || q.shape.length > 32)) issues.push({ path: `${p}.shape`, reason: 'shape must be a non-empty string <= 32 chars' });
    for (const b of ['optional', 'canRepeat', 'requireSequentialTasks', 'hideDetailsUntilStartable', 'hideTextUntilComplete', 'hideUntilDepsComplete', 'hideUntilDepsVisible', 'hideDependencyLines', 'hideDependentLines', 'ignoreRewardBlocking', 'invisibleUntilCompleted']) {
      checkBoolField(q, b, p, issues);
    }
    if (q.progressionMode !== undefined && !PROGRESSION_MODES.includes(q.progressionMode)) issues.push({ path: `${p}.progressionMode`, reason: `progressionMode must be one of: ${PROGRESSION_MODES.join(', ')}` });
    if (q.dependencyRequirement !== undefined && !DEPENDENCY_REQUIREMENTS.includes(q.dependencyRequirement)) issues.push({ path: `${p}.dependencyRequirement`, reason: `dependencyRequirement must be one of: ${DEPENDENCY_REQUIREMENTS.join(', ')}` });
    if (q.minRequiredDependencies !== undefined && !checkInt(q.minRequiredDependencies, `${p}.minRequiredDependencies`, 0, 1000, issues, 'minRequiredDependencies')) { /* reported */ }
    if (q.maxCompletableDeps !== undefined && !checkInt(q.maxCompletableDeps, `${p}.maxCompletableDeps`, 0, 10000, issues, 'maxCompletableDeps')) { /* reported */ }
    if (q.repeatCooldown !== undefined && !checkInt(q.repeatCooldown, `${p}.repeatCooldown`, 0, 86400, issues, 'repeatCooldown')) { /* reported */ }

    // tasks
    if (!Array.isArray(q.tasks) || q.tasks.length < 1) {
      issues.push({ path: `${p}.tasks`, reason: 'tasks must contain at least 1 task' });
    } else if (q.tasks.length > 20) {
      issues.push({ path: `${p}.tasks`, reason: 'tasks must contain at most 20 tasks' });
    } else {
      q.tasks.forEach((t, j) => {
        const tp = `${p}.tasks[${j}]`;
        if (!isObj(t)) { issues.push({ path: tp, reason: 'task must be an object' }); return; }
        if (t.type !== 'item' && t.type !== 'checkmark') {
          issues.push({ path: `${tp}.type`, reason: 'task type must be "item" or "checkmark"' });
        } else if (t.type === 'item') {
          if (typeof t.item !== 'string' || !ITEM_ID.test(t.item)) issues.push({ path: `${tp}.item`, reason: 'item task needs a valid item id like minecraft:bread' });
          else if (isSuspiciousItemId(t.item)) issues.push({ path: `${tp}.item`, reason: `item looks like a development/placeholder item: ${t.item}` });
          if (t.count !== undefined) checkInt(t.count, `${tp}.count`, 1, 9999, issues, 'task count');
        }
        if (t.title !== undefined && (typeof t.title !== 'string' || t.title.length > 200)) issues.push({ path: `${tp}.title`, reason: 'task title must be a string <= 200 chars' });
      });
    }
    const taskCount = Array.isArray(q.tasks) ? q.tasks.length : 0;
    if (q.invisibleUntilTasks !== undefined) {
      if (!checkInt(q.invisibleUntilTasks, `${p}.invisibleUntilTasks`, 0, 1000, issues, 'invisibleUntilTasks')) { /* reported */ }
      else if (q.invisibleUntilTasks > taskCount) issues.push({ path: `${p}.invisibleUntilTasks`, reason: `invisibleUntilTasks (${q.invisibleUntilTasks}) cannot exceed task count (${taskCount})` });
    }

    // dependencies
    let depCount = 0;
    const depSet = new Set();
    if (q.dependencies !== undefined) {
      if (!Array.isArray(q.dependencies)) {
        issues.push({ path: `${p}.dependencies`, reason: 'dependencies must be an array of 16-hex quest codes or same-chapter keys' });
      } else if (q.dependencies.length > 100) {
        issues.push({ path: `${p}.dependencies`, reason: 'dependencies must contain at most 100 entries' });
      } else {
        depCount = q.dependencies.length;
        q.dependencies.forEach((d, k) => {
          const dp = `${p}.dependencies[${k}]`;
          if (typeof d !== 'string' || !d) { issues.push({ path: dp, reason: 'dependency must be a non-empty string' }); return; }
          if (depSet.has(d)) issues.push({ path: dp, reason: `duplicate dependency: ${d}` });
          depSet.add(d);
          if (q.key !== undefined && d === q.key) {
            issues.push({ path: dp, reason: `quest cannot depend on itself: ${d}` });
          } else if (!HEX16.test(d) && !batchKeys.has(d)) {
            issues.push({ path: dp, reason: `dependency is neither a 16-hex quest code nor a key in this chapter: ${d}` });
          }
        });
      }
    }
    if (q.minRequiredDependencies !== undefined && Number.isInteger(q.minRequiredDependencies)) {
      if (q.minRequiredDependencies > depCount) issues.push({ path: `${p}.minRequiredDependencies`, reason: `minRequiredDependencies (${q.minRequiredDependencies}) cannot exceed dependency count (${depCount})` });
      if (q.minRequiredDependencies > 0 && depCount === 0) { /* covered above */ }
    }

    // rewards
    if (q.rewards !== undefined) {
      if (!Array.isArray(q.rewards)) {
        issues.push({ path: `${p}.rewards`, reason: 'rewards must be an array' });
      } else {
        const maxPerQuest = rules.maxPerQuest ?? DEFAULT_RULES.maxPerQuest;
        if (q.rewards.length > maxPerQuest) issues.push({ path: `${p}.rewards`, reason: `too many rewards (max ${maxPerQuest} per quest)` });
        q.rewards.slice(0, 64).forEach((r, k) => validateReward(r, `${p}.rewards[${k}]`, rules, issues));
        const totalItems = q.rewards.slice(0, 64).reduce((sum, r) => sum + rewardItemTotal(r), 0);
        const maxTotal = rules.maxTotalItemCount ?? DEFAULT_RULES.maxTotalItemCount;
        if (totalItems > maxTotal) issues.push({ path: `${p}.rewards`, reason: `too many total rewarded items (max ${maxTotal} per quest): ${totalItems}` });
        if (isAppend && rules.appendRewardsEnabled === false && Array.isArray(q.rewards) && q.rewards.length > 0) issues.push({ path: `${p}.rewards`, reason: 'append rewards are disabled by appendRewardsEnabled=false' });
      }
    }
  });

  if (chapter.questLinks !== undefined) {
    if (!Array.isArray(chapter.questLinks)) issues.push({ path: 'questLinks', reason: 'questLinks must be an array' });
    else if (chapter.questLinks.length > 50) issues.push({ path: 'questLinks', reason: 'questLinks must contain at most 50 entries' });
    else {
      chapter.questLinks.forEach((link, k) => {
        const lp = `questLinks[${k}]`;
        if (!isObj(link)) { issues.push({ path: lp, reason: 'questLink must be an object {quest, x?, y?}' }); return; }
        if (typeof link.quest !== 'string' || (!HEX16.test(link.quest) && !batchKeys.has(link.quest))) {
          issues.push({ path: `${lp}.quest`, reason: `questLink target is neither a 16-hex quest code nor a key in this chapter: ${JSON.stringify(link.quest)}` });
        }
        for (const n of ['x', 'y']) {
          if (link[n] !== undefined && (typeof link[n] !== 'number' || !Number.isFinite(link[n]))) issues.push({ path: `${lp}.${n}`, reason: `${n} must be a finite number` });
        }
      });
    }
  }

  return { ok: issues.length === 0, issues };
}

/** Coarse bucket for metrics: which part of a chapter the first issue came from. */
export function categoryForIssues(issues) {
  if (!Array.isArray(issues) || !issues.length) return 'unknown';
  const path = String(issues[0].path || '');
  if (path.includes('rewards')) return 'rewards';
  if (path.includes('dependencies') || path.includes('questLinks')) return 'dependencies';
  if (path.includes('tasks')) return 'tasks';
  if (path.includes('description') || path === 'title' || path === 'subtitle') return 'text';
  if (/quests\[\d+\]\.(key|title)/.test(path)) return 'quests';
  return 'chapter';
}

/** One-line summary for logs/metrics: "3 issues (rewards, tasks)" */
export function summarizeIssues(result) {
  const issues = result && Array.isArray(result.issues) ? result.issues : [];
  const cats = [...new Set(issues.map((x) => categoryForIssues([x])))];
  return `${issues.length} issue(s)${cats.length ? ' [' + cats.join(', ') + ']' : ''}`;
}
