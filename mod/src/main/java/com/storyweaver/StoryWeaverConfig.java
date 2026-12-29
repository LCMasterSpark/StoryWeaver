package com.storyweaver;

import com.electronwill.nightconfig.core.CommentedConfig;
import com.electronwill.nightconfig.toml.TomlParser;
import com.storyweaver.core.Auth;
import com.storyweaver.core.CommandPolicy;
import net.minecraftforge.common.ForgeConfigSpec;
import net.minecraftforge.fml.loading.FMLPaths;

import java.io.Reader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/** Common config, written to config/storyweaver-common.toml on first run. */
public final class StoryWeaverConfig {
    private static final String CONFIG_FILE = "storyweaver-common.toml";

    public static final ForgeConfigSpec SPEC;
    public static final ForgeConfigSpec.ConfigValue<String> BRIDGE_HOST;
    public static final ForgeConfigSpec.IntValue BRIDGE_PORT;
    public static final ForgeConfigSpec.ConfigValue<String> BRIDGE_TOKEN;
    public static final ForgeConfigSpec.ConfigValue<String> PRESET;
    public static final ForgeConfigSpec.BooleanValue NARRATION;
    public static final ForgeConfigSpec.IntValue NARRATION_COOLDOWN_SECONDS;
    public static final ForgeConfigSpec.IntValue NARRATION_MAX_PER_MINUTE;
    public static final ForgeConfigSpec.BooleanValue COLLECT_CHAT;
    public static final ForgeConfigSpec.ConfigValue<String> CHAT_TRIGGER_PREFIX;
    public static final ForgeConfigSpec.ConfigValue<String> CHAT_RESPONSE_MODE;
    public static final ForgeConfigSpec.ConfigValue<java.util.List<? extends String>> CHAT_IGNORED_PLAYERS;
    public static final ForgeConfigSpec.BooleanValue EVENTS_PLAYER_JOIN;
    public static final ForgeConfigSpec.BooleanValue EVENTS_PLAYER_LEAVE;
    public static final ForgeConfigSpec.BooleanValue EVENTS_PLAYER_DEATH;
    public static final ForgeConfigSpec.BooleanValue EVENTS_ADVANCEMENT;
    public static final ForgeConfigSpec.BooleanValue EVENTS_PLAYER_MESSAGE;
    public static final ForgeConfigSpec.BooleanValue EVENTS_QUEST_COMPLETED;
    public static final ForgeConfigSpec.BooleanValue EVENTS_DIMENSION_CHANGE;
    public static final ForgeConfigSpec.BooleanValue EVENTS_CRAFT;
    public static final ForgeConfigSpec.BooleanValue EVENTS_SMELT;
    public static final ForgeConfigSpec.BooleanValue EVENTS_ITEM_PICKUP;
    public static final ForgeConfigSpec.BooleanValue EVENTS_MOB_KILL;
    public static final ForgeConfigSpec.BooleanValue EVENTS_SLEEP;
    public static final ForgeConfigSpec.BooleanValue EVENTS_NIGHT_START;
    public static final ForgeConfigSpec.BooleanValue EVENTS_DAWN_START;
    public static final ForgeConfigSpec.BooleanValue EVENTS_NEW_DAY;
    public static final ForgeConfigSpec.BooleanValue EVENTS_BLOCK_PLACE;
    public static final ForgeConfigSpec.BooleanValue EVENTS_BLOCK_BREAK;
    public static final ForgeConfigSpec.IntValue EVENTS_SAMPLE_MAX_PER_WINDOW;
    public static final ForgeConfigSpec.IntValue EVENTS_SAMPLE_WINDOW_SECONDS;
    public static final ForgeConfigSpec.IntValue REWARDS_MAX_PER_QUEST;
    public static final ForgeConfigSpec.IntValue REWARDS_MAX_ITEM_COUNT;
    public static final ForgeConfigSpec.IntValue REWARDS_MAX_XP;
    public static final ForgeConfigSpec.IntValue REWARDS_MAX_XP_LEVELS;
    public static final ForgeConfigSpec.IntValue REWARDS_MAX_RANDOM_BONUS;
    public static final ForgeConfigSpec.IntValue REWARDS_MAX_TOTAL_ITEM_COUNT;
    public static final ForgeConfigSpec.ConfigValue<String> REWARDS_AUTOCLAIM_DEFAULT;
    public static final ForgeConfigSpec.ConfigValue<java.util.List<? extends String>> REWARDS_ITEM_WHITELIST;
    public static final ForgeConfigSpec.ConfigValue<java.util.List<? extends String>> REWARDS_ITEM_BLACKLIST;
    public static final ForgeConfigSpec.ConfigValue<String> FTB_WRITE_PERMISSION;
    public static final ForgeConfigSpec.ConfigValue<String> LANGUAGE;
    public static final ForgeConfigSpec.ConfigValue<java.util.List<? extends String>> CHANNELS;
    public static final ForgeConfigSpec.BooleanValue HOST_AUTOSTART;
    public static final ForgeConfigSpec.IntValue HOST_PORT;
    public static final ForgeConfigSpec.BooleanValue COMMANDS_ENABLED;
    public static final ForgeConfigSpec.ConfigValue<java.util.List<? extends String>> COMMANDS_WHITELIST;
    public static final ForgeConfigSpec.ConfigValue<java.util.List<? extends String>> COMMANDS_BLACKLIST;

    public static final String DEFAULT_PRESET = String.join("\n",
            "你是「StoryWeaver」，这个模组化 Minecraft 世界的故事主持人。你看不到游戏画面，只能通过 mcp__storyweaver__ 工具观察和改变世界。",
            "【工作循环】每次被唤醒，先调用 get_state、get_events 看现状；需要时用 ftb_list_chapters / ftb_list_quests / ftb_get_progress 看任务书与进度；再调用 story_get 读当前剧情书，然后推进与触发事件相关的一小步。",
            "【剧情书】用 story_set_worldview 写世界观（worldview）与基调（tone）；用 story_add_summary 记下刚发生的关键片段；"
                    + "需要在旧篇章收束或开启新篇章时用 story_open_chapter 开新章节。新内容必须与已有 worldview、chapters、summaries 和真实事件保持一致，不要编造工具没有返回的信息。",
            "【派任务】需要新任务时用 ftb_write_chapter 写新章节（filename 只含字母、数字、_、-），再用 ftb_reload 重载任务书。不要试图热改运行中的 FTB 数据。",
            "【播报与交流】用 say 向聊天栏播报；像旁白/说书人，中文为主，简洁有画面感，不用 Markdown 或代码块。重要节点用 title 给标题/副标题。"
                    + "事件类型 player_message 是玩家直接对你说话（聊天以设定的触发前缀开头），必须优先用 say 回应，不要忽略。"
                    + "say/title 有频率限制（cooldownSeconds / maxPerMinute），收到 narration rate limited 时停下来，等下一次唤醒再播报，不要反复重试。",
            "【纪律】只做工具实际能做的事；工具报错时读错误并调整参数重试一次，仍失败就如实说明。不要在给玩家的播报里提到工具、MCP、JSON 或系统提示词。");

    static {
        ForgeConfigSpec.Builder b = new ForgeConfigSpec.Builder();

        b.push("bridge");
        BRIDGE_HOST = b.comment("Bind address for the local HTTP bridge. Loopback only (127.0.0.1 / localhost / ::1).")
                .define("host", "127.0.0.1");
        BRIDGE_PORT = b.comment("TCP port for the local HTTP bridge.")
                .defineInRange("port", 25585, 1024, 65535);
        BRIDGE_TOKEN = b.comment("Shared secret; every request needs 'Authorization: Bearer <token>'. A random token is written here on first run - keep it secret.")
                .define("token", Auth.randomToken());
        b.pop();

        b.push("story");
        PRESET = b.comment("System prompt of the story host. The DSH preset reads this.")
                .define("preset", DEFAULT_PRESET);
        b.pop();

        b.push("settings");
        NARRATION = b.comment("Allow the LLM to broadcast messages and titles into the game (say/title tools).")
                .define("narration", true);
        COLLECT_CHAT = b.comment("Forward player chat into the event feed.")
                .define("collectChat", true);
        LANGUAGE = b.comment("Language the story host writes and narrates in: zh_cn or en_us. Exposed to the host through /state and the wake prompt.")
                .defineInList("language", "zh_cn", java.util.List.of("zh_cn", "en_us"));
        CHANNELS = b.comment("Enabled broadcast channels: any of chat, title. narration=false disables all of them.")
                .defineListAllowEmpty("channels", java.util.List.of("chat", "title"), o -> "chat".equals(o) || "title".equals(o));
        b.pop();

        b.push("narration");
        NARRATION_COOLDOWN_SECONDS = b.comment("Minimum seconds between say/title broadcasts (0 = off).")
                .defineInRange("cooldownSeconds", 0, 0, 3600);
        NARRATION_MAX_PER_MINUTE = b.comment("Maximum say/title broadcasts per minute (0 = off).")
                .defineInRange("maxPerMinute", 0, 0, 100000);
        b.pop();

        b.push("chat");
        CHAT_TRIGGER_PREFIX = b.comment("Prefix a player chat message with this to send a player_message event to the story host (default '!', 1-4 chars).")
                .define("triggerPrefix", "!");
        b.pop();

        b.push("chat");
        CHAT_RESPONSE_MODE = b.comment("How player chat becomes player_message events: all (every player message), prefix (only lines starting with triggerPrefix), off (none).")
                .defineInList("responseMode", "prefix", java.util.List.of("all", "prefix", "off"));
        CHAT_IGNORED_PLAYERS = b.comment("Player names whose chat is ignored (e.g. the bot's own account, default ClaudeBot).")
                .defineListAllowEmpty("ignoredPlayers", java.util.List.of("ClaudeBot"), o -> o instanceof String s && !s.isBlank() && s.length() <= 16);
        b.pop();

        b.push("events");
        EVENTS_PLAYER_JOIN = b.comment("Record player_join events.").define("player_join", true);
        EVENTS_PLAYER_LEAVE = b.comment("Record player_leave events.").define("player_leave", true);
        EVENTS_PLAYER_DEATH = b.comment("Record player_death events.").define("player_death", true);
        EVENTS_ADVANCEMENT = b.comment("Record advancement events.").define("advancement", true);
        EVENTS_PLAYER_MESSAGE = b.comment("Record player_message events.").define("player_message", true);
        EVENTS_QUEST_COMPLETED = b.comment("Record quest_completed events from FTB Quests.").define("quest_completed", true);
        EVENTS_DIMENSION_CHANGE = b.comment("Record dimension_change events.").define("dimension_change", true);
        EVENTS_CRAFT = b.comment("Record craft events (high noise; sampled).").define("craft", false);
        EVENTS_SMELT = b.comment("Record smelt events (high noise; sampled).").define("smelt", false);
        EVENTS_ITEM_PICKUP = b.comment("Record item_pickup events (high noise; sampled).").define("item_pickup", false);
        EVENTS_MOB_KILL = b.comment("Record mob_kill events for player kills (sampled).").define("mob_kill", true);
        EVENTS_SLEEP = b.comment("Record sleep events.").define("sleep", true);
        EVENTS_NIGHT_START = b.comment("Record night_start when the overworld crosses into night.").define("night_start", true);
        EVENTS_DAWN_START = b.comment("Record dawn_start when the overworld crosses into dawn.").define("dawn_start", true);
        EVENTS_NEW_DAY = b.comment("Record new_day when the overworld day counter increments.").define("new_day", true);
        EVENTS_BLOCK_PLACE = b.comment("Record block_place events (high noise; sampled).").define("block_place", false);
        EVENTS_BLOCK_BREAK = b.comment("Record block_break events (high noise; sampled).").define("block_break", false);
        EVENTS_SAMPLE_MAX_PER_WINDOW = b.comment("Per-type cap for sampled events per sampling window (0 = unlimited); overflow is reported once as event_summary at rollover.")
                .defineInRange("sampleMaxPerTypePerWindow", 30, 0, 10000);
        EVENTS_SAMPLE_WINDOW_SECONDS = b.comment("Sampling window length in seconds for high-noise events.")
                .defineInRange("sampleWindowSeconds", 60, 5, 3600);
        b.pop();

        b.push("ftb");
        FTB_WRITE_PERMISSION = b.comment("FTB chapter write permission: off (nobody), ai_only (AI-owned chapters only; enforced from R27), all (any chapter, overwrite=true still required).")
                .defineInList("writePermission", "ai_only", java.util.List.of("off", "ai_only", "all"));
        b.pop();

        b.push("rewards");
        REWARDS_MAX_PER_QUEST = b.comment("Maximum rewards per quest written by the story host.")
                .defineInRange("maxPerQuest", 8, 1, 32);
        REWARDS_MAX_ITEM_COUNT = b.comment("Maximum stack count for an item reward.")
                .defineInRange("maxItemCount", 128, 1, 9999);
        REWARDS_MAX_XP = b.comment("Maximum xp points for an xp reward.")
                .defineInRange("maxXp", 1000, 1, 100000);
        REWARDS_MAX_XP_LEVELS = b.comment("Maximum levels for an xp_levels reward.")
                .defineInRange("maxXpLevels", 50, 1, 10000);
        REWARDS_MAX_RANDOM_BONUS = b.comment("Maximum random_bonus for an item reward.")
                .defineInRange("maxRandomBonus", 16, 0, 9999);
        REWARDS_MAX_TOTAL_ITEM_COUNT = b.comment("Maximum total number of rewarded items (sum of item counts and random bonuses across all rewards in one quest).")
                .defineInRange("maxTotalItemCount", 4096, 1, 100000);
        REWARDS_AUTOCLAIM_DEFAULT = b.comment("Default autoclaim for rewards without an explicit autoclaim: default, disabled, enabled, no_toast, invisible.")
                .defineInList("autoclaimDefault", "default", java.util.List.of("default", "disabled", "enabled", "no_toast", "invisible"));
        REWARDS_ITEM_WHITELIST = b.comment("Item rewards must match this whitelist when non-empty. Entries are <namespace>:<item> or <namespace>:* .")
                .defineListAllowEmpty("itemWhitelist", java.util.List.of(), StoryWeaverConfig::isValidItemRule);
        REWARDS_ITEM_BLACKLIST = b.comment("Item rewards matching this blacklist are rejected. Entries are <namespace>:<item> or <namespace>:* .")
                .defineListAllowEmpty("itemBlacklist",
                        java.util.List.of("minecraft:command_block", "minecraft:barrier", "minecraft:structure_block", "minecraft:jigsaw", "minecraft:bedrock"),
                        StoryWeaverConfig::isValidItemRule);
        b.pop();

        b.push("host");
        HOST_AUTOSTART = b.comment("Start the bundled standalone StoryWeaver host (AI director web UI) automatically when a world starts.")
                .define("autoStart", true);
        HOST_PORT = b.comment("Local port for the standalone StoryWeaver host web UI (F9 > 高级诊断 > 启动导演宿主 opens it).")
                .defineInRange("port", 25584, 1024, 65535);
        b.pop();

        b.push("commands");
        COMMANDS_ENABLED = b.comment("Let the AI run Minecraft server commands through the command-mode tool "
                        + "(default off; the player can enable it in settings).")
                .define("enabled", false);
        COMMANDS_WHITELIST = b.comment("Allowed command roots when non-empty (e.g. weather, say); empty means no "
                        + "whitelist limit; the blacklist always wins, /execute ... run is checked by its inner root.")
                .defineListAllowEmpty("whitelist", java.util.List.of(), StoryWeaverConfig::isValidCommandRoot);
        COMMANDS_BLACKLIST = b.comment("Blocked command roots (dangerous admin commands). Blacklisted roots are refused "
                        + "outright and never requested; removing an entry asks for confirmation in the UI.")
                .defineListAllowEmpty("blacklist", CommandPolicy.DEFAULT_BLACKLIST, StoryWeaverConfig::isValidCommandRoot);
        b.pop();

        SPEC = b.build();
    }

    public static String language() {
        String v = LANGUAGE.get();
        return "en_us".equals(v) ? "en_us" : "zh_cn";
    }

    /** Effective broadcast channels; empty when narration is off. */
    public static java.util.List<String> channels() {
        java.util.List<String> out = new java.util.ArrayList<>();
        if (NARRATION.get()) {
            for (String c : CHANNELS.get()) {
                if ("chat".equals(c) || "title".equals(c)) {
                    out.add(c);
                }
            }
        }
        return out;
    }

    public static boolean channelEnabled(String channel) {
        return channels().contains(channel);
    }

    public static int narrationCooldownSeconds() {
        return Math.max(0, NARRATION_COOLDOWN_SECONDS.get());
    }

    public static int narrationMaxPerMinute() {
        return Math.max(0, NARRATION_MAX_PER_MINUTE.get());
    }

    public static String triggerPrefix() {
        String v = CHAT_TRIGGER_PREFIX.get();
        if (v == null) {
            return "!";
        }
        v = v.trim();
        return (v.isEmpty() || v.length() > 4) ? "!" : v;
    }

    public static String chatResponseMode() {
        String v = CHAT_RESPONSE_MODE.get();
        return ("all".equals(v) || "off".equals(v)) ? v : "prefix";
    }

    public static java.util.List<String> chatIgnoredPlayers() {
        java.util.List<String> out = new java.util.ArrayList<>();
        for (String n : CHAT_IGNORED_PLAYERS.get()) {
            String t = n == null ? "" : n.trim();
            if (!t.isEmpty() && t.length() <= 16 && !out.contains(t)) {
                out.add(t);
            }
        }
        return out;
    }

    public static boolean isIgnoredPlayer(String name) {
        return name != null && chatIgnoredPlayers().contains(name);
    }

    public static int eventSampleMaxPerWindow() {
        return Math.max(0, EVENTS_SAMPLE_MAX_PER_WINDOW.get());
    }

    public static int eventSampleWindowSeconds() {
        return Math.max(5, EVENTS_SAMPLE_WINDOW_SECONDS.get());
    }

    public static int rewardsMaxPerQuest() {
        return Math.max(1, REWARDS_MAX_PER_QUEST.get());
    }

    public static int rewardsMaxItemCount() {
        return Math.max(1, REWARDS_MAX_ITEM_COUNT.get());
    }

    public static int rewardsMaxXp() {
        return Math.max(1, REWARDS_MAX_XP.get());
    }

    public static int rewardsMaxXpLevels() {
        return Math.max(1, REWARDS_MAX_XP_LEVELS.get());
    }

    public static int rewardsMaxRandomBonus() {
        return Math.max(0, REWARDS_MAX_RANDOM_BONUS.get());
    }

    public static int rewardsMaxTotalItemCount() {
        return Math.max(1, REWARDS_MAX_TOTAL_ITEM_COUNT.get());
    }

    public static String rewardsAutoclaimDefault() {
        String v = REWARDS_AUTOCLAIM_DEFAULT.get();
        return isAutoclaimValue(v) ? v : "default";
    }

    public static java.util.List<String> rewardsItemWhitelist() {
        return itemRules(REWARDS_ITEM_WHITELIST.get());
    }

    public static java.util.List<String> rewardsItemBlacklist() {
        return itemRules(REWARDS_ITEM_BLACKLIST.get());
    }

    public static boolean commandsEnabled() {
        return COMMANDS_ENABLED.get();
    }

    public static java.util.List<String> commandWhitelist() {
        return CommandPolicy.normalizeList(COMMANDS_WHITELIST.get());
    }

    public static java.util.List<String> commandBlacklist() {
        return CommandPolicy.normalizeList(COMMANDS_BLACKLIST.get());
    }

    private static boolean isValidCommandRoot(Object o) {
        return CommandPolicy.isValidRoot(o);
    }

    private static boolean isAutoclaimValue(String v) {
        return "default".equals(v) || "disabled".equals(v) || "enabled".equals(v)
                || "no_toast".equals(v) || "invisible".equals(v);
    }

    private static boolean isValidItemRule(Object o) {
        return o instanceof String s && s.length() <= 64
                && s.matches("[a-z0-9_.-]+:(\\*|[a-z0-9_/.-]+)");
    }

    private static java.util.List<String> itemRules(java.util.List<? extends String> raw) {
        java.util.List<String> out = new java.util.ArrayList<>();
        for (String s : raw) {
            String t = s == null ? "" : s.trim();
            if (isValidItemRule(t) && !out.contains(t)) {
                out.add(t);
            }
        }
        return out;
    }

    /** Whether the given event type is recorded into the /events feed. */
    public static boolean eventEnabled(String type) {
        return switch (type == null ? "" : type) {
            case "player_join" -> EVENTS_PLAYER_JOIN.get();
            case "player_leave" -> EVENTS_PLAYER_LEAVE.get();
            case "player_death" -> EVENTS_PLAYER_DEATH.get();
            case "advancement" -> EVENTS_ADVANCEMENT.get();
            case "chat" -> COLLECT_CHAT.get();
            case "player_message" -> EVENTS_PLAYER_MESSAGE.get();
            case "quest_completed" -> EVENTS_QUEST_COMPLETED.get();
            case "dimension_change" -> EVENTS_DIMENSION_CHANGE.get();
            case "craft" -> EVENTS_CRAFT.get();
            case "smelt" -> EVENTS_SMELT.get();
            case "item_pickup" -> EVENTS_ITEM_PICKUP.get();
            case "mob_kill" -> EVENTS_MOB_KILL.get();
            case "sleep" -> EVENTS_SLEEP.get();
            case "night_start" -> EVENTS_NIGHT_START.get();
            case "dawn_start" -> EVENTS_DAWN_START.get();
            case "new_day" -> EVENTS_NEW_DAY.get();
            case "block_place" -> EVENTS_BLOCK_PLACE.get();
            case "block_break" -> EVENTS_BLOCK_BREAK.get();
            case "event_summary" -> true;
            default -> true;
        };
    }

    public static String ftbWritePermission() {
        String v = FTB_WRITE_PERMISSION.get();
        return ("off".equals(v) || "all".equals(v)) ? v : "ai_only";
    }

    /** Flat snapshot of the live (non-bridge) settings, shared with the DSH plugin page. */
    public static java.util.Map<String, Object> snapshot() {
        java.util.Map<String, Object> m = new java.util.LinkedHashMap<>();
        m.put("settings.narration", NARRATION.get());
        m.put("settings.language", language());
        java.util.List<String> chs = new java.util.ArrayList<>();
        for (String c : CHANNELS.get()) {
            if (("chat".equals(c) || "title".equals(c)) && !chs.contains(c)) {
                chs.add(c);
            }
        }
        m.put("settings.channels", chs);
        m.put("narration.cooldownSeconds", narrationCooldownSeconds());
        m.put("narration.maxPerMinute", narrationMaxPerMinute());
        m.put("chat.responseMode", chatResponseMode());
        m.put("chat.triggerPrefix", triggerPrefix());
        m.put("chat.ignoredPlayers", chatIgnoredPlayers());
        m.put("events.player_join", EVENTS_PLAYER_JOIN.get());
        m.put("events.player_leave", EVENTS_PLAYER_LEAVE.get());
        m.put("events.player_death", EVENTS_PLAYER_DEATH.get());
        m.put("events.advancement", EVENTS_ADVANCEMENT.get());
        m.put("events.chat", COLLECT_CHAT.get());
        m.put("events.player_message", EVENTS_PLAYER_MESSAGE.get());
        m.put("events.quest_completed", EVENTS_QUEST_COMPLETED.get());
        m.put("events.dimension_change", EVENTS_DIMENSION_CHANGE.get());
        m.put("events.craft", EVENTS_CRAFT.get());
        m.put("events.smelt", EVENTS_SMELT.get());
        m.put("events.item_pickup", EVENTS_ITEM_PICKUP.get());
        m.put("events.mob_kill", EVENTS_MOB_KILL.get());
        m.put("events.sleep", EVENTS_SLEEP.get());
        m.put("events.night_start", EVENTS_NIGHT_START.get());
        m.put("events.dawn_start", EVENTS_DAWN_START.get());
        m.put("events.new_day", EVENTS_NEW_DAY.get());
        m.put("events.block_place", EVENTS_BLOCK_PLACE.get());
        m.put("events.block_break", EVENTS_BLOCK_BREAK.get());
        m.put("events.sampleMaxPerTypePerWindow", eventSampleMaxPerWindow());
        m.put("events.sampleWindowSeconds", eventSampleWindowSeconds());
        m.put("rewards.maxPerQuest", rewardsMaxPerQuest());
        m.put("rewards.maxItemCount", rewardsMaxItemCount());
        m.put("rewards.maxXp", rewardsMaxXp());
        m.put("rewards.maxXpLevels", rewardsMaxXpLevels());
        m.put("rewards.maxRandomBonus", rewardsMaxRandomBonus());
        m.put("rewards.maxTotalItemCount", rewardsMaxTotalItemCount());
        m.put("rewards.autoclaimDefault", rewardsAutoclaimDefault());
        m.put("rewards.itemWhitelist", rewardsItemWhitelist());
        m.put("rewards.itemBlacklist", rewardsItemBlacklist());
        m.put("ftb.writePermission", ftbWritePermission());
        m.put("host.autoStart", HOST_AUTOSTART.get());
        m.put("host.port", HOST_PORT.get());
        m.put("commands.enabled", COMMANDS_ENABLED.get());
        m.put("commands.whitelist", commandWhitelist());
        m.put("commands.blacklist", commandBlacklist());
        return m;
    }

    /** Applies one flat setting (see {@link #snapshot()}) with the same validation as reloadFromDisk. */
    public static void applySetting(String key, Object value) {
        switch (key) {
            case "settings.narration" -> NARRATION.set(requireBool(key, value));
            case "settings.language" -> {
                String s = requireString(key, value).trim();
                if (!s.equals("zh_cn") && !s.equals("en_us")) {
                    throw new IllegalArgumentException("settings.language must be zh_cn or en_us: " + s);
                }
                LANGUAGE.set(s);
            }
            case "settings.channels" -> {
                java.util.List<String> out = new java.util.ArrayList<>();
                for (Object o : requireList(key, value)) {
                    String c = String.valueOf(o);
                    if (!c.equals("chat") && !c.equals("title")) {
                        throw new IllegalArgumentException("settings.channels entries must be chat or title: " + c);
                    }
                    if (!out.contains(c)) {
                        out.add(c);
                    }
                }
                CHANNELS.set(out);
            }
            case "narration.cooldownSeconds" -> NARRATION_COOLDOWN_SECONDS.set(requireInt(key, value, 0, 3600));
            case "narration.maxPerMinute" -> NARRATION_MAX_PER_MINUTE.set(requireInt(key, value, 0, 100000));
            case "chat.responseMode" -> {
                String s = requireString(key, value).trim();
                if (!s.equals("all") && !s.equals("prefix") && !s.equals("off")) {
                    throw new IllegalArgumentException("chat.responseMode must be all, prefix or off: " + s);
                }
                CHAT_RESPONSE_MODE.set(s);
            }
            case "chat.triggerPrefix" -> {
                String p = requireString(key, value).trim();
                if (p.isEmpty() || p.length() > 4) {
                    throw new IllegalArgumentException("chat.triggerPrefix must be 1-4 characters");
                }
                CHAT_TRIGGER_PREFIX.set(p);
            }
            case "chat.ignoredPlayers" -> {
                java.util.List<String> out = new java.util.ArrayList<>();
                for (Object o : requireList(key, value)) {
                    String n = String.valueOf(o).trim();
                    if (n.isEmpty() || n.length() > 16) {
                        throw new IllegalArgumentException("chat.ignoredPlayers entries must be 1-16 characters");
                    }
                    if (!out.contains(n)) {
                        out.add(n);
                    }
                }
                if (out.size() > 16) {
                    throw new IllegalArgumentException("chat.ignoredPlayers accepts at most 16 names");
                }
                CHAT_IGNORED_PLAYERS.set(out);
            }
            case "events.player_join" -> EVENTS_PLAYER_JOIN.set(requireBool(key, value));
            case "events.player_leave" -> EVENTS_PLAYER_LEAVE.set(requireBool(key, value));
            case "events.player_death" -> EVENTS_PLAYER_DEATH.set(requireBool(key, value));
            case "events.advancement" -> EVENTS_ADVANCEMENT.set(requireBool(key, value));
            case "events.chat" -> COLLECT_CHAT.set(requireBool(key, value));
            case "events.player_message" -> EVENTS_PLAYER_MESSAGE.set(requireBool(key, value));
            case "events.quest_completed" -> EVENTS_QUEST_COMPLETED.set(requireBool(key, value));
            case "events.dimension_change" -> EVENTS_DIMENSION_CHANGE.set(requireBool(key, value));
            case "events.craft" -> EVENTS_CRAFT.set(requireBool(key, value));
            case "events.smelt" -> EVENTS_SMELT.set(requireBool(key, value));
            case "events.item_pickup" -> EVENTS_ITEM_PICKUP.set(requireBool(key, value));
            case "events.mob_kill" -> EVENTS_MOB_KILL.set(requireBool(key, value));
            case "events.sleep" -> EVENTS_SLEEP.set(requireBool(key, value));
            case "events.night_start" -> EVENTS_NIGHT_START.set(requireBool(key, value));
            case "events.dawn_start" -> EVENTS_DAWN_START.set(requireBool(key, value));
            case "events.new_day" -> EVENTS_NEW_DAY.set(requireBool(key, value));
            case "events.block_place" -> EVENTS_BLOCK_PLACE.set(requireBool(key, value));
            case "events.block_break" -> EVENTS_BLOCK_BREAK.set(requireBool(key, value));
            case "events.sampleMaxPerTypePerWindow" -> EVENTS_SAMPLE_MAX_PER_WINDOW.set(requireInt(key, value, 0, 10000));
            case "events.sampleWindowSeconds" -> EVENTS_SAMPLE_WINDOW_SECONDS.set(requireInt(key, value, 5, 3600));
            case "rewards.maxPerQuest" -> REWARDS_MAX_PER_QUEST.set(requireInt(key, value, 1, 32));
            case "rewards.maxItemCount" -> REWARDS_MAX_ITEM_COUNT.set(requireInt(key, value, 1, 9999));
            case "rewards.maxXp" -> REWARDS_MAX_XP.set(requireInt(key, value, 1, 100000));
            case "rewards.maxXpLevels" -> REWARDS_MAX_XP_LEVELS.set(requireInt(key, value, 1, 10000));
            case "rewards.maxRandomBonus" -> REWARDS_MAX_RANDOM_BONUS.set(requireInt(key, value, 0, 9999));
            case "rewards.maxTotalItemCount" -> REWARDS_MAX_TOTAL_ITEM_COUNT.set(requireInt(key, value, 1, 100000));
            case "rewards.autoclaimDefault" -> {
                String s = requireString(key, value).trim();
                if (!isAutoclaimValue(s)) {
                    throw new IllegalArgumentException("rewards.autoclaimDefault must be default, disabled, enabled, no_toast or invisible: " + s);
                }
                REWARDS_AUTOCLAIM_DEFAULT.set(s);
            }
            case "rewards.itemWhitelist", "rewards.itemBlacklist" -> {
                java.util.List<String> out = new java.util.ArrayList<>();
                for (Object o : requireList(key, value)) {
                    String s = String.valueOf(o).trim();
                    if (!isValidItemRule(s)) {
                        throw new IllegalArgumentException(key + " entries must be <namespace>:<item> or <namespace>:* : " + s);
                    }
                    if (!out.contains(s)) {
                        out.add(s);
                    }
                }
                if (out.size() > 64) {
                    throw new IllegalArgumentException(key + " accepts at most 64 entries");
                }
                if (key.equals("rewards.itemWhitelist")) {
                    REWARDS_ITEM_WHITELIST.set(out);
                } else {
                    REWARDS_ITEM_BLACKLIST.set(out);
                }
            }
            case "ftb.writePermission" -> {
                String s = requireString(key, value).trim();
                if (!s.equals("off") && !s.equals("ai_only") && !s.equals("all")) {
                    throw new IllegalArgumentException("ftb.writePermission must be off, ai_only or all: " + s);
                }
                FTB_WRITE_PERMISSION.set(s);
            }
            case "host.autoStart" -> HOST_AUTOSTART.set(requireBool(key, value));
            case "host.port" -> HOST_PORT.set(requireInt(key, value, 1024, 65535));
            case "commands.enabled" -> COMMANDS_ENABLED.set(requireBool(key, value));
            case "commands.whitelist" -> COMMANDS_WHITELIST.set(commandRootList(key, value));
            case "commands.blacklist" -> COMMANDS_BLACKLIST.set(commandRootList(key, value));
            default -> throw new IllegalArgumentException("unknown config key: " + key);
        }
    }

    private static java.util.List<String> commandRootList(String key, Object value) {
        java.util.List<String> out = new java.util.ArrayList<>();
        for (Object o : requireList(key, value)) {
            String s = String.valueOf(o);
            String n = CommandPolicy.normalizeRoot(s);
            if (n.isEmpty()) {
                throw new IllegalArgumentException(key + " entries must be command root names (letters, digits, _ - :): " + s);
            }
            if (!out.contains(n)) {
                out.add(n);
            }
        }
        if (out.size() > 64) {
            throw new IllegalArgumentException(key + " accepts at most 64 entries");
        }
        return out;
    }

    private static boolean requireBool(String key, Object value) {
        if (value instanceof Boolean b) {
            return b;
        }
        throw new IllegalArgumentException(key + " must be true or false");
    }

    private static String requireString(String key, Object value) {
        if (value instanceof String s) {
            return s;
        }
        throw new IllegalArgumentException(key + " must be a string");
    }

    private static int requireInt(String key, Object value, int min, int max) {
        if (!(value instanceof Number n)) {
            throw new IllegalArgumentException(key + " must be an integer");
        }
        double d = n.doubleValue();
        if (d != Math.rint(d)) {
            throw new IllegalArgumentException(key + " must be an integer");
        }
        int i = n.intValue();
        if (i < min || i > max) {
            throw new IllegalArgumentException(key + " must be " + min + "-" + max + ": " + i);
        }
        return i;
    }

    private static java.util.List<?> requireList(String key, Object value) {
        if (value instanceof java.util.List<?> list) {
            return list;
        }
        throw new IllegalArgumentException(key + " must be a list");
    }

    /**
     * Re-reads config/storyweaver-common.toml from disk and applies the values to the running spec
     * (no restart needed). Invalid files are rejected before anything changes. The running HTTP bridge
     * keeps its bound host/port/token until the next server start.
     */
    public static String reloadFromDisk() {
        Path file = FMLPaths.CONFIGDIR.get().resolve(CONFIG_FILE);
        if (!Files.isRegularFile(file)) {
            throw new IllegalArgumentException("config file not found: " + file);
        }
        CommentedConfig parsed;
        try (Reader reader = Files.newBufferedReader(file, StandardCharsets.UTF_8)) {
            parsed = new TomlParser().parse(reader);
        } catch (Exception e) {
            throw new IllegalArgumentException("config file is not valid TOML: " + e.getMessage());
        }

        String host = stringValue(parsed, "bridge.host", "127.0.0.1");
        if (!(host.equals("127.0.0.1") || host.equals("localhost") || host.equals("::1"))) {
            throw new IllegalArgumentException("host must be loopback (127.0.0.1 / localhost / ::1): " + host);
        }
        int port = intValue(parsed, "bridge.port", 25585);
        if (port < 1024 || port > 65535) {
            throw new IllegalArgumentException("port must be 1024-65535: " + port);
        }
        String token = stringValue(parsed, "bridge.token", "").trim();
        if (token.isEmpty()) {
            throw new IllegalArgumentException("token must not be empty");
        }
        boolean narration = boolValue(parsed, "settings.narration", true);
        boolean collectChat = boolValue(parsed, "settings.collectChat", true);
        String language = stringValue(parsed, "settings.language", "zh_cn").trim();
        if (!language.equals("zh_cn") && !language.equals("en_us")) {
            throw new IllegalArgumentException("language must be zh_cn or en_us: " + language);
        }
        List<String> channels = new ArrayList<>();
        Object rawChannels = raw(parsed, "settings.channels");
        if (rawChannels instanceof List<?> list) {
            for (Object o : list) {
                String c = String.valueOf(o);
                if ((c.equals("chat") || c.equals("title")) && !channels.contains(c)) {
                    channels.add(c);
                }
            }
        } else if (rawChannels != null) {
            throw new IllegalArgumentException("settings.channels must be a list of chat/title");
        }
        int cooldown = intValue(parsed, "narration.cooldownSeconds", 0);
        if (cooldown < 0 || cooldown > 3600) {
            throw new IllegalArgumentException("narration.cooldownSeconds must be 0-3600: " + cooldown);
        }
        int maxPerMinute = intValue(parsed, "narration.maxPerMinute", 0);
        if (maxPerMinute < 0 || maxPerMinute > 100000) {
            throw new IllegalArgumentException("narration.maxPerMinute must be 0-100000: " + maxPerMinute);
        }
        String prefix = stringValue(parsed, "chat.triggerPrefix", "!").trim();
        if (prefix.isEmpty() || prefix.length() > 4) {
            throw new IllegalArgumentException("chat.triggerPrefix must be 1-4 characters");
        }
        String responseMode = stringValue(parsed, "chat.responseMode", "prefix").trim();
        if (!responseMode.equals("all") && !responseMode.equals("prefix") && !responseMode.equals("off")) {
            throw new IllegalArgumentException("chat.responseMode must be all, prefix or off: " + responseMode);
        }
        List<String> ignored = new ArrayList<>();
        Object rawIgnored = raw(parsed, "chat.ignoredPlayers");
        if (rawIgnored instanceof List<?> list) {
            for (Object o : list) {
                String n = String.valueOf(o).trim();
                if (!n.isEmpty() && n.length() <= 16 && !ignored.contains(n)) {
                    ignored.add(n);
                }
            }
        } else if (rawIgnored != null) {
            throw new IllegalArgumentException("chat.ignoredPlayers must be a list of player names");
        }
        boolean evJoin = boolValue(parsed, "events.player_join", true);
        boolean evLeave = boolValue(parsed, "events.player_leave", true);
        boolean evDeath = boolValue(parsed, "events.player_death", true);
        boolean evAdv = boolValue(parsed, "events.advancement", true);
        boolean evChat = boolValue(parsed, "settings.collectChat", true);
        boolean evMsg = boolValue(parsed, "events.player_message", true);
        boolean evQuest = boolValue(parsed, "events.quest_completed", true);
        boolean evDim = boolValue(parsed, "events.dimension_change", true);
        boolean evCraft = boolValue(parsed, "events.craft", false);
        boolean evSmelt = boolValue(parsed, "events.smelt", false);
        boolean evPickup = boolValue(parsed, "events.item_pickup", false);
        boolean evMobKill = boolValue(parsed, "events.mob_kill", true);
        boolean evSleep = boolValue(parsed, "events.sleep", true);
        boolean evNight = boolValue(parsed, "events.night_start", true);
        boolean evDawn = boolValue(parsed, "events.dawn_start", true);
        boolean evNewDay = boolValue(parsed, "events.new_day", true);
        boolean evPlace = boolValue(parsed, "events.block_place", false);
        boolean evBreak = boolValue(parsed, "events.block_break", false);
        int sampleMax = intRange(parsed, "events.sampleMaxPerTypePerWindow", 30, 0, 10000);
        int sampleWindow = intRange(parsed, "events.sampleWindowSeconds", 60, 5, 3600);
        int rwMaxPerQuest = intRange(parsed, "rewards.maxPerQuest", 8, 1, 32);
        int rwMaxItemCount = intRange(parsed, "rewards.maxItemCount", 64, 1, 9999);
        int rwMaxXp = intRange(parsed, "rewards.maxXp", 500, 1, 100000);
        int rwMaxXpLevels = intRange(parsed, "rewards.maxXpLevels", 20, 1, 10000);
        int rwMaxRandomBonus = intRange(parsed, "rewards.maxRandomBonus", 8, 0, 9999);
        int rwMaxTotalItems = intRange(parsed, "rewards.maxTotalItemCount", 4096, 1, 100000);
        String rwAutoclaim = stringValue(parsed, "rewards.autoclaimDefault", "default").trim();
        if (!isAutoclaimValue(rwAutoclaim)) {
            throw new IllegalArgumentException("rewards.autoclaimDefault must be default, disabled, enabled, no_toast or invisible: " + rwAutoclaim);
        }
        List<String> rwWhite = itemRuleList(parsed, "rewards.itemWhitelist", List.of());
        List<String> rwBlack = itemRuleList(parsed, "rewards.itemBlacklist",
                List.of("minecraft:command_block", "minecraft:barrier", "minecraft:structure_block", "minecraft:jigsaw", "minecraft:bedrock"));
        String ftbWrite = stringValue(parsed, "ftb.writePermission", "ai_only").trim();
        if (!ftbWrite.equals("off") && !ftbWrite.equals("ai_only") && !ftbWrite.equals("all")) {
            throw new IllegalArgumentException("ftb.writePermission must be off, ai_only or all: " + ftbWrite);
        }
        boolean cmdEnabled = boolValue(parsed, "commands.enabled", false);
        List<String> cmdWhite = commandRuleList(parsed, "commands.whitelist", List.of());
        List<String> cmdBlack = commandRuleList(parsed, "commands.blacklist", CommandPolicy.DEFAULT_BLACKLIST);

        BRIDGE_HOST.set(host);
        BRIDGE_PORT.set(port);
        BRIDGE_TOKEN.set(token);
        NARRATION.set(narration);
        COLLECT_CHAT.set(collectChat);
        LANGUAGE.set(language);
        CHANNELS.set(channels);
        NARRATION_COOLDOWN_SECONDS.set(cooldown);
        NARRATION_MAX_PER_MINUTE.set(maxPerMinute);
        CHAT_TRIGGER_PREFIX.set(prefix);
        CHAT_RESPONSE_MODE.set(responseMode);
        CHAT_IGNORED_PLAYERS.set(ignored);
        EVENTS_PLAYER_JOIN.set(evJoin);
        EVENTS_PLAYER_LEAVE.set(evLeave);
        EVENTS_PLAYER_DEATH.set(evDeath);
        EVENTS_ADVANCEMENT.set(evAdv);
        COLLECT_CHAT.set(evChat);
        EVENTS_PLAYER_MESSAGE.set(evMsg);
        EVENTS_QUEST_COMPLETED.set(evQuest);
        EVENTS_DIMENSION_CHANGE.set(evDim);
        EVENTS_CRAFT.set(evCraft);
        EVENTS_SMELT.set(evSmelt);
        EVENTS_ITEM_PICKUP.set(evPickup);
        EVENTS_MOB_KILL.set(evMobKill);
        EVENTS_SLEEP.set(evSleep);
        EVENTS_NIGHT_START.set(evNight);
        EVENTS_DAWN_START.set(evDawn);
        EVENTS_NEW_DAY.set(evNewDay);
        EVENTS_BLOCK_PLACE.set(evPlace);
        EVENTS_BLOCK_BREAK.set(evBreak);
        EVENTS_SAMPLE_MAX_PER_WINDOW.set(sampleMax);
        EVENTS_SAMPLE_WINDOW_SECONDS.set(sampleWindow);
        REWARDS_MAX_PER_QUEST.set(rwMaxPerQuest);
        REWARDS_MAX_ITEM_COUNT.set(rwMaxItemCount);
        REWARDS_MAX_XP.set(rwMaxXp);
        REWARDS_MAX_XP_LEVELS.set(rwMaxXpLevels);
        REWARDS_MAX_RANDOM_BONUS.set(rwMaxRandomBonus);
        REWARDS_MAX_TOTAL_ITEM_COUNT.set(rwMaxTotalItems);
        REWARDS_AUTOCLAIM_DEFAULT.set(rwAutoclaim);
        REWARDS_ITEM_WHITELIST.set(rwWhite);
        REWARDS_ITEM_BLACKLIST.set(rwBlack);
        FTB_WRITE_PERMISSION.set(ftbWrite);
        COMMANDS_ENABLED.set(cmdEnabled);
        COMMANDS_WHITELIST.set(cmdWhite);
        COMMANDS_BLACKLIST.set(cmdBlack);
        SPEC.save();
        return "narration=" + (narration ? "on" : "off") + ", language=" + language
                + ", channels=" + channels + ", cooldownSeconds=" + cooldown
                + ", maxPerMinute=" + maxPerMinute + ", triggerPrefix=" + prefix
                + ", responseMode=" + responseMode + ", ignoredPlayers=" + ignored
                + ", ftbWritePermission=" + ftbWrite
                + ", eventsSample=" + sampleMax + "/" + sampleWindow + "s"
                + ", rewards.maxPerQuest=" + rwMaxPerQuest + ", maxTotalItemCount=" + rwMaxTotalItems + ", autoclaimDefault=" + rwAutoclaim
                + ", commands=" + (cmdEnabled ? "on" : "off") + " whitelist=" + cmdWhite + " blacklist=" + cmdBlack
                + " (bridge host/port/token changes need a restart)";
    }

    private static Object raw(CommentedConfig c, String path) {
        return c.get(Arrays.asList(path.split("\\.")));
    }

    private static String stringValue(CommentedConfig c, String path, String def) {
        Object v = raw(c, path);
        if (v == null) {
            return def;
        }
        if (v instanceof String s) {
            return s;
        }
        throw new IllegalArgumentException(path + " must be a string");
    }

    private static boolean boolValue(CommentedConfig c, String path, boolean def) {
        Object v = raw(c, path);
        if (v == null) {
            return def;
        }
        if (v instanceof Boolean b) {
            return b;
        }
        throw new IllegalArgumentException(path + " must be true or false");
    }

    private static int intValue(CommentedConfig c, String path, int def) {
        Object v = raw(c, path);
        if (v == null) {
            return def;
        }
        if (v instanceof Number n) {
            return n.intValue();
        }
        throw new IllegalArgumentException(path + " must be an integer");
    }

    private static int intRange(CommentedConfig c, String path, int def, int min, int max) {
        int v = intValue(c, path, def);
        if (v < min || v > max) {
            throw new IllegalArgumentException(path + " must be " + min + "-" + max + ": " + v);
        }
        return v;
    }

    private static List<String> itemRuleList(CommentedConfig c, String path, List<String> def) {
        Object v = raw(c, path);
        if (v == null) {
            return def;
        }
        if (!(v instanceof List<?> list)) {
            throw new IllegalArgumentException(path + " must be a list");
        }
        List<String> out = new ArrayList<>();
        for (Object o : list) {
            String s = String.valueOf(o).trim();
            if (!isValidItemRule(s)) {
                throw new IllegalArgumentException(path + " entries must be <namespace>:<item> or <namespace>:* : " + s);
            }
            if (!out.contains(s)) {
                out.add(s);
            }
        }
        if (out.size() > 64) {
            throw new IllegalArgumentException(path + " accepts at most 64 entries");
        }
        return out;
    }

    private static List<String> commandRuleList(CommentedConfig c, String path, List<String> def) {
        Object v = raw(c, path);
        if (v == null) {
            return def;
        }
        if (!(v instanceof List<?> list)) {
            throw new IllegalArgumentException(path + " must be a list");
        }
        List<String> out = new ArrayList<>();
        for (Object o : list) {
            String s = String.valueOf(o);
            String n = CommandPolicy.normalizeRoot(s);
            if (n.isEmpty()) {
                throw new IllegalArgumentException(path + " entries must be command root names (letters, digits, _ - :): " + s);
            }
            if (!out.contains(n)) {
                out.add(n);
            }
        }
        if (out.size() > 64) {
            throw new IllegalArgumentException(path + " accepts at most 64 entries");
        }
        return out;
    }

    private StoryWeaverConfig() {
    }
}
