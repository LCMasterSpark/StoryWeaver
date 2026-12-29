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
      chip: { display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 4px 2px 8px", borderRadius: 999, border: "1px solid rgba(128,128,128,0.4)", background: "rgba(128,128,128,0.10)", fontSize: 12 },
      chipX: { border: "none", background: "transparent", color: "inherit", cursor: "pointer", padding: "0 4px", fontSize: 13, lineHeight: 1 },
      chipRow: { display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginBottom: 6 },
      inlineAdd: { display: "flex", gap: 6, alignItems: "center" },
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
      } else if (it.kind === "list" && (it.key === "commands.blacklist" || it.key === "commands.whitelist")) {
        var cmdList = parseCsv(value);
        var cmdAdd = function (raw) {
          var t = String(raw || "").trim().toLowerCase().replace(/^\/+/, "");
          if (!t) return;
          var arr = parseCsv(value).slice();
          if (arr.indexOf(t) < 0) { arr.push(t); patch(it.key, arr.join(", ")); }
        };
        var cmdRemove = function (cmd) {
          if (it.key === "commands.blacklist" && typeof window !== "undefined"
              && !window.confirm("确认从黑名单移除「/" + cmd + "」？移除后 AI 就能执行 /" + cmd + " 了。")) return;
          var arr = parseCsv(value).filter(function (x) { return x !== cmd; });
          patch(it.key, arr.join(", "));
        };
        control = h("div", null,
          h("div", { style: S.chipRow }, cmdList.map(function (cmd) {
            return h("span", { key: cmd, style: S.chip }, "/" + cmd,
              h("button", { type: "button", style: S.chipX, title: "移除", disabled: busy, onClick: function () { cmdRemove(cmd); } }, "×"));
          })),
          h("div", { style: S.inlineAdd },
            h("input", {
              style: Object.assign({}, S.input, { maxWidth: 260 }), type: "text", spellCheck: false,
              placeholder: it.key === "commands.blacklist" ? "输入要加入黑名单的指令名，回车添加" : "输入要加入白名单的指令名，回车添加",
              disabled: busy,
              onKeyDown: function (e) { if (e.key === "Enter") { e.preventDefault(); cmdAdd(e.target.value); e.target.value = ""; } },
            }),
            h("button", { type: "button", style: S.btn, disabled: busy, onClick: function (e) {
              var inp = e.currentTarget.previousElementSibling;
              if (inp) { cmdAdd(inp.value); inp.value = ""; }
            } }, "添加")
          )
        );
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
      var _manage = useState(null); var manage = _manage[0]; var setManage = _manage[1];
      var _mstatus = useState({ kind: "idle", text: "" }); var mstatus = _mstatus[0]; var setMstatus = _mstatus[1];
      var _editData = useState(null); var editData = _editData[0]; var setEditData = _editData[1];
      var _setup = useState(null); var setup = _setup[0]; var setSetup = _setup[1];
      var _setupStatus = useState({ kind: "idle", text: "" }); var setupStatus = _setupStatus[0]; var setSetupStatus = _setupStatus[1];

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

      function testApiModel() {
        if (busy) return;
        setBusy(true);
        setStatus({ kind: "idle", text: "正在测试 AI 连接…" });
        api("api-test", {
          apiBaseUrl: (form.apiBaseUrl || "").trim(),
          apiModel: (form.apiModel || "").trim(),
          apiKey: (form.apiKey || "").trim(),
        }).then(function (r) {
          if (!mountedRef.current) return;
          if (r && r.ok) {
            setStatus({ kind: "ok", text: "AI 连接正常：" + (r.model || "") + (r.latencyMs != null ? "（" + r.latencyMs + " ms）" : "") });
          } else {
            setStatus({ kind: "err", text: (r && r.error) || "AI 连接失败" });
          }
        }).catch(function (e) {
          if (mountedRef.current) setStatus({ kind: "err", text: "AI 连接失败：" + (e && e.message ? e.message : String(e)) });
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

      var loadManage = useCallback(async function () {
        setBusy(true);
        try {
          var st = await api("manage", { action: "status" });
          if (!st.ok) throw new Error(st.error || "读取管理数据失败");
          var cx = null; var mem = null;
          if (st.world) {
            var c = await api("manage", { action: "codex" });
            if (!c.ok) throw new Error(c.error || "读取世界书失败");
            cx = c;
            var m = await api("manage", { action: "memory" });
            if (m.ok) mem = m.memory;
          }
          if (!mountedRef.current) return;
          setManage({ status: st, codex: cx, memory: mem });
        } catch (e) {
          if (mountedRef.current) setMstatus({ kind: "err", text: "读取管理数据失败：" + (e && e.message ? e.message : String(e)) });
        } finally { if (mountedRef.current) setBusy(false); }
      }, []);

      function friendly(e) { var t = String(e && e.message ? e.message : e || ""); if (/fetch failed|ECONNREFUSED|EHOSTUNREACH|ENOTFOUND|socket hang up|connect/i.test(t)) return "游戏里暂时连不上。请先启动 Minecraft 并进入一个世界，再试一次。"; if (/timeout|timed out/i.test(t)) return "响应太慢，请稍后再试。"; return t || "操作没有成功"; }
      var loadSetup = useCallback(async function () { setBusy(true); try { var r = await api("setup", { action: "scan" }); if (!r.ok) throw new Error(r.error || "扫描失败"); if (mountedRef.current) setSetup(r); } catch (e) { if (mountedRef.current) setSetupStatus({ kind: "err", text: friendly(e) }); } finally { if (mountedRef.current) setBusy(false); } }, []);
      useEffect(function () { if (open && tab === "setup") loadSetup(); }, [open, tab, loadSetup]);
      async function setupCall(body, note) { if (busy) return; setBusy(true); setSetupStatus({ kind: "idle", text: "正在处理…" }); try { var r = await api("setup", body); if (!r.ok) throw new Error(r.error || "操作失败"); if (mountedRef.current) { var ex = (body.action === "diagnose" && r.path) ? "（" + r.path + "）" : (body.action === "cleanup" && r.backup ? "；清理前数据已备份到 " + r.backup : ""); setSetupStatus({ kind: "ok", text: (note || "完成") + ex }); } await loadSetup(); await load(); } catch (e) { if (mountedRef.current) setSetupStatus({ kind: "err", text: friendly(e) }); } finally { if (mountedRef.current) setBusy(false); } }
      useEffect(function () { if (open && tab === "manage") loadManage(); }, [open, tab, loadManage]);

      async function manageCall(body, note) {
        if (busy) return;
        setBusy(true);
        setMstatus({ kind: "idle", text: "正在处理…" });
        try {
          var r = await api("manage", body);
          if (!r.ok) throw new Error(r.error || "操作失败");
          if (mountedRef.current) { setMstatus({ kind: "ok", text: note || "完成" }); setEditData(null); }
          await loadManage();
          await load();
        } catch (e) {
          if (mountedRef.current) setMstatus({ kind: "err", text: "操作失败：" + (e && e.message ? e.message : String(e)) });
        } finally { if (mountedRef.current) setBusy(false); }
      }

      function saveEdit() {
        var d = editData;
        if (!d) return;
        if (d.kind === "entry") {
          manageCall({ action: "codex_edit", id: d.id, patch: { text: d.text, keys: String(d.keys || "").split(",").map(function (s) { return s.trim(); }).filter(Boolean), priority: Number(d.priority) || 0 } }, "已保存词条改动");
        } else if (d.kind === "vol") {
          manageCall({ action: "codex_volume_edit", code: d.code, patch: { title: d.title, summary: d.summary } }, "已保存剧情卷改动");
        } else if (d.kind === "mem") {
          manageCall({ action: "memory_op", op: "update", args: { id: d.id, text: d.text, name: d.name || undefined } }, "已保存记忆改动");
        }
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

      var setupView = null;
      if (tab === "setup") {
          var st = setup;
          setupView = h("div", null, h("div", { style: S.card },
            h("div", { style: S.cardTitle }, "安装向导"),
            h("div", { style: S.hint }, "选择整合包实例，一键复制模组 jar 并记下运行目录；安装之前先创建「安装前基准备份」，以后一键清理可以回到安装前。清理前的世界书与记忆会先备份。"),
            h("div", { style: S.actions },
              h("button", { type: "button", style: S.btn, disabled: busy, onClick: function () { setupCall({ action: "scan" }, "已重新扫描整合包实例"); } }, "重新扫描实例"),
              h("button", { type: "button", style: S.btn, disabled: busy, onClick: function () { setupCall({ action: "baseline" }, "已创建安装前基准备份"); } }, "创建安装前基准备份"),
              h("button", { type: "button", style: S.btn, disabled: busy, onClick: function () { setupCall({ action: "cleanup" }, "已回到安装前状态"); } }, "一键清理回安装前"),
              h("button", { type: "button", style: S.btn, disabled: busy, onClick: function () { setupCall({ action: "diagnose" }, "诊断报告已导出"); } }, "导出诊断报告")),
            h("div", { style: setupStatus.kind === "ok" ? S.ok : setupStatus.kind === "err" ? S.err : S.muted }, setupStatus.text || (setup ? "扫描完成" : "正在扫描…")),
            st ? h("div", null, h("div", { style: S.hint }, "检测到的整合包实例（含 mods 的目录）："),
              (st.instances || []).length === 0 ? h("div", { style: S.hint }, "没有扫描到。请确认整合包在常见位置，或先在高级诊断里填好运行目录。") : null,
              ((st && st.instances) || []).map(function (inst) { return h("div", { key: inst.runDir, style: S.row }, h("span", null, inst.name + " · 模组 " + inst.jarCount + " 个" + (inst.hasFtbQuests ? " · 含 FTB Quests" : "") + (inst.hasStoryWeaver ? " · 已安装 StoryWeaver" : "") + (inst.forge ? " · Forge " + (inst.forgeVersion || inst.mcVersion || "") : "")), h("button", { type: "button", style: S.btnPrimary, disabled: busy, onClick: function () { setupCall({ action: "install", runDir: inst.runDir, baseline: false }, "已安装到：" + inst.name); } }, "一键安装到这里")); }),
              h("div", { style: S.hint }, "模组 jar 来源：" + ((st.jar) || "没找到（请把 storyweaver-*.jar 放到插件目录旁）")),
              h("div", { style: S.hint }, "跳过首次通读：去「管理」页签点「跳过首次通读」；之后随时可以重建通读。")) : null), h("div", { style: S.hint }, "首次进入世界时的问好与通读会在后台唤醒时自动发生；也可以先在管理面板跳过或重建。"));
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
        if (!active && tab !== "manage" && tab !== "setup" && categories.length) active = categories[0];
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
            )) : null,
            h("div", { style: Object.assign({}, S.actions, { marginTop: 10 }) },
              h("button", { type: "button", style: S.btn, disabled: busy, onClick: function () { setTab("setup"); } }, "打开安装向导"),
              h("button", { type: "button", style: S.btn, disabled: busy, onClick: function () { setTab("manage"); } }, "打开管理面板")
            )
          );
        }
        var manageView = null;
        if (tab === "manage") {
          var m = manage;
          var ms = m ? m.status : null;
          var mcx = m ? m.codex : null;
          var mmem = m ? m.memory : null;
          var volumesCount = 0;
          if (mcx && mcx.storybook) {
            ["mainline", "sideline", "tutorial"].forEach(function (k) { volumesCount += (mcx.storybook[k] || []).length; });
          }
          manageView = h("div", null,
            h("div", { style: S.card },
              h("div", { style: S.cardTitle }, "状态卡"),
              !ms ? h("div", { style: S.hint }, "正在读取管理与状态…") : h("div", null,
                h("div", { style: { fontSize: 12.5 } }, "世界：" + (ms.world || "未进入") + " · 在线玩家：" + (ms.playerCount || 0) + " · 角色：" + (ms.roleName || "")),
                h("div", { style: { fontSize: 12.5, marginTop: 4 } }, "唤醒：" + (ms.paused ? "已暂停" : "运行中") + " · 播报：" + (ms.muted === true ? "已静音" : (ms.muted === false ? "正常" : "未知")) + " · 写作：" + (ms.writingStopped ? "已停止" : "开启")),
                h("div", { style: Object.assign({}, S.actions, { marginTop: 10 }) },
                  h("button", { type: "button", style: S.btn, disabled: busy, onClick: function () { manageCall({ action: "pause", on: !ms.paused }, ms.paused ? "已继续唤醒" : "已暂停唤醒"); } }, ms.paused ? "继续唤醒" : "暂停唤醒"),
                  h("button", { type: "button", style: S.btn, disabled: busy || !ms.world, onClick: function () { manageCall({ action: "mute", on: !(ms.muted === true) }, ms.muted === true ? "已恢复播报" : "已静音游戏内播报"); } }, ms.muted === true ? "恢复播报" : "静音播报"),
                  h("button", { type: "button", style: S.btn, disabled: busy, onClick: function () { manageCall({ action: "stopWriting", on: !ms.writingStopped }, ms.writingStopped ? "已恢复写作" : "已停止写作"); } }, ms.writingStopped ? "恢复写作" : "停止写作")
                )
              ),
              h("div", { style: Object.assign({}, S.actions, { marginTop: 10 }) },
                h("button", { type: "button", style: S.btn, disabled: busy, onClick: loadManage }, "刷新"),
                h("span", { style: mstatus.kind === "ok" ? S.ok : mstatus.kind === "err" ? S.err : S.muted }, mstatus.text)
              )
            ),
            ms && ms.world ? h("div", { style: Object.assign({}, S.card, { marginTop: 12 }) },
              h("div", { style: S.cardTitle }, "世界书与剧情书"),
              mcx ? h("div", { style: S.hint }, "词条 " + (mcx.summary ? mcx.summary.entryCount : (mcx.entries || []).length) + " · 启用 " + (mcx.summary ? mcx.summary.enabledEntryCount : "?") + " · 剧情卷 " + volumesCount + " · 状态：" + (mcx.summary && mcx.summary.built ? "已建立" : "待通读")) : null,
              h("div", { style: Object.assign({}, S.actions, { marginTop: 10 }) },
                h("button", { type: "button", style: S.btn, disabled: busy, onClick: function () { manageCall({ action: "codex_rebuild" }, "已备份当前世界书，并安排重建通读：下次唤醒会重新通读任务书"); } }, "重建通读"), h("button", { type: "button", style: S.btn, disabled: busy, onClick: function () { manageCall({ action: "codex_skip" }, "已跳过首次通读（之后可随时重建通读）"); } }, "跳过首次通读"),
                h("button", { type: "button", style: S.btn, disabled: busy, onClick: function () { manageCall({ action: "codex_clear", what: "storybook" }, "已清空剧情书（世界书词条保留，备份可恢复）"); } }, "清空剧情书"),
                h("button", { type: "button", style: S.btn, disabled: busy, onClick: function () { manageCall({ action: "codex_clear", what: "all" }, "已清空世界书与剧情书（备份可恢复）"); } }, "清空全部"),
                h("button", { type: "button", style: S.btn, disabled: busy || !(ms.legacy && ms.legacy.codexBackup), onClick: function () { manageCall({ action: "codex_restore" }, "已从备份恢复"); } }, "从备份恢复"),
                h("button", { type: "button", style: S.btn, disabled: busy, onClick: function () { manageCall({ action: "migrate" }, "已迁移旧数据"); } }, "迁移旧数据")
              ),
              mcx ? h("div", { style: { marginTop: 10 } },
                h("div", { style: { fontSize: 12.5, fontWeight: 500, marginBottom: 4 } }, "世界书词条（" + ((mcx.entries || []).length) + "）"),
                (mcx.entries || []).map(function (e) {
                  var editing = editData && editData.kind === "entry" && editData.id === e.id;
                  return h("div", { key: e.id, style: { padding: "6px 0", borderBottom: "1px solid rgba(255,255,255,0.08)" } },
                    h("div", { style: S.checkRow },
                      h("span", { style: { fontSize: 12.5, fontWeight: 500 } }, e.name || e.id),
                      h("span", { style: S.hint }, (e.type || "") + " · " + (e.enabled === false ? "已停用" : "启用") + (e.constant ? " · 常驻" : "")),
                      h("button", { type: "button", style: S.btn, disabled: busy, onClick: function () { manageCall({ action: "codex_edit", id: e.id, patch: { enabled: e.enabled === false } }, (e.enabled === false ? "已启用：" : "已停用：") + (e.name || e.id)); } }, e.enabled === false ? "启用" : "停用"),
                      h("button", { type: "button", style: S.btn, disabled: busy, onClick: function () { setEditData(editing ? null : { kind: "entry", id: e.id, text: e.text || "", keys: (e.keys || []).join(", "), priority: e.priority != null ? e.priority : 0 }); } }, editing ? "取消" : "编辑"),
                      h("button", { type: "button", style: S.btn, disabled: busy, onClick: function () { manageCall({ action: "codex_delete", id: e.id }, "已删除词条：" + (e.name || e.id)); } }, "删除")
                    ),
                    editing ? h("div", { style: { marginTop: 6 } },
                      h("textarea", { style: Object.assign({}, S.input, { width: "100%", minHeight: 70, boxSizing: "border-box" }), value: editData.text, onChange: function (ev) { setEditData(Object.assign({}, editData, { text: ev.target.value })); } }),
                      h("div", { style: Object.assign({}, S.checkRow, { marginTop: 4 }) },
                        h("input", { style: Object.assign({}, S.input, { flex: 1 }), placeholder: "关键词，逗号分隔", value: editData.keys, onChange: function (ev) { setEditData(Object.assign({}, editData, { keys: ev.target.value })); } }),
                        h("input", { style: Object.assign({}, S.input, { width: 80 }), type: "number", title: "优先级", value: editData.priority, onChange: function (ev) { setEditData(Object.assign({}, editData, { priority: ev.target.value })); } }),
                        h("button", { type: "button", style: S.btnPrimary, disabled: busy, onClick: saveEdit }, "保存词条")
                      )
                    ) : null
                  );
                }),
                h("div", { style: { fontSize: 12.5, fontWeight: 500, margin: "10px 0 4px" } }, "剧情书卷（" + volumesCount + "）"),
                ["mainline", "sideline", "tutorial"].map(function (k) {
                  return (mcx.storybook && mcx.storybook[k] ? mcx.storybook[k] : []).map(function (v) {
                    var editing = editData && editData.kind === "vol" && editData.code === v.code;
                    return h("div", { key: k + ":" + v.code, style: { padding: "4px 0" } },
                      h("div", { style: S.checkRow },
                        h("span", { style: { fontSize: 12.5 } }, v.title || v.code),
                        h("span", { style: S.hint }, (k === "mainline" ? "主线" : k === "sideline" ? "支线" : "教学") + " · 关键任务 " + ((v.keyNodes || []).length)),
                        h("button", { type: "button", style: S.btn, disabled: busy, onClick: function () { setEditData(editing ? null : { kind: "vol", code: v.code, title: v.title || "", summary: v.summary || "" }); } }, editing ? "取消" : "编辑")
                      ),
                      editing ? h("div", { style: { marginTop: 6 } },
                        h("input", { style: Object.assign({}, S.input, { width: "100%", boxSizing: "border-box" }), value: editData.title, onChange: function (ev) { setEditData(Object.assign({}, editData, { title: ev.target.value })); } }),
                        h("textarea", { style: Object.assign({}, S.input, { width: "100%", minHeight: 50, marginTop: 4, boxSizing: "border-box" }), value: editData.summary, onChange: function (ev) { setEditData(Object.assign({}, editData, { summary: ev.target.value })); } }),
                        h("button", { type: "button", style: S.btnPrimary, disabled: busy, onClick: saveEdit }, "保存卷")
                      ) : null
                    );
                  });
                })
              ) : null
            ) : null,
            ms && ms.world ? h("div", { style: Object.assign({}, S.card, { marginTop: 12 }) },
              h("div", { style: S.cardTitle }, "记忆神殿"),
              mmem ? h("div", { style: S.hint }, "短期 " + mmem.stats.short + " · 中期 " + mmem.stats.medium + " · 长期 " + mmem.stats.long + " · 归档 " + (mmem.stats.archive.short + mmem.stats.archive.medium + mmem.stats.archive.long) + " · 可回滚步数 " + mmem.stats.history) : h("div", { style: S.hint }, "记忆文件尚未建立"),
              h("div", { style: Object.assign({}, S.actions, { marginTop: 10 }) },
                h("button", { type: "button", style: S.btn, disabled: busy, onClick: function () { manageCall({ action: "memory_op", op: "compact" }, "已压缩归档记忆"); } }, "压缩归档"),
                h("button", { type: "button", style: S.btn, disabled: busy || !mmem || !mmem.stats.history, onClick: function () { manageCall({ action: "memory_op", op: "rollback", args: { steps: 1 } }, "已回滚上一次记忆改动"); } }, "回滚上一次"),
                h("button", { type: "button", style: S.btn, disabled: busy || !mmem || !mmem.stats.short, onClick: function () { manageCall({ action: "memory_op", op: "clear", args: { layer: "short" } }, "已清空短期记忆（可回滚）"); } }, "清空短期记忆")
              ),
              mmem ? h("div", { style: { marginTop: 10 } },
                (mmem.longTerm || []).map(function (e) {
                  var editing = editData && editData.kind === "mem" && editData.id === e.id;
                  return h("div", { key: e.id, style: { padding: "6px 0", borderBottom: "1px solid rgba(255,255,255,0.08)" } },
                    h("div", { style: S.checkRow },
                      h("span", { style: { fontSize: 12.5, fontWeight: 500 } }, (e.name || e.id) + " · " + (e.kind || "")),
                      h("span", { style: S.hint }, e.status || ""),
                      h("button", { type: "button", style: S.btn, disabled: busy, onClick: function () { manageCall({ action: "memory_op", op: "set_status", args: { id: e.id, status: e.status === "active" ? "disabled" : "active" } }, (e.status === "active" ? "已停用记忆：" : "已启用记忆：") + (e.name || e.id)); } }, e.status === "active" ? "停用" : "启用"),
                      h("button", { type: "button", style: S.btn, disabled: busy, onClick: function () { setEditData(editing ? null : { kind: "mem", id: e.id, text: e.text || "", name: e.name || "" }); } }, editing ? "取消" : "编辑"),
                      h("button", { type: "button", style: S.btn, disabled: busy, onClick: function () { manageCall({ action: "memory_op", op: "remove", args: { id: e.id } }, "已删除记忆"); } }, "删除")
                    ),
                    h("div", { style: S.hint }, (e.text || "").slice(0, 160)),
                    editing ? h("div", { style: { marginTop: 6 } },
                      h("input", { style: Object.assign({}, S.input, { width: "100%", boxSizing: "border-box" }), placeholder: "名称（可空）", value: editData.name, onChange: function (ev) { setEditData(Object.assign({}, editData, { name: ev.target.value })); } }),
                      h("textarea", { style: Object.assign({}, S.input, { width: "100%", minHeight: 60, marginTop: 4, boxSizing: "border-box" }), value: editData.text, onChange: function (ev) { setEditData(Object.assign({}, editData, { text: ev.target.value })); } }),
                      h("button", { type: "button", style: S.btnPrimary, disabled: busy, onClick: saveEdit }, "保存记忆")
                    ) : null
                  );
                })
              ) : null
            ) : null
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
          }).concat([
            h("button", { key: "setup", type: "button", style: tab === "setup" ? S.tabActive : S.tab, onClick: function () { setTab("setup"); } }, "向导"), h("button", { key: "manage", type: "button", style: tab === "manage" ? S.tabActive : S.tab, onClick: function () { setTab("manage"); } }, "管理")
          ])),
          active ? h("div", { style: S.tabHint }, active.hint || active.subtitle || "") : null,
          setupView,
          hasModItems && !modOk ? h("div", { style: S.banner }, "游戏里还没有运行 StoryWeaver，所以「游戏内」的几项暂时只能看默认值；等游戏开起来再回来改。") : null,
          active ? h("div", { style: S.card },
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
          ) : null,
          roleView,
          diagView,
          manageView,
          (tab === "manage" || tab === "setup") ? null : h("div", { style: Object.assign({}, S.actions, { marginTop: 14 }) },
            h("button", { type: "button", style: S.btnPrimary, disabled: busy, onClick: save }, busy ? "…" : "保存并生效"),
            h("button", { type: "button", style: S.btn, disabled: busy, onClick: resetDefaults }, "恢复推荐默认值"),
            h("button", { type: "button", style: S.btn, disabled: busy, onClick: test }, "测试游戏连接"),
            h("button", { type: "button", style: S.btn, disabled: busy, onClick: testApiModel }, "测试 AI 连接"),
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
