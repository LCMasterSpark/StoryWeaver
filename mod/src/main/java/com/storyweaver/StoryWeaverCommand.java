package com.storyweaver;

import com.mojang.brigadier.CommandDispatcher;
import com.mojang.brigadier.arguments.StringArgumentType;
import com.google.gson.JsonObject;
import com.storyweaver.bridge.BridgeServer;
import com.storyweaver.ftb.FtbAiCleanup;
import net.minecraft.commands.CommandSourceStack;
import net.minecraft.commands.Commands;
import net.minecraft.network.chat.Component;

import java.util.Map;

public final class StoryWeaverCommand {
    private StoryWeaverCommand() {
    }

    public static void register(CommandDispatcher<CommandSourceStack> dispatcher) {
        dispatcher.register(Commands.literal(StoryWeaverMod.MOD_ID)
                .then(Commands.literal("status").executes(ctx -> {
                    BridgeServer b = StoryWeaverMod.bridge();
                    String bridgeText = b != null
                            ? "bridge: http://" + b.host() + ":" + b.port() + " (bearer token required)"
                            : "bridge: not running (join a world first)";
                    String text = "StoryWeaver " + StoryWeaverMod.VERSION + "; " + bridgeText
                            + "; events: " + StoryWeaverMod.EVENTS.size()
                            + "; narration: " + (StoryWeaverConfig.NARRATION.get() ? "on" : "off")
                            + "; language: " + StoryWeaverConfig.language()
                            + "; channels: " + StoryWeaverConfig.channels()
                            + "; cooldownSeconds: " + StoryWeaverConfig.narrationCooldownSeconds()
                            + "; maxPerMinute: " + StoryWeaverConfig.narrationMaxPerMinute()
                            + "; triggerPrefix: " + StoryWeaverConfig.triggerPrefix()
                            + "; responseMode: " + StoryWeaverConfig.chatResponseMode()
                            + "; ignoredPlayers: " + StoryWeaverConfig.chatIgnoredPlayers()
                            + "; ftbWritePermission: " + StoryWeaverConfig.ftbWritePermission();
                    ctx.getSource().sendSuccess(() -> Component.literal(text), false);
                    return 1;
                }))
                .then(Commands.literal("config")
                        .then(Commands.literal("reload").executes(ctx -> {
                            try {
                                String info = StoryWeaverConfig.reloadFromDisk();
                                ctx.getSource().sendSuccess(() -> Component.literal("StoryWeaver config reloaded: " + info), false);
                                return 1;
                            } catch (RuntimeException e) {
                                ctx.getSource().sendFailure(Component.literal("StoryWeaver config reload failed: " + e.getMessage()));
                                return 0;
                            }
                        })))
                .then(Commands.literal("ask")
                        .then(Commands.argument("text", StringArgumentType.greedyString()).executes(ctx -> {
                            String text = StringArgumentType.getString(ctx, "text");
                            StoryWeaverMod.EVENTS.add("player_message", Map.of(
                                    "player", ctx.getSource().getTextName(),
                                    "message", text));
                            ctx.getSource().sendSuccess(() -> Component.literal("StoryWeaver: message queued for the story host (player_message)."), false);
                            return 1;
                        })))
                .then(Commands.literal("purge-ai")
                        .then(Commands.literal("confirm").executes(ctx -> {
                            try {
                                JsonObject result = FtbAiCleanup.purge(ctx.getSource().getServer());
                                String msg = result.get("message").getAsString();
                                ctx.getSource().sendSuccess(() -> Component.literal("StoryWeaver: " + msg), false);
                                return 1;
                            } catch (RuntimeException e) {
                                ctx.getSource().sendFailure(Component.literal("StoryWeaver 清理 AI 内容失败：" + e.getMessage()));
                                return 0;
                            }
                        }))));
    }
}
