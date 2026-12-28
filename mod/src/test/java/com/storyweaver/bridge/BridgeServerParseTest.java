package com.storyweaver.bridge;

import com.google.gson.JsonObject;
import org.junit.Assert;
import org.junit.Test;

import java.util.Map;

/** R31: BridgeServer 的纯参数辅助函数（HTTP 路由里没有 MC 依赖的那部分）单元测试。 */
public class BridgeServerParseTest {
    @Test
    public void round2RoundsToTwoDecimals() {
        Assert.assertEquals(1.23d, BridgeServer.round2(1.234d), 1e-9);
        Assert.assertEquals(1.24d, BridgeServer.round2(1.236d), 1e-9);
        Assert.assertEquals(-1.24d, BridgeServer.round2(-1.236d), 1e-9);
        Assert.assertEquals(0.0d, BridgeServer.round2(0.0d), 1e-9);
    }

    @Test
    public void stringFieldHandlesMissingNullAndWrongType() {
        JsonObject o = new JsonObject();
        Assert.assertNull(BridgeServer.stringField(o, "x"));
        o.add("x", com.google.gson.JsonNull.INSTANCE);
        Assert.assertNull(BridgeServer.stringField(o, "x"));
        o.addProperty("x", " hello ");
        Assert.assertEquals(" hello ", BridgeServer.stringField(o, "x"));
        o.addProperty("x", 7);
        try {
            BridgeServer.stringField(o, "x");
            Assert.fail("expected rejection");
        } catch (RuntimeException e) {
            Assert.assertTrue(e.getMessage().contains("field must be a string: x"));
        }
    }

    @Test
    public void intFieldDefaultsClampsAndRejects() {
        JsonObject o = new JsonObject();
        Assert.assertEquals(5, BridgeServer.intField(o, "n", 5, 0, 10));
        o.addProperty("n", 9);
        Assert.assertEquals(9, BridgeServer.intField(o, "n", 5, 0, 10));
        o.addProperty("n", 11);
        try {
            BridgeServer.intField(o, "n", 5, 0, 10);
            Assert.fail("expected out of range");
        } catch (RuntimeException e) {
            Assert.assertTrue(e.getMessage().contains("field out of range [0, 10]: n"));
        }
        o.addProperty("n", "9");
        try {
            BridgeServer.intField(o, "n", 5, 0, 10);
            Assert.fail("expected wrong type");
        } catch (RuntimeException e) {
            Assert.assertTrue(e.getMessage().contains("field must be a number: n"));
        }
    }

    @Test
    public void parseLongFallsBackOnBadOrBlankInput() {
        Assert.assertEquals(3L, BridgeServer.parseLong(null, 3L));
        Assert.assertEquals(3L, BridgeServer.parseLong("  ", 3L));
        Assert.assertEquals(42L, BridgeServer.parseLong(" 42 ", 3L));
        Assert.assertEquals(3L, BridgeServer.parseLong("abc", 3L));
    }

    @Test
    public void parseIdAcceptsNumbersAndRejectsGarbage() {
        Assert.assertNull(BridgeServer.parseId(null));
        Assert.assertNull(BridgeServer.parseId(" "));
        Assert.assertEquals(Long.valueOf(123L), BridgeServer.parseId(" 123 "));
        try {
            BridgeServer.parseId("abc");
            Assert.fail("expected rejection");
        } catch (RuntimeException e) {
            Assert.assertTrue(e.getMessage().contains("chapter must be a numeric id: abc"));
        }
    }

    @Test
    public void parseQueryDecodesPairsAndMissingValues() {
        Assert.assertTrue(BridgeServer.parseQuery(null).isEmpty());
        Assert.assertTrue(BridgeServer.parseQuery("").isEmpty());
        Map<String, String> q = BridgeServer.parseQuery("since=5&code=AB%20C&flag");
        Assert.assertEquals("5", q.get("since"));
        Assert.assertEquals("AB C", q.get("code"));
        Assert.assertEquals("", q.get("flag"));
        Assert.assertEquals("a b", BridgeServer.parseQuery("k=a+b").get("k"));
        Assert.assertEquals(3, q.size());
    }
}
