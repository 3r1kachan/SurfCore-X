    // ── 全量记忆卡（只存档，不参与日常提示词）──────────────────────────────
    function FullMemoryCardPanel({ reloadKey = 0, busy, toast }) {
      const [data, setData] = useState(null);
      const [q, setQ] = useState("");
      const [err, setErr] = useState("");
      const [loading, setLoading] = useState(false);
      const load = useCallback(async (query = "") => {
        setLoading(true);
        try {
          const r = await api(`/memory-card/full?q=${encodeURIComponent(query)}&limit=40`);
          setData(r);
          setErr("");
        } catch (e) { setErr(e.message); } finally { setLoading(false); }
      }, []);
      useEffect(() => { load(q); }, [load, reloadKey]);
      const status = data?.status ?? {};
      const fmtDate = (iso) => { try { return new Date(iso).toLocaleDateString("sv-SE"); } catch { return ""; } };
      const platformLabel = { qq: "QQ", bili: "B站", shared: "共享" };
      const search = async () => { await load(q); };
      return h("div", { className: "qbw-card" },
        h("div", { className: "qbw-meter-head" },
          h("div", null,
            h("b", null, "全量记忆卡（只存档）"),
            h("span", { className: "qbw-hint" }, "所有记忆永久清晰、不模糊、不遗忘；不参与日常提示词")),
          h("div", null, h("span", { className: "qbw-chip" }, "未加载到提示词"))),
        h("div", { className: "qbw-warnbox" },
          h("b", null, "当前提示词加载的是上面的衰减记忆卡。"),
          " 这张全量卡只用于「以后回查/召回」：日常 QQ / B站 不会自动带它；需要某段记忆时，用下面的搜索找到原文。"),
        h("div", { className: "qbw-meter-head", style: { marginTop: "6px" } },
          h("span", null, `${status.records ?? 0} 条 · ${fmtBytes(status.bytes ?? 0)} / ${status.unlimited ? "不限制" : fmtBytes(status.maxBytes ?? 0)}（${status.percent ?? 0}%）`),
          h("span", { className: "qbw-hint" },
            `更新 ${fmtTime(status.updatedAt)} · 最近归档 ${fmtTime(status.lastArchiveAt)}`)),
        status.level >= 1 ? h("div", { className: "qbw-warnbox" },
          `全量卡已达到软上限的 ${status.percent}%。它不会自动删除或压缩；建议导出 / 备份，或把更早的档案移到外部存储。`) : null,
        data?.corrupt ? h("div", { className: "qbw-dangerbox" }, "全量卡文件损坏过，已自动备份原始文件并新建空卡；请到备份目录检查。") : null,
        h("div", { className: "qbw-search" },
          h("input", {
            className: "qbw-input", placeholder: "按关键词搜索全量记忆（例如：第一次、难过、B站、某个群友）",
            value: q, onChange: (e) => setQ(e.target.value),
            onKeyDown: (e) => { if (e.key === "Enter") search(); },
          }),
          h(Btn, { onClick: search, disabled: loading || !!busy }, loading ? "搜索中…" : "搜索"),
          h(Btn, { kind: "qbw-btn2", onClick: () => { setQ(""); load(""); }, disabled: loading || !!busy }, "显示最近")),
        err ? h("div", { className: "qbw-err" }, err) : null,
        h("div", { className: "qbw-group" }, data?.query ? `搜索结果（${data.records?.length ?? 0} 条）` : "最近归档（40 条）",
          h("small", null, data?.query ? `关键词：${data.query}` : "按时间倒序")),
        (data?.records ?? []).length ? (data.records.map((record) => h("div", { key: record.id, className: "qbw-rec" },
          h("div", null,
            h("div", { className: "qbw-rec-title" },
              h("span", { className: "qbw-chip on" }, "清晰"),
              h("span", { className: "qbw-chip" }, platformLabel[record.platform] ?? record.platform),
              record.isSelf ? h("span", { className: "qbw-chip" }, "她自己说的") : null,
              ` 重要 ${record.importance}`,
              record.matchScore ? h("span", { className: "qbw-chip warn" }, `匹配 ${record.matchScore}`) : null),
            h("div", { className: "qbw-rec-text" }, `${fmtDate(record.date)} · ${record.title || ""}`),
            h("div", { className: "qbw-rec-text" }, record.text),
            record.botReply ? h("div", { className: "qbw-rec-text" }, `她回：${record.botReply}`) : null),
          h("div", { className: "qbw-rec-actions" },
            h("span", { className: "qbw-hint" }, record.archivedAt ? `归档 ${fmtDate(record.archivedAt)}` : ""))))) : h("div", { className: "qbw-hint" }, "（没有匹配的全量记忆）"),
        h(Section, { title: "全量卡原文（memory-card-full.md）", note: `${data?.markdownChars ?? 0} 字`, defaultOpen: false },
          h("div", { className: "qbw-scroll" }, h("pre", null, data?.markdownPreview || "（还没有归档）"))),
        h("div", { className: "qbw-hint" }, `文件：${data?.paths?.markdown ?? ""} · 这张卡没有 prompt 注入文件，所以不会被自动加载。`));
    }
