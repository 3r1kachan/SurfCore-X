    // ── 模块（2026-11-29）：核心之外的功能都在这里，可随时装卸 ──────────────
    // 表单完全由后端返回的 schema 驱动：新加一个模块，前端一行都不用改。
    function ModuleField({ field, value, onChange }) {
      if (field.type === "boolean") {
        return h("label", { style: { display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" } },
          h("input", { type: "checkbox", checked: value === true, onChange: (e) => onChange(e.target.checked) }),
          h("span", null, field.label),
          field.hint ? h("span", { className: "qbw-hint" }, field.hint) : null);
      }
      if (field.type === "enum") {
        return h("div", { style: { marginBottom: "8px" } },
          h("div", { style: { marginBottom: "3px" } }, field.label),
          h("select", {
            className: "qbw-input",
            value: value ?? field.default ?? "",
            onChange: (e) => onChange(e.target.value),
          }, (field.options ?? []).map((opt) => h("option", { key: String(opt.value), value: opt.value }, opt.label))),
          field.hint ? h("div", { className: "qbw-hint" }, field.hint) : null);
      }
      const isJson = field.type === "json" || field.type === "list";
      const shown = isJson && value && typeof value === "object" ? JSON.stringify(value) : (value ?? "");
      const control = field.multiline || isJson
        ? h("textarea", {
          className: "qbw-input", rows: isJson ? 3 : 4, value: String(shown),
          placeholder: field.placeholder ?? "", onChange: (e) => onChange(e.target.value),
        })
        : h("input", {
          className: "qbw-input",
          type: field.secret ? "password" : "text",
          value: String(shown),
          placeholder: field.secret ? "已保存（不改就留 ***）" : (field.placeholder ?? ""),
          onChange: (e) => onChange(e.target.value),
        });
      return h("div", { style: { marginBottom: "8px" } },
        h("div", { style: { marginBottom: "3px" } }, field.label, field.unit ? `（${field.unit}）` : ""),
        control,
        field.hint ? h("div", { className: "qbw-hint" }, field.hint) : null);
    }

    function ModulesTab({ toast, busy, setBusy }) {
      useStyleOnce();
      const [data, setData] = useState(null);
      const [open, setOpen] = useState({});
      const [showAdvanced, setShowAdvanced] = useState(false);
      const [draft, setDraft] = useState({});
      const [dirs, setDirs] = useState(null);
      const [err, setErr] = useState("");
      const [installPath, setInstallPath] = useState("");
      const [overwrite, setOverwrite] = useState(false);
      const load = useCallback(async () => {
        try {
          const [r, d] = await Promise.all([api("/modules"), api("/modules/_dirs").catch(() => null)]);
          setData(r);
          setDirs(d);
          const next = {};
          for (const m of r.modules ?? []) next[m.id] = { ...(m.config ?? {}) };
          setDraft(next);
          setErr("");
        } catch (e) { setErr(`${e.message}${e.hint ? `（${e.hint}）` : ""}`); }
      }, []);
      useEffect(() => { load(); }, [load]);

      const preparePayload = (m) => {
        const raw = { ...(draft[m.id] ?? {}) };
        for (const field of m.schema?.fields ?? []) {
          if ((field.type === "json" || field.type === "list") && typeof raw[field.name] === "string") {
            const text = raw[field.name].trim();
            if (!text) { raw[field.name] = field.type === "list" ? [] : {}; continue; }
            if (field.type === "list" && !text.startsWith("[")) {
              raw[field.name] = text.split(/[,，\n]/).map((x) => x.trim()).filter(Boolean);
            } else {
              raw[field.name] = JSON.parse(text);
            }
          }
        }
        return raw;
      };
      const toggle = async (m) => {
        setBusy(`mod-${m.id}`);
        try {
          const r = await api(`/modules/${m.id}/toggle`, { method: "POST", body: { enabled: !m.enabled } });
          toast(r.enabled ? `✓ 已启用 ${m.name}` : `✓ 已停用 ${m.name}`);
          await load();
        } catch (e) { toast(`✗ ${e.message}${e.hint ? `：${e.hint}` : ""}`); }
        finally { setBusy(""); }
      };
      const saveConfig = async (m) => {
        setBusy(`modcfg-${m.id}`);
        try {
          const payload = preparePayload(m);
          await api(`/modules/${m.id}/config`, { method: "POST", body: { config: payload } });
          toast(`✓ ${m.name} 配置已保存`);
          await load();
        } catch (e) { toast(`✗ ${e.message}${e.hint ? `：${e.hint}` : ""}`); }
        finally { setBusy(""); }
      };
      const reloadModule = async (m) => {
        setBusy(`modreload-${m.id}`);
        try { await api(`/modules/${m.id}/reload`, { method: "POST" }); toast(`✓ ${m.name} 已重载`); await load(); }
        catch (e) { toast(`✗ ${e.message}`); }
        finally { setBusy(""); }
      };
      const setField = (id, name, value) => setDraft((prev) => ({ ...prev, [id]: { ...(prev[id] ?? {}), [name]: value } }));

      /** 按 manifest.panel.sections 分组；没声明的字段归到「其他」，顺序不乱。 */
      const groupedFields = (m, shown) => {
        const sections = Array.isArray(m.panel?.sections) ? m.panel.sections : [];
        const byName = new Map(shown.map((f) => [f.name, f]));
        const used = new Set();
        const groups = [];
        for (const sec of sections) {
          const fields = (Array.isArray(sec?.fields) ? sec.fields : []).map((n) => byName.get(n)).filter(Boolean);
          if (!fields.length) continue;
          for (const f of fields) used.add(f.name);
          groups.push({ key: String(sec.id ?? sec.label ?? groups.length), label: String(sec.label ?? sec.id ?? ""), fields });
        }
        const rest = shown.filter((f) => !used.has(f.name));
        if (rest.length) groups.push({ key: "__rest", label: groups.length ? "其他" : "", fields: rest });
        return groups;
      };
      const openDir = async (which) => {
        try { const r = await api("/modules/_open-dir", { method: "POST", body: { which } }); toast(r.ok ? `已打开：${r.dir}` : `${r.error}${r.hint ? `：${r.hint}` : ""}`); }
        catch (e) { toast(`✗ ${e.message}${e.hint ? `：${e.hint}` : ""}`); }
      };
      const installDir = async () => {
        const target = String(installPath ?? "").trim();
        if (!target) { toast("先填模块目录（解压后含 manifest.json 的那个文件夹）"); return; }
        setBusy("mod-install");
        try {
          const r = await api("/modules/_install-dir", { method: "POST", body: { path: target, overwrite } });
          toast(`✓ 已安装 ${r.id}：${r.hint ?? ""}`);
          setInstallPath("");
          await load();
        } catch (e) { toast(`✗ ${e.message}${e.hint ? `：${e.hint}` : ""}`); }
        finally { setBusy(""); }
      };
      const rescan = async () => {
        setBusy("mod-rescan");
        try { const r = await api("/modules/_rescan"); toast(`✓ 已重新扫描：${r.count} 个模块`); await load(); }
        catch (e) { toast(`✗ ${e.message}${e.hint ? `：${e.hint}` : ""}`); }
        finally { setBusy(""); }
      };
      const uninstall = async (m) => {
        if (!window.confirm(`卸载 ${m.name}？\n会删掉目录：${m.dir}\n（只能卸载用户模块；内置模块只能停用）`)) return;
        setBusy(`mod-del-${m.id}`);
        try { await api("/modules/_uninstall", { method: "POST", body: { id: m.id } }); toast(`✓ 已卸载 ${m.name}`); await load(); }
        catch (e) { toast(`✗ ${e.message}${e.hint ? `：${e.hint}` : ""}`); }
        finally { setBusy(""); }
      };

      const modules = data?.modules ?? [];
      const tools = data?.tools ?? {};
      const denied = Array.isArray(tools.denied) ? tools.denied : [];
      const Pill = (text, on, warn) => h("span", {
        style: {
          display: "inline-block", padding: "1px 8px", borderRadius: "10px", fontSize: "12px",
          marginRight: "5px",
          background: warn ? "rgba(230,160,60,0.18)" : on ? "rgba(80,200,120,0.18)" : "rgba(255,255,255,0.08)",
          border: "1px solid " + (warn ? "rgba(230,160,60,0.55)" : on ? "rgba(80,200,120,0.55)" : "rgba(255,255,255,0.16)"),
        },
      }, text);

      const card = (m) => {
        const schema = m.schema?.fields ?? [];
        const basic = schema.filter((f) => !f.advanced);
        const adv = schema.filter((f) => f.advanced);
        const shown = showAdvanced ? schema : basic;
        const isOpen = open[m.id] === true;
        return h("div", { key: m.id, className: "qbw-card", style: { marginBottom: "10px" } },
          h("div", { style: { display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" } },
            h("strong", null, m.name),
            h("span", { className: "qbw-hint" }, m.id),
            h("span", { className: "qbw-hint" }, `v${m.version}`),
            m.kind !== "plugin" ? Pill(m.kind, false) : null,
            m.enabled ? Pill("已启用", true) : Pill("已停用", false),
            m.running ? Pill("运行中", true) : null,
            m.bridgePending ? Pill("待桥接进程", false, true) : null,
            (m.tools ?? []).length ? Pill(`${m.tools.length} 个工具`, false) : null,
            (m.customTools ?? []).length ? Pill(`自带 ${m.customTools.length} 个工具`, true) : null,
            m.origin === "user" ? Pill("用户模块", false) : null,
            m.autoDisabled ? Pill("上次自动停用", false, true) : null,
            h("span", { style: { flex: 1 } }),
            h(Btn, { kind: m.enabled ? "qbw-btn2" : "", onClick: () => toggle(m), disabled: !!busy }, busy === `mod-${m.id}` ? "…" : (m.enabled ? "停用" : "启用")),
            schema.length ? h(Btn, { kind: "qbw-btn2", onClick: () => setOpen((p) => ({ ...p, [m.id]: !isOpen })) }, isOpen ? "收起配置" : "配置") : null,
            h(Btn, { kind: "qbw-btn2", onClick: () => reloadModule(m), disabled: !!busy }, busy === `modreload-${m.id}` ? "…" : "重载"),
            m.origin === "user" ? h(Btn, { kind: "qbw-btn2", onClick: () => uninstall(m), disabled: !!busy }, busy === `mod-del-${m.id}` ? "…" : "卸载") : null),
          h("div", { className: "qbw-hint", style: { marginTop: "6px" } }, m.description ?? ""),
          (m.deps ?? []).length ? h("div", { className: "qbw-hint" }, `依赖：${m.deps.join("、")}`) : null,
          (m.dependents ?? []).length ? h("div", { className: "qbw-hint" }, `被依赖：${m.dependents.join("、")}（停用前要先停它们）`) : null,
          (m.permissions ?? []).length ? h("div", { className: "qbw-hint" }, `权限：${m.permissions.join(" / ")}`) : null,
          m.installHint ? h("div", { className: "qbw-hint" }, m.installHint) : null,
          (m.routes ?? []).length ? h("div", { className: "qbw-hint" }, `已注册路由：${m.routes.join(" · ")}`) : null,
          (m.customTools ?? []).length ? h("div", { className: "qbw-hint" }, `自带工具：${m.customTools.join("、")}（经 mcp-modules 暴露给模型）`) : null,
          (m.blockers ?? []).length
            ? h("div", { className: "qbw-err", style: { marginTop: "6px" } },
              "启用了也没用：" + m.blockers.map((b) => `${b.error}（${b.hint}）`).join("；"))
            : null,
          m.lastError ? h("div", { className: "qbw-err", style: { marginTop: "6px" } }, `上次失败：${m.lastError.code ?? ""} ${m.lastError.error ?? ""}`) : null,
          m.autoDisabled
            ? h("div", { className: "qbw-err", style: { marginTop: "6px" } },
              `已被内核自动停用（${m.autoDisabled.at ?? ""}）：${m.autoDisabled.reason ?? ""}；修完问题后点「启用」即可恢复。`)
            : null,
          m.failures > 0 && !m.autoDisabled
            ? h("div", { className: "qbw-hint", style: { marginTop: "4px" } }, `连续失败 ${m.failures}/${m.crashLimit ?? 5} 次；到上限会自动停用`)
            : null,
          isOpen ? h("div", { style: { marginTop: "10px", borderTop: "1px solid rgba(255,255,255,0.10)", paddingTop: "10px" } },
            (m.schema?.warnings ?? []).length ? h("div", { className: "qbw-hint" }, `manifest 告警：${m.schema.warnings.join("；")}`) : null,
            groupedFields(m, shown).map((group) => h("div", { key: `${m.id}-g-${group.key}`, style: { marginTop: group.label ? "8px" : "0" } },
              group.label ? h("div", { className: "qbw-hint", style: { fontWeight: 600, marginBottom: "2px" } }, group.label) : null,
              group.fields.map((field) => h(ModuleField, {
                key: `${m.id}-${field.name}`,
                field,
                value: draft[m.id]?.[field.name],
                onChange: (v) => setField(m.id, field.name, v),
              })))),
            adv.length && !showAdvanced ? h("div", { className: "qbw-hint" }, `还有 ${adv.length} 个高级项，勾「显示高级」可改`) : null,
            h("div", { style: { display: "flex", gap: "6px", marginTop: "6px" } },
              h(Btn, { onClick: () => saveConfig(m), disabled: !!busy }, busy === `modcfg-${m.id}` ? "保存中…" : "保存这几项"),
              h(Btn, { kind: "qbw-btn2", onClick: () => setDraft((p) => ({ ...p, [m.id]: { ...(m.config ?? {}) } })) }, "撤销")))
            : null,
          (m.logs ?? []).length && isOpen
            ? h("div", { className: "qbw-hint", style: { marginTop: "8px", whiteSpace: "pre-wrap", fontSize: "11px" } }, m.logs.slice(-8).join("\n"))
            : null);
      };

      return h("div", null,
        h("div", { className: "qbw-card", style: { marginBottom: "10px" } },
          h("h4", { style: { margin: "0 0 6px" } }, "模块系统"),
          h("div", { className: "qbw-hint", style: { marginBottom: "6px" } },
            "核心（QQ 收发、身份、会话、配置读写）永远在；下面这些可以整块装卸。停用是真停用：对应的接口会返回 409，它声明的工具会被 QQ 侧直接拒绝。"),
          h("div", null,
            Pill(`共 ${modules.length} 个模块`, false),
            Pill(`启用 ${modules.filter((m) => m.enabled).length}`, true),
            Pill(`运行中 ${modules.filter((m) => m.running).length}`, true),
            denied.length ? Pill(`已拒绝工具 ${denied.length} 个`, false, true) : null),
          h("div", { style: { marginTop: "8px", display: "flex", gap: "8px", alignItems: "center" } },
            h("label", { style: { display: "flex", alignItems: "center", gap: "6px" } },
              h("input", { type: "checkbox", checked: showAdvanced, onChange: (e) => setShowAdvanced(e.target.checked) }),
              h("span", null, "显示高级项")),
            h("span", { style: { flex: 1 } }),
            h(Btn, { kind: "qbw-btn2", onClick: () => openDir("user"), disabled: !!busy }, "打开用户模块目录"),
            h(Btn, { kind: "qbw-btn2", onClick: () => rescan(), disabled: !!busy }, busy === "mod-rescan" ? "扫描中…" : "重新扫描"),
            h(Btn, { kind: "qbw-btn2", onClick: () => load(), disabled: !!busy }, "刷新")),
          h("div", { style: { marginTop: "8px", display: "flex", gap: "6px", alignItems: "center", flexWrap: "wrap" } },
            h("input", {
              className: "qbw-input",
              style: { flex: 1, minWidth: "260px" },
              placeholder: "模块目录（含 manifest.json），例如 D:\\下载\\my-module",
              value: installPath,
              onChange: (e) => setInstallPath(e.target.value),
            }),
            h("label", { style: { display: "flex", alignItems: "center", gap: "5px" } },
              h("input", { type: "checkbox", checked: overwrite, onChange: (e) => setOverwrite(e.target.checked) }),
              h("span", null, "覆盖同名")),
            h(Btn, { onClick: () => installDir(), disabled: !!busy }, busy === "mod-install" ? "安装中…" : "从目录安装")),
          dirs
            ? h("div", { className: "qbw-hint", style: { marginTop: "6px", whiteSpace: "pre-wrap", fontSize: "11px" } },
              [
                `内置：${dirs.builtin?.dir ?? ""}${dirs.builtin?.exists ? "" : "（无）"}`,
                `用户：${dirs.user?.dir ?? ""}${dirs.user?.exists ? "" : "（还没有，点上面的按钮会建出来）"}`,
                (dirs.env ?? []).length ? `额外：${dirs.env.map((x) => x.dir).join("；")}` : null,
                "装模块：把解压后的模块目录填进上面的输入框点「从目录安装」，或手工拷到用户目录后点「重新扫描」；不用重启 DSH。",
                "写模块：模板在 plugins/surfcore/modules/examples/（bili-live 最小示例、sts2 带写操作示例）。",
                "旧的 extensions/ 扩展仍能跑，但只有模块才有开关、配置表单、工具控制与崩溃熔断。",
              ].filter(Boolean).join("\n"))
            : null,
          err ? h("div", { className: "qbw-err", style: { marginTop: "6px" } }, err) : null),
        modules.length ? modules.map(card) : h("div", { className: "qbw-hint" }, "还没发现模块。把模块目录放进 plugins/surfcore/modules/builtin/ 或 ~/.dsh/surfcore/modules.user/，然后点刷新。"),
        h("div", { className: "qbw-card" },
          h("h4", { style: { margin: "0 0 6px" } }, "自定义一个模块"),
          h("div", { className: "qbw-hint", style: { whiteSpace: "pre-wrap" } },
            ["modules.user/<你的 id>/", "  manifest.json   ← id / name / permissions / config / panel / tools", "  index.js        ← export async function setup(ctx) { ctx.route(...) }", "", "ctx 上能用的：config.get/set、route、on/emit、every、log、core.qq/bili/fs/shell、dataDir。", "完整字段与示例见 docs/guides/MODULES.md。"].join("\n"))));
    }

    function CompanionTab({ toast }) {
      const [st, setSt] = useState(null);
      const [text, setText] = useState("");
      const [reply, setReply] = useState(null);
      const [busy, setBusy] = useState("");
      const load = async () => {
        try { setSt(await api("/pet/status")); } catch (e) { setSt({ ok: false, error: String(e?.message ?? e) }); }
      };
      useEffect(() => { void load(); }, []);
      const send = async () => {
        setBusy("chat"); setReply(null);
        try {
          const r = await api("/pet/chat-test", { method: "POST", body: { text: text.trim() || "在吗", modality: "text" } });
          setReply(r);
        } catch (e) {
          setReply({ ok: false, error: String(e?.message ?? e) });
          toast?.(String(e?.message ?? e), true);
        } finally { setBusy(""); }
      };
      const chat = st?.chat ?? {};
      return h("div", { className: "sc-stack" },
        h("div", { className: "qbw-infobox" },
          "陪伴已并入 QQ：人设 + 记忆 + 目的拼一句话，出口是 QQ 私聊（或群里按策略）。",
          "桌宠（Electron 那个窗口）已移除；这里只留状态和「试一句」。"),
        h("div", { className: "qbw-card" },
          h("div", { className: "qbw-cardhead" },
            h("span", null, "陪伴状态"),
            h(Btn, { kind: "qbw-btn2", onClick: load, disabled: !!busy }, "刷新")),
          h("div", { className: "qbw-kv" }, h("span", null, "角色"), h("b", null, chat.role || "—")),
          h("div", { className: "qbw-kv" }, h("span", null, "模型"), h("b", null, chat.llm?.model || "—")),
          h("div", { className: "qbw-kv" }, h("span", null, "语音"), h("b", null, chat.voice?.enabled ? "开" : "关")),
          st?.lastError ? h("div", { className: "qbw-err" }, String(st.lastError)) : null),
        h("div", { className: "qbw-card" },
          h("div", { className: "qbw-cardhead" }, h("span", null, "试一句")),
          h("div", { className: "qbw-row" },
            h("input", {
              className: "qbw-input",
              placeholder: "说点什么，看它怎么回",
              value: text,
              onInput: (e) => setText(e.target.value),
            }),
            h(Btn, { kind: "qbw-btn", onClick: send, disabled: busy === "chat" }, busy === "chat" ? "生成中…" : "试一句")),
          reply?.ok && reply.reply
            ? h("div", { className: "qbw-hint", style: { marginTop: "8px" } },
              `她回（${reply.reply.modality === "voice" ? "语音" : "文本"}）：${reply.reply.text}`)
            : null,
          reply && !reply.ok ? h("div", { className: "qbw-err" }, String(reply.error || "生成失败")) : null));
    }

    function ToolsTab() {
      useStyleOnce();
      const [live, setLive] = useState({});
      useEffect(() => {
        let stop = false;
        const tick = async () => {
          const next = {};
          try { next.mc = await api("/mc/status"); } catch { /* 唤醒器没起也能看说明 */ }
          try { next.imp = await api("/memory-impressions"); } catch { /* 同上 */ }
          try { next.card = await api("/memory-card"); } catch { /* 同上 */ }
          try { next.svc = await api("/services"); } catch { /* 服务没起也要能看到说明 */ }
          if (!stop) setLive(next);
        };
        tick();
        const id = setInterval(tick, 15000);
        return () => { stop = true; clearInterval(id); };
      }, []);
      const mc = live.mc ?? {};
      const agent = mc.agent ?? mc.runner ?? {};
      const running = !!(agent.running ?? mc.awake);
      const inGame = !!(mc.game?.inGame ?? mc.game?.connected ?? mc.state?.inGame);
      const pos = mc.game?.pos ?? mc.state?.pos ?? null;
      const imp = live.imp ?? {};
      const cardCounts = live.card?.status?.counts ?? live.card?.counts ?? {};
      const svcItems = live.svc?.items ?? [];
      const svcOf = (id) => svcItems.find((x) => x.id === id) ?? {};
      const breeze = live.svc?.breeze ?? {};
      const Pill = (text, on) => h("span", {
        style: {
          display: "inline-block", padding: "1px 8px", borderRadius: "10px", fontSize: "12px",
          background: on ? "rgba(80,200,120,0.18)" : "rgba(255,255,255,0.10)",
          border: "1px solid " + (on ? "rgba(80,200,120,0.55)" : "rgba(255,255,255,0.18)"),
        },
      }, text);
      const Card = (title, lines, extra) => h("div", { className: "qbw-card", style: { marginBottom: "10px" } },
        h("h4", { style: { margin: "0 0 6px" } }, title),
        extra ?? null,
        (lines ?? []).map((line, i) => h("div", { key: i, className: "qbw-hint", style: { marginTop: i ? "4px" : 0 } }, line)));
      const svcPills = [
        Pill("SnowLuma " + (svcOf("snowluma").alive ? "在线" : "离线"), !!svcOf("snowluma").alive),
        Pill("QQ 桥接 " + (svcOf("bridge").alive ? "在线" : "离线"), !!svcOf("bridge").alive),
        Pill("本地音色 " + (svcOf("tts-edge").alive ? "在线" : "离线"), !!svcOf("tts-edge").alive),
        Pill("云端音色 " + (svcOf("tts-breeze").alive ? "在线" : "离线"), !!svcOf("tts-breeze").alive),
        Pill(running ? ("MC 唤醒器" + (agent.pid ? " #" + agent.pid : "")) : "MC 唤醒器停", running),
        Pill(inGame ? "游戏已连接" : "游戏未连接", inGame),
      ];
      return h("div", null,
        Card("运行状态", [
          "记忆卡：" + (cardCounts.records ?? "?") + " 条 · 一级印象 " + (imp.level1 ?? cardCounts.impressions ?? 0) + " 人（亲近 " + (imp.levels?.close ?? 0) + "/10 · 熟悉 " + (imp.levels?.familiar ?? 0) + "/50 · 认识 " + (imp.levels?.acquaintance ?? 0) + "/60 · 知道 " + (imp.levels?.known ?? 0) + "/60）",
          "云端音色额度：" + (breeze.configured ? ((breeze.creditsToday ?? 0) + " / " + (breeze.maxCreditsPerDay ?? 400) + " credits（今天）") : "还没配 key（state/breeze-token）"),
          "服务启停：会话标题栏的胶囊（SnowLuma / QQ 桥接 / QQ 语音 / 游戏操控），或到「语音」页逐项启动/停止。",
        ], h("div", { style: { display: "flex", gap: "6px", flexWrap: "wrap", marginBottom: "4px" } }, svcPills)),
        Card("QQ 聊天（45 个工具）", [
          "发送：qq_send_message（单发/多条）/ qq_send_burst（真人化分条）/ qq_reply（引用回复）/ qq_send_poke（拍一拍）",
          "查看：qq_get_unread_messages / qq_get_recent_messages / qq_get_message_detail / qq_get_group_history / qq_get_active_members / qq_social_state",
          "多媒体：qq_get_message_images（看图）/ qq_get_forward_msg（合并转发）/ qq_list_stickers / qq_send_sticker / qq_collect_sticker / qq_get_self_image",
          "节奏：qq_wait_for_messages（长轮询，断线自动降级）/ qq_mark_read / qq_set_wake_config / qq_close_conversation",
          "卡片消息：JSON/XML 卡片自动抽标题 + 摘要 + 链接；B 站链接会再去拉标题、UP 主、时长、简介",
        ]),
        Card("唤醒与冒泡（现在的规则）", [
          "会叫醒她：@她、引用她、拍一拍、指定群友说话、私聊、提问判定、概率 0.12；名字与关键词已关闭",
          "主动冒泡：每天 10:00–22:00，全局（所有群 + 私聊）安静满 20 分钟才有一次机会；她自己从候选里挑一个会话，不随机；一轮之后冷却 45 分钟",
          "冒泡后没人接话 → 完全潜水：那个群只保留 @ / 引用 / 拍一拍 / 指定成员 四条触发，其它消息一律不醒，也不会再被选中冒泡",
          "收尾：说完话有 3 分钟观察窗口，窗口内调 qq_close_conversation 会被拦；自然收尾后还有软冷却",
          "唤醒判定器：现在是 shadow（旁路观察，不拦唤醒）；相关开关都在「唤醒」页",
        ]),
        Card("边界与隐私", [
          "隐私闸门默认 self：她自己判断哪些能搬；strict 模式下敏感内容（手机号 / 身份证 / 住址 / 密码…）必须主人明确说「可以发到群里」才放行，授权 30 分钟有效",
          "群号：熟人直接给，第一次说话的人先说「我问下主人」再私聊问",
          "边界感：别人的私事 / 吵架 / 站队 / 背后议论不插嘴；转账借钱、看病吃药、法律、投资一律说「这个我不懂 / 不好说」",
          "三法则：mc_laws 可读；所有管理动作写审计日志 state/qq-admin-audit.jsonl",
        ]),
        Card("群管理（她是管理员时可用）", [
          "qq_group_admin_status 查身份 → qq_mute_member / qq_unmute_member / qq_kick_member（可附带拒绝再次加群）",
          "qq_join_requests 看申请 → qq_handle_join_request 同意或拒绝",
          "审计：state/qq-admin-audit.jsonl；不是管理员的群会被直接拒",
        ]),
        Card("QQ 空间 / 资料 / 好友 / 文件（19 个工具）", [
          "说说：qzone_list / qzone_detail / qzone_post / qzone_delete / qzone_comment / qzone_like",
          "资料：qq_profile / qq_set_profile / qq_my_likes / qq_send_like",
          "好友与群：qq_friends / qq_friend_request / qq_delete_friend / qq_groups / qq_group_info / qq_leave_group / qq_set_card",
          "发文件：qq_send_file；一级记忆：memory_impressions（list / upsert / set-level / remove，可指定四层亲疏）",
          "写操作都要 confirm=true 才落地；SnowLuma 的 set_qq_profile 是空实现（回读后返回 applied:false）",
        ]),
        Card("语音", [
          "qq_send_voice：text 现场合成 / voice 用语音库文件；qq_list_voices 看库里有什么",
          "云端 BreezeBlue（机灵版 voc_u3nxkd5578wc / 迷糊版 voc_8yud7hz7c9q2）：随机底噪 + 低通 + 响度归一到 −22 LUFS；每天 400 credits 上限，账本 state/breeze-usage.json",
          "免费兜底：edge-tts（14 个中文音色）；云端 401 / 429 / 额度超限都会自动回落",
          "四个服务（SnowLuma 3000 / 桥接 3100 / 本地音色 8765 / 云端音色 8767）都能在「语音」页或标题栏四个胶囊里分别启停，全程无窗口",
        ]),
        Card("记忆", [
          "一级：memory_impressions —— 对人的印象与感觉，永不淡忘、每次聊天强制读，上限 40 人；可在「记忆」页增删并同步进卡片",
          "二级：memory-card 自动维护（上限 3000 条，注入 3600 字），按重要度 + 时间衰减淘汰",
          "轻量：进行中的话题 / 想说没说的话 / 对群友的印象标签；黑话：qq_slang_query / qq_slang_submit",
        ]),
        Card("梗百科", [
          "search_meme_wiki：本地 6792 条梗库，毫秒级返回（看到不懂的词先查，别硬猜）",
          "feedback_meme_wiki：她发现词条错了可以提交勘误，站内 AI + 真人审核",
        ]),
        Card("桌面控制（技能按需激活）", [
          "先 computer_use_activate 激活，才会出现 computer_shot / computer_click / computer_move / computer_drag / computer_scroll / computer_key / computer_clip / computer_launch / computer_focus / computer_batch / computer_ocr / computer_uia 等（DSH 每次重启都要重新激活）",
          "Windows 原生一套：mcp__windows__*（Screenshot / Click / Type / Scroll / Move / Shortcut / Clipboard），排除 App / PowerShell / FileSystem",
          "see_now：连续看屏幕并可以边说边看；桌面控制对群里所有人开放，没有主人校验",
        ]),
        Card("画图 / 文件", [
          "generate_image（prompt / width / height / seed）：免费 pollinations，约 45 秒一张；list_image_models 看通道",
          "文件：读全盘（凭据 / 私钥 / Cookie 拒读），写只限 MCP_FS_WORKDIR 指定的工作区；fs_list / fs_read / fs_write / fs_edit / fs_mkdir",
        ]),
        Card("目的系统", [
          "每 60 秒检查一次：从近期 QQ + B站 记忆里长出自己的「目的」，主动私聊主人分享或索取",
          "安静时段、每日上限、主人在聊天、token 额度任一不过都不会发；相关参数在「目的」页",
        ]),
        Card("说明", [
          "她能调什么由 plugins/surfcore/qq-tool-restrict.mjs 的白名单决定，改完要重启 DSH 才生效。",
          "桌面、文件、群管理都是真权限：群友让她截图 / 操作电脑 / 踢人时，她按三法则和你的交代自己判断。",
        ]));
    }
