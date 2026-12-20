    // ── 主组件 ──────────────────────────────────────────────────────────────
    const TABS = [
      ["overview", "概览"],
      ["characters", "角色"],
      ["purpose", "目的"],
      ["qq", "QQ"],
      ["companion", "陪伴"],
      ["wake", "唤醒"],
      ["modules", "模块配置"],
      ["tools", "能力总览"],
      ["tokens", "Token 额度"],
      ["advanced", "全部参数"],
      ["diag", "诊断"],
    ];
    const NAMES = { nav: "SurfCore-X" };

    // 桌面端把设置拆成「设置」「人格」两个入口：TABS 保持完整（goTab/契约都依赖），只按入口过滤显示。
    const SETTINGS_HIDDEN_TABS = ["characters", "purpose", "companion"];
    const DEFAULT_SETTINGS_TABS = TABS.filter(([id]) => !SETTINGS_HIDDEN_TABS.includes(id));

    function QQBIliWhaleSection({ initialTab, tabIds, hideNav } = {}) {
      useStyleOnce();
      const pageTitle = React.useId();
      const bodyRef = useRef(null);
      const headingRef = useRef(null);
      const focusPage = useRef(false);
      const tabIdsKey = Array.isArray(tabIds) ? tabIds.join(",") : "";
      const visibleTabs = React.useMemo(() => {
        const wanted = new Set(Array.isArray(tabIds) ? tabIds : []);
        const picked = TABS.filter(([id]) => wanted.has(id));
        return picked.length ? picked : DEFAULT_SETTINGS_TABS;
      }, [tabIdsKey]);
      const visibleIds = visibleTabs.map(([id]) => id);
      const wantedTab = visibleIds.includes(initialTab) ? initialTab : visibleIds[0];
      const [tab, setTab] = useState(wantedTab);
      const lastWantedTab = useRef(wantedTab);
      useEffect(() => {
        if (lastWantedTab.current === wantedTab) return;
        lastWantedTab.current = wantedTab;
        focusPage.current = true;
        setTab(wantedTab);
      }, [wantedTab]);
      const [cfgModule, setCfgModule] = useState("");
      const goTab = (id) => {
        if (id === tab) return;
        focusPage.current = true;
        setTab(id);
      };
      useEffect(() => {
        if (bodyRef.current) bodyRef.current.scrollTop = 0;
        if (focusPage.current && headingRef.current) {
          focusPage.current = false;
          headingRef.current.focus({ preventScroll: true });
        }
      }, [tab]);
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
      const [issues, setIssues] = useState({});
      const report = (key, issue) => setIssues((prev) => prev[key] === issue ? prev : { ...prev, [key]: issue });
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

      const toastTimer = useRef(null);
      const notify = useCallback((message) => {
        clearTimeout(toastTimer.current);
        setToastText(message);
        toastTimer.current = setTimeout(() => setToastText(""), 5000);
      }, []);
      // 让深层组件（如泛用 Field 的「浏览…」）也能弹提示，而不是静默失败。
      useEffect(() => { window.__surfcoreToast = notify; return () => { clearTimeout(toastTimer.current); delete window.__surfcoreToast; }; }, [notify]);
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
        try { applyBudget(await api("/token-budget")); report("budget", null); }
        catch (cause) { report("budget", settingsIssue({ action: "读取 Token 额度失败", cause, code: "settings.budget-load", hint: "点击「重新读取」重试。" })); }
      }, []);
      const loadOverview = useCallback(async () => {
        try { setOverview(await api("/overview")); report("overview", null); }
        catch (cause) { report("overview", settingsIssue({ action: "读取运行状态失败", cause, code: "settings.overview-load", hint: "点击「重新读取」重试。" })); }
      }, []);
      const loadConfig = useCallback(async () => {
        try {
          const r = await api("/config");
          setQq(r.qq ?? {});
          setBili(r.bili ?? {});
          setUnified(r.unified ?? {});
          setConfigStamps(r.stamps ?? null);
          setSaved(JSON.stringify({ qq: r.qq ?? {}, bili: r.bili ?? {}, unified: r.unified ?? {} }));
          report("config", null);
        } catch (cause) { report("config", settingsIssue({ action: "读取配置失败", cause, code: "settings.config-load", hint: "点击「重试」。如果仍失败，请检查 SurfCore-X 是否已在 DSH 的插件设置中启用。" })); }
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
        setBusy("save"); report("save", null);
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
            if (e.code === "CONFIG_STALE" || /CONFIG_STALE|已被别处修改/.test(String(e.message))) {
              report("save", settingsIssue({ action: "保存被拒绝", cause: e, code: "CONFIG_STALE", hint: "记下本次改动，再点击「重新读取」载入最新配置。" }));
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
          if (r.stamps) setConfigStamps(r.stamps);
          notify(`✓ 已保存${budgetDirty ? "（token 额度即时生效）" : ""}${r.bridge ? (r.bridge.ok ? "，桥接已重启" : "，桥接重启失败") : ""}${r.warnings?.length ? "（有提示）" : ""}`);
          if (r.bridge?.ok === false) report("save", settingsIssue({ action: "设置已保存，但 QQ 桥接未能重启", cause: r.bridge, code: "settings.bridge-restart", hint: "到「概览」检查桥接状态，再尝试启动。" }));
          else if (r.warnings?.length) report("save", settingsIssue({ action: "已保存，部分设置需要检查", cause: { message: r.warnings.join(" ") }, code: "settings.save-warning", hint: "按上面的提示检查相关设置。" }));
          await loadOverview();
        } catch (cause) { report("save", settingsIssue({ action: "保存失败", cause, code: "settings.save", hint: "检查刚修改的字段，再点击「保存」重试。" })); } finally { setBusy(""); }
      };
      const reload = async () => { await Promise.all([loadOverview(), loadConfig(), loadBudget()]); };
      const reloadFromFooter = async () => {
        if (dirty && !window.confirm("重新读取会替换未保存的配置改动。继续吗？")) return;
        setBusy("reload");
        try { await reload(); report("save", null); } finally { setBusy(""); }
      };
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
          goTab("memory");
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

// 顶部操作条：保存/重启/撤销/重读都收进标题右侧（用户 2026-12-13 要求，别再占底部一条）。
      const headerActions = {
        overview, dirty, busy,
        loadFailed: Boolean(issues.config),
        qqEnabled: unified?.platforms?.start?.qq !== false,
        save, reset, reload: reloadFromFooter, toastText,
      };

      if (!qq || !bili || !unified) {
        return h("div", { className: "qbw-app" },
          h("div", { className: "qbw-topbar" },
            h(SettingsHeader, headerActions),
            hideNav ? null : h(SettingsNavigation, { tab, onChange: goTab, tabs: visibleTabs })),
          h("div", { className: "qbw-main" },
            h("div", { className: "qbw-body" },
              issues.config ? h(SettingsFeedback, { issue: issues.config }) : h("div", { role: "status" }, "正在读取配置…"),
              issues.config ? h(Btn, { onClick: reloadFromFooter, disabled: !!busy }, "重试") : null)));
      }

      const renderTab = () => {
        if (tab === "overview") return h(OverviewTab, { overview, reload, busy, setBusy, toast: notify, unified, setUnified: setUnifiedPath, goTab });
        if (tab === "characters") return h(CharactersTab, { overview, busy, setBusy, toast: notify, reload, goTab, unified, setUnified: setUnifiedPath });
        if (tab === "purpose") return h(PurposeTab, { qq, setQq: setQqPath, unified, setUnified: setUnifiedPath, overview, busy, setBusy, toast: notify, reload, goTab });
        if (tab === "companion") return h(CompanionTab, { goTab });
        if (tab === "qq") return h(QQTab, { cfg: qq, set: setQqPath, admin: unified?.admin ?? {}, setAdmin, unified, setUnified: setUnifiedPath, overview, busy, setBusy, toast: notify, reload, goTab });
        if (tab === "bili") return h(BiliTab, { cfg: bili, set: setBiliPath, qq: normalizedQq, setQqPath, admin: unified?.admin ?? {}, setAdmin, unified, setUnified: setUnifiedPath, qqPrivate: normalizedQq?.allow?.private ?? [], qqAllowAll: normalizedQq?.allowAllWhenEmpty === true, overview, busy, setBusy, toast: notify, reload });
        if (tab === "watch") return h(WatchTab, { busy, setBusy, toast: notify, goTab });
        if (tab === "tokens") return h(TokenTab, { budget, limits: limitDraft, onChange: setLimitDraft, disabled: !!busy, alertedToday: tokenAlerted, onSave: () => save(false), busy, toast: notify });
        if (tab === "mc") return h(McTab, { toast: notify });
        if (tab === "wake") return h(WakeTab, { toast: notify });
        if (tab === "voice") return h(VoiceTab, { toast: notify });
        if (tab === "tools") return h(ToolsTab, {});
        if (tab === "modules") return h(ModulesTab, {
        toast: notify, busy, setBusy,
        subs: {
          voice: () => h(VoiceTab, { toast: notify }),
          bili: () => h(BiliTab, { cfg: bili, set: setBiliPath, qq: normalizedQq, setQqPath, admin: unified?.admin ?? {}, setAdmin, unified, setUnified: setUnifiedPath, qqPrivate: normalizedQq?.allow?.private ?? [], qqAllowAll: normalizedQq?.allowAllWhenEmpty === true, overview, busy, setBusy, toast: notify, reload }),
          watch: () => h(WatchTab, { busy, setBusy, toast: notify, goTab }),
          memory: () => h(MemoryTab, { qq: normalizedQq, unified, setUnified: setUnifiedPath, overview, busy, setBusy, toast: notify, reload }),
          mc: () => h(McTab, { toast: notify }),
        },
      });
        if (tab === "memory") return h(MemoryTab, { qq: normalizedQq, unified, setUnified: setUnifiedPath, overview, busy, setBusy, toast: notify, reload });
        if (tab === "advanced") return h(AdvancedTab, { qq: normalizedQq, bili, unified: normalizedUnified, setQqPath, setBiliPath, setUnifiedPath, busy });
        if (tab === "diag") return h(DiagnosticsTab, { busy, setBusy, toast: notify, reload });
        return null;
      };

      const label = TABS.find(([id]) => id === tab)?.[1];
      return h(React.Fragment, null,
        h("div", { className: "qbw-app" },
          h("div", { className: "qbw-topbar" },
            h(SettingsHeader, headerActions),
            hideNav ? null : h(SettingsNavigation, { tab, onChange: goTab, tabs: visibleTabs })),
          h("div", { className: "qbw-main" },
            h("section", { className: "qbw-body", ref: bodyRef, "aria-labelledby": pageTitle },
              h("h3", { className: "qbw-page-title", id: pageTitle, ref: headingRef, tabIndex: -1 }, label),
              Object.entries(issues).map(([key, issue]) => h(SettingsFeedback, { key, issue })),
              renderTab()))),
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
              h(Btn, { onClick: () => { goTab("tokens"); setTokenAlert(null); } }, "去调高额度"),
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
              h(Btn, { kind: "qbw-btn2", onClick: () => { goTab("memory"); setMemoryAlert(null); } }, "去记忆页看看"),
              h(Btn, { kind: "qbw-btn2", onClick: () => dismissMemoryAlert(false) }, "2 小时后再提醒"),
              h(Btn, { kind: "qbw-btn2", onClick: () => dismissMemoryAlert(true) }, "本次不再提醒")))) : null,
      );
    }

    // ── 渲染护栏 ────────────────────────────────────────────────────────────
    // 设置页任何一处抛错，原来整块面板会变成空白、且浏览器控制台谁也看不到。
    // 这里把异常接住，直接画在面板里（红字 + 前几行栈），用户能复制给助手定位。
    class SettingsErrorBoundary extends React.Component {
      constructor(props) {
        super(props);
        this.state = { error: null };
      }

      static getDerivedStateFromError(error) {
        return { error };
      }

      componentDidCatch(error, info) {
        try { console.error("[surfcore] 设置页渲染失败", error, info); } catch {}
      }

      render() {
        const error = this.state?.error;
        if (!error) return this.props.children;
        const stack = String(error?.stack || error?.message || error).split("\n").slice(0, 8).join("\n");
        return h("div", { className: "qbw-app" },
          h("header", { className: "qbw-head" },
            h("div", null,
              h("p", { className: "qbw-kicker" }, "DEEPSEEK HARNESS · SURFCORE-X"),
              h("h2", { className: "qbw-title" }, "设置页渲染失败"))),
          h("div", { className: "qbw-body" },
            h("div", { className: "qbw-dangerbox", role: "alert" },
              h("strong", null, String(error?.message || error)),
              h("pre", { style: { whiteSpace: "pre-wrap", wordBreak: "break-word", fontSize: "11px", lineHeight: "16px", margin: "8px 0 0" } }, stack)),
            h("p", { style: { marginTop: "10px", color: "var(--dsw-alias-label-tertiary)" } },
              "把上面的报错发给助手即可定位；按 Ctrl+R 刷新页面可重试。")));
      }
    }

    function SurfCoreSection(props) {
      return h(SettingsErrorBoundary, null, h(QQBIliWhaleSection, props));
    }

    const inject = ["slots"];
    const NS = "surfcore";

    function apply(ctx) {
      ctx.effect(
        () =>
          ctx.slots.inject("settings.section", () =>
            ctx.slots.register(
              { name: "settings.section", id: NS, order: 7, label: () => NAMES.nav },
              SurfCoreSection,
            ),
            "surfcore: settings section",
          ),
        "surfcore: settings section",
      );
    }

    exports.apply = apply;
    exports.inject = inject;
    exports.QQBIliWhaleSection = QQBIliWhaleSection;
    exports.QQ_FIELDS = QQ_FIELDS;
    exports.BILI_FIELDS = BILI_FIELDS;
    exports.QQ_BILI_SHARE_FIELDS = QQ_BILI_SHARE_FIELDS;
    // 仅供 Node 契约测试验证路径归一化；浏览器运行时不使用。
    exports.__test = { pathKeys, setPath, TABS, SETTINGS_GROUPS, settingsIssue };
    return module.exports;
  },
});
