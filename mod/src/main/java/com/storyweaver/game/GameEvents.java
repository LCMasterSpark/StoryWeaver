package com.storyweaver.game;

import com.storyweaver.StoryWeaverConfig;
import com.storyweaver.core.ChatTrigger;
import com.storyweaver.core.EventStore;
import net.minecraft.advancements.Advancement;
import net.minecraft.advancements.DisplayInfo;
import net.minecraft.server.level.ServerPlayer;
import net.minecraftforge.event.ServerChatEvent;
import net.minecraftforge.event.entity.living.LivingDeathEvent;
import net.minecraftforge.event.entity.player.AdvancementEvent;
import net.minecraftforge.event.entity.player.PlayerEvent;
import net.minecraftforge.eventbus.api.SubscribeEvent;

import java.util.LinkedHashMap;
import java.util.Map;

/** Minimal game event collection: join/leave, death, advancement, chat. */
public final class GameEvents {
    private final EventStore events;

    public GameEvents(EventStore events) {
        this.events = events;
    }

    @SubscribeEvent
    public void onLogin(PlayerEvent.PlayerLoggedInEvent event) {
        if (event.getEntity() instanceof ServerPlayer p) {
            events.add("player_join", Map.of("player", p.getGameProfile().getName(), "uuid", p.getUUID().toString()));
        }
    }

    @SubscribeEvent
    public void onLogout(PlayerEvent.PlayerLoggedOutEvent event) {
        if (event.getEntity() instanceof ServerPlayer p) {
            events.add("player_leave", Map.of("player", p.getGameProfile().getName(), "uuid", p.getUUID().toString()));
        }
    }

    @SubscribeEvent
    public void onDeath(LivingDeathEvent event) {
        if (event.getEntity() instanceof ServerPlayer p) {
            events.add("player_death", Map.of(
                    "player", p.getGameProfile().getName(),
                    "uuid", p.getUUID().toString(),
                    "cause", event.getSource().getMsgId()));
        }
    }

    @SubscribeEvent
    public void onAdvancement(AdvancementEvent.AdvancementEarnEvent event) {
        if (event.getEntity() instanceof ServerPlayer p) {
            Advancement advancement = event.getAdvancement();
            DisplayInfo display = advancement.getDisplay();
            Map<String, Object> data = new LinkedHashMap<>();
            data.put("player", p.getGameProfile().getName());
            data.put("advancement", advancement.getId().toString());
            data.put("title", display != null ? display.getTitle().getString() : advancement.getId().getPath());
            events.add("advancement", data);
        }
    }

    @SubscribeEvent
    public void onChat(ServerChatEvent event) {
        String raw = event.getRawText();
        String message = ChatTrigger.extract(raw, StoryWeaverConfig.triggerPrefix());
        if (message != null) {
            events.add("player_message", Map.of("player", event.getUsername(), "message", message));
        }
        if (!StoryWeaverConfig.COLLECT_CHAT.get()) {
            return;
        }
        events.add("chat", Map.of("player", event.getUsername(), "message", raw));
    }
}
