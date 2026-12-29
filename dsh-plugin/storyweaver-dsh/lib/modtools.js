// StoryWeaver mod HTTP tools (ported from bridge/mcp-server.mjs in R22).
// Every tool calls the mod's loopback bridge (default http://127.0.0.1:25585) with
// the bearer token and returns the raw response text (preserves 64-bit FTB ids).
import { FTB_GUIDE } from './ftbguide.js';

export function normalizeModUrl(raw) {
  const value = String(raw || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\/[^\s]+$/.test(value)) throw new Error(`modUrl must be an http(s) URL: ${raw}`);
  return value;
}

export async function modCall(mctx, method, urlPath, body) {
  const base = normalizeModUrl(mctx.modUrl);
  const headers = {};
  if (mctx.token) headers.Authorization = 'Bearer ' + mctx.token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(base + urlPath, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); }
  catch { throw new Error('mod bridge HTTP ' + res.status + ': ' + text.slice(0, 160)); }
  if (!res.ok || data.ok === false) throw new Error('mod bridge HTTP ' + res.status + ': ' + (data.error || text.slice(0, 160)));
  return text;
}

const EMPTY = { type: 'object', properties: {}, additionalProperties: false };

export const MOD_TOOLS = [
  {
    name: 'get_state',
    description: 'Current world and player state from the StoryWeaver mod: world, difficulty, dayTime, gameTime, players, latest event seq.',
    parameters: EMPTY,
    call: async (mctx) => await modCall(mctx, 'GET', '/state'),
  },
  {
    name: 'get_events',
    description: 'Game events recorded by the mod (server_started, player_join, player_leave, player_death, advancement, chat, player_message, quest_completed). Newest last.',
    parameters: {
      type: 'object',
      properties: {
        since: { type: 'integer', minimum: 0, description: 'Only events with seq greater than this (default 0 = all buffered events).' },
        limit: { type: 'integer', minimum: 1, maximum: 512, description: 'Max events to return (default 100).' },
      },
      additionalProperties: false,
    },
    call: async (mctx, a) => {
      const q = new URLSearchParams();
      if (Number.isInteger(a.since)) q.set('since', String(a.since));
      if (Number.isInteger(a.limit)) q.set('limit', String(a.limit));
      const qs = q.toString();
      return await modCall(mctx, 'GET', '/events' + (qs ? '?' + qs : ''));
    },
  },
  {
    name: 'say',
    description: 'Broadcast a chat message to all players in the game, as the StoryWeaver host.',
    parameters: {
      type: 'object',
      properties: { message: { type: 'string', minLength: 1, maxLength: 1000 } },
      required: ['message'],
      additionalProperties: false,
    },
    call: async (mctx, a) => {
      if (typeof a.message !== 'string' || !a.message) throw new Error('message must be a non-empty string');
      return await modCall(mctx, 'POST', '/tool/say', { message: a.message });
    },
  },
  {
    name: 'title',
    description: 'Show a big title and/or subtitle on every player screen.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        subtitle: { type: 'string' },
        fadeIn: { type: 'integer', minimum: 0, maximum: 200 },
        stay: { type: 'integer', minimum: 0, maximum: 2000 },
        fadeOut: { type: 'integer', minimum: 0, maximum: 200 },
      },
      additionalProperties: false,
    },
    call: async (mctx, a) => {
      const body = {};
      for (const k of ['title', 'subtitle']) if (typeof a[k] === 'string') body[k] = a[k];
      for (const k of ['fadeIn', 'stay', 'fadeOut']) if (Number.isInteger(a[k])) body[k] = a[k];
      if (!body.title && !body.subtitle) throw new Error('title or subtitle is required');
      return await modCall(mctx, 'POST', '/tool/title', body);
    },
  },
  {
    name: 'run_command',
    description: 'R49 command mode: run one Minecraft server command on the server (disabled by default; commands.enabled=false refuses it; a root on commands.blacklist is refused outright and never requested; when commands.whitelist is non-empty only listed roots are allowed; /execute ... run is judged by its inner command root; ftbquests and ftbteams are always refused; every attempt is audited). Do not use this to complete quests or change FTB progress — use the storyweaver_ftb_* tools for that.',
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string', description: 'Command text without the leading slash, e.g. "weather clear" or "time set day".' },
      },
      required: ['command'],
      additionalProperties: false,
    },
    call: async (mctx, a) => {
      if (!a || typeof a.command !== 'string' || !a.command.trim()) throw new Error('command is required');
      return await modCall(mctx, 'POST', '/tool/command', { command: a.command.trim().replace(/^\/+/, '').trim() });
    },
  },
  {
    name: 'ftb_list_chapters',
    description: 'List the chapters of the FTB Quests book loaded in the world (id, code, filename, title, subtitle, group, questCount) and the chapter groups (大章/任务线组: id, code, title, chapterCount). Read-only.',
    parameters: EMPTY,
    call: async (mctx) => await modCall(mctx, 'GET', '/ftb/chapters'),
  },
  {
    name: 'ftb_list_quests',
    description: 'List FTB Quests quests (id, code, title, subtitle, description, chapterId, tasks) for one chapter (use code, the 16-hex string from storyweaver_ftb_list_chapters - large numeric ids lose precision in tool arguments) or from every chapter when both are omitted. Read-only.',
    parameters: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'Chapter code (16-hex string from storyweaver_ftb_list_chapters); preferred over chapter.' },
        chapter: { type: 'integer', description: 'Chapter id from storyweaver_ftb_list_chapters; omit or use code to avoid precision loss.' },
      },
      additionalProperties: false,
    },
    call: async (mctx, a) => {
      const q = new URLSearchParams();
      if (typeof a.code === 'string' && a.code.trim()) q.set('code', a.code.trim());
      else if (Number.isInteger(a.chapter)) q.set('chapter', String(a.chapter));
      const qs = q.toString();
      return await modCall(mctx, 'GET', '/ftb/quests' + (qs ? '?' + qs : ''));
    },
  },
  {
    name: 'ftb_get_progress',
    description: 'Read FTB Quests progress: per-quest started/completed/completionCount/relativeProgress and per-task progress for a player (or the first online player when player is omitted). Read-only.',
    parameters: {
      type: 'object',
      properties: { player: { type: 'string', description: 'Player name; omit to use the first online player.' } },
      additionalProperties: false,
    },
    call: async (mctx, a) => {
      const q = new URLSearchParams();
      if (typeof a.player === 'string' && a.player) q.set('player', a.player);
      const qs = q.toString();
      return await modCall(mctx, 'GET', '/ftb/progress' + (qs ? '?' + qs : ''));
    },
  },
  {
    name: 'ftb_list_items',
    description: 'List item ids registered in the loaded modpack, grouped by namespace (mod), and the items already used as quest rewards (rewardItems, with uses) collected from the existing FTB book. Use this to pick valid modded item rewards/inspiration before writing a chapter. Read-only.',
    parameters: {
      type: 'object',
      properties: {
        namespace: { type: 'string', description: 'Mod/namespace to list items for, e.g. "minecraft" or a namespace from rewardItems / namespaces.' },
        q: { type: 'string', description: 'Substring filter on the item id (e.g. "ingot", "shard").' },
        limit: { type: 'integer', minimum: 1, maximum: 200, description: 'Max item ids returned (default 60).' },
      },
      additionalProperties: false,
    },
    call: async (mctx, a) => {
      const q = new URLSearchParams();
      if (typeof a.namespace === 'string' && a.namespace.trim()) q.set('namespace', a.namespace.trim());
      if (typeof a.q === 'string' && a.q.trim()) q.set('q', a.q.trim());
      if (Number.isInteger(a.limit)) q.set('limit', String(a.limit));
      const qs = q.toString();
      return await modCall(mctx, 'GET', '/ftb/items' + (qs ? '?' + qs : ''));
    },
  },
  {
    name: 'ftb_list_entities',
    description: 'List entity type ids registered in the loaded modpack, grouped by namespace (mod), with optional namespace/query filter. Use this before writing chapters/storylines that reference modded mobs, creatures or bosses. Read-only.',
    parameters: {
      type: 'object',
      properties: {
        namespace: { type: 'string', description: 'Mod/namespace to list entity ids for, e.g. "minecraft" or a namespace from namespaces.' },
        q: { type: 'string', description: 'Substring filter on the entity id (e.g. "boss", "golem").' },
        limit: { type: 'integer', minimum: 1, maximum: 200, description: 'Max entity ids returned (default 60).' },
      },
      additionalProperties: false,
    },
    call: async (mctx, a) => {
      const q = new URLSearchParams();
      if (typeof a.namespace === 'string' && a.namespace.trim()) q.set('namespace', a.namespace.trim());
      if (typeof a.q === 'string' && a.q.trim()) q.set('q', a.q.trim());
      if (Number.isInteger(a.limit)) q.set('limit', String(a.limit));
      const qs = q.toString();
      return await modCall(mctx, 'GET', '/ftb/entities' + (qs ? '?' + qs : ''));
    },
  },
  {
    name: 'ftb_book',
    description: 'R37: read the WHOLE FTB quest book in pages (chapters -> quests -> tasks). Each chapter has code, title, subtitle, optional group, and quests with code, title, subtitle, description, dependencies (16-hex quest codes), optional/invisible flags, and tasks (type, title, maxProgress, item). Use offset=0&limit=3 first, then pass nextOffset as offset until done=true. Read-only. Use this for the first full read that builds the 世界书/剧情书 (codex).',
    parameters: {
      type: 'object',
      properties: {
        offset: { type: 'integer', minimum: 0, maximum: 10000, description: 'Chapter offset from the previous page nextOffset (default 0).' },
        limit: { type: 'integer', minimum: 1, maximum: 8, description: 'Chapters per page (default 3).' },
      },
      additionalProperties: false,
    },
    call: async (mctx, a) => {
      const q = new URLSearchParams();
      if (Number.isInteger(a.offset)) q.set('offset', String(a.offset));
      if (Number.isInteger(a.limit)) q.set('limit', String(a.limit));
      const qs = q.toString();
      return await modCall(mctx, 'GET', '/ftb/book' + (qs ? '?' + qs : ''));
    },
  },
  {
    name: 'ftb_guide',
    description: 'FTB Quests 1.20.1 vocabulary guide (Chinese): supported chapter timing fields, quest fields (dependencies, dependencyRequirement, minRequiredDependencies, maxCompletableDeps, invisibleUntilTasks, optional, canRepeat, repeatCooldown, requireSequentialTasks, progressionMode, hideUntil* / hideDetailsUntilStartable / hideTextUntilComplete / hideDependencyLines, questLinks), explicit rewards (item/xp/xp_levels/choice/loot/random/all_table/toast/advancement with autoclaim and limits), event/mod awareness, validation rules and a full JSON example. Read this before writing a chapter. No arguments.',
    parameters: EMPTY,
    call: async () => FTB_GUIDE,
  },
  {
    name: 'ftb_write_chapter',
    description: 'Write a NEW FTB Quests chapter file, OR append optional child nodes to an existing chapter (R40 append mode: pass appendTo=target chapter filename + quests only, no filename/title/subtitle/overwrite/group fields; each new node must have dependencies containing at least one existing 16-hex quest code of that chapter as anchor; optional=true and hideUntilDepsComplete=true are forced; rejected unless the anchor is completed or visible/startable for a team; four-layer model: author main/side = read-only, AI chapters = updatable, AI-appended nodes = layer ai_appended). Default (no appendTo): write a NEW FTB Quests chapter file to disk under the FTB Quests quests folder (chapters/<filename>.snbt). This never edits the running quest book by itself: call storyweaver_ftb_reload afterwards so FTB Quests loads it. The plugin auto-creates a snapshot before each write. By default only new chapters and StoryWeaver-owned (AI) chapters can be written; an AI chapter needs overwrite=true to update; overwriting a non-AI original chapter is refused unless ftb.writePermission=all AND confirmOverwriteOriginal=true. Pass group (an existing 16-hex group code from storyweaver_ftb_list_chapters groups) to file the chapter under a chapter group (大章/任务线组), or groupTitle (1-200 chars) to create a new group (it is appended to chapter_groups.snbt; existing groups are never modified); omit both to keep the current group when updating an AI chapter. Dependencies accept existing 16-hex quest codes or same-batch keys; quests accept explicit rewards (validated by mod config limits/whitelist/blacklist/registry) and chapter-level timing defaults; read storyweaver_ftb_guide first. Task types: item {type:"item", item:"minecraft:oak_log", count:4} or checkmark {type:"checkmark"}.',
    parameters: {
      type: 'object',
      properties: {
        appendTo: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,64}$', description: 'R40 append mode: filename of an existing chapter to append optional nodes to (layer ai_appended). Do not pass filename/title/overwrite/group fields in this mode.' },
        filename: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,64}$', description: 'File name without .snbt; letters, digits, _ and - only.' },
        title: { type: 'string', maxLength: 200 },
        subtitle: { type: 'string', maxLength: 200 },
        overwrite: { type: 'boolean', description: 'Replace an existing chapter file with the same filename (default false).' },
        confirmOverwriteOriginal: { type: 'boolean', description: 'Explicit confirmation required to overwrite a non-AI original chapter (only when ftb.writePermission=all).' },
        snapshot: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,64}$', description: 'Snapshot name injected by the plugin before writing; usually omit.' },
        alwaysInvisible: { type: 'boolean', description: 'Chapter-level: hide the whole chapter until completed.' },
        chapterProgressionMode: { type: 'string', enum: ['default', 'linear', 'flexible'] },
        defaultQuestShape: { type: 'string', maxLength: 32 },
        defaultQuestSize: { type: 'number', description: 'Default quest size (0, 32].' },
        defaultHideDependencyLines: { type: 'boolean' },
        hideQuestDetailsUntilStartable: { type: 'boolean' },
        hideQuestUntilDepsVisible: { type: 'boolean' },
        hideQuestUntilDepsComplete: { type: 'boolean' },
        defaultRepeatableQuest: { type: 'boolean' },
        requireSequentialTasks: { type: 'boolean', description: 'Chapter-level default for sequential tasks.' },
        group: { type: 'string', pattern: '^[0-9A-Fa-f]{16}$', description: 'Existing chapter group code (16-hex, see groups in storyweaver_ftb_list_chapters). Mutually exclusive with groupTitle.' },
        groupTitle: { type: 'string', maxLength: 200, description: 'Title for a NEW chapter group (1-200 chars); existing group titles are rejected. Mutually exclusive with group.' },
        questLinks: {
          type: 'array',
          maxItems: 50,
          items: {
            type: 'object',
            properties: {
              quest: { type: 'string', description: 'Existing 16-hex quest code or a key from this chapter.' },
              x: { type: 'number' },
              y: { type: 'number' },
            },
            required: ['quest'],
            additionalProperties: false,
          },
        },
        quests: {
          type: 'array',
          minItems: 1,
          maxItems: 100,
          items: {
            type: 'object',
            properties: {
              key: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,32}$', description: 'Same-chapter alias so other quests can reference it in dependencies/questLinks.' },
              title: { type: 'string', maxLength: 200 },
              subtitle: { type: 'string', maxLength: 200 },
              description: { oneOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' }, maxItems: 50 }] },
              x: { type: 'number' },
              y: { type: 'number' },
              shape: { type: 'string', maxLength: 32 },
              size: { type: 'number' },
              dependencies: {
                type: 'array',
                maxItems: 100,
                items: { type: 'string', maxLength: 64 },
                description: 'Prerequisite quests: existing 16-hex quest codes or keys from this chapter.',
              },
              dependencyRequirement: { type: 'string', enum: ['all_completed', 'one_completed', 'all_started', 'one_started'] },
              minRequiredDependencies: { type: 'integer', minimum: 0, maximum: 1000 },
              maxCompletableDeps: { type: 'integer', minimum: 0, maximum: 10000 },
              invisibleUntilCompleted: { type: 'boolean', description: 'Hidden until completed.' },
              invisibleUntilTasks: { type: 'integer', minimum: 0, maximum: 1000 },
              optional: { type: 'boolean', description: 'Optional side quest; does not count toward main-line completion.' },
              canRepeat: { type: 'boolean' },
              repeatCooldown: { type: 'integer', minimum: 0 },
              requireSequentialTasks: { type: 'boolean' },
              progressionMode: { type: 'string', enum: ['default', 'linear', 'flexible'] },
              hideUntilDepsComplete: { type: 'boolean', description: 'Hidden until dependencies are completed.' },
              hideUntilDepsVisible: { type: 'boolean', description: 'Hidden until dependencies are visible.' },
              hideDetailsUntilStartable: { type: 'boolean' },
              hideTextUntilComplete: { type: 'boolean' },
              hideDependencyLines: { type: 'boolean' },
              hideDependentLines: { type: 'boolean' },
              ignoreRewardBlocking: { type: 'boolean' },
              rewards: {
                type: 'array',
                maxItems: 32,
                items: {
                  type: 'object',
                  properties: {
                    type: { type: 'string', enum: ['item', 'xp', 'xp_levels', 'choice', 'loot', 'random', 'all_table', 'toast', 'advancement'] },
                    autoclaim: { type: 'string', enum: ['default', 'disabled', 'enabled', 'no_toast', 'invisible'] },
                    teamReward: { type: 'boolean' },
                    excludeFromClaimAll: { type: 'boolean' },
                    ignoreRewardBlocking: { type: 'boolean' },
                    item: { type: 'string', maxLength: 200, description: 'Item id for type=item (must exist in the item registry).' },
                    count: { type: 'integer', minimum: 1, maximum: 9999 },
                    randomBonus: { type: 'integer', minimum: 0, maximum: 9999 },
                    onlyOne: { type: 'boolean' },
                    xp: { type: 'integer', minimum: 1, maximum: 100000 },
                    xpLevels: { type: 'integer', minimum: 1, maximum: 10000 },
                    items: {
                      type: 'array',
                      maxItems: 32,
                      description: 'Inline weighted reward table for choice/loot/random/all_table.',
                      items: {
                        type: 'object',
                        properties: {
                          item: { type: 'string', maxLength: 200 },
                          count: { type: 'integer', minimum: 1, maximum: 9999 },
                          weight: { type: 'number', description: 'Positive weight (default 1.0).' },
                        },
                        required: ['item'],
                        additionalProperties: false,
                      },
                    },
                    tableId: { type: 'string', pattern: '^[0-9A-Fa-f]{16}$', description: 'Existing reward table code instead of inline items.' },
                    description: { type: 'string', maxLength: 200, description: 'Toast reward text.' },
                    advancement: { type: 'string', maxLength: 200 },
                    criterion: { type: 'string', maxLength: 200 },
                  },
                  required: ['type'],
                  additionalProperties: false,
                },
              },
              tasks: {
                type: 'array',
                maxItems: 20,
                items: {
                  type: 'object',
                  properties: {
                    type: { type: 'string', enum: ['item', 'checkmark'] },
                    title: { type: 'string', maxLength: 200 },
                    item: { type: 'string', description: 'Item id for type=item, e.g. minecraft:oak_log' },
                    count: { type: 'integer', minimum: 1, maximum: 9999 },
                  },
                  required: ['type'],
                  additionalProperties: false,
                },
              },
            },
            required: ['title'],
            additionalProperties: false,
          },
        },
      },
      required: ['quests'],
      additionalProperties: false,
    },
    call: async (mctx, a) => await modCall(mctx, 'POST', '/ftb/chapters', a),
  },
  {
    name: 'ftb_reload',
    description: 'Reload the FTB Quests book from disk by running the ftbquests reload command on the server, then report the resulting chapter and quest counts. Use after storyweaver_ftb_write_chapter.',
    parameters: EMPTY,
    call: async (mctx, a) => await modCall(mctx, 'POST', '/ftb/reload', a),
  },
  {
    name: 'story_get',
    description: 'Read the StoryWeaver story book (story.json) of the current world: worldview, tone, chapters (id, title, summary, status, times), summaries (timeMs, text), lastEventSeq, updatedAt. Read-only.',
    parameters: EMPTY,
    call: async (mctx) => await modCall(mctx, 'GET', '/story'),
  },
  {
    name: 'story_set_worldview',
    description: 'Set the story book worldview (and optional tone). Writes story.json on the server immediately and returns the updated book.',
    parameters: {
      type: 'object',
      properties: {
        worldview: { type: 'string', minLength: 1, maxLength: 4000 },
        tone: { type: 'string', maxLength: 400 },
      },
      required: ['worldview'],
      additionalProperties: false,
    },
    call: async (mctx, a) => {
      if (typeof a.worldview !== 'string' || !a.worldview) throw new Error('worldview must be a non-empty string');
      const body = { worldview: a.worldview };
      if (typeof a.tone === 'string') body.tone = a.tone;
      return await modCall(mctx, 'POST', '/story/worldview', body);
    },
  },
  {
    name: 'story_open_chapter',
    description: 'Open a new story chapter in story.json (the previous active chapter is marked finished). Writes story.json immediately and returns the updated book.',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', minLength: 1, maxLength: 200 },
        summary: { type: 'string', maxLength: 2000 },
      },
      required: ['title'],
      additionalProperties: false,
    },
    call: async (mctx, a) => {
      if (typeof a.title !== 'string' || !a.title) throw new Error('title must be a non-empty string');
      const body = { title: a.title };
      if (typeof a.summary === 'string') body.summary = a.summary;
      return await modCall(mctx, 'POST', '/story/chapter', body);
    },
  },
  {
    name: 'story_add_summary',
    description: 'Append a short summary of what just happened to the story book (keeps the latest 100 summaries). Writes story.json immediately and returns the updated book.',
    parameters: {
      type: 'object',
      properties: { text: { type: 'string', minLength: 1, maxLength: 2000 } },
      required: ['text'],
      additionalProperties: false,
    },
    call: async (mctx, a) => {
      if (typeof a.text !== 'string' || !a.text) throw new Error('text must be a non-empty string');
      return await modCall(mctx, 'POST', '/story/summary', { text: a.text });
    },
  },
];

export async function callModTool(mctx, name, args) {
  const a = args && typeof args === 'object' ? args : {};
  const spec = MOD_TOOLS.find((t) => t.name === name);
  if (!spec) throw new Error('unknown tool: ' + name);
  return await spec.call(mctx, a);
}
