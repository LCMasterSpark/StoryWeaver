window.__ModuleLoader__.load({
  id: "@local/storyweaver-dsh",
  factory: function (require) {
    var module = { exports: {} };
    var exports = module.exports;
    var React = require("react");
    var h = React.createElement;
    var useState = React.useState;
    var useEffect = React.useEffect;
    var useCallback = React.useCallback;

    var BRIDGE_PATH = "api/storyweaver";
    var WAKE_TYPES_DEFAULT = ["player_join", "player_leave", "player_death", "advancement", "quest_completed", "player_message"];
    var MOD_URL_DEFAULT = "http://127.0.0.1:25585";

    function bridgeUrl(endpoint) {
      try {
        return new URL(BRIDGE_PATH + "/" + endpoint, document.baseURI).toString();
      } catch (e) {
        return "/" + BRIDGE_PATH + "/" + endpoint;
      }
    }

    async function api(endpoint, body) {
      var res = await fetch(bridgeUrl(endpoint), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body || {}),
        signal: AbortSignal.timeout(15000),
      });
      var data = null;
      try {
        data = await res.json();
      } catch (e) {
        data = null;
      }
      if (!res.ok || !data) throw new Error((data && data.error) || "HTTP " + res.status);
      return data;
    }

    var S = {
      root: { color: "inherit", fontFamily: "inherit", fontSize: 13, lineHeight: 1.5 },
      header: { display: "flex", alignItems: "baseline", gap: 10, marginBottom: 4 },
      title: { fontSize: 18, fontWeight: 600, letterSpacing: 0.2 },
      badge: { fontSize: 11, padding: "1px 7px", borderRadius: 999, border: "1px solid rgba(128,128,128,0.45)", opacity: 0.85 },
      desc: { opacity: 0.78, margin: "0 0 14px 0" },
      card: { border: "1px solid rgba(128,128,128,0.3)", borderRadius: 10, padding: 14, background: "rgba(128,128,128,0.06)" },
      grid: { display: "grid", gridTemplateColumns: "130px 1fr", rowGap: 10, columnGap: 12, alignItems: "center" },
      label: { opacity: 0.85 },
      input: { width: "100%", boxSizing: "border-box", padding: "5px 8px", borderRadius: 6, border: "1px solid rgba(128,128,128,0.4)", background: "rgba(128,128,128,0.08)", color: "inherit", fontFamily: "inherit", fontSize: 13 },
      checkRow: { display: "flex", alignItems: "center", gap: 8 },
      hint: { opacity: 0.6, fontSize: 11.5, marginTop: 2 },
      actions: { display: "flex", gap: 8, alignItems: "center", marginTop: 14, flexWrap: "wrap" },
      btn: { padding: "5px 14px", borderRadius: 6, border: "1px solid rgba(128,128,128,0.45)", background: "rgba(128,128,128,0.12)", color: "inherit", cursor: "pointer", fontFamily: "inherit", fontSize: 13 },
      btnPrimary: { padding: "5px 14px", borderRadius: 6, border: "1px solid #c9974e", background: "#c9974e", color: "#1c1408", cursor: "pointer", fontFamily: "inherit", fontSize: 13, fontWeight: 600 },
      ok: { marginLeft: 4, color: "#3fb950" },
      err: { marginLeft: 4, color: "#e5534b" },
      muted: { opacity: 0.6, marginLeft: 4 },
    };

    function toForm(value) {
      var v = value || {};
      return {
        modUrl: String(v.modUrl == null ? MOD_URL_DEFAULT : v.modUrl),
        tokenInput: "",
        wakerEnabled: v.wakerEnabled !== false,
        wakeTypes: Array.isArray(v.wakeTypes) ? v.wakeTypes.join(", ") : WAKE_TYPES_DEFAULT.join(", "),
        pollMs: String(v.pollMs == null ? 5000 : v.pollMs),
        minWakeIntervalMs: String(v.minWakeIntervalMs == null ? 30000 : v.minWakeIntervalMs),
        persona: String(v.persona == null ? "" : v.persona),
      };
    }

    function parseWakeTypes(text) {
      return String(text || "")
        .split(/[,\s]+/)
        .map(function (x) { return x.trim(); })
        .filter(function (x) { return x.length > 0; });
    }

    function formatTestResult(r) {
      if (!r.ok) return { ok: false, text: "连接失败：" + (r.error || "未知错误") };
      var parts = [];
      if (r.world) parts.push("世界 " + r.world);
      if (r.playerCount != null) parts.push(r.playerCount + " 人在线");
      if (r.latestSeq != null) parts.push("seq " + r.latestSeq);
      if (r.narration != null) parts.push("播报 " + (r.narration ? "开" : "关"));
      if (r.language) parts.push(r.language);
      return { ok: true, text: "已连接 · " + parts.join(" · ") };
    }

    function StoryWeaverCard(props) {
      var pageMode = !!(props && props.page);
      var loadedRef = React.useRef(null);
      var mountedRef = React.useRef(true);
      var _form = useState(null); var form = _form[0]; var setForm = _form[1];
      var _status = useState({ kind: "idle", text: "正在读取配置…" }); var status = _status[0]; var setStatus = _status[1];
      var _open = useState(pageMode); var open = _open[0]; var setOpen = _open[1];
      var _busy = useState(false); var busy = _busy[0]; var setBusy = _busy[1];

      useEffect(function () {
        mountedRef.current = true;
        return function () { mountedRef.current = false; };
      }, []);

      var load = useCallback(function () {
        setStatus({ kind: "idle", text: "正在读取配置…" });
        api("describe", {}).then(function (r) {
          if (!mountedRef.current) return;
          if (!r.ok) { setStatus({ kind: "err", text: "读取失败：" + (r.error || "未知错误") }); return; }
          loadedRef.current = r.value || {};
          setForm(toForm(r.value || {}));
          setStatus({ kind: "idle", text: "" });
        }).catch(function (e) {
          if (mountedRef.current) setStatus({ kind: "err", text: "读取失败：" + (e && e.message ? e.message : String(e)) });
        });
      }, []);

      useEffect(function () { if (open) load(); }, [open, load]);

      function patch(name, value) {
        setForm(function (prev) { if (!prev) return prev; var next = Object.assign({}, prev); next[name] = value; return next; });
      }

      function save() {
        if (!form || busy) return;
        var loaded = loadedRef.current || {};
        var ops = [];
        function addSet(key, newValue, oldValue) {
          if (JSON.stringify(newValue) !== JSON.stringify(oldValue)) ops.push({ op: "set", path: [key], value: newValue });
        }
        try {
          var modUrl = String(form.modUrl || "").trim().replace(/\/+$/, "");
          if (!/^https?:\/\/[^\s]+$/.test(modUrl)) throw new Error("mod 地址必须是 http(s) URL");
          var pollMs = Number(form.pollMs);
          if (!Number.isFinite(pollMs) || pollMs < 500 || pollMs > 600000) throw new Error("轮询间隔需为 500-600000 ms");
          var minWake = Number(form.minWakeIntervalMs);
          if (!Number.isFinite(minWake) || minWake < 0 || minWake > 600000) throw new Error("最小唤醒间隔需为 0-600000 ms");
          addSet("modUrl", modUrl, String(loaded.modUrl == null ? MOD_URL_DEFAULT : loaded.modUrl));
          addSet("wakerEnabled", !!form.wakerEnabled, loaded.wakerEnabled !== false);
          var wakeTypes = parseWakeTypes(form.wakeTypes);
          if (wakeTypes.length === 0) throw new Error("唤醒类型不能为空");
          addSet("wakeTypes", wakeTypes, Array.isArray(loaded.wakeTypes) ? loaded.wakeTypes : WAKE_TYPES_DEFAULT);
          addSet("pollMs", pollMs, Number(loaded.pollMs == null ? 5000 : loaded.pollMs));
          addSet("minWakeIntervalMs", minWake, Number(loaded.minWakeIntervalMs == null ? 30000 : loaded.minWakeIntervalMs));
          addSet("persona", String(form.persona || ""), String(loaded.persona == null ? "" : loaded.persona));
          if (String(form.tokenInput || "").length > 0) ops.push({ op: "set", path: ["token"], value: String(form.tokenInput) });
        } catch (e) {
          setStatus({ kind: "err", text: e && e.message ? e.message : String(e) });
          return;
        }
        if (ops.length === 0) { setStatus({ kind: "ok", text: "没有改动需要保存" }); return; }
        setBusy(true);
        setStatus({ kind: "idle", text: "正在保存…" });
        api("mutate", { ops: ops }).then(function (r) {
          if (!mountedRef.current) return;
          if (!r.ok) { setStatus({ kind: "err", text: "保存失败：" + (r.error || "未知错误") }); return; }
          loadedRef.current = r.value || {};
          setForm(toForm(r.value || {}));
          setStatus({ kind: "ok", text: "已保存并生效" });
        }).catch(function (e) {
          if (mountedRef.current) setStatus({ kind: "err", text: "保存失败：" + (e && e.message ? e.message : String(e)) });
        }).finally(function () { if (mountedRef.current) setBusy(false); });
      }

      function test() {
        if (busy) return;
        setBusy(true);
        setStatus({ kind: "idle", text: "正在测试连接…" });
        api("test", {}).then(function (r) {
          if (!mountedRef.current) return;
          var out = formatTestResult(r || { ok: false });
          setStatus({ kind: out.ok ? "ok" : "err", text: out.text });
        }).catch(function (e) {
          if (mountedRef.current) setStatus({ kind: "err", text: "连接失败：" + (e && e.message ? e.message : String(e)) });
        }).finally(function () { if (mountedRef.current) setBusy(false); });
      }

      var body = null;
      if (!open && !pageMode) {
        body = null;
      } else if (!form) {
        body = h("div", { style: S.root }, h("div", { style: S.header }, h("span", { style: S.title }, "StoryWeaver")), h("div", { style: S.muted }, status.text));
      } else {
        body = h("div", { style: S.root },
          h("div", { style: S.header },
            h("span", { style: S.title }, "StoryWeaver"),
            h("span", { style: S.badge }, "剧情主持人插件")
          ),
          h("p", { style: S.desc }, "AI 驱动的 FTB 剧情插件：通过本地 mod 桥读取/写入世界状态、剧情书与任务；配置修改保存后即时生效。"),
          h("div", { style: S.card },
            h("div", { style: S.grid },
              h("label", { style: S.label }, "mod 地址"),
              h("input", { style: S.input, type: "text", value: form.modUrl, spellCheck: false, onChange: function (e) { patch("modUrl", e.target.value); } }),
              h("label", { style: S.label }, "访问 token"),
              h("div", null,
                h("input", { style: S.input, type: "password", autoComplete: "off", value: form.tokenInput, placeholder: "留空 = 沿用已保存的 token 或 mod 配置中的 token", onChange: function (e) { patch("tokenInput", e.target.value); } }),
                h("div", { style: S.hint }, "仅当你输入新值时才会更新；不会回显已保存的 token。")
              ),
              h("label", { style: S.label }, "唤醒器"),
              h("label", { style: S.checkRow },
                h("input", { type: "checkbox", checked: !!form.wakerEnabled, onChange: function (e) { patch("wakerEnabled", e.target.checked); } }),
                h("span", null, form.wakerEnabled ? "开（监听 mod 事件并唤醒剧情会话）" : "关")
              ),
              h("label", { style: S.label }, "唤醒类型"),
              h("div", null,
                h("input", { style: S.input, type: "text", value: form.wakeTypes, spellCheck: false, onChange: function (e) { patch("wakeTypes", e.target.value); } }),
                h("div", { style: S.hint }, "逗号分隔，例如 player_join, quest_completed, player_message")
              ),
              h("label", { style: S.label }, "轮询间隔 ms"),
              h("input", { style: S.input, type: "number", min: 500, max: 600000, value: form.pollMs, onChange: function (e) { patch("pollMs", e.target.value); } }),
              h("label", { style: S.label }, "最小唤醒间隔 ms"),
              h("div", null,
                h("input", { style: S.input, type: "number", min: 0, max: 600000, value: form.minWakeIntervalMs, onChange: function (e) { patch("minWakeIntervalMs", e.target.value); } }),
                h("div", { style: S.hint }, "窗口内的多个事件合并为一次唤醒；0 表示不合并。")
              ),
              h("label", { style: S.label }, "附加人格 / 偏好"),
              h("textarea", { style: Object.assign({}, S.input, { minHeight: 62, resize: "vertical" }), value: form.persona, rows: 3, onChange: function (e) { patch("persona", e.target.value); } })
            ),
            h("div", { style: S.actions },
              h("button", { type: "button", style: S.btnPrimary, disabled: busy, onClick: save }, busy ? "…" : "保存"),
              h("button", { type: "button", style: S.btn, disabled: busy, onClick: test }, "测试连接"),
              h("span", { style: status.kind === "ok" ? S.ok : status.kind === "err" ? S.err : S.muted }, status.text)
            )
          )
        );
      }

      if (pageMode || open) return body;
      return h("div", { style: S.root },
        h("div", { style: S.checkRow },
          h("button", { type: "button", style: S.btn, onClick: function () { setOpen(true); } }, open ? "收起" : "打开配置"),
          h("span", { style: S.muted }, "StoryWeaver 剧情主持人插件")
        )
      );
    }

    function RowConfig(props) {
      if (props && props.view === "summary") {
        return h("span", { style: { opacity: 0.75, fontSize: 12 } }, "mod 桥 · 配置唤醒 / 人格 / 测试连接");
      }
      return h(StoryWeaverCard, { page: true });
    }

    function Section() {
      return h("div", { style: { padding: "20px 24px", maxWidth: 820 } },
        h(StoryWeaverCard, { page: true })
      );
    }

    var inject = ["slots"];
    function apply(ctx) {
      ctx.slots.inject("settings.section", function () {
        return ctx.slots.register({ name: "settings.section", id: "storyweaver", order: 70, label: function () { return "StoryWeaver"; } }, Section);
      });
      ctx.slots.inject("plugins.row.config", function () {
        return ctx.slots.register({ name: "plugins.row.config", key: "@local/storyweaver-dsh#storyweaver" }, RowConfig);
      });
      ctx.slots.inject("plugins.bundle.config", function () {
        return ctx.slots.register({ name: "plugins.bundle.config", key: "@local/storyweaver-dsh" }, RowConfig);
      });
    }

    exports.apply = apply;
    exports.inject = inject;
    return module.exports;
  },
});
