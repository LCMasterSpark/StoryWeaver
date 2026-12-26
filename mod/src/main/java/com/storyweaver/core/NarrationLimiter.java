package com.storyweaver.core;

import java.util.ArrayDeque;
import java.util.function.IntSupplier;
import java.util.function.LongSupplier;

/**
 * Shared rate limiter for the LLM's broadcasts (say and title).
 * cooldownSeconds &lt;= 0 and maxPerMinute &lt;= 0 both mean "off".
 */
public final class NarrationLimiter {
    private static final long WINDOW_MS = 60_000L;

    private final IntSupplier cooldownSeconds;
    private final IntSupplier maxPerMinute;
    private final LongSupplier clockMs;
    private final ArrayDeque<Long> recent = new ArrayDeque<>();
    private long lastAllowedMs = Long.MIN_VALUE;

    public NarrationLimiter(IntSupplier cooldownSeconds, IntSupplier maxPerMinute, LongSupplier clockMs) {
        this.cooldownSeconds = cooldownSeconds;
        this.maxPerMinute = maxPerMinute;
        this.clockMs = clockMs;
    }

    public synchronized boolean allow() {
        long now = clockMs.getAsLong();
        int cooldown = Math.max(0, cooldownSeconds.getAsInt());
        int max = Math.max(0, maxPerMinute.getAsInt());
        if (cooldown > 0 && lastAllowedMs != Long.MIN_VALUE && now - lastAllowedMs < cooldown * 1000L) {
            return false;
        }
        if (max > 0) {
            while (!recent.isEmpty() && now - recent.peekFirst() >= WINDOW_MS) {
                recent.pollFirst();
            }
            if (recent.size() >= max) {
                return false;
            }
        }
        lastAllowedMs = now;
        if (max > 0) {
            recent.addLast(now);
        }
        return true;
    }

    public synchronized void reset() {
        recent.clear();
        lastAllowedMs = Long.MIN_VALUE;
    }
}
