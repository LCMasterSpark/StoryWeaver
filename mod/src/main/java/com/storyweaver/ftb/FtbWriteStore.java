package com.storyweaver.ftb;

import com.google.gson.Gson;
import com.google.gson.JsonArray;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.time.Instant;
import java.util.List;

/**
 * Per-world ownership manifest and audit trail for AI-written FTB Quests chapters (R27).
 * Pure java.nio + Gson, so it can be unit-tested without Minecraft.
 */
public final class FtbWriteStore {
    public static final String MANIFEST_FILE = "storyweaver-manifest.json";
    public static final String AUDIT_FILE = "storyweaver-audit.jsonl";
    private static final Gson GSON = new GsonBuilder().disableHtmlEscaping().create();
    private final Path dir;

    public FtbWriteStore(Path ftbDir) {
        this.dir = ftbDir;
    }

    public Path manifestPath() {
        return dir.resolve(MANIFEST_FILE);
    }

    public Path auditPath() {
        return dir.resolve(AUDIT_FILE);
    }

    /**
     * R49: appends one audit line for an AI-issued server command. Recorded for both allowed and
     * refused commands so the player can see exactly what the AI tried to run.
     */
    public void recordCommand(String command, java.util.List<String> roots, boolean allowed,
                              String deniedRoot, String reason, String result, long timeMs) {
        JsonObject audit = new JsonObject();
        audit.addProperty("timeMs", timeMs);
        audit.addProperty("time", Instant.ofEpochMilli(timeMs).toString());
        audit.addProperty("operation", "command");
        audit.addProperty("origin", "ai");
        audit.addProperty("allowed", allowed);
        audit.addProperty("command", command);
        JsonArray rs = new JsonArray();
        if (roots != null) {
            for (String r : roots) rs.add(r);
        }
        audit.add("roots", rs);
        if (deniedRoot != null && !deniedRoot.isBlank()) audit.addProperty("deniedRoot", deniedRoot);
        if (reason != null && !reason.isBlank()) audit.addProperty("reason", reason);
        if (result != null) audit.addProperty("result", result);
        try {
            Files.createDirectories(dir);
            Files.writeString(auditPath(), GSON.toJson(audit) + "\n", StandardCharsets.UTF_8,
                    StandardOpenOption.CREATE, StandardOpenOption.APPEND);
        } catch (IOException e) {
            throw new IllegalStateException("failed to append command audit: " + e.getMessage(), e);
        }
    }

    public JsonObject loadManifest() {
        Path p = manifestPath();
        if (!Files.exists(p)) return emptyManifest();
        try {
            String text = Files.readString(p, StandardCharsets.UTF_8);
            JsonElement e = JsonParser.parseString(text);
            if (!e.isJsonObject()) throw new IllegalStateException("manifest root must be a JSON object");
            JsonObject o = e.getAsJsonObject();
            if (!o.has("version")) o.addProperty("version", 1);
            if (!o.has("chapters") || !o.get("chapters").isJsonObject()) o.add("chapters", new JsonObject());
            if (!o.has("appendedChapters") || !o.get("appendedChapters").isJsonObject()) o.add("appendedChapters", new JsonObject());
            return o;
        } catch (IOException | RuntimeException e) {
            throw new IllegalStateException("cannot read FTB write manifest " + p + ": " + e.getMessage(), e);
        }
    }

    private static JsonObject emptyManifest() {
        JsonObject o = new JsonObject();
        o.addProperty("version", 1);
        o.add("chapters", new JsonObject());
        o.add("appendedChapters", new JsonObject());
        return o;
    }

    /** True when the manifest records this filename as an AI-owned chapter. */
    public boolean isOwned(String filename) {
        JsonObject chapters = loadManifest().getAsJsonObject("chapters");
        return chapters.has(filename) && chapters.get(filename).isJsonObject();
    }

    /**
     * Marks the chapter as AI-owned and appends one audit line. Returns the updated manifest.
     * {@code diff} is embedded into the audit entry as-is.
     */
    public JsonObject record(String filename, String title, String chapterCode, String operation,
                             String permission, String snapshot, long timeMs, JsonObject diff) {
        JsonObject manifest = loadManifest();
        JsonObject chapters = manifest.getAsJsonObject("chapters");
        JsonElement prevEl = chapters.get(filename);
        JsonObject prev = prevEl != null && prevEl.isJsonObject() ? prevEl.getAsJsonObject() : null;
        JsonObject entry = new JsonObject();
        entry.addProperty("filename", filename);
        entry.addProperty("title", title);
        entry.addProperty("chapterCode", chapterCode);
        entry.addProperty("origin", "ai");
        entry.addProperty("lastOperation", operation);
        long created = prev != null && prev.has("createdAtMs") && prev.get("createdAtMs").isJsonPrimitive()
                ? prev.get("createdAtMs").getAsLong() : timeMs;
        entry.addProperty("createdAtMs", created);
        entry.addProperty("updatedAtMs", timeMs);
        if (prev != null && prev.has("snapshots") && prev.get("snapshots").isJsonArray()) {
            entry.add("snapshots", prev.get("snapshots"));
        }
        chapters.add(filename, entry);
        writeAtomic(manifestPath(), GSON.toJson(manifest) + "\n");

        JsonObject audit = new JsonObject();
        audit.addProperty("timeMs", timeMs);
        audit.addProperty("time", Instant.ofEpochMilli(timeMs).toString());
        audit.addProperty("filename", filename);
        audit.addProperty("title", title);
        audit.addProperty("chapterCode", chapterCode);
        audit.addProperty("operation", operation);
        audit.addProperty("origin", "ai");
        audit.addProperty("permission", permission);
        if (snapshot != null && !snapshot.isBlank()) audit.addProperty("snapshot", snapshot);
        if (diff != null) audit.add("diff", diff);
        try {
            Files.createDirectories(dir);
            Files.writeString(auditPath(), GSON.toJson(audit) + "\n", StandardCharsets.UTF_8,
                    StandardOpenOption.CREATE, StandardOpenOption.APPEND);
        } catch (IOException e) {
            throw new IllegalStateException("failed to append FTB write audit: " + e.getMessage(), e);
        }
        return manifest;
    }

    /**
     * R40: records optional child nodes appended to an existing (author or AI) chapter.
     * Appends to {@code appendedChapters[filename].nodes} and writes one audit line.
     */
    public JsonObject recordAppended(String filename, String title, String chapterCode, String permission,
                                     String snapshot, long timeMs, JsonObject diff, JsonArray nodes, JsonArray anchors) {
        JsonObject manifest = loadManifest();
        JsonObject apps = manifest.getAsJsonObject("appendedChapters");
        JsonElement prevEl = apps.get(filename);
        JsonObject prev = prevEl != null && prevEl.isJsonObject() ? prevEl.getAsJsonObject() : null;
        JsonObject entry = new JsonObject();
        entry.addProperty("filename", filename);
        entry.addProperty("title", title);
        entry.addProperty("chapterCode", chapterCode);
        entry.addProperty("origin", "ai-appended");
        entry.addProperty("layer", "ai_appended");
        long created = prev != null && prev.has("createdAtMs") && prev.get("createdAtMs").isJsonPrimitive()
                ? prev.get("createdAtMs").getAsLong() : timeMs;
        entry.addProperty("createdAtMs", created);
        entry.addProperty("updatedAtMs", timeMs);
        JsonArray merged = new JsonArray();
        if (prev != null && prev.has("nodes") && prev.get("nodes").isJsonArray()) {
            for (JsonElement e : prev.getAsJsonArray("nodes")) {
                JsonObject n = e.isJsonObject() ? e.getAsJsonObject() : null;
                if (n == null) continue;
                merged.add(n);
            }
        }
        if (nodes != null) merged.addAll(nodes);
        entry.add("nodes", merged);
        if (anchors != null) entry.add("anchors", anchors.deepCopy());
        apps.add(filename, entry);
        writeAtomic(manifestPath(), GSON.toJson(manifest) + "\n");

        JsonObject audit = new JsonObject();
        audit.addProperty("timeMs", timeMs);
        audit.addProperty("time", Instant.ofEpochMilli(timeMs).toString());
        audit.addProperty("filename", filename);
        audit.addProperty("title", title);
        audit.addProperty("chapterCode", chapterCode);
        audit.addProperty("operation", "append-node");
        audit.addProperty("origin", "ai-appended");
        audit.addProperty("layer", "ai_appended");
        audit.addProperty("permission", permission);
        if (snapshot != null && !snapshot.isBlank()) audit.addProperty("snapshot", snapshot);
        if (diff != null) audit.add("diff", diff);
        if (nodes != null) audit.add("nodes", nodes.deepCopy());
        if (anchors != null) audit.add("anchors", anchors.deepCopy());
        try {
            Files.createDirectories(dir);
            Files.writeString(auditPath(), GSON.toJson(audit) + "\n", StandardCharsets.UTF_8,
                    StandardOpenOption.CREATE, StandardOpenOption.APPEND);
        } catch (IOException e) {
            throw new IllegalStateException("failed to append FTB write audit: " + e.getMessage(), e);
        }
        return manifest;
    }

    /**
     * R52: drops AI-owned chapter/appended-node entries after the cleanup button deleted them,
     * and appends one {@code purge-ai} audit line.
     */
    public JsonObject purgeEntries(List<String> chapterFiles, List<String> appendedFiles,
                                   int filesDeleted, int nodesRemoved, JsonObject details, long timeMs) {
        JsonObject manifest = loadManifest();
        JsonObject chapters = manifest.getAsJsonObject("chapters");
        JsonObject apps = manifest.getAsJsonObject("appendedChapters");
        if (chapterFiles != null) {
            for (String f : chapterFiles) chapters.remove(f);
        }
        if (appendedFiles != null) {
            for (String f : appendedFiles) apps.remove(f);
        }
        writeAtomic(manifestPath(), GSON.toJson(manifest) + "\n");

        JsonObject audit = new JsonObject();
        audit.addProperty("timeMs", timeMs);
        audit.addProperty("time", Instant.ofEpochMilli(timeMs).toString());
        audit.addProperty("operation", "purge-ai");
        audit.addProperty("origin", "ai");
        audit.addProperty("filesDeleted", filesDeleted);
        audit.addProperty("nodesRemoved", nodesRemoved);
        if (details != null) audit.add("details", details.deepCopy());
        try {
            Files.createDirectories(dir);
            Files.writeString(auditPath(), GSON.toJson(audit) + "\n", StandardCharsets.UTF_8,
                    StandardOpenOption.CREATE, StandardOpenOption.APPEND);
        } catch (IOException e) {
            throw new IllegalStateException("failed to append purge audit: " + e.getMessage(), e);
        }
        return manifest;
    }

    private static void writeAtomic(Path target, String text) {
        try {
            Path parent = target.getParent();
            if (parent != null) {
                Files.createDirectories(parent);
            }
            Path tmp = target.resolveSibling(target.getFileName() + ".tmp");
            Files.writeString(tmp, text, StandardCharsets.UTF_8);
            Files.move(tmp, target, StandardCopyOption.REPLACE_EXISTING);
        } catch (IOException e) {
            throw new IllegalStateException("failed to write " + target + ": " + e.getMessage(), e);
        }
    }
}
