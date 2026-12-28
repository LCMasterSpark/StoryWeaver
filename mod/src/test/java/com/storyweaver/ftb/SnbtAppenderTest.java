package com.storyweaver.ftb;

import org.junit.Assert;
import org.junit.Test;

import java.util.List;

public class SnbtAppenderTest {
    @Test
    public void appendsToNonEmptyListWithoutTouchingOriginalBytes() {
        String original = "{ id: \"AAAA\", title: \"Ch\", quests: [\n    { id: \"Q1\", title: \"old\" }\n  ], subtitle: [\"s\"] }";
        String snippet = "{ id: \"Q2\", title: \"new\", optional: true }";
        String out = SnbtAppender.appendQuests(original, List.of(snippet));
        Assert.assertTrue(out.startsWith("{ id: \"AAAA\", title: \"Ch\", quests: [\n    { id: \"Q1\", title: \"old\" },\n    { id: \"Q2\", title: \"new\", optional: true }\n  ], subtitle: [\"s\"] }"));
        Assert.assertEquals(original.replace(" }\n  ], subtitle", " },\n    " + snippet + "\n  ], subtitle"), out);
    }

    @Test
    public void appendsToEmptyList() {
        String original = "{ title: \"Ch\", quests: [ ] }";
        String out = SnbtAppender.appendQuests(original, List.of("{ id: \"Q1\" }", "{ id: \"Q2\" }"));
        Assert.assertEquals("{ title: \"Ch\", quests: [\n    { id: \"Q1\" },\n    { id: \"Q2\" }\n  ] }", out);
    }

    @Test
    public void ignoresBracketsInsideStrings() {
        String original = "{ title: \"quests: [fake]\", quests: [ { id: \"Q1\" } ] }";
        int[] span = SnbtAppender.findQuestsList(original);
        Assert.assertEquals("] }", original.substring(span[1], span[1] + 3));
        String out = SnbtAppender.appendQuests(original, List.of("{ id: \"Q2\" }"));
        Assert.assertTrue(out.endsWith("{ id: \"Q1\" },\n    { id: \"Q2\" }\n  ] }"));
    }

    @Test
    public void rejectsMissingOrUnclosedList() {
        try {
            SnbtAppender.appendQuests("{ title: \"x\" }", List.of("{ id: \"Q1\" }"));
            Assert.fail("expected rejection");
        } catch (IllegalArgumentException e) {
            Assert.assertTrue(e.getMessage().contains("quests"));
        }
        try {
            SnbtAppender.appendQuests("{ quests: [ { id: \"Q1\" } }", List.of("{ id: \"Q1\" }"));
            Assert.fail("expected rejection");
        } catch (IllegalArgumentException e) {
            Assert.assertTrue(e.getMessage().contains("not closed"));
        }
        try {
            SnbtAppender.appendQuests("{ quests: [] }", List.of());
            Assert.fail("expected rejection");
        } catch (IllegalArgumentException e) {
            Assert.assertTrue(e.getMessage().contains("no quest snippets"));
        }
    }
}
