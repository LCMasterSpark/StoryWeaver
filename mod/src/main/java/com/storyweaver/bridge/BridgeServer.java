package com.storyweaver.bridge;

import com.google.gson.JsonArray;
import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.storyweaver.StoryWeaverConfig;
import com.storyweaver.core.Auth;
import com.storyweaver.core.CommandPolicy;
import com.storyweaver.core.NarrationLimiter;
import com.storyweaver.story.StoryBook;
import com.storyweaver.ftb.FtbQuests;
import com.storyweaver.ftb.FtbWriteStore;
import com.storyweaver.core.EventStore;
import com.storyweaver.core.StoryEvent;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import net.minecraft.commands.CommandSourceStack;
import net.minecraft.commands.Commands;
import net.minecraft.network.chat.Component;
import net.minecraft.network.protocol.game.ClientboundSetSubtitleTextPacket;
import net.minecraft.network.protocol.game.ClientboundSetTitleTextPacket;
import net.minecraft.network.protocol.game.ClientboundSetTitlesAnimationPacket;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.level.storage.WorldData;
import net.minecraft.world.level.storage.LevelResource;
import net.minecraftforge.fml.ModList;
import net.minecraftforge.forgespi.language.IModInfo;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

import java.io.IOException;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;

/**
 * Local HTTP bridge bound to loopback. Every request needs "Authorization: Bearer <token>".
 * Server/game work is hopped onto the server thread and awaited.
 */
public final class BridgeServer {
    private static final Logger LOGGER = LogManager.getLogger("storyweaver-bridge");
    private static final Gson GSON = new GsonBuilder().disableHtmlEscaping().create();
    private static final int DEFAULT_FADE_IN = 10;
    private static final int DEFAULT_STAY = 70;
    private static final int DEFAULT_FADE_OUT = 20;

    private final HttpServer http;
    private final ExecutorService executor;
    private final MinecraftServer server;
    private final EventStore events;
    private final StoryBook story;
    private final String host;
    private final String token;
    private final NarrationLimiter narrationLimiter = new NarrationLimiter(
            StoryWeaverConfig::narrationCooldownSeconds, StoryWeaverConfig::narrationMaxPerMinute, System::currentTimeMillis);

    private BridgeServer(String host, int port, String token, MinecraftServer server, EventStore events, StoryBook story) throws IOException {
        if (!InetAddress.getByName(host).isLoopbackAddress()) {
            throw new IllegalArgumentException("bridge host must be loopback (127.0.0.1 / localhost / ::1): " + host);
        }
        this.host = host;
        this.token = token;
        this.server = server;
        this.events = events;
        this.story = story;
        this.http = HttpServer.create(new InetSocketAddress(host, port), 0);
        this.executor = Executors.newFixedThreadPool(4, r -> {
            Thread t = new Thread(r, "storyweaver-bridge");
            t.setDaemon(true);
            return t;
        });
        this.http.setExecutor(executor);
        this.http.createContext("/", this::handle);
        this.http.start();
    }

    public static BridgeServer start(String host, int port, String token, MinecraftServer server, EventStore events, StoryBook story) throws IOException {
        BridgeServer b = new BridgeServer(host, port, token, server, events, story);
        LOGGER.info("StoryWeaver bridge bound to http://{}:{}", b.host(), b.port());
        return b;
    }

    public String host() {
        return host;
    }

    public int port() {
        return http.getAddress().getPort();
    }

    public void stop() {
        http.stop(0);
        executor.shutdownNow();
    }

    private void handle(HttpExchange ex) throws IOException {
        try {
            String path = ex.getRequestURI().getPath();
            String method = ex.getRequestMethod();
            if (!Auth.authorized(ex.getRequestHeaders().getFirst("Authorization"), token)) {
                ex.getResponseHeaders().set("WWW-Authenticate", "Bearer");
                send(ex, 401, error("unauthorized"));
                return;
            }
            if ("GET".equals(method) && "/state".equals(path)) {
                send(ex, 200, onServer(this::buildState));
            } else if ("GET".equals(method) && "/config".equals(path)) {
                JsonObject out = new JsonObject();
                out.addProperty("ok", true);
                out.add("config", GSON.toJsonTree(StoryWeaverConfig.snapshot()));
                send(ex, 200, out);
            } else if ("POST".equals(method) && "/config".equals(path)) {
                JsonObject request = readJsonBody(ex);
                JsonElement patchEl = request.get("patch");
                if (patchEl == null || !patchEl.isJsonObject()) {
                    throw new BadRequest("body must be {patch:{...}}");
                }
                try {
                    for (Map.Entry<String, JsonElement> e : patchEl.getAsJsonObject().entrySet()) {
                        Object value = GSON.fromJson(e.getValue(), Object.class);
                        StoryWeaverConfig.applySetting(e.getKey(), value);
                    }
                    StoryWeaverConfig.SPEC.save();
                } catch (IllegalArgumentException e) {
                    throw new BadRequest(e.getMessage());
                }
                JsonObject out = new JsonObject();
                out.addProperty("ok", true);
                out.add("config", GSON.toJsonTree(StoryWeaverConfig.snapshot()));
                send(ex, 200, out);
            } else if ("GET".equals(method) && "/events".equals(path)) {
                send(ex, 200, handleEvents(ex));
            } else if ("GET".equals(method) && "/ftb/chapters".equals(path)) {
                send(ex, 200, onServer(() -> FtbQuests.chapters(server)));
            } else if ("GET".equals(method) && "/ftb/quests".equals(path)) {
                Map<String, String> query = parseQuery(ex.getRequestURI().getRawQuery());
                String code = query.get("code");
                if (code != null && !code.isBlank()) {
                    send(ex, 200, onServer(() -> FtbQuests.questsByCode(code)));
                } else {
                    Long chapter = parseId(query.get("chapter"));
                    send(ex, 200, onServer(() -> FtbQuests.quests(chapter)));
                }
            } else if ("GET".equals(method) && "/ftb/progress".equals(path)) {
                Map<String, String> query = parseQuery(ex.getRequestURI().getRawQuery());
                String player = query.get("player");
                send(ex, 200, onServer(() -> FtbQuests.progress(server, player)));
            } else if ("GET".equals(method) && ("/ftb/items".equals(path) || "/ftb/entities".equals(path))) {
                Map<String, String> query = parseQuery(ex.getRequestURI().getRawQuery());
                final String namespace = query.get("namespace");
                final String q = query.get("q");
                final int catalogLimit = intQuery(query, "limit");
                if ("/ftb/items".equals(path)) {
                    send(ex, 200, onServer(() -> FtbQuests.items(namespace, q, catalogLimit)));
                } else {
                    send(ex, 200, onServer(() -> FtbQuests.entities(namespace, q, catalogLimit)));
                }
            } else if ("GET".equals(method) && "/ftb/book".equals(path)) {
                Map<String, String> query = parseQuery(ex.getRequestURI().getRawQuery());
                final int bookOffset = intQuery(query, "offset");
                final int bookLimit = intQuery(query, "limit");
                send(ex, 200, onServer(() -> FtbQuests.book(bookOffset, bookLimit, server)));
            } else if ("POST".equals(method) && "/ftb/chapters".equals(path)) {
                JsonObject request = readJsonBody(ex);
                send(ex, 200, onServer(() -> FtbQuests.writeChapter(server, request)));
            } else if ("POST".equals(method) && "/ftb/reload".equals(path)) {
                send(ex, 200, onServer(() -> FtbQuests.reload(server)));
            } else if ("GET".equals(method) && "/story".equals(path)) {
                send(ex, 200, onServer(story::get));
            } else if ("POST".equals(method) && "/story/reload".equals(path)) {
                send(ex, 200, onServer(story::reload));
            } else if ("POST".equals(method) && "/story/worldview".equals(path)) {
                JsonObject request = readJsonBody(ex);
                send(ex, 200, onServer(() -> story.setWorldview(stringField(request, "worldview"), stringField(request, "tone"))));
            } else if ("POST".equals(method) && "/story/chapter".equals(path)) {
                JsonObject request = readJsonBody(ex);
                send(ex, 200, onServer(() -> story.openChapter(stringField(request, "title"), stringField(request, "summary"))));
            } else if ("POST".equals(method) && "/story/summary".equals(path)) {
                JsonObject request = readJsonBody(ex);
                send(ex, 200, onServer(() -> story.addSummary(stringField(request, "text"))));
            } else if ("POST".equals(method) && path.startsWith("/tool/")) {
                handleTool(ex, path.substring("/tool/".length()));
            } else {
                send(ex, 404, error("not found"));
            }
        } catch (FtbQuests.BadQuery e) {
            send(ex, 400, error(e.getMessage()));
        } catch (FtbQuests.Unavailable e) {
            send(ex, 503, error(e.getMessage()));
        } catch (StoryBook.Invalid e) {
            send(ex, 400, error(e.getMessage()));
        } catch (BadRequest e) {
            send(ex, 400, error(e.getMessage()));
        } catch (Exception e) {
            LOGGER.error("StoryWeaver bridge request failed: {}", e.toString());
            send(ex, 500, error(e.toString()));
        }
    }

    private JsonObject handleEvents(HttpExchange ex) {
        Map<String, String> query = parseQuery(ex.getRequestURI().getRawQuery());
        long since = parseLong(query.get("since"), 0L);
        int limit = (int) Math.max(1, Math.min(StoryWeaverModEvents.MAX_LIMIT, parseLong(query.get("limit"), 100L)));
        List<StoryEvent> list = events.since(since, limit);
        JsonObject out = new JsonObject();
        JsonArray arr = new JsonArray();
        for (StoryEvent e : list) {
            JsonObject o = new JsonObject();
            o.addProperty("seq", e.seq());
            o.addProperty("timeMs", e.timeMs());
            o.addProperty("type", e.type());
            o.add("data", GSON.toJsonTree(e.data()));
            arr.add(o);
        }
        out.add("events", arr);
        out.addProperty("latestSeq", events.latestSeq());
        return out;
    }

    private static JsonObject readJsonBody(HttpExchange ex) throws IOException {
        String body = new String(ex.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
        if (body.isBlank()) {
            return new JsonObject();
        }
        try {
            JsonElement parsed = JsonParser.parseString(body);
            if (!parsed.isJsonObject()) {
                throw new BadRequest("request body must be a JSON object");
            }
            return parsed.getAsJsonObject();
        } catch (BadRequest e) {
            throw e;
        } catch (RuntimeException e) {
            throw new BadRequest("invalid JSON: " + e.getMessage());
        }
    }

    private void handleTool(HttpExchange ex, String tool) throws IOException {
        JsonObject request = readJsonBody(ex);

        JsonObject result;
        switch (tool) {
            case "say" -> result = toolSay(request);
            case "title" -> result = toolTitle(request);
            case "command" -> result = toolCommand(request);
            default -> {
                send(ex, 404, error("unknown tool: " + tool));
                return;
            }
        }
        send(ex, 200, result);
    }

    private JsonObject toolSay(JsonObject request) throws IOException {
        String message = stringField(request, "message");
        if (message == null || message.isBlank()) {
            throw new BadRequest("missing non-empty string field: message");
        }
        if (message.length() > 1000) {
            throw new BadRequest("message too long (max 1000 chars)");
        }
        return runOnServer(() -> {
            JsonObject out = new JsonObject();
            if (!StoryWeaverConfig.NARRATION.get()) {
                out.addProperty("ok", false);
                out.addProperty("error", "narration disabled in config");
                return out;
            }
            if (!StoryWeaverConfig.channelEnabled("chat")) {
                out.addProperty("ok", false);
                out.addProperty("error", "chat channel disabled in config");
                return out;
            }
            if (!narrationLimiter.allow()) {
                out.addProperty("ok", false);
                out.addProperty("error", "narration rate limited");
                return out;
            }
            server.getPlayerList().broadcastSystemMessage(Component.literal(message), false);
            out.addProperty("ok", true);
            out.addProperty("delivered", server.getPlayerCount());
            return out;
        });
    }

    private JsonObject toolTitle(JsonObject request) throws IOException {
        String title = stringField(request, "title");
        String subtitle = stringField(request, "subtitle");
        if ((title == null || title.isBlank()) && (subtitle == null || subtitle.isBlank())) {
            throw new BadRequest("at least one of title/subtitle must be a non-empty string");
        }
        int fadeIn = intField(request, "fadeIn", DEFAULT_FADE_IN, 0, 200);
        int stay = intField(request, "stay", DEFAULT_STAY, 0, 2000);
        int fadeOut = intField(request, "fadeOut", DEFAULT_FADE_OUT, 0, 200);
        return runOnServer(() -> {
            JsonObject out = new JsonObject();
            if (!StoryWeaverConfig.NARRATION.get()) {
                out.addProperty("ok", false);
                out.addProperty("error", "narration disabled in config");
                return out;
            }
            if (!StoryWeaverConfig.channelEnabled("title")) {
                out.addProperty("ok", false);
                out.addProperty("error", "title channel disabled in config");
                return out;
            }
            if (!narrationLimiter.allow()) {
                out.addProperty("ok", false);
                out.addProperty("error", "narration rate limited");
                return out;
            }
            int delivered = 0;
            for (ServerPlayer p : server.getPlayerList().getPlayers()) {
                if (title != null && !title.isBlank()) {
                    p.connection.send(new ClientboundSetTitleTextPacket(Component.literal(title)));
                }
                if (subtitle != null && !subtitle.isBlank()) {
                    p.connection.send(new ClientboundSetSubtitleTextPacket(Component.literal(subtitle)));
                }
                p.connection.send(new ClientboundSetTitlesAnimationPacket(fadeIn, stay, fadeOut));
                delivered++;
            }
            out.addProperty("ok", true);
            out.addProperty("delivered", delivered);
            return out;
        });
    }

    private JsonObject toolCommand(JsonObject request) throws IOException {
        String command = stringField(request, "command");
        if (command == null || command.isBlank()) {
            throw new BadRequest("missing non-empty string field: command");
        }
        if (command.length() > 1000) {
            throw new BadRequest("command too long (max 1000 chars)");
        }
        String trimmed = command.trim();
        while (trimmed.startsWith("/")) trimmed = trimmed.substring(1).trim();
        if (trimmed.isEmpty()) {
            throw new BadRequest("command is empty");
        }
        CommandPolicy.Decision decision = CommandPolicy.evaluate(trimmed,
                StoryWeaverConfig.commandsEnabled(), StoryWeaverConfig.commandWhitelist(), StoryWeaverConfig.commandBlacklist());
        JsonObject out = new JsonObject();
        JsonArray roots = new JsonArray();
        for (String r : decision.roots()) roots.add(r);
        out.add("roots", roots);
        FtbWriteStore audit = new FtbWriteStore(server.getWorldPath(LevelResource.ROOT).resolve("ftbquests"));
        long timeMs = System.currentTimeMillis();
        if (!decision.allowed()) {
            String reason = decision.reason() == null ? "command refused" : decision.reason();
            audit.recordCommand(trimmed, decision.roots(), false, decision.deniedRoot(), reason, null, timeMs);
            out.addProperty("ok", false);
            out.addProperty("error", reason);
            out.addProperty("denied", true);
            out.addProperty("deniedRoot", decision.deniedRoot() == null ? "" : decision.deniedRoot());
            return out;
        }
        final String toRun = trimmed;
        final boolean[] success = new boolean[]{false};
        final int[] result = new int[]{0};
        return runOnServer(() -> {
            JsonObject res = new JsonObject();
            try {
                CommandSourceStack source = server.createCommandSourceStack()
                        .withPermission(Commands.LEVEL_OWNERS)
                        .withSuppressedOutput()
                        .withCallback((ctx, ok, value) -> {
                            success[0] = ok;
                            result[0] = value;
                        });
                server.getCommands().performPrefixedCommand(source, toRun);
            } catch (Exception e) {
                String msg = e.getMessage() == null ? e.toString() : e.getMessage();
                try {
                    audit.recordCommand(toRun, decision.roots(), true, null, null, "error: " + msg, timeMs);
                } catch (RuntimeException auditError) {
                    res.addProperty("auditError", auditError.getMessage());
                }
                res.addProperty("ok", false);
                res.addProperty("error", "command failed: " + msg);
                res.add("roots", roots);
                return res;
            }
            try {
                audit.recordCommand(toRun, decision.roots(), true, null, null,
                        "success=" + success[0] + ", result=" + result[0], timeMs);
            } catch (RuntimeException auditError) {
                LOGGER.warn("StoryWeaver command audit failed: {}", auditError.getMessage());
                res.addProperty("auditError", auditError.getMessage());
            }
            res.addProperty("ok", true);
            res.add("roots", roots);
            res.addProperty("success", success[0]);
            res.addProperty("result", result[0]);
            return res;
        });
    }

    private JsonObject buildState() {
        JsonObject out = new JsonObject();
        WorldData world = server.getWorldData();
        out.addProperty("world", world.getLevelName());
        out.addProperty("difficulty", world.getDifficulty().getKey());
        out.addProperty("dayTime", server.overworld().getDayTime());
        out.addProperty("gameTime", server.overworld().getGameTime());
        out.addProperty("ticks", server.getTickCount());
        out.addProperty("playerCount", server.getPlayerCount());
        out.addProperty("latestSeq", events.latestSeq());
        out.addProperty("bufferedEvents", events.size());
        out.addProperty("narration", StoryWeaverConfig.NARRATION.get());
        out.addProperty("language", StoryWeaverConfig.language());
        JsonArray channels = new JsonArray();
        for (String c : StoryWeaverConfig.channels()) {
            channels.add(c);
        }
        out.add("channels", channels);
        out.addProperty("narrationCooldownSeconds", StoryWeaverConfig.narrationCooldownSeconds());
        out.addProperty("narrationMaxPerMinute", StoryWeaverConfig.narrationMaxPerMinute());
        out.addProperty("chatTriggerPrefix", StoryWeaverConfig.triggerPrefix());
        out.addProperty("chatResponseMode", StoryWeaverConfig.chatResponseMode());
        JsonArray ignored = new JsonArray();
        for (String n : StoryWeaverConfig.chatIgnoredPlayers()) {
            ignored.add(n);
        }
        out.add("chatIgnoredPlayers", ignored);
        JsonObject switches = new JsonObject();
        for (String t : new String[]{"player_join", "player_leave", "player_death", "advancement", "mob_kill", "chat",
                "player_message", "quest_completed", "dimension_change", "craft", "smelt", "item_pickup", "sleep",
                "night_start", "dawn_start", "new_day", "block_place", "block_break"}) {
            switches.addProperty(t, StoryWeaverConfig.eventEnabled(t));
        }
        out.add("eventSwitches", switches);
        JsonObject sampling = new JsonObject();
        sampling.addProperty("maxPerTypePerWindow", StoryWeaverConfig.eventSampleMaxPerWindow());
        sampling.addProperty("windowSeconds", StoryWeaverConfig.eventSampleWindowSeconds());
        out.add("eventSampling", sampling);
        JsonObject rewardRules = new JsonObject();
        rewardRules.addProperty("maxPerQuest", StoryWeaverConfig.rewardsMaxPerQuest());
        rewardRules.addProperty("maxItemCount", StoryWeaverConfig.rewardsMaxItemCount());
        rewardRules.addProperty("maxXp", StoryWeaverConfig.rewardsMaxXp());
        rewardRules.addProperty("maxXpLevels", StoryWeaverConfig.rewardsMaxXpLevels());
        rewardRules.addProperty("maxRandomBonus", StoryWeaverConfig.rewardsMaxRandomBonus());
        rewardRules.addProperty("maxTotalItemCount", StoryWeaverConfig.rewardsMaxTotalItemCount());
        rewardRules.addProperty("autoclaimDefault", StoryWeaverConfig.rewardsAutoclaimDefault());
        JsonArray rw = new JsonArray();
        for (String r : StoryWeaverConfig.rewardsItemWhitelist()) rw.add(r);
        rewardRules.add("itemWhitelist", rw);
        JsonArray rb = new JsonArray();
        for (String r : StoryWeaverConfig.rewardsItemBlacklist()) rb.add(r);
        rewardRules.add("itemBlacklist", rb);
        out.add("rewardRules", rewardRules);
        out.addProperty("ftbWritePermission", StoryWeaverConfig.ftbWritePermission());
        JsonObject commands = new JsonObject();
        commands.addProperty("enabled", StoryWeaverConfig.commandsEnabled());
        JsonArray cw = new JsonArray();
        for (String c : StoryWeaverConfig.commandWhitelist()) cw.add(c);
        commands.add("whitelist", cw);
        JsonArray cb = new JsonArray();
        for (String c : StoryWeaverConfig.commandBlacklist()) cb.add(c);
        commands.add("blacklist", cb);
        JsonArray always = new JsonArray();
        for (String c : CommandPolicy.ALWAYS_DENIED) always.add(c);
        commands.add("alwaysDenied", always);
        out.add("commands", commands);
        JsonArray mods = new JsonArray();
        List<IModInfo> modInfos = new ArrayList<>(ModList.get().getMods());
        modInfos.sort((a, b) -> a.getModId().compareToIgnoreCase(b.getModId()));
        for (IModInfo mi : modInfos) {
            JsonObject mo = new JsonObject();
            mo.addProperty("id", mi.getModId());
            mo.addProperty("name", mi.getDisplayName());
            mo.addProperty("version", mi.getVersion().toString());
            mods.add(mo);
        }
        out.add("mods", mods);
        JsonArray dimensions = new JsonArray();
        server.levelKeys().stream().map(k -> k.location().toString()).sorted().forEach(dimensions::add);
        out.add("dimensions", dimensions);
        JsonArray players = new JsonArray();
        for (ServerPlayer p : server.getPlayerList().getPlayers()) {
            JsonObject o = new JsonObject();
            o.addProperty("name", p.getGameProfile().getName());
            o.addProperty("uuid", p.getUUID().toString());
            o.addProperty("dimension", p.level().dimension().location().toString());
            o.addProperty("x", round2(p.getX()));
            o.addProperty("y", round2(p.getY()));
            o.addProperty("z", round2(p.getZ()));
            o.addProperty("health", p.getHealth());
            o.addProperty("maxHealth", p.getMaxHealth());
            o.addProperty("food", p.getFoodData().getFoodLevel());
            o.addProperty("xpLevel", p.experienceLevel);
            o.addProperty("gameMode", p.gameMode.getGameModeForPlayer().getName());
            players.add(o);
        }
        out.add("players", players);
        return out;
    }

    private JsonObject runOnServer(Supplier<JsonObject> fn) throws IOException {
        try {
            if (server.isSameThread()) {
                return fn.get();
            }
            CompletableFuture<JsonObject> future = new CompletableFuture<>();
            server.execute(() -> {
                try {
                    future.complete(fn.get());
                } catch (Throwable t) {
                    future.completeExceptionally(t);
                }
            });
            return future.get(10, TimeUnit.SECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IOException("interrupted while waiting for the server thread");
        } catch (ExecutionException e) {
            // Surface the real failure from the server thread (FTB errors, bad input) instead of a timeout message.
            Throwable cause = e.getCause();
            if (cause instanceof RuntimeException re) {
                throw re;
            }
            throw new IOException("server failed: " + cause);
        } catch (Exception e) {
            throw new IOException("server did not answer in time: " + e);
        }
    }

    private JsonObject onServer(Supplier<JsonObject> fn) throws IOException {
        return runOnServer(fn);
    }

    static double round2(double v) {
        return Math.round(v * 100.0) / 100.0;
    }

    static String stringField(JsonObject o, String name) {
        JsonElement e = o.get(name);
        if (e == null || e.isJsonNull()) {
            return null;
        }
        if (!e.isJsonPrimitive() || !e.getAsJsonPrimitive().isString()) {
            throw new BadRequest("field must be a string: " + name);
        }
        return e.getAsString();
    }

    static int intField(JsonObject o, String name, int def, int min, int max) {
        JsonElement e = o.get(name);
        if (e == null || e.isJsonNull()) {
            return def;
        }
        if (!e.isJsonPrimitive() || !e.getAsJsonPrimitive().isNumber()) {
            throw new BadRequest("field must be a number: " + name);
        }
        int value = e.getAsInt();
        if (value < min || value > max) {
            throw new BadRequest("field out of range [" + min + ", " + max + "]: " + name);
        }
        return value;
    }

    static long parseLong(String s, long def) {
        if (s == null || s.isBlank()) {
            return def;
        }
        try {
            return Long.parseLong(s.trim());
        } catch (NumberFormatException e) {
            return def;
        }
    }

    static Long parseId(String s) {
        if (s == null || s.isBlank()) {
            return null;
        }
        try {
            return Long.parseLong(s.trim());
        } catch (NumberFormatException e) {
            throw new BadRequest("chapter must be a numeric id: " + s);
        }
    }

    static Map<String, String> parseQuery(String raw) {
        Map<String, String> out = new java.util.HashMap<>();
        if (raw == null || raw.isEmpty()) {
            return out;
        }
        for (String pair : raw.split("&")) {
            int i = pair.indexOf('=');
            String k = i < 0 ? pair : pair.substring(0, i);
            String v = i < 0 ? "" : pair.substring(i + 1);
            out.put(java.net.URLDecoder.decode(k, StandardCharsets.UTF_8), java.net.URLDecoder.decode(v, StandardCharsets.UTF_8));
        }
        return out;
    }

    private static int intQuery(Map<String, String> query, String name) {
        try {
            String raw = query.get(name);
            if (raw != null && !raw.isBlank()) {
                return Integer.parseInt(raw.trim());
            }
        } catch (NumberFormatException ignored) {
            // fall back to the catalog default when the query param is not a number
        }
        return 0;
    }

    private static JsonObject error(String message) {
        JsonObject o = new JsonObject();
        o.addProperty("ok", false);
        o.addProperty("error", message);
        return o;
    }

    private void send(HttpExchange ex, int status, JsonObject body) throws IOException {
        byte[] bytes = GSON.toJson(body).getBytes(StandardCharsets.UTF_8);
        ex.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");
        ex.sendResponseHeaders(status, bytes.length);
        try (OutputStream os = ex.getResponseBody()) {
            os.write(bytes);
        }
    }

    private static final class BadRequest extends RuntimeException {
        BadRequest(String message) {
            super(message);
        }
    }

    private static final class StoryWeaverModEvents {
        static final int MAX_LIMIT = 512;
    }
}
