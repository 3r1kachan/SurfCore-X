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

    function ModulesTab({ toast, busy, setBusy, subs, onConfigure }) {
      useStyleOnce();
      const [data, setData] = useState(null);
      const [open, setOpen] = useState({});
      const [modView, setModView] = useState("");
      const [modPage, setModPage] = useState("");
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
            schema.length ? h(Btn, { kind: "qbw-btn2", onClick: () => { setModView(m.id); setModPage(""); } }, "去配置") : null,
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
          schema.length
            ? h("div", { className: "qbw-hint", style: { marginTop: "6px" } }, "这个模块的配置在「模块配置」页里改（上面的「去配置」直达）。")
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
        h("div", { className: "qbw-card", style: { marginBottom: "10px" } },
          h("h4", { style: { margin: "0 0 6px" } }, "模块设置"),
          h("div", { className: "qbw-hint" }, "「（运行页）」是模块自带的界面（语音/B站/记忆/Minecraft）；裸名字是该模块的配置表单。"),
          h("div", { style: { display: "flex", gap: "6px", flexWrap: "wrap", marginTop: "6px" } },
            h("button", { type: "button", className: `qbw-tab${modView || modPage ? "" : " on"}`, style: { borderBottom: 0, borderRadius: "6px" }, onClick: () => { setModView(""); setModPage(""); } }, "全部模块"),
            Object.entries(subs).map(([key, render]) => h("button", {
              key: `sp-${key}`, type: "button",
              className: `qbw-tab${modPage === key ? " on" : ""}`,
              style: { borderBottom: 0, borderRadius: "6px" },
              onClick: () => { setModPage(key); setModView(""); },
            }, ({ voice: "语音（运行页）", bili: "B站（运行页）", watch: "观看历史", memory: "记忆（运行页）", mc: "Minecraft（运行页）" })[key] ?? key)),
            modules.map((m) => h("button", {
              key: `mv-${m.id}`, type: "button",
              className: `qbw-tab${modView === m.id ? " on" : ""}`,
              style: { borderBottom: 0, borderRadius: "6px" },
              onClick: () => { setModView(m.id); setModPage(""); },
            }, m.name))),
          modPage && subs[modPage] ? subs[modPage]() : null,
          modView ? h(ModuleConfigTab, { toast, busy, setBusy, moduleId: modView, setModuleId: setModView, embedded: true }) : null),
        (modView || modPage) ? null : (modules.length ? modules.map(card) : h("div", { className: "qbw-hint" }, "还没发现模块。把模块目录放进 plugins/surfcore/modules/builtin/ 或 ~/.dsh/surfcore/modules.user/，然后点刷新。")),
        h("div", { className: "qbw-card" },
          h("h4", { style: { margin: "0 0 6px" } }, "自定义一个模块"),
          h("div", { className: "qbw-hint", style: { whiteSpace: "pre-wrap" } },
            ["modules.user/<你的 id>/", "  manifest.json   ← id / name / permissions / config / panel / tools", "  index.js        ← export async function setup(ctx) { ctx.route(...) }", "", "ctx 上能用的：config.get/set、route、on/emit、every、log、core.qq/bili/fs/shell、dataDir。", "完整字段与示例见 docs/guides/MODULES.md。"].join("\n"))));
    }

    /** 模块配置：选中一个模块，渲染它的 schema 表单；embedded=true 时嵌在「模块」页里。 */
    function ModuleConfigTab({ toast, busy, setBusy, moduleId, setModuleId, embedded = false }) {
      useStyleOnce();
      const [data, setData] = useState(null);
      const [draft, setDraft] = useState({});
      const [showAdvanced, setShowAdvanced] = useState(false);
      const [err, setErr] = useState("");

      const load = useCallback(async () => {
        try {
          const r = await api("/modules");
          setData(r);
          const next = {};
          for (const m of r.modules ?? []) next[m.id] = { ...(m.config ?? {}) };
          setDraft(next);
          setErr("");
        } catch (e) { setErr(`${e.message}${e.hint ? `（${e.hint}）` : ""}`); }
      }, []);
      useEffect(() => { load(); }, [load]);

      const modules = data?.modules ?? [];
      const selected = modules.find((m) => m.id === moduleId) ?? modules[0];
      const shown = selected ? (showAdvanced ? selected.schema?.fields ?? [] : (selected.schema?.fields ?? []).filter((x) => !x.advanced)) : [];
      const setField = (id, name, value) => setDraft((prev) => ({ ...prev, [id]: { ...(prev[id] ?? {}), [name]: value } }));

      const groups = (m, list) => {
        const sections = Array.isArray(m.panel?.sections) ? m.panel.sections : [];
        const byName = new Map(list.map((x) => [x.name, x]));
        const used = new Set();
        const out = [];
        for (const sec of sections) {
          const fields = (Array.isArray(sec?.fields) ? sec.fields : []).map((n) => byName.get(n)).filter(Boolean);
          if (!fields.length) continue;
          for (const x of fields) used.add(x.name);
          out.push({ key: String(sec.id ?? sec.label ?? out.length), label: String(sec.label ?? sec.id ?? ""), fields });
        }
        const rest = list.filter((x) => !used.has(x.name));
        if (rest.length) out.push({ key: "__rest", label: out.length ? "其他" : "", fields: rest });
        return out;
      };

      const saveConfig = async (m) => {
        setBusy(`modcfg-${m.id}`);
        try {
          const raw = { ...(draft[m.id] ?? {}) };
          for (const field of m.schema?.fields ?? []) {
            if ((field.type === "json" || field.type === "list") && typeof raw[field.name] === "string") {
              const text = raw[field.name].trim();
              if (!text) { raw[field.name] = field.type === "list" ? [] : {}; continue; }
              if (field.type === "list" && !text.startsWith("[")) raw[field.name] = text.split(/[,，\n]/).map((x) => x.trim()).filter(Boolean);
              else raw[field.name] = JSON.parse(text);
            }
          }
          await api(`/modules/${m.id}/config`, { method: "POST", body: { config: raw } });
          toast(`✓ ${m.name} 配置已保存`);
          await load();
        } catch (e) { toast(`✗ ${e.message}${e.hint ? `：${e.hint}` : ""}`); }
        finally { setBusy(""); }
      };

      if (err) return h("div", { className: "qbw-err" }, err);
      if (!data) return h("div", { className: "qbw-hint" }, "正在读取模块…");
      if (!modules.length) return h("div", { className: "qbw-hint" }, "还没发现模块。");

      return h("div", { className: "qbw-modcfg", style: embedded ? { marginTop: "8px" } : undefined },
        h("div", { className: "qbw-modcfg-cols", style: { display: "flex", gap: "12px", alignItems: "flex-start" } },
          embedded ? null : h("div", { className: "qbw-card", style: { width: "220px", flex: "0 0 220px" } },
            h("div", { className: "qbw-nav-caption" }, "模块"),
            modules.map((m) => {
              const isSel = m.id === selected?.id;
              return h("button", {
                key: m.id, type: "button", role: "tab", "aria-selected": isSel,
                className: `qbw-tab${isSel ? " on" : ""}`,
                style: { display: "block", width: "100%", textAlign: "left", borderBottom: 0, borderRadius: "6px" },
                onClick: () => setModuleId(m.id),
              }, `${m.name}${m.enabled ? "" : "（已停用）"}`);
            })),
          h("div", { className: "qbw-card", style: { flex: "1 1 auto", minWidth: 0 } },
            selected ? h("div", null,
              h("h4", { style: { margin: "0 0 4px" } }, selected.name),
              h("div", { className: "qbw-hint" }, selected.description ?? ""),
              (selected.schema?.warnings ?? []).length ? h("div", { className: "qbw-hint" }, `manifest 告警：${selected.schema.warnings.join("；")}`) : null,
              h("div", { style: { marginTop: "8px", display: "flex", gap: "8px", alignItems: "center" } },
                h("label", { style: { display: "flex", alignItems: "center", gap: "6px" } },
                  h("input", { type: "checkbox", checked: showAdvanced, onChange: (e) => setShowAdvanced(e.target.checked) }),
                  h("span", null, "显示高级项")),
                h("span", { style: { flex: 1 } })),
              !(selected.schema?.fields ?? []).length
                ? h("div", { className: "qbw-hint" }, "这个模块没有可配置项。")
                : groups(selected, shown).map((group) => h("div", { key: `${selected.id}-g-${group.key}`, style: { marginTop: group.label ? "10px" : "6px" } },
                  group.label ? h("div", { className: "qbw-hint", style: { fontWeight: 600, marginBottom: "2px" } }, group.label) : null,
                  group.fields.map((field) => h(ModuleField, {
                    key: `${selected.id}-${field.name}`,
                    field,
                    value: draft[selected.id]?.[field.name],
                    onChange: (v) => setField(selected.id, field.name, v),
                  })))),
              h("div", { style: { display: "flex", gap: "6px", marginTop: "10px" } },
                h(Btn, { onClick: () => saveConfig(selected), disabled: !!busy }, busy === `modcfg-${selected.id}` ? "保存中…" : "保存这个模块的配置"),
                h(Btn, { kind: "qbw-btn2", onClick: () => setDraft((p) => ({ ...p, [selected.id]: { ...(selected.config ?? {}) } })) }, "撤销")))
              : null)));
    }
