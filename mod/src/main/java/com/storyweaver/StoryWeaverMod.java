package com.storyweaver;

import com.storyweaver.bridge.BridgeServer;
import com.storyweaver.core.EventStore;
import com.storyweaver.ftb.FtbQuests;
import com.storyweaver.game.GameEvents;
import net.minecraftforge.common.MinecraftForge;
import net.minecraftforge.event.RegisterCommandsEvent;
import net.minecraftforge.event.server.ServerStartedEvent;
import net.minecraftforge.event.server.ServerStoppingEvent;
import net.minecraftforge.fml.ModLoadingContext;
import net.minecraftforge.fml.common.Mod;
import net.minecraftforge.fml.config.ModConfig;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

import java.util.Map;

@Mod(StoryWeaverMod.MOD_ID)
public class StoryWeaverMod {
    public static final String MOD_ID = "storyweaver";
    public static final String VERSION = "0.1.0";
    public static final int EVENT_CAPACITY = 512;
    public static final EventStore EVENTS = new EventStore(EVENT_CAPACITY);
    private static final Logger LOGGER = LogManager.getLogger(MOD_ID);
    private static volatile BridgeServer bridge;

    public StoryWeaverMod() {
        ModLoadingContext.get().registerConfig(ModConfig.Type.COMMON, StoryWeaverConfig.SPEC);
        MinecraftForge.EVENT_BUS.addListener(this::onRegisterCommands);
        MinecraftForge.EVENT_BUS.register(new GameEvents(EVENTS));
        MinecraftForge.EVENT_BUS.addListener(this::onServerStarted);
        MinecraftForge.EVENT_BUS.addListener(this::onServerStopping);
        LOGGER.info("StoryWeaver {} loaded", VERSION);
    }

    private void onRegisterCommands(RegisterCommandsEvent event) {
        StoryWeaverCommand.register(event.getDispatcher());
    }

    private void onServerStarted(ServerStartedEvent event) {
        if (FtbQuests.hookCompletionEvents(EVENTS)) {
            LOGGER.info("StoryWeaver hooked FTB Quests quest_completed events");
        } else {
            LOGGER.info("StoryWeaver: FTB Quests completion events not available (FTB Quests not installed?)");
        }
        try {
            String host = StoryWeaverConfig.BRIDGE_HOST.get();
            int port = StoryWeaverConfig.BRIDGE_PORT.get();
            String token = StoryWeaverConfig.BRIDGE_TOKEN.get();
            bridge = BridgeServer.start(host, port, token, event.getServer(), EVENTS);
            EVENTS.add("server_started", Map.of("world", event.getServer().getWorldData().getLevelName(), "bridgePort", port));
            LOGGER.info("StoryWeaver bridge listening on http://{}:{}", host, port);
        } catch (Exception e) {
            bridge = null;
            LOGGER.error("StoryWeaver bridge failed to start: {}", e.toString());
        }
    }

    private void onServerStopping(ServerStoppingEvent event) {
        BridgeServer current = bridge;
        if (current != null) {
            bridge = null;
            current.stop();
            LOGGER.info("StoryWeaver bridge stopped");
        }
    }

    public static BridgeServer bridge() {
        return bridge;
    }
}
