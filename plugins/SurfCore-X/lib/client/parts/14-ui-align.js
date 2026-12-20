    // ── 身份对齐 ────────────────────────────────────────────────────────────
    function AlignTab({ busy, setBusy, toast, reload }) {
      const [data, setData] = useState(null);
      const [err, setErr] = useState("");
      const [form, setForm] = useState({ qqId: "", qqName: "", qqGroups: "", biliId: "", biliName: "", label: "", note: "" });
      const load = useCallback(async () => {
        try { const r = await api("/align"); setData(r); setErr(""); } catch (e) { setErr(e.message); }
      }, []);
      useEffect(() => { load(); }, [load]);
      // 旧宿主不会返回 labelsSupported：先禁用称呼输入，避免“提示成功但其实没存进去”。
      const labelsReady = data ? data.labelsSupported === true : true;
      const add = async () => {
        setBusy("align-add");
        try {
          const link = {
            identities: {
              ...(form.qqId ? { qq: { id: form.qqId, name: form.qqName, groups: form.qqGroups.split(/[,，]/).map((s) => s.trim()).filter(Boolean) } } : {}),
              ...(form.biliId ? { bili: { id: form.biliId, name: form.biliName } } : {}),
            },
            label: form.label.trim(),
            source: "manual",
            confidence: 1,
            verified: true,
            note: form.note,
          };
          await api("/align", { method: "POST", body: { action: "add", link } });
          toast(form.label.trim() ? `✓ 已添加对齐：以后只叫「${form.label.trim()}」` : "✓ 已添加对齐");
          setForm({ qqId: "", qqName: "", qqGroups: "", biliId: "", biliName: "", label: "", note: "" });
          await load(); await reload();
        } catch (e) { toast(`✗ ${e.message}`); } finally { setBusy(""); }
      };
      const act = async (action, id, extra = {}) => {
        setBusy(action + id);
        try { await api("/align", { method: "POST", body: { action, id, ...extra } }); toast("✓ 完成"); await load(); await reload(); }
        catch (e) { toast(`✗ ${e.message}`); } finally { setBusy(""); }
      };
      // 只改称呼：简报由宿主立刻重建，下一条 QQ 消息 / B站下一次醒来就生效。
      const saveLabel = async (id, label) => {
        setBusy("align-label-" + id);
        try {
          await api("/align", { method: "POST", body: { action: "update", id, link: { label } } });
          toast(label ? `✓ 以后只叫「${label}」` : "✓ 已清掉称呼");
          await load(); await reload();
        } catch (e) { toast(`✗ ${e.message}`); } finally { setBusy(""); }
      };
      const scan = async () => {
        setBusy("align-scan");
        try { const r = await api("/align", { method: "POST", body: { action: "scan" } }); toast(`✓ 扫描完成：QQ +${r.qq?.added ?? 0}，B站 +${r.bili?.added ?? 0}`); await load(); await reload(); }
        catch (e) { toast(`✗ ${e.message}`); } finally { setBusy(""); }
      };
      const exportJson = () => {
        if (!data) return;
        const payload = { exportedAt: new Date().toISOString(), links: data.links };
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `qq-bili-align-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      };
      const importFile = (file) => {
        const reader = new FileReader();
        reader.onload = async () => {
          try {
            const payload = JSON.parse(String(reader.result ?? "{}"));
            setBusy("align-import");
            await api("/align", { method: "POST", body: { action: "import", payload, merge: true } });
            toast("✓ 已导入");
            await load(); await reload();
          } catch (e) { toast(`✗ ${e.message}`); } finally { setBusy(""); }
        };
        reader.readAsText(file);
      };
      return h("div", null,
        h("div", { className: "qbw-infobox" },
          "这一层高于记忆同步开关：即使两边记忆同步都关掉，只要对齐开着，人格卡仍然认得出同一个人。",
          "给群友填一个「称呼」：以后 QQ 和 B站 都只用这个叫法，不会再叫成 QQ 群名片或 B站昵称那样尴尬。",
          "对齐只存「平台账号 ↔ 平台账号」的映射，不存对话内容；在 B 站公开场合禁止写出 QQ 号/群号。"),
        labelsReady ? null : h("div", { className: "qbw-warnbox" },
          "⚠️ 当前宿主还是旧代码：称呼暂时存不进去（保存也不会报错，但会被丢弃）。重启 DSH 后这里就能用了；其它对齐功能不受影响。"),
        h("div", { className: "qbw-card" },
          h("h4", null, "手动添加"),
          h("div", { className: "qbw-alias" },
            h("div", { className: "qbw-alias-title" },
              "以后只叫他（称呼）",
              h("span", { className: "qbw-badge" }, "优先于群名片 / B站昵称 / 人格卡称呼表")),
            h("div", { className: "qbw-hint" }, "填了称呼：QQ 和 B站 都只用它叫这个人。只有 QQ 或只有 B站 也可以填（那个人只会出现在有账号的那一侧）。留空 = 不设称呼，照旧按昵称叫。"),
            h("input", {
              className: "qbw-input", placeholder: "例如 小零",
              value: form.label,
              disabled: !labelsReady,
              onChange: (e) => setForm((s) => ({ ...s, label: e.target.value })),
            })),
          h("div", { className: "qbw-grid" },
            h("div", null,
              h("div", { className: "qbw-hint" }, "QQ 侧"),
              h("input", { className: "qbw-input", placeholder: "QQ 号", value: form.qqId, onChange: (e) => setForm((s) => ({ ...s, qqId: e.target.value })) }),
              h("input", { className: "qbw-input", placeholder: "群昵称", value: form.qqName, onChange: (e) => setForm((s) => ({ ...s, qqName: e.target.value })) }),
              h("input", { className: "qbw-input", placeholder: "所在群号（逗号分隔，可空）", value: form.qqGroups, onChange: (e) => setForm((s) => ({ ...s, qqGroups: e.target.value })) })),
            h("div", null,
              h("div", { className: "qbw-hint" }, "B站侧"),
              h("input", { className: "qbw-input", placeholder: "B站 mid", value: form.biliId, onChange: (e) => setForm((s) => ({ ...s, biliId: e.target.value })) }),
              h("input", { className: "qbw-input", placeholder: "B站昵称", value: form.biliName, onChange: (e) => setForm((s) => ({ ...s, biliName: e.target.value })) }),
              h("input", { className: "qbw-input", placeholder: "备注（可选）", value: form.note, onChange: (e) => setForm((s) => ({ ...s, note: e.target.value })) }))),
          h("div", { className: "qbw-actions" },
            h(Btn, { onClick: add, disabled: !!busy || (!form.qqId && !form.biliId) }, "添加对齐"),
            h(Btn, { kind: "qbw-btn2", onClick: scan, disabled: !!busy }, "扫描候选"),
            h(Btn, { kind: "qbw-btn2", onClick: exportJson, disabled: !!busy }, "导出"),
            h("label", { className: "qbw-btn qbw-btn2", style: { display: "inline-flex", alignItems: "center", cursor: "pointer" } },
              "导入", h("input", { type: "file", accept: ".json,application/json", style: { display: "none" }, onChange: (e) => { const f = e.target.files?.[0]; if (f) importFile(f); e.target.value = ""; } })))),
        h(AdvancedSettings, { note: "候选对齐 / 自动扫描结果：默认不生效，确认后才写入" },
          h(Section, { title: `候选人（${data?.candidates?.length ?? 0}）`, note: "默认需要你批准，不会自动生效", collapsible: false },
            (data?.candidates ?? []).length === 0 ? h("div", { className: "qbw-hint", style: { padding: "6px 0" } }, "（没有候选；群友在群里说「我B站是…」后点「扫描候选」）") :
              (data.candidates ?? []).map((c) => h("div", { className: "qbw-item", key: c.id },
                h("div", null,
                  h("div", { className: "qbw-label" }, `${c.platform === "qq" ? "QQ" : "B站"} ${c.identity?.name || c.identity?.id} → ${c.counterpartPlatform === "qq" ? "QQ" : "B站"} ${c.counterpart?.name || c.counterpart?.id || "（待补）"}`),
                  h("div", { className: "qbw-hint" }, `${c.source} · 置信度 ${(Number(c.confidence) || 0).toFixed(2)} · ${c.evidence || ""}`)),
                h("div", { style: { display: "flex", gap: "6px" } },
                  h(Btn, { onClick: () => act("approve", c.id), disabled: !!busy }, "确认"),
                  h(Btn, { kind: "qbw-btn2", onClick: () => act("reject", c.id), disabled: !!busy }, "否定")))))),
        h(Section, { title: `已对齐（${data?.links?.length ?? 0}）`, note: "QQ ⇄ B站 · 称呼可直接改", defaultOpen: true },
          (data?.links ?? []).length === 0 ? h("div", { className: "qbw-hint", style: { padding: "6px 0" } }, "（还没有对齐记录）") :
            h("table", { className: "qbw-table" },
              h("thead", null, h("tr", null, h("th", null, "QQ"), h("th", null, "B站"), h("th", null, "称呼（只叫这个）"), h("th", null, "来源"), h("th", null, "操作"))),
              h("tbody", null, (data.links ?? []).map((link) => h("tr", { key: link.id },
                h("td", null, `${link.identities?.qq?.name || "?"}`, h("div", { className: "qbw-hint" }, link.identities?.qq?.id ?? "")),
                h("td", null, `${link.identities?.bili?.name || "?"}`, h("div", { className: "qbw-hint" }, link.identities?.bili?.id ?? "")),
                h("td", null, h(AliasCell, { link, onSave: saveLabel, busy: !!busy, disabled: !labelsReady })),
                h("td", null, link.source || "manual"),
                h("td", null, h(Btn, { kind: "qbw-btn2", onClick: () => act("remove", link.id), disabled: !!busy }, "删除"))))))),
        err ? h("div", { className: "qbw-err" }, err) : null);
    }

    // ── 扩展与平台 ──────────────────────────────────────────────────────────
    function ExtensionsTab({ busy, setBusy, toast, reload }) {
      const [data, setData] = useState(null);
      const [err, setErr] = useState("");
      const [configs, setConfigs] = useState({});
      const load = useCallback(async () => {
        try {
          const r = await api("/extensions");
          setData(r);
          const next = {};
          for (const ext of r.extensions ?? []) next[ext.id] = JSON.stringify(ext.config ?? {}, null, 2);
          setConfigs(next);
          setErr("");
        } catch (e) { setErr(e.message); }
      }, []);
      useEffect(() => { load(); }, [load]);
      const toggle = async (id, enabled) => {
        setBusy("ext-" + id);
        try { await api("/extensions", { method: "POST", body: { action: "toggle", id, enabled } }); toast(enabled ? "✓ 已启用" : "✓ 已停用"); await load(); await reload(); }
        catch (e) { toast(`✗ ${e.message}`); } finally { setBusy(""); }
      };
      const saveConfig = async (id) => {
        setBusy("extcfg-" + id);
        try {
          const parsed = JSON.parse(configs[id] || "{}");
          await api("/extensions", { method: "POST", body: { action: "config", id, config: parsed } });
          toast("✓ 扩展配置已保存");
          await load();
        } catch (e) { toast(`✗ ${e.message}`); } finally { setBusy(""); }
      };
      const reloadExt = async (id) => {
        setBusy("extreload-" + id);
        try { await api("/extensions", { method: "POST", body: { action: "reload", id } }); toast("✓ 已重载"); await load(); }
        catch (e) { toast(`✗ ${e.message}`); } finally { setBusy(""); }
      };
      const platforms = data?.platforms ?? [];
      return h("div", null,
        h("div", { className: "qbw-infobox" },
          "后续功能从这里接：杀戮尖塔启动器、B站自主直播、贴吧，都不需要改主流程。",
          "扩展默认关闭；开启等于允许它在本机执行代码，请只打开你信得过的。"),
        h(AdvancedSettings, { note: "平台接入 / 扩展目录：内置平台和文档入口，平时不用改" },
          h("div", { className: "qbw-group" }, "平台接入 ", h("small", null, "QQ/B站内置，贴吧预留")),
          h("div", { className: "qbw-grid" }, platforms.map((p) => h("div", { className: "qbw-card", key: p.id },
            h("h4", null, p.name, h("span", { className: "qbw-badge " + (p.status === "active" ? "ok" : "warn") }, p.status === "active" ? "已接入" : "预留")),
            h("p", null, `${p.capabilities?.join(" · ") || "—"}`),
            h("div", { className: "qbw-hint" }, `${p.id} · ${p.builtin ? "内置" : "扩展"}`)))),
          h("div", { className: "qbw-hint" },
            "文档：", h("code", { className: "qbw-code" }, "plugins/surfcore/extensions/README.md"), " · ",
            h("code", { className: "qbw-code" }, "docs/EXTENSIONS.md"))),
        h("div", { className: "qbw-group" }, "功能扩展 ", h("small", null, data?.dir ?? "")),
        (data?.extensions ?? []).length === 0 ? h("div", { className: "qbw-hint" }, "（没有扩展包）") : (data.extensions ?? []).map((ext) => h("div", { className: "qbw-card", key: ext.id, style: { marginBottom: "8px" } },
          h("h4", null, ext.name, h("span", { className: "qbw-badge " + (ext.enabled ? "ok" : "") }, ext.enabled ? (ext.active ? "运行中" : "已启用") : "关闭")),
          h("p", null, ext.description || "（无描述）"),
          h("div", { className: "qbw-hint" }, `${ext.id} · v${ext.version} · ${ext.author || "local"} · 能力：${(ext.capabilities ?? []).join("、") || "—"}`),
          ext.routes?.length ? h("div", { className: "qbw-hint" }, `路由：${ext.routes.join(" · ")}`) : null,
          h("div", { className: "qbw-actions" },
            h(Btn, { kind: ext.enabled ? "qbw-btn2" : "", onClick: () => toggle(ext.id, !ext.enabled), disabled: !!busy }, ext.enabled ? "停用" : "启用"),
            h(Btn, { kind: "qbw-btn2", onClick: () => reloadExt(ext.id), disabled: !!busy || !ext.enabled }, "重载")),
          h(Section, { title: "配置 JSON（高级）", note: "保存后立即写扩展配置；不确定的字段先备份" },
            h("textarea", { className: "qbw-textarea", value: configs[ext.id] ?? "{}", onChange: (e) => setConfigs((s) => ({ ...s, [ext.id]: e.target.value })), placeholder: "扩展配置 JSON" }),
            h("div", { className: "qbw-actions" }, h(Btn, { kind: "qbw-btn2", onClick: () => saveConfig(ext.id), disabled: !!busy }, "保存配置"))))),
        err ? h("div", { className: "qbw-err" }, err) : null);
    }

    // ── 全部参数 ────────────────────────────────────────────────────────────
    function AdvancedTab({ qq, bili, unified, setQqPath, setBiliPath, setUnifiedPath, busy }) {
      const [query, setQuery] = useState("");
      const [scope, setScope] = useState("qq");
      const [follow, setFollow] = useState(true);
      const [followBusy, setFollowBusy] = useState(false);
      useEffect(() => {
        api("/status").then((r) => {
          const v = r?.qq?.dsh?.followDefaultModel ?? r?.dsh?.followDefaultModel;
          if (typeof v === "boolean") setFollow(v);
        }).catch(() => {});
      }, []);
      const toggleFollow = async (next) => {
        setFollowBusy(true);
        try {
          await api("/dsh/follow-default", { method: "POST", body: { follow: next } });
          setFollow(next);
        } finally {
          setFollowBusy(false);
        }
      };
      const current = scope === "qq" ? qq : scope === "bili" ? bili : unified;
      const setter = scope === "qq" ? setQqPath : scope === "bili" ? setBiliPath : setUnifiedPath;
      const fields = useMemo(() => flattenFields(current ?? {}), [current]);
      const filtered = query.trim()
        ? fields.filter((f) => `${f.label} ${f.path.join(".")}`.toLowerCase().includes(query.trim().toLowerCase()))
        : fields;
      const groups = useMemo(() => {
        const out = new Map();
        for (const f of filtered) {
          const key = f.path.length > 2 ? `${f.path[0]} · ${f.path[1]}` : f.path[0];
          if (!out.has(key)) out.set(key, []);
          out.get(key).push(f);
        }
        return [...out.entries()];
      }, [filtered]);
      return h("div", null,
        h("div", { className: "qbw-card", style: { marginBottom: "10px" } },
          h("label", { style: { display: "flex", gap: "8px", alignItems: "center" } },
            h("input", {
              type: "checkbox",
              checked: follow,
              disabled: followBusy,
              onChange: (e) => toggleFollow(e.target.checked),
            }),
            h("span", {}, "跟随 DSH 默认模型")),
          h("div", { className: "qbw-hint" },
            "开启时 QQ 工作区用「设置 → 模型」里的默认模型；关掉就写 dsh.followDefaultModel=false，固定用 config.json 的 dsh.provider / dsh.model。改完下一条消息生效。")),
        h("div", { className: "qbw-dangerbox" },
          "这里是“真正全部”的参数树：上面标签页没列出的键也能在这里改。",
          "改完仍然要按底部「保存」；不确定的键建议先备份。"),
        h("div", { className: "qbw-search" },
          h("select", { className: "qbw-select", value: scope, onChange: (e) => setScope(e.target.value) },
            h("option", { value: "qq" }, "QQ config.json"),
            h("option", { value: "bili" }, "B站 bili.config.json"),
            h("option", { value: "unified" }, "合体 unified config")),
          h("input", { className: "qbw-input", placeholder: "搜索参数名 / 路径", value: query, onChange: (e) => setQuery(e.target.value) }),
          h("span", { className: "qbw-hint" }, `${filtered.length} 项`)),
        groups.length === 0 ? h("div", { className: "qbw-hint" }, "没有匹配项") : groups.map(([group, list]) => h(Section, { key: group, title: group, note: `${list.length} 项`, defaultOpen: Boolean(query.trim()) || groups.length < 8 },
          list.map((f) => h(Field, {
            key: f.path.join("."),
            // 阶段 7.3：schema 给了 hint/unit 就优先用，没给才退回「把路径当提示」。
            f: { ...f, hint: f.hint || [f.unit ? `单位：${f.unit}` : "", f.path.join(".")].filter(Boolean).join(" · ") },
            value: getPath(current, f.path),
            onChange: (v) => setter(f.path, v),
          })))),
        h("div", { className: "qbw-actions" },
          h(Btn, { kind: "qbw-btn2", onClick: () => { setQuery(""); }, disabled: !!busy }, "清空搜索")));
    }
