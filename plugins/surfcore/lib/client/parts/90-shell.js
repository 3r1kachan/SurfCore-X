    // ── 会话标题栏开关：SnowLuma / QQ 桥接 / QQ 语音 ───────────────────────
    // 挂 conversation.session.header.utilities（和 dsh-better-sidebar 同一个插槽）：
    // 侧边栏没有宽度变量，用 shell.overlay 定位会压到它，所以不放浮层。
    function BridgePills() {
      useStyleOnce();
      const [svc, setSvc] = useState(null);
      const [busy, setBusy] = useState("");
      const loadAll = useCallback(async () => {
        try { setSvc(await api("/services")); } catch { /* 桥接没起也要能点 */ }
      }, []);
      useEffect(() => {
        loadAll();
        const id = setInterval(() => { if (!document.hidden) loadAll(); }, 10000);
        return () => clearInterval(id);
      }, [loadAll]);
      const items = svc?.items ?? [];
      const svcOf = (id) => items.find((x) => x.id === id) ?? {};
      const bridge = svcOf("bridge");
      const snowOn = Boolean(svcOf("snowluma").alive);
      const bridgeOn = Boolean(bridge.alive && bridge.bridgeOk !== false);
      const edgeOn = Boolean(svcOf("tts-edge").alive);
      const breezeOn = Boolean(svcOf("tts-breeze").alive);
      const voiceOn = edgeOn || breezeOn;
      const runSteps = async (tag, steps) => {
        if (busy) return;
        setBusy(tag);
        try {
          for (const [id, action] of steps) {
            try { await api("/services", { method: "POST", body: { id, action } }); } catch { /* 单个失败不挡后面 */ }
          }
        } finally {
          setBusy("");
          await loadAll();
        }
      };
      const toggleSnow = () => runSteps("snow", snowOn ? [["snowluma", "stop"]] : [["snowluma", "start"]]);
      const toggleBridge = () => runSteps("bridge", bridgeOn ? [["bridge", "stop"]] : [["bridge", "start"]]);
      const toggleVoice = () => runSteps("voice", voiceOn
        ? [["tts-breeze", "stop"], ["tts-edge", "stop"]]
        : [["tts-edge", "start"], ["tts-breeze", "start"]]);
      const pill = (key, on, text, title, onClick, loading) => h("button", {
        key,
        onClick,
        title,
        disabled: Boolean(busy),
        style: {
          display: "inline-flex",
          alignItems: "center",
          gap: "6px",
          height: "24px",
          padding: "0 9px",
          borderRadius: "999px",
          cursor: busy ? "default" : "pointer",
          fontSize: "12px",
          lineHeight: 1,
          whiteSpace: "nowrap",
          border: `1px solid ${on ? "rgba(91,201,127,0.62)" : "var(--dsw-alias-border, rgba(128,128,128,0.42))"}`,
          background: on ? "rgba(91,201,127,0.16)" : "transparent",
          color: "inherit",
          opacity: loading ? 0.6 : 1,
        },
      },
      h("span", { style: { color: on ? "#5bc97f" : "var(--dsw-alias-label-secondary, #8a8a8a)", fontSize: "10px" } }, on ? "●" : "○"),
      text);
      return h("div", { style: { display: "inline-flex", gap: "6px", marginLeft: "8px", flexWrap: "wrap" } },
        pill("snow", snowOn, "SnowLuma", snowOn ? "点击停止 SnowLuma 网关（3000）" : "点击启动 SnowLuma 网关（3000）；桥接和语音都靠它", toggleSnow, busy === "snow"),
        pill("bridge", bridgeOn, "QQ 桥接", bridgeOn ? "点击停止 QQ 桥接（3100）" : "点击启动 QQ 桥接（3100）；需要 SnowLuma 已在线", toggleBridge, busy === "bridge"),
        pill("voice", voiceOn, "QQ 语音", voiceOn ? `点击停止两个音色服务（本地 ${edgeOn ? "开" : "关"} / 云端 ${breezeOn ? "开" : "关"}）` : "点击启动两个音色服务（本地 8765 + 云端 8767）", toggleVoice, busy === "voice"));
    }

    // ── 主组件 ──────────────────────────────────────────────────────────────
    const TABS = [
      ["overview", "概览"],
      ["characters", "角色"],
      ["purpose", "目的"],
      ["qq", "QQ"],
      ["companion", "陪伴"],
      ["wake", "唤醒"],
      ["voice", "语音"],
      ["bili", "B站"],
      ["watch", "观看历史"],
      ["modules", "模块"],
      ["tools", "能力总览"],
      ["memory", "记忆"],
      ["tokens", "Token 额度"],
      ["advanced", "全部参数"],
      ["diag", "诊断"],
    ];
    const NAMES = { nav: "SurfCore-X" };

    function QQBIliWhaleSection() {
      useStyleOnce();
      const [tab, setTab] = useState("overview");
      const [overview, setOverview] = useState(null);
      const [qq, setQq] = useState(null);
      // 加载时的配置版本戳：保存时回传，防止把别人刚改的配置整份覆盖（2026-10-29）
      const [configStamps, setConfigStamps] = useState(null);
      const [bili, setBili] = useState(null);
      const [unified, setUnified] = useState(null);
      const [saved, setSaved] = useState("");
      const [busy, setBusy] = useState("");
      // 浮层文案（字符串）。真正的通知函数叫 notify —— 两者别同名，否则会被误当函数传（2026-10-30）。
      const [toastText, setToastText] = useState("");
      const [err, setErr] = useState("");
      // 记忆卡容量弹窗：80/90/100% 三档；页面开着时每分钟查一次（用户不一定停在「记忆」页）。
      const [memoryAlert, setMemoryAlert] = useState(null);
      const memorySnoozeRef = useRef(0);
      // 每日 token 额度：budget 是服务端快照（用量/比例/提醒），limitDraft 是本地可编辑额度。
      // 轮询只更新 budget，不覆盖用户正在改的 limitDraft；只有 draft 和上次保存值一致时才同步。
      const [budget, setBudget] = useState(null);
      const [limitDraft, setLimitDraft] = useState(null);
      const [tokenAlert, setTokenAlert] = useState(null);
      const [tokenAlerted, setTokenAlerted] = useState(null);
      const budgetRef = useRef(null);

      const notify = (message) => {
        setToastText(message);
        setTimeout(() => setToastText(""), 4000);
      };
      // 让深层组件（如泛用 Field 的「浏览…」）也能弹提示，而不是静默失败。
      useEffect(() => { window.__surfcoreToast = notify; return () => { delete window.__surfcoreToast; }; }, []);
      const applyBudget = (r) => {
        const previousLimits = budgetRef.current?.limits;
        budgetRef.current = r;
        setBudget(r);
        setTokenAlerted(r.alertedToday ?? null);
        if (r.alert) setTokenAlert(r.alert);
        setLimitDraft((prev) => {
          if (!prev) return r.limits;
          const dirtyNow = JSON.stringify(prev) !== JSON.stringify(previousLimits);
          return dirtyNow ? prev : r.limits;
        });
      };
      const loadBudget = useCallback(async () => {
        try { applyBudget(await api("/token-budget")); }
        catch (e) { setErr(`读取 token 额度失败：${e.message}`); }
      }, []);
      const loadOverview = useCallback(async () => {
        try { const r = await api("/overview"); setOverview(r); } catch (e) { setErr(`读取概览失败：${e.message}`); }
      }, []);
      const loadConfig = useCallback(async () => {
        setErr("");
        try {
          const r = await api("/config");
          setQq(r.qq ?? {});
          setBili(r.bili ?? {});
          setUnified(r.unified ?? {});
          setConfigStamps(r.stamps ?? null);
          setSaved(JSON.stringify({ qq: r.qq ?? {}, bili: r.bili ?? {}, unified: r.unified ?? {} }));
        } catch (e) { setErr(`读取配置失败：${e.message}`); }
      }, []);
      useEffect(() => { loadOverview(); loadConfig(); loadBudget(); }, [loadOverview, loadConfig, loadBudget]);

      // 额度页开着时每 30 秒对一次用量；80% 提醒由服务端保证「每天只给第一次」。
      useEffect(() => {
        const timer = setInterval(() => { void loadBudget(); }, 30_000);
        return () => clearInterval(timer);
      }, [loadBudget]);

      useEffect(() => {
        let stop = false;
        const check = async () => {
          try {
            const r = await api("/memory-card");
            if (stop) return;
            if (r.enabled === false) { setMemoryAlert(null); return; }
            // 同一个开关管两处提醒：QQ 私聊（后端 notifyOwnerIfNeeded）和这里的设置页弹窗。
            // 关掉「容量告警提醒我」就彻底安静，不能只关一半（2026-12-12 用户要求）。
            if (r.config?.notifyOwner === false) { setMemoryAlert(null); return; }
            const s = r.status ?? {};
            const level = Math.max(Number(s.level) || 0, Number(s.alertLevel) || 0);
            const acknowledged = Number(s.acknowledgedLevel) || 0;
            if (level > acknowledged && Date.now() > memorySnoozeRef.current) {
              setMemoryAlert({ ...s, level });
            } else {
              setMemoryAlert(null);
            }
          } catch {}
        };
        check();
        const timer = setInterval(check, 60_000);
        return () => { stop = true; clearInterval(timer); };
      }, []);

      const setQqPath = (path, value) => setQq((c) => { const next = clone(c ?? {}); setPath(next, path, value); return next; });
      const setBiliPath = (path, value) => setBili((c) => { const next = clone(c ?? {}); setPath(next, path, value); return next; });
      const setUnifiedPath = (path, value) => setUnified((c) => { const next = clone(c ?? {}); setPath(next, path, value); return next; });
      // 管理员卡片：QQ 和 B站 两个标签页改的是同一个 unified.admin。
      const setAdmin = (next) => setUnifiedPath(["admin"], next);
      const budgetDirty = Boolean(limitDraft && budget && JSON.stringify(limitDraft) !== JSON.stringify(budget.limits));
      const dirty = qq && bili && unified && (JSON.stringify({ qq, bili, unified }) !== saved || budgetDirty);

      // biliToQq 开关在 MemoryTab 里通过 unified.__biliToQqToggle 过渡；这里在保存前把它落到 QQ 配置。
      const normalizedQq = useMemo(() => {
        if (!qq) return qq;
        const next = clone(qq);
        const toggle = unified?.__biliToQqToggle;
        if (typeof toggle === "boolean") {
          next.biliBridge = next.biliBridge ?? {};
          next.biliBridge.enabled = true;
          next.biliBridge.memory = { ...(next.biliBridge.memory ?? {}), enabled: toggle };
        }
        return next;
      }, [qq, unified]);
      const normalizedUnified = useMemo(() => {
        if (!unified) return unified;
        const next = clone(unified);
        delete next.__biliToQqToggle;
        return next;
      }, [unified]);

      const save = async (restartBridge = false) => {
        setBusy("save"); setErr("");
        try {
          if (budgetDirty && limitDraft) {
            const b = await api("/token-budget", { method: "POST", body: { limits: limitDraft } });
            applyBudget(b);
            setLimitDraft(b.limits);
          }
          let r;
          try {
            r = await api("/config", { method: "POST", body: { qq: normalizedQq, bili, unified: normalizedUnified, restartBridge, baseStamp: configStamps } });
          } catch (e) {
            // 409：配置在加载后被别处改过。不要盲目覆盖 —— 提示重新读取。
            if (/CONFIG_STALE|已被别处修改/.test(String(e.message))) {
              setErr(`保存被拒绝：${e.message}。请点「重新读取」后再改。`);
              notify(`⚠️ ${e.message}`);
              return;
            }
            throw e;
          }
          if (r.qq) setQq(r.qq);
          if (r.bili) setBili(r.bili);
          if (r.unified) setUnified(r.unified);
          const nextSaved = JSON.stringify({ qq: r.qq ?? normalizedQq, bili: r.bili ?? bili, unified: r.unified ?? normalizedUnified });
          setSaved(nextSaved);
          notify(`✓ 已保存${budgetDirty ? "（token 额度即时生效）" : ""}${r.bridge ? (r.bridge.ok ? "，桥接已重启" : "，桥接重启失败") : ""}${r.warnings?.length ? "（有提示）" : ""}`);
          if (r.warnings?.length) setErr(r.warnings.join(" "));
          await loadOverview();
        } catch (e) { setErr(`保存失败：${e.message}`); } finally { setBusy(""); }
      };
      const reload = async () => { await loadOverview(); await loadConfig(); await loadBudget(); };
      const reset = () => {
        setQq(JSON.parse(saved).qq);
        setBili(JSON.parse(saved).bili);
        setUnified(JSON.parse(saved).unified);
        if (budgetRef.current?.limits) setLimitDraft(budgetRef.current.limits);
        notify("已撤销未保存的改动");
      };

      // 容量弹窗的三个出口：立即压缩 / 2 小时后再提醒 / 本次不再提醒（确认到当前档位）。
      const compressMemoryCardNow = async () => {
        setBusy("mc-alert");
        try {
          const r = await api("/memory-card", { method: "POST", body: { action: "compact", targetRatio: 0.8 } });
          notify(`✓ 记忆卡已压缩（降级 ${r.steps ?? 0} 档）`);
          setMemoryAlert(null);
          setTab("memory");
          await loadOverview();
        } catch (e) { notify(`✗ ${e.message}`); } finally { setBusy(""); }
      };
      const dismissMemoryAlert = async (acknowledge) => {
        const level = Number(memoryAlert?.level) || 0;
        setMemoryAlert(null);
        if (!acknowledge) {
          memorySnoozeRef.current = Date.now() + 2 * 60 * 60 * 1000;
          return;
        }
        try { await api("/memory-card", { method: "POST", body: { action: "ack", level } }); } catch {}
      };

      if (!qq || !bili || !unified) {
        return h("div", { className: "qbw-app" },
          h("div", { className: "qbw-head" }, h("p", { className: "qbw-kicker" }, "DeepSeek Harness · SurfCore-X"), h("h3", { className: "qbw-title" }, "SurfCore-X"), h("p", { className: "qbw-sub" }, "正在读取配置…")),
          h("div", { className: "qbw-body" }, err ? h("div", { className: "qbw-err" }, err) : h("div", { className: "qbw-hint" }, "读取中…")),
          h("div", { className: "qbw-foot" }, h(Btn, { onClick: reload, disabled: !!busy }, "重试")));
      }

      const bridge = overview?.bridge ?? {};
      const biliStatus = overview?.bili ?? {};
      const platformStart = overview?.platformStart ?? {};
      const qqStart = platformStart.qq !== false;
      const biliStart = platformStart.bili !== false;
      const active = (id) => tab === id;
      const renderTab = () => {
        if (tab === "overview") return h(OverviewTab, { overview, reload, busy, setBusy, toast: notify, unified, setUnified: setUnifiedPath, goTab: setTab });
        if (tab === "characters") return h(CharactersTab, { overview, busy, setBusy, toast: notify, reload, goTab: setTab, unified, setUnified: setUnifiedPath });
        if (tab === "purpose") return h(PurposeTab, { qq, setQq: setQqPath, unified, setUnified: setUnifiedPath, overview, busy, setBusy, toast: notify, reload, goTab: setTab });
        if (tab === "companion") return h(CompanionTab, { goTab });
        if (tab === "qq") return h(QQTab, { cfg: qq, set: setQqPath, admin: unified?.admin ?? {}, setAdmin, unified, setUnified: setUnifiedPath, overview, busy, setBusy, toast: notify, reload, goTab: setTab });
        if (tab === "bili") return h(BiliTab, { cfg: bili, set: setBiliPath, qq: normalizedQq, setQqPath, admin: unified?.admin ?? {}, setAdmin, unified, setUnified: setUnifiedPath, qqPrivate: normalizedQq?.allow?.private ?? [], qqAllowAll: normalizedQq?.allowAllWhenEmpty === true, overview, busy, setBusy, toast: notify, reload });
        if (tab === "watch") return h(WatchTab, { busy, setBusy, toast: notify, goTab });
        if (tab === "tokens") return h(TokenTab, { budget, limits: limitDraft, onChange: setLimitDraft, disabled: !!busy, alertedToday: tokenAlerted, onSave: () => save(false), busy, toast: notify });
            if (tab === "wake") return h(WakeTab, { toast: notify });
      if (tab === "voice") return h(VoiceTab, { toast: notify });
        if (tab === "tools") return h(ToolsTab, {});
        if (tab === "modules") return h(ModulesTab, { toast: notify, busy, setBusy });
        if (tab === "memory") return h(MemoryTab, { qq: normalizedQq, unified, setUnified: setUnifiedPath, overview, busy, setBusy, toast: notify, reload });
        if (tab === "advanced") return h(AdvancedTab, { qq: normalizedQq, bili, unified: normalizedUnified, setQqPath, setBiliPath, setUnifiedPath, busy });
        if (tab === "diag") return h(DiagnosticsTab, { busy, setBusy, toast: notify, reload });
        return null;
      };

      return h("div", { className: "qbw-app" },
        h("div", { className: "qbw-head" },
          h("p", { className: "qbw-kicker" }, "DeepSeek Harness · SurfCore-X"),
          h("h3", { className: "qbw-title" }, "SurfCore-X",
            h("span", { className: "qbw-dots" },
              h(StatusDot, { ok: qqStart && bridge.running && bridge.ok, warn: qqStart && bridge.running && !bridge.ok }, qqStart ? "QQ" : "QQ 关"),
              h(StatusDot, { ok: biliStart && Boolean(biliStatus.available), warn: biliStart && Boolean(biliStatus.enabled) }, biliStart ? "B站" : "B站 关"),
              h(StatusDot, { ok: biliStart && overview?.scheduler?.running }, biliStart ? "生物钟" : "生物钟关"))),
          h("p", { className: "qbw-sub" }, "SurfCore-X · 一个窗口：QQ 桥接与聊天、B站、语音、记忆卡、文件与截图。")),
        h("div", { className: "qbw-tabs" }, TABS.map(([id, label]) => h("button", {
          key: id, className: "qbw-tab" + (active(id) ? " on" : ""), onClick: () => setTab(id),
        }, label))),
        h("div", { className: "qbw-body" },
          err ? h("div", { className: "qbw-err", style: { marginBottom: "8px" } }, err) : null,
          renderTab()),
        h("div", { className: "qbw-foot" },
          h(Btn, { onClick: () => save(false), disabled: !!busy || !dirty }, busy === "save" ? "保存中…" : "保存"),
          h(Btn, { kind: "qbw-btn2", onClick: () => save(true), disabled: !!busy || unified?.platforms?.start?.qq === false, title: unified?.platforms?.start?.qq === false ? "QQ 启动开关已关闭；先打开再重启" : undefined }, "保存并重启 QQ 桥接"),
          h(Btn, { kind: "qbw-btn2", onClick: reset, disabled: !!busy || !dirty }, "撤销改动"),
          h(Btn, { kind: "qbw-btn2", onClick: reload, disabled: !!busy }, "重新读取"),
          h("span", { className: "spacer" }),
          dirty ? h("span", { className: "qbw-dirty" }, "● 有改动还没保存（改了不点保存 = 没生效）") : h("span", { className: "qbw-ok" }, "已保存"),
          toastText ? h("span", { style: { marginLeft: "10px", color: "var(--dsw-alias-label-secondary)" } }, toastText) : null),
        tokenAlert ? h("div", { className: "qbw-modal-backdrop", onClick: (e) => { if (e.target === e.currentTarget) setTokenAlert(null); } },
          h("div", { className: "qbw-modal" },
            h("h3", null, "⚠️ 今日 token 额度已用到 80%"),
            h("p", null, `今天是 ${tokenAlert.day ?? "—"}，下面这些额度已经到 80%：`),
            h("div", null, (tokenAlert.items ?? []).map((item, index) => h("div", { key: `${item.scope}-${item.unit}-${index}`, className: "qbw-kv" },
              h("span", null, `${item.scopeLabel ?? item.scope}（${item.unitLabel ?? item.unit}）`),
              h("span", null, `${fmtBudgetValue(item.used, item.unit)} / ${fmtBudgetValue(item.limit, item.unit)} · ${fmtPercent(item.ratio)}`)))),
            h("p", { style: { marginTop: "10px" } },
              "这是今天的第一次额度提醒，也是今天唯一一次。接下来不管 QQ、B站、其他分项还是 SurfCore-X 总额再到 80%，都不会再弹窗；你可以在「Token 额度」页随时看实时用量。到了 100% 才会真正停：QQ 分项到顶就停 QQ 唤醒，B站 分项到顶就停 B站 叫醒；总额到顶两边一起停。"),
            h("div", { className: "qbw-actions" },
              h(Btn, { onClick: () => { setTab("tokens"); setTokenAlert(null); } }, "去调高额度"),
              h(Btn, { kind: "qbw-btn2", onClick: () => setTokenAlert(null) }, "知道了")))) : null,
        memoryAlert ? h("div", { className: "qbw-modal-backdrop", onClick: (e) => { if (e.target === e.currentTarget) dismissMemoryAlert(false); } },
          h("div", { className: "qbw-modal" },
            h("h3", null, "🧠 记忆卡快满了"),
            h("p", null, `记忆卡已经用到 ${memoryAlert.percent ?? 0}%（${memoryAlert.chars ?? 0}/${memoryAlert.maxChars ?? 0} 字）。`),
            h("div", { className: "qbw-meter " + ((memoryAlert.level ?? 0) >= 2 ? "bad" : "warn") },
              h("i", { style: { width: `${Math.min(100, Number(memoryAlert.percent) || 0)}%` } })),
            h("p", null, "继续增长会挤掉提示词预算。压缩只会把最不重要的旧记忆先变模糊，置顶的、和主人相关的重要记忆不会动。"),
            h("div", { className: "qbw-actions" },
              h(Btn, { onClick: compressMemoryCardNow, disabled: !!busy }, busy === "mc-alert" ? "压缩中…" : "立即压缩到 80%"),
              h(Btn, { kind: "qbw-btn2", onClick: () => { setTab("memory"); setMemoryAlert(null); } }, "去记忆页看看"),
              h(Btn, { kind: "qbw-btn2", onClick: () => dismissMemoryAlert(false) }, "2 小时后再提醒"),
              h(Btn, { kind: "qbw-btn2", onClick: () => dismissMemoryAlert(true) }, "本次不再提醒")))) : null,
      );
    }

    const inject = ["slots"];
    const NS = "surfcore";

    function apply(ctx) {
      ctx.effect(
        () =>
          ctx.slots.inject("settings.section", () =>
            ctx.slots.register(
              { name: "settings.section", id: NS, order: 7, label: () => NAMES.nav },
              QQBIliWhaleSection,
            ),
            "surfcore: settings section",
          ),
        "surfcore: settings section",
      );
      // 会话标题栏的两个开关（QQ 聊天含语音）。插槽由宿主声明，
      // 这里只 inject + register；宿主没声明时 inject 会是空操作，不影响设置页。
      ctx.effect(
        () =>
          ctx.slots.inject("conversation.session.header.utilities", () =>
            ctx.slots.register(
              { name: "conversation.session.header.utilities", id: `${NS}-bridge-pills`, order: 40, label: () => "桥接开关" },
              BridgePills,
            ),
            "surfcore: session header pills",
          ),
        "surfcore: session header pills",
      );
    }

    exports.apply = apply;
    exports.inject = inject;
    exports.QQBIliWhaleSection = QQBIliWhaleSection;
    exports.QQ_FIELDS = QQ_FIELDS;
    exports.BILI_FIELDS = BILI_FIELDS;
    exports.QQ_BILI_SHARE_FIELDS = QQ_BILI_SHARE_FIELDS;
    // 仅供 Node 契约测试验证路径归一化；浏览器运行时不使用。
    exports.__test = { pathKeys, setPath };
    return module.exports;
  },
});
