package com.storyweaver.core;

/** Extracts a player message addressed to the story host (chat prefixed with the trigger prefix). */
public final class ChatTrigger {
    private ChatTrigger() {
    }

    /**
     * Returns the trimmed message after {@code prefix}, or {@code null} when the line is not a trigger
     * or has nothing left after the prefix.
     */
    public static String extract(String raw, String prefix) {
        if (raw == null || prefix == null || prefix.isEmpty()) {
            return null;
        }
        if (!raw.startsWith(prefix)) {
            return null;
        }
        String message = raw.substring(prefix.length()).trim();
        return message.isEmpty() ? null : message;
    }
}
