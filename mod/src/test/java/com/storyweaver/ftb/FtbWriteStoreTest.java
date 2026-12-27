package com.storyweaver.ftb;

import com.google.gson.JsonObject;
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
