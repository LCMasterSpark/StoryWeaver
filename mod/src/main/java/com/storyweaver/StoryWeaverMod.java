package com.storyweaver;

import net.minecraftforge.common.MinecraftForge;
import net.minecraftforge.event.RegisterCommandsEvent;
import net.minecraftforge.fml.common.Mod;

@Mod(StoryWeaverMod.MOD_ID)
public final class StoryWeaverMod {
    public static final String MOD_ID = "storyweaver";
    public static final String VERSION = "0.1.0";

    public StoryWeaverMod() {
        MinecraftForge.EVENT_BUS.addListener(this::onRegisterCommands);
    }

    private void onRegisterCommands(RegisterCommandsEvent event) {
        StoryWeaverCommand.register(event.getDispatcher());
    }
}
