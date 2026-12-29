package com.storyweaver;

import java.awt.Desktop;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

/**
 * Runs the bundled standalone StoryWeaver host (Node + web UI) from inside the mod (R47).
 * The bundle lives in the mod jar as storyweaver-host.zip and is extracted next to the
 * game directory on first use; host-config.json inside that folder is preserved across upgrades.
 */
public final class StoryWeaverHost {
    private static final Logger LOGGER = LogManager.getLogger(StoryWeaverMod.MOD_ID);
    private static final String BUNDLE_RESOURCE = "/storyweaver-host.zip";
    private static final String VERSION_MARKER = ".bundle-version";

    private static final Object LOCK = new Object();
    private static volatile StoryWeaverHost active;

    private Process process;
    private Path hostDir;
    private Path gameDir;
    private int hostPort = 25584;
    private int modPort = 25585;
    private String modHost = "127.0.0.1";
    private String token = "";
    private boolean attached;
    private volatile int health = 0; // 0 unknown/starting, 1 ok, -1 failed

    private StoryWeaverHost() {
    }

    public static StoryWeaverHost active() {
        return active;
    }

    /**
     * Ensures the host is running for the given game directory. Reuses an already running host
     * on the same port. When {@code openBrowser} is true the web UI is opened once it answers.
     */
    public static StoryWeaverHost start(Path gameDir, String modHost, int modPort, String token,
                                        int hostPort, boolean openBrowser) {
        StoryWeaverHost h;
        synchronized (LOCK) {
            StoryWeaverHost cur = active;
            if (cur != null && cur.isRunning() && cur.hostPort == hostPort) {
                if (openBrowser) {
                    cur.openBrowserAsync();
                }
                return cur;
            }
            if (cur != null) {
                cur.stop();
            }
            h = new StoryWeaverHost();
            h.gameDir = gameDir;
            h.modHost = modHost == null ? "127.0.0.1" : modHost;
            h.modPort = modPort;
            h.token = token == null ? "" : token;
            h.hostPort = hostPort;
            h.attached = false;
            active = h;
            try {
                h.launch();
            } catch (Exception e) {
                active = null;
                throw new IllegalStateException("导演宿主启动失败：" + e.getMessage(), e);
            }
        }
        if (openBrowser) {
            h.openBrowserAsync();
        }
        return h;
    }

    public static void stopActive() {
        synchronized (LOCK) {
            StoryWeaverHost cur = active;
            active = null;
            if (cur != null) {
                cur.stop();
            }
        }
    }

    public static String statusSummary(int configuredPort) {
        StoryWeaverHost h = active;
        if (h == null) {
            return "未启动（端口 " + configuredPort + "）";
        }
        return h.statusText();
    }

    public boolean isRunning() {
        if (attached) {
            return true;
        }
        Process p = process;
        return p != null && p.isAlive();
    }

    /** Short player-facing state used by F9 > 高级诊断. */
    public String statusText() {
        if (attached) {
            return "运行中 :" + hostPort;
        }
        Process p = process;
        if (p == null) {
            return "未启动（端口 " + hostPort + "）";
        }
        if (!p.isAlive()) {
            return "已退出（看 storyweaver-host/host.log）";
        }
        if (health == 1) {
            return "运行中 :" + hostPort;
        }
        if (health == -1) {
            return "启动失败（看 storyweaver-host/host.log）";
        }
        return "启动中 :" + hostPort;
    }

    public int port() {
        return hostPort;
    }

    public String url() {
        return "http://127.0.0.1:" + hostPort + "/";
    }

    /** Opens the host web UI in the system browser after waiting briefly for it to answer. */
    public void openBrowserAsync() {
        Thread t = new Thread(() -> {
            for (int i = 0; i < 40; i++) {
                if (healthOk(hostPort)) {
                    break;
                }
                try {
                    Thread.sleep(250);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    return;
                }
            }
            openBrowser(url());
        }, "storyweaver-host-browser");
        t.setDaemon(true);
        t.start();
    }

    private void launch() throws IOException {
        Path dir = findHostDir(gameDir);
        this.hostDir = dir;
        if (healthOk(hostPort)) {
            LOGGER.info("StoryWeaver host: reusing running host on port {}", hostPort);
            this.attached = true;
            this.health = 1;
            return;
        }
        extractBundleIfNeeded(dir);
        Path node = dir.resolve("runtime").resolve("node.exe");
        Path main = dir.resolve("host").resolve("main.mjs");
        if (!Files.isRegularFile(main)) {
            throw new IOException("宿主程序缺失：" + main);
        }
        List<String> cmd = new ArrayList<>();
        if (Files.isRegularFile(node)) {
            cmd.add(node.toString());
        } else {
            cmd.add("node");
        }
        cmd.add(main.toString());
        ProcessBuilder pb = new ProcessBuilder(cmd);
        pb.directory(dir.toFile());
        pb.redirectErrorStream(true);
        Path log = dir.resolve("host.log");
        pb.redirectOutput(ProcessBuilder.Redirect.appendTo(log.toFile()));
        var env = pb.environment();
        env.put("STORYWEAVER_HOST_DIR", dir.toString());
        env.put("STORYWEAVER_RUN_DIR", gameDir.toString());
        env.put("STORYWEAVER_MOD_URL", "http://" + modHost + ":" + modPort);
        env.put("STORYWEAVER_MOD_TOKEN", token);
        env.put("STORYWEAVER_HOST_PORT", String.valueOf(hostPort));
        String selfJar = selfJarPath();
        if (selfJar.isEmpty()) {
            selfJar = findJarInMods(gameDir);
        }
        if (!selfJar.isEmpty()) {
            env.put("STORYWEAVER_MOD_JAR", selfJar);
        }
        this.process = pb.start();
        LOGGER.info("StoryWeaver host started: pid {} port {} dir {}", process.pid(), hostPort, dir);
        Thread probe = new Thread(() -> {
            for (int i = 0; i < 60; i++) {
                Process p = process;
                if (p == null || !p.isAlive()) {
                    health = -1;
                    return;
                }
                if (healthOk(hostPort)) {
                    health = 1;
                    return;
                }
                try {
                    Thread.sleep(250);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    return;
                }
            }
            health = -1;
        }, "storyweaver-host-probe");
        probe.setDaemon(true);
        probe.start();
    }

    private void stop() {
        Process p = process;
        if (p != null) {
            p.destroy();
            try {
                if (!p.waitFor(2, TimeUnit.SECONDS)) {
                    p.destroyForcibly();
                }
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                p.destroyForcibly();
            }
            process = null;
            LOGGER.info("StoryWeaver host stopped");
        }
        attached = false;
        health = 0;
    }

    private static Path findHostDir(Path gameDir) {
        String override = System.getProperty("storyweaver.hostDir");
        if (override == null || override.isBlank()) {
            override = System.getenv("STORYWEAVER_HOST_DIR");
        }
        if (override != null && !override.isBlank()) {
            return Path.of(override).toAbsolutePath().normalize();
        }
        return gameDir.resolve("storyweaver-host");
    }

    private static void extractBundleIfNeeded(Path dir) throws IOException {
        Path marker = dir.resolve(VERSION_MARKER);
        String want = StoryWeaverMod.VERSION;
        if (Files.isRegularFile(marker) && Files.isRegularFile(dir.resolve("host").resolve("main.mjs"))) {
            String have = Files.readString(marker, StandardCharsets.UTF_8).trim();
            if (want.equals(have)) {
                return;
            }
        }
        try (InputStream raw = StoryWeaverHost.class.getResourceAsStream(BUNDLE_RESOURCE)) {
            if (raw == null) {
                // Dev/lean builds without the bundle can still use a manually unpacked host directory.
                if (Files.isRegularFile(dir.resolve("host").resolve("main.mjs"))) {
                    return;
                }
                throw new IOException("模组内未找到宿主包 " + BUNDLE_RESOURCE);
            }
            Files.createDirectories(dir);
            long started = System.currentTimeMillis();
            try (ZipInputStream zip = new ZipInputStream(raw)) {
                ZipEntry e;
                while ((e = zip.getNextEntry()) != null) {
                    String name = e.getName().replace('\\', '/');
                    if (name.startsWith("storyweaver-host/")) {
                        name = name.substring("storyweaver-host/".length());
                    }
                    if (name.isEmpty()) {
                        zip.closeEntry();
                        continue;
                    }
                    Path target = dir.resolve(name).normalize();
                    if (!target.startsWith(dir)) {
                        throw new IOException("非法宿主包条目：" + name);
                    }
                    if (e.isDirectory()) {
                        Files.createDirectories(target);
                    } else {
                        Path parent = target.getParent();
                        if (parent != null) {
                            Files.createDirectories(parent);
                        }
                        Files.copy(zip, target, StandardCopyOption.REPLACE_EXISTING);
                    }
                    zip.closeEntry();
                }
            }
            Files.writeString(marker, want + "\n", StandardCharsets.UTF_8);
            LOGGER.info("StoryWeaver host bundle extracted to {} in {} ms", dir, System.currentTimeMillis() - started);
        }
    }

    static boolean healthOk(int port) {
        try {
            HttpURLConnection c = (HttpURLConnection) URI.create("http://127.0.0.1:" + port + "/api/health")
                    .toURL().openConnection();
            c.setConnectTimeout(400);
            c.setReadTimeout(400);
            c.setRequestMethod("GET");
            int code = c.getResponseCode();
            if (code != 200) {
                c.disconnect();
                return false;
            }
            try (InputStream in = c.getInputStream()) {
                String body = new String(in.readAllBytes(), StandardCharsets.UTF_8);
                return body.contains("\"ok\":true") && body.contains("\"mode\":\"standalone\"");
            } finally {
                c.disconnect();
            }
        } catch (IOException e) {
            return false;
        }
    }

    /** Location of this mod's own jar, so the host wizard can install into other instances. */
    private static String selfJarPath() {
        try {
            var codeSource = StoryWeaverHost.class.getProtectionDomain().getCodeSource();
            if (codeSource == null || codeSource.getLocation() == null) {
                return "";
            }
            Path p = Path.of(codeSource.getLocation().toURI());
            Path fn = p.getFileName();
            if (Files.isRegularFile(p) && fn != null && fn.toString().toLowerCase().endsWith(".jar")) {
                return p.toString();
            }
        } catch (Exception ignored) {
            // dev / exploded classpath: the host falls back to its own jar search
        }
        return "";
    }

    /** Fallback for launchers where the protection domain is not a jar: pick this mod's jar from mods/. */
    private static String findJarInMods(Path gameDir) {
        Path mods = gameDir.resolve("mods");
        if (!Files.isDirectory(mods)) {
            return "";
        }
        try (var stream = Files.list(mods)) {
            return stream
                .filter(p -> {
                    Path fn = p.getFileName();
                    if (fn == null) {
                        return false;
                    }
                    String n = fn.toString().toLowerCase();
                    return n.startsWith("storyweaver-") && n.endsWith(".jar") && !n.contains("sources") && !n.contains("unobfuscated");
                })
                .max((a, b) -> {
                    try {
                        return Files.getLastModifiedTime(a).compareTo(Files.getLastModifiedTime(b));
                    } catch (IOException e) {
                        return 0;
                    }
                })
                .map(Path::toString)
                .orElse("");
        } catch (IOException e) {
            return "";
        }
    }

    static void openBrowser(String url) {
        try {
            if (Desktop.isDesktopSupported() && Desktop.getDesktop().isSupported(Desktop.Action.BROWSE)) {
                Desktop.getDesktop().browse(URI.create(url));
            } else {
                LOGGER.warn("StoryWeaver host: desktop browse not supported; open {} manually", url);
            }
        } catch (Exception e) {
            LOGGER.warn("StoryWeaver host: could not open browser: {}", e.toString());
        }
    }
}
