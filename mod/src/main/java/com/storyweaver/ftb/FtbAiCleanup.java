package com.storyweaver.ftb;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import net.minecraft.server.MinecraftServer;
import net.minecraft.world.level.storage.LevelResource;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * R52: one-click cleanup of AI-owned FTB content driven by the StoryWeaver manifest.
 * Deletes whole AI-written chapters and strips only AI-appended top-level quests from chapters
 * that were written by the modpack author; original author bytes are never rewritten.
 */
public final class FtbAiCleanup {
    private static final Pattern FILENAME = Pattern.compile("[A-Za-z0-9_-]{1,64}");

    private FtbAiCleanup() {
    }

    public static JsonObject purge(MinecraftServer server) {
        if (server == null) {
            throw new FtbQuests.Unavailable("server is not available");
        }
        Path questFolder = FtbQuests.questFolder();
        Path chaptersDir = questFolder.resolve("chapters").normalize();
        Path storeDir = server.getWorldPath(LevelResource.ROOT).resolve("ftbquests");
        FtbWriteStore store = new FtbWriteStore(storeDir);
        JsonObject manifest = store.loadManifest();
        JsonObject ownedChapters = manifest.getAsJsonObject("chapters");
        JsonObject appendedChapters = manifest.getAsJsonObject("appendedChapters");

        JsonArray deleted = new JsonArray();
        JsonArray changed = new JsonArray();
        JsonArray clearedApps = new JsonArray();
        JsonArray failed = new JsonArray();
        List<String> manifestChaptersToDrop = new ArrayList<>();
        List<String> manifestAppsToDrop = new ArrayList<>();
        int filesDeleted = 0;
        int nodesRemoved = 0;

        for (String name : new ArrayList<>(ownedChapters.keySet())) {
            if (!FILENAME.matcher(name).matches()) {
                failed.add(failEntry(name, "invalid chapter filename in manifest"));
                continue;
            }
            Path target = chaptersDir.resolve(name + ".snbt").normalize();
            if (!target.startsWith(chaptersDir)) {
                failed.add(failEntry(name, "chapter path escapes the chapters folder"));
                continue;
            }
            String title = textOf(ownedChapters.get(name), "title");
            try {
                boolean existed = Files.deleteIfExists(target);
                manifestChaptersToDrop.add(name);
                if (existed) {
                    filesDeleted++;
                }
                JsonObject info = new JsonObject();
                info.addProperty("filename", name);
                info.addProperty("title", title);
                info.addProperty("deleted", existed);
                deleted.add(info);
            } catch (IOException e) {
                failed.add(failEntry(name, String.valueOf(e.getMessage())));
            }
        }

        Set<String> aiChapters = new HashSet<>(manifestChaptersToDrop);
        for (String name : new ArrayList<>(appendedChapters.keySet())) {
            JsonElement el = appendedChapters.get(name);
            if (!el.isJsonObject()) {
                continue;
            }
            if (aiChapters.contains(name)) {
                manifestAppsToDrop.add(name);
                continue;
            }
            if (!FILENAME.matcher(name).matches()) {
                failed.add(failEntry(name, "invalid chapter filename in manifest"));
                continue;
            }
            JsonObject entry = el.getAsJsonObject();
            JsonArray nodes = entry.has("nodes") && entry.get("nodes").isJsonArray()
                    ? entry.getAsJsonArray("nodes") : new JsonArray();
            Set<String> codes = new HashSet<>();
            for (JsonElement ne : nodes) {
                if (ne.isJsonObject() && ne.getAsJsonObject().has("code")) {
                    String c = ne.getAsJsonObject().get("code").getAsString();
                    if (!c.isBlank()) {
                        codes.add(c);
                    }
                }
            }
            Path target = chaptersDir.resolve(name + ".snbt").normalize();
            if (!target.startsWith(chaptersDir)) {
                failed.add(failEntry(name, "chapter path escapes the chapters folder"));
                continue;
            }
            if (!Files.exists(target) || codes.isEmpty()) {
                manifestAppsToDrop.add(name);
                continue;
            }
            try {
                String original = Files.readString(target, StandardCharsets.UTF_8);
                SnbtAppender.Removal removal = SnbtAppender.removeQuests(original, codes);
                if (removal.removed > 0) {
                    Path tmp = target.resolveSibling(target.getFileName() + ".tmp");
                    Files.writeString(tmp, removal.text, StandardCharsets.UTF_8);
                    Files.move(tmp, target, StandardCopyOption.REPLACE_EXISTING);
                    nodesRemoved += removal.removed;
                    JsonObject change = new JsonObject();
                    change.addProperty("filename", name);
                    change.addProperty("removed", removal.removed);
                    changed.add(change);
                }
                manifestAppsToDrop.add(name);
                JsonObject cleared = new JsonObject();
                cleared.addProperty("filename", name);
                cleared.addProperty("manifestNodes", nodes.size());
                clearedApps.add(cleared);
            } catch (IOException | RuntimeException e) {
                failed.add(failEntry(name, String.valueOf(e.getMessage())));
            }
        }

        boolean manifestChanged = !manifestChaptersToDrop.isEmpty() || !manifestAppsToDrop.isEmpty();
        if (manifestChanged) {
            JsonObject details = new JsonObject();
            details.add("deletedChapters", deleted.deepCopy());
            details.add("changedChapters", changed.deepCopy());
            store.purgeEntries(manifestChaptersToDrop, manifestAppsToDrop,
                    filesDeleted, nodesRemoved, details, System.currentTimeMillis());
        }

        JsonObject out = new JsonObject();
        out.addProperty("ok", true);
        out.addProperty("filesDeleted", filesDeleted);
        out.addProperty("nodesRemoved", nodesRemoved);
        out.add("deletedChapters", deleted);
        out.add("changedChapters", changed);
        out.add("clearedAppendedChapters", clearedApps);
        out.add("failed", failed);
        if (manifestChanged || filesDeleted > 0 || nodesRemoved > 0) {
            try {
                JsonObject reload = FtbQuests.reload(server);
                out.addProperty("reloaded", true);
                if (reload.has("chapters")) {
                    out.addProperty("chapters", reload.get("chapters").getAsInt());
                }
                if (reload.has("quests")) {
                    out.addProperty("quests", reload.get("quests").getAsInt());
                }
            } catch (RuntimeException e) {
                out.addProperty("reloaded", false);
                out.addProperty("reloadError", String.valueOf(e.getMessage()));
            }
        } else {
            out.addProperty("reloaded", false);
            out.addProperty("nothingToDelete", true);
        }
        out.addProperty("message", buildMessage(out));
        return out;
    }

    private static String buildMessage(JsonObject out) {
        if (out.has("nothingToDelete") && out.get("nothingToDelete").getAsBoolean()) {
            return "没有可删除的 AI 内容（AI 写的章节与追加任务都为空）";
        }
        int files = out.get("filesDeleted").getAsInt();
        int nodes = out.get("nodesRemoved").getAsInt();
        int fails = out.getAsJsonArray("failed").size();
        StringBuilder sb = new StringBuilder();
        sb.append("已删除 AI 章节 ").append(files).append(" 个，AI 追加任务 ").append(nodes).append(" 个");
        if (fails > 0) {
            sb.append("，").append(fails).append(" 项失败（详见日志）");
        }
        if (!out.has("reloaded") || !out.get("reloaded").getAsBoolean()) {
            String err = out.has("reloadError") ? out.get("reloadError").getAsString() : "";
            sb.append("；FTB 重载失败");
            if (!err.isBlank()) {
                sb.append("：").append(err);
            }
        }
        return sb.toString();
    }

    private static JsonObject failEntry(String filename, String error) {
        JsonObject o = new JsonObject();
        o.addProperty("filename", filename);
        o.addProperty("error", error == null ? "" : error);
        return o;
    }

    private static String textOf(JsonElement el, String key) {
        if (el == null || !el.isJsonObject()) {
            return "";
        }
        JsonElement v = el.getAsJsonObject().get(key);
        return v != null && v.isJsonPrimitive() ? v.getAsString() : "";
    }
}
