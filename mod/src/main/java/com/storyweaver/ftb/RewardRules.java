package com.storyweaver.ftb;

import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/** Validation rules for FTB rewards written by the story host (R28). Pure logic, unit-testable. */
public final class RewardRules {
    public static final Set<String> SUPPORTED = Collections.unmodifiableSet(new LinkedHashSet<>(List.of(
            "item", "xp", "xp_levels", "choice", "loot", "random", "all_table", "toast", "advancement")));
    public static final Set<String> NOT_SUPPORTED = Set.of("command", "custom", "stage");
    public static final Set<String> AUTOCLAIM = Set.of("default", "disabled", "enabled", "no_toast", "invisible");
    public static final String ID_PATTERN = "[a-z0-9_.-]+:[a-z0-9_/.-]+";

    private RewardRules() {
    }

    public static final class Limits {
        public final int maxPerQuest;
        public final int maxItemCount;
        public final int maxXp;
        public final int maxXpLevels;
        public final int maxRandomBonus;
        public final int maxTotalItemCount;
        public final String autoclaimDefault;
        public final List<String> whitelist;
        public final List<String> blacklist;

        public Limits(int maxPerQuest, int maxItemCount, int maxXp, int maxXpLevels, int maxRandomBonus, int maxTotalItemCount,
                      String autoclaimDefault, List<String> whitelist, List<String> blacklist) {
            this.maxPerQuest = maxPerQuest;
            this.maxItemCount = maxItemCount;
            this.maxXp = maxXp;
            this.maxXpLevels = maxXpLevels;
            this.maxRandomBonus = maxRandomBonus;
            this.maxTotalItemCount = maxTotalItemCount;
            this.autoclaimDefault = autoclaimDefault;
            this.whitelist = whitelist;
            this.blacklist = blacklist;
        }
    }

    public static void checkSupported(String type) {
        if (type == null || type.isEmpty()) {
            throw new IllegalArgumentException("reward type is required");
        }
        if (NOT_SUPPORTED.contains(type)) {
            throw new IllegalArgumentException("reward type '" + type + "' is not supported by StoryWeaver (supported: item, xp, xp_levels, choice, loot, random, all_table, toast, advancement)");
        }
        if (!SUPPORTED.contains(type)) {
            throw new IllegalArgumentException("unsupported reward type: " + type + " (supported: item, xp, xp_levels, choice, loot, random, all_table, toast, advancement)");
        }
    }

    public static String autoclaim(String given, Limits limits) {
        if (given == null || given.isBlank()) {
            return limits.autoclaimDefault;
        }
        if (!AUTOCLAIM.contains(given)) {
            throw new IllegalArgumentException("reward autoclaim must be default, disabled, enabled, no_toast or invisible: " + given);
        }
        return given;
    }

    public static boolean matchesRule(String rule, String id) {
        if (rule == null || id == null) {
            return false;
        }
        if (rule.endsWith(":*")) {
            return id.startsWith(rule.substring(0, rule.length() - 1));
        }
        return rule.equals(id);
    }

    public static boolean matchesAny(String id, List<String> rules) {
        for (String r : rules) {
            if (matchesRule(r, id)) {
                return true;
            }
        }
        return false;
    }

    public static void checkItemId(String id, Limits limits) {
        if (id == null || !id.matches(ID_PATTERN)) {
            throw new IllegalArgumentException("reward item must be <namespace>:<item>: " + id);
        }
        if (ItemCatalog.isSuspiciousItemId(id)) {
            throw new IllegalArgumentException("reward item looks like a development/placeholder item: " + id);
        }
        if (matchesAny(id, limits.blacklist)) {
            throw new IllegalArgumentException("reward item is blacklisted: " + id);
        }
        if (!limits.whitelist.isEmpty() && !matchesAny(id, limits.whitelist)) {
            throw new IllegalArgumentException("reward item is not in rewards.itemWhitelist: " + id);
        }
    }

    public static int checkRange(String what, int value, int min, int max) {
        if (value < min || value > max) {
            throw new IllegalArgumentException(what + " must be " + min + "-" + max + ": " + value);
        }
        return value;
    }

    public static int count(int value, Limits limits) {
        return checkRange("reward count", value, 1, limits.maxItemCount);
    }

    public static int xp(int value, Limits limits) {
        return checkRange("reward xp", value, 1, limits.maxXp);
    }

    public static int xpLevels(int value, Limits limits) {
        return checkRange("reward xpLevels", value, 1, limits.maxXpLevels);
    }

    public static int randomBonus(int value, Limits limits) {
        return checkRange("reward randomBonus", value, 0, limits.maxRandomBonus);
    }

    public static void checkPerQuest(int count, Limits limits) {
        if (count > limits.maxPerQuest) {
            throw new IllegalArgumentException("too many rewards (max " + limits.maxPerQuest + " per quest)");
        }
    }

    public static void checkTotalItemCount(long total, Limits limits) {
        if (total > limits.maxTotalItemCount) {
            throw new IllegalArgumentException("too many total rewarded items (max " + limits.maxTotalItemCount + " per quest): " + total);
        }
    }

    public static double weight(double weight) {
        if (!(weight > 0.0d) || weight > 1000.0d) {
            throw new IllegalArgumentException("reward weight must be greater than 0 and at most 1000: " + weight);
        }
        return weight;
    }
}
