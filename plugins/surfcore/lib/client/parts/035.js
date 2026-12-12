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
            f: { ...f, hint: f.path.join(".") },
            value: getPath(current, f.path),
            onChange: (v) => setter(f.path, v),
          })))),
        h("div", { className: "qbw-actions" },
          h(Btn, { kind: "qbw-btn2", onClick: () => { setQuery(""); }, disabled: !!busy }, "清空搜索")));
    }
