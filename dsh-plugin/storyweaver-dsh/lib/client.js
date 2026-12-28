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
    var useRef = React.useRef;

    var BRIDGE_PATH = "api/storyweaver";
    var PRODUCT_NAME = "StoryWeaver · AI 导演";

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
      try { data = await res.json(); } catch (e) { data = null; }
      if (!res.ok || !data) throw new Error((data && data.error) || "HTTP " + res.status);
      return data;
    }

    var S = {
      root: { color: "inherit", fontFamily: "inherit", fontSize: 13, lineHeight: 1.55 },
      header: { display: "flex", alignItems: "baseline", gap: 10, marginBottom: 4, flexWrap: "wrap" },
      title: { fontSize: 19, fontWeight: 650, letterSpacing: 0.2 },
      badge: { fontSize: 11, padding: "1px 7px", borderRadius: 999, border: "1px solid rgba(128,128,128,0.45)", opacity: 0.85 },
      desc: { opacity: 0.8, margin: "0 0 14px 0" },
      tabs: { display: "flex", gap: 6, flexWrap: "wrap", margin: "10px 0 12px 0" },
      tab: { padding: "6px 12px", borderRadius: 8, border: "1px solid rgba(128,128,128,0.3)", background: "transparent", color: "inherit", cursor: "pointer", fontFamily: "inherit", fontSize: 13 },
      tabActive: { padding: "6px 12px", borderRadius: 8, border: "1px solid #c9974e", background: "rgba(201,151,78,0.16)", color: "inherit", cursor: "pointer", fontFamily: "inherit", fontSize: 13, fontWeight: 600 },
      card: { border: "1px solid rgba(128,128,128,0.3)", borderRadius: 10, padding: 14, background: "rgba(128,128,128,0.06)" },
      cardTitle: { fontWeight: 600, marginBottom: 4 },
      tabHint: { opacity: 0.72, fontSize: 12, marginBottom: 8 },
      row: { padding: "10px 0", borderBottom: "1px solid rgba(128,128,128,0.16)" },
      rowLast: { padding: "10px 0" },
      label: { fontWeight: 500, marginBottom: 4, display: "block" },
      input: { width: "100%", boxSizing: "border-box", padding: "5px 8px", borderRadius: 6, border: "1px solid rgba(128,128,128,0.4)", background: "rgba(128,128,128,0.08)", color: "inherit", fontFamily: "inherit", fontSize: 13 },
      checkRow: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" },
      hint: { opacity: 0.62, fontSize: 11.5, marginTop: 3 },
      actions: { display: "flex", gap: 8, alignItems: "center", marginTop: 14, flexWrap: "wrap" },
      btn: { padding: "5px 14px", borderRadius: 6, border: "1px solid rgba(128,128,128,0.45)", background: "rgba(128,128,128,0.12)", color: "inherit", cursor: "pointer", fontFamily: "inherit", fontSize: 13 },
      btnPrimary: { padding: "5px 14px", borderRadius: 6, border: "1px solid #c9974e", background: "#c9974e", color: "#1c1408", cursor: "pointer", fontFamily: "inherit", fontSize: 13, fontWeight: 600 },
      ok: { marginLeft: 4, color: "#3fb950" },
      err: { marginLeft: 4, color: "#e5534b" },
      muted: { marginLeft: 4, opacity: 0.65 },
      banner: { margin: "0 0 10px 0", padding: "8px 10px", borderRadius: 8, border: "1px solid rgba(229,161,59,0.5)", background: "rgba(229,161,59,0.12)", fontSize: 12.5 },
      roleBox: { marginTop: 12, padding: "10px 12px", borderRadius: 8, border: "1px solid rgba(128,128,128,0.25)", background: "rgba(128,128,128,0.04)" },
      audition: { marginTop: 8, padding: "8px 10px", border: "1px solid #c9974e", borderRadius: 8, background: "rgba(201,151,78,0.12)" },
      check: { display: "flex", gap: 8, alignItems: "baseline", padding: "4px 0", fontSize: 12.5 },
    };

    function parseCsv(text) {
      return String(text == null ? "" : text).split(",").map(function (s) { return s.trim(); }).filter(function (s) { return s.length > 0; });
    }

    function sameJson(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

    function flattenCategories(categories) {
      var out = [];
      (categories || []).forEach(function (c) { (c.items || []).forEach(function (it) { out.push(it); }); });
      return out;
    }

    function coerceValue(it, raw) {
      if (it.kind === "bool") return raw === true;
      if (it.kind === "int") {
        var n = Number(raw);
        if (!Number.isFinite(n) || !Number.isInteger(n)) throw new Error("「" + it.label + "」需要填写整数");
        if (it.min != null && n < it.min) throw new Error("「" + it.label + "」不能小于 " + it.min);
        if (it.max != null && n > it.max) throw new Error("「" + it.label + "」不能大于 " + it.max);
        return n;
      }
      if (it.kind === "multiselect") return Array.isArray(raw) ? raw.slice() : [];
      if (it.kind === "list") return parseCsv(raw);
      if (it.kind === "secret") return String(raw == null ? "" : raw).trim();
      return String(raw == null ? "" : raw).trim();
    }

    function initialForm(categories, pluginValue, modConfig) {
      var form = { tokenInput: "" };
      flattenCategories(categories).forEach(function (it) {
        var src = it.surface === "plugin" ? pluginValue : modConfig;
        var v;
        if (it.surface === "plugin" && it.key === "token") v = "";
        else v = src && src[it.key] !== undefined ? src[it.key] : it.def;
        if (it.kind === "bool") form[it.key] = v === true;
        else if (it.kind === "int") form[it.key] = String(v == null ? it.def : v);
        else if (it.kind === "multiselect") form[it.key] = Array.isArray(v) ? v.slice() : [];
        else if (it.kind === "list") form[it.key] = Array.isArray(v) ? v.join(", ") : String(v == null ? "" : v);
        else form[it.key] = v == null ? "" : String(v);
      });
      return form;
    }

    function formatTestResult(r) {
      if (!r.ok) return { ok: false, text: "游戏还没连上：" + (r.error || "未知原因") };
      var parts = [];
      if (r.world) parts.push("世界「" + r.world + "」");
      if (r.playerCount != null) parts.push(r.playerCount + " 人在线");
      if (r.latestSeq != null) parts.push("已记录 " + r.latestSeq + " 条动静");
      if (r.narration != null) parts.push("播报" + (r.narration ? "开启" : "关闭"));
      if (r.language) parts.push(r.language === "en_us" ? "English" : "中文");
      return { ok: true, text: "游戏已连上 · " + parts.join(" · ") };
    }

    function renderControl(it, value, busy, patch) {
      if (it.kind === "bool") {
        return h("label", { style: S.checkRow },
          h("input", { type: "checkbox", checked: !!value, disabled: busy, onChange: function (e) { patch(it.key, e.target.checked); } }),
          h("span", { style: { fontWeight: 500 } }, it.label)
        );
      }
      var control = null;
      if (it.kind === "int") {
        control = h("input", { style: Object.assign({}, S.input, { width: 140 }), type: "number", min: it.min, max: it.max, value: value == null ? "" : String(value), disabled: busy, onChange: function (e) { patch(it.key, e.target.value); } });
      } else if (it.kind === "enum") {
        control = h("select", { style: Object.assign({}, S.input, { maxWidth: 420 }), value: value == null ? "" : String(value), disabled: busy, onChange: function (e) { patch(it.key, e.target.value); } },
          (it.options || []).map(function (o) { return h("option", { key: o.value, value: o.value }, o.label); })
        );
      } else if (it.kind === "secret") {
        control = h("input", { style: Object.assign({}, S.input, { maxWidth: 420 }), type: "password", autoComplete: "off", value: value == null ? "" : String(value), placeholder: "留空则自动使用游戏配置里的口令", disabled: busy, onChange: function (e) { patch(it.key === "token" ? "tokenInput" : it.key, e.target.value); } });
      } else if (it.kind === "multiselect") {
        var chosen = Array.isArray(value) ? value : [];
        control = h("div", { style: S.checkRow }, (it.options || []).map(function (o) {
          var on = chosen.indexOf(o.value) >= 0;
          return h("label", { key: o.value, style: S.checkRow },
            h("input", { type: "checkbox", checked: on, disabled: busy, onChange: function () {
              var next = chosen.slice(); var idx = next.indexOf(o.value);
              if (on) next.splice(idx, 1); else next.push(o.value);
              patch(it.key, next);
            } }),
            h("span", null, o.label)
          );
        }));
      } else if (it.kind === "list") {
        control = h("input", { style: S.input, type: "text", value: value == null ? "" : String(value), spellCheck: false, disabled: busy, onChange: function (e) { patch(it.key, e.target.value); } });
      } else if (it.key === "persona") {
        control = h("textarea", { style: Object.assign({}, S.input, { minHeight: 62, resize: "vertical" }), rows: 2, value: value == null ? "" : String(value), placeholder: "例如：说话简短些，别用太多感叹号。", disabled: busy, onChange: function (e) { patch(it.key, e.target.value); } });
      } else {
        control = h("input", { style: S.input, type: "text", value: value == null ? "" : String(value), spellCheck: false, disabled: busy, onChange: function (e) { patch(it.key, e.target.value); } });
      }
      return h("div", null,
        h("label", { style: S.label }, it.label),
        control
      );
    }

    function StoryWeaverCard(props) {
      var pageMode = !!(props && props.page);
      var loadedRef = useRef(null);
      var loadedModRef = useRef({});
      var revisionRef = useRef(undefined);
      var mountedRef = useRef(true);
      var _cat = useState([]); var categories = _cat[0]; var setCategories = _cat[1];
      var _version = useState(""); var version = _version[0]; var setVersion = _version[1];
      var _form = useState(null); var form = _form[0]; var setForm = _form[1];
      var _status = useState({ kind: "idle", text: "正在读取设置…" }); var status = _status[0]; var setStatus = _status[1];
      var _open = useState(pageMode); var open = _open[0]; var setOpen = _open[1];
      var _busy = useState(false); var busy = _busy[0]; var setBusy = _busy[1];
      var _tab = useState("role"); var tab = _tab[0]; var setTab = _tab[1];
      var _modOk = useState(true); var modOk = _modOk[0]; var setModOk = _modOk[1];
      var _modError = useState(""); var modError = _modError[0]; var setModError = _modError[1];
      var _presets = useState([]); var presets = _presets[0]; var setPresets = _presets[1];
      var _presetId = useState("firekeeper"); var presetId = _presetId[0]; var setPresetId = _presetId[1];
      var _roles = useState([]); var roles = _roles[0]; var setRoles = _roles[1];
      var _audition = useState(null); var audition = _audition[0]; var setAudition = _audition[1];
      var _pinfo = useState(null); var pinfo = _pinfo[0]; var setPinfo = _pinfo[1];
      var _pstatus = useState({ kind: "idle", text: "" }); var pstatus = _pstatus[0]; var setPstatus = _pstatus[1];
      var _undo = useState(false); var undoAvailable = _undo[0]; var setUndoAvailable = _undo[1];
      var _diag = useState(null); var diag = _diag[0]; var setDiag = _diag[1];

      useEffect(function () {
        mountedRef.current = true;
        return function () { mountedRef.current = false; };
      }, []);

      var load = useCallback(async function (doneText) {
        setStatus({ kind: "idle", text: "正在读取设置…" });
        try {
          var results = await Promise.all([
            api("catalog", {}),
            api("describe", {}),
            api("presets", { action: "list" }).catch(function () { return { ok: false, presets: [], roles: [] }; }),
            api("modconfig", {}).catch(function (e) { return { ok: false, error: e && e.message ? e.message : String(e) }; }),
          ]);
          if (!mountedRef.current) return;
          var cat = results[0]; var desc = results[1]; var pre = results[2]; var mc = results[3];
          if (!cat.ok) throw new Error(cat.error || "读取分类失败");
          if (!desc.ok) throw new Error(desc.error || "读取设置失败");
          var modGood = !!(mc && mc.ok && mc.config);
          var modCfg = modGood ? mc.config : {};
          loadedRef.current = desc.value || {};
          revisionRef.current = desc.revision;
          loadedModRef.current = modCfg;
          setCategories(cat.categories || []);
          setVersion(cat.version || "");
          setModOk(modGood);
          setModError(modGood ? "" : (mc && mc.error ? mc.error : "游戏里还没有运行 StoryWeaver"));
          setPresets((pre && pre.presets) || []);
          setRoles((pre && pre.roles) || []);
          setUndoAvailable(!!(pre && pre.undoAvailable));
          setForm(initialForm(cat.categories || [], desc.value || {}, modCfg));
          if (doneText) setStatus({ kind: "ok", text: doneText });
          else setStatus({ kind: "idle", text: modGood ? "" : "游戏还没打开：游戏内的设置先按默认值显示，等游戏运行后就能读取和修改。" });
        } catch (e) {
          if (mountedRef.current) setStatus({ kind: "err", text: "读取失败：" + (e && e.message ? e.message : String(e)) });
        }
      }, []);

      useEffect(function () { if (pageMode || open) load(); }, [open, pageMode, load]);

      function patch(name, value) {
        setForm(function (prev) {
          if (!prev) return prev;
          var next = Object.assign({}, prev);
          next[name] = value;
          return next;
        });
      }

      async function save() {
        if (!form || busy) return;
        setBusy(true);
        setStatus({ kind: "idle", text: "正在保存…" });
        try {
          var ops = [];
          var modPatch = {};
          var pluginNow = loadedRef.current || {};
          var modNow = loadedModRef.current || {};
          var items = flattenCategories(categories);
          for (var i = 0; i < items.length; i++) {
            var it = items[i];
            if (it.key === "token") {
              if (it.surface === "plugin") {
                var tk = String(form.tokenInput || "").trim();
                if (tk.length) ops.push({ op: "set", path: ["token"], value: tk });
              }
              continue;
            }
            if (it.kind === "secret") continue;
            var val = coerceValue(it, form[it.key]);
            if (it.surface === "plugin") {
              var oldP = pluginNow[it.key] !== undefined ? pluginNow[it.key] : it.def;
              if (!sameJson(val, oldP)) ops.push({ op: "set", path: [it.key], value: val });
            } else {
              var oldM = modNow[it.key] !== undefined ? modNow[it.key] : it.def;
              if (!sameJson(val, oldM)) modPatch[it.key] = val;
            }
          }
          var modTouched = Object.keys(modPatch).length > 0;
          if (!ops.length && !modTouched) { setStatus({ kind: "ok", text: "没有改动需要保存" }); return; }
          if (modTouched && !modOk) throw new Error("游戏里还没连上，暂时改不了「游戏内」的设置。请先启动游戏并进入一个世界。");
          if (ops.length) {
            var r = await api("mutate", { ops: ops, expectedRevision: revisionRef.current });
            if (!r.ok) throw new Error(r.error || "保存失败");
          }
          if (modTouched) {
            var mc = await api("modconfig", { patch: modPatch });
            if (!mc.ok) throw new Error(mc.error || "保存失败");
          }
          await load("已保存，马上生效");
        } catch (e) {
          if (mountedRef.current) setStatus({ kind: "err", text: "保存失败：" + (e && e.message ? e.message : String(e)) });
        } finally {
          if (mountedRef.current) setBusy(false);
        }
      }

      function resetDefaults() {
        if (busy) return;
        var defaults = {};
        flattenCategories(categories).forEach(function (it) { if (it.surface === "plugin") defaults[it.key] = it.def; });
        // mod values keep whatever the game currently has; only the plugin-side defaults are restored locally.
        setForm(function (prev) {
          if (!prev) return prev;
          var next = Object.assign({}, prev);
          flattenCategories(categories).forEach(function (it) {
            if (it.surface !== "plugin" || it.key === "token") return;
            var d = it.def;
            if (it.kind === "bool") next[it.key] = d === true;
            else if (it.kind === "multiselect") next[it.key] = Array.isArray(d) ? d.slice() : [];
            else if (it.kind === "list") next[it.key] = Array.isArray(d) ? d.join(", ") : String(d == null ? "" : d);
            else next[it.key] = d == null ? "" : String(d);
          });
          next.tokenInput = "";
          return next;
        });
        setStatus({ kind: "idle", text: "已填入推荐默认值（游戏内设置未动）；确认后点「保存并生效」。" });
      }

      function test() {
        if (busy) return;
        setBusy(true);
        setStatus({ kind: "idle", text: "正在测试游戏连接…" });
        api("test", {}).then(function (r) {
          if (!mountedRef.current) return;
          var out = formatTestResult(r || { ok: false });
          setStatus({ kind: out.ok ? "ok" : "err", text: out.text });
        }).catch(function (e) {
          if (mountedRef.current) setStatus({ kind: "err", text: "游戏还没连上：" + (e && e.message ? e.message : String(e)) });
        }).finally(function () { if (mountedRef.current) setBusy(false); });
      }

      function diagnose() {
        if (busy) return;
        setBusy(true);
        setDiag(null);
        api("diagnose", {}).then(function (r) {
          if (!mountedRef.current) return;
          setDiag(r && r.ok ? r : { error: (r && r.error) || "体检失败" });
        }).catch(function (e) {
          if (mountedRef.current) setDiag({ error: e && e.message ? e.message : String(e) });
        }).finally(function () { if (mountedRef.current) setBusy(false); });
      }

      function previewPreset() {
        if (busy) return;
        setBusy(true);
        setPstatus({ kind: "idle", text: "正在计算差异…" });
        api("presets", { action: "preview", presetId: presetId }).then(function (r) {
          if (!mountedRef.current) return;
          if (!r.ok) { setPstatus({ kind: "err", text: "预览失败：" + (r.error || "未知错误") }); return; }
          setPinfo(r);
          setPstatus({ kind: r.modError ? "err" : "idle", text: r.modError ? "游戏配置暂时读不到：" + r.modError : (r.diff.length ? "套用后会改动 " + r.diff.length + " 项（还没改）" : "和当前设置一致，不用改") });
        }).catch(function (e) {
          if (mountedRef.current) setPstatus({ kind: "err", text: "预览失败：" + (e && e.message ? e.message : String(e)) });
        }).finally(function () { if (mountedRef.current) setBusy(false); });
      }

      function applyPreset() {
        if (busy) return;
        setBusy(true);
        setPstatus({ kind: "idle", text: "正在套用…" });
        api("presets", { action: "apply", presetId: presetId }).then(function (r) {
          if (!mountedRef.current) return;
          if (!r.ok) { setPstatus({ kind: "err", text: "套用失败：" + (r.error || "未知错误") }); return; }
          setUndoAvailable(!!r.undoAvailable);
          setPinfo(null);
          setPstatus({ kind: "ok", text: "已套用「" + (presetId || "") + "」，想退回可以点「撤销上一次」" });
          load();
        }).catch(function (e) {
          if (mountedRef.current) setPstatus({ kind: "err", text: "套用失败：" + (e && e.message ? e.message : String(e)) });
        }).finally(function () { if (mountedRef.current) setBusy(false); });
      }

      function undoPreset() {
        if (busy) return;
        setBusy(true);
        setPstatus({ kind: "idle", text: "正在撤销…" });
        api("presets", { action: "undo" }).then(function (r) {
          if (!mountedRef.current) return;
          if (!r.ok) { setPstatus({ kind: "err", text: "撤销失败：" + (r.error || "未知错误") }); return; }
          setUndoAvailable(false);
          setPinfo(null);
          setPstatus({ kind: "ok", text: "已撤销上一次套用" });
          load();
        }).catch(function (e) {
          if (mountedRef.current) setPstatus({ kind: "err", text: "撤销失败：" + (e && e.message ? e.message : String(e)) });
        }).finally(function () { if (mountedRef.current) setBusy(false); });
      }

      var body = null;
      if (!open && !pageMode) {
        body = h("div", { style: S.root },
          h("div", { style: S.checkRow },
            h("button", { type: "button", style: S.btn, onClick: function () { setOpen(true); } }, "打开设置"),
            h("span", { style: S.muted }, PRODUCT_NAME)
          )
        );
      } else if (!form) {
        body = h("div", { style: S.root },
          h("div", { style: S.header }, h("span", { style: S.title }, PRODUCT_NAME)),
          h("div", { style: status.kind === "err" ? S.err : S.muted }, status.text)
        );
      } else {
        var active = null;
        for (var i = 0; i < categories.length; i++) if (categories[i].id === tab) active = categories[i];
        if (!active && categories.length) active = categories[0];
        var items = active ? (active.items || []) : [];
        var hasModItems = items.some(function (it) { return it.surface === "mod"; });
        var roleView = null;
        if (active && active.id === "role") {
          var curRole = null;
          for (var ri = 0; ri < roles.length; ri++) if (roles[ri].id === form.styleRole) curRole = roles[ri];
          if (!curRole && roles.length) curRole = roles[0];
          roleView = h("div", { style: S.card },
            h("div", { style: S.cardTitle }, "角色卡 · " + (curRole ? curRole.name : "加载中…")),
            !curRole ? h("div", { style: S.hint }, "角色卡正在读取…") :
              h("div", { style: S.roleBox },
                h("div", { style: { fontSize: 12.5 } }, curRole.description || ""),
                h("div", { style: { marginTop: 8, fontSize: 12.5, whiteSpace: "pre-wrap" } }, curRole.persona || "（空角色：不预设口吻，留白给「附加人格 / 偏好」自填。）"),
                h("div", { style: { marginTop: 8, fontSize: 12.5 } }, h("span", { style: { opacity: 0.72 } }, "正例："), (curRole.positive || []).join("  ｜  ")),
                h("div", { style: { marginTop: 4, fontSize: 12.5 } }, h("span", { style: { opacity: 0.72 } }, "反例（不会这么说）："), (curRole.negative || []).join("  ｜  ")),
                h("div", { style: Object.assign({}, S.actions, { marginTop: 10 }) },
                  h("span", { style: { opacity: 0.72 } }, "试听："),
                  (curRole.audition || []).map(function (line, idx) {
                    return h("button", { key: idx, type: "button", style: S.btn, onClick: function () { setAudition({ name: curRole.name, line: line }); } }, "▶ " + line);
                  })
                ),
                audition ? h("div", { style: S.audition },
                  h("span", { style: { opacity: 0.72, fontSize: 12 } }, audition.name + " · 试听  "),
                  h("span", null, audition.line)
                ) : null
              ),
            h("div", { style: Object.assign({}, S.card, { marginTop: 12 }) },
              h("div", { style: S.cardTitle }, "一键风格预设"),
              h("div", { style: Object.assign({}, S.hint, { marginBottom: 8 }) }, "只改玩法与风格节奏（唤醒 / 对话 / 任务节奏 / 奖励尺度 / 播报清洗），不动连接与语言。"),
              h("div", { style: S.checkRow },
                h("select", { style: Object.assign({}, S.input, { maxWidth: 360 }), value: presetId, disabled: busy, onChange: function (e) { setPresetId(e.target.value); setPinfo(null); setPstatus({ kind: "idle", text: "" }); } },
                  presets.map(function (p) { return h("option", { key: p.id, value: p.id }, p.name + " — " + p.description); })
                ),
                h("button", { type: "button", style: S.btn, disabled: busy || !presets.length, onClick: previewPreset }, "看看会变什么"),
                h("button", { type: "button", style: S.btnPrimary, disabled: busy || !presets.length, onClick: applyPreset }, "套用"),
                h("button", { type: "button", style: S.btn, disabled: busy || !undoAvailable, onClick: undoPreset }, "撤销上一次")
              ),
              pinfo ? h("div", { style: { marginTop: 8 } },
                h("div", { style: { fontSize: 12.5, opacity: 0.8, marginBottom: 4 } }, "差异预览（" + (pinfo.diff ? pinfo.diff.length : 0) + " 项）"),
                pinfo.diff && pinfo.diff.length ? pinfo.diff.map(function (d, idx) {
                  return h("div", { key: idx, style: { fontSize: 12.5, fontFamily: "monospace" } },
                    (d.surface === "mod" ? "[游戏内] " : "[导演插件] ") + d.key + ": " + JSON.stringify(d.from) + " → " + JSON.stringify(d.to));
                }) : h("div", { style: S.hint }, "与当前设置一致，没有需要改的项。")
              ) : null,
              h("div", { style: Object.assign({}, S.actions, { marginTop: 10 }) },
                h("span", { style: pstatus.kind === "ok" ? S.ok : pstatus.kind === "err" ? S.err : S.muted }, pstatus.text)
              )
            )
          );
        }
        var diagView = null;
        if (active && active.id === "advanced") {
          diagView = h("div", { style: Object.assign({}, S.card, { marginTop: 12 }) },
            h("div", { style: S.cardTitle }, "排错体检"),
            h("div", { style: S.hint, marginBottom: 8 }, "连不上游戏或想确认世界书、记忆是否就绪时，点一下就知道哪里没通。"),
            h("div", { style: S.checkRow },
              h("button", { type: "button", style: S.btnPrimary, disabled: busy, onClick: diagnose }, busy ? "…" : "运行体检")
            ),
            diag ? (diag.error ? h("div", { style: S.err }, diag.error) : h("div", { style: { marginTop: 10 } },
              h("div", { style: { fontSize: 12.5, fontWeight: 500, marginBottom: 6 } }, diag.summary || ""),
              (diag.checks || []).map(function (c, idx) {
                return h("div", { key: idx, style: S.check },
                  h("span", { style: { color: c.ok ? "#3fb950" : "#e5534b" } }, c.ok ? "✓" : "✗"),
                  h("span", { style: { fontWeight: 500 } }, c.name),
                  h("span", { style: S.hint }, c.detail)
                );
              }),
              h("div", { style: Object.assign({}, S.hint, { marginTop: 8 }) }, "共 " + (diag.tools != null ? diag.tools : "?") + " 个导演工具就绪")
            )) : null
          );
        }
        body = h("div", { style: S.root },
          h("div", { style: S.header },
            h("span", { style: S.title }, PRODUCT_NAME),
            version ? h("span", { style: S.badge }, version) : null
          ),
          h("p", { style: S.desc }, "让 AI 演员住进你的整合包：它会读你的进度、写任务、续故事，也记得你说过的话。这里的改动随时可以改回。"),
          h("div", { style: S.tabs }, categories.map(function (c) {
            return h("button", { key: c.id, type: "button", style: c.id === (active && active.id) ? S.tabActive : S.tab, onClick: function () { setTab(c.id); } }, c.title);
          })),
          active ? h("div", { style: S.tabHint }, active.hint || active.subtitle || "") : null,
          hasModItems && !modOk ? h("div", { style: S.banner }, "游戏里还没有运行 StoryWeaver，所以「游戏内」的几项暂时只能看默认值；等游戏开起来再回来改。") : null,
          h("div", { style: S.card },
            items.map(function (it, idx) {
              var isLast = idx === items.length - 1;
              if (it.kind === "bool") {
                return h("div", { key: it.key, style: isLast ? S.rowLast : S.row },
                  renderControl(it, form[it.key], busy, patch),
                  it.desc ? h("div", { style: S.hint }, it.desc) : null
                );
              }
              return h("div", { key: it.key, style: isLast ? S.rowLast : S.row },
                renderControl(it, form[it.key], busy, patch),
                it.desc ? h("div", { style: S.hint }, it.desc) : null
              );
            })
          ),
          roleView,
          diagView,
          h("div", { style: Object.assign({}, S.actions, { marginTop: 14 }) },
            h("button", { type: "button", style: S.btnPrimary, disabled: busy, onClick: save }, busy ? "…" : "保存并生效"),
            h("button", { type: "button", style: S.btn, disabled: busy, onClick: resetDefaults }, "恢复推荐默认值"),
            h("button", { type: "button", style: S.btn, disabled: busy, onClick: test }, "测试游戏连接"),
            h("span", { style: status.kind === "ok" ? S.ok : status.kind === "err" ? S.err : S.muted }, status.text)
          ),
          h("div", { style: Object.assign({}, S.hint, { marginTop: 10 }) }, "角色与口吻、唤醒规则由导演插件管理；播报、事件、奖励与游戏内权限由游戏里的设置管理，两边改完都会立刻生效。")
        );
      }

      if (pageMode || open) return body;
      return body;
    }

    function RowConfig(props) {
      if (props && props.view === "summary") {
        return h("span", { style: { opacity: 0.75, fontSize: 12 } }, "选角色、定何时开口、看写作范围与排错");
      }
      return h(StoryWeaverCard, { page: true });
    }

    function Section() {
      return h("div", { style: { padding: "20px 24px", maxWidth: 860 } },
        h(StoryWeaverCard, { page: true })
      );
    }

    var inject = ["slots"];
    function apply(ctx) {
      ctx.slots.inject("settings.section", function () {
        return ctx.slots.register({ name: "settings.section", id: "storyweaver", order: 70, label: function () { return PRODUCT_NAME; } }, Section);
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
