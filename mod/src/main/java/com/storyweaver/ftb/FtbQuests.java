package com.storyweaver.ftb;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.storyweaver.core.EventStore;
import java.util.Locale;
import net.minecraft.world.level.storage.LevelResource;
import net.minecraft.resources.ResourceLocation;
import net.minecraftforge.registries.ForgeRegistries;
import com.storyweaver.StoryWeaverConfig;
import net.minecraft.commands.CommandSourceStack;
import net.minecraft.network.chat.Component;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

import java.io.IOException;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Proxy;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.lang.reflect.Method;
import java.util.Collection;
import java.util.HashMap;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Read-only view of the FTB Quests chapter / quest / progress data.
 *
 * FTB Quests is an optional runtime dependency: it lives in run/mods and is not on this mod's
 * compile classpath, so every FTB class is looked up lazily through reflection. When FTB Quests
 * is missing or has not loaded a quest file yet, callers get {@link Unavailable} and the bridge
 * answers 503 with a readable reason instead of failing to boot.
 */
public final class FtbQuests {
    private static final String SERVER_FILE_CLASS = "dev.ftb.mods.ftbquests.quest.ServerQuestFile";

    private FtbQuests() {
    }

    /** FTB Quests is absent, or its server quest file is not loaded yet. */
    public static final class Unavailable extends RuntimeException {
        public Unavailable(String message) {
            super(message);
        }
    }

    /** The caller asked for an unknown chapter or an offline player. */
    public static final class BadQuery extends RuntimeException {
        public BadQuery(String message) {
            super(message);
        }
    }

    // ---- endpoints ----

    public static JsonObject chapters() {
        return chapters(null);
    }

    public static JsonObject chapters(MinecraftServer server) {
        Object file = file();
        JsonObject manifest = manifestOrNull(server);
        JsonArray arr = new JsonArray();
        for (Object chapter : chapters(file)) {
            arr.add(chapterJson(chapter, manifest));
        }
        JsonObject out = new JsonObject();
        out.addProperty("ok", true);
        out.add("chapters", arr);
        out.add("groups", groupsJson(file));
        return out;
    }

    /** R33: chapter groups (大章 / 任务线组) currently defined in chapter_groups.snbt. */
    private static JsonArray groupsJson(Object file) {
        JsonArray out = new JsonArray();
        Object groups = safeInvoke(file, "getChapterGroups");
        if (groups instanceof Iterable<?> it) {
            for (Object g : it) {
                String code = normCode(String.valueOf(safeInvoke(g, "getCodeString")));
                if (isUngroupedCode(code)) {
                    continue;
                }
                JsonObject o = new JsonObject();
                o.addProperty("id", String.valueOf(safeInvoke(g, "getId")));
                o.addProperty("code", code);
                Object t = safeInvoke(g, "getRawTitle");
                o.addProperty("title", t == null ? "" : String.valueOf(t));
                Object cs = safeInvoke(g, "getChapters");
                o.addProperty("chapterCount", cs instanceof Collection<?> c ? c.size() : 0);
                out.add(o);
            }
        }
        return out;
    }

    /** The zero code is FTB's implicit default group ("未分组"), which chapter_groups.snbt never lists. */
    private static boolean isUngroupedCode(String code) {
        return code == null || code.isEmpty() || code.matches("0+");
    }

    /** R32: registered item catalog plus item ids already used as rewards in the loaded book. */
    public static JsonObject items(String namespace, String query, int limit) {
        Object file = file();
        List<String> ids = new ArrayList<>();
        for (ResourceLocation id : ForgeRegistries.ITEMS.getKeys()) {
            if (isUsableRewardItem(id)) {
                ids.add(id.toString());
            }
        }
        Map<String, Integer> usage = new HashMap<>();
        try {
            for (Object chapter : (List<?>) invoke(file, "getAllChapters")) {
                for (Object quest : (Iterable<?>) invoke(chapter, "getQuests")) {
                    for (Object reward : (Iterable<?>) invoke(quest, "getRewards")) {
                        collectRewardItem(reward, usage);
                    }
                }
            }
            for (Object table : (Iterable<?>) invoke(file, "getRewardTables")) {
                for (Object weighted : (Iterable<?>) invoke(table, "getWeightedRewards")) {
                    Object reward = invoke(weighted, "getReward");
                    if (reward != null) {
                        collectRewardItem(reward, usage);
                    }
                }
            }
        } catch (RuntimeException e) {
            LOGGER.warn("could not collect existing reward items: {}", e.toString());
        }
        usage.keySet().removeIf(id -> {
            try {
                return !isUsableRewardItem(new ResourceLocation(id));
            } catch (Exception e) {
                return true;
            }
        });
        return ItemCatalog.build(ids, usage, namespace, query, limit);
    }

    private static Boolean translationsAvailable;
    private static boolean translationsAvailable() {
        if (translationsAvailable == null) {
            try {
                Item diamond = ForgeRegistries.ITEMS.getValue(new ResourceLocation("minecraft:diamond"));
                String name = diamond == null ? "" : new ItemStack(diamond).getHoverName().getString();
                translationsAvailable = !name.isEmpty() && !name.startsWith("item.minecraft.");
            } catch (RuntimeException e) { translationsAvailable = false; }
        }
        return translationsAvailable;
    }
    private static boolean isUsableRewardItem(ResourceLocation rl) {
        String id = rl.toString();
        if (ItemCatalog.isSuspiciousItemId(id)) return false;
        Item item = ForgeRegistries.ITEMS.getValue(rl);
        if (item == null) return false;
        if (!translationsAvailable()) return true;
        try {
            String display = new ItemStack(item).getHoverName().getString();
            return !ItemCatalog.isSuspiciousDisplayName(display);
        } catch (RuntimeException e) { return true; }
    }

    /** R34: registered entity-type catalog (namespace/query filter) for modded content perception. */
    public static JsonObject entities(String namespace, String query, int limit) {
        List<String> ids = new ArrayList<>();
        for (ResourceLocation id : ForgeRegistries.ENTITY_TYPES.getKeys()) {
            ids.add(id.toString());
        }
        return ItemCatalog.registry(ids, namespace, query, limit);
    }

    private static void collectRewardItem(Object reward, Map<String, Integer> usage) {
        if (reward == null || !reward.getClass().getName().endsWith("ItemReward")) {
            return;
        }
        Object stack = invoke(reward, "getItem");
        if (!(stack instanceof ItemStack itemStack) || itemStack.isEmpty()) {
            return;
        }
        ResourceLocation key = ForgeRegistries.ITEMS.getKey(itemStack.getItem());
        if (key != null) {
            usage.merge(key.toString(), 1, Integer::sum);
        }
    }

    public static JsonObject quests(Long chapterId) {
        Object file = file();
        List<?> chapters = chapters(file);
        JsonArray arr = new JsonArray();
        if (chapterId != null) {
            Object match = null;
            for (Object chapter : chapters) {
                if (id(chapter) == chapterId) {
                    match = chapter;
                    break;
                }
            }
            if (match == null) {
                throw new BadQuery("unknown chapter: " + chapterId + " (use ftb_list_chapters to see valid ids)");
            }
            for (Object quest : (List<?>) invoke(match, "getQuests")) {
                arr.add(questJson(quest));
            }
        } else {
            for (Object chapter : chapters) {
                for (Object quest : (List<?>) invoke(chapter, "getQuests")) {
                    arr.add(questJson(quest));
                }
            }
        }
        JsonObject out = new JsonObject();
        out.addProperty("ok", true);
        if (chapterId != null) {
            out.addProperty("chapter", chapterId);
        }
        out.add("quests", arr);
        return out;
    }

    /**
     * Chapter lookup by its 16-hex code. LLM tool arguments pass through JS numbers,
     * so a 64-bit id above 2^53 gets rounded; the code string survives exactly.
     */
    public static JsonObject questsByCode(String code) {
        if (code == null || code.isBlank()) {
            throw new BadQuery("code must be a non-empty chapter code");
        }
        String wanted = code.trim();
        for (Object chapter : chapters(file())) {
            if (wanted.equalsIgnoreCase(String.valueOf(invoke(chapter, "getCodeString")))) {
                return quests(id(chapter));
            }
        }
        throw new BadQuery("unknown chapter code: " + wanted + " (use ftb_list_chapters to see valid codes)");
    }

    /** R37: paged whole-book read for the AI's first pass (chapters -> quests -> tasks). */
    public static JsonObject book(int offset, int limit) {
        return book(offset, limit, null);
    }

    public static JsonObject book(int offset, int limit, MinecraftServer server) {
        Object file = file();
        JsonObject manifest = manifestOrNull(server);
        List<?> all = chapters(file);
        int total = all.size();
        int start = Math.max(0, Math.min(offset, total));
        int size = Math.max(1, Math.min(8, limit <= 0 ? 3 : limit));
        int end = Math.min(total, start + size);
        JsonArray arr = new JsonArray();
        int totalQuests = 0;
        for (int ci = 0; ci < total; ci++) {
            Object chapter = all.get(ci);
            List<?> qs = (List<?>) invoke(chapter, "getQuests");
            totalQuests += qs.size();
            if (ci >= start && ci < end) {
                arr.add(bookChapter(chapter, qs, manifest));
            }
        }
        JsonObject out = new JsonObject();
        out.addProperty("ok", true);
        out.addProperty("totalChapters", total);
        out.addProperty("totalQuests", totalQuests);
        out.addProperty("offset", start);
        out.addProperty("limit", size);
        out.addProperty("returned", Math.max(0, end - start));
        out.addProperty("nextOffset", end);
        out.addProperty("done", end >= total);
        out.add("chapters", arr);
        return out;
    }

    private static JsonObject bookChapter(Object chapter, List<?> quests, JsonObject manifest) {
        JsonObject o = new JsonObject();
        o.addProperty("code", String.valueOf(invoke(chapter, "getCodeString")));
        o.addProperty("title", title(chapter));
        o.addProperty("subtitle", lines(safeInvoke(chapter, "getRawSubtitle")));
        decorateChapter(o, chapter, manifest);
        Object g = safeInvoke(chapter, "getGroup");
        if (g != null) {
            String gc = normCode(String.valueOf(safeInvoke(g, "getCodeString")));
            if (!isUngroupedCode(gc)) {
                JsonObject group = new JsonObject();
                group.addProperty("code", gc);
                group.addProperty("title", title(g));
                o.add("group", group);
            }
        }
        JsonArray arr = new JsonArray();
        for (Object quest : quests) {
            arr.add(bookQuest(quest));
        }
        o.add("quests", arr);
        return o;
    }

    private static JsonObject bookQuest(Object quest) {
        JsonObject o = new JsonObject();
        o.addProperty("code", String.valueOf(invoke(quest, "getCodeString")));
        o.addProperty("title", title(quest));
        Object subtitle = safeInvoke(quest, "getRawSubtitle");
        if (subtitle != null) {
            o.addProperty("subtitle", lines(subtitle));
        }
        Object desc = safeInvoke(quest, "getRawDescription");
        if (desc != null) {
            String text = lines(desc);
            if (!text.isEmpty()) {
                o.addProperty("description", text);
            }
        }
        JsonArray deps = new JsonArray();
        for (String d : dependencyCodes(quest)) {
            deps.add(d);
        }
        o.add("dependencies", deps);
        Object optional = safeInvoke(quest, "isOptional");
        if (optional instanceof Boolean b && b) {
            o.addProperty("optional", true);
        }
        Object invisible = safeInvoke(quest, "isInvisible");
        if (invisible instanceof Boolean b && b) {
            o.addProperty("invisible", true);
        } else {
            Object iuc = safeInvoke(quest, "isInvisibleUntilCompleted");
            if (iuc instanceof Boolean b && b) {
                o.addProperty("invisibleUntilCompleted", true);
            }
        }
        JsonArray tasks = new JsonArray();
        for (Object task : (Collection<?>) invoke(quest, "getTasks")) {
            JsonObject t = new JsonObject();
            Object type = invoke(task, "getType");
            Object typeName = safeInvoke(type, "getTypeForNBT");
            t.addProperty("type", typeName instanceof String s ? s : String.valueOf(typeName));
            t.addProperty("title", title(task));
            t.addProperty("maxProgress", ((Number) invoke(task, "getMaxProgress")).longValue());
            Object stack = safeInvoke(task, "getItemStack");
            if (stack instanceof ItemStack is && !is.isEmpty()) {
                t.addProperty("item", String.valueOf(net.minecraftforge.registries.ForgeRegistries.ITEMS.getKey(is.getItem())));
            }
            tasks.add(t);
        }
        o.add("tasks", tasks);
        return o;
    }

    public static JsonObject progress(MinecraftServer server, String playerName) {
        Object file = file();
        ServerPlayer player = null;
        if (playerName != null && !playerName.isBlank()) {
            for (ServerPlayer p : server.getPlayerList().getPlayers()) {
                if (p.getGameProfile().getName().equalsIgnoreCase(playerName.trim())) {
                    player = p;
                    break;
                }
            }
            if (player == null) {
                throw new BadQuery("player is not online: " + playerName);
            }
        } else if (server.getPlayerCount() > 0) {
            player = server.getPlayerList().getPlayers().get(0);
        }

        Object teamData;
        if (player != null) {
            teamData = invokeWithTypes(file, "getOrCreateTeamData", new Class<?>[]{Entity.class}, player);
        } else {
            Collection<?> all = (Collection<?>) invoke(file, "getAllTeamData");
            if (all.isEmpty()) {
                throw new Unavailable("no team progress yet: no player has joined this world");
            }
            teamData = all.iterator().next();
        }

        JsonObject out = new JsonObject();
        out.addProperty("ok", true);
        if (player != null) {
            out.addProperty("player", player.getGameProfile().getName());
        }
        out.addProperty("teamId", String.valueOf(invoke(teamData, "getTeamId")));
        Object teamName = safeInvoke(teamData, "getName");
        if (teamName instanceof String s && !s.isBlank()) {
            out.addProperty("teamName", s);
        }
        JsonArray arr = new JsonArray();
        for (Object chapter : chapters(file)) {
            long chapterId = id(chapter);
            for (Object quest : (List<?>) invoke(chapter, "getQuests")) {
                arr.add(progressJson(teamData, quest, chapterId));
            }
        }
        out.add("quests", arr);
        return out;
    }

    // ---- JSON builders ----

    private static JsonObject chapterJson(Object chapter, JsonObject manifest) {
        JsonObject o = new JsonObject();
        o.addProperty("id", id(chapter));
        o.addProperty("code", String.valueOf(invoke(chapter, "getCodeString")));
        o.addProperty("filename", String.valueOf(invoke(chapter, "getFilename")));
        o.addProperty("title", title(chapter));
        o.addProperty("subtitle", lines(safeInvoke(chapter, "getRawSubtitle")));
        JsonObject group = new JsonObject();
        Object g = safeInvoke(chapter, "getGroup");
        if (g != null) {
            group.addProperty("id", id(g));
            group.addProperty("code", String.valueOf(invoke(g, "getCodeString")));
            group.addProperty("title", title(g));
        }
        o.add("group", group);
        o.addProperty("questCount", ((List<?>) invoke(chapter, "getQuests")).size());
        decorateChapter(o, chapter, manifest);
        return o;
    }

    private static JsonObject manifestOrNull(MinecraftServer server) {
        if (server == null) return null;
        try {
            Path root = server.getWorldPath(LevelResource.ROOT);
            return new FtbWriteStore(root.resolve("ftbquests")).loadManifest();
        } catch (RuntimeException e) {
            return null;
        }
    }

    private static void decorateChapter(JsonObject o, Object chapter, JsonObject manifest) {
        if (manifest == null) return;
        String fn = String.valueOf(safeInvoke(chapter, "getFilename"));
        JsonObject chs = manifest.has("chapters") && manifest.get("chapters").isJsonObject()
                ? manifest.getAsJsonObject("chapters") : null;
        JsonObject apps = manifest.has("appendedChapters") && manifest.get("appendedChapters").isJsonObject()
                ? manifest.getAsJsonObject("appendedChapters") : null;
        boolean ai = chs != null && chs.has(fn) && chs.get(fn).isJsonObject();
        boolean appended = apps != null && apps.has(fn) && apps.get(fn).isJsonObject();
        o.addProperty("origin", ai ? "ai" : "author");
        o.addProperty("layer", ai ? "ai_side" : (appended ? "ai_appended" : "author"));
        if (appended) {
            JsonObject ap = apps.getAsJsonObject(fn);
            if (ap.has("nodes") && ap.get("nodes").isJsonArray()) {
                o.add("appendedNodes", ap.getAsJsonArray("nodes").deepCopy());
                o.addProperty("appendedNodeCount", ap.getAsJsonArray("nodes").size());
            }
        }
    }

    private static JsonObject questJson(Object quest) {
        JsonObject o = new JsonObject();
        o.addProperty("id", id(quest));
        o.addProperty("code", String.valueOf(invoke(quest, "getCodeString")));
        o.addProperty("title", title(quest));
        Object subtitle = safeInvoke(quest, "getRawSubtitle");
        o.addProperty("subtitle", subtitle instanceof String s ? s : "");
        o.addProperty("description", lines(safeInvoke(quest, "getRawDescription")));
        o.addProperty("chapterId", id(invoke(quest, "getQuestChapter")));
        JsonArray dependencies = new JsonArray();
        for (String dep : dependencyCodes(quest)) {
            dependencies.add(dep);
        }
        o.add("dependencies", dependencies);
        JsonArray tasks = new JsonArray();
        for (Object task : (Collection<?>) invoke(quest, "getTasks")) {
            JsonObject t = new JsonObject();
            t.addProperty("id", id(task));
            t.addProperty("code", String.valueOf(invoke(task, "getCodeString")));
            Object type = invoke(task, "getType");
            Object typeName = safeInvoke(type, "getTypeForNBT");
            t.addProperty("type", typeName instanceof String s ? s : String.valueOf(typeName));
            t.addProperty("title", title(task));
            t.addProperty("maxProgress", ((Number) invoke(task, "getMaxProgress")).longValue());
            tasks.add(t);
        }
        o.add("tasks", tasks);
        return o;
    }

    private static JsonObject progressJson(Object teamData, Object quest, long chapterId) {
        JsonObject o = new JsonObject();
        o.addProperty("id", id(quest));
        o.addProperty("code", String.valueOf(invoke(quest, "getCodeString")));
        o.addProperty("title", title(quest));
        o.addProperty("chapterId", chapterId);
        boolean completed = Boolean.TRUE.equals(invoke(teamData, "isCompleted", quest));
        o.addProperty("started", (Boolean) invoke(teamData, "isStarted", quest));
        o.addProperty("completed", completed);
        boolean unlocked = completed;
        if (!unlocked) {
            try {
                Object canStart = safeInvoke(teamData, "canStartTasks", quest);
                Object visible = safeInvoke(quest, "isVisible", teamData);
                unlocked = Boolean.TRUE.equals(canStart) && Boolean.TRUE.equals(visible);
            } catch (RuntimeException ignored) {
                unlocked = false;
            }
        }
        o.addProperty("unlocked", unlocked);
        o.addProperty("completionCount", ((Number) invoke(teamData, "getCompletionCount", quest)).intValue());
        o.addProperty("relativeProgress", ((Number) invoke(teamData, "getRelativeProgress", quest)).intValue());
        Object completedTime = safeInvoke(teamData, "getCompletedTime", id(quest));
        if (completedTime instanceof Optional<?> opt && opt.isPresent() && opt.get() instanceof Date date) {
            o.addProperty("completedAtMs", date.getTime());
        }
        JsonArray tasks = new JsonArray();
        for (Object task : (Collection<?>) invoke(quest, "getTasks")) {
            JsonObject t = new JsonObject();
            t.addProperty("id", id(task));
            t.addProperty("code", String.valueOf(invoke(task, "getCodeString")));
            t.addProperty("title", title(task));
            t.addProperty("progress", ((Number) invoke(teamData, "getProgress", task)).longValue());
            t.addProperty("maxProgress", ((Number) invoke(task, "getMaxProgress")).longValue());
            tasks.add(t);
        }
        o.add("tasks", tasks);
        return o;
    }

    // ---- FTB Quests completion events (Architectury event bus, hooked via reflection) ----

    /**
     * Subscribes to FTB Quests' Architectury completion event (ObjectCompletedEvent.QUEST) and appends
     * quest_completed to the shared EventStore. Returns false when FTB Quests / Architectury is absent;
     * idempotent across server restarts.
     */
    public static boolean hookCompletionEvents(EventStore events) {
        if (completionHookInstalled) {
            return true;
        }
        try {
            Class<?> actorClass = Class.forName("dev.architectury.event.EventActor");
            Class<?> completedClass = Class.forName("dev.ftb.mods.ftbquests.events.ObjectCompletedEvent");
            Class<?> resultClass = Class.forName("dev.architectury.event.EventResult");
            Method pass = resultClass.getMethod("pass");
            Object questEvent = completedClass.getField("QUEST").get(null);
            Object actor = Proxy.newProxyInstance(actorClass.getClassLoader(), new Class<?>[] {actorClass}, (proxy, method, args) -> {
                if (!"act".equals(method.getName())) {
                    return defaultValue(method.getReturnType());
                }
                try {
                    if (com.storyweaver.StoryWeaverConfig.eventEnabled("quest_completed")) {
                        events.add("quest_completed", questCompletedData(args[0]));
                    }
                } catch (Throwable t) {
                    LOGGER.warn("StoryWeaver could not record quest_completed", t);
                }
                return pass.invoke(null);
            });
            // Look the method up on the exported interface, not the package-private EventFactory$EventImpl:
            // invoking a Method obtained from the implementation class trips module access checks.
            Class<?> eventClass = Class.forName("dev.architectury.event.Event");
            Method register = eventClass.getMethod("register", Object.class);
            register.invoke(questEvent, actor);
            completionHook = actor;
            completionHookInstalled = true;
            return true;
        } catch (ClassNotFoundException e) {
            return false;
        } catch (Throwable t) {
            LOGGER.warn("StoryWeaver could not hook FTB Quests completion events: {}", t.toString());
            return false;
        }
    }

    private static Object defaultValue(Class<?> type) {
        if (type == boolean.class) {
            return false;
        }
        if (type == int.class) {
            return 0;
        }
        if (type == long.class) {
            return 0L;
        }
        if (type == double.class) {
            return 0.0d;
        }
        if (type == float.class) {
            return 0.0f;
        }
        if (type == short.class) {
            return (short) 0;
        }
        if (type == byte.class) {
            return (byte) 0;
        }
        if (type == char.class) {
            return '\0';
        }
        return null;
    }

    private static Map<String, Object> questCompletedData(Object event) {
        Map<String, Object> data = new LinkedHashMap<>();
        Object quest = invoke(event, "getQuest");
        data.put("questId", id(quest));
        data.put("code", String.valueOf(invoke(quest, "getCodeString")));
        data.put("title", title(quest));
        Object chapter = safeInvoke(quest, "getQuestChapter");
        if (chapter != null) {
            data.put("chapterId", id(chapter));
        }
        Object teamData = safeInvoke(event, "getData");
        if (teamData != null) {
            Object teamId = safeInvoke(teamData, "getTeamId");
            if (teamId != null) {
                data.put("teamId", String.valueOf(teamId));
            }
            Object teamName = safeInvoke(teamData, "getName");
            if (teamName != null) {
                data.put("teamName", String.valueOf(teamName));
            }
        }
        Object members = safeInvoke(event, "getOnlineMembers");
        if (members instanceof Collection<?> c) {
            List<String> names = new ArrayList<>();
            for (Object p : c) {
                if (p instanceof ServerPlayer sp) {
                    names.add(sp.getGameProfile().getName());
                    continue;
                }
                if (p == null) {
                    continue;
                }
                Object name = safeInvoke(p, "getName");
                Object str = name instanceof Component comp ? comp.getString() : (name instanceof String s ? s : null);
                if (str == null) {
                    Object profile = safeInvoke(p, "getGameProfile");
                    str = profile == null ? null : safeInvoke(profile, "getName");
                }
                if (str != null) {
                    names.add(String.valueOf(str));
                }
            }
            data.put("players", names);
        }
        Object time = safeInvoke(event, "getTime");
        data.put("timeMs", time instanceof Date d ? d.getTime() : System.currentTimeMillis());
        return data;
    }

    // ---- reflection plumbing ----

    static Object file() {
        try {
            Class<?> type = Class.forName(SERVER_FILE_CLASS);
            Object instance = type.getField("INSTANCE").get(null);
            if (instance == null) {
                throw new Unavailable("FTB Quests has not loaded a quest file yet");
            }
            return instance;
        } catch (ClassNotFoundException e) {
            throw new Unavailable("FTB Quests is not installed on this server");
        } catch (ReflectiveOperationException e) {
            throw new Unavailable("cannot read FTB Quests: " + e);
        }
    }

    static Path questFolder() {
        Object folder = invoke(file(), "getFolder");
        if (!(folder instanceof Path p)) {
            throw new Unavailable("FTB Quests quest folder is not available");
        }
        return p.toAbsolutePath().normalize();
    }

    private static List<?> chapters(Object file) {
        return (List<?>) invoke(file, "getAllChapters");
    }

    private static long id(Object object) {
        return ((Number) invoke(object, "getId")).longValue();
    }

    private static String title(Object object) {
        try {
            Object t = invoke(object, "getTitle");
            if (t instanceof Component c) {
                String s = c.getString();
                if (!s.isBlank()) {
                    return s;
                }
            }
        } catch (Unavailable ignored) {
            // fall through to the raw title
        }
        Object raw = safeInvoke(object, "getRawTitle");
        return raw instanceof String s ? s : "";
    }

    private static String lines(Object value) {
        if (value instanceof List<?> list) {
            StringBuilder sb = new StringBuilder();
            for (Object line : list) {
                if (sb.length() > 0) {
                    sb.append('\n');
                }
                sb.append(line);
            }
            return sb.toString();
        }
        return value instanceof String s ? s : "";
    }

    private static Object invoke(Object target, String name, Object... args) {
        return invokeWithTypes(target, name, null, args);
    }

    private static Object invokeWithTypes(Object target, String name, Class<?>[] paramTypes, Object... args) {
        if (target == null) {
            throw new Unavailable("FTB Quests call failed: " + name + ": target is null");
        }
        Class<?> type = target.getClass();
        try {
            Method method = paramTypes != null ? type.getMethod(name, paramTypes) : resolve(type, name, args);
            return method.invoke(target, args);
        } catch (NoSuchMethodException e) {
            throw new Unavailable("FTB Quests API changed: no method " + type.getSimpleName() + "." + name);
        } catch (InvocationTargetException e) {
            Throwable cause = e.getCause();
            if (cause instanceof RuntimeException re) {
                throw re;
            }
            throw new Unavailable("FTB Quests call failed: " + name + ": " + cause);
        } catch (ReflectiveOperationException e) {
            throw new Unavailable("FTB Quests call failed: " + name + ": " + e);
        }
    }

    /** Finds the single public overload of {@code name} whose parameter types accept {@code args}. */
    private static Method resolve(Class<?> type, String name, Object[] args) throws NoSuchMethodException {
        for (Method m : type.getMethods()) {
            if (!m.getName().equals(name) || m.getParameterCount() != args.length) {
                continue;
            }
            Class<?>[] ps = m.getParameterTypes();
            boolean ok = true;
            for (int i = 0; i < ps.length; i++) {
                if (args[i] == null) {
                    if (ps[i].isPrimitive()) {
                        ok = false;
                        break;
                    }
                } else if (!wrap(ps[i]).isInstance(args[i])) {
                    ok = false;
                    break;
                }
            }
            if (ok) {
                return m;
            }
        }
        throw new NoSuchMethodException(name);
    }

    private static Class<?> wrap(Class<?> c) {
        if (!c.isPrimitive()) {
            return c;
        }
        if (c == int.class) return Integer.class;
        if (c == long.class) return Long.class;
        if (c == boolean.class) return Boolean.class;
        if (c == double.class) return Double.class;
        if (c == float.class) return Float.class;
        if (c == short.class) return Short.class;
        if (c == byte.class) return Byte.class;
        if (c == char.class) return Character.class;
        return c;
    }

    private static Object safeInvoke(Object target, String name, Object... args) {
        try {
            return invoke(target, name, args);
        } catch (Unavailable e) {
            return null;
        }
    }

    // ---- write path (R7): generate .snbt files on disk, then ask FTB Quests to reload them ----
    // The mod never touches live quest objects: it only writes chapter files under the FTB Quests
    // "quests" folder (validated filename, no path traversal) and reloads through the official command.

    private static final java.util.regex.Pattern CHAPTER_FILENAME = java.util.regex.Pattern.compile("[A-Za-z0-9_-]{1,64}");
    private static final java.util.regex.Pattern ITEM_ID = java.util.regex.Pattern.compile("[a-z0-9_.-]+:[a-z0-9_./-]+");
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final Logger LOGGER = LogManager.getLogger("storyweaver-ftb");
    private static boolean completionHookInstalled;
    private static Object completionHook;

    public static JsonObject writeChapter(MinecraftServer server, JsonObject req) {
        Object file = file();
        String appendTo = optional(req, "appendTo", 64).trim();
        if (!appendTo.isEmpty()) {
            return appendChapter(server, file, req, appendTo);
        }
        String filename = required(req, "filename", 64);
        if (!CHAPTER_FILENAME.matcher(filename).matches()) {
            throw new BadQuery("filename must match [A-Za-z0-9_-]{1,64}");
        }
        String title = required(req, "title", 200);
        String subtitle = optional(req, "subtitle", 200);
        JsonArray questsIn = requiredQuests(req);
        boolean overwrite = isTrue(req, "overwrite");
        boolean confirmOverwriteOriginal = isTrue(req, "confirmOverwriteOriginal");
        String snapshot = optional(req, "snapshot", 64);
        if (!snapshot.isEmpty() && !CHAPTER_FILENAME.matcher(snapshot).matches()) {
            throw new BadQuery("snapshot must match [A-Za-z0-9_-]{1,64}");
        }
        Boolean chAlwaysInvisible = boolOrNull(req, "alwaysInvisible");
        String chProgression = optional(req, "chapterProgressionMode", 16).toLowerCase(Locale.ROOT);
        if (!chProgression.isEmpty() && !chProgression.equals("default") && !chProgression.equals("linear") && !chProgression.equals("flexible")) {
            throw new BadQuery("chapterProgressionMode must be default, linear or flexible: " + chProgression);
        }
        String chShape = optional(req, "defaultQuestShape", 32);
        Double chSize = doubleOrNull(req, "defaultQuestSize");
        if (chSize != null && (chSize <= 0 || chSize > 32)) throw new BadQuery("defaultQuestSize must be in (0, 32]");
        Boolean chHideDepLines = boolOrNull(req, "defaultHideDependencyLines");
        Boolean chHideDetails = boolOrNull(req, "hideQuestDetailsUntilStartable");
        Boolean chHideVisible = boolOrNull(req, "hideQuestUntilDepsVisible");
        Boolean chHideComplete = boolOrNull(req, "hideQuestUntilDepsComplete");
        Boolean chRepeatable = boolOrNull(req, "defaultRepeatableQuest");
        Boolean chRequireSeq = boolOrNull(req, "requireSequentialTasks");
        String groupCode = optional(req, "group", 16).trim().toUpperCase(Locale.ROOT);
        if (isUngroupedCode(groupCode)) {
            groupCode = "";
        }
        if (!groupCode.isEmpty() && !groupCode.matches(ChapterGroups.CODE_PATTERN)) {
            throw new BadQuery("group must be a 16-hex chapter group code");
        }
        boolean groupTitleProvided = req.has("groupTitle") && !req.get("groupTitle").isJsonNull();
        String groupTitleRaw = optional(req, "groupTitle", 200);
        String groupTitle = groupTitleRaw.trim();
        if (groupTitleProvided && groupTitle.isEmpty()) {
            throw new BadQuery("groupTitle must not be blank");
        }
        if (!groupCode.isEmpty() && !groupTitle.isEmpty()) {
            throw new BadQuery("pass either group (an existing group code) or groupTitle (create a new group), not both");
        }
        RewardRules.Limits rewardLimits = new RewardRules.Limits(
                StoryWeaverConfig.rewardsMaxPerQuest(),
                StoryWeaverConfig.rewardsMaxItemCount(),
                StoryWeaverConfig.rewardsMaxXp(),
                StoryWeaverConfig.rewardsMaxXpLevels(),
                StoryWeaverConfig.rewardsMaxRandomBonus(),
                StoryWeaverConfig.rewardsMaxTotalItemCount(),
                StoryWeaverConfig.rewardsAutoclaimDefault(),
                StoryWeaverConfig.rewardsItemWhitelist(),
                StoryWeaverConfig.rewardsItemBlacklist());
        Object folder;
        try {
            folder = invoke(file, "getFolder");
        } catch (Unavailable e) {
            throw e;
        }
        if (!(folder instanceof Path questFolder)) {
            throw new Unavailable("FTB Quests quest folder is not available");
        }
        Path chaptersDir = questFolder.toAbsolutePath().normalize().resolve("chapters");
        Path target = chaptersDir.resolve(filename + ".snbt").normalize();
        if (!target.startsWith(chaptersDir) || target.equals(chaptersDir)) {
            throw new BadQuery("filename escapes the chapters folder");
        }
        Path worldRoot = server.getWorldPath(LevelResource.ROOT);
        FtbWriteStore store = new FtbWriteStore(worldRoot.resolve("ftbquests"));
        String permission = StoryWeaverConfig.ftbWritePermission();
        if ("off".equals(permission)) {
            throw new BadQuery("FTB chapter writes are disabled by config (ftb.writePermission=off)");
        }
        boolean exists = Files.exists(target);
        boolean owned = exists && store.isOwned(filename);
        if (exists && !owned) {
            if (!overwrite) {
                throw new BadQuery("chapter file already exists: " + filename + " (pass overwrite=true to replace it)");
            }
            if (!"all".equals(permission) || !confirmOverwriteOriginal) {
                throw new BadQuery("refusing to overwrite non-AI chapter " + filename
                        + ": it is not in the StoryWeaver manifest (set ftb.writePermission=all and pass confirmOverwriteOriginal=true to override)");
            }
        } else if (exists && !overwrite) {
            throw new BadQuery("chapter file already exists: " + filename + " (pass overwrite=true to replace it)");
        }

        // ---- existing quest graph: used for dependency validation and the diff summary ----
        Map<String, List<String>> existingDeps = new LinkedHashMap<>();
        Object beforeChapter = null;
        for (Object ch : chapters(file)) {
            if (filename.equals(String.valueOf(safeInvoke(ch, "getFilename")))) {
                beforeChapter = ch;
            }
            Object qsObj = safeInvoke(ch, "getQuests");
            if (!(qsObj instanceof List<?> qs)) continue;
            for (Object q : qs) {
                String code = normCode(String.valueOf(safeInvoke(q, "getCodeString")));
                if (!code.isEmpty()) {
                    existingDeps.put(code, dependencyCodes(q));
                }
            }
        }
        Map<String, JsonObject> beforeQuests = new LinkedHashMap<>();
        String beforeTitle = "";
        String beforeSubtitle = "";
        if (beforeChapter != null) {
            beforeTitle = title(beforeChapter);
            beforeSubtitle = lines(safeInvoke(beforeChapter, "getRawSubtitle"));
            Object qsObj = safeInvoke(beforeChapter, "getQuests");
            if (qsObj instanceof List<?> qs) {
                for (Object q : qs) {
                    String code = normCode(String.valueOf(safeInvoke(q, "getCodeString")));
                    if (code.isEmpty()) continue;
                    JsonObject info = new JsonObject();
                    info.addProperty("title", title(q));
                    JsonArray ds = new JsonArray();
                    for (String dc : dependencyCodes(q)) ds.add(dc);
                    info.add("dependencies", ds);
                beforeQuests.put(code, info);
                }
            }
        }

        // ---- R33: chapter group (大章 / 任务线组) resolution ----
        String beforeGroup = "";
        if (beforeChapter != null) {
            Object bg = safeInvoke(beforeChapter, "getGroup");
            if (bg != null) {
                String bc = normCode(String.valueOf(safeInvoke(bg, "getCodeString")));
                if (!isUngroupedCode(bc)) {
                    beforeGroup = bc;
                }
            }
        }
        Path questsRootDir = questFolder.toAbsolutePath().normalize();
        Path groupsFile = questsRootDir.resolve("chapter_groups.snbt");
        String groupsText = "";
        if (Files.exists(groupsFile)) {
            try {
                groupsText = Files.readString(groupsFile, StandardCharsets.UTF_8);
            } catch (IOException e) {
                throw new Unavailable("failed to read chapter_groups.snbt: " + e.getMessage());
            }
        }
        List<ChapterGroups.Group> groups = ChapterGroups.parse(groupsText);
        boolean groupCreated = false;
        String groupTitleFinal = "";
        if (!groupCode.isEmpty()) {
            ChapterGroups.Group g = ChapterGroups.findByCode(groups, groupCode);
            if (g == null) {
                throw new BadQuery("unknown chapter group: " + groupCode
                        + " (use ftb_list_chapters to see the groups, or pass groupTitle to create a new one)");
            }
            groupTitleFinal = g.title;
        } else if (!groupTitle.isEmpty()) {
            ChapterGroups.Group existing = ChapterGroups.findByTitle(groups, groupTitle);
            if (existing != null) {
                throw new BadQuery("chapter group title already exists: " + groupTitle
                        + " (use its code as group: " + existing.id + ")");
            }
            String candidate;
            do {
                candidate = hex(nextId(file));
            } while (ChapterGroups.findByCode(groups, candidate) != null || candidate.equals(beforeGroup));
            groupCode = candidate;
            groupTitleFinal = groupTitle;
            groupCreated = true;
        } else if (!beforeGroup.isEmpty()) {
            // keep an existing AI chapter in its group when group/groupTitle are omitted
            ChapterGroups.Group g = ChapterGroups.findByCode(groups, beforeGroup);
            if (g != null) {
                groupCode = g.id;
                groupTitleFinal = g.title;
            } else {
                groupCode = beforeGroup;
            }
        }

        // ---- parse the batch, assign ids, validate references/fields/cycles ----
        List<QuestGraphValidator.Quest> batch = new ArrayList<>();
        List<Long> questIds = new ArrayList<>();
        List<JsonObject> questSources = new ArrayList<>();
        for (int qi = 0; qi < questsIn.size(); qi++) {
            JsonObject q = objectAt(questsIn, qi, "quests");
            long questId = nextId(file);
            String questTitle = required(q, "title", 200);
            String key = optional(q, "key", 32);
            if (!key.isEmpty() && !QKEY.matcher(key).matches()) {
                throw new BadQuery("key must match [A-Za-z0-9_-]{1,32}: " + key);
            }
            JsonArray tasksIn = optionalArray(q, "tasks", 20);
            batch.add(new QuestGraphValidator.Quest(
                    key.isEmpty() ? null : key,
                    hex(questId),
                    questTitle,
                    stringList(q, "dependencies", 100),
                    optional(q, "dependencyRequirement", 32),
                    intField(q, "minRequiredDependencies", 0, 1000, 0),
                    intField(q, "invisibleUntilTasks", 0, 1000, 0),
                    intField(q, "repeatCooldown", 0, Integer.MAX_VALUE, 0),
                    optional(q, "progressionMode", 16),
                    tasksIn.size()));
            questIds.add(questId);
            questSources.add(q);
        }
        QuestGraphValidator.Result resolved;
        try {
            resolved = QuestGraphValidator.resolve(existingDeps, batch);
        } catch (IllegalArgumentException e) {
            throw new BadQuery(e.getMessage());
        }

        long chapterId = nextId(file);
        StringBuilder sb = new StringBuilder();
        sb.append("{ id: \"").append(hex(chapterId)).append("\", group: \"").append(groupCode)
                .append("\", order_index: 0, filename: \"")
                .append(filename).append("\", title: \"").append(esc(title)).append("\"");
        if (!subtitle.isEmpty()) {
            sb.append(", subtitle: [\"").append(esc(subtitle)).append("\"]");
        }
        if (chAlwaysInvisible != null) sb.append(", always_invisible: ").append(chAlwaysInvisible);
        if (!chProgression.isEmpty()) sb.append(", progression_mode: \"").append(esc(chProgression)).append("\"");
        if (!chShape.isEmpty()) sb.append(", default_quest_shape: \"").append(esc(chShape)).append("\"");
        if (chSize != null) sb.append(", default_quest_size: ").append(dbl(chSize));
        if (chHideDepLines != null) sb.append(", default_hide_dependency_lines: ").append(chHideDepLines);
        if (chHideDetails != null) sb.append(", hide_quest_details_until_startable: ").append(chHideDetails);
        if (chHideVisible != null) sb.append(", hide_quest_until_deps_visible: ").append(chHideVisible);
        if (chHideComplete != null) sb.append(", hide_quest_until_deps_complete: ").append(chHideComplete);
        if (chRepeatable != null) sb.append(", default_repeatable_quest: ").append(chRepeatable);
        if (chRequireSeq != null) sb.append(", require_sequential_tasks: ").append(chRequireSeq);
        JsonArray writtenQuests = new JsonArray();
        Map<String, JsonObject> afterQuests = new LinkedHashMap<>();
        sb.append(", quests: [\n");
        for (int qi = 0; qi < questsIn.size(); qi++) {
            JsonObject q = questSources.get(qi);
            QuestGraphValidator.Quest bq = batch.get(qi);
            long questId = questIds.get(qi);
            List<String> depCodes = resolved.dependenciesByCode.get(normCode(bq.code));
            StringBuilder qsb = new StringBuilder();
            buildQuestSnippet(file, q, bq, questId, depCodes, rewardLimits, qi * 2.0, null, null, qsb, writtenQuests, afterQuests);
            if (qi > 0) sb.append(",\n");
            sb.append(qsb);
        }
        sb.append("\n  ]");
        JsonArray linksIn = optionalArray(req, "questLinks", 50);
        if (!linksIn.isEmpty()) {
            sb.append(",\n  quest_links: [");
            for (int li = 0; li < linksIn.size(); li++) {
                JsonObject link = objectAt(linksIn, li, "questLinks");
                String targetTok = required(link, "quest", 64);
                String targetCode = resolveQuestTarget(targetTok, existingDeps.keySet(), resolved.keyToCode);
                long linkId = nextId(file);
                double lx = doubleField(link, "x", 0.0);
                double ly = doubleField(link, "y", 0.0);
                if (li > 0) sb.append(",");
                sb.append("\n    { id: \"").append(hex(linkId)).append("\", linked_quest: \"").append(esc(targetCode))
                        .append("\", x: ").append(dbl(lx)).append(", y: ").append(dbl(ly)).append(" }");
            }
            sb.append("\n  ]");
        }
        sb.append("\n}\n");

        JsonObject diff = buildDiff(beforeChapter != null, beforeTitle, beforeSubtitle, title, subtitle, beforeQuests, afterQuests);
        JsonObject gd = new JsonObject();
        gd.addProperty("before", beforeGroup);
        gd.addProperty("after", groupCode);
        gd.addProperty("created", groupCreated);
        gd.addProperty("title", groupTitleFinal);
        diff.add("group", gd);

        try {
            Files.createDirectories(chaptersDir);
            Path questsRoot = chaptersDir.getParent();
            if (questsRoot == null) {
                throw new Unavailable("FTB Quests quest folder has no parent directory");
            }
            Path dataSnbt = questsRoot.resolve("data.snbt");
            if (!Files.exists(dataSnbt)) {
                Files.writeString(dataSnbt, "{ version: 13 }\n", StandardCharsets.UTF_8);
            }
            Path tmp = chaptersDir.resolve(filename + ".snbt.tmp");
            Files.writeString(tmp, sb.toString(), StandardCharsets.UTF_8);
            Files.move(tmp, target, StandardCopyOption.REPLACE_EXISTING);
        } catch (IOException e) {
            throw new IllegalStateException("failed to write " + target + ": " + e.getMessage(), e);
        }
        if (groupCreated) {
            String updated;
            try {
                updated = ChapterGroups.appendGroup(groupsText, groupCode, groupTitleFinal);
            } catch (IllegalArgumentException e) {
                throw new BadQuery("could not update chapter_groups.snbt: " + e.getMessage());
            }
            try {
                Files.createDirectories(questsRootDir);
                Path gtmp = questsRootDir.resolve("chapter_groups.snbt.tmp");
                Files.writeString(gtmp, updated, StandardCharsets.UTF_8);
                Files.move(gtmp, groupsFile, StandardCopyOption.REPLACE_EXISTING);
            } catch (IOException e) {
                throw new IllegalStateException("failed to write chapter_groups.snbt: " + e.getMessage(), e);
            }
        }
        String operation = !exists ? "create" : (!owned ? "overwrite-original" : "update");
        long nowMs = System.currentTimeMillis();
        store.record(filename, title, hex(chapterId), operation, permission, snapshot, nowMs, diff);

        JsonObject out = new JsonObject();
        out.addProperty("ok", true);
        out.addProperty("filename", filename);
        out.addProperty("path", "chapters/" + filename + ".snbt");
        JsonObject chapter = new JsonObject();
        chapter.addProperty("id", chapterId);
        chapter.addProperty("code", hex(chapterId));
        if (!groupCode.isEmpty()) {
            JsonObject ginfo = new JsonObject();
            ginfo.addProperty("code", groupCode);
            ginfo.addProperty("title", groupTitleFinal);
            ginfo.addProperty("created", groupCreated);
            chapter.add("group", ginfo);
        }
        out.add("chapter", chapter);
        out.add("quests", writtenQuests);
        out.addProperty("reloaded", false);
        out.addProperty("origin", owned ? "ai-chapter" : (exists ? "original" : "new"));
        out.addProperty("operation", operation);
        out.addProperty("permission", permission);
        if (!snapshot.isEmpty()) out.addProperty("snapshot", snapshot);
        out.add("diff", diff);
        out.addProperty("manifest", "ftbquests/" + FtbWriteStore.MANIFEST_FILE);
        out.addProperty("audit", "ftbquests/" + FtbWriteStore.AUDIT_FILE);
        return out;
    }

    private static void buildQuestSnippet(Object file, JsonObject q, QuestGraphValidator.Quest bq, long questId,
                                          List<String> depCodes, RewardRules.Limits rewardLimits, double defaultX,
                                          Boolean forceOptional, Boolean forceHideComplete,
                                          StringBuilder qsb, JsonArray writtenQuests, Map<String, JsonObject> afterQuests) {
        String questSubtitle = optional(q, "subtitle", 200);
        List<String> description = descriptionLines(q);
        JsonArray tasksIn = optionalArray(q, "tasks", 20);
        JsonArray writtenTasks = new JsonArray();
        StringBuilder tsb = new StringBuilder();
        for (int ti = 0; ti < tasksIn.size(); ti++) {
            taskSnbt(file, objectAt(tasksIn, ti, "tasks"), tsb, ti > 0, writtenTasks);
        }
        JsonArray rewardsIn = optionalArray(q, "rewards", 64);
        JsonArray writtenRewards = new JsonArray();
        StringBuilder rsb = new StringBuilder();
        if (!rewardsIn.isEmpty()) {
            try {
                RewardRules.checkPerQuest(rewardsIn.size(), rewardLimits);
                long totalItems = 0;
                for (int ri = 0; ri < rewardsIn.size(); ri++) {
                    totalItems += rewardItemTotal(objectAt(rewardsIn, ri, "rewards"));
                }
                RewardRules.checkTotalItemCount(totalItems, rewardLimits);
                for (int ri = 0; ri < rewardsIn.size(); ri++) {
                    rewardSnbt(file, objectAt(rewardsIn, ri, "rewards"), rsb, ri > 0, writtenRewards, rewardLimits);
                }
            } catch (IllegalArgumentException e) {
                throw new BadQuery("quest '" + bq.title + "': " + e.getMessage());
            }
        }
        double qx = doubleField(q, "x", defaultX);
        double qy = doubleField(q, "y", 0.0);
        Boolean opt = forceOptional != null ? forceOptional : boolOrNull(q, "optional");
        Boolean canRepeat = boolOrNull(q, "canRepeat");
        Boolean requireSeq = boolOrNull(q, "requireSequentialTasks");
        Boolean hideDepsComplete = forceHideComplete != null ? forceHideComplete : boolOrNull(q, "hideUntilDepsComplete");
        Boolean hideDepsVisible = boolOrNull(q, "hideUntilDepsVisible");
        Boolean hideDetails = boolOrNull(q, "hideDetailsUntilStartable");
        Boolean hideText = boolOrNull(q, "hideTextUntilComplete");
        Boolean hideDepLines = boolOrNull(q, "hideDependencyLines");
        Boolean hideDependentLines = boolOrNull(q, "hideDependentLines");
        Boolean ignoreRewardBlocking = boolOrNull(q, "ignoreRewardBlocking");
        Boolean invisible = boolOrNull(q, "invisibleUntilCompleted");
        int maxCompletableDeps = intField(q, "maxCompletableDeps", 0, 10000, 0);
        String shape = optional(q, "shape", 32);
        Double size = doubleOrNull(q, "size");
                qsb.append("    { id: \"").append(hex(questId)).append("\", title: \"").append(esc(bq.title)).append("\"");
        if (!questSubtitle.isEmpty()) qsb.append(", subtitle: \"").append(esc(questSubtitle)).append("\"");
        if (!description.isEmpty()) {
            qsb.append(", description: [");
            for (int di = 0; di < description.size(); di++) {
                if (di > 0) qsb.append(", ");
                qsb.append("\"").append(esc(description.get(di))).append("\"");
            }
            qsb.append("]");
        }
        qsb.append(", x: ").append(dbl(qx)).append(", y: ").append(dbl(qy));
        if (!depCodes.isEmpty()) {
            qsb.append(", dependencies: [");
            for (int di = 0; di < depCodes.size(); di++) {
                if (di > 0) qsb.append(", ");
                qsb.append("\"").append(esc(depCodes.get(di))).append("\"");
            }
            qsb.append("]");
        }
        if (!bq.dependencyRequirement.isEmpty()) {
            qsb.append(", dependency_requirement: \"").append(esc(bq.dependencyRequirement)).append("\"");
        }
        if (bq.minRequiredDependencies > 0) qsb.append(", min_required_dependencies: ").append(bq.minRequiredDependencies);
        if (maxCompletableDeps > 0) qsb.append(", max_completable_dependents: ").append(maxCompletableDeps);
        if (opt != null) qsb.append(", optional: ").append(opt);
        if (canRepeat != null) qsb.append(", can_repeat: ").append(canRepeat);
        if (bq.repeatCooldown > 0) qsb.append(", repeat_cooldown: ").append(bq.repeatCooldown);
        if (requireSeq != null) qsb.append(", require_sequential_tasks: ").append(requireSeq);
        if (!bq.progressionMode.isEmpty()) qsb.append(", progression_mode: \"").append(esc(bq.progressionMode)).append("\"");
        if (hideDepsComplete != null) qsb.append(", hide_until_deps_complete: ").append(hideDepsComplete);
        if (hideDepsVisible != null) qsb.append(", hide_until_deps_visible: ").append(hideDepsVisible);
        if (hideDetails != null) qsb.append(", hide_details_until_startable: ").append(hideDetails);
        if (hideText != null) qsb.append(", hide_text_until_complete: ").append(hideText);
        if (hideDepLines != null) qsb.append(", hide_dependency_lines: ").append(hideDepLines);
        if (hideDependentLines != null) qsb.append(", hide_dependent_lines: ").append(hideDependentLines);
        if (ignoreRewardBlocking != null) qsb.append(", ignore_reward_blocking: ").append(ignoreRewardBlocking);
        if (invisible != null) qsb.append(", invisible: ").append(invisible);
        if (bq.invisibleUntilTasks > 0) qsb.append(", invisible_until_tasks: ").append(bq.invisibleUntilTasks);
        if (!shape.isEmpty()) qsb.append(", shape: \"").append(esc(shape)).append("\"");
        if (size != null) qsb.append(", size: ").append(dbl(size));
        if (tsb.length() > 0) qsb.append(", tasks: [").append(tsb).append("]");
        if (rsb.length() > 0) qsb.append(", rewards: [").append(rsb).append("]");
        qsb.append(" }");
        JsonObject qj = new JsonObject();
        qj.addProperty("id", questId);
        qj.addProperty("code", hex(questId));
        if (bq.key != null) qj.addProperty("key", bq.key);
        qj.addProperty("title", bq.title);
        JsonArray dj = new JsonArray();
        for (String dc : depCodes) dj.add(dc);
        qj.add("dependencies", dj);
        qj.add("tasks", writtenTasks);
        qj.add("rewards", writtenRewards);
        writtenQuests.add(qj);
        JsonObject afterInfo = new JsonObject();
        afterInfo.addProperty("title", bq.title);
        JsonArray ad = new JsonArray();
        for (String dc : depCodes) ad.add(dc);
        afterInfo.add("dependencies", ad);
        afterQuests.put(normCode(hex(questId)), afterInfo);
    }

    private static final String[] APPEND_FORBIDDEN_CHAPTER_FIELDS = {
            "filename", "title", "subtitle", "overwrite", "confirmOverwriteOriginal", "group", "groupTitle",
            "questLinks", "alwaysInvisible", "chapterProgressionMode", "defaultQuestShape", "defaultQuestSize",
            "defaultHideDependencyLines", "hideQuestDetailsUntilStartable", "hideQuestUntilDepsVisible",
            "hideQuestUntilDepsComplete", "defaultRepeatableQuest", "requireSequentialTasks"};

    /**
     * R40: appends optional child nodes to an existing chapter. Only adds to the end of the chapter's
     * quests list; never rewrites or removes existing quest objects. Every new quest must depend on at
     * least one quest of the target chapter (anchor), and at least one anchor must be completed or
     * visible+startable for some team, otherwise the append is rejected.
     */
    private static JsonObject appendChapter(MinecraftServer server, Object file, JsonObject req, String appendTo) {
        if (!CHAPTER_FILENAME.matcher(appendTo).matches()) {
            throw new BadQuery("appendTo must match [A-Za-z0-9_-]{1,64}");
        }
        for (String forbidden : APPEND_FORBIDDEN_CHAPTER_FIELDS) {
            if (req.has(forbidden) && !req.get(forbidden).isJsonNull()) {
                throw new BadQuery("append mode only adds optional child nodes; chapter-level field '" + forbidden + "' is not allowed");
            }
        }
        JsonArray questsIn = requiredQuests(req);
        String snapshot = optional(req, "snapshot", 64);
        if (!snapshot.isEmpty() && !CHAPTER_FILENAME.matcher(snapshot).matches()) {
            throw new BadQuery("snapshot must match [A-Za-z0-9_-]{1,64}");
        }
        String permission = StoryWeaverConfig.ftbWritePermission();
        if ("off".equals(permission)) {
            throw new BadQuery("FTB chapter writes are disabled by config (ftb.writePermission=off)");
        }
        Object target = null;
        List<Object> existingQuests = new ArrayList<>();
        for (Object ch : chapters(file)) {
            if (appendTo.equals(String.valueOf(safeInvoke(ch, "getFilename")))) {
                target = ch;
                Object qsObj = safeInvoke(ch, "getQuests");
                if (qsObj instanceof List<?> qs) {
                    existingQuests.addAll(qs);
                }
                break;
            }
        }
        if (target == null) {
            throw new BadQuery("append target chapter not found: " + appendTo
                    + " (use ftb_list_chapters to see valid filenames)");
        }
        String chapterTitle = title(target);
        String chapterCode = normCode(String.valueOf(safeInvoke(target, "getCodeString")));
        Object folder = invoke(file, "getFolder");
        if (!(folder instanceof Path questFolder)) {
            throw new Unavailable("FTB Quests quest folder is not available");
        }
        Path chaptersDir = questFolder.toAbsolutePath().normalize().resolve("chapters");
        Path chapterFile = chaptersDir.resolve(appendTo + ".snbt").normalize();
        if (!chapterFile.startsWith(chaptersDir) || !Files.exists(chapterFile)) {
            throw new BadQuery("append target chapter file not found: chapters/" + appendTo + ".snbt");
        }
        String originalText;
        try {
            originalText = Files.readString(chapterFile, StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new Unavailable("failed to read " + chapterFile + ": " + e.getMessage());
        }

        Map<String, List<String>> existingDeps = new LinkedHashMap<>();
        Map<String, Object> existingObjects = new LinkedHashMap<>();
        for (Object ch : chapters(file)) {
            Object qsObj = safeInvoke(ch, "getQuests");
            if (!(qsObj instanceof List<?> qs)) continue;
            for (Object q : qs) {
                String code = normCode(String.valueOf(safeInvoke(q, "getCodeString")));
                if (code.isEmpty()) continue;
                existingDeps.put(code, dependencyCodes(q));
                existingObjects.put(code, q);
            }
        }
        Map<String, String> targetCodes = new LinkedHashMap<>();
        Map<String, JsonObject> beforeQuests = new LinkedHashMap<>();
        Map<String, JsonObject> afterQuests = new LinkedHashMap<>();
        for (Object q : existingQuests) {
            String code = normCode(String.valueOf(safeInvoke(q, "getCodeString")));
            if (code.isEmpty()) continue;
            targetCodes.put(code, title(q));
            JsonObject info = new JsonObject();
            info.addProperty("title", title(q));
            JsonArray ds = new JsonArray();
            for (String dc : dependencyCodes(q)) ds.add(dc);
            info.add("dependencies", ds);
            beforeQuests.put(code, info);
            JsonObject afterInfo = new JsonObject();
            afterInfo.addProperty("title", title(q));
            afterInfo.add("dependencies", ds);
            afterQuests.put(code, afterInfo);
        }

        RewardRules.Limits rewardLimits = new RewardRules.Limits(
                StoryWeaverConfig.rewardsMaxPerQuest(),
                StoryWeaverConfig.rewardsMaxItemCount(),
                StoryWeaverConfig.rewardsMaxXp(),
                StoryWeaverConfig.rewardsMaxXpLevels(),
                StoryWeaverConfig.rewardsMaxRandomBonus(),
                StoryWeaverConfig.rewardsMaxTotalItemCount(),
                StoryWeaverConfig.rewardsAutoclaimDefault(),
                StoryWeaverConfig.rewardsItemWhitelist(),
                StoryWeaverConfig.rewardsItemBlacklist());

        List<QuestGraphValidator.Quest> batch = new ArrayList<>();
        List<Long> questIds = new ArrayList<>();
        List<JsonObject> questSources = new ArrayList<>();
        java.util.Set<String> batchTitles = new java.util.HashSet<>();
        for (int qi = 0; qi < questsIn.size(); qi++) {
            JsonObject q = objectAt(questsIn, qi, "quests");
            long questId = nextId(file);
            String questTitle = required(q, "title", 200);
            if (targetCodes.containsValue(questTitle)) {
                throw new BadQuery("appended quest title already exists in chapter " + appendTo + ": " + questTitle);
            }
            if (!batchTitles.add(questTitle)) {
                throw new BadQuery("duplicate appended quest title: " + questTitle);
            }
            if (q.has("optional") && !q.get("optional").isJsonNull() && !isTrue(q, "optional")) {
                throw new BadQuery("appended nodes must be optional=true (optional=false is not allowed): " + questTitle);
            }
            if (q.has("hideUntilDepsComplete") && !q.get("hideUntilDepsComplete").isJsonNull()
                    && !isTrue(q, "hideUntilDepsComplete")) {
                throw new BadQuery("appended nodes must be hidden until dependencies complete (hideUntilDepsComplete=false is not allowed): " + questTitle);
            }
            String key = optional(q, "key", 32);
            if (!key.isEmpty() && !QKEY.matcher(key).matches()) {
                throw new BadQuery("key must match [A-Za-z0-9_-]{1,32}: " + key);
            }
            JsonArray tasksIn = optionalArray(q, "tasks", 20);
            batch.add(new QuestGraphValidator.Quest(
                    key.isEmpty() ? null : key,
                    hex(questId),
                    questTitle,
                    stringList(q, "dependencies", 100),
                    optional(q, "dependencyRequirement", 32),
                    intField(q, "minRequiredDependencies", 0, 1000, 0),
                    intField(q, "invisibleUntilTasks", 0, 1000, 0),
                    intField(q, "repeatCooldown", 0, Integer.MAX_VALUE, 0),
                    optional(q, "progressionMode", 16),
                    tasksIn.size()));
            questIds.add(questId);
            questSources.add(q);
        }
        QuestGraphValidator.Result resolved;
        try {
            resolved = QuestGraphValidator.resolve(existingDeps, batch);
        } catch (IllegalArgumentException e) {
            throw new BadQuery(e.getMessage());
        }

        Object teamsObj;
        try {
            teamsObj = invoke(file, "getAllTeamData");
        } catch (RuntimeException e) {
            teamsObj = null;
        }
        Collection<?> teams = teamsObj instanceof Collection<?> c ? c : List.of();

        JsonArray anchorsOut = new JsonArray();
        for (QuestGraphValidator.Quest bq : batch) {
            List<String> deps = resolved.dependenciesByCode.get(normCode(bq.code));
            List<String> anchors = new ArrayList<>();
            for (String d : deps) {
                if (targetCodes.containsKey(normCode(d))) anchors.add(normCode(d));
            }
            if (anchors.isEmpty()) {
                throw new BadQuery("appended quest '" + bq.title
                        + "' must depend on at least one existing quest of chapter " + appendTo
                        + " (anchor)");
            }
            String anyState = null;
            for (String ac : anchors) {
                Object anchorQuest = existingObjects.get(ac);
                boolean completed = false;
                boolean available = false;
                for (Object td : teams) {
                    if (Boolean.TRUE.equals(safeInvoke(td, "isCompleted", anchorQuest))) {
                        completed = true;
                        break;
                    }
                    Object canStart = safeInvoke(td, "canStartTasks", anchorQuest);
                    Object visible = safeInvoke(anchorQuest, "isVisible", td);
                    if (Boolean.TRUE.equals(canStart) && Boolean.TRUE.equals(visible)) {
                        available = true;
                    }
                }
                String state = completed ? "completed" : (available ? "available" : "blocked");
                JsonObject a = new JsonObject();
                a.addProperty("code", ac);
                a.addProperty("title", targetCodes.get(ac));
                a.addProperty("state", state);
                anchorsOut.add(a);
                if ("completed".equals(state)) {
                    anyState = "completed";
                } else if ("available".equals(state) && anyState == null) {
                    anyState = "available";
                }
            }
            if (anyState == null) {
                throw new BadQuery("anchor not available for appended quest '" + bq.title
                        + "': none of its anchor quests in chapter " + appendTo
                        + " is completed or visible+startable for any team");
            }
        }

        JsonArray writtenQuests = new JsonArray();
        List<String> snippets = new ArrayList<>();
        for (int qi = 0; qi < batch.size(); qi++) {
            QuestGraphValidator.Quest bq = batch.get(qi);
            List<String> depCodes = resolved.dependenciesByCode.get(normCode(bq.code));
            StringBuilder qsb = new StringBuilder();
            buildQuestSnippet(file, questSources.get(qi), bq, questIds.get(qi), depCodes, rewardLimits,
                    qi * 2.0, Boolean.TRUE, Boolean.TRUE, qsb, writtenQuests, afterQuests);
            snippets.add(qsb.toString().trim());
        }
        String updated = SnbtAppender.appendQuests(originalText, snippets);
        Path questsRoot = chaptersDir.getParent();
        if (questsRoot == null) {
            throw new Unavailable("FTB Quests quest folder has no parent directory");
        }
        Path dataSnbt = questsRoot.resolve("data.snbt");
        if (!Files.exists(dataSnbt)) {
            throw new BadQuery("cannot append: data.snbt is missing under " + questsRoot);
        }
        try {
            Path tmp = chaptersDir.resolve(appendTo + ".snbt.tmp");
            Files.writeString(tmp, updated, StandardCharsets.UTF_8);
            Files.move(tmp, chapterFile, StandardCopyOption.REPLACE_EXISTING);
        } catch (IOException e) {
            throw new IllegalStateException("failed to write " + chapterFile + ": " + e.getMessage(), e);
        }

        JsonObject diff = buildDiff(true, chapterTitle, lines(safeInvoke(target, "getRawSubtitle")),
                chapterTitle, lines(safeInvoke(target, "getRawSubtitle")), beforeQuests, afterQuests);
        FtbWriteStore store = new FtbWriteStore(server.getWorldPath(LevelResource.ROOT).resolve("ftbquests"));
        long nowMs = System.currentTimeMillis();
        store.recordAppended(appendTo, chapterTitle, chapterCode, permission, snapshot, nowMs, diff, writtenQuests, anchorsOut);

        JsonObject out = new JsonObject();
        out.addProperty("ok", true);
        out.addProperty("mode", "append");
        out.addProperty("filename", appendTo);
        out.addProperty("path", "chapters/" + appendTo + ".snbt");
        JsonObject chapter = new JsonObject();
        chapter.addProperty("code", chapterCode);
        out.add("chapter", chapter);
        out.add("quests", writtenQuests);
        out.add("anchors", anchorsOut);
        out.addProperty("reloaded", false);
        out.addProperty("origin", "author");
        out.addProperty("layer", "ai_appended");
        out.addProperty("operation", "append-node");
        out.addProperty("permission", permission);
        if (!snapshot.isEmpty()) out.addProperty("snapshot", snapshot);
        out.add("diff", diff);
        out.addProperty("manifest", "ftbquests/" + FtbWriteStore.MANIFEST_FILE);
        out.addProperty("audit", "ftbquests/" + FtbWriteStore.AUDIT_FILE);
        return out;
    }

    private static final java.util.regex.Pattern QKEY = java.util.regex.Pattern.compile("[A-Za-z0-9_-]{1,32}");

    static String normCode(String code) {
        return code == null ? "" : code.trim().toUpperCase(Locale.ROOT);
    }

    private static List<String> dependencyCodes(Object quest) {
        ArrayList<String> out = new ArrayList<>();
        Object st = safeInvoke(quest, "streamDependencies");
        if (st instanceof java.util.stream.Stream<?> stream) {
            stream.forEach(dep -> {
                String c = normCode(String.valueOf(safeInvoke(dep, "getCodeString")));
                if (!c.isEmpty() && !out.contains(c)) out.add(c);
            });
        }
        return out;
    }

    static String resolveQuestTarget(String token, java.util.Set<String> existingCodes, Map<String, String> keyToCode) {
        String t = token == null ? "" : token.trim();
        String n = normCode(t);
        if (existingCodes.contains(n)) return n;
        if (keyToCode.containsKey(t)) return keyToCode.get(t);
        throw new BadQuery("unknown questLink quest: " + t + " (use an existing 16-hex quest code or a key from this chapter)");
    }

    private static boolean isTrue(JsonObject o, String name) {
        if (!o.has(name) || o.get(name).isJsonNull()) return false;
        JsonElement e = o.get(name);
        return e.isJsonPrimitive() && e.getAsJsonPrimitive().isBoolean() && e.getAsBoolean();
    }

    private static Boolean boolOrNull(JsonObject o, String name) {
        if (!o.has(name) || o.get(name).isJsonNull()) return null;
        JsonElement e = o.get(name);
        if (!e.isJsonPrimitive() || !e.getAsJsonPrimitive().isBoolean()) {
            throw new BadQuery("field must be a boolean: " + name);
        }
        return e.getAsBoolean();
    }

    private static int intField(JsonObject o, String name, int min, int max, int dflt) {
        if (!o.has(name) || o.get(name).isJsonNull()) return dflt;
        JsonElement e = o.get(name);
        if (!e.isJsonPrimitive() || !e.getAsJsonPrimitive().isNumber()) {
            throw new BadQuery("field must be an integer between " + min + " and " + max + ": " + name);
        }
        double d = e.getAsDouble();
        if (d != Math.rint(d) || d < min || d > max) {
            throw new BadQuery("field must be an integer between " + min + " and " + max + ": " + name);
        }
        return (int) d;
    }

    private static double doubleField(JsonObject o, String name, double dflt) {
        Double v = doubleOrNull(o, name);
        return v == null ? dflt : v;
    }

    private static Double doubleOrNull(JsonObject o, String name) {
        if (!o.has(name) || o.get(name).isJsonNull()) return null;
        JsonElement e = o.get(name);
        if (!e.isJsonPrimitive() || !e.getAsJsonPrimitive().isNumber()) {
            throw new BadQuery("field must be a number: " + name);
        }
        double v = e.getAsDouble();
        if (!Double.isFinite(v) || Math.abs(v) > 1_000_000) {
            throw new BadQuery("field must be a finite number within +-1000000: " + name);
        }
        return v;
    }

    private static List<String> stringList(JsonObject o, String name, int max) {
        ArrayList<String> out = new ArrayList<>();
        if (!o.has(name) || o.get(name).isJsonNull()) return out;
        JsonElement e = o.get(name);
        if (!e.isJsonArray()) throw new BadQuery("field must be an array of strings: " + name);
        JsonArray arr = e.getAsJsonArray();
        if (arr.size() > max) throw new BadQuery("too many " + name + " (max " + max + ")");
        for (JsonElement x : arr) {
            if (!x.isJsonPrimitive() || !x.getAsJsonPrimitive().isString()) {
                throw new BadQuery("field must be an array of strings: " + name);
            }
            String s = x.getAsString().trim();
            if (s.length() > 64) throw new BadQuery(name + " entries must be at most 64 chars");
            out.add(s);
        }
        return out;
    }

    private static String dbl(double v) {
        return v + "d";
    }

    private static JsonObject buildDiff(boolean existed, String beforeTitle, String beforeSubtitle, String afterTitle, String afterSubtitle,
                                        Map<String, JsonObject> before, Map<String, JsonObject> after) {
        JsonObject diff = new JsonObject();
        JsonObject ch = new JsonObject();
        ch.addProperty("existed", existed);
        ch.addProperty("titleChanged", existed && !String.valueOf(afterTitle).equals(String.valueOf(beforeTitle)));
        ch.addProperty("subtitleChanged", existed && !String.valueOf(afterSubtitle).equals(String.valueOf(beforeSubtitle)));
        diff.add("chapter", ch);
        // Quest/edge codes are regenerated on every write, so match quests by title and compare dependencies by title.
        Map<String, String> beforeCodeToTitle = new HashMap<>();
        Map<String, String> afterCodeToTitle = new HashMap<>();
        Map<String, JsonObject> beforeByTitle = new LinkedHashMap<>();
        Map<String, JsonObject> afterByTitle = new LinkedHashMap<>();
        for (Map.Entry<String, JsonObject> e : before.entrySet()) {
            String t = e.getValue().get("title").getAsString();
            beforeCodeToTitle.put(e.getKey(), t);
            beforeByTitle.putIfAbsent(t, e.getValue());
        }
        for (Map.Entry<String, JsonObject> e : after.entrySet()) {
            String t = e.getValue().get("title").getAsString();
            afterCodeToTitle.put(e.getKey(), t);
            afterByTitle.putIfAbsent(t, e.getValue());
        }
        JsonArray added = new JsonArray();
        JsonArray removed = new JsonArray();
        JsonArray changed = new JsonArray();
        for (Map.Entry<String, JsonObject> e : after.entrySet()) {
            String t = e.getValue().get("title").getAsString();
            JsonObject b = beforeByTitle.get(t);
            if (b == null) {
                added.add(e.getKey());
                continue;
            }
            if (!sameDepsByTitle(b.getAsJsonArray("dependencies"), e.getValue().getAsJsonArray("dependencies"), beforeCodeToTitle, afterCodeToTitle)) {
                changed.add(e.getKey());
            }
        }
        for (Map.Entry<String, JsonObject> e : before.entrySet()) {
            if (!afterByTitle.containsKey(e.getValue().get("title").getAsString())) removed.add(e.getKey());
        }
        JsonObject qd = new JsonObject();
        qd.addProperty("added", added.size());
        qd.addProperty("removed", removed.size());
        qd.addProperty("changed", changed.size());
        qd.add("addedCodes", added);
        qd.add("removedCodes", removed);
        qd.add("changedCodes", changed);
        diff.add("quests", qd);
        java.util.Set<String> beforeEdges = dependencyEdges(before, beforeCodeToTitle);
        java.util.Set<String> afterEdges = dependencyEdges(after, afterCodeToTitle);
        int edgesAdded = 0;
        int edgesRemoved = 0;
        for (String edge : afterEdges) if (!beforeEdges.contains(edge)) edgesAdded++;
        for (String edge : beforeEdges) if (!afterEdges.contains(edge)) edgesRemoved++;
        JsonObject dd = new JsonObject();
        dd.addProperty("added", edgesAdded);
        dd.addProperty("removed", edgesRemoved);
        diff.add("dependencies", dd);
        JsonObject counts = new JsonObject();
        counts.addProperty("questsBefore", before.size());
        counts.addProperty("questsAfter", after.size());
        counts.addProperty("dependenciesBefore", beforeEdges.size());
        counts.addProperty("dependenciesAfter", afterEdges.size());
        diff.add("counts", counts);
        return diff;
    }

    private static java.util.Set<String> dependencyEdges(Map<String, JsonObject> quests, Map<String, String> codeToTitle) {
        java.util.Set<String> edges = new java.util.HashSet<>();
        for (Map.Entry<String, JsonObject> e : quests.entrySet()) {
            String qTitle = e.getValue().get("title").getAsString();
            for (JsonElement d : e.getValue().getAsJsonArray("dependencies")) {
                String dc = d.getAsString();
                edges.add(qTitle + " -> " + codeToTitle.getOrDefault(dc, dc));
            }
        }
        return edges;
    }

    private static boolean sameDepsByTitle(JsonArray a, JsonArray b, Map<String, String> aCodes, Map<String, String> bCodes) {
        java.util.Set<String> sa = new java.util.HashSet<>();
        for (JsonElement x : a) {
            String c = x.getAsString();
            sa.add(aCodes.getOrDefault(c, c));
        }
        if (sa.size() != b.size()) return false;
        for (JsonElement x : b) {
            String c = x.getAsString();
            if (!sa.contains(bCodes.getOrDefault(c, c))) return false;
        }
        return true;
    }

    public static JsonObject reload(MinecraftServer server) {
        file();
        // `ftbquests reload` re-reads team progress files from disk (ServerQuestFile.load)
        // while FTB only persists team data lazily; flush the in-memory team data first so a
        // quest completed just before the reload is not rolled back to an older saved state.
        // Only team data is flushed: ServerQuestFile.saveNow() would also rewrite all chapters from
        // memory, clobbering chapter files just written by writeChapter for chapters already loaded.
        try {
            Object teams = invoke(file(), "getAllTeamData");
            if (teams instanceof Collection<?> c) {
                for (Object td : c) {
                    if (td != null) {
                        invoke(td, "saveIfChanged");
                    }
                }
            }
        } catch (RuntimeException e) {
            LOGGER.warn("StoryWeaver could not save FTB team data before reload: {}", e.getMessage());
        }
        CommandSourceStack source = server.createCommandSourceStack();
        final int[] result = {-1};
        final boolean[] successSeen = {false};
        source = source.withCallback((s, success, value) -> {
            successSeen[0] = success;
            result[0] = value;
        });
        int r = server.getCommands().performPrefixedCommand(source, "ftbquests reload");
        if (r <= 0 || !successSeen[0]) {
            throw new IllegalStateException("ftbquests reload failed (result=" + r + ", success=" + successSeen[0] + ")");
        }
        Object reloaded = file();
        int questCount = 0;
        for (Object ch : chapters(reloaded)) {
            Object q = safeInvoke(ch, "getQuests");
            if (q instanceof Collection<?> c) {
                questCount += c.size();
            }
        }
        JsonObject out = new JsonObject();
        out.addProperty("ok", true);
        out.addProperty("command", "ftbquests reload");
        out.addProperty("result", r);
        out.addProperty("chapters", chapters(reloaded).size());
        out.addProperty("quests", questCount);
        return out;
    }

    private static void taskSnbt(Object file, JsonObject t, StringBuilder tsb, boolean comma, JsonArray written) {
        String type = required(t, "type", 32);
        long tid = nextId(file);
        String taskTitle = optional(t, "title", 200);
        if (comma) tsb.append(", ");
        tsb.append("{ id: \"").append(hex(tid)).append("\", type: \"").append(esc(type)).append("\"");
        if (!taskTitle.isEmpty()) tsb.append(", title: \"").append(esc(taskTitle)).append("\"");
        switch (type) {
            case "checkmark" -> { }
            case "item" -> {
                String item = required(t, "item", 200);
                if (!ITEM_ID.matcher(item).matches()) {
                    throw new BadQuery("item must look like namespace:path (e.g. minecraft:oak_log): " + item);
                }
                requireRegisteredItem(item);
                int count = 1;
                if (t.has("count")) {
                    JsonElement c = t.get("count");
                    if (!c.isJsonPrimitive() || !c.getAsJsonPrimitive().isNumber()) {
                        throw new BadQuery("count must be an integer between 1 and 9999");
                    }
                    count = c.getAsInt();
                }
                if (count < 1 || count > 9999) throw new BadQuery("count must be between 1 and 9999");
                tsb.append(", item: \"").append(esc(item)).append("\", count: ").append(count).append('L');
            }
            default -> throw new BadQuery("unsupported task type: " + type + " (supported: item, checkmark)");
        }
        tsb.append(" }");
        JsonObject tj = new JsonObject();
        tj.addProperty("id", tid);
        tj.addProperty("code", hex(tid));
        tj.addProperty("type", type);
        written.add(tj);
    }

    private static void requireRegisteredItem(String id) {
        try {
            ResourceLocation rl = new ResourceLocation(id);
            if (!ForgeRegistries.ITEMS.containsKey(rl)) throw new BadQuery("unknown item id: " + id);
            if (ItemCatalog.isSuspiciousItemId(id)) throw new BadQuery("item looks like a development/placeholder item: " + id);
            if (translationsAvailable()) {
                Item item = ForgeRegistries.ITEMS.getValue(rl);
                String display = item == null ? "" : new ItemStack(item).getHoverName().getString();
                if (ItemCatalog.isSuspiciousDisplayName(display)) throw new BadQuery("item looks like a development/placeholder item: " + id + " (" + display + ")");
            }
        } catch (BadQuery e) { throw e; } catch (Exception e) { throw new BadQuery("invalid item id: " + id); }
    }
    /** Total number of item units granted by one reward (item count + random bonus, or nested table item counts). */
    private static long rewardItemTotal(JsonObject r) {
        if (r == null) return 0;
        String type = optional(r, "type", 32).toLowerCase(Locale.ROOT);
        if ("item".equals(type)) return intField(r, "count", 1, 100000, 1) + intField(r, "randomBonus", 0, 100000, 0);
        if (type.equals("choice") || type.equals("loot") || type.equals("random") || type.equals("all_table")) {
            long total = 0;
            for (JsonElement el : optionalArray(r, "items", 32)) {
                if (el != null && el.isJsonObject()) total += intField(el.getAsJsonObject(), "count", 1, 100000, 1);
            }
            return total;
        }
        return 0;
    }

    private static void rewardSnbt(Object file, JsonObject r, StringBuilder rsb, boolean comma, JsonArray written,
                                   RewardRules.Limits lim) {
        String type = required(r, "type", 32).toLowerCase(Locale.ROOT);
        try {
            RewardRules.checkSupported(type);
        } catch (IllegalArgumentException e) {
            throw new BadQuery(e.getMessage());
        }
        String autoclaim = RewardRules.autoclaim(optional(r, "autoclaim", 32), lim);
        Boolean team = boolOrNull(r, "teamReward");
        Boolean excl = boolOrNull(r, "excludeFromClaimAll");
        Boolean ign = boolOrNull(r, "ignoreRewardBlocking");
        long rid = nextId(file);
        if (comma) rsb.append(", ");
        rsb.append("{ id: \"").append(hex(rid)).append("\", type: \"").append(esc(type)).append("\"");
        switch (type) {
            case "item" -> {
                String item = required(r, "item", 200);
                try {
                    RewardRules.checkItemId(item, lim);
                } catch (IllegalArgumentException e) {
                    throw new BadQuery(e.getMessage());
                }
                requireRegisteredItem(item);
                int count = RewardRules.count(intField(r, "count", 1, lim.maxItemCount, 1), lim);
                int bonus = RewardRules.randomBonus(intField(r, "randomBonus", 0, lim.maxRandomBonus, 0), lim);
                Boolean onlyOne = boolOrNull(r, "onlyOne");
                rsb.append(", item: \"").append(esc(item)).append("\", count: ").append(count);
                if (bonus > 0) rsb.append(", random_bonus: ").append(bonus);
                if (onlyOne != null) rsb.append(", only_one: ").append(onlyOne);
            }
            case "xp" -> {
                if (!r.has("xp")) throw new BadQuery("missing field for xp reward: xp");
                int xp = RewardRules.xp(intField(r, "xp", 1, lim.maxXp, 0), lim);
                rsb.append(", xp: ").append(xp);
            }
            case "xp_levels" -> {
                if (!r.has("xpLevels")) throw new BadQuery("missing field for xp_levels reward: xpLevels");
                int lv = RewardRules.xpLevels(intField(r, "xpLevels", 1, lim.maxXpLevels, 0), lim);
                rsb.append(", xp_levels: ").append(lv);
            }
            case "choice", "loot", "random", "all_table" -> {
                JsonArray items = optionalArray(r, "items", 32);
                String tableId = optional(r, "tableId", 64);
                if (!items.isEmpty()) {
                    rsb.append(", table_data: { loot_size: 1, empty_weight: 0.0f, rewards: [");
                    for (int ii = 0; ii < items.size(); ii++) {
                        JsonObject it = objectAt(items, ii, "items");
                        String item = required(it, "item", 200);
                        try {
                            RewardRules.checkItemId(item, lim);
                        } catch (IllegalArgumentException e) {
                            throw new BadQuery(e.getMessage());
                        }
                        requireRegisteredItem(item);
                        int count = RewardRules.count(intField(it, "count", 1, lim.maxItemCount, 1), lim);
                        double w = RewardRules.weight(doubleField(it, "weight", 1.0d));
                        if (ii > 0) rsb.append(", ");
                        rsb.append("{ type: \"item\", id: \"").append(hex(nextId(file))).append("\", item: \"").append(esc(item))
                                .append("\", count: ").append(count).append(", weight: ").append(w).append("f }");
                    }
                    rsb.append("] }");
                } else if (!tableId.isEmpty()) {
                    if (!tableId.matches("[0-9A-Fa-f]{16}")) throw new BadQuery("tableId must be a 16-hex table code: " + tableId);
                    rsb.append(", table_id: ").append(Long.parseUnsignedLong(tableId, 16)).append("L");
                } else {
                    throw new BadQuery(type + " reward needs items (inline table) or tableId");
                }
            }
            case "toast" -> {
                String desc = required(r, "description", 200);
                rsb.append(", description: \"").append(esc(desc)).append("\"");
            }
            case "advancement" -> {
                String adv = required(r, "advancement", 200);
                if (!ITEM_ID.matcher(adv).matches()) throw new BadQuery("advancement must look like namespace:path: " + adv);
                rsb.append(", advancement: \"").append(esc(adv)).append("\"");
                String criterion = optional(r, "criterion", 200);
                if (!criterion.isEmpty()) rsb.append(", criterion: \"").append(esc(criterion)).append("\"");
            }
            default -> throw new BadQuery("unsupported reward type: " + type);
        }
        rsb.append(", auto: \"").append(esc(autoclaim)).append("\"");
        if (team != null) rsb.append(", team_reward: ").append(team);
        if (excl != null) rsb.append(", exclude_from_claim_all: ").append(excl);
        if (ign != null) rsb.append(", ignore_reward_blocking: ").append(ign);
        rsb.append(" }");
        JsonObject wj = new JsonObject();
        wj.addProperty("id", rid);
        wj.addProperty("code", hex(rid));
        wj.addProperty("type", type);
        written.add(wj);
    }

    private static long nextId(Object file) {
        Object v = safeInvoke(file, "newID");
        if (v instanceof Number n && n.longValue() > 0) return n.longValue();
        long id;
        do { id = RANDOM.nextLong() & Long.MAX_VALUE; } while (id == 0);
        return id;
    }

    static String hex(long id) {
        return String.format("%016X", id);
    }

    private static String required(JsonObject o, String name, int maxLen) {
        String v = optional(o, name, maxLen);
        if (v.isEmpty()) throw new BadQuery("missing non-empty string field: " + name);
        return v;
    }

    private static String optional(JsonObject o, String name, int maxLen) {
        if (!o.has(name) || o.get(name).isJsonNull()) return "";
        JsonElement e = o.get(name);
        if (!e.isJsonPrimitive() || !e.getAsJsonPrimitive().isString()) {
            throw new BadQuery("field must be a string: " + name);
        }
        String v = e.getAsString().trim();
        if (v.length() > maxLen) throw new BadQuery("field too long (max " + maxLen + " chars): " + name);
        return v;
    }

    private static JsonArray requiredQuests(JsonObject o) {
        if (!o.has("quests") || !o.get("quests").isJsonArray()) {
            throw new BadQuery("missing array field: quests");
        }
        JsonArray a = o.getAsJsonArray("quests");
        if (a.isEmpty()) throw new BadQuery("quests must contain at least one quest");
        if (a.size() > 100) throw new BadQuery("too many quests (max 100)");
        return a;
    }

    private static JsonArray optionalArray(JsonObject o, String name, int max) {
        if (!o.has(name) || o.get(name).isJsonNull()) return new JsonArray();
        JsonElement e = o.get(name);
        if (!e.isJsonArray()) throw new BadQuery("field must be an array: " + name);
        JsonArray a = e.getAsJsonArray();
        if (a.size() > max) throw new BadQuery("too many " + name + " (max " + max + ")");
        return a;
    }

    private static JsonObject objectAt(JsonArray a, int i, String name) {
        JsonElement e = a.get(i);
        if (!e.isJsonObject()) throw new BadQuery(name + "[" + i + "] must be an object");
        return e.getAsJsonObject();
    }

    private static List<String> descriptionLines(JsonObject q) {
        ArrayList<String> out = new ArrayList<>();
        if (!q.has("description") || q.get("description").isJsonNull()) return out;
        JsonElement e = q.get("description");
        if (e.isJsonPrimitive() && e.getAsJsonPrimitive().isString()) {
            for (String line : e.getAsString().split("\n", -1)) {
                out.add(line.trim());
            }
        } else if (e.isJsonArray()) {
            for (JsonElement x : e.getAsJsonArray()) {
                if (!x.isJsonPrimitive() || !x.getAsJsonPrimitive().isString()) {
                    throw new BadQuery("description must be a string or an array of strings");
                }
                out.add(x.getAsString().trim());
            }
        } else {
            throw new BadQuery("description must be a string or an array of strings");
        }
        if (out.size() > 50) throw new BadQuery("description has too many lines (max 50)");
        out.removeIf(String::isEmpty);
        for (String line : out) {
            if (line.length() > 200) throw new BadQuery("description line too long (max 200 chars)");
        }
        return out;
    }

    static String esc(String s) {
        StringBuilder b = new StringBuilder(s.length());
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '\\') b.append("\\\\");
            else if (c == '"') b.append("\\\"");
            else if (c < 0x20) b.append(' ');
            else b.append(c);
        }
        return b.toString();
    }

}
