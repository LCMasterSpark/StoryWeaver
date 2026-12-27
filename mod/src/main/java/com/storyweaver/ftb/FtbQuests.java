package com.storyweaver.ftb;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.storyweaver.core.EventStore;
import net.minecraft.commands.CommandSourceStack;
import net.minecraft.network.chat.Component;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.entity.Entity;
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
        Object file = file();
        JsonArray arr = new JsonArray();
        for (Object chapter : chapters(file)) {
            arr.add(chapterJson(chapter));
        }
        JsonObject out = new JsonObject();
        out.addProperty("ok", true);
        out.add("chapters", arr);
        return out;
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

    private static JsonObject chapterJson(Object chapter) {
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
        return o;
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
        o.addProperty("started", (Boolean) invoke(teamData, "isStarted", quest));
        o.addProperty("completed", (Boolean) invoke(teamData, "isCompleted", quest));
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
                    LOGGER.warn("StoryWeaver could not record quest_completed: {}", t.toString());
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
                Object name = safeInvoke(p, "getName");
                Object str = name instanceof Component comp ? comp.getString() : (name instanceof String s ? s : null);
                if (str == null) {
                    Object profile = safeInvoke(p, "getGameProfile");
                    str = safeInvoke(profile, "getName");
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

    private static Object file() {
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

    public static JsonObject writeChapter(JsonObject req) {
        Object file = file();
        String filename = required(req, "filename", 64);
        if (!CHAPTER_FILENAME.matcher(filename).matches()) {
            throw new BadQuery("filename must match [A-Za-z0-9_-]{1,64}");
        }
        String title = required(req, "title", 200);
        String subtitle = optional(req, "subtitle", 200);
        JsonArray questsIn = requiredQuests(req);
        boolean overwrite = req.has("overwrite") && req.get("overwrite").isJsonPrimitive()
                && req.get("overwrite").getAsJsonPrimitive().isBoolean() && req.get("overwrite").getAsBoolean();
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
        if (!target.getParent().equals(chaptersDir)) {
            throw new BadQuery("filename escapes the chapters folder");
        }
        if (Files.exists(target) && !overwrite) {
            throw new BadQuery("chapter file already exists: " + filename + " (pass overwrite=true to replace it)");
        }

        long chapterId = nextId(file);
        StringBuilder sb = new StringBuilder();
        sb.append("{ id: \"").append(hex(chapterId)).append("\", group: \"\", order_index: 0, filename: \"")
                .append(filename).append("\", title: \"").append(esc(title)).append("\"");
        if (!subtitle.isEmpty()) {
            sb.append(", subtitle: [\"").append(esc(subtitle)).append("\"]");
        }
        JsonArray writtenQuests = new JsonArray();
        sb.append(", quests: [\n");
        for (int qi = 0; qi < questsIn.size(); qi++) {
            JsonObject q = objectAt(questsIn, qi, "quests");
            long questId = nextId(file);
            String questTitle = required(q, "title", 200);
            String questSubtitle = optional(q, "subtitle", 200);
            List<String> description = descriptionLines(q);
            JsonArray tasksIn = optionalArray(q, "tasks", 20);
            JsonArray writtenTasks = new JsonArray();
            StringBuilder tsb = new StringBuilder();
            for (int ti = 0; ti < tasksIn.size(); ti++) {
                taskSnbt(file, objectAt(tasksIn, ti, "tasks"), tsb, ti > 0, writtenTasks);
            }
            if (qi > 0) sb.append(",\n");
            sb.append("    { id: \"").append(hex(questId)).append("\", title: \"").append(esc(questTitle)).append("\"");
            if (!questSubtitle.isEmpty()) sb.append(", subtitle: \"").append(esc(questSubtitle)).append("\"");
            if (!description.isEmpty()) {
                sb.append(", description: [");
                for (int di = 0; di < description.size(); di++) {
                    if (di > 0) sb.append(", ");
                    sb.append("\"").append(esc(description.get(di))).append("\"");
                }
                sb.append("]");
            }
            sb.append(", x: ").append(qi * 2).append(".0d, y: 0.0d");
            if (tsb.length() > 0) sb.append(", tasks: [").append(tsb).append("]");
            sb.append(" }");
            JsonObject qj = new JsonObject();
            qj.addProperty("id", questId);
            qj.addProperty("code", hex(questId));
            qj.addProperty("title", questTitle);
            qj.add("tasks", writtenTasks);
            writtenQuests.add(qj);
        }
        sb.append("\n  ]\n}\n");

        try {
            Files.createDirectories(chaptersDir);
            Path dataSnbt = chaptersDir.getParent().resolve("data.snbt");
            if (!Files.exists(dataSnbt)) {
                Files.writeString(dataSnbt, "{ version: 13 }\n", StandardCharsets.UTF_8);
            }
            Path tmp = chaptersDir.resolve(filename + ".snbt.tmp");
            Files.writeString(tmp, sb.toString(), StandardCharsets.UTF_8);
            Files.move(tmp, target, StandardCopyOption.REPLACE_EXISTING);
        } catch (IOException e) {
            throw new IllegalStateException("failed to write " + target + ": " + e.getMessage(), e);
        }

        JsonObject out = new JsonObject();
        out.addProperty("ok", true);
        out.addProperty("filename", filename);
        out.addProperty("path", "chapters/" + filename + ".snbt");
        JsonObject chapter = new JsonObject();
        chapter.addProperty("id", chapterId);
        chapter.addProperty("code", hex(chapterId));
        out.add("chapter", chapter);
        out.add("quests", writtenQuests);
        out.addProperty("reloaded", false);
        return out;
    }

    public static JsonObject reload(MinecraftServer server) {
        file();
        // `ftbquests reload` re-reads team progress files from disk (ServerQuestFile.load)
        // while FTB only persists team data lazily; flush the in-memory team data first so a
        // quest completed just before the reload is not rolled back to an older saved state.
        try {
            invoke(file(), "saveNow");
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

    private static long nextId(Object file) {
        Object v = safeInvoke(file, "newID");
        if (v instanceof Number n && n.longValue() > 0) return n.longValue();
        long id;
        do { id = RANDOM.nextLong() & Long.MAX_VALUE; } while (id == 0);
        return id;
    }

    private static String hex(long id) {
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

    private static String esc(String s) {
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
