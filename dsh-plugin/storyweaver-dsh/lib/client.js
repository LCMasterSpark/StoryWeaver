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
        runDir: String(v.runDir == null ? "" : v.runDir),
        tokenInput: "",
        wakerEnabled: v.wakerEnabled !== false,
        wakeTypes: Array.isArray(v.wakeTypes) ? v.wakeTypes.join(", ") : WAKE_TYPES_DEFAULT.join(", "),
        pollMs: String(v.pollMs == null ? 5000 : v.pollMs),
        minWakeIntervalMs: String(v.minWakeIntervalMs == null ? 30000 : v.minWakeIntervalMs),
        persona: String(v.persona == null ? "" : v.persona),
        dialogueMinIntervalSeconds: String(v.dialogueMinIntervalSeconds == null ? 0 : v.dialogueMinIntervalSeconds),
        newTaskCooldownSeconds: String(v.newTaskCooldownSeconds == null ? 120 : v.newTaskCooldownSeconds),
        maxNewTasksPerWake: String(v.maxNewTasksPerWake == null ? 2 : v.maxNewTasksPerWake),
        maxNewTasksPerHour: String(v.maxNewTasksPerHour == null ? 6 : v.maxNewTasksPerHour),
        rewardRulePreset: String(v.rewardRulePreset == null ? "standard" : v.rewardRulePreset),
        learningEnabled: v.learningEnabled !== false,
        keepSpecialTags: !!v.keepSpecialTags,
        styleRole: String(v.styleRole == null ? "firekeeper" : v.styleRole),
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
      var _presets = useState([]); var presets = _presets[0]; var setPresets = _presets[1];
      var _presetId = useState("firekeeper"); var presetId = _presetId[0]; var setPresetId = _presetId[1];
      var _roles = useState([]); var roles = _roles[0]; var setRoles = _roles[1];
      var _audition = useState(null); var audition = _audition[0]; var setAudition = _audition[1];
      var _pinfo = useState(null); var pinfo = _pinfo[0]; var setPinfo = _pinfo[1];
      var _pstatus = useState({ kind: "idle", text: "" }); var pstatus = _pstatus[0]; var setPstatus = _pstatus[1];
      var _undo = useState(false); var undoAvailable = _undo[0]; var setUndoAvailable = _undo[1];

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
        api("presets", { action: "list" }).then(function (r) {
          if (!mountedRef.current) return;
          if (r && r.ok) { setPresets(r.presets || []); setRoles(r.roles || []); setUndoAvailable(!!r.undoAvailable); }
        }).catch(function () {});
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
          addSet("runDir", String(form.runDir || "").trim(), String(loaded.runDir == null ? "" : loaded.runDir));
          addSet("wakerEnabled", !!form.wakerEnabled, loaded.wakerEnabled !== false);
          var roleId = String(form.styleRole || "firekeeper");
          if (roles.length && !roles.some(function (r) { return r.id === roleId; })) throw new Error("角色卡非法");
          addSet("styleRole", roleId, String(loaded.styleRole == null ? "firekeeper" : loaded.styleRole));
          var wakeTypes = parseWakeTypes(form.wakeTypes);
          if (wakeTypes.length === 0) throw new Error("唤醒类型不能为空");
          addSet("wakeTypes", wakeTypes, Array.isArray(loaded.wakeTypes) ? loaded.wakeTypes : WAKE_TYPES_DEFAULT);
          addSet("pollMs", pollMs, Number(loaded.pollMs == null ? 5000 : loaded.pollMs));
          addSet("minWakeIntervalMs", minWake, Number(loaded.minWakeIntervalMs == null ? 30000 : loaded.minWakeIntervalMs));
          addSet("persona", String(form.persona || ""), String(loaded.persona == null ? "" : loaded.persona));
          var dial = Number(form.dialogueMinIntervalSeconds);
          if (!Number.isFinite(dial) || dial < 0 || dial > 3600) throw new Error("对话最小间隔需为 0-3600 秒");
          var taskCd = Number(form.newTaskCooldownSeconds);
          if (!Number.isFinite(taskCd) || taskCd < 0 || taskCd > 86400) throw new Error("新任务冷却需为 0-86400 秒");
          var perWake = Number(form.maxNewTasksPerWake);
          if (!Number.isInteger(perWake) || perWake < 0 || perWake > 10) throw new Error("每轮最多新任务需为 0-10 的整数");
          var perHour = Number(form.maxNewTasksPerHour);
          if (!Number.isInteger(perHour) || perHour < 0 || perHour > 100) throw new Error("每小时最多新任务需为 0-100 的整数");
          var rewardRule = String(form.rewardRulePreset || "standard");
          if (["none", "standard", "generous", "strict"].indexOf(rewardRule) < 0) throw new Error("奖励规则预设非法");
          addSet("dialogueMinIntervalSeconds", dial, Number(loaded.dialogueMinIntervalSeconds == null ? 0 : loaded.dialogueMinIntervalSeconds));
          addSet("newTaskCooldownSeconds", taskCd, Number(loaded.newTaskCooldownSeconds == null ? 120 : loaded.newTaskCooldownSeconds));
          addSet("maxNewTasksPerWake", perWake, Number(loaded.maxNewTasksPerWake == null ? 2 : loaded.maxNewTasksPerWake));
          addSet("maxNewTasksPerHour", perHour, Number(loaded.maxNewTasksPerHour == null ? 6 : loaded.maxNewTasksPerHour));
          addSet("rewardRulePreset", rewardRule, String(loaded.rewardRulePreset == null ? "standard" : loaded.rewardRulePreset));
          addSet("learningEnabled", !!form.learningEnabled, loaded.learningEnabled !== false);
          addSet("keepSpecialTags", !!form.keepSpecialTags, !!loaded.keepSpecialTags);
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

      function previewPreset() {
        if (busy) return;
        setBusy(true);
        setPstatus({ kind: "idle", text: "正在计算差异…" });
        api("presets", { action: "preview", presetId: presetId }).then(function (r) {
          if (!mountedRef.current) return;
          if (!r.ok) { setPstatus({ kind: "err", text: "预览失败：" + (r.error || "未知错误") }); return; }
          setPinfo(r);
          setPstatus({ kind: r.modError ? "err" : "idle", text: r.modError ? "mod 配置不可达：" + r.modError : (r.diff.length ? "将改动 " + r.diff.length + " 项（未套用）" : "与当前配置一致，无改动") });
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
          if (r.value) { loadedRef.current = r.value; setForm(toForm(r.value)); }
          setAudition(null);
          setUndoAvailable(!!r.undoAvailable);
          setPinfo(null);
          setPstatus({ kind: "ok", text: "已套用「" + (presetId || "") + "」：插件 " + (r.applied ? r.applied.pluginOps : 0) + " 项 · mod " + (r.applied ? r.applied.modPatch : 0) + " 项（可撤销）" });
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
          if (r.value) { loadedRef.current = r.value; setForm(toForm(r.value)); }
          setUndoAvailable(false);
          setPinfo(null);
          setPstatus({ kind: "ok", text: "已撤销上一次套用" });
        }).catch(function (e) {
          if (mountedRef.current) setPstatus({ kind: "err", text: "撤销失败：" + (e && e.message ? e.message : String(e)) });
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
              h("label", { style: S.label }, "游戏目录 runDir（可选）"),
              h("div", null,
                h("input", { style: S.input, type: "text", value: form.runDir, spellCheck: false, placeholder: "留空 = 仓库 mod/run", onChange: function (e) { patch("runDir", e.target.value); } }),
                h("div", { style: S.hint }, "快照与经验库所在的 gameDir（外部启动器/整合包样本用）；留空默认仓库 mod/run。")
              ),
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
              h("textarea", { style: Object.assign({}, S.input, { minHeight: 62, resize: "vertical" }), value: form.persona, rows: 3, onChange: function (e) { patch("persona", e.target.value); } }),
              h("label", { style: S.label }, "播报清洗（[DS] 前缀）"),
              h("label", { style: S.checkRow },
                h("input", { type: "checkbox", checked: !form.keepSpecialTags, onChange: function (e) { patch("keepSpecialTags", !e.target.checked); } }),
                h("span", null, form.keepSpecialTags ? "关闭：保留特殊标签（Dev 模式）" : "开：say/title 自动加「[DS] 」前缀并剥离特殊标签")
              ),
              h("label", { style: S.label }, "对话最小间隔（秒）"),
              h("input", { style: S.input, type: "number", min: 0, max: 3600, value: form.dialogueMinIntervalSeconds, onChange: function (e) { patch("dialogueMinIntervalSeconds", e.target.value); } }),
              h("label", { style: S.label }, "新任务冷却（秒）"),
              h("input", { style: S.input, type: "number", min: 0, max: 86400, value: form.newTaskCooldownSeconds, onChange: function (e) { patch("newTaskCooldownSeconds", e.target.value); } }),
              h("label", { style: S.label }, "每轮 / 每小时新任务上限"),
              h("div", { style: S.checkRow },
                h("input", { style: Object.assign({}, S.input, { width: 80 }), type: "number", min: 0, max: 10, value: form.maxNewTasksPerWake, onChange: function (e) { patch("maxNewTasksPerWake", e.target.value); } }),
                h("span", null, "/"),
                h("input", { style: Object.assign({}, S.input, { width: 80 }), type: "number", min: 0, max: 100, value: form.maxNewTasksPerHour, onChange: function (e) { patch("maxNewTasksPerHour", e.target.value); } }),
                h("span", { style: S.hint }, "新章写入超过上限会被拒绝")
              ),
              h("label", { style: S.label }, "奖励规则预设"),
              h("select", { style: S.input, value: form.rewardRulePreset, onChange: function (e) { patch("rewardRulePreset", e.target.value); } },
                h("option", { value: "none" }, "none · 不加奖励"),
                h("option", { value: "standard" }, "standard · 标准"),
                h("option", { value: "generous" }, "generous · 慷慨"),
                h("option", { value: "strict" }, "strict · 严格")
              ),
              h("label", { style: S.label }, "学习库"),
              h("label", { style: S.checkRow },
                h("input", { type: "checkbox", checked: !!form.learningEnabled, onChange: function (e) { patch("learningEnabled", e.target.checked); } }),
                h("span", null, form.learningEnabled ? "开（R29 起：从复盘沉淀经验）" : "关")
              )
            ),
            h("div", { style: S.actions },
              h("button", { type: "button", style: S.btnPrimary, disabled: busy, onClick: save }, busy ? "…" : "保存"),
              h("button", { type: "button", style: S.btn, disabled: busy, onClick: test }, "测试连接"),
              h("span", { style: status.kind === "ok" ? S.ok : status.kind === "err" ? S.err : S.muted }, status.text)
            )
          ),
          h("div", { style: Object.assign({}, S.card, { marginTop: 12 }) },
            h("div", { style: { marginBottom: 6, fontWeight: 600 } }, "角色卡（R41）"),
            (function () {
              if (!roles.length) return h("div", { style: S.hint }, "角色卡加载中…");
              var cur = null;
              for (var i = 0; i < roles.length; i++) if (roles[i].id === form.styleRole) cur = roles[i];
              if (!cur) cur = roles[0];
              return h("div", null,
                h("div", { style: S.grid },
                  h("label", { style: S.label }, "当前角色"),
                  h("div", null,
                    h("select", { style: Object.assign({}, S.input, { maxWidth: 340 }), value: form.styleRole, disabled: busy, onChange: function (e) { patch("styleRole", e.target.value); setAudition(null); } },
                      roles.map(function (r) { return h("option", { key: r.id, value: r.id }, r.name); })
                    ),
                    h("div", { style: S.hint }, cur.description)
                  )
                ),
                h("div", { style: { marginTop: 8, fontSize: 12.5, whiteSpace: "pre-wrap" } }, cur.persona || "（空角色：不预设口吻，留白给「附加人格 / 偏好」自填。）"),
                h("div", { style: { marginTop: 8, fontSize: 12.5 } }, h("span", { style: { opacity: 0.75 } }, "正例："), cur.positive.join("  ｜  ")),
                h("div", { style: { marginTop: 4, fontSize: 12.5 } }, h("span", { style: { opacity: 0.75 } }, "反例（禁止）："), cur.negative.join("  ｜  ")),
                h("div", { style: Object.assign({}, S.actions, { marginTop: 10 }) },
                  h("span", { style: { opacity: 0.75 } }, "试听："),
                  cur.audition.map(function (line, idx) {
                    return h("button", { key: idx, type: "button", style: S.btn, onClick: function () { setAudition({ name: cur.name, line: line }); } }, "▶ " + line);
                  })
                ),
                audition ? h("div", { style: { marginTop: 8, padding: "8px 10px", border: "1px solid #c9974e", borderRadius: 8, background: "rgba(201,151,78,0.12)" } },
                  h("span", { style: { opacity: 0.75, fontSize: 12 } }, audition.name + " · 试听  "),
                  h("span", null, audition.line)
                ) : null
              );
            })()
          ),
          h("div", { style: Object.assign({}, S.card, { marginTop: 12 }) },
            h("div", { style: { marginBottom: 6, fontWeight: 600 } }, "一键风格预设"),
            h("div", { style: Object.assign({}, S.hint, { marginBottom: 8 }) }, "只改玩法与风格参数（唤醒 / 对话 / 任务节奏 / 奖励规则 / 播报清洗），不改连接项与语言。"),
            h("div", { style: S.checkRow },
              h("select", { style: Object.assign({}, S.input, { maxWidth: 340 }), value: presetId, disabled: busy, onChange: function (e) { setPresetId(e.target.value); setPinfo(null); setPstatus({ kind: "idle", text: "" }); } },
                presets.map(function (p) { return h("option", { key: p.id, value: p.id }, p.name + " — " + p.description); })
              ),
              h("button", { type: "button", style: S.btn, disabled: busy || !presets.length, onClick: previewPreset }, "预览差异"),
              h("button", { type: "button", style: S.btnPrimary, disabled: busy || !presets.length, onClick: applyPreset }, "套用"),
              h("button", { type: "button", style: S.btn, disabled: busy || !undoAvailable, onClick: undoPreset }, "撤销上一次")
            ),
            (function () {
              var cur = null;
              for (var i = 0; i < presets.length; i++) if (presets[i].id === presetId) cur = presets[i];
              if (!cur || !cur.warning) return null;
              return h("div", { style: { marginTop: 8, color: "#e5a13b", fontSize: 12.5 } }, "⚠ " + cur.warning);
            })(),
            pinfo ? h("div", { style: { marginTop: 8 } },
              h("div", { style: { fontSize: 12.5, opacity: 0.8, marginBottom: 4 } }, "差异预览（" + (pinfo.diff ? pinfo.diff.length : 0) + " 项）"),
              pinfo.diff && pinfo.diff.length ? pinfo.diff.map(function (d, idx) {
                return h("div", { key: idx, style: { fontSize: 12.5, fontFamily: "monospace" } },
                  (d.surface === "mod" ? "[mod] " : "[插件] ") + d.key + ": " + JSON.stringify(d.from) + " → " + JSON.stringify(d.to));
              }) : h("div", { style: S.hint }, "与当前配置一致，没有需要改动的项。"),
              pinfo.modError ? h("div", { style: S.err }, "mod 配置不可达：" + pinfo.modError) : null
            ) : null,
            h("div", { style: Object.assign({}, S.actions, { marginTop: 10 }) },
              h("span", { style: pstatus.kind === "ok" ? S.ok : pstatus.kind === "err" ? S.err : S.muted }, pstatus.text)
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
