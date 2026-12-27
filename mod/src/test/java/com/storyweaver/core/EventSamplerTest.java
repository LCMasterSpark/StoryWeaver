package com.storyweaver.core;

import org.junit.Assert;
import org.junit.Test;

import java.util.List;
import java.util.Map;

public class EventSamplerTest {
    @Test
    public void allowsWithinCapAndSuppressesOverflow() {
        EventSampler s = new EventSampler();
        for (int i = 0; i < 3; i++) {
            Assert.assertTrue(s.allow("craft", 1000L, 3));
        }
        Assert.assertFalse(s.allow("craft", 1001L, 3));
        Assert.assertFalse(s.allow("craft", 1002L, 3));
        Assert.assertTrue(s.allow("smelt", 1003L, 3));
    }

    @Test
    public void unlimitedWhenCapIsZero() {
        EventSampler s = new EventSampler();
        for (int i = 0; i < 100; i++) {
            Assert.assertTrue(s.allow("block_break", 1000L, 0));
        }
        List<Map<String, Object>> out = s.rollover(1000L + 60000L, 60);
        Assert.assertTrue(out.isEmpty());
    }

    @Test
    public void rolloverReportsSuppressedAndResetsWindow() {
        EventSampler s = new EventSampler();
        s.allow("craft", 1000L, 2);
        s.allow("craft", 1100L, 2);
        s.allow("craft", 1200L, 2);
        s.allow("craft", 1300L, 2);
        Assert.assertTrue(s.rollover(1000L + 59999L, 60).isEmpty());
        List<Map<String, Object>> out = s.rollover(1000L + 60000L, 60);
        Assert.assertEquals(1, out.size());
        Map<String, Object> m = out.get(0);
        Assert.assertEquals("craft", m.get("type"));
        Assert.assertEquals(2, m.get("sampled"));
        Assert.assertEquals(2, m.get("suppressed"));
        Assert.assertEquals(60, m.get("windowSeconds"));
        // new window starts fresh
        Assert.assertTrue(s.allow("craft", 1000L + 60001L, 2));
        Assert.assertTrue(s.rollover(1000L + 60000L + 59999L, 60).isEmpty());
    }
}
