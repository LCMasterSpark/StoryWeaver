package com.storyweaver.client;

import com.storyweaver.StoryWeaverConfig;
import com.storyweaver.StoryWeaverHost;
import com.storyweaver.StoryWeaverMod;
import com.storyweaver.core.CommandPolicy;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.components.EditBox;
import net.minecraft.client.gui.narration.NarrationElementOutput;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import org.lwjgl.glfw.GLFW;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * StoryWeaver · AI 导演 — in-game config page, opened with F9.
 * Seven player-facing categories shared with the DSH plugin page (see dsh-plugin lib/catalog.js),
 * scrollable rows, gothic-medieval stone + Metro tiles. Player-facing copy only: no engineering jargon.
 */
public class StoryWeaverConfigScreen extends Screen {
    private static final ResourceLocation TEX = new ResourceLocation("storyweaver", "textures/gui/stone_bg.png");

    private static final int C_GOLD = 0xFFE8C877;
    private static final int C_GOLD_HI = 0xFFFFE2A8;
    private static final int C_GOLD_DIM = 0xFF6B5330;
    private static final int C_RULE = 0xFF3A2E1F;
    private static final int C_TEXT = 0xFFD9CCB0;
    private static final int C_MUTED = 0xFF9C8B74;
    private static final int C_DARK = 0xFF17120D;
    private static final int C_BLOOD = 0xFF9E2525;
    private static final int C_OK = 0xFF9BCB7A;
    private static final int C_ERR = 0xFFE07A5F;

    private static final String PRODUCT = "StoryWeaver · AI 导演";
    private static final String[] TAB_TITLES = {"角色", "何时开口", "写作范围", "指令模式", "尊重整合包", "播报", "记忆神殿", "高级诊断"};
    private static final String[] TAB_SUBS = {"ROLE", "VOICE", "WRITING", "COMMANDS", "PACK", "NARRATION", "MEMORY", "ADVANCED"};
    private static final String[] TAB_HINTS = {
            "选择 AI 以谁的口吻讲述、写任务；切换后下一次开口就是新口吻。",
            "这里决定玩家聊天怎么回应；关闭后 AI 不自动回应。",
            "作者原文永远只读；这里控制写任务书权限与奖励尺度。",
            "允许 AI 使用游戏指令（默认关）；黑名单永远优先，FTB 仍必须走 FTB 工具。",
            "让 AI 配合你的整合包，而不是把作者的任务书当草稿。",
            "播报开关、语言、渠道与频率；超限时 AI 会安静下来等下次唤醒。",
            "事件开关决定 AI 平时「听得到」什么。",
            "平时不用动；连不上或想体检时再看这里（体检在 DSH 页）。"
    };
    private static final String[] TAB_MORE = {
            "角色卡、附加人格、保留标记：去 DSH 插件页「角色」改。",
            "唤醒、间隔、新任务配额：去 DSH 插件页「何时开口」改。",
            "自写支线、追加作者章、小奖励：去 DSH 插件页「写作范围」改。",
            "白名单留空=除黑名单外都可；删除黑名单条目需再点一次保存确认。",
            "地图查看、考据严格度：去 DSH 插件页「尊重整合包」改。",
            "提示：语言与频道会影响 AI 播报；事件开关在「记忆神殿」页。",
            "经验库学习与注入：去 DSH 插件页「记忆神殿」改。",
            ""
    };

    private static final int K_BOOL = 0, K_INT = 1, K_TEXT = 2, K_LIST = 3, K_SECRET = 4, K_CYCLE = 5, K_MULTI = 6;
    private static final int ROW_H = 22;

    private static final String[] EVENT_KEYS = {
            "events.player_join", "events.player_leave", "events.player_death", "events.advancement",
            "events.player_message", "events.quest_completed", "events.dimension_change", "events.craft",
            "events.smelt", "events.item_pickup", "events.mob_kill", "events.sleep",
            "events.night_start", "events.dawn_start", "events.new_day", "events.block_place",
            "events.block_break"
    };
    private static final String[] EVENT_LABELS = {
            "玩家加入", "玩家离开", "玩家倒下", "达成进度",
            "玩家直接对 AI 说话", "完成任务", "换维度", "合成（高频，采样）",
            "冶炼（高频，采样）", "拾取物品（高频，采样）", "击杀生物", "睡觉",
            "入夜", "天亮", "新的一天", "放置方块（高频，采样）",
            "破坏方块（高频，采样）"
    };

    private static final String KEY_HOST = "__host";
    private static final String KEY_PORT = "__port";
    private static final String KEY_TOKEN = "__token";

    // layout (computed in init/applyLayout)
    private int pad, headerH, sideW, contentX, contentRight, contentY, contentBottom;
    private int rowsTop, rowsBottom, btnY, saveX, closeX;

    private final List<String> labels = new ArrayList<>();
    private final List<int[]> editRects = new ArrayList<>(); // {x, y, w, h}
    private final List<EditBox> editBoxes = new ArrayList<>();

    private final Map<String, Object> values = new LinkedHashMap<>();
    private int tab = 0;
    private int scrollRow = 0;
    private boolean tokenVisible = false;
    private String status = "";
    private int statusColor = C_MUTED;
    private List<String> pendingBlacklistRemoval = new ArrayList<>();

    public StoryWeaverConfigScreen() {
        super(Component.literal(PRODUCT + " 配置"));
        loadFromConfig();
    }

    /** A single player-facing row; key is a flat config key or one of the bridge __keys. */
    private static final class Row {
        String key, label;
        int kind, min, max, maxLen;
        String[] opts, optLabels;

        Row(String key, String label, int kind) {
            this.key = key;
            this.label = label;
            this.kind = kind;
        }
    }

    private static Row bool(String key, String label) {
        return new Row(key, label, K_BOOL);
    }

    private static Row integer(String key, String label, int min, int max) {
        Row r = new Row(key, label, K_INT);
        r.min = min;
        r.max = max;
        return r;
    }

    private static Row text(String key, String label, int maxLen) {
        Row r = new Row(key, label, K_TEXT);
        r.maxLen = maxLen;
        return r;
    }

    private static Row list(String key, String label) {
        Row r = new Row(key, label, K_LIST);
        r.maxLen = 512;
        return r;
    }

    private static Row secret(String key, String label) {
        Row r = new Row(key, label, K_SECRET);
        r.maxLen = 128;
        return r;
    }

    private static Row cycle(String key, String label, String[] opts, String[] optLabels) {
        Row r = new Row(key, label, K_CYCLE);
        r.opts = opts;
        r.optLabels = optLabels;
        return r;
    }

    private static Row multi(String key, String label, String[] opts, String[] optLabels) {
        Row r = new Row(key, label, K_MULTI);
        r.opts = opts;
        r.optLabels = optLabels;
        return r;
    }

    private List<Row> rowsFor(int t) {
        List<Row> out = new ArrayList<>();
        switch (t) {
            case 0 -> { /* plugin-managed role card */ }
            case 1 -> {
                out.add(cycle("chat.responseMode", "玩家聊天回应方式",
                        new String[]{"all", "prefix", "off"}, new String[]{"每条都回", "只回带前缀的", "不回"}));
                out.add(text("chat.triggerPrefix", "触发前缀", 4));
                out.add(list("chat.ignoredPlayers", "忽略的玩家名"));
            }
            case 2 -> {
                out.add(cycle("ftb.writePermission", "AI 写任务书的权限",
                        new String[]{"off", "ai_only", "all"},
                        new String[]{"完全禁止", "仅 AI 自己的章", "任何章（作者章仍不可改）"}));
                out.add(integer("rewards.maxPerQuest", "单个任务最多几个奖励", 1, 32));
                out.add(integer("rewards.maxItemCount", "物品奖励最多叠多少", 1, 9999));
                out.add(integer("rewards.maxXp", "经验点奖励上限", 1, 100000));
                out.add(integer("rewards.maxXpLevels", "经验等级奖励上限", 1, 10000));
                out.add(integer("rewards.maxRandomBonus", "随机额外奖励上限", 0, 9999));
                out.add(cycle("rewards.autoclaimDefault", "奖励默认自动领取",
                        new String[]{"default", "disabled", "enabled", "no_toast", "invisible"},
                        new String[]{"按 FTB 默认", "关闭", "开启", "开启（无提示）", "静默开启"}));
                out.add(list("rewards.itemWhitelist", "物品奖励白名单"));
                out.add(list("rewards.itemBlacklist", "物品奖励黑名单"));
            }
            case 3 -> {
                out.add(bool("commands.enabled", "允许 AI 使用游戏指令（默认关）"));
                out.add(list("commands.whitelist", "允许的指令根命令（留空=除黑名单外都可）"));
                out.add(list("commands.blacklist", "禁止的指令根命令"));
            }
            case 4 -> { /* plugin-managed pack respect */ }
            case 5 -> {
                out.add(bool("settings.narration", "AI 播报总开关"));
                out.add(cycle("settings.language", "播报语言",
                        new String[]{"zh_cn", "en_us"}, new String[]{"中文", "English"}));
                out.add(multi("settings.channels", "播报方式",
                        new String[]{"chat", "title"}, new String[]{"聊天栏", "屏幕标题"}));
                out.add(integer("narration.cooldownSeconds", "两次播报最短间隔（秒）", 0, 3600));
                out.add(integer("narration.maxPerMinute", "每分钟最多几条播报", 0, 100000));
                out.add(bool("events.chat", "收集玩家聊天"));
            }
            case 6 -> {
                for (int i = 0; i < EVENT_KEYS.length; i++) {
                    out.add(bool(EVENT_KEYS[i], EVENT_LABELS[i]));
                }
                out.add(integer("events.sampleMaxPerTypePerWindow", "同类事件采样上限（每条时间窗）", 0, 10000));
                out.add(integer("events.sampleWindowSeconds", "采样时间窗（秒）", 5, 3600));
            }
            case 7 -> {
                out.add(bool("host.autoStart", "进入世界时自动启动导演宿主"));
                out.add(integer("host.port", "导演宿主端口", 1024, 65535));
                out.add(text(KEY_HOST, "游戏桥接地址（host）", 64));
                out.add(integer(KEY_PORT, "桥接端口（port）", 1024, 65535));
                out.add(secret(KEY_TOKEN, "访问令牌（token）"));
            }
            default -> { }
        }
        return out;
    }

    private int visibleRows() {
        return Math.max(1, (rowsBottom - rowsTop) / ROW_H);
    }

    private int controlWidth(Row r) {
        return switch (r.kind) {
            case K_BOOL -> 64;
            case K_CYCLE -> 118;
            case K_INT -> 72;
            case K_SECRET -> 100 + 36;
            case K_MULTI -> {
                int w = 0;
                for (String l : r.optLabels) {
                    w += Math.max(30, font.width(l) + 16) + 3;
                }
                yield w - 3;
            }
            default -> 156;
        };
    }

    private void loadFromConfig() {
        values.clear();
        Map<String, Object> snap = StoryWeaverConfig.snapshot();
        for (Map.Entry<String, Object> e : snap.entrySet()) {
            Object v = e.getValue();
            if (v instanceof List<?> li) {
                if (e.getKey().equals("settings.channels")) {
                    values.put(e.getKey(), new ArrayList<Object>(li));
                } else {
                    StringBuilder sb = new StringBuilder();
                    for (Object o : li) {
                        if (sb.length() > 0) sb.append(", ");
                        sb.append(String.valueOf(o));
                    }
                    values.put(e.getKey(), sb.toString());
                }
            } else if (v instanceof Number) {
                values.put(e.getKey(), String.valueOf(v));
            } else {
                values.put(e.getKey(), v);
            }
        }
        values.put(KEY_HOST, StoryWeaverConfig.BRIDGE_HOST.get());
        values.put(KEY_PORT, String.valueOf(StoryWeaverConfig.BRIDGE_PORT.get()));
        values.put(KEY_TOKEN, StoryWeaverConfig.BRIDGE_TOKEN.get());
    }

    @Override
    protected void init() {
        applyLayout();
        rebuild();
    }

    private void applyLayout() {
        pad = Math.max(8, Math.min(14, width / 34));
        headerH = 44;
        sideW = 92;
        contentX = pad + sideW + 8;
        contentRight = width - pad;
        contentY = pad + headerH;
        contentBottom = height - pad;
        btnY = contentBottom - 8 - 18;
        saveX = contentRight - 12 - 92;
        closeX = saveX - 7 - 48;
        rowsTop = contentY + 54;
        rowsBottom = btnY - 6;
    }

    private void rebuild() {
        clearWidgets();
        labels.clear();
        editRects.clear();
        editBoxes.clear();

        boolean many = TAB_TITLES.length > 7;
        int tabH = many ? 19 : 22;
        int tabStep = many ? 20 : 26;
        for (int i = 0; i < TAB_TITLES.length; i++) {
            final int ti = i;
            addRenderableWidget(new Tile(pad + 5, contentY + (many ? 4 : 5) + i * tabStep, sideW - 10, tabH,
                    TAB_TITLES[i], TAB_SUBS[i], false, tab == i, true,
                    () -> { tab = ti; scrollRow = 0; status = ""; rebuild(); }));
        }

        List<Row> rows = rowsFor(tab);
        int visible = visibleRows();
        int maxScroll = Math.max(0, rows.size() - visible);
        if (scrollRow > maxScroll) scrollRow = maxScroll;
        if (scrollRow < 0) scrollRow = 0;
        int xr = contentRight - 12;

        for (int idx = scrollRow; idx < rows.size() && idx < scrollRow + visible; idx++) {
            Row r = rows.get(idx);
            int y = rowsTop + (idx - scrollRow) * ROW_H;
            int wy = y + (ROW_H - 18) / 2;
            labels.add(r.label);
            if (r.kind == K_BOOL) {
                addRenderableWidget(toggle(xr - 64, wy, 64, Boolean.TRUE.equals(values.get(r.key)), () -> {
                    values.put(r.key, !Boolean.TRUE.equals(values.get(r.key)));
                    rebuild();
                }));
            } else if (r.kind == K_CYCLE) {
                String cur = String.valueOf(values.get(r.key));
                String curLabel = cur;
                for (int k = 0; k < r.opts.length; k++) {
                    if (r.opts[k].equals(cur)) curLabel = r.optLabels[k];
                }
                addRenderableWidget(new Tile(xr - 118, wy, 118, 18, curLabel, null, false, false, false, () -> {
                    int at = 0;
                    for (int k = 0; k < r.opts.length; k++) if (r.opts[k].equals(String.valueOf(values.get(r.key)))) at = k;
                    values.put(r.key, r.opts[(at + 1) % r.opts.length]);
                    rebuild();
                }));
            } else if (r.kind == K_MULTI) {
                List<?> cur = values.get(r.key) instanceof List<?> li ? li : List.of();
                int right = xr;
                List<int[]> btn = new ArrayList<>();
                for (int k = r.optLabels.length - 1; k >= 0; k--) {
                    int w = Math.max(30, font.width(r.optLabels[k]) + 16);
                    right -= w;
                    btn.add(0, new int[]{right, w});
                    right -= 3;
                }
                for (int k = 0; k < r.opts.length; k++) {
                    final String opt = r.opts[k];
                    addRenderableWidget(new Tile(btn.get(k)[0], wy, btn.get(k)[1], 18, r.optLabels[k], null, false,
                            cur.contains(opt), false, () -> {
                                List<Object> next = new ArrayList<>();
                                if (values.get(r.key) instanceof List<?> li) next.addAll(li);
                                if (next.contains(opt)) next.remove(opt); else next.add(opt);
                                values.put(r.key, next);
                                rebuild();
                            }));
                }
            } else if (r.kind == K_INT) {
                int w = 64;
                EditBox box = editBox(xr - w, wy + 1, w, 6, String.valueOf(values.get(r.key)));
                box.setFilter(s -> s.isEmpty() || s.chars().allMatch(c -> c >= '0' && c <= '9'));
                box.setResponder(v -> values.put(r.key, v));
                addRenderableWidget(box);
                editRects.add(new int[]{xr - w - 4, wy, w + 8, 18});
                editBoxes.add(box);
            } else if (r.kind == K_SECRET) {
                int w = 100;
                EditBox box = editBox(xr - 36 - w, wy + 1, w, 128, String.valueOf(values.get(r.key)));
                box.setFormatter((s, pos) -> Component.literal(tokenVisible ? s : "*".repeat(s.length())).getVisualOrderText());
                box.setResponder(v -> values.put(r.key, v));
                addRenderableWidget(box);
                editRects.add(new int[]{xr - 36 - w - 4, wy, w + 8, 18});
                editBoxes.add(box);
                addRenderableWidget(new Tile(xr - 32, wy, 32, 18, tokenVisible ? "隐藏" : "显示", null, false, false, false,
                        () -> { tokenVisible = !tokenVisible; rebuild(); }));
            } else {
                int w = 152;
                EditBox box = editBox(xr - w, wy + 1, w, r.maxLen, String.valueOf(values.get(r.key)));
                box.setResponder(v -> values.put(r.key, v));
                addRenderableWidget(box);
                editRects.add(new int[]{xr - w - 4, wy, w + 8, 18});
                editBoxes.add(box);
            }
        }

        addRenderableWidget(new Tile(saveX, btnY, 92, 18, "保存并生效", null, true, false, false, this::savePressed));
        addRenderableWidget(new Tile(closeX, btnY, 48, 18, "关闭", null, false, false, false, this::onClose));
        if (tab == 7) {
            StoryWeaverHost h = StoryWeaverHost.active();
            boolean running = h != null && h.isRunning();
            int bw = Math.max(60, Math.min(96, closeX - 8 - (contentX + 4)));
            addRenderableWidget(new Tile(contentX + 4, btnY, bw, 18,
                    running ? "打开宿主设置页" : "启动导演宿主", null, false, false, false, () -> {
                        try {
                            StoryWeaverMod.startHostAndOpen();
                            status = "正在打开导演宿主设置页…";
                            statusColor = C_OK;
                        } catch (Exception ex) {
                            fail("导演宿主启动失败：" + ex.getMessage());
                        }
                        rebuild();
                    }));
        }
    }

    private EditBox editBox(int x, int y, int w, int maxLen, String value) {
        String safe = value == null ? "" : value;
        EditBox box = new EditBox(this.font, x, y, w, 16, Component.literal(safe));
        box.setBordered(false);
        box.setMaxLength(maxLen);
        box.setTextColor(0xFFE8DCC0);
        box.setTextColorUneditable(0xFF9C8B74);
        box.setValue(safe);
        return box;
    }

    private Tile toggle(int x, int y, int w, boolean on, Runnable after) {
        Tile t = new Tile(x, y, w, 18, on ? "开" : "关", null, on, false, false, null);
        t.action = () -> {
            after.run();
        };
        return t;
    }

    private static List<String> splitList(String raw) {
        List<String> out = new ArrayList<>();
        for (String part : (raw == null ? "" : raw).split("[,，;；\\s]+")) {
            String n = part.trim();
            if (!n.isEmpty() && !out.contains(n)) out.add(n);
        }
        return out;
    }

    private void savePressed() {
        String h = String.valueOf(values.get(KEY_HOST) == null ? "" : values.get(KEY_HOST)).trim();
        String p = String.valueOf(values.get(KEY_PORT) == null ? "" : values.get(KEY_PORT)).trim();
        String tk = String.valueOf(values.get(KEY_TOKEN) == null ? "" : values.get(KEY_TOKEN)).trim();
        if (!(h.equals("127.0.0.1") || h.equals("localhost") || h.equals("::1"))) {
            fail("游戏桥接地址需为本机回环地址（127.0.0.1 / localhost / ::1）");
            return;
        }
        int portNum;
        try {
            portNum = Integer.parseInt(p);
        } catch (NumberFormatException e) {
            fail("桥接端口需为 1024-65535 的整数");
            return;
        }
        if (portNum < 1024 || portNum > 65535) {
            fail("桥接端口需为 1024-65535 的整数");
            return;
        }
        if (tk.isEmpty()) {
            fail("访问令牌不能为空");
            return;
        }

        // convert raw row values to typed patches
        Map<String, Object> patch = new LinkedHashMap<>();
        Map<String, String> labelByKey = new LinkedHashMap<>();
        for (int t = 0; t < TAB_TITLES.length; t++) {
            for (Row r : rowsFor(t)) {
                labelByKey.put(r.key, r.label);
                if (r.key.startsWith("__")) continue;
                Object raw = values.get(r.key);
                switch (r.kind) {
                    case K_BOOL -> patch.put(r.key, Boolean.TRUE.equals(raw));
                    case K_CYCLE, K_TEXT -> patch.put(r.key, String.valueOf(raw == null ? "" : raw).trim());
                    case K_SECRET -> patch.put(r.key, String.valueOf(raw == null ? "" : raw).trim());
                    case K_INT -> {
                        String s = String.valueOf(raw == null ? "" : raw).trim();
                        try {
                            patch.put(r.key, Integer.parseInt(s));
                        } catch (NumberFormatException e) {
                            fail("「" + r.label + "」需填 " + r.min + "-" + r.max + " 的整数");
                            return;
                        }
                    }
                    case K_LIST -> patch.put(r.key, splitList(String.valueOf(raw == null ? "" : raw)));
                    case K_MULTI -> {
                        List<String> li = new ArrayList<>();
                        if (values.get(r.key) instanceof List<?> cur) {
                            for (Object o : cur) li.add(String.valueOf(o));
                        }
                        patch.put(r.key, li);
                    }
                    default -> { }
                }
            }
        }

        // Removing entries from the command blacklist requires an explicit second click.
        List<String> proposedBlack = new ArrayList<>();
        if (patch.get("commands.blacklist") instanceof List<?> pl) {
            for (Object o : pl) proposedBlack.add(String.valueOf(o));
        }
        List<String> currentBlack = CommandPolicy.normalizeList(StoryWeaverConfig.commandBlacklist());
        List<String> removedBlack = new ArrayList<>();
        for (String c : currentBlack) {
            if (!proposedBlack.contains(c)) removedBlack.add(c);
        }
        if (!removedBlack.isEmpty()) {
            if (!removedBlack.equals(pendingBlacklistRemoval)) {
                pendingBlacklistRemoval = new ArrayList<>(removedBlack);
                fail("将从指令黑名单移除「" + String.join("、", removedBlack) + "」；再点一次「保存并生效」确认");
                return;
            }
        } else {
            pendingBlacklistRemoval = new ArrayList<>();
        }

        Map<String, Object> before = StoryWeaverConfig.snapshot();
        for (Map.Entry<String, Object> e : patch.entrySet()) {
            try {
                StoryWeaverConfig.applySetting(e.getKey(), e.getValue());
            } catch (IllegalArgumentException ex) {
                // restore already-applied values in memory (nothing saved yet)
                for (Map.Entry<String, Object> b : before.entrySet()) {
                    try {
                        StoryWeaverConfig.applySetting(b.getKey(), b.getValue());
                    } catch (IllegalArgumentException ignored) {
                    }
                }
                String label = labelByKey.getOrDefault(e.getKey(), e.getKey());
                fail("「" + label + "」没有保存：" + ex.getMessage());
                return;
            }
        }
        StoryWeaverConfig.BRIDGE_HOST.set(h);
        StoryWeaverConfig.BRIDGE_PORT.set(portNum);
        StoryWeaverConfig.BRIDGE_TOKEN.set(tk);
        StoryWeaverConfig.SPEC.save();
        loadFromConfig();
        pendingBlacklistRemoval = new ArrayList<>();
        status = "已保存并生效";
        statusColor = C_OK;
    }

    private void fail(String msg) {
        status = msg;
        statusColor = C_ERR;
    }

    @Override
    public boolean keyPressed(int keyCode, int scanCode, int modifiers) {
        if (keyCode == GLFW.GLFW_KEY_F9) {
            this.onClose();
            return true;
        }
        return super.keyPressed(keyCode, scanCode, modifiers);
    }

    @Override
    public boolean mouseScrolled(double mouseX, double mouseY, double delta) {
        List<Row> rows = rowsFor(tab);
        int maxScroll = Math.max(0, rows.size() - visibleRows());
        if (maxScroll > 0 && delta != 0) {
            int step = (int) Math.max(1, Math.min(3, Math.abs(delta)));
            int next = Math.max(0, Math.min(maxScroll, scrollRow + (delta < 0 ? step : -step)));
            if (next != scrollRow) {
                scrollRow = next;
                rebuild();
                return true;
            }
        }
        return super.mouseScrolled(mouseX, mouseY, delta);
    }

    @Override
    public boolean isPauseScreen() {
        return false;
    }

    @Override
    public void render(GuiGraphics g, int mouseX, int mouseY, float partialTick) {
        drawBackground(g);
        super.render(g, mouseX, mouseY, partialTick);
    }

    private List<String> hintLines() {
        List<String> lines = new ArrayList<>();
        lines.add(TAB_HINTS[tab]);
        String more = TAB_MORE[tab];
        if (tab == 7) {
            boolean up = StoryWeaverMod.bridge() != null;
            lines.add("宿主：" + StoryWeaverMod.hostStatusText() + " · 桥接："
                    + (up ? StoryWeaverConfig.BRIDGE_HOST.get() + ":" + StoryWeaverConfig.BRIDGE_PORT.get() : "未启动"));
        } else if (!more.isEmpty()) {
            lines.add(more);
        }
        return lines;
    }

    private void drawBackground(GuiGraphics g) {
        drawStoneTiles(g);
        g.fill(0, 0, width, height, 0x4D100D0B);
        for (int i = 0; i < 4; i++) {
            int w = width / 12 * (4 - i);
            int a = 0x12 + i * 0x10;
            g.fill(0, 0, w, height, a << 24);
            g.fill(width - w, 0, width, height, a << 24);
        }
        g.fillGradient(0, 0, width, Math.max(28, height / 6), 0xA0000000, 0x00000000);
        g.fillGradient(0, height - Math.max(28, height / 6), width, height, 0x00000000, 0xB0000000);

        drawHeader(g);

        g.fill(pad, contentY, pad + sideW, contentBottom, 0xB014110F);
        frame(g, pad, contentY, pad + sideW, contentBottom, C_GOLD_DIM);
        g.fill(pad + 1, contentY + 1, pad + sideW - 1, contentY + 2, 0x33E8C877);

        g.fill(contentX, contentY, contentRight, contentBottom, 0xBC14110F);
        frame(g, contentX, contentY, contentRight, contentBottom, C_GOLD_DIM);
        g.fill(contentX + 1, contentY + 1, contentRight - 1, contentY + 2, 0x33E8C877);
        diamond(g, contentX, contentY, C_GOLD);
        diamond(g, contentRight - 1, contentY, C_GOLD);
        diamond(g, contentX, contentBottom - 1, C_GOLD);
        diamond(g, contentRight - 1, contentBottom - 1, C_GOLD);

        String title = TAB_TITLES[tab] + "  ·  " + TAB_SUBS[tab];
        g.drawString(font, title, contentX + 16, contentY + 9, C_GOLD, false);
        g.fill(contentX + 16, contentY + 23, contentRight - 16, contentY + 24, 0xFF8A6A2E);
        g.fill(contentX + 16, contentY + 24, contentRight - 16, contentY + 25, 0x383A2E1F);
        diamond(g, contentRight - 16, contentY + 23, C_GOLD);

        if (!status.isEmpty()) {
            int sw = font.width(status);
            g.drawString(font, status, contentRight - 18 - sw, contentY + 9, statusColor, false);
        }
        List<String> hints = hintLines();
        for (int i = 0; i < hints.size() && i < 2; i++) {
            g.drawString(font, ellipsize(hints.get(i), contentRight - contentX - 32), contentX + 16, contentY + 30 + i * 10, C_MUTED, false);
        }

        List<Row> rows = rowsFor(tab);
        int visible = visibleRows();
        int xr = contentRight - 12;

        // rows area (clipped)
        g.enableScissor(contentX + 2, rowsTop, contentRight - 2, rowsBottom);
        int editAt = 0;
        for (int idx = scrollRow; idx < rows.size() && idx < scrollRow + visible; idx++) {
            Row r = rows.get(idx);
            int y = rowsTop + (idx - scrollRow) * ROW_H;
            int cy = y + 6;
            diamond(g, contentX + 12, cy + 4, 0xFF8A6A2E);
            int ctrlLeft = xr - controlWidth(r);
            int maxLabel = Math.max(20, ctrlLeft - 8 - (contentX + 20));
            g.drawString(font, ellipsize(r.label, maxLabel), contentX + 20, cy, C_TEXT, false);
            if (r.kind == K_INT || r.kind == K_TEXT || r.kind == K_LIST || r.kind == K_SECRET) {
                if (editAt < editRects.size()) {
                    int[] rr = editRects.get(editAt);
                    boolean focused = editAt < editBoxes.size() && editBoxes.get(editAt).isFocused();
                    g.fill(rr[0], rr[1], rr[0] + rr[2], rr[1] + rr[3], 0xD00F0C0A);
                    frame(g, rr[0], rr[1], rr[0] + rr[2], rr[1] + rr[3], focused ? C_GOLD : C_GOLD_DIM);
                    g.fill(rr[0] + 1, rr[1] + rr[3] - 2, rr[0] + rr[2] - 1, rr[1] + rr[3] - 1, focused ? C_GOLD_HI : 0xFF4A3A26);
                }
                editAt++;
            }
        }
        g.disableScissor();

        // scrollbar
        if (rows.size() > visible) {
            int trackX = contentRight - 8;
            int trackTop = rowsTop + 2;
            int trackH = Math.max(10, rowsBottom - rowsTop - 4);
            g.fill(trackX, trackTop, trackX + 3, trackTop + trackH, 0x55E8C877);
            int thumbH = Math.max(12, trackH * visible / rows.size());
            int maxScroll = Math.max(1, rows.size() - visible);
            int thumbY = trackTop + (trackH - thumbH) * scrollRow / maxScroll;
            g.fill(trackX, thumbY, trackX + 3, thumbY + thumbH, C_GOLD);
            String more = "滚轮查看更多";
            g.drawString(font, more, contentX + 16, btnY + 5, C_MUTED, false);
        }
    }

    private String ellipsize(String s, int maxW) {
        if (font.width(s) <= maxW) return s;
        String cut = font.plainSubstrByWidth(s, Math.max(0, maxW - font.width("…")));
        return cut + "…";
    }

    private void drawHeader(GuiGraphics g) {
        g.fill(0, 0, width, headerH, 0xDA120F0D);
        int ax = width / 2, archH = headerH - 14;
        for (int d = 0; d < archH; d++) {
            int half = (archH - d) * 3 / 2;
            int yy = headerH - 6 - d;
            if (half > 1) {
                g.fill(ax - half, yy, ax - half + 1, yy + 1, 0x2AE8C877);
                g.fill(ax + half, yy, ax + half + 1, yy + 1, 0x2AE8C877);
            }
        }
        g.fill(0, headerH - 3, width, headerH - 2, 0xFF7A5C28);
        g.fill(0, headerH - 2, width, headerH - 1, 0xFFB58B45);
        g.fill(0, headerH - 1, width, headerH, 0xFF0E0C0A);
        diamond(g, pad + 8, headerH / 2 - 1, C_GOLD);
        diamond(g, pad + 8, headerH / 2 - 1, C_BLOOD);
        drawScaled(g, "STORYWEAVER", pad + 18, 9, 2f, 0xFFF0D48A);
        drawScaled(g, PRODUCT + " · 配置", pad + 19, 29, 1.0f, C_MUTED);
        String hint = "F9 / ESC 关闭";
        drawScaled(g, hint, width - pad - 10 - font.width(hint) * 0.75f, 11, 0.75f, C_MUTED);
    }

    private void drawStoneTiles(GuiGraphics g) {
        for (int y = 0; y < height; y += 64) {
            for (int x = 0; x < width; x += 64) {
                g.blit(TEX, x, y, 64, 64, 64, 64);
            }
        }
    }

    private static void frame(GuiGraphics g, int x1, int y1, int x2, int y2, int color) {
        g.fill(x1, y1, x2, y1 + 1, color);
        g.fill(x1, y2 - 1, x2, y2, color);
        g.fill(x1, y1, x1 + 1, y2, color);
        g.fill(x2 - 1, y1, x2, y2, color);
    }

    private static void diamond(GuiGraphics g, int cx, int cy, int color) {
        g.fill(cx, cy - 2, cx + 1, cy + 3, color);
        g.fill(cx - 1, cy - 1, cx + 2, cy + 2, color);
        g.fill(cx - 2, cy, cx + 3, cy + 1, color);
    }

    private void drawScaled(GuiGraphics g, String text, float x, float y, float scale, int color) {
        g.pose().pushPose();
        g.pose().translate(x, y, 0f);
        g.pose().scale(scale, scale, 1f);
        g.drawString(font, text, 0, 0, color, false);
        g.pose().popPose();
    }

    /** Flat tile / toggle / tab widget. */
    private final class Tile extends AbstractWidget {
        private final Component label;
        private final String sub;
        private boolean primary;
        private final boolean selected;
        private final boolean tabStyle;
        Runnable action;

        Tile(int x, int y, int w, int h, String label, String sub, boolean primary, boolean selected, boolean tabStyle, Runnable action) {
            super(x, y, w, h, Component.literal(label));
            this.label = Component.literal(label);
            this.sub = sub;
            this.primary = primary;
            this.selected = selected;
            this.tabStyle = tabStyle;
            this.action = action;
        }

        @Override
        protected void renderWidget(GuiGraphics g, int mouseX, int mouseY, float partialTick) {
            boolean hot = isHoveredOrFocused();
            boolean gold = primary || selected;
            int x1 = getX(), y1 = getY(), x2 = getX() + width, y2 = getY() + height;
            if (tabStyle) {
                if (selected) {
                    g.fill(x1, y1, x2, y2, 0xFFB98F45);
                    g.fill(x1 + 3, y1 + 5, x1 + 6, y2 - 5, C_BLOOD);
                } else {
                    g.fill(x1, y1, x2, y2, hot ? 0xE626211D : 0xD91C1815);
                }
                int b = selected ? C_GOLD_HI : (hot ? C_GOLD : 0xFF5C472D);
                frame(g, x1, y1, x2, y2, b);
                g.drawString(font, label, x1 + 11, y1 + 4, selected ? C_DARK : C_TEXT, false);
                StoryWeaverConfigScreen.this.drawScaled(g, sub, x1 + 11, y1 + 13, 0.62f, selected ? 0xCC2A1F12 : C_MUTED);
            } else {
                if (gold) {
                    g.fill(x1, y1, x2, y2, hot ? 0xFFFFD98C : 0xFFB98F45);
                } else {
                    g.fill(x1, y1, x2, y2, hot ? 0xF02A2420 : 0xF01C1815);
                }
                int b = gold ? C_GOLD_HI : (hot ? C_GOLD : C_GOLD_DIM);
                frame(g, x1, y1, x2, y2, b);
                int tc = gold ? C_DARK : C_TEXT;
                String text = label.getString();
                if (font.width(text) > width - 6) {
                    text = font.plainSubstrByWidth(text, width - 10) + "…";
                }
                int tw = font.width(text);
                g.drawString(font, text, x1 + (width - tw) / 2, y1 + (height - 8) / 2, tc, false);
            }
        }

        @Override
        public void onClick(double mouseX, double mouseY) {
            if (action != null) {
                action.run();
            }
        }

        @Override
        protected void updateWidgetNarration(NarrationElementOutput output) {
        }
    }
}
