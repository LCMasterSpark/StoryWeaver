package com.storyweaver.game;

import com.storyweaver.StoryWeaverConfig;
import com.storyweaver.core.ChatPolicy;
import com.storyweaver.core.EventSampler;
import com.storyweaver.core.EventStore;
import net.minecraft.advancements.Advancement;
import net.minecraft.advancements.DisplayInfo;
import net.minecraft.core.BlockPos;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.boss.enderdragon.EnderDragon;
import net.minecraft.world.entity.boss.wither.WitherBoss;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraftforge.event.ServerChatEvent;
import net.minecraftforge.event.TickEvent;
import net.minecraftforge.event.entity.living.LivingDeathEvent;
import net.minecraftforge.event.entity.player.AdvancementEvent;
import net.minecraftforge.event.entity.player.PlayerEvent;
import net.minecraftforge.event.entity.player.PlayerSleepInBedEvent;
import net.minecraftforge.event.level.BlockEvent;
import net.minecraftforge.eventbus.api.SubscribeEvent;
import net.minecraftforge.registries.ForgeRegistries;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Game event collection: player lifecycle, death/advancement/chat, plus R28 awareness (dimension,
 * craft, smelt, pickup, mob kill, sleep, night/dawn/new day, block place/break). High-noise types are
 * sampled per window and summarized once as event_summary.
 */
public final class GameEvents {
    private static final Set<String> HIGH_NOISE = Set.of("craft", "smelt", "item_pickup", "mob_kill", "block_place", "block_break");
    private static final long NIGHT_START = 13000L;
    private static final long DAWN_START = 23000L;
    private final EventStore events;
    private final EventSampler sampler = new EventSampler();
    private long lastDay = -1L;
    private boolean inNight;
    private boolean inDawn;

    public GameEvents(EventStore events) {
        this.events = events;
    }

    /** Records a configured event; returns false when disabled or sampled out. */
    private boolean record(String type, Map<String, Object> data) {
        if (!StoryWeaverConfig.eventEnabled(type)) {
            return false;
        }
        if (HIGH_NOISE.contains(type) && !sampler.allow(type, System.currentTimeMillis(), StoryWeaverConfig.eventSampleMaxPerWindow())) {
            return false;
        }
        events.add(type, data);
        return true;
    }

    private static String itemId(ItemStack stack) {
        ResourceLocation rl = ForgeRegistries.ITEMS.getKey(stack.getItem());
        return rl == null ? "unknown" : rl.toString();
    }

    private static String blockId(BlockState state) {
        ResourceLocation rl = ForgeRegistries.BLOCKS.getKey(state.getBlock());
        return rl == null ? "unknown" : rl.toString();
    }

    private static String entityId(Entity entity) {
        ResourceLocation rl = ForgeRegistries.ENTITY_TYPES.getKey(entity.getType());
        return rl == null ? "unknown" : rl.toString();
    }

    private static Map<String, Object> stackData(ServerPlayer p, ItemStack stack) {
        Map<String, Object> d = new LinkedHashMap<>();
        d.put("player", p.getGameProfile().getName());
        d.put("item", itemId(stack));
        d.put("count", stack.getCount());
        return d;
    }

    @SubscribeEvent
    public void onLogin(PlayerEvent.PlayerLoggedInEvent event) {
        if (event.getEntity() instanceof ServerPlayer p) {
            record("player_join", Map.of("player", p.getGameProfile().getName(), "uuid", p.getUUID().toString()));
        }
    }

    @SubscribeEvent
    public void onLogout(PlayerEvent.PlayerLoggedOutEvent event) {
        if (event.getEntity() instanceof ServerPlayer p) {
            record("player_leave", Map.of("player", p.getGameProfile().getName(), "uuid", p.getUUID().toString()));
        }
    }

    @SubscribeEvent
    public void onDeath(LivingDeathEvent event) {
        Entity entity = event.getEntity();
        if (entity instanceof ServerPlayer p) {
            record("player_death", Map.of(
                    "player", p.getGameProfile().getName(),
                    "uuid", p.getUUID().toString(),
                    "cause", event.getSource().getMsgId()));
            return;
        }
        if (entity != null && event.getSource().getEntity() instanceof ServerPlayer killer) {
            Map<String, Object> d = new LinkedHashMap<>();
            d.put("player", killer.getGameProfile().getName());
            d.put("entity", entityId(entity));
            d.put("name", entity.getDisplayName().getString());
            d.put("boss", entity instanceof WitherBoss || entity instanceof EnderDragon
                    || (entity instanceof LivingEntity le && le.getMaxHealth() >= 100.0F));
            d.put("cause", event.getSource().getMsgId());
            record("mob_kill", d);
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
            record("advancement", data);
        }
    }

    @SubscribeEvent
    public void onChat(ServerChatEvent event) {
        String raw = event.getRawText();
        String player = event.getUsername();
        if (StoryWeaverConfig.isIgnoredPlayer(player)) {
            return;
        }
        if (StoryWeaverConfig.eventEnabled("player_message")) {
            String message = ChatPolicy.messageFor(raw, StoryWeaverConfig.chatResponseMode(), StoryWeaverConfig.triggerPrefix());
            if (message != null) {
                events.add("player_message", Map.of("player", player, "message", message));
            }
        }
        if (StoryWeaverConfig.eventEnabled("chat")) {
            events.add("chat", Map.of("player", player, "message", raw));
        }
    }

    @SubscribeEvent
    public void onDimensionChange(PlayerEvent.PlayerChangedDimensionEvent event) {
        if (event.getEntity() instanceof ServerPlayer p) {
            Map<String, Object> d = new LinkedHashMap<>();
            d.put("player", p.getGameProfile().getName());
            d.put("from", event.getFrom().location().toString());
            d.put("to", event.getTo().location().toString());
            record("dimension_change", d);
        }
    }

    @SubscribeEvent
    public void onCraft(PlayerEvent.ItemCraftedEvent event) {
        if (event.getEntity() instanceof ServerPlayer p && event.getCrafting() != null && !event.getCrafting().isEmpty()) {
            record("craft", stackData(p, event.getCrafting()));
        }
    }

    @SubscribeEvent
    public void onSmelt(PlayerEvent.ItemSmeltedEvent event) {
        if (event.getEntity() instanceof ServerPlayer p && event.getSmelting() != null && !event.getSmelting().isEmpty()) {
            record("smelt", stackData(p, event.getSmelting()));
        }
    }

    @SubscribeEvent
    public void onPickup(PlayerEvent.ItemPickupEvent event) {
        if (event.getEntity() instanceof ServerPlayer p && event.getStack() != null && !event.getStack().isEmpty()) {
            record("item_pickup", stackData(p, event.getStack()));
        }
    }

    @SubscribeEvent
    public void onPlace(BlockEvent.EntityPlaceEvent event) {
        if (event.getEntity() instanceof ServerPlayer p) {
            record("block_place", Map.of("player", p.getGameProfile().getName(), "block", blockId(event.getPlacedBlock())));
        }
    }

    @SubscribeEvent
    public void onBreak(BlockEvent.BreakEvent event) {
        if (event.getPlayer() instanceof ServerPlayer p) {
            record("block_break", Map.of("player", p.getGameProfile().getName(), "block", blockId(event.getState())));
        }
    }

    @SubscribeEvent
    public void onSleep(PlayerSleepInBedEvent event) {
        if (event.getEntity() instanceof ServerPlayer p) {
            Map<String, Object> d = new LinkedHashMap<>();
            d.put("player", p.getGameProfile().getName());
            BlockPos pos = event.getPos();
            if (pos != null) {
                d.put("pos", pos.getX() + "," + pos.getY() + "," + pos.getZ());
            }
            if (event.getResultStatus() != null) {
                d.put("result", event.getResultStatus().name());
            }
            record("sleep", d);
        }
    }

    @SubscribeEvent
    public void onTick(TickEvent.ServerTickEvent event) {
        if (event.phase != TickEvent.Phase.END) {
            return;
        }
        MinecraftServer server = event.getServer();
        if (server == null) {
            return;
        }
        long now = System.currentTimeMillis();
        List<Map<String, Object>> summaries = sampler.rollover(now, StoryWeaverConfig.eventSampleWindowSeconds());
        for (Map<String, Object> summary : summaries) {
            events.add("event_summary", summary);
        }
        Level overworld = server.overworld();
        if (overworld == null) {
            return;
        }
        long total = overworld.getDayTime();
        long day = total / 24000L;
        long timeOfDay = Math.floorMod(total, 24000L);
        if (lastDay < 0L) {
            lastDay = day;
            inNight = timeOfDay >= NIGHT_START && timeOfDay < DAWN_START;
            inDawn = timeOfDay >= DAWN_START;
            return;
        }
        boolean nightNow = timeOfDay >= NIGHT_START && timeOfDay < DAWN_START;
        boolean dawnNow = timeOfDay >= DAWN_START;
        if (nightNow && !inNight) {
            Map<String, Object> d = new LinkedHashMap<>();
            d.put("day", day);
            d.put("timeOfDay", timeOfDay);
            record("night_start", d);
        }
        if (dawnNow && !inDawn) {
            Map<String, Object> d = new LinkedHashMap<>();
            d.put("day", day);
            d.put("timeOfDay", timeOfDay);
            record("dawn_start", d);
        }
        inNight = nightNow;
        inDawn = dawnNow;
        if (day != lastDay) {
            Map<String, Object> d = new LinkedHashMap<>();
            d.put("day", day);
            d.put("previousDay", lastDay);
            record("new_day", d);
            lastDay = day;
        }
    }
}
