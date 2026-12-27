package com.storyweaver.ftb;

import org.junit.Assert;
import org.junit.Test;

import java.util.List;
import java.util.Map;

public class QuestGraphValidatorTest {
    private static final String A = "AAAAAAAAAAAAAAAA";
    private static final String B = "BBBBBBBBBBBBBBBB";
    private static final String C = "CCCCCCCCCCCCCCCC";

    private static QuestGraphValidator.Quest q(String key, String code, String... deps) {
        return new QuestGraphValidator.Quest(key, code, "quest-" + code.substring(0, 1), List.of(deps), "", 0, 0, 0, "", 0);
    }

    @Test
    public void resolvesExistingCodeAndSameBatchKey() {
        Map<String, List<String>> existing = Map.of(A, List.of());
        QuestGraphValidator.Result r = QuestGraphValidator.resolve(existing, List.of(
                q("first", B),
                new QuestGraphValidator.Quest("second", C, "quest-C", List.of("first", A), "one_completed", 1, 0, 0, "", 2)));
        Assert.assertEquals(List.of(), r.dependenciesByCode.get(B));
        Assert.assertEquals(List.of(B, A), r.dependenciesByCode.get(C));
        Assert.assertEquals(B, r.keyToCode.get("first"));
        Assert.assertEquals(C, r.keyToCode.get("second"));
    }

    @Test
    public void rejectsUnknownDependency() {
        try {
            QuestGraphValidator.resolve(Map.of(), List.of(q(null, A, "ZZZZZZZZZZZZZZZZ")));
            Assert.fail("expected unknown dependency rejection");
        } catch (IllegalArgumentException e) {
            Assert.assertTrue(e.getMessage().contains("unknown dependency"));
        }
    }

    @Test
    public void rejectsSelfDependency() {
        try {
            QuestGraphValidator.resolve(Map.of(), List.of(q("self", A, "self")));
            Assert.fail("expected self dependency rejection");
        } catch (IllegalArgumentException e) {
            Assert.assertTrue(e.getMessage().contains("cannot depend on itself"));
        }
    }

    @Test
    public void rejectsCycle() {
        try {
            QuestGraphValidator.resolve(Map.of(), List.of(q("one", A, "two"), q("two", B, "one")));
            Assert.fail("expected cycle rejection");
        } catch (IllegalArgumentException e) {
            Assert.assertTrue(e.getMessage().contains("dependency cycle detected"));
        }
    }

    @Test
    public void rejectsInvalidFields() {
        String[] bad = {"dependencyRequirement", "minRequiredDependencies", "invisibleUntilTasks", "progressionMode", "repeatCooldown"};
        List<QuestGraphValidator.Quest> cases = List.of(
                new QuestGraphValidator.Quest(null, A, "t", List.of(), "weird", 0, 0, 0, "", 0),
                new QuestGraphValidator.Quest(null, A, "t", List.of(), "", 1, 0, 0, "", 0),
                new QuestGraphValidator.Quest(null, A, "t", List.of(), "", 0, 2, 0, "", 1),
                new QuestGraphValidator.Quest(null, A, "t", List.of(), "", 0, 0, 0, "bogus", 0),
                new QuestGraphValidator.Quest(null, A, "t", List.of(), "", 0, 0, -1, "", 0));
        for (int i = 0; i < cases.size(); i++) {
            try {
                QuestGraphValidator.resolve(Map.of(), List.of(cases.get(i)));
                Assert.fail("expected rejection for " + bad[i]);
            } catch (IllegalArgumentException e) {
                Assert.assertFalse(e.getMessage().isEmpty());
            }
        }
    }

    @Test
    public void rejectsMinGreaterThanDependencyCount() {
        try {
            QuestGraphValidator.resolve(Map.of(), List.of(
                    new QuestGraphValidator.Quest("a", A, "t", List.of("b"), "", 2, 0, 0, "", 0),
                    q("b", B)));
            Assert.fail("expected minRequiredDependencies rejection");
        } catch (IllegalArgumentException e) {
            Assert.assertTrue(e.getMessage().contains("minRequiredDependencies"));
        }
    }

    @Test
    public void rejectsDuplicateCodeAndKey() {
        try {
            QuestGraphValidator.resolve(Map.of(), List.of(q(null, A), q(null, A)));
            Assert.fail("expected duplicate code rejection");
        } catch (IllegalArgumentException e) {
            Assert.assertTrue(e.getMessage().contains("duplicate quest code"));
        }
        try {
            QuestGraphValidator.resolve(Map.of(), List.of(q("k", A), q("k", B)));
            Assert.fail("expected duplicate key rejection");
        } catch (IllegalArgumentException e) {
            Assert.assertTrue(e.getMessage().contains("duplicate quest key"));
        }
    }
}
