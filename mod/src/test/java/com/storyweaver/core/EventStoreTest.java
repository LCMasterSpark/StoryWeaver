package com.storyweaver.core;

import org.junit.Test;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotSame;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

public class EventStoreTest {
    @Test
    public void seqIsMonotonicAndSinceFilters() {
        EventStore store = new EventStore(8);
        StoryEvent first = store.add("player_join", Map.of("player", "Dev"));
        StoryEvent second = store.add("chat", Map.of("player", "Dev", "message", "hi"));
        StoryEvent third = store.add("player_death", Map.of("cause", "generic"));

        assertEquals(1, first.seq());
        assertEquals(2, second.seq());
        assertEquals(3, third.seq());
        assertEquals(3, store.latestSeq());
        assertEquals(3, store.size());

        List<StoryEvent> afterFirst = store.since(first.seq(), 10);
        assertEquals(2, afterFirst.size());
        assertEquals("chat", afterFirst.get(0).type());
        assertEquals("player_death", afterFirst.get(1).type());
        assertTrue(store.since(3, 10).isEmpty());
    }

    @Test
    public void limitAndRingEviction() {
        EventStore store = new EventStore(3);
        for (int i = 1; i <= 5; i++) {
            store.add("tick", Map.of("n", i));
        }
        assertEquals(3, store.size());
        assertEquals(5, store.latestSeq());
        assertEquals(3, store.since(0, 10).size());
        assertEquals(2, store.since(0, 2).size());
        assertEquals(4, store.since(3, 10).get(0).seq());
        assertEquals(3, store.since(0, 10).get(0).seq());
    }

    @Test
    public void eventDataIsCopiedAndImmutable() {
        EventStore store = new EventStore(4);
        HashMap<String, Object> input = new HashMap<>();
        input.put("player", "Dev");
        StoryEvent event = store.add("player_join", input);
        input.put("player", "Changed");
        assertEquals("Dev", event.data().get("player"));
        assertThrows(UnsupportedOperationException.class, () -> event.data().put("x", "y"));
        assertNotSame(input, event.data());
    }

    @Test
    public void capacityMustBePositive() {
        assertThrows(IllegalArgumentException.class, () -> new EventStore(0));
    }
}
