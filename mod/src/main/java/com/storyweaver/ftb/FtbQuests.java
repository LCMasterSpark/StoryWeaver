package com.storyweaver.ftb;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import net.minecraft.network.chat.Component;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.entity.Entity;

import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.util.Collection;
import java.util.Date;
import java.util.List;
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
}
