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
