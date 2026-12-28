package com.storyweaver.ftb;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * R33: pure helpers for FTB Quests' {@code chapter_groups.snbt} file.
 *
 * <p>The file is {@code { chapter_groups: [ { id: "HEX", title: "..." } ... ] }}. New groups are
 * appended by inserting one entry line before the closing bracket, so existing entries and any
 * fields we do not know about are preserved verbatim.</p>
 */
public final class ChapterGroups {

    public static final String CODE_PATTERN = "[0-9A-F]{16}";
    private static final Pattern ENTRY = Pattern.compile("\\{[^{}]*\\}");
    private static final Pattern ID = Pattern.compile("(?<![A-Za-z0-9_])id\\s*:\\s*\"([0-9A-Fa-f]{16})\"");
    private static final Pattern TITLE = Pattern.compile("(?<![A-Za-z0-9_])title\\s*:\\s*\"((?:[^\"\\\\]|\\\\.)*)\"");

    private ChapterGroups() {
    }

    public static final class Group {
        public final String id;
        public final String title;

        public Group(String id, String title) {
            this.id = id;
            this.title = title == null ? "" : title;
        }
    }

    /** Parses every {@code { id: "...", title: "..." }} entry of a chapter_groups file. */
    public static List<Group> parse(String text) {
        List<Group> out = new ArrayList<>();
        if (text == null || text.isEmpty()) {
            return out;
        }
        Matcher m = ENTRY.matcher(text);
        while (m.find()) {
            String block = m.group();
            Matcher im = ID.matcher(block);
            Matcher tm = TITLE.matcher(block);
            if (!im.find() || !tm.find()) {
                continue;
            }
            out.add(new Group(im.group(1).toUpperCase(Locale.ROOT), unescape(tm.group(1))));
        }
        return out;
    }

    public static Group findByCode(List<Group> groups, String code) {
        String wanted = code == null ? "" : code.trim().toUpperCase(Locale.ROOT);
        for (Group g : groups) {
            if (g.id.equals(wanted)) {
                return g;
            }
        }
        return null;
    }

    public static Group findByTitle(List<Group> groups, String title) {
        String wanted = title == null ? "" : title.trim();
        for (Group g : groups) {
            if (g.title.equals(wanted)) {
                return g;
            }
        }
        return null;
    }

    /** Appends one entry before the closing bracket, preserving the existing text verbatim. */
    public static String appendGroup(String text, String code, String title) {
        String base = text == null ? "" : text;
        if (base.trim().isEmpty()) {
            base = "{\n\tchapter_groups: [\n\t]\n}\n";
        }
        String normalizedCode = code == null ? "" : code.trim().toUpperCase(Locale.ROOT);
        if (!normalizedCode.matches(CODE_PATTERN)) {
            throw new IllegalArgumentException("chapter group code must be 16 hex characters");
        }
        int end = base.lastIndexOf(']');
        if (end < 0 || !base.contains("chapter_groups")) {
            throw new IllegalArgumentException("chapter_groups.snbt is not a chapter_groups list");
        }
        String nl = base.contains("\r\n") ? "\r\n" : "\n";
        int lineStart = base.lastIndexOf('\n', end - 1) + 1;
        String entry = "\t\t{ id: \"" + normalizedCode + "\", title: \"" + escape(title) + "\" }" + nl;
        return base.substring(0, lineStart) + entry + base.substring(lineStart);
    }

    public static String escape(String value) {
        if (value == null) {
            return "";
        }
        StringBuilder sb = new StringBuilder(value.length());
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (c == '\\' || c == '"') {
                sb.append('\\');
            }
            sb.append(c < 0x20 ? ' ' : c);
        }
        return sb.toString();
    }

    public static String unescape(String value) {
        if (value == null) {
            return "";
        }
        StringBuilder sb = new StringBuilder(value.length());
        boolean slash = false;
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (slash) {
                sb.append(c);
                slash = false;
            } else if (c == '\\') {
                slash = true;
            } else {
                sb.append(c);
            }
        }
        if (slash) {
            sb.append('\\');
        }
        return sb.toString();
    }
}
