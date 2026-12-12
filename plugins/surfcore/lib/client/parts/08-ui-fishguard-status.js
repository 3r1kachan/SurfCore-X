    // ── 鱼群保护 · 运行状态卡（B站页顶部）────────────────────────────────
    // 用户最关心「到底有没有真的点赞」：这里直接显示今天赞了几条、上次失败在哪个 code、
    // 以及风控冷却到什么时候。数据来自 /bili/fish-guard（当前角色的 fish-guard.json）。
    function FishGuardStatusCard({ busy, toast }) {
      const [data, setData] = useState(null);
      const [err, setErr] = useState("");
      const [permBusy, setPermBusy] = useState(false);
      const [permMsg, setPermMsg] = useState("");
      const load = useCallback(async () => {
        try { setData(await api("/bili/fish-guard")); setErr(""); }
        catch (e) { setErr(e.message); }
      }, []);
      const fixPermission = async () => {
        setPermBusy(true); setPermMsg("");
        try {
          const r = await api("/bili/session-permission", { method: "POST", body: {} });
          setPermMsg(`${r.ok ? "✓" : "✗"} ${r.message ?? (r.ok ? "已处理" : "失败")}`);
        } catch (e) { setPermMsg(`✗ ${e.message}`); }
        finally { setPermBusy(false); }
      };
      useEffect(() => { load(); }, [load]);
      const fg = data?.fishGuard;
      const last = fg?.lastRun;
      const records = Array.isArray(fg?.records) ? fg.records : [];
      const likeHistory = Array.isArray(fg?.likeHistory) ? fg.likeHistory : [];
      const blockedUntil = fg?.likeBlockedUntil ? new Date(fg.likeBlockedUntil).getTime() : 0;
      const blockedMin = blockedUntil > Date.now() ? Math.ceil((blockedUntil - Date.now()) / 60000) : 0;
      const lastOk = last ? (last.failed.length === 0 && last.attempted > 0) : null;
      const lastSkipped = Boolean(last && last.attempted === 0);
      const badge = !data ? "" : blockedMin > 0 ? "warn" : last && last.failed.length ? "bad" : lastOk ? "ok" : "";
      const badgeText = blockedMin > 0 ? `风控冷却 ${blockedMin} 分钟` : lastSkipped ? "上次跳过（0 次请求）" : lastOk === false ? "上次失败" : lastOk ? "上次成功" : "还没跑过";
      const likeHistoryList = likeHistory.length
        ? h("div", { className: "qbw-list" },
            likeHistory.slice(0, 10).map((l, i) => h("div", { key: `${l.at}|${l.rpid}|${i}`, className: "qbw-item", style: { marginTop: "4px" } },
              h("div", { className: "qbw-label" },
                h("span", { className: "qbw-badge ok" }, l.kind === "reply" ? "楼中楼" : "楼层"),
                h("b", null, l.uname ? `@${l.uname}` : "（旧记录，未存昵称）"),
                l.bvid ? h("a", { href: `https://www.bilibili.com/video/${l.bvid}`, target: "_blank", rel: "noreferrer" }, l.bvid) : null),
              h("div", { className: "qbw-hint" },
                l.message ? `「${String(l.message).slice(0, 80)}」` : "（没有评论正文）",
                ` · rpid ${l.rpid ?? "?"}`,
                l.legacy ? " · ⚠️ 旧版只存了 rpid/时间，昵称缺失" : ""),
              h("span", { className: "qbw-hint", style: { whiteSpace: "nowrap" } }, fmtTime(l.at)))))
        : h("div", { className: "qbw-hint", style: { marginTop: "4px" } },
            "她成功点赞后，这里会显示给谁点的、哪条视频、评论内容；dry-run 不记录。");
      return h("div", { className: "qbw-card", style: { margin: "0 0 10px" } },
        h("div", { style: { display: "flex", justifyContent: "space-between", gap: "10px", alignItems: "flex-start", flexWrap: "wrap" } },
          h("div", null,
            h("h4", { style: { margin: 0 } }, "鱼群保护 · 运行状态",
              data ? h("span", { className: "qbw-badge " + badge }, badgeText) : null),
            h("p", { style: { marginTop: "4px" } },
              data?.character ? `当前角色：${data.character.name}（${data.character.id}）` : "当前角色：读取中…",
              " · 记录在 ", h("code", { className: "qbw-code" }, "fish-guard.json"))),
          h("div", { style: { display: "flex", gap: "6px", flexWrap: "wrap" } },
            h(Btn, { kind: "qbw-btn2", onClick: fixPermission, disabled: !!busy || permBusy }, permBusy ? "修复中…" : "修复会话权限"),
            h(Btn, { kind: "qbw-btn2", onClick: load, disabled: !!busy }, "刷新状态"))),
        err ? h("div", { className: "qbw-err", style: { marginTop: "6px" } }, err) : null,
        fg ? h("div", { style: { marginTop: "6px" } },
          h("div", { className: "qbw-kv" }, h("span", null, "今天点赞"), h("span", null, `${fg.dailyLikes ?? 0} / ${fg.maxLikesPerDay ?? "?"} 条`)),
          h("div", { className: "qbw-kv" }, h("span", null, "累计成功 / 失败缓存"), h("span", null, `${fg.likedCount ?? 0} 条 / ${fg.failedCount ?? 0} 条`)),
          h("div", { className: "qbw-kv" }, h("span", null, "登录态"), h("span", null, data.credentials ? "cookie 已配置 ✓" : "缺 cookie —— 取评论会只剩 0~3 条，点赞目标会很少")),
          permMsg ? h("div", { className: permMsg.startsWith("✓") ? "qbw-ok" : "qbw-err", style: { marginTop: "4px" } }, permMsg) : null,
          last ? h("div", { className: "qbw-kv" }, h("span", null, "上次点赞"),
            h("span", { className: lastOk ? "qbw-ok" : lastSkipped ? "qbw-hint" : "qbw-err" },
              lastSkipped
                ? `跳过（${last.skipped[0] ?? "没有目标"}） · ${fmtTime(last.at)}`
                : `${lastOk ? "✓" : "✗"} 尝试 ${last.attempted} 条 · 成功 ${last.liked} 条 · 失败 ${last.failed.length} 条${last.at ? ` · ${fmtTime(last.at)}` : ""}`)) : h("div", { className: "qbw-kv" }, h("span", null, "上次点赞"), h("span", null, "还没跑过（等下一次评论/深读）")),
          last && last.failed.length ? h("div", { className: "qbw-hint", style: { color: "var(--dsw-alias-state-error-primary)" } },
            last.failed.map((f) => `✗ rpid=${f.rpid} code=${f.code ?? "?"} ${f.message ?? ""}`).join("；")) : null,
          last && last.skipped.length ? h("div", { className: "qbw-hint" }, `上次跳过：${last.skipped.join("；")}`) : null,
          blockedMin > 0 ? h("div", { className: "qbw-warnbox" }, `B站 风控冷却中：到 ${fmtTime(fg.likeBlockedUntil)}（约 ${blockedMin} 分钟后可再点）`) : null,
          h("div", { className: "qbw-group", style: { marginTop: "10px" } },
            "最近鱼群检查",
            h("small", null, records.length ? `最近 ${records.length} 条 / 共 ${fg.checkCount ?? records.length} 条` : "还没有记录")),
          records.length ? h("div", { className: "qbw-list" },
            records.slice(0, 6).map((r, i) => {
              const status = r.source === "like"
                ? (r.flooded ? "鱼太多 · 只点赞" : r.likeTargets ? "有鱼 · 可点赞" : "没有鱼 · 不点赞")
                : r.flooded
                  ? (r.gather ? (r.gatherFallback ? "鱼太多 · 强制聚拢" : "鱼太多 · 聚拢到鱼楼") : "鱼太多 · 不发新楼层")
                  : "可发新楼层";
              const cls = r.flooded ? "warn" : r.gather ? "ok" : "";
              return h("div", { key: `${r.at}|${i}`, className: "qbw-item", style: { marginTop: "4px" } },
                h("div", null,
                  h("div", { className: "qbw-label" },
                    h("span", { className: "qbw-badge " + cls }, status),
                    r.bvid ? h("a", { href: `https://www.bilibili.com/video/${r.bvid}`, target: "_blank", rel: "noreferrer" }, r.bvid) : (r.oid ? `oid ${r.oid}` : "—"),
                    h("span", { className: "qbw-badge" }, r.source === "like" ? "点赞检查" : "评论检查")),
                  h("div", { className: "qbw-hint" },
                    `鱼楼层 ${r.fishTopLevel ?? 0} 条 / ${r.fishMids ?? 0} 个鱼账号 · 占比 ${Math.round((r.fishRatio || 0) * 100)}% · 样本 ${r.totalSample ?? 0} 条`,
                    r.gather ? ` · ${r.source === "like" || !r.flooded ? "聚拢候选" : "聚拢到"} ${r.gather.uname || r.gather.rpid}${r.gatherFallback ? "（强制）" : ""}` : "",
                    r.likeTargets ? ` · 可点赞 ${r.likeTargets} 条` : "",
                    r.loggedIn === false ? " · ⚠️ 未带登录态" : "")),
                h("span", { className: "qbw-hint", style: { whiteSpace: "nowrap" } }, fmtTime(r.at)));
            })) : h("div", { className: "qbw-hint", style: { marginTop: "4px" } },
              "还没有检查记录。她下一次 auto 评论 / 独立点赞时会记一笔（鱼太多没发也会记）。"),
          h("div", { className: "qbw-group", style: { marginTop: "10px" } },
            "点赞历史",
            h("small", null, likeHistory.length ? `最近 ${Math.min(likeHistory.length, 10)} 条 / 共 ${fg.likedCount ?? likeHistory.length} 个赞` : "还没有成功点赞记录")),
          likeHistoryList,
          h("div", { className: "qbw-hint", style: { marginTop: "8px" } },
            "点赞只在「她自己决定评论」或单独跑 fish-guard like 时触发；失败原因会写进这里，不再只显示一个「没反应」。"))
          : h("div", { className: "qbw-hint", style: { marginTop: "6px" } }, "读取中…"));
    }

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

    // ── B站 扫码登录（鱼 / 主人）────────────────────────────────────────────
    // 用宿主启动 Edge headless 打开官方登录页，把页面里的二维码取出来显示给用户；
    // 扫码成功后宿主只保存 cookie（鱼写 credentials.json，主人写 owner-credentials.json），
    // 客户端永远拿不到 cookie，只拿到 mid/昵称。
    function BiliQrModal({ target = "owner", onClose, onConfirmed }) {
      const [state, setState] = useState({ phase: "starting" });
      const [allowSameAsOwner, setAllowSameAsOwner] = useState(false);
      const [notice, setNotice] = useState("");
      const idRef = useRef("");
      const confirmedRef = useRef(onConfirmed);
      useEffect(() => { confirmedRef.current = onConfirmed; }, [onConfirmed]);

      const start = useCallback(async () => {
        idRef.current = "";
        setState({ phase: "starting" });
        try {
          const result = await api("/bili/qr/start", { method: "POST", body: { target, allowSameAsOwner } });
          if (!result?.id || !result?.image) throw new Error(result?.error || "没有拿到二维码");
          idRef.current = result.id;
          setState({ phase: "waiting", id: result.id, image: result.image, expected: result.expected ?? {} });
        } catch (e) {
          const message = String(e?.message ?? e);
          setState({
            phase: "error",
            error: (message.includes("未知接口") || message.includes("只支持 GET/POST"))
              ? `${message}（宿主插件还是旧代码：重启 DSH 或重载 surfcore 后这个接口才注册）`
              : message,
          });
        }
      }, [target, allowSameAsOwner]);

      useEffect(() => { start(); }, [start]);

      useEffect(() => {
        const id = state.id;
        if (!id || (state.phase !== "waiting" && state.phase !== "scanned")) return undefined;
        let stopped = false;
        const timer = setInterval(async () => {
          try {
            const result = await api(`/bili/qr/poll?id=${encodeURIComponent(id)}`);
            if (stopped) return;
            if (result.status === "confirmed") {
              stopped = true; clearInterval(timer); idRef.current = "";
              setState({ phase: "confirmed", account: result.account || {} });
              confirmedRef.current?.(result.account, target);
            } else if (result.status === "scanned") {
              setState((s) => ({ ...s, phase: "scanned" }));
            } else if (result.status === "expired") {
              stopped = true; clearInterval(timer); idRef.current = "";
              setState({ phase: "expired" });
            } else if (result.status === "wrong-account") {
              stopped = true; clearInterval(timer); idRef.current = "";
              setState({ phase: "wrong", error: result.error, account: result.account, expected: result.expected });
            } else if (result.status === "failed") {
              stopped = true; clearInterval(timer); idRef.current = "";
              setState({ phase: "error", error: result.error });
            }
          } catch { /* 网络抖动继续轮询；二维码过期会被宿主判 expired */ }
        }, 1500);
        return () => { stopped = true; clearInterval(timer); };
      }, [state.id, state.phase, target]);

      useEffect(() => () => {
        const id = idRef.current;
        idRef.current = "";
        if (id) api("/bili/qr/cancel", { method: "POST", body: { id } }).catch(() => {});
      }, []);

      const close = async () => {
        const id = idRef.current;
        idRef.current = "";
        if (id) await api("/bili/qr/cancel", { method: "POST", body: { id } }).catch(() => {});
        onClose?.();
      };

      const title = target === "fish" ? "扫码绑定示例账号的 B站 账号" : "扫码登录主人的 B站 账号";
      const live = state.phase === "waiting" || state.phase === "scanned";
      return h("div", { className: "qbw-modal-backdrop", onClick: (e) => { if (e.target === e.currentTarget) close(); } },
        h("div", { className: "qbw-modal", style: { maxWidth: "430px" } },
          h("h3", null, title),
          state.phase === "starting" ? h("p", { className: "qbw-hint" }, "正在打开 B站 登录页并取二维码…（约 5~10 秒）") : null,
          live ? h("div", null,
            h("img", {
              src: state.image, alt: "B站登录二维码",
              style: { width: "220px", height: "220px", imageRendering: "pixelated", display: "block", margin: "12px auto", background: "#fff", padding: "10px", borderRadius: "10px" },
            }),
            h("p", { className: "qbw-hint", style: { textAlign: "center" } },
              state.phase === "scanned" ? "已扫码，请在手机上确认登录" : "打开 B站 App → 扫一扫 → 确认登录"),
            h("p", { className: "qbw-hint", style: { textAlign: "center" } },
              target === "owner"
                ? "只保存 cookie 用来读取偏好；不会用主人号发评论/动态。"
                : "绑定后她会用这个号看视频、评论、发动态。"),
            state.expected?.mid ? h("p", { className: "qbw-hint", style: { textAlign: "center" } }, `期望账号：${state.expected.name || (target === "fish" ? "示例账号" : "主人")}（${state.expected.mid}）；扫错号会被拒绝。`) : null,
            target === "fish" ? h("label", { className: "qbw-hint", style: { display: "flex", gap: "6px", alignItems: "center", justifyContent: "center", marginTop: "8px" } },
              h("input", { type: "checkbox", checked: allowSameAsOwner, onChange: (e) => setAllowSameAsOwner(e.target.checked) }),
              "我只有一个 B站 号（主人=示例账号），允许用主人号当示例账号") : null) : null,
          state.phase === "confirmed" ? h("div", null,
            h("p", { style: { textAlign: "center", fontSize: "15px", color: "#67c23a", fontWeight: 600 } }, "✅ 登录成功"),
            h("p", { style: { textAlign: "center" } },
              `${state.account?.name || "（未取到昵称）"}（${state.account?.mid || "?"}）`),
            h("p", { className: "qbw-hint", style: { textAlign: "center" } },
              "已写入凭据。可以在「B站 登录账号」卡片点「核查登录」再确认一次；如果 B站 上改了名，核查会显示最新昵称。"),
            state.account?.savedAt ? h("p", { className: "qbw-hint", style: { textAlign: "center" } }, `保存时间：${new Date(state.account.savedAt).toLocaleString("zh-CN", { hour12: false })}`) : null) : null,
          state.phase === "expired" ? h("div", null,
            h("p", { className: "qbw-err" }, "二维码已过期。"),
            h("p", { className: "qbw-hint" }, "建议：点下面「重新生成」；如果一直过期，确认手机 B站 App 能正常扫码。")) : null,
          state.phase === "wrong" ? h("div", null,
            h("p", { className: "qbw-err" }, `✗ ${state.error || "扫错账号"}`),
            h("p", { className: "qbw-hint" }, "扫错号不会保存。要点：① 想用主人同一个号 → 勾下方「我只有一个 B站 号」再扫；② 想换到别的号 → 点下面「换号（清除旧凭据）」再扫。"),
            h("p", { className: "qbw-hint" }, state.hint || "")) : null,
          state.phase === "error" ? h("div", null,
            h("p", { className: "qbw-err" }, `✗ ${state.error || "扫码失败"}`),
            h("p", { className: "qbw-hint" }, state.hint || "建议：点「重新生成」再试；仍失败请重启 DSH（旧代码可能没有扫码接口）。")) : null,
          notice ? h("p", { className: "qbw-hint", style: { textAlign: "center" } }, notice) : null,
          h("div", { className: "qbw-actions", style: { justifyContent: "center" } },
            state.phase === "confirmed" ? h(Btn, { onClick: close }, "完成") : null,
            live || state.phase === "confirmed" ? null : h(Btn, { onClick: start }, "重新生成"),
            h(Btn, {
              kind: "qbw-btn2",
              onClick: async () => {
                try {
                  const r = await api("/bili/account/reset", { method: "POST", body: { target } });
                  setNotice(`✓ 已清除旧凭据并归档 ${r.archived?.length ?? 0} 个文件；点「重新生成」扫新号即可。`);
                } catch (e) { setNotice(`✗ ${e.message}`); }
              },
            }, "换号（清除旧凭据）"),
            h(Btn, { kind: "qbw-btn2", onClick: close }, "取消"))));
    }
