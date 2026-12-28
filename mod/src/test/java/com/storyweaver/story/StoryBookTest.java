package com.storyweaver.story;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.storyweaver.core.EventStore;
import org.junit.Assert;
import org.junit.Test;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

/** R31: StoryBook 纯行为测试（世界故事书的默认值、篇章切换、摘要上限与校验）。 */
public class StoryBookTest {
    private static Path tempDir() {
        try {
            return Files.createTempDirectory("sw-story-");
        } catch (IOException e) {
            throw new RuntimeException(e);
        }
    }

    private static StoryBook freshBook(Path dir) {
        return new StoryBook(dir.resolve("storyweaver").resolve("story.json"), new EventStore(64));
    }

    @Test
    public void newBookHasDefaultsAndStampsEventSeq() throws Exception {
        Path dir = Files.createTempDirectory("sw-story-");
        EventStore events = new EventStore(64);
        StoryBook book = new StoryBook(dir.resolve("storyweaver").resolve("story.json"), events);
        JsonObject o = book.get();
        Assert.assertEquals(1, o.get("version").getAsInt());
        Assert.assertEquals("", o.get("worldview").getAsString());
        Assert.assertEquals(0, o.getAsJsonArray("chapters").size());
        Assert.assertEquals(0, o.getAsJsonArray("summaries").size());
        Assert.assertEquals(1, o.get("nextChapterId").getAsInt());
        Assert.assertEquals(events.latestSeq(), o.get("lastEventSeq").getAsLong());
    }

    @Test
    public void setWorldviewPersistsAndGetReturnsCopy() throws Exception {
        Path dir = Files.createTempDirectory("sw-story-");
        Path file = dir.resolve("storyweaver").resolve("story.json");
        StoryBook book = new StoryBook(file, new EventStore(64));
        book.setWorldview("炉火世界观", "温和");
        Assert.assertTrue(Files.exists(file));
        Assert.assertEquals("炉火", new StoryBook(file, new EventStore(64)).get().get("worldview").getAsString().substring(0, 2));
        JsonObject copy = book.get();
        copy.addProperty("worldview", "mutated");
        Assert.assertEquals("炉火世界观", book.get().get("worldview").getAsString());
    }

    @Test
    public void openChapterClosesPreviousAndIncrementsId() {
        StoryBook book = freshBook(tempDir());
        book.openChapter("第一夜", "火种");
        JsonObject after = book.openChapter("第二夜", "余烬");
        JsonArray chapters = after.getAsJsonArray("chapters");
        Assert.assertEquals(2, chapters.size());
        JsonObject first = chapters.get(0).getAsJsonObject();
        JsonObject second = chapters.get(1).getAsJsonObject();
        Assert.assertEquals("finished", first.get("status").getAsString());
        Assert.assertTrue(first.has("closedAtMs"));
        Assert.assertEquals("active", second.get("status").getAsString());
        Assert.assertEquals(2, second.get("id").getAsInt());
        Assert.assertEquals(3, after.get("nextChapterId").getAsInt());
        Assert.assertEquals("余烬", second.get("summary").getAsString());
    }

    @Test
    public void addSummaryCapsAtMaxSummaries() {
        StoryBook book = freshBook(tempDir());
        for (int i = 1; i <= StoryBook.MAX_SUMMARIES + 5; i++) {
            book.addSummary("片段 " + i);
        }
        JsonArray summaries = book.get().getAsJsonArray("summaries");
        Assert.assertEquals(StoryBook.MAX_SUMMARIES, summaries.size());
        Assert.assertEquals("片段 6", summaries.get(0).getAsJsonObject().get("text").getAsString());
        Assert.assertEquals("片段 " + (StoryBook.MAX_SUMMARIES + 5),
                summaries.get(StoryBook.MAX_SUMMARIES - 1).getAsJsonObject().get("text").getAsString());
    }

    @Test
    public void invalidArgumentsAreRejected() {
        StoryBook book = freshBook(tempDir());
        try {
            book.setWorldview(" ", null);
            Assert.fail("blank worldview must be rejected");
        } catch (StoryBook.Invalid e) {
            Assert.assertTrue(e.getMessage().contains("worldview"));
        }
        try {
            book.openChapter("ok", "x".repeat(2001));
            Assert.fail("long summary must be rejected");
        } catch (StoryBook.Invalid e) {
            Assert.assertTrue(e.getMessage().contains("summary"));
        }
        try {
            book.addSummary("x".repeat(2001));
            Assert.fail("long summary text must be rejected");
        } catch (StoryBook.Invalid e) {
            Assert.assertTrue(e.getMessage().contains("text"));
        }
    }

    @Test
    public void corruptFileStartsFreshBookButReloadKeepsOldOne() throws Exception {
        Path dir = Files.createTempDirectory("sw-story-");
        Path file = dir.resolve("storyweaver").resolve("story.json");
        StoryBook book = new StoryBook(file, new EventStore(64));
        book.setWorldview("旧世界", null);
        Files.writeString(file, "{broken", StandardCharsets.UTF_8);
        try {
            book.reload();
            Assert.fail("broken json must be rejected");
        } catch (StoryBook.Invalid e) {
            Assert.assertTrue(e.getMessage().contains("unreadable"));
        }
        Assert.assertEquals("旧世界", book.get().get("worldview").getAsString());
        Assert.assertEquals("", new StoryBook(file, new EventStore(64)).get().get("worldview").getAsString());
    }
}
