package com.storyweaver.core;

import org.junit.Test;

import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

public class NarrationLimiterTest {

    @Test
    public void cooldownBlocksUntilWindowElapses() {
        AtomicInteger cooldown = new AtomicInteger(10);
        AtomicInteger perMinute = new AtomicInteger(0);
        AtomicLong clock = new AtomicLong(1_000_000L);
        NarrationLimiter limiter = new NarrationLimiter(cooldown::get, perMinute::get, clock::get);

        assertTrue(limiter.allow());
        clock.set(1_005_000L);
        assertFalse(limiter.allow());
        clock.set(1_010_000L);
        assertTrue(limiter.allow());
        clock.set(1_015_000L);
        assertFalse(limiter.allow());
        cooldown.set(0);
        assertTrue(limiter.allow());
    }

    @Test
    public void perMinuteSlidesOverASixtySecondWindow() {
        AtomicInteger cooldown = new AtomicInteger(0);
        AtomicInteger perMinute = new AtomicInteger(2);
        AtomicLong clock = new AtomicLong(1_000L);
        NarrationLimiter limiter = new NarrationLimiter(cooldown::get, perMinute::get, clock::get);

        assertTrue(limiter.allow());
        clock.set(2_000L);
        assertTrue(limiter.allow());
        clock.set(3_000L);
        assertFalse(limiter.allow());
        clock.set(61_000L);
        assertTrue(limiter.allow());
        clock.set(61_500L);
        assertFalse(limiter.allow());
    }

    @Test
    public void disabledLimitsAndReset() {
        AtomicInteger cooldown = new AtomicInteger(0);
        AtomicInteger perMinute = new AtomicInteger(0);
        AtomicLong clock = new AtomicLong(0L);
        NarrationLimiter limiter = new NarrationLimiter(cooldown::get, perMinute::get, clock::get);
        assertTrue(limiter.allow());
        assertTrue(limiter.allow());

        cooldown.set(30);
        perMinute.set(1);
        NarrationLimiter limited = new NarrationLimiter(cooldown::get, perMinute::get, clock::get);
        assertTrue(limited.allow());
        clock.set(1_000L);
        assertFalse(limited.allow());
        limited.reset();
        assertTrue(limited.allow());
    }

    @Test
    public void chatTriggerStripsPrefixAndTrims() {
        assertEquals("hello", ChatTrigger.extract("!hello", "!"));
        assertEquals("hello", ChatTrigger.extract("!  hello  ", "!"));
        assertEquals("! story time", ChatTrigger.extract("!! story time", "!"));
        assertNull(ChatTrigger.extract("hello", "!"));
        assertNull(ChatTrigger.extract("!", "!"));
        assertNull(ChatTrigger.extract("!   ", "!"));
        assertNull(ChatTrigger.extract("anything", ""));
        assertNull(ChatTrigger.extract(null, "!"));
        assertEquals("go", ChatTrigger.extract(">>go", ">>"));
    }
}
