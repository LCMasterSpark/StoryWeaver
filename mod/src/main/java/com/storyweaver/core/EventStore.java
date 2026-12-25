package com.storyweaver.core;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import java.util.Map;

/** Thread-safe in-memory ring of recent game events, with monotonic sequence numbers. */
public final class EventStore {
    private final int capacity;
    private final Deque<StoryEvent> events = new ArrayDeque<>();
    private long nextSeq = 1;

    public EventStore(int capacity) {
        if (capacity < 1) {
            throw new IllegalArgumentException("capacity must be >= 1");
        }
        this.capacity = capacity;
    }

    public synchronized StoryEvent add(String type, Map<String, Object> data) {
        StoryEvent event = new StoryEvent(nextSeq++, System.currentTimeMillis(), type, data == null ? Map.of() : data);
        events.addLast(event);
        while (events.size() > capacity) {
            events.removeFirst();
        }
        return event;
    }

    /** Events with seq > afterSeq, oldest first, at most limit. */
    public synchronized List<StoryEvent> since(long afterSeq, int limit) {
        if (limit < 1) {
            return List.of();
        }
        List<StoryEvent> out = new ArrayList<>();
        for (StoryEvent e : events) {
            if (e.seq() > afterSeq) {
                out.add(e);
                if (out.size() >= limit) {
                    break;
                }
            }
        }
        return out;
    }

    public synchronized long latestSeq() {
        return nextSeq - 1;
    }

    public synchronized int size() {
        return events.size();
    }
}
