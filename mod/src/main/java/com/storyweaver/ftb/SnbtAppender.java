package com.storyweaver.ftb;

import java.util.ArrayList;
import java.util.List;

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
        return chapterText.substring(0, pos) + ",\n    " + joined + "\n  " + chapterText.substring(close);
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
