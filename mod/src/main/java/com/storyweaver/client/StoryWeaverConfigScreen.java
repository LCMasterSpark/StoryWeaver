package com.storyweaver.client;

import com.storyweaver.StoryWeaverConfig;
import com.storyweaver.StoryWeaverMod;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.components.EditBox;
import net.minecraft.client.gui.narration.NarrationElementOutput;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.MinecraftServer;
import org.lwjgl.glfw.GLFW;

import java.util.ArrayList;
import java.util.List;

/**
 * StoryWeaver config page, opened with the F9 hotkey (YSM/TaCZ style; no Mods-menu entry).
 * Gothic-medieval stone + Metro tiles: dark stone-brick backdrop, gold rules, pointed-arch motif,
 * flat tiles with a gold primary action. Edits apply immediately through ForgeConfigSpec (memory + TOML).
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

    private static final String[] TAB_TITLES = {"常规", "对话", "事件", "节奏", "高级", "关于"};
    private static final String[] TAB_SUBS = {"GENERAL", "DIALOGUE", "EVENTS", "RHYTHM", "ADVANCED", "ABOUT"};

    // layout (computed in init)
    private int pad, headerH, sideW, contentX, contentRight, contentY, contentBottom, contentW;
    private int rowY0, rowH, rowBottom, btnY, saveX, closeX;

    private final List<Integer> rowYs = new ArrayList<>(); // control-row top y (widgets are 18 high)
    private final List<String> labels = new ArrayList<>();
    private final List<int[]> editRects = new ArrayList<>(); // {x, y, w, h}
    private final List<EditBox> editBoxes = new ArrayList<>();
    private List<String> notes = List.of();

    private int tab = 0;

    // edited state
    private boolean narration, chatCh, titleCh;
    private String language = "zh_cn", host = "127.0.0.1", port = "25585", token = "";
    private String cooldown = "0", maxPerMinute = "0", triggerPrefix = "!";
    private String responseMode = "prefix", ignoredPlayers = "ClaudeBot", ftbWrite = "ai_only";
    private boolean evJoin = true, evLeave = true, evDeath = true, evAdv = true, evChat = true, evMsg = true, evQuest = true;
    private boolean tokenVisible = false;
    private String status = "";
    private int statusColor = C_MUTED;

    public StoryWeaverConfigScreen() {
        super(Component.literal("StoryWeaver 配置"));
        loadFromConfig();
    }

    private void loadFromConfig() {
        narration = StoryWeaverConfig.NARRATION.get();
        List<String> ch = new ArrayList<>(StoryWeaverConfig.CHANNELS.get());
        chatCh = ch.contains("chat");
        titleCh = ch.contains("title");
        language = StoryWeaverConfig.LANGUAGE.get();
        host = StoryWeaverConfig.BRIDGE_HOST.get();
        port = String.valueOf(StoryWeaverConfig.BRIDGE_PORT.get());
        token = StoryWeaverConfig.BRIDGE_TOKEN.get();
        cooldown = String.valueOf(StoryWeaverConfig.narrationCooldownSeconds());
        maxPerMinute = String.valueOf(StoryWeaverConfig.narrationMaxPerMinute());
        triggerPrefix = StoryWeaverConfig.triggerPrefix();
        responseMode = StoryWeaverConfig.chatResponseMode();
        ignoredPlayers = String.join(", ", StoryWeaverConfig.chatIgnoredPlayers());
        ftbWrite = StoryWeaverConfig.ftbWritePermission();
        evJoin = StoryWeaverConfig.eventEnabled("player_join");
        evLeave = StoryWeaverConfig.eventEnabled("player_leave");
        evDeath = StoryWeaverConfig.eventEnabled("player_death");
        evAdv = StoryWeaverConfig.eventEnabled("advancement");
        evChat = StoryWeaverConfig.eventEnabled("chat");
        evMsg = StoryWeaverConfig.eventEnabled("player_message");
        evQuest = StoryWeaverConfig.eventEnabled("quest_completed");
    }

    private int rowCount() {
        return switch (tab) {
            case 0 -> 4; // general
            case 1 -> 3; // dialogue
            case 2 -> 5; // events
            case 3 -> 2; // rhythm
            case 4 -> 3; // advanced
            default -> 0; // about
        };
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
        contentW = contentRight - contentX;
        int rc = rowCount();
        rowY0 = contentY + 50;
        rowBottom = contentBottom - 40;
        int n = Math.max(1, rc);
        rowH = Math.min(26, Math.max(17, (rowBottom - rowY0) / n));
        btnY = contentBottom - 8 - 18;
        saveX = contentRight - 14 - 92;
        closeX = saveX - 7 - 48;
    }

    private int rowControlY(int i) {
        return rowY0 + i * rowH + Math.max(0, (rowH - 18) / 2);
    }

    private void rebuild() {
        clearWidgets();
        rowYs.clear();
        labels.clear();
        editRects.clear();
        editBoxes.clear();

        // sidebar tiles
        for (int i = 0; i < TAB_TITLES.length; i++) {
            final int ti = i;
            addRenderableWidget(new Tile(pad + 5, contentY + 8 + i * 28, sideW - 10, 24,
                    TAB_TITLES[i], TAB_SUBS[i], false, tab == i, true,
                    () -> { tab = ti; status = ""; applyLayout(); rebuild(); }));
        }

        int xr = contentRight - 14;
        if (rowCount() > 0) {
            for (int i = 0; i < rowCount(); i++) {
                rowYs.add(rowControlY(i));
            }
        }

        if (tab == 0) {
            labels.addAll(List.of("播报总开关", "聊天栏播报 · say", "标题播报 · title", "播报语言"));
            notes = List.of("保存会写回 config/storyweaver-common.toml，并立即生效。",
                    "频道关闭会拦截 AI 播报；事件开关在「事件」页。");
            addRenderableWidget(toggle(xr - 64, rowYs.get(0), 64, narration, () -> narration = !narration));
            addRenderableWidget(toggle(xr - 64, rowYs.get(1), 64, chatCh, () -> chatCh = !chatCh));
            addRenderableWidget(toggle(xr - 64, rowYs.get(2), 64, titleCh, () -> titleCh = !titleCh));
            int y = rowYs.get(3);
            addRenderableWidget(new Tile(xr - 52 - 3 - 34, y, 34, 18, "中文", null, false,
                    language.equals("zh_cn"), false, () -> { language = "zh_cn"; rebuild(); }));
            addRenderableWidget(new Tile(xr - 52, y, 52, 18, "English", null, false,
                    language.equals("en_us"), false, () -> { language = "en_us"; rebuild(); }));
            addSaveClose();
        } else if (tab == 1) {
            labels.addAll(List.of("聊天响应模式", "聊天触发前缀 · 1–4 字符", "忽略玩家 · 逗号分隔"));
            notes = List.of("全部：每条聊天；仅前缀：前缀开头；关闭：不响应。",
                    "忽略名单中的玩家聊天不入事件；保存即生效。");
            int y0 = rowYs.get(0);
            addRenderableWidget(new Tile(xr - 3 - 44 - 3 - 44 - 3 - 34, y0, 34, 18, "全部", null, false,
                    responseMode.equals("all"), false, () -> { responseMode = "all"; rebuild(); }));
            addRenderableWidget(new Tile(xr - 3 - 44 - 3 - 44, y0, 44, 18, "仅前缀", null, false,
                    responseMode.equals("prefix"), false, () -> { responseMode = "prefix"; rebuild(); }));
            addRenderableWidget(new Tile(xr - 44, y0, 44, 18, "关闭", null, false,
                    responseMode.equals("off"), false, () -> { responseMode = "off"; rebuild(); }));

            int y1 = rowControlY(1);
            EditBox pb = editBox(xr - 70, y1 + 1, 70, 4, triggerPrefix);
            pb.setResponder(v -> triggerPrefix = v);
            addRenderableWidget(pb);
            editRects.add(new int[]{xr - 70 - 4, y1, 70 + 8, 18});
            editBoxes.add(pb);

            int y2 = rowControlY(2);
            EditBox ib = editBox(xr - 150, y2 + 1, 150, 128, ignoredPlayers);
            ib.setResponder(v -> ignoredPlayers = v);
            addRenderableWidget(ib);
            editRects.add(new int[]{xr - 150 - 4, y2, 150 + 8, 18});
            editBoxes.add(ib);
            addSaveClose();
        } else if (tab == 2) {
            notes = List.of("关闭后该类型不再记录到 /events，也不再触发唤醒。",
                    "FTB 写入权限：覆盖已有原章节仍需 overwrite=true。");
            int tw = 48;
            int xl = contentX + 104;
            int xrcol = contentX + 248;
            addRenderableWidget(eventToggle(xl, rowYs.get(0), tw, evJoin, () -> evJoin = !evJoin));
            addRenderableWidget(eventToggle(xrcol, rowYs.get(0), tw, evLeave, () -> evLeave = !evLeave));
            addRenderableWidget(eventToggle(xl, rowYs.get(1), tw, evDeath, () -> evDeath = !evDeath));
            addRenderableWidget(eventToggle(xrcol, rowYs.get(1), tw, evAdv, () -> evAdv = !evAdv));
            addRenderableWidget(eventToggle(xl, rowYs.get(2), tw, evChat, () -> evChat = !evChat));
            addRenderableWidget(eventToggle(xrcol, rowYs.get(2), tw, evMsg, () -> evMsg = !evMsg));
            addRenderableWidget(eventToggle(xl, rowYs.get(3), tw, evQuest, () -> evQuest = !evQuest));
            int y4 = rowYs.get(4);
            addRenderableWidget(new Tile(xr - 3 - 40 - 3 - 44 - 3 - 32, y4, 32, 18, "关闭", null, false,
                    ftbWrite.equals("off"), false, () -> { ftbWrite = "off"; rebuild(); }));
            addRenderableWidget(new Tile(xr - 3 - 40 - 3 - 44, y4, 44, 18, "仅 AI", null, false,
                    ftbWrite.equals("ai_only"), false, () -> { ftbWrite = "ai_only"; rebuild(); }));
            addRenderableWidget(new Tile(xr - 40, y4, 40, 18, "全部", null, false,
                    ftbWrite.equals("all"), false, () -> { ftbWrite = "all"; rebuild(); }));
            addSaveClose();
        } else if (tab == 3) {
            labels.addAll(List.of("播报最小间隔 · 秒（0=关）", "每分钟播报上限（0=关）"));
            notes = List.of("say / title 共享频率限制；超限返回 narration rate limited。",
                    "聊天前缀、响应模式和事件开关在「对话」「事件」页。");

            int y0 = rowControlY(0);
            EditBox cb = editBox(xr - 70, y0 + 1, 70, 4, cooldown);
            cb.setFilter(s -> s.isEmpty() || s.chars().allMatch(c -> c >= '0' && c <= '9'));
            cb.setResponder(v -> cooldown = v);
            addRenderableWidget(cb);
            editRects.add(new int[]{xr - 70 - 4, y0, 70 + 8, 18});
            editBoxes.add(cb);

            int y1 = rowControlY(1);
            EditBox mb = editBox(xr - 70, y1 + 1, 70, 6, maxPerMinute);
            mb.setFilter(s -> s.isEmpty() || s.chars().allMatch(c -> c >= '0' && c <= '9'));
            mb.setResponder(v -> maxPerMinute = v);
            addRenderableWidget(mb);
            editRects.add(new int[]{xr - 70 - 4, y1, 70 + 8, 18});
            editBoxes.add(mb);
            addSaveClose();
        } else if (tab == 4) {
            labels.addAll(List.of("桥接地址 · host", "桥接端口 · port", "访问令牌 · token"));
            notes = List.of("host 仅限回环地址，端口 1024–65535。",
                    "token 默认掩码显示，可点「显示」切换明文。");

            int y0 = rowControlY(0);
            EditBox hb = editBox(xr - 150, y0 + 1, 150, 64, host);
            hb.setResponder(v -> host = v.trim());
            addRenderableWidget(hb);
            editRects.add(new int[]{xr - 150 - 4, y0, 150 + 8, 18});
            editBoxes.add(hb);

            int y1 = rowControlY(1);
            EditBox pb = editBox(xr - 70, y1 + 1, 70, 5, port);
            pb.setFilter(s -> s.isEmpty() || s.chars().allMatch(c -> c >= '0' && c <= '9'));
            pb.setResponder(v -> port = v);
            addRenderableWidget(pb);
            editRects.add(new int[]{xr - 70 - 4, y1, 70 + 8, 18});
            editBoxes.add(pb);

            int y2 = rowControlY(2);
            EditBox tb = editBox(xr - 32 - 4 - 130, y2 + 1, 130, 128, token);
            tb.setFormatter((s, pos) -> Component.literal(tokenVisible ? s : "*".repeat(s.length())).getVisualOrderText());
            tb.setResponder(v -> token = v);
            addRenderableWidget(tb);
            editRects.add(new int[]{xr - 32 - 4 - 130 - 4, y2, 130 + 8, 18});
            editBoxes.add(tb);

            addRenderableWidget(new Tile(xr - 32, y2, 32, 18, tokenVisible ? "隐藏" : "显示", null, false, false, false,
                    () -> { tokenVisible = !tokenVisible; rebuild(); }));
            addSaveClose();
        } else {
            notes = List.of();
        }

        if (tab == 5) {
            addRenderableWidget(new Tile(saveX, btnY, 92, 18, "关闭", null, false, false, false, this::onClose));
        }
        host = host == null ? "" : host;
    }

    private Tile eventToggle(int x, int y, int w, boolean on, Runnable before) {
        return toggle(x, y, w, on, before);
    }

    private void addSaveClose() {
        addRenderableWidget(new Tile(saveX, btnY, 92, 18, "保存并生效", null, true, false, false, this::savePressed));
        addRenderableWidget(new Tile(closeX, btnY, 48, 18, "关闭", null, false, false, false, this::onClose));
    }

    private EditBox editBox(int x, int y, int w, int maxLen, String value) {
        EditBox box = new EditBox(this.font, x, y, w, 16, Component.literal(value));
        box.setBordered(false);
        box.setMaxLength(maxLen);
        box.setTextColor(0xFFE8DCC0);
        box.setTextColorUneditable(0xFF9C8B74);
        box.setValue(value == null ? "" : value);
        return box;
    }

    private Tile toggle(int x, int y, int w, boolean on, Runnable before) {
        Tile t = new Tile(x, y, w, 18, on ? "开" : "关", null, on, false, false, null);
        t.action = () -> {
            before.run();
            rebuild();
        };
        return t;
    }

    private void savePressed() {
        String h = host == null ? "" : host.trim();
        String p = port == null ? "" : port.trim();
        String tk = token == null ? "" : token.trim();
        if (!(h.equals("127.0.0.1") || h.equals("localhost") || h.equals("::1"))) {
            fail("host 需为回环地址");
            return;
        }
        int portNum;
        try {
            portNum = Integer.parseInt(p);
        } catch (NumberFormatException e) {
            fail("端口需为 1024-65535");
            return;
        }
        if (portNum < 1024 || portNum > 65535) {
            fail("端口需为 1024-65535");
            return;
        }
        if (tk.isEmpty()) {
            fail("token 不能为空");
            return;
        }
        int cooldownNum;
        try {
            cooldownNum = Integer.parseInt(cooldown == null ? "" : cooldown.trim());
        } catch (NumberFormatException e) {
            fail("播报最小间隔需为 0-3600 的整数");
            return;
        }
        if (cooldownNum < 0 || cooldownNum > 3600) {
            fail("播报最小间隔需为 0-3600 的整数");
            return;
        }
        int maxPerMinuteNum;
        try {
            maxPerMinuteNum = Integer.parseInt(maxPerMinute == null ? "" : maxPerMinute.trim());
        } catch (NumberFormatException e) {
            fail("每分钟上限需为 0-100000 的整数");
            return;
        }
        if (maxPerMinuteNum < 0 || maxPerMinuteNum > 100000) {
            fail("每分钟上限需为 0-100000 的整数");
            return;
        }
        String pre = triggerPrefix == null ? "" : triggerPrefix.trim();
        if (pre.isEmpty() || pre.length() > 4) {
            fail("聊天前缀需为 1–4 个字符");
            return;
        }
        List<String> ignored = new ArrayList<>();
        for (String part : (ignoredPlayers == null ? "" : ignoredPlayers).split("[,，;；\\s]+")) {
            String n = part.trim();
            if (n.isEmpty()) {
                continue;
            }
            if (n.length() > 16) {
                fail("忽略玩家名字需为 1–16 个字符");
                return;
            }
            if (!ignored.contains(n)) {
                ignored.add(n);
            }
        }
        if (ignored.size() > 16) {
            fail("忽略玩家最多 16 个");
            return;
        }
        if (!(responseMode.equals("all") || responseMode.equals("prefix") || responseMode.equals("off"))) {
            fail("响应模式非法");
            return;
        }
        if (!(ftbWrite.equals("off") || ftbWrite.equals("ai_only") || ftbWrite.equals("all"))) {
            fail("FTB 写入权限非法");
            return;
        }
        List<String> chs = new ArrayList<>();
        if (chatCh) chs.add("chat");
        if (titleCh) chs.add("title");
        StoryWeaverConfig.BRIDGE_HOST.set(h);
        StoryWeaverConfig.BRIDGE_PORT.set(portNum);
        StoryWeaverConfig.BRIDGE_TOKEN.set(tk);
        StoryWeaverConfig.NARRATION.set(narration);
        StoryWeaverConfig.COLLECT_CHAT.set(evChat);
        StoryWeaverConfig.LANGUAGE.set(language);
        StoryWeaverConfig.CHANNELS.set(chs);
        StoryWeaverConfig.NARRATION_COOLDOWN_SECONDS.set(cooldownNum);
        StoryWeaverConfig.NARRATION_MAX_PER_MINUTE.set(maxPerMinuteNum);
        StoryWeaverConfig.CHAT_TRIGGER_PREFIX.set(pre);
        StoryWeaverConfig.CHAT_RESPONSE_MODE.set(responseMode);
        StoryWeaverConfig.CHAT_IGNORED_PLAYERS.set(ignored);
        StoryWeaverConfig.EVENTS_PLAYER_JOIN.set(evJoin);
        StoryWeaverConfig.EVENTS_PLAYER_LEAVE.set(evLeave);
        StoryWeaverConfig.EVENTS_PLAYER_DEATH.set(evDeath);
        StoryWeaverConfig.EVENTS_ADVANCEMENT.set(evAdv);
        StoryWeaverConfig.EVENTS_PLAYER_MESSAGE.set(evMsg);
        StoryWeaverConfig.EVENTS_QUEST_COMPLETED.set(evQuest);
        StoryWeaverConfig.FTB_WRITE_PERMISSION.set(ftbWrite);
        StoryWeaverConfig.SPEC.save();
        token = tk;
        cooldown = String.valueOf(cooldownNum);
        maxPerMinute = String.valueOf(maxPerMinuteNum);
        triggerPrefix = pre;
        ignoredPlayers = String.join(", ", ignored);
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
    public boolean isPauseScreen() {
        return false;
    }

    @Override
    public void render(GuiGraphics g, int mouseX, int mouseY, float partialTick) {
        drawBackground(g);
        super.render(g, mouseX, mouseY, partialTick);
    }

    private void drawBackground(GuiGraphics g) {
        drawStoneTiles(g);
        g.fill(0, 0, width, height, 0x4D100D0B);
        // vignette: edges darker
        for (int i = 0; i < 4; i++) {
            int w = width / 12 * (4 - i);
            int a = 0x12 + i * 0x10;
            g.fill(0, 0, w, height, a << 24);
            g.fill(width - w, 0, width, height, a << 24);
        }
        g.fillGradient(0, 0, width, Math.max(28, height / 6), 0xA0000000, 0x00000000);
        g.fillGradient(0, height - Math.max(28, height / 6), width, height, 0x00000000, 0xB0000000);

        drawHeader(g);

        // sidebar panel
        g.fill(pad, contentY, pad + sideW, contentBottom, 0xB014110F);
        frame(g, pad, contentY, pad + sideW, contentBottom, C_GOLD_DIM);
        g.fill(pad + 1, contentY + 1, pad + sideW - 1, contentY + 2, 0x33E8C877);

        // content panel
        g.fill(contentX, contentY, contentRight, contentBottom, 0xBC14110F);
        frame(g, contentX, contentY, contentRight, contentBottom, C_GOLD_DIM);
        g.fill(contentX + 1, contentY + 1, contentRight - 1, contentY + 2, 0x33E8C877);
        diamond(g, contentX, contentY, C_GOLD);
        diamond(g, contentRight - 1, contentY, C_GOLD);
        diamond(g, contentX, contentBottom - 1, C_GOLD);
        diamond(g, contentRight - 1, contentBottom - 1, C_GOLD);

        // section title + rule
        String title = TAB_TITLES[tab] + "  ·  " + TAB_SUBS[tab];
        g.drawString(font, title, contentX + 16, contentY + 9, C_GOLD, false);
        g.fill(contentX + 16, contentY + 23, contentRight - 16, contentY + 24, 0xFF8A6A2E);
        g.fill(contentX + 16, contentY + 24, contentRight - 16, contentY + 25, 0x383A2E1F);
        diamond(g, contentRight - 16, contentY + 23, C_GOLD);

        if (tab != 5) {
            if (!status.isEmpty()) {
                int sw = font.width(status);
                g.drawString(font, status, contentRight - 18 - sw, contentY + 9, statusColor, true);
            }
            for (int i = 0; i < notes.size(); i++) {
                g.drawString(font, notes.get(i), contentX + 16, contentY + 30 + i * 10, C_MUTED, false);
            }
            // row labels + ticks
            if (tab == 2) {
                drawEventLabels(g);
            } else {
                for (int i = 0; i < rowYs.size(); i++) {
                    int cy = rowYs.get(i) + 5;
                    diamond(g, contentX + 12, cy + 4, 0xFF8A6A2E);
                    g.drawString(font, labels.get(i), contentX + 20, cy, C_TEXT, false);
                }
            }
            // edit-field frames (below EditBox text, which renders without border)
            for (int i = 0; i < editRects.size(); i++) {
                int[] r = editRects.get(i);
                boolean focused = i < editBoxes.size() && editBoxes.get(i).isFocused();
                g.fill(r[0], r[1], r[0] + r[2], r[1] + r[3], 0xD00F0C0A);
                frame(g, r[0], r[1], r[0] + r[2], r[1] + r[3], focused ? C_GOLD : C_GOLD_DIM);
                g.fill(r[0] + 1, r[1] + r[3] - 2, r[0] + r[2] - 1, r[1] + r[3] - 1, focused ? C_GOLD_HI : 0xFF4A3A26);
            }
        } else {
            drawAbout(g);
        }
    }

    private void drawEventLabels(GuiGraphics g) {
        String[] leftLabels = {"玩家加入", "玩家死亡", "聊天记录", "任务完成"};
        String[] rightLabels = {"玩家离开", "成就达成", "玩家对话", null};
        for (int r = 0; r < 4; r++) {
            int cy = rowYs.get(r) + 5;
            diamond(g, contentX + 12, cy + 4, 0xFF8A6A2E);
            g.drawString(font, leftLabels[r], contentX + 20, cy, C_TEXT, false);
            if (rightLabels[r] != null) {
                diamond(g, contentX + 156, cy + 4, 0xFF8A6A2E);
                g.drawString(font, rightLabels[r], contentX + 164, cy, C_TEXT, false);
            }
        }
        int cy = rowYs.get(4) + 5;
        diamond(g, contentX + 12, cy + 4, 0xFF8A6A2E);
        g.drawString(font, "FTB 写入权限", contentX + 20, cy, C_TEXT, false);
    }

    private void drawHeader(GuiGraphics g) {
        g.fill(0, 0, width, headerH, 0xDA120F0D);
        // pointed-arch motif (subtle) behind the header
        int ax = width / 2, archH = headerH - 14;
        for (int d = 0; d < archH; d++) {
            int half = (archH - d) * 3 / 2;
            int yy = headerH - 6 - d;
            if (half > 1) {
                g.fill(ax - half, yy, ax - half + 1, yy + 1, 0x2AE8C877);
                g.fill(ax + half, yy, ax + half + 1, yy + 1, 0x2AE8C877);
            }
        }
        // gold rule with dark underside (gothic double line)
        g.fill(0, headerH - 3, width, headerH - 2, 0xFF7A5C28);
        g.fill(0, headerH - 2, width, headerH - 1, 0xFFB58B45);
        g.fill(0, headerH - 1, width, headerH, 0xFF0E0C0A);
        // ornaments
        diamond(g, pad + 8, headerH / 2 - 1, C_GOLD);
        diamond(g, pad + 8, headerH / 2 - 1, C_BLOOD);
        drawScaled(g, "STORYWEAVER", pad + 18, 9, 2f, 0xFFF0D48A);
        drawScaled(g, "炉火协议 · FTB 剧情主持人配置", pad + 19, 29, 1.0f, C_MUTED);
        String hint = "F9 / ESC 关闭";
        drawScaled(g, hint, width - pad - 10 - font.width(hint) * 0.75f, 11, 0.75f, C_MUTED);
    }

    private void drawAbout(GuiGraphics g) {
        int x = contentX + 18, y = contentY + 27, step = 12;
        y = (drawLine(g, x, y, step, "STORYWEAVER " + StoryWeaverMod.VERSION + " · 炉火协议", C_GOLD));
        y = (drawLine(g, x, y, step, "AI 驱动的 FTB 剧情主持人：事件 → 唤醒 DSH → 剧情与任务。", C_TEXT));
        g.fill(x, y + 5, contentRight - 18, y + 6, C_RULE);
        y += step;
        boolean up = StoryWeaverMod.bridge() != null;
        y = drawLine(g, x, y, step, "桥接服务：" + (up ? "运行中  " + host + ":" + port : "未启动（进入世界后启动）"), up ? C_OK : C_ERR);
        MinecraftServer srv = Minecraft.getInstance().getSingleplayerServer();
        String ws = srv != null ? srv.getWorldData().getLevelName() : "—";
        String ps = srv != null ? String.valueOf(srv.getPlayerCount()) : "—";
        y = drawLine(g, x, y, step, "世界：" + ws + "   玩家在线：" + ps, C_TEXT);
        List<String> chs = new ArrayList<>();
        if (chatCh) chs.add("chat");
        if (titleCh) chs.add("title");
        y = drawLine(g, x, y, step, "当前设置：播报 " + (narration ? "开" : "关") + " · 语言 " + language
                + " · 频道 " + (chs.isEmpty() ? "（全部关闭）" : String.join(" / ", chs)), C_TEXT);
        String modeText = responseMode.equals("all") ? "全部" : (responseMode.equals("off") ? "关闭" : "仅前缀");
        String writeText = ftbWrite.equals("off") ? "关" : (ftbWrite.equals("all") ? "全部" : "仅 AI");
        int ignoredCount = StoryWeaverConfig.chatIgnoredPlayers().size();
        y = drawLine(g, x, y, step, "节奏 " + cooldown + "s/" + maxPerMinute + " · 前缀 " + triggerPrefix
                + " · 对话 " + modeText + " · 忽略 " + ignoredCount + " 人", C_TEXT);
        y = drawLine(g, x, y, step, "FTB 写 " + writeText
                + " · 事件开 " + (evJoin || evLeave || evDeath || evAdv || evChat || evMsg || evQuest ? "有" : "无"), C_TEXT);
        y = drawLine(g, x, y, step, "waker 监听 /events 唤醒剧情会话；提示词由 DSH 预设维护。", C_MUTED);
        y = drawLine(g, x, y, step, "保存会写回 config/storyweaver-common.toml 并立即生效。", C_MUTED);
    }

    private int drawLine(GuiGraphics g, int x, int y, int step, String text, int color) {
        g.drawString(font, text, x, y, color, false);
        return y + step;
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
        private Component label;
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
                g.drawString(font, label, x1 + 11, y1 + 5, selected ? C_DARK : C_TEXT, false);
                StoryWeaverConfigScreen.this.drawScaled(g, sub, x1 + 11, y1 + 15, 0.62f, selected ? 0xCC2A1F12 : C_MUTED);
            } else {
                if (gold) {
                    g.fill(x1, y1, x2, y2, hot ? 0xFFFFD98C : 0xFFB98F45);
                } else {
                    g.fill(x1, y1, x2, y2, hot ? 0xF02A2420 : 0xF01C1815);
                }
                int b = gold ? C_GOLD_HI : (hot ? C_GOLD : C_GOLD_DIM);
                frame(g, x1, y1, x2, y2, b);
                int tc = gold ? C_DARK : C_TEXT;
                int tw = font.width(label);
                g.drawString(font, label, x1 + (width - tw) / 2, y1 + (height - 8) / 2, tc, false);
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
