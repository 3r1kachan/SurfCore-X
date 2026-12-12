                      "此版本无法自动更新：手动下载")
                    : null),
              h(Btn, { kind: "qbw-btn2", onClick: () => setUpdateOpen(true), disabled: !(updates.results ?? []).length }, "查看详情"))),
          h("div", { style: { marginTop: "8px", paddingTop: "8px", borderTop: "1px solid rgba(127,127,127,.18)" } },
            h("div", { className: "qbw-hint" },
              updates.githubTokenConfigured
                ? "GitHub 令牌：已配置（检查更新走账号额度 5000 次/小时）"
                : "GitHub 令牌：未配置（匿名 60 次/小时，共享 IP 时可能遇到“查不到：限流”）"),
            h("div", { style: { display: "flex", gap: "8px", alignItems: "center", marginTop: "6px", flexWrap: "wrap" } },
              h("input", {
                type: "password",
                value: tokenDraft,
                placeholder: updates.githubTokenConfigured ? "已配置；要更换请粘贴新令牌" : "粘贴只读 token（可留空）",
                onChange: (e) => setTokenDraft(e.target.value),
                style: { width: "280px" },
              }),
              h(Btn, { kind: "qbw-btn2", disabled: !!busy || !tokenDraft.trim(), onClick: () => saveGithubToken(false) },
                busy === "token" ? "保存中…" : "保存令牌"),
              updates.githubTokenConfigured
                ? h(Btn, { kind: "qbw-btn2", disabled: !!busy, onClick: () => saveGithubToken(true) }, "清除")
                : null),
            h("div", { className: "qbw-hint", style: { marginTop: "4px" } },
              "只需要“读公开仓库”的权限；令牌只存在本机 config.json，不会上传，也不会出现在诊断信息里。")),
          (gateData?.events ?? []).length
            ? h("div", { className: "qbw-card" },
              h("h4", null, "安全提醒 ", h("span", { className: "qbw-badge " + ((gateData?.counts?.L3 ?? 0) > 0 ? "bad" : "warn") },
                `未确认 ${gateData?.counts?.unacked ?? 0} 条`)),
              (gateData.events ?? []).slice(0, 6).map((ev) => h("div", { className: "qbw-kv", key: ev.id },
                h("span", null, `${ev.level} · ${ev.gate}`),
                h("span", null, `${ev.impact || ev.reason?.message || ev.event}${ev.ack ? "" : "（未确认）"}`))),
              h("div", { className: "qbw-hint" }, "L0 静默、L1 仅记录；L2/L3 才弹窗。"),
              h("div", { className: "qbw-actions", style: { marginTop: "6px" } },
                h(Btn, { kind: "qbw-btn2", onClick: () => ackGate(null), disabled: !(gateData?.counts?.unacked > 0) }, "全部确认"),
                h(Btn, { kind: "qbw-btn2", onClick: loadGateEvents }, "刷新")))
            : null,
          h(AdvancedSettings, { note: "SnowLuma 安装 / 扩展与平台：装好后很少改" },
            h("div", { className: "qbw-card" },
              h("h4", null, "SnowLuma 安装"),
              (bridge.running && snow.diagnosis?.state && snow.diagnosis.state !== "ok")
                ? h("div", { className: "qbw-err", style: { margin: "6px 0" } },
                  `SnowLuma 连接异常（${snow.diagnosis.state}）：${snow.diagnosis.hint || "请检查 SnowLuma 是否运行并已登录"}`)
                : null,
              h("p", null, "第一次使用：下载官方 SnowLuma2 → 解压 → 点「检测已安装的 SnowLuma」→ 启动 QQ 并扫码。"),
              h("div", { className: "qbw-kv" }, h("span", null, "当前安装目录"), h("span", null, snow.launcherPath || "未设置")),
              h("div", { className: "qbw-actions" },
                h(Btn, { kind: "qbw-btn2", onClick: () => window.open(snow.downloadUrl || "https://github.com/SnowLuma/SnowLuma/releases/latest", "_blank", "noopener") }, "打开官方下载页"),
                h(Btn, { onClick: () => detectSnowLuma(), disabled: !!busy }, "检测已安装的 SnowLuma"),
                h(Btn, { kind: "qbw-btn2", onClick: () => setSnowImport(true), disabled: !!busy }, "手动选择已安装的 SnowLuma"),
                h(Browse, { mode: "dir", title: "选择 SnowLuma2 解压出来的根目录（里面有 app）", onPick: (picked) => detectSnowLuma(picked) }),
                h(Btn, { kind: "qbw-btn2", onClick: () => act("start-snowluma"), disabled: !!busy }, "只打开 SnowLuma")),
              h("div", { className: "qbw-hint" }, "检测只会在常见位置里猜。装在别处（例如 D:\软件\SnowLuma2）就点「手动选择已安装的 SnowLuma」，选 SnowLuma.exe 或 app\launcher.bat（也可以直接选解压根目录）。"),
              h("div", { className: "qbw-hint" }, "「手动选择」只是告诉插件你装好的 SnowLuma 在哪：不下载、不安装、不移动、不删除任何文件。"),
              h("div", { className: "qbw-hint" }, "SurfCore-X 只负责检测、打开和查看连接状态；SnowLuma2 本体按 EULA 不随插件分发，安装与扫码仍需你完成。")),
            h("div", { className: "qbw-card" },
              h("h4", null, "扩展与平台"),
              h("div", { className: "qbw-kv" }, h("span", null, "已启用扩展"), h("span", null, `${(overview?.extensions ?? []).filter((x) => x.enabled).length} / ${(overview?.extensions ?? []).length}`)),
              h("div", { className: "qbw-kv" }, h("span", null, "平台"), h("span", null, (overview?.platforms ?? []).map((x) => `${x.name}${x.status === "planned" ? "(预留)" : ""}`).join(" · "))),
              h("div", { className: "qbw-hint", style: { marginTop: "6px" } }, "贴吧已预留接口：接适配器即可，不改主流程。")))),
        h("div", { className: "qbw-actions" },
          h(Btn, { kind: "qbw-btn2", onClick: reload, disabled: !!busy }, "刷新状态"),
          h(Btn, { kind: "qbw-btn3", onClick: async () => {
            setBusy("backup");
            try { const r = await api("/diagnostics", { method: "POST", body: { action: "backup" } }); toast(`✓ 已备份 ${r.created?.length ?? 0} 个文件`); } catch (e) { toast(`✗ ${e.message}`); } finally { setBusy(""); }
          }, disabled: !!busy }, "立即备份配置")),
        snowImport ? h("div", { className: "qbw-modal-backdrop", onClick: (e) => { if (e.target === e.currentTarget) setSnowImport(false); } },
          h("div", { className: "qbw-modal" },
            h("h3", null, "导入 SnowLuma 的安装位置"),
            h("p", null, "这里导入的是**你已经装好的 SnowLuma 的启动文件**，不是安装包；SurfCore-X 不会下载、不会安装、不会移动或删除任何文件。"),
            h("p", { className: "qbw-hint" }, "请选择下面任意一个："),
            h("ul", { style: { margin: "4px 0 8px", paddingLeft: "18px", fontSize: "12px", lineHeight: "19px" } },
              h("li", null, "SnowLuma.exe —— SnowLuma2 目录里的主程序"),
              h("li", null, "app\launcher.bat —— 标准布局里的启动脚本"),
              h("li", null, "解压出来的 SnowLuma2 根目录（点「改为选择目录」）")),
            h("p", { className: "qbw-hint" }, "选完只会做两件事：验证这个位置确实是 SnowLuma、把安装目录记进配置。不复制、不改名、不卸载。"),
            h("div", { className: "qbw-actions" },
              h(Btn, { onClick: pickSnowLumaFile, disabled: !!busy }, "选择文件…"),
              h(Btn, { kind: "qbw-btn2", onClick: async () => { setSnowImport(false); await pickSnowLuma(); } }, "改为选择目录"),
              h(Btn, { kind: "qbw-btn2", onClick: () => setSnowImport(false) }, "取消")))) : null,
        snowError ? h(ErrorModal, {
          title: snowError.title,
          message: snowError.message,
          hint: snowError.hint,
          tried: snowError.tried,
          disabled: !!busy,
          actions: [
            { label: "浏览…选择目录", onClick: async () => { setSnowError(null); await pickSnowLuma(); } },
            { label: "打开官方下载页", kind: "qbw-btn2", onClick: () => window.open(snow.downloadUrl || "https://github.com/SnowLuma/SnowLuma/releases/latest", "_blank", "noopener") },
          ],
          onClose: () => setSnowError(null),
        }) : null,
        restartHint ? h("div", { className: "qbw-modal-backdrop", onClick: (e) => { if (e.target === e.currentTarget) setRestartHint(null); } },
          h("div", { className: "qbw-modal" },
            h("h3", null, restartHint.staged ? "更新已下载：重启 DSH 后生效" : "有可用更新：安装后需要重启 DSH"),
            h("p", null, restartHint.staged
              ? "文件已经下载并排队，退出 DSH 后会自动替换（尚未更新）。只刷新页面不会应用。"
              : "这里只是发现了新版本；点「立即更新」下载后，需要完全退出 DSH 再打开，新版本才会生效。"),
            h("ol", { style: { margin: "6px 0 8px", paddingLeft: "20px", fontSize: "12px", lineHeight: "20px" } },
              h("li", null, "完全退出 DSH（包括托盘图标 / 任务栏里的窗口，不能只关设置页）"),
              h("li", null, "重新打开 DSH"),
              h("li", null, "回到这里点「检查更新」确认版本已变")),
            h("p", { className: "qbw-hint" },
              "为什么必须重启：更新助手要等 DSH 退出后才替换文件；插件本身跑在 DSH 进程里，没法热更新自己。"),
            h("div", { className: "qbw-actions" },
              restartHint.staged
                ? h(Btn, { onClick: () => setRestartHint(null) }, "我知道了")
                : h(Btn, { onClick: () => { setRestartHint(null); setUpdateOpen(true); } }, "去更新"),
              h(Btn, { kind: "qbw-btn2", onClick: () => setRestartHint(null) }, "稍后")))
          ) : null,
        updateOpen ? h(UpdatesModal, {
          status: updates,
          toast,
          onClose: () => setUpdateOpen(false),
          onDone: async () => { setUpdateOpen(false); await reload(); },
        }) : null,
        (compat || compatError) ? h(CompatModal, {
          report: compat,
          error: compatError,
          busy,
          toast,
          onClose: () => { setCompat(null); setCompatError(null); },
          onRetry: runCompat,
        }) : null,
        gateAlert ? h(GateAlertModal, {
          event: gateAlert,
          onClose: () => { if (gateAlert) dismissedGates.current.add(gateAlert.id); setGateAlert(null); },
          onAck: ackGate,
        }) : null);
    }

    // ── QQ 鱼群保护 · 最近触发（QQ 页顶部）────────────────────────────────
    // 以前触发只写活动日志，设置页看不到「刚才为什么没说话」。桥接现在把每次新触发
    // 写进 social-v2.json 的 fishGuardLog，这张卡直接读它。
    function QqFishGuardStatusCard({ busy }) {
      const [data, setData] = useState(null);
      const [err, setErr] = useState("");
      const load = useCallback(async () => {
        try { setData(await api("/fish-guard/qq")); setErr(""); }
        catch (e) { setErr(e.message); }
      }, []);
      useEffect(() => { load(); }, [load]);
      const items = Array.isArray(data?.items) ? data.items : [];
      const reasonText = (item) => {
        if (item.reason === "fish-count") return `不同鱼 ${item.fishCount} 条`;
        if (item.reason === "fish-streak") return `连续 ${item.consecutiveFish} 条鱼`;
        if (item.reason === "fish-streak-single") return `单鱼连发 ${item.consecutiveFish} 条`;
        if (item.reason === "fish-ratio") return `鱼占比 ${Math.round((item.fishRatio || 0) * 100)}%（${item.fishMessages}/${item.totalMessages}）`;
        if (item.reason === "cooldown") return "冷却续期";
        return item.reason || "触发";
      };
      const remain = (item) => {
        const t = item.until ? new Date(item.until).getTime() : 0;
        return t > Date.now() ? `${Math.ceil((t - Date.now()) / 60000)} 分钟后解除` : "已解除";
      };
      return h("div", { className: "qbw-card", style: { margin: "0 0 10px" } },
        h("div", { style: { display: "flex", justifyContent: "space-between", gap: "10px", alignItems: "flex-start", flexWrap: "wrap" } },
          h("div", null,
            h("h4", { style: { margin: 0 } }, "QQ 鱼群保护 · 最近触发",
              data ? h("span", { className: "qbw-badge " + (data.active > 0 ? "warn" : "ok") }, data.active > 0 ? `保护中 ${data.active} 个群` : "当前没有保护中的群") : null),
            h("p", { style: { marginTop: "4px" } },
              data ? `最近 30 次触发 · 今天 ${data.today ?? 0} 次 · 记录在 social-v2.json` : "读取中…")),
          h(Btn, { kind: "qbw-btn2", onClick: load, disabled: !!busy }, "刷新触发记录")),
        err ? h("div", { className: "qbw-err", style: { marginTop: "6px" } }, err) : null,
        data && items.length === 0 ? h("div", { className: "qbw-hint", style: { marginTop: "6px" } },
          "还没有触发记录。鱼群密度到阈值时，这里会出现「哪个群、什么原因、保护到什么时候」。") : null,
        items.length ? h("div", { className: "qbw-list", style: { marginTop: "6px" } },
          items.slice(0, 6).map((item, i) => h("div", { key: `${item.key}|${item.at}|${i}`, className: "qbw-item", style: { marginTop: "4px" } },
            h("div", null,
              h("div", { className: "qbw-label" },
                item.groupName || `群 ${item.groupId || "?"}`,
                h("span", { className: "qbw-badge " + (item.active ? "warn" : "") }, item.active ? "保护中" : "已结束"),
                item.ended ? h("span", { className: "qbw-badge" }, "最近一次") : null),
              h("div", { className: "qbw-hint" }, `${reasonText(item)} · ${fmtTime(item.at)}${item.until ? ` · ${remain(item)}` : ""}`)),
            h("span", { className: "qbw-pill" }, `${item.fishCount} 条鱼 / ${item.fishMessages} 条鱼消息`))),
          items.length > 6 ? h("div", { className: "qbw-hint" }, `还有 ${items.length - 6} 条更早的记录（接口最多返回 30 条）`) : null) : null,
        data?.config ? h("div", { className: "qbw-hint", style: { marginTop: "6px" } },
          `规则：窗口 ${Math.round((data.config.windowMs || 0) / 60000)} 分钟 · 冷却 ${Math.round((data.config.cooldownMs || 0) / 60000)} 分钟 · 不同鱼 ≥${data.config.maxFish} · 连续 ${data.config.maxConsecutiveFish} 条 · 单鱼 ${data.config.singleFishMaxConsecutive} 条`) : null);
    }

    // ── 目的机制（主动找主人）：独立栏目「目的」里的设置与状态 ──────────────
    // 载体（QQ / 桌宠）由 PurposeCarrierCard 选择；这里只做节奏、素材、预览与试一次。
    // 状态/预览/出发都走 /purpose/*：插件按当前载体路由到桥接或桌宠。
    function PurposeCard({ cfg, set, busy, setBusy, toast, carrier }) {
      const P = cfg?.purpose && typeof cfg.purpose === "object" ? cfg.purpose : {};
      const pv = (key, fallback) => (P[key] === undefined || P[key] === null || P[key] === "" ? fallback : P[key]);
      const setP = (key, value) => set(["purpose", key], value);
      const [status, setStatus] = useState(null);
      const [error, setError] = useState("");
      const [preview, setPreview] = useState(null);
      const [msg, setMsg] = useState("");

      const load = async () => {
        try {
          const r = await api("/purpose/status");
          setStatus(r);
          setError(r.ok === false ? (r.error || "读取目的状态失败") : "");
        } catch (e) { setError(e.message); }
      };
      useEffect(() => { void load(); }, []);

      const doPreview = async () => {
        setBusy("purpose-preview");
        setMsg("");
        try {
          const r = await api("/purpose/preview", { method: "POST", body: {} });
          if (!r.ok) throw new Error(r.error ?? r.reason ?? "预览失败");
          setPreview(r);
          setMsg(`✓ 预览已生成（素材 ${r.materials?.length ?? 0} 条，未发送）`);
        } catch (e) {
          setPreview(null);
          setMsg(`✗ ${e.message}${e.data?.reason ? `（${e.data.reason}）` : ""}`);
        } finally { setBusy(""); }
      };

      const doRun = async () => {
        const toPet = false; // 桌宠已移除（2026-12-11），载体固定 QQ
        const ok = confirm(toPet
          ? "现在就让示例账号在桌宠气泡里主动搭话一次？\n\n会真的生成一句话（算一次模型回合）；语音载体还会合成语音。"
          : "现在就让示例账号按「目的机制」主动私聊你一次？\n\n这会真的发 QQ 消息（不占每日分享/评论额度，但会算一次模型回合）。");
        if (!ok) return;
        setBusy("purpose-run");
        setMsg("");
        try {
          const r = await api("/purpose/run", { method: "POST", body: { force: true } });
          if (!r.ok) throw new Error(r.error ?? r.reason ?? "投递失败");
          setMsg(toPet
            ? `✓ 已推到桌宠气泡：${r.message?.text ?? r.selected?.text ?? "一句话"}`
            : `✓ 已投递：${r.selected?.text ?? "一轮目的"}（等她说）`);
          toast(toPet ? "✓ 桌宠主动搭话已发送" : "✓ 目的回合已投递");
          await load();
        } catch (e) {
          setMsg(`✗ ${e.message}${e.data?.reason ? `（${e.data.reason}）` : ""}`);
        } finally { setBusy(""); }
      };

      const applyPreset = (name) => {
        const presets = {
          calm: { label: "保守", gapMinMs: 240 * 60000, gapMaxMs: 480 * 60000, dailyMax: 2, quietStart: "23:00", quietEnd: "09:00", initialDelayMinMs: 60 * 60000 },
          normal: { label: "默认", gapMinMs: 150 * 60000, gapMaxMs: 300 * 60000, dailyMax: 4, quietStart: "23:30", quietEnd: "08:30", initialDelayMinMs: 30 * 60000 },
          active: { label: "活跃", gapMinMs: 60 * 60000, gapMaxMs: 120 * 60000, dailyMax: 6, quietStart: "00:30", quietEnd: "07:30", initialDelayMinMs: 15 * 60000 },
        };
        const p = presets[name];
        if (!p) return;
        for (const [key, value] of Object.entries(p)) if (key !== "label") setP(key, value);
        toast(`✓ 已套用「${p.label}」节奏，记得保存`);
      };

      const st = status?.state ?? {};
      const dailyMax = Number(pv("dailyMax", 4)) || 0;
      const outcomeText = {
        sent: "已发出", silent: "她选择没说", failed: "失败，将重试",
        "delivery-failed": "投递失败，将重试", pending: "等回合",
      }[st.lastOutcome] ?? (st.lastOutcome || "—");
      const at = (ms) => (ms ? new Date(ms).toLocaleString("zh-CN", { hour12: false }) : "—");
      const numberRow = (label, key, fallback, hint, { min = 0, max = 9999, step = 1 } = {}) => h(Row, { label, hint },
        h("input", {
          className: "qbw-input", type: "number", min, max, step,
          value: pv(key, fallback),
          onChange: (e) => setP(key, e.target.value === "" ? undefined : Number(e.target.value)),
        }));
      const minutesRow = (label, key, fallback, hint, { min = 0, max = 1440 } = {}) => h(Row, { label, hint },
        h("input", {
          className: "qbw-input", type: "number", min, max,
          value: Math.round(Number(pv(key, fallback * 60000)) / 60000),
          onChange: (e) => setP(key, Math.max(0, Math.round(Number(e.target.value) || 0)) * 60000),
        }));
      const textRow = (label, key, fallback, hint, placeholder) => h(Row, { label, hint },
        h("input", {
          className: "qbw-input", value: pv(key, fallback), placeholder,
          onChange: (e) => setP(key, e.target.value),
        }));
      const stepBox = (label, value, hint) => h("div", {
        key: label,
        style: { flex: "1 1 92px", minWidth: "92px", padding: "7px 9px", border: "1px solid #e3e6ee", borderRadius: "8px", background: "#fafbff" },
      },
        h("div", { style: { fontSize: "11px", opacity: 0.65 } }, label),
        h("div", { style: { fontWeight: 600, fontSize: "15px", lineHeight: 1.4 } }, value),
        hint ? h("div", { style: { fontSize: "11px", opacity: 0.6 } }, hint) : null);
      const needLabel = { play: "玩", learn: "学", install: "装", connect: "陪", care: "关心", share: "分享", identity: "自我", create: "创作", consume: "体验" };
      const drives = st.drives && typeof st.drives === "object" ? st.drives : {};
      const driveRows = Object.entries(drives)
        .sort((a, b) => Number(b[1]) - Number(a[1]))
        .slice(0, 5)
        .map(([need, value]) => {
          const pct = Math.max(0, Math.min(100, Math.round(Number(value) * 100) || 0));
          return h("div", { key: need, style: { display: "flex", alignItems: "center", gap: "6px", marginTop: "4px" } },
            h("span", { style: { width: "34px", fontSize: "12px", opacity: 0.75 } }, needLabel[need] ?? need),
            h("div", { style: { flex: 1, height: "7px", borderRadius: "4px", background: "#e9edf5", overflow: "hidden" } },
              h("div", { style: { width: `${pct}%`, height: "100%", borderRadius: "4px", background: "#6aa9ff" } })),
            h("span", { style: { width: "34px", textAlign: "right", fontSize: "12px", opacity: 0.7 } }, `${pct}%`));
        });
      const goals = Array.isArray(st.goals) ? st.goals : [];
      const flow = [
        ["素材", st.materialCount ?? "—", "QQ/B站/记忆/人格"],
        ["观察", st.observationCount ?? 0, "出现/谁提/正负"],
        ["目标假设", st.goalCount ?? goals.length, "归属/置信/风险"],
        ["候选", st.candidateCount ?? "—", "去重/多样性"],
        ["今天", `${st.countToday ?? 0}/${dailyMax || "∞"}`, "已投递"],
      ];

      return h("div", { className: "qbw-card", style: { marginBottom: "10px" } },
        h("div", { style: { display: "flex", justifyContent: "space-between", gap: "10px", alignItems: "flex-start", flexWrap: "wrap" } },
          h("div", null,
            h("h4", { style: { margin: 0 } }, "主动找主人 · 目的机制",
              status ? h("span", { className: "qbw-badge " + (status.enabled ? "ok" : "warn") }, status.enabled ? "开" : "关") : null,
              status?.carrier ? h("span", { className: "qbw-badge" }, "载体：QQ") : null,
              status?.focus ? h("span", { className: "qbw-badge warn" }, "专注中 · 自动停") : null),
            h("p", { style: { marginTop: "4px" } },
              "不是关键词触发器：从 QQ + B站 + 人格卡 + 记忆卡里形成「目标假设」，带归属 / 置信度 / 风险，再决定分享、索取、邀请还是倾诉。",
              "载体在顶部卡片里选：桌宠 = 气泡/语音，QQ = 私聊；两边共用这一套逻辑与状态。")),
          h(Btn, { kind: "qbw-btn2", onClick: load, disabled: !!busy }, "刷新状态")),
        error ? h("div", { className: "qbw-err", style: { marginTop: "6px" } }, error) : null,
        status?.availability ? h("div", { className: "qbw-hint", style: { marginTop: "4px" } },
          `载体现状：${status.availability.pet?.installed ? (status.availability.pet.running ? (status.availability.pet.online ? "桌宠在线" : "桌宠已启动 · 还没连上") : "桌宠已安装 · 未运行") : "桌宠未安装"}；` +
          `QQ ${status.availability.qq?.running ? "桥接在跑" : "桥接没在跑"}${status.availability.qq?.mode ? `（模式 ${status.availability.qq.mode}）` : ""}。`) : null,
        status?.focus ? h("div", { className: "qbw-hint", style: { marginTop: "4px", color: "#b26a00" } },
          "专注模式开着：自动主动搭话已暂停（QQ / 桌宠都不发）；手动「立即试一次」仍可用。去「桌宠」页或右键菜单关闭。") : null,
        status ? h("div", { className: "qbw-hint", style: { marginTop: "6px" } },
          `今天 ${st.countToday ?? 0}/${dailyMax || "不限"} · 上次：${outcomeText}${st.lastRunAt ? `（${at(st.lastRunAt)}）` : ""} · 下次：${at(st.nextFireAt)}`,
          st.lastPurpose ? h("div", null, `上次的目的：${st.lastPurpose}`) : null,
          st.lastSkip?.reason ? h("div", null, `最近一次没出发：${st.lastSkip.reason}${st.lastSkip.at ? `（${at(st.lastSkip.at)}）` : ""}`) : null,
          st.pending?.length ? h("div", null, `心里还惦记着：${st.pending.slice(-3).map((p) => p.text).join("；")}`) : null) : h("div", { className: "qbw-hint" }, status?.ok === false ? "这个载体暂时读不到状态" : "读取中…"),

        h("details", { open: true, style: { marginTop: "10px", borderTop: "1px dashed #e1e6f0", paddingTop: "8px" } },
          h("summary", { style: { cursor: "pointer", fontWeight: 600 } }, "它是怎么想的 · 当前链路"),
          h("div", { className: "qbw-hint", style: { marginTop: "6px" } },
            "素材 → 事件理解（谁的目标）→ 评价/驱力 → 目标假设（置信度/风险）→ 选择 → 发送 → 回执/反馈。每一步都在下面可调。"),
          h("div", { style: { display: "flex", gap: "6px", flexWrap: "wrap", marginTop: "8px" } },
            flow.map(([label, value, hint]) => stepBox(label, value, hint))),
          driveRows.length ? h("div", { style: { marginTop: "10px" } },
            h("div", { style: { fontSize: "12px", opacity: 0.7, marginBottom: "2px" } }, "当前驱力（凭什么这次更想聊这个）"),
            driveRows) : null,
          goals.length ? h("div", { style: { marginTop: "10px" } },
            h("div", { style: { fontSize: "12px", opacity: 0.7, marginBottom: "2px" } }, "当前目标假设（前 3 个）"),
            goals.slice(0, 3).map((g) => h("div", { key: g.id, className: "qbw-hint", style: { marginTop: "3px" } },
              `[${g.ownerLabel}/${g.domain}] ${g.intent}（置信 ${Math.round((g.confidence || 0) * 100)}% · 风险 ${Math.round((g.risk || 0) * 100)}%）`))) : null,
          (st.lastEmotionLabel || st.lastEmotionText) ? h("div", { className: "qbw-hint", style: { marginTop: "8px" } },
            `最近情绪：${st.lastEmotionLabel || st.lastEmotionText}`) : null),

        h("div", { className: "qbw-actions", style: { borderTop: "none", marginTop: "8px", paddingTop: "0", flexWrap: "wrap" } },
          h("span", { className: "qbw-hint" }, "节奏预设（只改节奏，不改开关/素材）："),
          h(Btn, { kind: "qbw-btn2", onClick: () => applyPreset("calm"), disabled: !!busy }, "保守"),
          h(Btn, { kind: "qbw-btn2", onClick: () => applyPreset("normal"), disabled: !!busy }, "默认"),
          h(Btn, { kind: "qbw-btn2", onClick: () => applyPreset("active"), disabled: !!busy }, "活跃")),

        h("details", { open: true, style: { marginTop: "8px" } },
          h("summary", { style: { cursor: "pointer", fontWeight: 600 } }, "节奏与安静"),
          h(Row, { label: "启用目的机制", hint: "关掉后不会主动私聊；手动「立即试一次」仍可用" },
            h("input", { className: "qbw-switch", type: "checkbox", checked: pv("enabled", true) !== false, onChange: (e) => setP("enabled", e.target.checked) })),
          minutesRow("两次之间至少（分钟）", "gapMinMs", 150, "默认 150；两枪之间至少隔这么久", { min: 5, max: 1440 }),
          minutesRow("两次之间最多（分钟）", "gapMaxMs", 300, "默认 300；到点后随机挑", { min: 5, max: 1440 }),
          minutesRow("启动后先等（分钟）", "initialDelayMinMs", 30, "重启/换角色后第一枪的起跑延迟", { min: 1, max: 720 }),
          numberRow("每天最多几次", "dailyMax", 4, "0 = 不限（仍受 token 额度约束）", { min: 0, max: 24 }),
          h(Row, { label: "安静时段", hint: "HH:MM，例如 23:30 ~ 08:30；两个相同 = 不设安静时段" },
            h("div", { style: { display: "flex", gap: "6px", alignItems: "center" } },
              h("input", { className: "qbw-input", style: { width: "90px" }, value: pv("quietStart", "23:30"), onChange: (e) => setP("quietStart", e.target.value) }),
              h("span", null, "~"),
              h("input", { className: "qbw-input", style: { width: "90px" }, value: pv("quietEnd", "08:30"), onChange: (e) => setP("quietEnd", e.target.value) }))),
          minutesRow("你空闲多久才打扰（分钟）", "idleThresholdMs", 30, "你刚说过话 / 她刚发过言时先不插嘴", { min: 0, max: 720 })),

        h("details", { style: { marginTop: "8px" } },
          h("summary", { style: { cursor: "pointer", fontWeight: 600 } }, "素材与目标"),
          numberRow("翻多久以内的 QQ 记忆（小时）", "materialWindowHours", 72, "默认 72；B站 另有窗口", { min: 1, max: 336 }),
          numberRow("B站 记忆窗口（天）", "biliWindowDays", 7, "默认 7 天", { min: 1, max: 60 }),
          numberRow("最多带多少条素材", "maxMaterials", 36, "默认 36；太多会挤占提示词", { min: 6, max: 80 }),
          numberRow("素材少于多少就不硬找话", "minMaterials", 2, "有 pending / 人格卡 / 记忆卡时不受此限", { min: 0, max: 20 }),
          numberRow("提示词最多给几个方向", "maxCandidates", 6, "默认 6；会按需要/归属去重", { min: 3, max: 10 })),

        h("details", { style: { marginTop: "8px" } },
          h("summary", { style: { cursor: "pointer", fontWeight: 600 } }, "重试 / 上限 / 目标"),
          minutesRow("失败后多久重试（分钟）", "retryMs", 15, "投递失败 / 回合报错", { min: 1, max: 360 }),
          numberRow("最多重试几次", "maxAttempts", 3, "连续失败后回到正常间隔", { min: 1, max: 10 }),
          numberRow("提示词硬上限（字符）", "promptMaxChars", 16000, "超出会截中间、保留头尾指令", { min: 4000, max: 30000, step: 1000 }),
          textRow("找哪个 QQ（留空 = ownerQQ）", "ownerUin", "", "必须同时在 allow.private，且与示例账号互为好友", "1000100001")),

        h("div", { className: "qbw-actions", style: { borderTop: "none", marginTop: "8px", paddingTop: "0", flexWrap: "wrap" } },
          h(Btn, { kind: "qbw-btn2", onClick: doPreview, disabled: !!busy }, busy === "purpose-preview" ? "生成中…" : "预览这一轮（不发）"),
          h(Btn, { kind: "qbw-btn2", onClick: doRun, disabled: !!busy }, busy === "purpose-run" ? "投递中…" : "立即试一次（真发）")),
        msg ? h("div", { className: msg.startsWith("✗") ? "qbw-err" : "qbw-hint", style: { marginTop: "6px" } }, msg) : null,
        preview ? h("details", { style: { marginTop: "8px" } },
          h("summary", null, `预览：${preview.selected?.text ?? "（没有选中目的）"}${preview.selected?.needLabel ? ` · 需求 ${preview.selected.needLabel}` : ""}${preview.selected?.actionLabel ? ` · 行动 ${preview.selected.actionLabel}` : ""} · 素材 ${preview.materials?.length ?? 0} 条`),
          h("textarea", { className: "qbw-textarea", readOnly: true, rows: 18, style: { marginTop: "6px" }, value: preview.prompt ?? "" })) : null,
        h("div", { className: "qbw-hint", style: { marginTop: "6px" } },
          "载体 = 桌宠时：所有节奏参数保存即生效（插件每次读配置）；不需要重启桥接。",
          "载体 = QQ 时：节奏参数要重启桥接才生效（桥接只在启动时读 config.json），但切换载体本身 30 秒内生效。",
          "目的状态跟着当前角色走：换人格卡/记忆卡后按新角色重新生成动机，不会继承上一个角色。",
          "硬闸门：安静时段 / 每天上限 / 你正在聊天 / token 额度 / 好友关系，任一不过都不会发。"));
    }

    // ── 目的机制 · 载体选择（桌宠 / QQ）──────────────────────────────────
    // 2026-10-25 用户要求：目的机制独立成一个栏目；载体可选桌宠或 QQ，
    // 未安装桌宠的用户默认 QQ。同一时刻只有一个载体在发，避免两边同时收到。
