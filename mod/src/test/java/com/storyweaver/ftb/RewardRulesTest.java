package com.storyweaver.ftb;

import org.junit.Assert;
import org.junit.Test;

import java.util.List;

public class RewardRulesTest {
    private static RewardRules.Limits limits(int maxPerQuest, int maxItemCount, int maxXp, int maxXpLevels, int maxRandomBonus, List<String> whitelist, List<String> blacklist) {
        return new RewardRules.Limits(maxPerQuest, maxItemCount, maxXp, maxXpLevels, maxRandomBonus, 4096, "default", whitelist, blacklist);
    }

    @Test
    public void rejectsCommandCustomStageAndUnknownTypes() {
        for (String type : List.of("command", "custom", "stage")) {
            IllegalArgumentException e = Assert.assertThrows(IllegalArgumentException.class, () -> RewardRules.checkSupported(type));
            Assert.assertTrue(e.getMessage(), e.getMessage().contains("not supported"));
        }
        Assert.assertThrows(IllegalArgumentException.class, () -> RewardRules.checkSupported("teleport"));
        Assert.assertThrows(IllegalArgumentException.class, () -> RewardRules.checkSupported(""));
        for (String type : List.of("item", "xp", "xp_levels", "choice", "loot", "random", "all_table", "toast", "advancement")) {
            RewardRules.checkSupported(type);
        }
    }

    @Test
    public void enforcesNumericLimits() {
        RewardRules.Limits lim = limits(8, 64, 500, 20, 8, List.of(), List.of());
        Assert.assertEquals(64, RewardRules.count(64, lim));
        Assert.assertThrows(IllegalArgumentException.class, () -> RewardRules.count(65, lim));
        Assert.assertThrows(IllegalArgumentException.class, () -> RewardRules.count(0, lim));
        Assert.assertEquals(500, RewardRules.xp(500, lim));
        Assert.assertThrows(IllegalArgumentException.class, () -> RewardRules.xp(501, lim));
        Assert.assertThrows(IllegalArgumentException.class, () -> RewardRules.xpLevels(21, lim));
        Assert.assertEquals(8, RewardRules.randomBonus(8, lim));
        Assert.assertThrows(IllegalArgumentException.class, () -> RewardRules.randomBonus(9, lim));
        Assert.assertThrows(IllegalArgumentException.class, () -> RewardRules.checkPerQuest(9, lim));
        Assert.assertThrows(IllegalArgumentException.class, () -> RewardRules.weight(0.0d));
        Assert.assertEquals(0.5d, RewardRules.weight(0.5d), 1e-9);
    }

    @Test
    public void enforcesItemBlacklistAndWhitelist() {
        RewardRules.Limits lim = limits(8, 64, 500, 20, 8, List.of("minecraft:bread", "minecraft:apple"), List.of("minecraft:bedrock", "mod:*"));
        RewardRules.checkItemId("minecraft:bread", lim);
        Assert.assertThrows(IllegalArgumentException.class, () -> RewardRules.checkItemId("minecraft:diamond", lim));
        Assert.assertThrows(IllegalArgumentException.class, () -> RewardRules.checkItemId("minecraft:bedrock", lim));
        Assert.assertThrows(IllegalArgumentException.class, () -> RewardRules.checkItemId("mod:thing", lim));
        Assert.assertThrows(IllegalArgumentException.class, () -> RewardRules.checkItemId("bread", lim));
        RewardRules.Limits open = limits(8, 64, 500, 20, 8, List.of(), List.of("minecraft:command_block"));
        RewardRules.checkItemId("minecraft:diamond", open);
        Assert.assertThrows(IllegalArgumentException.class, () -> RewardRules.checkItemId("minecraft:command_block", open));
    }

    @Test
    public void autoclaimDefaultsAndValidates() {
        RewardRules.Limits lim = limits(8, 64, 500, 20, 8, List.of(), List.of());
        Assert.assertEquals("default", RewardRules.autoclaim(null, lim));
        Assert.assertEquals("default", RewardRules.autoclaim("  ", lim));
        Assert.assertEquals("enabled", RewardRules.autoclaim("enabled", lim));
        Assert.assertThrows(IllegalArgumentException.class, () -> RewardRules.autoclaim("sometimes", lim));
    }
}
