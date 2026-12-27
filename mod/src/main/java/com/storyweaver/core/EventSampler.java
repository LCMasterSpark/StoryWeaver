package com.storyweaver.core;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Per-window per-type cap for high-noise events. Allowed events are recorded normally; events over
 * the cap are suppressed and reported once as a single event_summary when the window rolls over.
 */
public final class EventSampler {
    private long windowStart = -1L;
    private final Map<String, Integer> sampled = new LinkedHashMap<>();
    private final Map<String, Integer> suppressed = new LinkedHashMap<>();

    /** Returns true when this event should be recorded (within the per-type cap for the window). */
    public boolean allow(String type, long nowMs, int maxPerTypePerWindow) {
        if (maxPerTypePerWindow <= 0) {
            return true;
        }
        if (windowStart < 0L) {
            windowStart = nowMs;
        }
        int count = sampled.getOrDefault(type, 0);
        if (count < maxPerTypePerWindow) {
            sampled.put(type, count + 1);
            return true;
        }
        suppressed.merge(type, 1, Integer::sum);
        return false;
    }

    /**
     * Rolls the window when it has elapsed and returns one summary map per type that had suppressed
     * events: {type, sampled, suppressed, windowSeconds}.
     */
    public List<Map<String, Object>> rollover(long nowMs, int windowSeconds) {
        List<Map<String, Object>> out = new ArrayList<>();
        if (windowStart < 0L) {
            windowStart = nowMs;
            return out;
        }
        int span = Math.max(1, windowSeconds);
        if (nowMs - windowStart < span * 1000L) {
            return out;
        }
        for (Map.Entry<String, Integer> e : suppressed.entrySet()) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("type", e.getKey());
            m.put("sampled", sampled.getOrDefault(e.getKey(), 0));
            m.put("suppressed", e.getValue());
            m.put("windowSeconds", span);
            out.add(m);
        }
        sampled.clear();
        suppressed.clear();
        windowStart = nowMs;
        return out;
    }
}
