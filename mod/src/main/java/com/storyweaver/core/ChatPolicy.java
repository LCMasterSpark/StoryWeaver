package com.storyweaver.core;

/**
 * Turns a raw player chat line into the message addressed to the story host, according to the
 * configured response mode: all (every line), prefix (only lines starting with the trigger
 * prefix, prefix stripped), off (none). Returns null when the line should not become a
 * player_message event.
 */
public final class ChatPolicy {
    private ChatPolicy() {
    }

    public static String messageFor(String raw, String mode, String prefix) {
        if (raw == null) {
            return null;
        }
        String m = mode == null ? "prefix" : mode;
        return switch (m) {
            case "off" -> null;
            case "all" -> {
                String t = raw.trim();
                yield t.isEmpty() ? null : t;
            }
            default -> ChatTrigger.extract(raw, prefix);
        };
    }
}
