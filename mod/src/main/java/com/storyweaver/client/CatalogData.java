package com.storyweaver.client;

/** GENERATED from dsh-plugin/storyweaver-dsh/lib/catalog.js by scripts/gen-catalog-java.mjs. Do not edit by hand. */
public final class CatalogData {
    private CatalogData() {
    }

    public static final class Item {
        public final String key;
        public final String label;
        public final String desc;
        public final String kind;
        public final int min;
        public final int max;
        public final String[] values;
        public final String[] labels;
        public final String def;

        public Item(String key, String label, String desc, String kind, int min, int max, String[] values, String[] labels, String def) {
            this.key = key;
            this.label = label;
            this.desc = desc;
            this.kind = kind;
            this.min = min;
            this.max = max;
            this.values = values;
            this.labels = labels;
            this.def = def;
        }
    }

    public static final class Cat {
        public final String id;
        public final String title;
        public final String subtitle;
        public final String hint;
        public final Item[] items;

        public Cat(String id, String title, String subtitle, String hint, Item[] items) {
            this.id = id;
            this.title = title;
            this.subtitle = subtitle;
            this.hint = hint;
            this.items = items;
        }
    }

    private static final Cat[] CATS = {
        new Cat("connection", "连接与模型", "连上游戏与模型", "先把游戏和模型接上：游戏桥接、自己填 API 还是用 DSH 会话；这里有测试连接与独立宿主状态。", new Item[]{
                new Item("host.autoStart", "进入世界时自动启动导演宿主",
                        "进入世界后自动释放并启动导演宿主，不需要手动点。",
                        "bool", 0, 0,
                        null,
                        null,
                        "true"),
                new Item("host.port", "导演宿主端口",
                        "导演宿主的本机端口，默认 25584，一般不用改。",
                        "int", 1024, 65535,
                        null,
                        null,
                        "25584"),
        }),
        new Cat("role", "角色与风格", "谁在陪你说话", "选择 AI 以谁的口吻讲述、播报与写任务；切换后下一次开口就是新口吻。附带角色卡、试听与一键风格预设。", new Item[]{
        }),
        new Cat("voice", "何时开口", "什么动静叫醒它、多久说一次", "这里决定 AI 什么时候醒来、多久听一次游戏、玩家聊天怎么回应。", new Item[]{
                new Item("chat.responseMode", "玩家聊天回应方式",
                        "AI 在聊天栏里回应哪些玩家发言。",
                        "enum", 0, 0,
                        new String[]{"all", "prefix", "off"},
                        new String[]{"每条都回", "只回带前缀的", "不回"},
                        "\"prefix\""),
                new Item("chat.triggerPrefix", "触发前缀",
                        "玩家在聊天里用这个前缀直接对 AI 说话（1-4 个字符）。",
                        "text", 0, 0,
                        null,
                        null,
                        "\"!\""),
                new Item("chat.ignoredPlayers", "忽略的玩家名",
                        "这些玩家的聊天不触发 AI（用逗号分隔）。",
                        "list", 0, 0,
                        null,
                        null,
                        "[\"ClaudeBot\"]"),
        }),
        new Cat("writing", "写作与奖励", "AI 能写什么、奖励给多大", "作者原文永远只读；这里控制 AI 新写支线、向作者章追加节点与奖励尺度（含「理赔」档位）。", new Item[]{
                new Item("ftb.writePermission", "AI 写任务书的权限",
                        "AI 能写哪些任务章节。",
                        "enum", 0, 0,
                        new String[]{"off", "ai_only", "all"},
                        new String[]{"完全禁止", "仅 AI 自己的章", "任何章（作者章仍不可改）"},
                        "\"ai_only\""),
                new Item("rewards.maxPerQuest", "单个任务最多几个奖励",
                        "一个任务里奖励条目的上限。",
                        "int", 1, 32,
                        null,
                        null,
                        "8"),
                new Item("rewards.maxItemCount", "物品奖励最多叠多少",
                        "一次物品奖励的最大数量。",
                        "int", 1, 9999,
                        null,
                        null,
                        "128"),
                new Item("rewards.maxXp", "经验点奖励上限",
                        "xp 奖励的上限。",
                        "int", 1, 100000,
                        null,
                        null,
                        "1000"),
                new Item("rewards.maxXpLevels", "经验等级奖励上限",
                        "xp_levels 奖励的上限。",
                        "int", 1, 10000,
                        null,
                        null,
                        "50"),
                new Item("rewards.maxRandomBonus", "随机额外奖励上限",
                        "物品奖励 random_bonus 的上限。",
                        "int", 0, 9999,
                        null,
                        null,
                        "16"),
                new Item("rewards.autoclaimDefault", "奖励默认自动领取",
                        "没有单独设置时奖励是否自动领取。",
                        "enum", 0, 0,
                        new String[]{"default", "disabled", "enabled", "no_toast", "invisible"},
                        new String[]{"按 FTB 默认", "关闭", "开启", "开启（无提示）", "静默开启"},
                        "\"default\""),
                new Item("rewards.itemWhitelist", "物品奖励白名单",
                        "非空时只允许这些物品（ns:item 或 ns:*，逗号分隔）。",
                        "list", 0, 0,
                        null,
                        null,
                        "[]"),
                new Item("rewards.itemBlacklist", "物品奖励黑名单",
                        "命中则拒绝（ns:item 或 ns:*，逗号分隔）。",
                        "list", 0, 0,
                        null,
                        null,
                        "[\"minecraft:command_block\",\"minecraft:barrier\",\"minecraft:st" +
                        "ructure_block\",\"minecraft:jigsaw\",\"minecraft:bedrock\"]"),
        }),
        new Cat("commands", "指令模式", "让 AI 用游戏指令帮你", "默认关闭。开启后 AI 可以执行服务器指令；黑名单命中直接拒绝，白名单非空时只允许名单内指令；/execute ... run 按内层指令判断，任务与进度仍走任务书。", new Item[]{
                new Item("commands.enabled", "允许 AI 执行游戏指令",
                        "开启后 AI 可以用「执行指令」工具运行服务器指令；默认关闭，关闭时调用会被直接拒绝。",
                        "bool", 0, 0,
                        null,
                        null,
                        "false"),
                new Item("commands.whitelist", "指令白名单（留空 = 不限制）",
                        "非空时只有名单里的指令名可以执行（逗号分隔，如 weather, time, say）；黑名单优先。",
                        "list", 0, 0,
                        null,
                        null,
                        "[]"),
                new Item("commands.blacklist", "指令黑名单（直接拒绝）",
                        "命中黑名单的指令直接拒绝、不申请；删除条目时会要求确认。/execute ... run 按内层指令判断；ftbques" +
                        "ts/ftbteams 永远禁止。",
                        "list", 0, 0,
                        null,
                        null,
                        "[\"stop\",\"restart\",\"ban\",\"ban-ip\",\"pardon\",\"op\",\"deop\",\"kick\"" +
                        ",\"whitelist\",\"reload\",\"save-off\",\"datapack\",\"function\",\"adva" +
                        "ncement\"]"),
        }),
        new Cat("pack", "尊重整合包", "不抢戏、不瞎编", "让 AI 配合你的整合包，而不是把作者的任务书当草稿。", new Item[]{
        }),
        new Cat("narration", "播报", "AI 怎么把话说出来", "播报开关、语言、渠道与频率；超限时 AI 会安静下来等下一次唤醒。", new Item[]{
                new Item("settings.narration", "AI 播报总开关",
                        "关闭后 AI 不会在聊天栏或标题上说话。",
                        "bool", 0, 0,
                        null,
                        null,
                        "true"),
                new Item("settings.language", "播报语言",
                        "AI 播报与写任务使用的语言。",
                        "enum", 0, 0,
                        new String[]{"zh_cn", "en_us"},
                        new String[]{"中文", "English"},
                        "\"zh_cn\""),
                new Item("settings.channels", "播报方式",
                        "AI 可以用哪些方式把话说出来。",
                        "multiselect", 0, 0,
                        new String[]{"chat", "title"},
                        new String[]{"聊天栏", "屏幕标题"},
                        "[\"chat\",\"title\"]"),
                new Item("narration.cooldownSeconds", "两次播报最短间隔（秒）",
                        "播报之间的冷却时间（0=不限制）。",
                        "int", 0, 3600,
                        null,
                        null,
                        "0"),
                new Item("narration.maxPerMinute", "每分钟最多几条播报",
                        "每分钟播报次数上限（0=不限制）。",
                        "int", 0, 100000,
                        null,
                        null,
                        "0"),
                new Item("events.chat", "收集玩家聊天",
                        "记录聊天栏里的玩家发言，作为 AI 的上下文。",
                        "bool", 0, 0,
                        null,
                        null,
                        "true"),
        }),
        new Cat("memory", "记忆神殿", "AI 记住什么、听哪些事件", "经验库让 AI 记住你的偏好与踩过的坑；首次通读建世界书也在这一页；事件开关决定它平时「听得到」什么。", new Item[]{
                new Item("events.player_join", "玩家加入",
                        "记录玩家加入世界。",
                        "bool", 0, 0,
                        null,
                        null,
                        "true"),
                new Item("events.player_leave", "玩家离开",
                        "记录玩家离开世界。",
                        "bool", 0, 0,
                        null,
                        null,
                        "true"),
                new Item("events.player_death", "玩家倒下",
                        "记录玩家死亡。",
                        "bool", 0, 0,
                        null,
                        null,
                        "true"),
                new Item("events.advancement", "达成进度",
                        "记录达成原版/模组进度。",
                        "bool", 0, 0,
                        null,
                        null,
                        "true"),
                new Item("events.player_message", "玩家直接对 AI 说话",
                        "记录用触发前缀/@ 直接对 AI 说的话（必须回应）。",
                        "bool", 0, 0,
                        null,
                        null,
                        "true"),
                new Item("events.quest_completed", "完成任务",
                        "记录 FTB 任务完成。",
                        "bool", 0, 0,
                        null,
                        null,
                        "true"),
                new Item("events.dimension_change", "换维度",
                        "记录切换维度。",
                        "bool", 0, 0,
                        null,
                        null,
                        "true"),
                new Item("events.craft", "合成（高频，采样）",
                        "记录合成；默认关闭，开启后按时间窗采样。",
                        "bool", 0, 0,
                        null,
                        null,
                        "false"),
                new Item("events.smelt", "冶炼（高频，采样）",
                        "记录冶炼；默认关闭，开启后按时间窗采样。",
                        "bool", 0, 0,
                        null,
                        null,
                        "false"),
                new Item("events.item_pickup", "拾取物品（高频，采样）",
                        "记录拾取；默认关闭，开启后按时间窗采样。",
                        "bool", 0, 0,
                        null,
                        null,
                        "false"),
                new Item("events.mob_kill", "击杀生物",
                        "记录玩家击杀生物（采样）。",
                        "bool", 0, 0,
                        null,
                        null,
                        "true"),
                new Item("events.sleep", "睡觉",
                        "记录上床睡觉。",
                        "bool", 0, 0,
                        null,
                        null,
                        "true"),
                new Item("events.night_start", "入夜",
                        "主世界进入夜晚时记录。",
                        "bool", 0, 0,
                        null,
                        null,
                        "true"),
                new Item("events.dawn_start", "天亮",
                        "主世界进入黎明时记录。",
                        "bool", 0, 0,
                        null,
                        null,
                        "true"),
                new Item("events.new_day", "新的一天",
                        "主世界天数递增时记录。",
                        "bool", 0, 0,
                        null,
                        null,
                        "true"),
                new Item("events.block_place", "放置方块（高频，采样）",
                        "记录放置方块；默认关闭，开启后按时间窗采样。",
                        "bool", 0, 0,
                        null,
                        null,
                        "false"),
                new Item("events.block_break", "破坏方块（高频，采样）",
                        "记录破坏方块；默认关闭，开启后按时间窗采样。",
                        "bool", 0, 0,
                        null,
                        null,
                        "false"),
                new Item("events.sampleMaxPerTypePerWindow", "同类事件采样上限（每条时间窗）",
                        "高频事件在时间窗内每种最多记录几条。",
                        "int", 0, 10000,
                        null,
                        null,
                        "30"),
                new Item("events.sampleWindowSeconds", "采样时间窗（秒）",
                        "高频事件采样的时间窗长度。",
                        "int", 5, 3600,
                        null,
                        null,
                        "60"),
        }),
        new Cat("advanced", "高级与诊断", "数据目录与排错", "平时不用动；连不上游戏、看世界数据或导出诊断时再打开这里。", new Item[]{
        }),
    };

    public static Cat[] cats() {
        return CATS.clone();
    }
}
