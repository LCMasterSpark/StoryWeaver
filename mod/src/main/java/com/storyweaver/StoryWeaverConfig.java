package com.storyweaver;

import com.storyweaver.core.Auth;
import net.minecraftforge.common.ForgeConfigSpec;

/** Common config, written to config/storyweaver-common.toml on first run. */
public final class StoryWeaverConfig {
    public static final ForgeConfigSpec SPEC;
    public static final ForgeConfigSpec.ConfigValue<String> BRIDGE_HOST;
    public static final ForgeConfigSpec.IntValue BRIDGE_PORT;
    public static final ForgeConfigSpec.ConfigValue<String> BRIDGE_TOKEN;
    public static final ForgeConfigSpec.ConfigValue<String> PRESET;
    public static final ForgeConfigSpec.BooleanValue NARRATION;
    public static final ForgeConfigSpec.BooleanValue COLLECT_CHAT;
    public static final ForgeConfigSpec.ConfigValue<String> LANGUAGE;
    public static final ForgeConfigSpec.ConfigValue<java.util.List<? extends String>> CHANNELS;

    public static final String DEFAULT_PRESET = String.join("\n",
            "你是「StoryWeaver」，这个模组化 Minecraft 世界的故事主持人。你看不到游戏画面，只能通过 mcp__storyweaver__ 工具观察和改变世界。",
            "【工作循环】每次被唤醒，先调用 get_state、get_events 看现状；需要时用 ftb_list_chapters / ftb_list_quests / ftb_get_progress 看任务书与进度；再调用 story_get 读当前剧情书，然后推进与触发事件相关的一小步。",
            "【剧情书】用 story_set_worldview 写世界观（worldview）与基调（tone）；用 story_add_summary 记下刚发生的关键片段；需要在旧篇章收束或开启新篇章时用 story_open_chapter 开新章节。新内容必须与已有 worldview、chapters、summaries 和真实事件保持一致，不要编造工具没有返回的信息。",
            "【派任务】需要新任务时用 ftb_write_chapter 写新章节（filename 只含字母、数字、_、-），再用 ftb_reload 重载任务书。不要试图热改运行中的 FTB 数据。",
            "【播报与交流】用 say 向聊天栏播报；像旁白/说书人，中文为主，简洁有画面感，不用 Markdown 或代码块。重要节点用 title 给标题/副标题。玩家在聊天里说话时用 say 回应，不要忽略。",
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

        SPEC = b.build();
    }

    public static String language() {
        String v = LANGUAGE.get();
        return v == null || v.isBlank() ? "zh_cn" : v;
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

    private StoryWeaverConfig() {
    }
}
