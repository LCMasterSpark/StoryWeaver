package com.storyweaver.story;

import com.google.gson.JsonObject;
import com.storyweaver.core.EventStore;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

public class StoryBookReloadTest {
    @Rule
    public TemporaryFolder tmp = new TemporaryFolder();

    private Path file() throws Exception {
        return tmp.getRoot().toPath().resolve("storyweaver").resolve("story.json");
    }

    @Test
    public void reloadPicksUpValidDiskChangesAndStaysUsable() throws Exception {
        EventStore events = new EventStore(16);
        events.add("player_join", Map.of("player", "Dev"));
        Path file = file();
        StoryBook book = new StoryBook(file, events);
        book.setWorldview("Original world", "warm");
        book.openChapter("First", "start");

        String external = "{\"version\":1,\"worldview\":\"Restored world\",\"tone\":\"cold\","
                + "\"chapters\":[{\"id\":7,\"title\":\"Restored\",\"summary\":\"s\",\"status\":\"active\"}],"
                + "\"summaries\":[],\"nextChapterId\":8,\"lastEventSeq\":1,\"updatedAt\":5}";
        Files.writeString(file, external, StandardCharsets.UTF_8);

        JsonObject reloaded = book.reload();
        assertEquals("Restored world", reloaded.get("worldview").getAsString());
        assertEquals("Restored", reloaded.getAsJsonArray("chapters").get(0).getAsJsonObject().get("title").getAsString());
        assertEquals("Restored world", book.get().get("worldview").getAsString());

        book.addSummary("after reload");
        assertEquals(1, book.get().getAsJsonArray("summaries").size());
    }

    @Test
    public void reloadRejectsInvalidJsonAndKeepsTheOldBook() throws Exception {
        Path file = file();
        StoryBook book = new StoryBook(file, new EventStore(16));
        book.setWorldview("Keep me", "tone");
        Files.writeString(file, "{ not json !!!", StandardCharsets.UTF_8);

        StoryBook.Invalid err = assertThrows(StoryBook.Invalid.class, book::reload);
        assertTrue(err.getMessage().contains("unreadable"));
        assertEquals("Keep me", book.get().get("worldview").getAsString());
    }

    @Test
    public void reloadRejectsNonObjectAndMissingFile() throws Exception {
        Path file = file();
        StoryBook book = new StoryBook(file, new EventStore(8));
        Files.createDirectories(file.getParent());
        Files.writeString(file, "[1,2,3]", StandardCharsets.UTF_8);
        StoryBook.Invalid nonObject = assertThrows(StoryBook.Invalid.class, book::reload);
        assertTrue(nonObject.getMessage().contains("JSON object"));

        Files.delete(file);
        StoryBook.Invalid missing = assertThrows(StoryBook.Invalid.class, book::reload);
        assertTrue(missing.getMessage().contains("not found"));
    }
}
