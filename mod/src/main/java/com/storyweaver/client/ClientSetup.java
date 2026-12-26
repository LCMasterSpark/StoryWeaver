package com.storyweaver.client;

import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraftforge.client.event.RegisterKeyMappingsEvent;
import net.minecraftforge.common.MinecraftForge;
import net.minecraftforge.event.TickEvent;
import net.minecraftforge.fml.javafmlmod.FMLJavaModLoadingContext;
import org.lwjgl.glfw.GLFW;

/** Client-only setup: the F9 hotkey that opens the StoryWeaver config page (YSM/TaCZ-style, no Mods-menu entry). */
public final class ClientSetup {
    public static final KeyMapping CONFIG_KEY =
            new KeyMapping("key.storyweaver.config", GLFW.GLFW_KEY_F9, "key.categories.storyweaver");

    public static void init() {
        var modBus = FMLJavaModLoadingContext.get().getModEventBus();
        modBus.addListener(ClientSetup::onRegisterKeys);
        MinecraftForge.EVENT_BUS.addListener(ClientSetup::onClientTick);
    }

    private static void onRegisterKeys(RegisterKeyMappingsEvent event) {
        event.register(CONFIG_KEY);
    }

    private static void onClientTick(TickEvent.ClientTickEvent event) {
        if (event.phase != TickEvent.Phase.END) {
            return;
        }
        Minecraft mc = Minecraft.getInstance();
        if (mc.screen != null || mc.player == null) {
            return;
        }
        if (CONFIG_KEY.consumeClick()) {
            mc.setScreen(new StoryWeaverConfigScreen());
        }
    }

    private ClientSetup() {
    }
}
