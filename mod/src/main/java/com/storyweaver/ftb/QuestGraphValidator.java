package com.storyweaver.ftb;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Pure validation of FTB Quests chapter dependency graphs (R27): no Minecraft or Gson types,
 * so it can be unit-tested without a running game.
 */
public final class QuestGraphValidator {
    private QuestGraphValidator() {
    }

    public static final Pattern KEY = Pattern.compile("[A-Za-z0-9_-]{1,32}");
    private static final Set<String> REQUIREMENTS = Set.of("all_completed", "one_completed", "all_started", "one_started");
    private static final Set<String> PROGRESSION = Set.of("default", "linear", "flexible");

    /** One quest about to be written. Dependencies are tokens: existing 16-hex codes or same-batch keys. */
    public static final class Quest {
        public final String key;
        public final String code;
        public final String title;
        public final List<String> dependencies;
        public final String dependencyRequirement;
        public final int minRequiredDependencies;
        public final int invisibleUntilTasks;
        public final int repeatCooldown;
        public final String progressionMode;
        public final int taskCount;

        public Quest(String key, String code, String title, List<String> dependencies,
                     String dependencyRequirement, int minRequiredDependencies, int invisibleUntilTasks,
                     int repeatCooldown, String progressionMode, int taskCount) {
            this.key = key;
            this.code = code;
            this.title = title;
            this.dependencies = dependencies == null ? List.of() : dependencies;
            this.dependencyRequirement = dependencyRequirement == null ? "" : dependencyRequirement;
            this.minRequiredDependencies = minRequiredDependencies;
            this.invisibleUntilTasks = invisibleUntilTasks;
            this.repeatCooldown = repeatCooldown;
            this.progressionMode = progressionMode == null ? "" : progressionMode;
            this.taskCount = taskCount;
        }
    }

    public static final class Result {
        /** Batch quest code -> resolved dependency codes (existing or same-batch, deduped, original order). */
        public final Map<String, List<String>> dependenciesByCode;
        /** Same-batch key -> generated quest code. */
        public final Map<String, String> keyToCode;

        Result(Map<String, List<String>> dependenciesByCode, Map<String, String> keyToCode) {
            this.dependenciesByCode = dependenciesByCode;
            this.keyToCode = keyToCode;
        }
    }

    /**
     * Resolves dependency tokens against the existing quest graph and the batch, validates field
     * semantics and rejects cycles. Throws {@link IllegalArgumentException} with a readable message.
     */
    public static Result resolve(Map<String, List<String>> existingDependencies, List<Quest> batch) {
        Map<String, List<String>> existing = new LinkedHashMap<>();
        if (existingDependencies != null) {
            for (Map.Entry<String, List<String>> e : existingDependencies.entrySet()) {
                String code = norm(e.getKey());
                if (code.isEmpty()) continue;
                List<String> deps = new ArrayList<>();
                if (e.getValue() != null) {
                    for (String d : e.getValue()) {
                        String n = norm(d);
                        if (!n.isEmpty() && !deps.contains(n)) deps.add(n);
                    }
                }
                existing.put(code, deps);
            }
        }
        Map<String, Quest> byCode = new LinkedHashMap<>();
        Map<String, String> keyToCode = new LinkedHashMap<>();
        Map<String, String> labels = new HashMap<>();
        for (Quest q : batch) {
            String code = norm(q.code);
            if (code.isEmpty()) throw new IllegalArgumentException("quest code must not be empty");
            if (existing.containsKey(code) || byCode.containsKey(code)) {
                throw new IllegalArgumentException("duplicate quest code: " + q.code);
            }
            byCode.put(code, q);
            labels.put(code, q.title == null || q.title.isBlank() ? code : q.title);
            if (q.key != null && !q.key.isBlank()) {
                if (!KEY.matcher(q.key).matches()) {
                    throw new IllegalArgumentException("quest key must match [A-Za-z0-9_-]{1,32}: " + q.key);
                }
                String k = q.key;
                if (existing.containsKey(norm(k)) || byCode.containsKey(norm(k))) {
                    throw new IllegalArgumentException("quest key collides with a quest code: " + k);
                }
                if (keyToCode.containsKey(k)) {
                    throw new IllegalArgumentException("duplicate quest key in this chapter: " + k);
                }
                keyToCode.put(k, code);
            }
        }
        Map<String, List<String>> resolved = new LinkedHashMap<>();
        for (Quest q : batch) {
            String code = norm(q.code);
            String label = labels.get(code);
            LinkedHashSet<String> deps = new LinkedHashSet<>();
            for (String raw : q.dependencies) {
                if (raw == null) throw new IllegalArgumentException("dependency entries must be strings (quest \"" + label + "\")");
                String t = raw.trim();
                if (t.isEmpty()) throw new IllegalArgumentException("dependency entries must be non-empty (quest \"" + label + "\")");
                String target = null;
                if (existing.containsKey(norm(t))) target = norm(t);
                else if (byCode.containsKey(norm(t))) target = norm(t);
                else if (keyToCode.containsKey(t)) target = keyToCode.get(t);
                if (target == null) {
                    throw new IllegalArgumentException("unknown dependency for quest \"" + label + "\": " + t
                            + " (use an existing 16-hex quest code or a key from this chapter; see storyweaver_ftb_guide)");
                }
                if (target.equals(code)) {
                    throw new IllegalArgumentException("quest \"" + label + "\" cannot depend on itself");
                }
                deps.add(target);
            }
            String req = q.dependencyRequirement == null ? "" : q.dependencyRequirement.trim();
            if (!req.isEmpty() && !REQUIREMENTS.contains(req)) {
                throw new IllegalArgumentException("dependencyRequirement must be one of " + String.join(", ", new LinkedHashSet<>(List.of("all_completed", "one_completed", "all_started", "one_started"))) + ": " + req);
            }
            if (q.minRequiredDependencies < 0) {
                throw new IllegalArgumentException("minRequiredDependencies must be >= 0: " + q.minRequiredDependencies);
            }
            if (q.minRequiredDependencies > 0) {
                if (deps.isEmpty()) {
                    throw new IllegalArgumentException("minRequiredDependencies requires dependencies (quest \"" + label + "\")");
                }
                if (q.minRequiredDependencies > deps.size()) {
                    throw new IllegalArgumentException("minRequiredDependencies (" + q.minRequiredDependencies + ") cannot exceed dependency count (" + deps.size() + ") for quest \"" + label + "\"");
                }
            }
            if (q.invisibleUntilTasks < 0) {
                throw new IllegalArgumentException("invisibleUntilTasks must be >= 0: " + q.invisibleUntilTasks);
            }
            if (q.invisibleUntilTasks > q.taskCount) {
                throw new IllegalArgumentException("invisibleUntilTasks (" + q.invisibleUntilTasks + ") cannot exceed task count (" + q.taskCount + ") for quest \"" + label + "\"");
            }
            if (q.repeatCooldown < 0) {
                throw new IllegalArgumentException("repeatCooldown must be >= 0: " + q.repeatCooldown);
            }
            String pm = q.progressionMode == null ? "" : q.progressionMode.trim();
            if (!pm.isEmpty() && !PROGRESSION.contains(pm)) {
                throw new IllegalArgumentException("progressionMode must be one of default, linear, flexible: " + pm);
            }
            resolved.put(code, new ArrayList<>(deps));
        }
        Map<String, List<String>> graph = new LinkedHashMap<>(existing);
        graph.putAll(resolved);
        String cycle = findCycle(graph, labels);
        if (cycle != null) throw new IllegalArgumentException("dependency cycle detected: " + cycle);
        Map<String, List<String>> out = new LinkedHashMap<>();
        for (Map.Entry<String, List<String>> e : resolved.entrySet()) {
            out.put(e.getKey(), Collections.unmodifiableList(e.getValue()));
        }
        return new Result(Collections.unmodifiableMap(out), Collections.unmodifiableMap(keyToCode));
    }

    private static String findCycle(Map<String, List<String>> graph, Map<String, String> labels) {
        Map<String, Integer> state = new HashMap<>();
        for (String start : graph.keySet()) {
            if (state.getOrDefault(start, 0) == 0) {
                List<String> path = new ArrayList<>();
                String cycle = dfs(start, graph, state, path, labels);
                if (cycle != null) return cycle;
            }
        }
        return null;
    }

    private static String dfs(String node, Map<String, List<String>> graph, Map<String, Integer> state,
                              List<String> path, Map<String, String> labels) {
        state.put(node, 1);
        path.add(node);
        for (String dep : graph.getOrDefault(node, List.of())) {
            int s = state.getOrDefault(dep, 0);
            if (s == 1) {
                int i = path.indexOf(dep);
                List<String> loop = new ArrayList<>(path.subList(i < 0 ? 0 : i, path.size()));
                loop.add(dep);
                StringBuilder sb = new StringBuilder();
                for (int k = 0; k < loop.size(); k++) {
                    if (k > 0) sb.append(" -> ");
                    sb.append(labels.getOrDefault(loop.get(k), loop.get(k)));
                }
                return sb.toString();
            }
            if (s == 0) {
                String r = dfs(dep, graph, state, path, labels);
                if (r != null) return r;
            }
        }
        state.put(node, 2);
        path.remove(path.size() - 1);
        return null;
    }

    private static String norm(String code) {
        return code == null ? "" : code.trim().toUpperCase(Locale.ROOT);
    }
}
