package com.storyweaver;

import com.storyweaver.bridge.BridgeServer;
import com.storyweaver.core.EventStore;
import com.storyweaver.ftb.FtbQuests;
import com.storyweaver.game.GameEvents;
import com.storyweaver.story.StoryBook;
import net.minecraftforge.common.MinecraftForge;
import net.minecraftforge.event.RegisterCommandsEvent;
import net.minecraftforge.event.server.ServerStartedEvent;
import net.minecraftforge.event.server.ServerStoppingEvent;
import net.minecraftforge.fml.ModLoadingContext;
import net.minecraftforge.fml.common.Mod;
import net.minecraftforge.fml.config.ModConfig;
import net.minecraftforge.fml.loading.FMLEnvironment;
import net.minecraftforge.server.ServerLifecycleHooks;
import net.minecraft.world.level.storage.LevelResource;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

import java.nio.file.Path;
import java.util.Map;

@Mod(StoryWeaverMod.MOD_ID)
public class StoryWeaverMod {
    public static final String MOD_ID = "storyweaver";
    public static final String VERSION = "0.4.0-beta";
    public static final int EVENT_CAPACITY = 512;
    public static final EventStore EVENTS = new EventStore(EVENT_CAPACITY);
    private static final Logger LOGGER = LogManager.getLogger(MOD_ID);
    private static volatile BridgeServer bridge;
    private static volatile StoryBook story;

    public StoryWeaverMod() {
        ModLoadingContext.get().registerConfig(ModConfig.Type.COMMON, StoryWeaverConfig.SPEC);
        MinecraftForge.EVENT_BUS.addListener(this::onRegisterCommands);
        MinecraftForge.EVENT_BUS.register(new GameEvents(EVENTS));
        MinecraftForge.EVENT_BUS.addListener(this::onServerStarted);
        MinecraftForge.EVENT_BUS.addListener(this::onServerStopping);
        if (FMLEnvironment.dist.isClient()) {
            com.storyweaver.client.ClientSetup.init();
        }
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
            Path storyFile = event.getServer().getWorldPath(LevelResource.ROOT).resolve("storyweaver").resolve("story.json");
            story = new StoryBook(storyFile, EVENTS);
            String host = StoryWeaverConfig.BRIDGE_HOST.get();
            int port = StoryWeaverConfig.BRIDGE_PORT.get();
            String token = StoryWeaverConfig.BRIDGE_TOKEN.get();
            bridge = BridgeServer.start(host, port, token, event.getServer(), EVENTS, story);
            EVENTS.add("server_started", Map.of("world", event.getServer().getWorldData().getLevelName(), "bridgePort", port));
            LOGGER.info("StoryWeaver bridge listening on http://{}:{}", host, port);
            if (StoryWeaverConfig.HOST_AUTOSTART.get()) {
                int hostPort = StoryWeaverConfig.HOST_PORT.get();
                Path gameDir = event.getServer().getServerDirectory().toPath();
                Thread starter = new Thread(() -> {
                    try {
                        StoryWeaverHost.start(gameDir, host, port, token, hostPort, false);
                    } catch (Throwable ex) {
                        LOGGER.error("StoryWeaver host auto-start failed: {}", ex.toString());
                    }
                }, "storyweaver-host-start");
                starter.setDaemon(true);
                starter.start();
            }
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
            story = null;
            LOGGER.info("StoryWeaver bridge stopped");
        }
        StoryWeaverHost.stopActive();
    }

    public static BridgeServer bridge() {
        return bridge;
    }

    public static StoryBook story() {
        return story;
    }

    /** F9 > 高级诊断 button: start the same host for the current world (idempotent) and open its web UI. */
    public static StoryWeaverHost startHostAndOpen() {
        var server = ServerLifecycleHooks.getCurrentServer();
        if (server == null) {
            throw new IllegalStateException("还没有进入世界");
        }
        return StoryWeaverHost.start(server.getServerDirectory().toPath(), StoryWeaverConfig.BRIDGE_HOST.get(),
                StoryWeaverConfig.BRIDGE_PORT.get(), StoryWeaverConfig.BRIDGE_TOKEN.get(),
                StoryWeaverConfig.HOST_PORT.get(), true);
    }

    /** Player-facing host state shown in F9 (never starts I/O on the render thread). */
    public static String hostStatusText() {
        return StoryWeaverHost.statusSummary(StoryWeaverConfig.HOST_PORT.get());
    }
}
