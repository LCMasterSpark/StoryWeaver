package com.storyweaver.ftb;

import java.util.List;
import org.junit.Assert;
import org.junit.Test;

public class ChapterGroupsTest {

    private static final String SAMPLE = "{\n"
            + "\tchapter_groups: [\n"
            + "\t\t{ id: \"47CBC273F99ABF08\", title: \"&6&l《新手指引》\" }\n"
            + "\t\t{ id: \"62c63f0b317dee9d\", title: \"&l&4《主线任务》\" }\n"
            + "\t]\n"
            + "}\n";

    @Test
    public void parsesExistingGroups() {
        List<ChapterGroups.Group> groups = ChapterGroups.parse(SAMPLE);
        Assert.assertEquals(2, groups.size());
        Assert.assertEquals("47CBC273F99ABF08", ChapterGroups.findByCode(groups, "47cbc273f99abf08").id);
        Assert.assertEquals("&l&4《主线任务》", ChapterGroups.findByTitle(groups, "&l&4《主线任务》").title);
        Assert.assertEquals("62C63F0B317DEE9D", ChapterGroups.findByCode(groups, " 62C63F0B317DEE9D ").id);
        Assert.assertNull(ChapterGroups.findByCode(groups, "0000000000000000"));
        Assert.assertNull(ChapterGroups.findByTitle(groups, "missing"));
        Assert.assertTrue(ChapterGroups.parse("").isEmpty());
        Assert.assertTrue(ChapterGroups.parse("not a groups file").isEmpty());
    }

    @Test
    public void appendsEntryAndKeepsExistingText() {
        String updated = ChapterGroups.appendGroup(SAMPLE, "a1b2c3d4e5f60718", "霜原纪事");
        List<ChapterGroups.Group> groups = ChapterGroups.parse(updated);
        Assert.assertEquals(3, groups.size());
        Assert.assertEquals("A1B2C3D4E5F60718", groups.get(2).id);
        Assert.assertEquals("霜原纪事", groups.get(2).title);
        Assert.assertTrue(updated.startsWith("{\n\tchapter_groups: [\n\t\t{ id: \"47CBC273F99ABF08\""));
        Assert.assertTrue(updated.contains("\t\t{ id: \"A1B2C3D4E5F60718\", title: \"霜原纪事\" }\n\t]\n}\n"));
    }

    @Test
    public void appendCreatesTemplateWhenFileMissing() {
        String updated = ChapterGroups.appendGroup("", "A1B2C3D4E5F60718", "新组");
        List<ChapterGroups.Group> groups = ChapterGroups.parse(updated);
        Assert.assertEquals(1, groups.size());
        Assert.assertEquals("新组", groups.get(0).title);
        Assert.assertTrue(updated.trim().startsWith("{\n\tchapter_groups: ["));
        Assert.assertTrue(updated.trim().endsWith("}"));
        Assert.assertTrue(updated.contains("\t\t{ id: \"A1B2C3D4E5F60718\", title: \"新组\" }\n\t]\n}\n"));
    }

    @Test
    public void escapesAndUnescapesQuotesAndBackslashes() {
        String title = "&6\"引号\" \\ 反斜杠\n换行";
        String escaped = ChapterGroups.escape(title);
        Assert.assertFalse(escaped.contains("\n"));
        String updated = ChapterGroups.appendGroup(SAMPLE, "A1B2C3D4E5F60718", title);
        List<ChapterGroups.Group> groups = ChapterGroups.parse(updated);
        Assert.assertEquals(3, groups.size());
        Assert.assertEquals("&6\"引号\" \\ 反斜杠 换行", groups.get(2).title);
        Assert.assertThrows(IllegalArgumentException.class,
                () -> ChapterGroups.appendGroup(SAMPLE, "XYZ", "bad code"));
        Assert.assertThrows(IllegalArgumentException.class,
                () -> ChapterGroups.appendGroup("not a groups file", "A1B2C3D4E5F60718", "x"));
    }
}
