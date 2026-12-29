package com.storyweaver.core;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * R49 command mode policy: decides whether an AI-issued Minecraft command may run.
 * Pure Java so it can be unit-tested without Minecraft. Root command names are matched
 * case-insensitively after stripping a leading slash and any namespace prefix. Commands
 * wrapped in {@code execute ... run <command>} are checked by the inner command's root.
 */
public final class CommandPolicy {
    /** Roots that are always refused: quests/progress must still go through the StoryWeaver FTB tools. */
    public static final List<String> ALWAYS_DENIED = List.of("ftbquests", "ftbteams");
    /** Dangerous admin roots blocked by default (editable by the player in commands.blacklist). */
    public static final List<String> DEFAULT_BLACKLIST = List.of(
            "stop", "restart", "ban", "ban-ip", "pardon", "op", "deop", "kick", "whitelist",
            "reload", "save-off", "datapack", "function", "advancement");

    private CommandPolicy() {
    }

    /** One policy decision for a raw command string. {@code roots} lists every effective root that was checked. */
    public record Decision(boolean allowed, List<String> roots, String deniedRoot, String reason) {
        public Decision {
            roots = roots == null ? List.of() : List.copyOf(roots);
        }

        @Override
        public List<String> roots() {
            return List.copyOf(roots);
        }
    }

    public static boolean isValidRoot(Object o) {
        return o instanceof String s && isValidRoot(s);
    }

    public static boolean isValidRoot(String raw) {
        if (raw == null) return false;
        String s = raw.trim();
        if (s.isEmpty() || s.length() > 64) return false;
        return s.matches("[a-zA-Z0-9][a-zA-Z0-9_:\\-]{0,63}");
    }

    /** Normalizes one root entry: lowercase, strip leading slash(es) and namespace prefix. Returns "" if unusable. */
    public static String normalizeRoot(String raw) {
        String s = raw == null ? "" : raw.trim().toLowerCase(Locale.ROOT);
        while (s.startsWith("/")) s = s.substring(1);
        if (!isValidRoot(s)) return "";
        int colon = s.indexOf(':');
        if (colon >= 0) s = s.substring(colon + 1);
        return isValidRoot(s) && !s.contains(":") ? s : "";
    }

    /** Normalizes a configured list (blacklist/whitelist) by dropping duplicates, blanks and invalid entries. */
    public static List<String> normalizeList(List<? extends String> raw) {
        List<String> out = new ArrayList<>();
        if (raw == null) return out;
        for (String r : raw) {
            String n = normalizeRoot(r);
            if (!n.isEmpty() && !out.contains(n)) out.add(n);
        }
        return out;
    }

    public static Decision evaluate(String command, boolean enabled, List<String> whitelist, List<String> blacklist) {
        String cmd = command == null ? "" : command.trim();
        while (cmd.startsWith("/")) cmd = cmd.substring(1).trim();
        if (!enabled) {
            return new Decision(false, List.of(), null,
                    "command mode is disabled (commands.enabled=false); enable it in the 指令模式 settings before using storyweaver_run_command");
        }
        if (cmd.isEmpty()) {
            return new Decision(false, List.of(), null, "command is empty");
        }
        List<String> tokens = tokenize(cmd);
        List<String> roots = new ArrayList<>();
        String err = collectRoots(tokens, 0, roots);
        if (err != null) {
            return new Decision(false, roots, null, err);
        }
        if (roots.isEmpty()) {
            return new Decision(false, List.of(), null, "execute must contain a nested command after 'run'");
        }
        List<String> wl = normalizeList(whitelist);
        List<String> bl = normalizeList(blacklist);
        for (String root : roots) {
            if (ALWAYS_DENIED.contains(root)) {
                return new Decision(false, roots, root,
                        "command /" + root + " is excluded from command mode: FTB quests and progress must still go through StoryWeaver's FTB tools (storyweaver_ftb_*), not command mode");
            }
        }
        for (String root : roots) {
            if (bl.contains(root)) {
                return new Decision(false, roots, root,
                        "command /" + root + " is blocked by the command blacklist (commands.blacklist) and was not run; it stays refused unless the player removes it from the blacklist");
            }
        }
        if (!wl.isEmpty()) {
            for (String root : roots) {
                if (!wl.contains(root)) {
                    return new Decision(false, roots, root,
                            "command /" + root + " is not in the command whitelist (commands.whitelist); allowed roots: " + String.join(", ", wl));
                }
            }
        }
        return new Decision(true, roots, null, null);
    }

    private static String collectRoots(List<String> tokens, int index, List<String> roots) {
        if (index >= tokens.size()) return "command is incomplete";
        String root = normalizeRoot(tokens.get(index));
        if (root.isEmpty()) return "invalid command root: " + tokens.get(index);
        if (!"execute".equals(root)) {
            roots.add(root);
            return null;
        }
        // /execute ... run <inner command>: find the first 'run' literal after the execute subcommands
        // and check the inner command recursively (nested execute chains are followed too).
        for (int i = index + 1; i < tokens.size(); i++) {
            if ("run".equals(tokens.get(i).toLowerCase(Locale.ROOT))) {
                return collectRoots(tokens, i + 1, roots);
            }
        }
        return "execute must contain a nested command after 'run'";
    }

    /** Splits command text on whitespace, respecting single/double quoted strings and backslash escapes inside quotes. */
    static List<String> tokenize(String command) {
        List<String> tokens = new ArrayList<>();
        StringBuilder cur = new StringBuilder();
        char quote = 0;
        boolean escaped = false;
        for (int i = 0; i < command.length(); i++) {
            char c = command.charAt(i);
            if (quote != 0) {
                if (escaped) {
                    cur.append(c);
                    escaped = false;
                } else if (c == '\\') {
                    escaped = true;
                } else if (c == quote) {
                    quote = 0;
                } else {
                    cur.append(c);
                }
            } else if (c == '"' || c == '\'') {
                quote = c;
            } else if (Character.isWhitespace(c)) {
                if (cur.length() > 0) {
                    tokens.add(cur.toString());
                    cur.setLength(0);
                }
            } else {
                cur.append(c);
            }
        }
        if (cur.length() > 0) tokens.add(cur.toString());
        return tokens;
    }
}
