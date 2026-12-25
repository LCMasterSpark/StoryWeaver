package com.storyweaver;

import com.mojang.brigadier.CommandDispatcher;
import net.minecraft.commands.CommandSourceStack;
import net.minecraft.commands.Commands;
import net.minecraft.network.chat.Component;

public final class StoryWeaverCommand {
    private StoryWeaverCommand() {
    }

    public static void register(CommandDispatcher<CommandSourceStack> dispatcher) {
        dispatcher.register(Commands.literal(StoryWeaverMod.MOD_ID)
                .then(Commands.literal("status").executes(context -> {
                    context.getSource().sendSuccess(
                            () -> Component.literal("StoryWeaver " + StoryWeaverMod.VERSION + " loaded; bridge not connected yet"),
                            false);
                    return 1;
                })));
    }
}
