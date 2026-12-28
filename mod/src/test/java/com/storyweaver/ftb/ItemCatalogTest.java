package com.storyweaver.ftb;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.Assert;
import org.junit.Test;

public class ItemCatalogTest {
    private static final List<String> ITEMS = List.of(
            "minecraft:bread", "minecraft:iron_ingot", "modpack:mana_shard", "modpack:fox_fur", "other:thing");

    @Test
    public void filtersByNamespaceQueryAndLimit() {
        Assert.assertEquals(List.of("modpack:fox_fur", "modpack:mana_shard"),
                ItemCatalog.filterIds(ITEMS, "modpack", "", 10));
        Assert.assertEquals(List.of("minecraft:iron_ingot"),
                ItemCatalog.filterIds(ITEMS, "", "iron", 10));
        Assert.assertEquals(List.of("modpack:fox_fur", "modpack:mana_shard"),
                ItemCatalog.filterIds(ITEMS, " MODPACK ", "", 10));
        Assert.assertEquals(List.of("minecraft:bread"), ItemCatalog.filterIds(ITEMS, "", "", 1));
        Assert.assertEquals(60, ItemCatalog.clampLimit(0));
        Assert.assertEquals(200, ItemCatalog.clampLimit(9999));
    }

    @Test
    public void namespaceSummarySortsByCountThenId() {
        JsonArray ns = ItemCatalog.namespaceSummary(ITEMS);
        Assert.assertEquals(3, ns.size());
        Assert.assertEquals("minecraft", ns.get(0).getAsJsonObject().get("id").getAsString());
        Assert.assertEquals(2, ns.get(0).getAsJsonObject().get("count").getAsInt());
        Assert.assertEquals("modpack", ns.get(1).getAsJsonObject().get("id").getAsString());
        Assert.assertEquals("other", ns.get(2).getAsJsonObject().get("id").getAsString());
    }

    @Test
    public void rewardItemListSortsByUsesAndBuildReportsMatched() {
        Map<String, Integer> usage = new HashMap<>();
        usage.put("modpack:mana_shard", 5);
        usage.put("minecraft:bread", 2);
        usage.put("modpack:fox_fur", 2);
        JsonObject out = ItemCatalog.build(ITEMS, usage, "modpack", "shard", 5);
        Assert.assertTrue(out.get("ok").getAsBoolean());
        Assert.assertEquals(5, out.get("registeredTotal").getAsInt());
        Assert.assertEquals(1, out.get("matched").getAsInt());
        Assert.assertEquals(1, out.getAsJsonArray("items").size());
        JsonArray rewards = out.getAsJsonArray("rewardItems");
        Assert.assertEquals("modpack:mana_shard", rewards.get(0).getAsJsonObject().get("item").getAsString());
        Assert.assertEquals(5, rewards.get(0).getAsJsonObject().get("uses").getAsInt());
        Assert.assertEquals("minecraft:bread", rewards.get(1).getAsJsonObject().get("item").getAsString());
        Assert.assertEquals("modpack:fox_fur", rewards.get(2).getAsJsonObject().get("item").getAsString());
    }

    @Test
    public void registryBuildsFilteredCatalogWithoutRewards() {
        List<String> entities = List.of("minecraft:zombie", "modpack:ice_golem", "modpack:boss_lich", "minecraft:cow");
        JsonObject out = ItemCatalog.registry(entities, "modpack", "boss", 5);
        Assert.assertTrue(out.get("ok").getAsBoolean());
        Assert.assertEquals(4, out.get("registeredTotal").getAsInt());
        Assert.assertEquals(1, out.get("matched").getAsInt());
        Assert.assertEquals("modpack:boss_lich", out.getAsJsonArray("items").get(0).getAsString());
        Assert.assertFalse(out.has("rewardItems"));
        JsonArray ns = out.getAsJsonArray("namespaces");
        Assert.assertEquals("minecraft", ns.get(0).getAsJsonObject().get("id").getAsString());
        Assert.assertEquals(2, ns.get(0).getAsJsonObject().get("count").getAsInt());
        Assert.assertEquals("modpack", ns.get(1).getAsJsonObject().get("id").getAsString());
        Assert.assertEquals(2, ns.get(1).getAsJsonObject().get("count").getAsInt());
    }
}
