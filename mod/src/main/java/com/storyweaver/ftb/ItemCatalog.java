package com.storyweaver.ftb;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/** Filtering/summary logic for the R32 item catalog endpoint. Pure logic, unit-testable. */
public final class ItemCatalog {
    public static final int DEFAULT_LIMIT = 60;
    public static final int MAX_LIMIT = 200;
    public static final int MAX_REWARD_ITEMS = 80;
    private static final Set<String> SUSPICIOUS_TOKENS = Set.of(
            "test", "tests", "testing", "debug", "dev", "development", "dummy", "placeholder", "example", "demo",
            "sample", "unused", "todo", "tbd", "nbt", "undefined", "null", "lorem", "ipsum", "missing",
            "missingno", "fake", "wip", "draft", "temp", "temporary", "unfinished", "internal", "generated");
    private static final Set<String> SUSPICIOUS_NAME_TOKENS = Set.of(
            "test", "tests", "testing", "debug", "dev", "development", "dummy", "placeholder", "example", "demo",
            "sample", "unused", "todo", "tbd", "nbt", "undefined", "null", "lorem", "ipsum", "missing",
            "missingno", "fake", "wip", "draft", "temp", "temporary", "unfinished", "internal", "generated");
    private static final String[] SUSPICIOUS_NAME_PHRASES = {
            "占位", "开发中", "测试物品", "模板物品", "未完成", "待定", "临时物品", "示例物品", "placeholder",
            "dummy", "debug", "nbt", "todo", "tbd", "wip", "undefined"
    };

    private ItemCatalog() {
    }

    private static boolean isLegitTemplate(String path) {
        return path.contains("smithing_template") || path.contains("upgrade_template")
                || path.contains("expansion_template") || path.contains("golem_template");
    }

    /** True when an item id clearly looks like a development leftover, placeholder, test or template item. */
    public static boolean isSuspiciousItemId(String id) {
        if (id == null || id.isBlank()) {
            return true;
        }
        String lower = id.trim().toLowerCase(Locale.ROOT);
        int colon = lower.indexOf(':');
        String ns = colon >= 0 ? lower.substring(0, colon) : "";
        String path = colon >= 0 ? lower.substring(colon + 1) : lower;
        for (String part : new String[] {ns, path}) {
            for (String tok : part.split("[^a-z0-9]+")) {
                if (!tok.isEmpty() && SUSPICIOUS_TOKENS.contains(tok)) {
                    return true;
                }
            }
        }
        for (String tok : path.split("[^a-z0-9]+")) {
            if ("template".equals(tok) && !isLegitTemplate(path)) {
                return true;
            }
        }
        return false;
    }

    /** True when a display name looks like an untranslated key, placeholder or development leftover. */
    public static boolean isSuspiciousDisplayName(String name) {
        if (name == null || name.isBlank()) {
            return true;
        }
        String trimmed = name.replaceAll("(?i)\u00a7.", "").trim();
        String lower = trimmed.toLowerCase(Locale.ROOT);
        if (lower.matches("^(item|block|entity|fluid|effect|enchantment|gui|tooltip|advancement)\\.[a-z0-9_.-]+$")) {
            return true;
        }
        if (!trimmed.contains(" ") && trimmed.matches("^[a-z0-9_.:-]{3,}$") && (lower.contains("_") || lower.contains(":"))) {
            return true;
        }
        for (String phrase : SUSPICIOUS_NAME_PHRASES) {
            if (lower.contains(phrase)) {
                return true;
            }
        }
        for (String tok : lower.split("[^a-z0-9]+")) {
            if (!tok.isEmpty() && SUSPICIOUS_NAME_TOKENS.contains(tok)) {
                return true;
            }
        }
        return false;
    }

    /** Registered item ids filtered by namespace (exact prefix) and substring query, sorted, capped. */
    public static List<String> filterIds(Collection<String> registered, String namespace, String query, int limit) {
        int cap = clampLimit(limit);
        String ns = namespace == null ? "" : namespace.trim().toLowerCase(Locale.ROOT);
        String q = query == null ? "" : query.trim().toLowerCase(Locale.ROOT);
        List<String> filtered = new ArrayList<>();
        for (String id : registered) {
            if (isSuspiciousItemId(id)) {
                continue;
            }
            String lower = id.toLowerCase(Locale.ROOT);
            if (!ns.isEmpty() && !lower.startsWith(ns + ":")) {
                continue;
            }
            if (!q.isEmpty() && !lower.contains(q)) {
                continue;
            }
            filtered.add(id);
        }
        filtered.sort(String::compareTo);
        return filtered.size() > cap ? new ArrayList<>(filtered.subList(0, cap)) : filtered;
    }

    public static int matchingTotal(Collection<String> registered, String namespace, String query) {
        String ns = namespace == null ? "" : namespace.trim().toLowerCase(Locale.ROOT);
        String q = query == null ? "" : query.trim().toLowerCase(Locale.ROOT);
        int n = 0;
        for (String id : registered) {
            if (isSuspiciousItemId(id)) {
                continue;
            }
            String lower = id.toLowerCase(Locale.ROOT);
            if (!ns.isEmpty() && !lower.startsWith(ns + ":")) {
                continue;
            }
            if (!q.isEmpty() && !lower.contains(q)) {
                continue;
            }
            n++;
        }
        return n;
    }

    public static JsonObject build(Collection<String> registered, Map<String, Integer> rewardUsage,
                                   String namespace, String query, int limit) {
        JsonObject out = registry(registered, namespace, query, limit);
        out.add("rewardItems", rewardItemList(rewardUsage));
        return out;
    }

    /** R34: generic registry catalog (entities, etc.) without reward usage. Pure logic. */
    public static JsonObject registry(Collection<String> registered, String namespace, String query, int limit) {
        JsonObject out = new JsonObject();
        out.addProperty("ok", true);
        out.addProperty("registeredTotal", registered.size());
        out.addProperty("namespace", namespace);
        out.addProperty("query", query);
        out.addProperty("limit", clampLimit(limit));
        out.addProperty("matched", matchingTotal(registered, namespace, query));
        out.add("namespaces", namespaceSummary(registered));
        JsonArray items = new JsonArray();
        for (String id : filterIds(registered, namespace, query, limit)) {
            items.add(id);
        }
        out.add("items", items);
        return out;
    }

    /** [{id, count}] per namespace, most registered items first. */
    public static JsonArray namespaceSummary(Collection<String> registered) {
        Map<String, Integer> counts = new LinkedHashMap<>();
        for (String id : registered) {
            int colon = id.indexOf(':');
            if (colon > 0) {
                counts.merge(id.substring(0, colon), 1, Integer::sum);
            }
        }
        List<Map.Entry<String, Integer>> entries = new ArrayList<>(counts.entrySet());
        entries.sort(Comparator.<Map.Entry<String, Integer>>comparingInt(Map.Entry::getValue).reversed()
                .thenComparing(Map.Entry::getKey));
        JsonArray arr = new JsonArray();
        for (Map.Entry<String, Integer> e : entries) {
            JsonObject row = new JsonObject();
            row.addProperty("id", e.getKey());
            row.addProperty("count", e.getValue());
            arr.add(row);
        }
        return arr;
    }

    /** [{item, uses}] most used existing reward items, capped. */
    public static JsonArray rewardItemList(Map<String, Integer> rewardUsage) {
        List<Map.Entry<String, Integer>> entries = new ArrayList<>(rewardUsage.entrySet());
        entries.sort(Comparator.<Map.Entry<String, Integer>>comparingInt(Map.Entry::getValue).reversed()
                .thenComparing(Map.Entry::getKey));
        JsonArray arr = new JsonArray();
        for (Map.Entry<String, Integer> e : entries) {
            if (arr.size() >= MAX_REWARD_ITEMS) {
                break;
            }
            if (isSuspiciousItemId(e.getKey())) {
                continue;
            }
            JsonObject row = new JsonObject();
            row.addProperty("item", e.getKey());
            row.addProperty("uses", e.getValue());
            arr.add(row);
        }
        return arr;
    }

    public static int clampLimit(int limit) {
        if (limit <= 0) {
            return DEFAULT_LIMIT;
        }
        return Math.min(limit, MAX_LIMIT);
    }
}
