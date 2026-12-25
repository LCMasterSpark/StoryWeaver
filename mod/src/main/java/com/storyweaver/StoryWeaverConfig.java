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
                .define("preset", "You are the StoryWeaver host for this FTB playthrough. Follow the world as the player plays, develop the setting, hand out quests, write story beats, narrate and talk with the player. Only use the tools you are given.");
        b.pop();

        b.push("settings");
        NARRATION = b.comment("Allow the LLM to broadcast messages and titles into the game (say/title tools).")
                .define("narration", true);
        COLLECT_CHAT = b.comment("Forward player chat into the event feed.")
                .define("collectChat", true);
        b.pop();

        SPEC = b.build();
    }

    private StoryWeaverConfig() {
    }
}
