package com.storyweaver;

import com.mojang.brigadier.CommandDispatcher;
import com.storyweaver.bridge.BridgeServer;
import net.minecraft.commands.CommandSourceStack;
import net.minecraft.commands.Commands;
import net.minecraft.network.chat.Component;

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
                            + "; narration: " + (StoryWeaverConfig.NARRATION.get() ? "on" : "off");
                    ctx.getSource().sendSuccess(() -> Component.literal(text), false);
                    return 1;
                })));
    }
}
