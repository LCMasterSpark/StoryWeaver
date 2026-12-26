package com.storyweaver;

import com.electronwill.nightconfig.core.CommentedConfig;
import com.electronwill.nightconfig.toml.TomlParser;
import com.storyweaver.core.Auth;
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
    public static final ForgeConfigSpec.ConfigValue<String> LANGUAGE;
    public static final ForgeConfigSpec.ConfigValue<java.util.List<? extends String>> CHANNELS;

    public static final String DEFAULT_PRESET = String.join("\n",
            "你是「StoryWeaver」，这个模组化 Minecraft 世界的故事主持人。你看不到游戏画面，只能通过 mcp__storyweaver__ 工具观察和改变世界。",
            "【工作循环】每次被唤醒，先调用 get_state、get_events 看现状；需要时用 ftb_list_chapters / ftb_list_quests / ftb_get_progress 看任务书与进度；再调用 story_get 读当前剧情书，然后推进与触发事件相关的一小步。",
            "【剧情书】用 story_set_worldview 写世界观（worldview）与基调（tone）；用 story_add_summary 记下刚发生的关键片段；需要在旧篇章收束或开启新篇章时用 story_open_chapter 开新章节。新内容必须与已有 worldview、chapters、summaries 和真实事件保持一致，不要编造工具没有返回的信息。",
            "【派任务】需要新任务时用 ftb_write_chapter 写新章节（filename 只含字母、数字、_、-），再用 ftb_reload 重载任务书。不要试图热改运行中的 FTB 数据。",
            "【播报与交流】用 say 向聊天栏播报；像旁白/说书人，中文为主，简洁有画面感，不用 Markdown 或代码块。重要节点用 title 给标题/副标题。事件类型 player_message 是玩家直接对你说话（聊天以设定的触发前缀开头），必须优先用 say 回应，不要忽略。say/title 有频率限制（cooldownSeconds / maxPerMinute），收到 narration rate limited 时停下来，等下一次唤醒再播报，不要反复重试。",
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
        SPEC.save();
        return "narration=" + (narration ? "on" : "off") + ", language=" + language
                + ", channels=" + channels + ", cooldownSeconds=" + cooldown
                + ", maxPerMinute=" + maxPerMinute + ", triggerPrefix=" + prefix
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

    private StoryWeaverConfig() {
    }
}
