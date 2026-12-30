package com.storyweaver.ftb;

import com.google.gson.JsonObject;
import com.google.gson.JsonArray;
import com.google.gson.JsonParser;
import org.junit.Assert;
import org.junit.Test;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

public class FtbWriteStoreTest {
    @Test
    public void manifestTracksOwnershipAndAuditAppends() throws Exception {
        Path tmp = Files.createTempDirectory("sw-ftbstore-");
        try {
            FtbWriteStore store = new FtbWriteStore(tmp.resolve("ftbquests"));
            Assert.assertFalse(store.isOwned("ai_chapter"));
            Assert.assertFalse(Files.exists(store.manifestPath()));

            JsonObject diff = new JsonObject();
            diff.addProperty("existed", false);
            store.record("ai_chapter", "AI 章", "AAAAAAAAAAAAAAAA", "create", "ai_only", "auto-x", 1000L, diff);

            Assert.assertTrue(store.isOwned("ai_chapter"));
            JsonObject manifest = store.loadManifest();
            JsonObject ch = manifest.getAsJsonObject("chapters").getAsJsonObject("ai_chapter");
            Assert.assertEquals("ai", ch.get("origin").getAsString());
            Assert.assertEquals("create", ch.get("lastOperation").getAsString());
            Assert.assertEquals(1000L, ch.get("createdAtMs").getAsLong());

            store.record("ai_chapter", "AI 章改", "AAAAAAAAAAAAAAAA", "update", "ai_only", null, 2000L, diff);
            JsonObject ch2 = store.loadManifest().getAsJsonObject("chapters").getAsJsonObject("ai_chapter");
            Assert.assertEquals("update", ch2.get("lastOperation").getAsString());
            Assert.assertEquals(1000L, ch2.get("createdAtMs").getAsLong());
            Assert.assertEquals(2000L, ch2.get("updatedAtMs").getAsLong());

            List<String> audit = Files.readAllLines(store.auditPath(), StandardCharsets.UTF_8);
            Assert.assertEquals(2, audit.size());
            Assert.assertTrue(audit.get(0).contains("\"origin\":\"ai\""));
            Assert.assertTrue(audit.get(0).contains("\"snapshot\":\"auto-x\""));
            Assert.assertTrue(audit.get(1).contains("\"operation\":\"update\""));
            Assert.assertFalse(Files.exists(tmp.resolve("ftbquests").resolve(FtbWriteStore.MANIFEST_FILE + ".tmp")));
        } finally {
            deleteTree(tmp);
        }
    }

    @Test
    public void corruptManifestFailsLoudly() throws Exception {
        Path tmp = Files.createTempDirectory("sw-ftbstore-bad-");
        try {
            FtbWriteStore store = new FtbWriteStore(tmp);
            Files.writeString(store.manifestPath(), "{ not json", StandardCharsets.UTF_8);
            try {
                store.isOwned("x");
                Assert.fail("expected corrupt manifest failure");
            } catch (IllegalStateException e) {
                Assert.assertTrue(e.getMessage().contains("cannot read FTB write manifest"));
            }
        } finally {
            deleteTree(tmp);
        }
    }

    @Test
    public void recordAppendedTracksNodesAcrossCalls() throws Exception {
        Path tmp = Files.createTempDirectory("sw-ftbstore-append-");
        try {
            FtbWriteStore store = new FtbWriteStore(tmp.resolve("ftbquests"));
            JsonObject node1 = new JsonObject();
            node1.addProperty("code", "1111111111111111");
            node1.addProperty("title", "child one");
            JsonArray nodes = new JsonArray();
            nodes.add(node1);
            JsonArray anchors = new JsonArray();
            anchors.add("2222222222222222");
            store.recordAppended("orig", "Original", "AAAAAAAAAAAAAAAA", "ai_only", "auto-a", 5000L, null, nodes, anchors);

            JsonObject manifest = store.loadManifest();
            JsonObject entry = manifest.getAsJsonObject("appendedChapters").getAsJsonObject("orig");
            Assert.assertEquals("ai-appended", entry.get("origin").getAsString());
            Assert.assertEquals("ai_appended", entry.get("layer").getAsString());
            Assert.assertEquals(5000L, entry.get("createdAtMs").getAsLong());
            Assert.assertEquals("1111111111111111", entry.getAsJsonArray("nodes").get(0).getAsJsonObject().get("code").getAsString());
            Assert.assertFalse(store.isOwned("orig"));

            JsonObject node2 = new JsonObject();
            node2.addProperty("code", "3333333333333333");
            node2.addProperty("title", "child two");
            JsonArray nodes2 = new JsonArray();
            nodes2.add(node2);
            store.recordAppended("orig", "Original", "AAAAAAAAAAAAAAAA", "ai_only", "auto-b", 6000L, null, nodes2, anchors);
            JsonObject entry2 = store.loadManifest().getAsJsonObject("appendedChapters").getAsJsonObject("orig");
            Assert.assertEquals(2, entry2.getAsJsonArray("nodes").size());
            Assert.assertEquals(5000L, entry2.get("createdAtMs").getAsLong());
            Assert.assertEquals(6000L, entry2.get("updatedAtMs").getAsLong());

            List<String> audit = Files.readAllLines(store.auditPath(), StandardCharsets.UTF_8);
            Assert.assertEquals(2, audit.size());
            JsonObject line = JsonParser.parseString(audit.get(1)).getAsJsonObject();
            Assert.assertEquals("append-node", line.get("operation").getAsString());
            Assert.assertEquals("ai-appended", line.get("origin").getAsString());
            Assert.assertEquals("auto-b", line.get("snapshot").getAsString());
        } finally {
            deleteTree(tmp);
        }
    }

    @Test
    public void purgeEntriesDropsOwnedEntriesAndAudits() throws Exception {
        Path tmp = Files.createTempDirectory("sw-ftbstore-purge-");
        try {
            FtbWriteStore store = new FtbWriteStore(tmp.resolve("ftbquests"));
            JsonObject diff = new JsonObject();
            store.record("ai_chapter", "AI 章", "AAAAAAAAAAAAAAAA", "create", "ai_only", null, 1000L, diff);
            JsonObject node = new JsonObject();
            node.addProperty("code", "1111111111111111");
            JsonArray nodes = new JsonArray();
            nodes.add(node);
            store.recordAppended("orig", "原章", "BBBBBBBBBBBBBBBB", "ai_only", null, 2000L, null, nodes, null);

            JsonObject details = new JsonObject();
            details.addProperty("note", "test");
            JsonObject manifest = store.purgeEntries(List.of("ai_chapter"), List.of("orig"), 1, 1, details, 3000L);
            Assert.assertFalse(manifest.getAsJsonObject("chapters").has("ai_chapter"));
            Assert.assertFalse(manifest.getAsJsonObject("appendedChapters").has("orig"));
            Assert.assertFalse(store.isOwned("ai_chapter"));

            List<String> audit = Files.readAllLines(store.auditPath(), StandardCharsets.UTF_8);
            Assert.assertEquals(3, audit.size());
            JsonObject line = JsonParser.parseString(audit.get(2)).getAsJsonObject();
            Assert.assertEquals("purge-ai", line.get("operation").getAsString());
            Assert.assertEquals("ai", line.get("origin").getAsString());
            Assert.assertEquals(1, line.get("filesDeleted").getAsInt());
            Assert.assertEquals(1, line.get("nodesRemoved").getAsInt());
            Assert.assertEquals("test", line.getAsJsonObject("details").get("note").getAsString());
        } finally {
            deleteTree(tmp);
        }
    }

    private static void deleteTree(Path root) throws Exception {
        try (var walk = Files.walk(root)) {
            walk.sorted(java.util.Comparator.reverseOrder()).forEach(p -> {
                try {
                    Files.deleteIfExists(p);
                } catch (Exception ignored) {
                }
            });
        }
    }
}
