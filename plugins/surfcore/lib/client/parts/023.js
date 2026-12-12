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
