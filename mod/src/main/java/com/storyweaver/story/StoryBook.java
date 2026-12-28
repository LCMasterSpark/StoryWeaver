package com.storyweaver.story;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.storyweaver.core.EventStore;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;

/**
 * The StoryWeaver story book: one JSON file per world (worldDir/storyweaver/story.json).
 * Holds the worldview, chapters and a rolling list of summaries. Every mutation is saved to disk immediately.
 */
public final class StoryBook {
    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().disableHtmlEscaping().create();
    private static final Logger LOGGER = LogManager.getLogger("storyweaver-story");
    public static final int MAX_SUMMARIES = 100;

    /** Invalid request from the story host (HTTP 400). */
    public static final class Invalid extends RuntimeException {
        public Invalid(String message) {
            super(message);
        }
    }

    private final Path file;
    private final EventStore events;
    private JsonObject root;

    public StoryBook(Path file, EventStore events) {
        this.file = file;
        this.events = events;
        this.root = load();
    }

    public synchronized JsonObject get() {
        return root.deepCopy();
    }

    /**
     * Re-read the story book from disk (for snapshot restore). Invalid JSON, a non-object
     * document or a missing file never replaces the in-memory book: the old book stays live.
     */
    public synchronized JsonObject reload() {
        if (!Files.isRegularFile(file)) {
            throw new Invalid("story book file not found: " + file.getFileName());
        }
        JsonElement parsed;
        try {
            parsed = JsonParser.parseString(Files.readString(file, StandardCharsets.UTF_8));
        } catch (IOException | RuntimeException e) {
            throw new Invalid("story book is unreadable: " + e.getMessage());
        }
        if (!parsed.isJsonObject()) {
            throw new Invalid("story book is not a JSON object");
        }
        JsonObject fresh = parsed.getAsJsonObject();
        normalize(fresh);
        root = fresh;
        LOGGER.info("StoryWeaver reloaded story book from {}", file);
        return root.deepCopy();
    }

    public synchronized JsonObject setWorldview(String worldview, String tone) {
        require(worldview, "worldview", 4000);
        if (tone != null && tone.length() > 400) {
            throw new Invalid("tone must be at most 400 characters");
        }
        root.addProperty("worldview", worldview);
        if (tone != null) {
            root.addProperty("tone", tone);
        }
        stamp();
        save();
        return root.deepCopy();
    }

    public synchronized JsonObject openChapter(String title, String summary) {
        require(title, "title", 200);
        if (summary != null && summary.length() > 2000) {
            throw new Invalid("summary must be at most 2000 characters");
        }
        long now = System.currentTimeMillis();
        JsonArray chapters = root.getAsJsonArray("chapters");
        for (JsonElement el : chapters) {
            JsonObject ch = el.getAsJsonObject();
            if ("active".equals(ch.get("status").getAsString())) {
                ch.addProperty("status", "finished");
                ch.addProperty("closedAtMs", now);
            }
        }
        int id = root.get("nextChapterId").getAsInt();
        JsonObject chapter = new JsonObject();
        chapter.addProperty("id", id);
        chapter.addProperty("title", title);
        chapter.addProperty("summary", summary == null ? "" : summary);
        chapter.addProperty("status", "active");
        chapter.addProperty("openedAtMs", now);
        chapters.add(chapter);
        root.addProperty("nextChapterId", id + 1);
        stamp();
        save();
        return root.deepCopy();
    }

    public synchronized JsonObject addSummary(String text) {
        require(text, "text", 2000);
        JsonObject entry = new JsonObject();
        entry.addProperty("timeMs", System.currentTimeMillis());
        entry.addProperty("text", text);
        JsonArray summaries = root.getAsJsonArray("summaries");
        summaries.add(entry);
        while (summaries.size() > MAX_SUMMARIES) {
            summaries.remove(0);
        }
        stamp();
        save();
        return root.deepCopy();
    }

    private void stamp() {
        root.addProperty("lastEventSeq", events.latestSeq());
        root.addProperty("updatedAt", System.currentTimeMillis());
    }

    private static void require(String value, String name, int max) {
        if (value == null || value.isBlank()) {
            throw new Invalid("missing non-empty string field: " + name);
        }
        if (value.length() > max) {
            throw new Invalid(name + " too long (max " + max + " chars)");
        }
    }

    private JsonObject load() {
        if (Files.isRegularFile(file)) {
            try {
                JsonElement parsed = JsonParser.parseString(Files.readString(file, StandardCharsets.UTF_8));
                if (parsed.isJsonObject()) {
                    JsonObject o = parsed.getAsJsonObject();
                    normalize(o);
                    LOGGER.info("StoryWeaver loaded story book from {}", file);
                    return o;
                }
            } catch (IOException | RuntimeException e) {
                LOGGER.warn("StoryWeaver story book at {} is unreadable, starting a fresh one: {}", file, e.toString());
            }
        }
        return newBook();
    }

    private static void normalize(JsonObject o) {
        if (!o.has("version")) o.addProperty("version", 1);
        if (!o.has("worldview") || !o.get("worldview").isJsonPrimitive()) o.addProperty("worldview", "");
        if (!o.has("tone") || !o.get("tone").isJsonPrimitive()) o.addProperty("tone", "");
        if (!o.has("chapters") || !o.get("chapters").isJsonArray()) o.add("chapters", new JsonArray());
        if (!o.has("summaries") || !o.get("summaries").isJsonArray()) o.add("summaries", new JsonArray());
        if (!o.has("nextChapterId") || !o.get("nextChapterId").isJsonPrimitive()) o.addProperty("nextChapterId", o.getAsJsonArray("chapters").size() + 1);
        if (!o.has("lastEventSeq") || !o.get("lastEventSeq").isJsonPrimitive()) o.addProperty("lastEventSeq", 0);
        if (!o.has("updatedAt") || !o.get("updatedAt").isJsonPrimitive()) o.addProperty("updatedAt", 0);
    }

    private JsonObject newBook() {
        JsonObject o = new JsonObject();
        o.addProperty("version", 1);
        o.addProperty("worldview", "");
        o.addProperty("tone", "");
        o.add("chapters", new JsonArray());
        o.add("summaries", new JsonArray());
        o.addProperty("nextChapterId", 1);
        o.addProperty("lastEventSeq", events.latestSeq());
        o.addProperty("updatedAt", System.currentTimeMillis());
        return o;
    }

    private void save() {
        try {
            Path parent = file.getParent();
            if (parent != null) {
                Files.createDirectories(parent);
            }
            Path tmp = file.resolveSibling(file.getFileName() + ".tmp");
            Files.writeString(tmp, GSON.toJson(root) + "\n", StandardCharsets.UTF_8);
            Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING);
        } catch (IOException e) {
            throw new IllegalStateException("could not write story book " + file + ": " + e, e);
        }
    }
}
