package com.storyweaver.ftb;

import org.junit.Assert;
import org.junit.Test;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

/** R31: FtbQuests 中不依赖 MinecraftServer / FTB 运行时的纯辅助函数单元测试。 */
public class FtbQuestsHelpersTest {
    @Test
    public void hexIsSixteenUppercaseDigits() {
        Assert.assertEquals("000000000000001F", FtbQuests.hex(0x1FL));
        Assert.assertEquals("FFFFFFFFFFFFFFFF", FtbQuests.hex(-1L));
        Assert.assertEquals(16, FtbQuests.hex(123456789L).length());
    }

    @Test
    public void normCodeTrimsAndUppercases() {
        Assert.assertEquals("AB12CD", FtbQuests.normCode(" ab12cd "));
        Assert.assertEquals("", FtbQuests.normCode(null));
        Assert.assertEquals("", FtbQuests.normCode("   "));
    }

    @Test
    public void resolveQuestTargetFindsExistingCodeOrChapterKey() {
        Set<String> existing = Set.of("AABBCCDDEEFF0011");
        Map<String, String> keys = new LinkedHashMap<>();
        keys.put("bonfire", "1122334455667788");
        Assert.assertEquals("AABBCCDDEEFF0011", FtbQuests.resolveQuestTarget(" aabbccddeeff0011 ", existing, keys));
        Assert.assertEquals("1122334455667788", FtbQuests.resolveQuestTarget("bonfire", existing, keys));
        try {
            FtbQuests.resolveQuestTarget("missing", existing, keys);
            Assert.fail("expected unknown quest target");
        } catch (RuntimeException e) {
            Assert.assertTrue(e.getMessage().contains("unknown questLink quest: missing"));
        }
    }

    @Test
    public void escEscapesQuotesBackslashAndControlChars() {
        Assert.assertEquals("a\\\\b\\\"c", FtbQuests.esc("a\\b\"c"));
        Assert.assertEquals("ab  cd", FtbQuests.esc("ab\n\tcd"));
        Assert.assertEquals("中文保持", FtbQuests.esc("中文保持"));
    }
}
