package com.storyweaver.ftb;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * R40: textual append into an existing FTB Quests chapter SNBT file.
 * Only inserts new quest object literals at the end of the top-level {@code quests: [...]} list;
 * all original bytes outside that insertion point stay untouched (只增不改原文).
 */
public final class SnbtAppender {
    private SnbtAppender() {
    }

    /**
     * @param chapterText   existing chapter SNBT
     * @param questSnippets SNBT object literals like {@code { id: "...", title: "...", ... }} (no leading comma)
     * @return chapterText with the snippets inserted as the last entries of the top-level quests list
     */
    public static String appendQuests(String chapterText, List<String> questSnippets) {
        if (chapterText == null) throw new IllegalArgumentException("chapter text is null");
        if (questSnippets == null || questSnippets.isEmpty()) throw new IllegalArgumentException("no quest snippets to append");
        int[] span = findQuestsList(chapterText);
        int open = span[0];
        int close = span[1];
        int pos = close;
        while (pos > open + 1 && Character.isWhitespace(chapterText.charAt(pos - 1))) pos--;
        boolean hasContent = pos > open + 1;
        String joined = String.join(",\n    ", questSnippets);
        if (!hasContent) {
            return chapterText.substring(0, open + 1) + "\n    " + joined + "\n  " + chapterText.substring(close);
        }
        return chapterText.substring(0, pos) + ",\n    " + joined + chapterText.substring(pos);
    }

    /** Result of removing AI-appended top-level quest objects from a chapter. */
    public static final class Removal {
        public final String text;
        public final int removed;

        public Removal(String text, int removed) {
            this.text = text;
            this.removed = removed;
        }
    }

    /**
     * R52: removes only top-level quest objects whose id matches one of {@code questCodes}.
     * Every other byte of the chapter (author quests, chapter fields, formatting) is preserved;
     * string literals and nested task/reward ids are never matched.
     */
    public static Removal removeQuests(String chapterText, Set<String> questCodes) {
        if (chapterText == null) throw new IllegalArgumentException("chapter text is null");
        if (questCodes == null || questCodes.isEmpty()) return new Removal(chapterText, 0);
        Set<String> wanted = new HashSet<>();
        for (String code : questCodes) {
            String normalized = normalizeId(code);
            if (!normalized.isEmpty()) wanted.add(normalized);
        }
        if (wanted.isEmpty()) return new Removal(chapterText, 0);
        int[] span = findQuestsList(chapterText);
        int open = span[0];
        int close = span[1];
        List<int[]> spans = new ArrayList<>();
        List<String> elements = new ArrayList<>();
        int i = open + 1;
        while (i < close) {
            while (i < close && (Character.isWhitespace(chapterText.charAt(i)) || chapterText.charAt(i) == ',')) i++;
            if (i >= close) break;
            int start = i;
            char first = chapterText.charAt(i);
            if (first == '{' || first == '[') {
                int depth = 0;
                boolean inString = false;
                boolean escaped = false;
                for (; i < close; i++) {
                    char c = chapterText.charAt(i);
                    if (inString) {
                        if (escaped) escaped = false;
                        else if (c == '\\') escaped = true;
                        else if (c == '"') inString = false;
                        continue;
                    }
                    if (c == '"') {
                        inString = true;
                        continue;
                    }
                    if (c == '{' || c == '[') depth++;
                    else if (c == '}' || c == ']') {
                        depth--;
                        if (depth == 0) {
                            i++;
                            break;
                        }
                    }
                }
            } else {
                while (i < close) {
                    char c = chapterText.charAt(i);
                    if (Character.isWhitespace(c) || c == ',') break;
                    i++;
                }
            }
            int end = i;
            if (end > start) {
                spans.add(new int[]{start, end});
                elements.add(chapterText.substring(start, end));
            }
        }
        boolean[] removedElement = new boolean[elements.size()];
        int removed = 0;
        for (int e = 0; e < elements.size(); e++) {
            String id = idFromQuest(elements.get(e));
            if (!id.isEmpty() && wanted.contains(id)) {
                removedElement[e] = true;
                removed++;
            }
        }
        if (removed == 0) return new Removal(chapterText, 0);
        if (removed == elements.size()) {
            String out = chapterText.substring(0, open + 1) + chapterText.substring(close);
            return new Removal(out, removed);
        }
        List<int[]> deletions = new ArrayList<>();
        int e = 0;
        while (e < elements.size()) {
            if (!removedElement[e]) {
                e++;
                continue;
            }
            int runStart = e;
            while (e < elements.size() && removedElement[e]) e++;
            int runEnd = e;
            if (runEnd < elements.size()) {
                // delete removed elements plus the separators after them; keep the next quest bytes intact
                deletions.add(new int[]{spans.get(runStart)[0], spans.get(runEnd)[0]});
            } else {
                // trailing removed elements: delete from the end of the last kept quest to the last removed one
                int prev = runStart - 1;
                int from = prev >= 0 ? spans.get(prev)[1] : open + 1;
                deletions.add(new int[]{from, spans.get(runEnd - 1)[1]});
            }
        }
        StringBuilder out = new StringBuilder(chapterText);
        for (int d = deletions.size() - 1; d >= 0; d--) {
            int[] del = deletions.get(d);
            out.delete(del[0], del[1]);
        }
        String text = out.toString();
        return new Removal(text, removed);
    }

    /** Extracts and normalizes the top-level {@code id} field of a quest object literal. */
    static String idFromQuest(String raw) {
        if (raw == null || raw.isEmpty() || raw.charAt(0) != '{') return "";
        int n = raw.length();
        int depth = 0;
        boolean inString = false;
        boolean escaped = false;
        for (int i = 0; i < n; i++) {
            char c = raw.charAt(i);
            if (inString) {
                if (escaped) escaped = false;
                else if (c == '\\') escaped = true;
                else if (c == '"') inString = false;
                continue;
            }
            if (c == '"') {
                inString = true;
                continue;
            }
            if (c == '{') {
                depth++;
                continue;
            }
            if (c == '}') {
                depth--;
                continue;
            }
            if (depth == 1 && c == 'i' && raw.startsWith("id", i)
                    && (i == 0 || !isIdentPart(raw.charAt(i - 1)))
                    && (i + 2 >= n || !isIdentPart(raw.charAt(i + 2)))) {
                int j = i + 2;
                while (j < n && Character.isWhitespace(raw.charAt(j))) j++;
                if (j < n && raw.charAt(j) == ':') {
                    j++;
                    while (j < n && Character.isWhitespace(raw.charAt(j))) j++;
                    if (j < n && raw.charAt(j) == '"') {
                        StringBuilder sb = new StringBuilder();
                        j++;
                        while (j < n) {
                            char q = raw.charAt(j++);
                            if (q == '"') break;
                            if (q == '\\' && j < n) sb.append(raw.charAt(j++));
                            else sb.append(q);
                        }
                        return normalizeId(sb.toString());
                    }
                    int k = j;
                    while (k < n && raw.charAt(k) != ',' && raw.charAt(k) != '}'
                            && raw.charAt(k) != ']' && !Character.isWhitespace(raw.charAt(k))) {
                        k++;
                    }
                    if (k > j) {
                        String lit = raw.substring(j, k).trim();
                        if (lit.endsWith("L") || lit.endsWith("l")) lit = lit.substring(0, lit.length() - 1);
                        if (lit.matches("[0-9]+")) {
                            try {
                                return String.format(Locale.ROOT, "%016X", Long.parseLong(lit));
                            } catch (NumberFormatException ignored) {
                                // fall through to text normalization
                            }
                        }
                        return normalizeId(lit);
                    }
                    return "";
                }
            }
        }
        return "";
    }

    /** Normalizes 16-hex codes to uppercase; shorter hex strings are left-padded to 16 chars. */
    static String normalizeId(String raw) {
        if (raw == null) return "";
        String s = raw.trim();
        if (s.length() >= 2 && s.startsWith("\"") && s.endsWith("\"")) {
            s = s.substring(1, s.length() - 1).trim();
        }
        String upper = s.toUpperCase(Locale.ROOT);
        if (upper.matches("[0-9A-F]{1,16}")) {
            try {
                return String.format(Locale.ROOT, "%016X", Long.parseUnsignedLong(upper, 16));
            } catch (NumberFormatException ignored) {
                // fall through to raw text
            }
        }
        return upper;
    }

    /** Returns {openBracketIndex, closeBracketIndex} of the top-level {@code quests: [...]} list. */
    static int[] findQuestsList(String text) {
        int n = text.length();
        int braceDepth = 0;
        int bracketDepth = 0;
        boolean inString = false;
        boolean escaped = false;
        int i = 0;
        while (i < n) {
            char c = text.charAt(i);
            if (inString) {
                if (escaped) escaped = false;
                else if (c == '\\') escaped = true;
                else if (c == '"') inString = false;
                i++;
                continue;
            }
            if (c == '"') {
                inString = true;
                i++;
                continue;
            }
            if (c == '{') {
                braceDepth++;
                i++;
                continue;
            }
            if (c == '}') {
                braceDepth--;
                i++;
                continue;
            }
            if (c == '[') {
                bracketDepth++;
                i++;
                continue;
            }
            if (c == ']') {
                bracketDepth--;
                i++;
                continue;
            }
            if (braceDepth == 1 && bracketDepth == 0 && c == 'q' && text.startsWith("quests", i)
                    && (i == 0 || !isIdentPart(text.charAt(i - 1)))
                    && (i + 6 >= n || !isIdentPart(text.charAt(i + 6)))) {
                int j = i + 6;
                while (j < n && Character.isWhitespace(text.charAt(j))) j++;
                if (j < n && text.charAt(j) == ':') {
                    j++;
                    while (j < n && Character.isWhitespace(text.charAt(j))) j++;
                    if (j < n && text.charAt(j) == '[') {
                        int open = j;
                        int depth = 0;
                        boolean str = false;
                        boolean esc = false;
                        for (int k = open; k < n; k++) {
                            char d = text.charAt(k);
                            if (str) {
                                if (esc) esc = false;
                                else if (d == '\\') esc = true;
                                else if (d == '"') str = false;
                                continue;
                            }
                            if (d == '"') { str = true; continue; }
                            if (d == '[') depth++;
                            else if (d == ']') {
                                depth--;
                                if (depth == 0) return new int[]{open, k};
                            }
                        }
                        throw new IllegalArgumentException("top-level quests list is not closed");
                    }
                }
            }
            i++;
        }
        throw new IllegalArgumentException("top-level quests: [ ... ] list not found");
    }

    private static boolean isIdentPart(char c) {
        return Character.isLetterOrDigit(c) || c == '_' || c == '-';
    }

    /** Convenience for tests / callers that build snippets from parts. */
    public static List<String> snippets(String... parts) {
        return new ArrayList<>(List.of(parts));
    }
}
