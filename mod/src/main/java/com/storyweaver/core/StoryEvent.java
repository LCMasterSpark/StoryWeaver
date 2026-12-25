package com.storyweaver.core;

import java.util.Map;

/** One game event in the bridge event feed. Immutable. */
public record StoryEvent(long seq, long timeMs, String type, Map<String, Object> data) {
    public StoryEvent {
        data = Map.copyOf(data);
    }
}
