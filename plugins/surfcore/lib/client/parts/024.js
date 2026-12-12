    // ── 观看历史（B站页之外的单页）────────────────────────────────────────
    // 数据来源：debrief / watch-video 写入的 watch-history.jsonl；
    // 旧角色没有历史文件时，自动从 bili-memory.json 补出「看过」的视频。
    function WatchTab({ busy, setBusy, toast, goTab }) {
      const [data, setData] = useState(null);
      const [err, setErr] = useState("");
      const [q, setQ] = useState("");
      const [expandedRows, setExpandedRows] = useState(() => new Set());
      const load = useCallback(async () => {
        setBusy("watch-load");
        try { setData(await api("/watch-history?limit=300")); setErr(""); }
        catch (e) { setErr(e.message); }
        finally { setBusy(""); }
      }, [setBusy]);
      useEffect(() => { load(); }, [load]);
      const items = useMemo(() => {
        const all = Array.isArray(data?.items) ? data.items : [];
        const query = q.trim().toLowerCase();
        if (!query) return all;
        return all.filter((x) => `${x.title} ${x.up} ${x.bvid}`.toLowerCase().includes(query));
      }, [data, q]);
      const stats = data?.stats ?? {};
      const fmtDur = (sec) => {
        const n = Number(sec) || 0;
        if (!n) return "—";
        return n >= 3600 ? `${Math.floor(n / 3600)}:${String(Math.floor((n % 3600) / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}` : `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`;
      };
      const modeText = (item) => item.mode === "memory" ? "旧记忆" : item.mode === "full" ? (item.frames ? "深看 · 有截图" : "深看") : item.mode === "frames" ? "抽帧" : "浅看";
      const timeText = (item) => {
        if (item.unknownDate) return "日期未知";
        if (item.dateOnly) return `${new Date(item.at).toLocaleDateString("zh-CN")}（旧记忆）`;
        return fmtTime(item.at);
      };
      const actions = data?.actions ?? {};
      const actionsReady = Boolean(data && data.actions);
      const badgeOf = (kind) => kind === "gather" ? "warn" : (kind === "ta" || kind === "share" ? "ok" : "");
      const toggleRow = (key) => setExpandedRows((prev) => {
        const next = new Set(prev);
        if (next.has(key)) next.delete(key); else next.add(key);
        return next;
      });
      const actionCell = (item, rowKey) => {
        if (!actionsReady) return h("span", { className: "qbw-hint" }, "—");
        const list = Array.isArray(item.actions) ? item.actions : [];
        if (!list.length) return h("span", { className: "qbw-hint" }, "仅看了");
        const expanded = expandedRows.has(rowKey);
        const shown = expanded ? list : list.slice(0, 3);
        const rest = list.length - shown.length;
        return h("div", { className: "qbw-list", style: { gap: "3px" } },
          shown.map((action, index) => h("div", {
            key: `${action.kind}|${action.at}|${index}`,
            style: { display: "flex", gap: "6px", alignItems: "baseline", flexWrap: "wrap" },
          },
            h("span", { className: "qbw-badge " + badgeOf(action.kind) }, action.label),
            action.text ? h("span", { className: "qbw-hint", style: { maxWidth: "240px" } }, action.text) : null,
            h("span", { className: "qbw-hint", style: { opacity: 0.7 } }, fmtTime(action.at).slice(5, 16)),
            action.beforeFirstWatch ? h("span", { className: "qbw-hint", style: { opacity: 0.55 } }, "早于本地观看") : null)),
          rest > 0 ? h(Btn, { kind: "qbw-btn2", onClick: () => toggleRow(rowKey), style: { padding: "0 6px", fontSize: "10.5px" } }, `展开 +${rest}`) : null,
          expanded && list.length > 3 ? h(Btn, { kind: "qbw-btn2", onClick: () => toggleRow(rowKey), style: { padding: "0 6px", fontSize: "10.5px" } }, "收起") : null);
      };
      return h("div", null,
        h("div", { className: "qbw-infobox" },
          "这里是她**真正看过**的视频历史（按当前角色隔离）：每次 ", h("code", { className: "qbw-code" }, "debrief"),
          " / ", h("code", { className: "qbw-code" }, "watch-video"), " 都会自动记一笔；",
          "「操作」列来自评论记账 + 收藏 + 动态（旧评论只存前 40 字预览；聚拢回复会标「鱼群保护」）。",
          "旧角色没有历史文件时，会从 B站 记忆里补出「看过」的视频。文件：", h("code", { className: "qbw-code" }, "watch-history.jsonl")),
        h("div", { className: "qbw-grid", style: { marginTop: "10px" } },
          h("div", { className: "qbw-card" }, h("h4", null, "今天"), h("div", { className: "qbw-meter-head" }, h("b", null, stats.today ?? 0), h("span", { className: "qbw-hint" }, "条"))),
          h("div", { className: "qbw-card" }, h("h4", null, "最近 7 天"), h("div", { className: "qbw-meter-head" }, h("b", null, stats.last7d ?? 0), h("span", { className: "qbw-hint" }, "条"))),
          h("div", { className: "qbw-card" }, h("h4", null, "深看 / 抽帧"), h("div", { className: "qbw-meter-head" }, h("b", null, stats.deep ?? 0), h("span", { className: "qbw-hint" }, "条"))),
          h("div", { className: "qbw-card" }, h("h4", null, "不同视频"), h("div", { className: "qbw-meter-head" }, h("b", null, stats.uniqueVideos ?? 0), h("span", { className: "qbw-hint" }, stats.backfilled ? `其中 ${stats.backfilled} 条来自旧记忆` : "条")))),
        h("div", { className: "qbw-search", style: { marginTop: "12px" } },
          h("input", { className: "qbw-input", placeholder: "搜标题 / UP / BV", value: q, onChange: (e) => setQ(e.target.value) }),
          h(Btn, { kind: "qbw-btn2", onClick: load, disabled: !!busy }, busy === "watch-load" ? "刷新中…" : "刷新"),
          h(Btn, { kind: "qbw-btn2", onClick: () => goTab?.("bili"), disabled: !!busy }, "去 B站 页")),
        data && actionsReady ? h("div", { className: "qbw-hint", style: { marginTop: "8px" } },
          `操作（已关联观看）：评论 ${actions.comments ?? 0} 条（主评论 ${actions.main ?? 0} · 聚拢 ${actions.gather ?? 0} · 回复 ${actions.reply ?? 0} · 搭话 ${actions.ta ?? 0} · 分享 ${actions.share ?? 0}）`,
          ` · 收藏 ${actions.favorite ?? 0} · 发动态 ${actions.dynamic ?? 0} · 仅看 ${actions.watchedOnly ?? 0} 条`) : null,
        data && !actionsReady ? h("div", { className: "qbw-warnbox" },
          "操作列需要新版宿主：当前 DSH 还是旧代码（接口没返回 actions）。重启 DSH 或重载 surfcore 后再刷新本页。") : null,
        err ? h("div", { className: "qbw-err", style: { margin: "8px 0" } }, `✗ ${err}`) : null,
        !data && !err ? h("div", { className: "qbw-hint", style: { padding: "20px 0" } }, "读取观看历史…") : null,
        data && items.length === 0 ? h("div", { className: "qbw-card", style: { marginTop: "10px" } },
          h("div", { className: "qbw-hint" }, q ? "没有匹配的记录。" : "还没有观看记录。下一次 debrief / watch-video 会自动记一笔；旧数据会在读取时从 B站 记忆补出来。")) : null,
        items.length ? h("div", { className: "qbw-scroll", style: { maxHeight: "420px", marginTop: "10px" } },
          h("table", { className: "qbw-table" },
            h("thead", null, h("tr", null,
              h("th", null, "时间"), h("th", null, "视频"), h("th", null, "UP"), h("th", null, "时长"), h("th", null, "读法"), h("th", null, "评分"), h("th", null, "操作"))),
            h("tbody", null, items.map((item, i) => {
              const rowKey = `${item.bvid}|${item.at}|${i}`;
              return h("tr", { key: rowKey },
                h("td", { style: { whiteSpace: "nowrap", color: "var(--dsw-alias-label-tertiary)" } }, timeText(item)),
                h("td", null,
                  item.bvid
                    ? h("a", { href: `https://www.bilibili.com/video/${item.bvid}`, target: "_blank", rel: "noreferrer" }, item.title || item.bvid)
                    : (item.title || "（无标题）"),
                  item.bvid && item.title ? h("div", { className: "qbw-hint" }, item.bvid) : null),
                h("td", null, item.up || "—"),
                h("td", { style: { whiteSpace: "nowrap" } }, fmtDur(item.duration)),
                h("td", { style: { whiteSpace: "nowrap" } }, h("span", { className: "qbw-badge " + (item.mode === "full" || item.mode === "frames" ? "ok" : "") }, modeText(item))),
                h("td", { style: { whiteSpace: "nowrap" } }, item.score == null ? "—" : `${item.score}/20`),
                h("td", { style: { minWidth: "220px" } }, actionCell(item, rowKey)));
            })))) : null,
        data ? h("div", { className: "qbw-hint", style: { marginTop: "8px" } },
          `共 ${data.total ?? items.length} 条${q ? `（过滤后 ${items.length} 条）` : ""} · 数据文件 ${data.file || "—"}`) : null);
    }
