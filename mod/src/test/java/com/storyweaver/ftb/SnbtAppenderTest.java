package com.storyweaver.ftb;

import org.junit.Assert;
import org.junit.Test;

import java.util.List;
import java.util.Set;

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
        Assert.assertTrue(out.endsWith("{ id: \"Q1\" },\n    { id: \"Q2\" } ] }"));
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

    @Test
    public void removeQuestsRestoresAuthorBytesExactly() {
        String author = "{ id: \"AAAAAAAAAAAAAAAA\", title: \"Ch\", quests: [\n    { id: \"1111111111111111\", title: \"old\" }\n  ], subtitle: [\"s\"] }";
        String appended = SnbtAppender.appendQuests(author,
                List.of("{ id: \"2222222222222222\", title: \"new\", optional: true }",
                        "{ id: \"3333333333333333\", title: \"new2\" }"));
        SnbtAppender.Removal removal = SnbtAppender.removeQuests(appended,
                Set.of("2222222222222222", "3333333333333333"));
        Assert.assertEquals(2, removal.removed);
        Assert.assertEquals(author, removal.text);
    }

    @Test
    public void removeQuestsIgnoresNestedIdsAndMiddleQuests() {
        String original = "{ quests: [ { id: \"1111111111111111\", tasks: [ { id: \"2222222222222222\" } ] }, { id: \"3333333333333333\" } ] }";
        SnbtAppender.Removal nested = SnbtAppender.removeQuests(original, Set.of("2222222222222222"));
        Assert.assertEquals(0, nested.removed);
        Assert.assertEquals(original, nested.text);

        SnbtAppender.Removal top = SnbtAppender.removeQuests(original, Set.of("1111111111111111"));
        Assert.assertEquals(1, top.removed);
        Assert.assertEquals("{ quests: [ { id: \"3333333333333333\" } ] }", top.text);
    }

    @Test
    public void removeQuestsLeavesEmptyListWhenAllRemoved() {
        String original = "{ title: \"Ch\", quests: [ { id: \"1111111111111111\" } ] }";
        SnbtAppender.Removal removal = SnbtAppender.removeQuests(original, Set.of("1111111111111111"));
        Assert.assertEquals(1, removal.removed);
        Assert.assertEquals("{ title: \"Ch\", quests: [] }", removal.text);
    }
    @Test
    public void removeQuestsHandlesFtbNewlineSeparatedQuests() {
        String author = "{ quests: [\n\t\t{\n\t\t\tid: \"1111111111111111\"\n\t\t}\n\t]\n}";
        String current = "{ quests: [\n\t\t{\n\t\t\tid: \"1111111111111111\"\n\t\t}\n\t\t{\n\t\t\tid: \"2222222222222222\"\n\t\t}\n\t]\n}";
        SnbtAppender.Removal removal = SnbtAppender.removeQuests(current, Set.of("2222222222222222"));
        Assert.assertEquals(1, removal.removed);
        Assert.assertEquals(author, removal.text);
        String comma = "{ quests: [\n\t\t{\n\t\t\tid: \"1111111111111111\"\n\t\t},\n    { id: \"3333333333333333\" }\n  ]\n}";
        Assert.assertEquals("{ quests: [\n\t\t{\n\t\t\tid: \"1111111111111111\"\n\t\t}\n  ]\n}",
                SnbtAppender.removeQuests(comma, Set.of("3333333333333333")).text);
    }
    @Test
    public void appendThenRemoveRestoresCrlfAuthorBytesExactly() {
        String author = "{ id: \"AAAAAAAAAAAAAAAA\", quests: [\r\n\t\t{ id: \"1111111111111111\", title: \"old\" }\r\n\t], title: \"Ch\" }";
        String appended = SnbtAppender.appendQuests(author, List.of("{ id: \"2222222222222222\", title: \"new\" }"));
        SnbtAppender.Removal removal = SnbtAppender.removeQuests(appended, Set.of("2222222222222222"));
        Assert.assertEquals(1, removal.removed);
        Assert.assertEquals(author, removal.text);
    }

}
