      // ── 组件更新（2026-10-26）──────────────────────────────────────────
      // 检查在插件里做（git fetch，只读）；界面只负责展示与确认。
      const updates = overview?.updates ?? {};
      const [updateOpen, setUpdateOpen] = useState(false);
      const [compat, setCompat] = useState(null);
      const [compatError, setCompatError] = useState(null);
      const [gateData, setGateData] = useState(null);
      const [gateAlert, setGateAlert] = useState(null);
      const dismissedGates = useRef(new Set());
      // 更新后必须重启 DSH：检查到更新、以及下载完成后都主动提示（只刷新页面不会应用）
      const [restartHint, setRestartHint] = useState(null);
      const [tokenDraft, setTokenDraft] = useState("");
      const saveGithubToken = async (clear = false) => {
        setBusy("token");
        try {
          const r = await api("/updates", { method: "POST", body: clear ? { action: "clear-token" } : { action: "set-token", token: tokenDraft.trim() } });
          if (!r.ok) throw new Error(r.error ?? "保存失败");
          toast(clear ? "✓ 已清除令牌（回到匿名 60 次/小时）" : "✓ 令牌已保存（检查更新改用账号额度 5000 次/小时）");
          setTokenDraft("");
          await reload();
        } catch (e) {
          toast(`✗ ${e.message}${e.hint ? `；${e.hint}` : ""}`);
        } finally { setBusy(""); }
      };
      const [snowError, setSnowError] = useState(null);
      // 手动导入 SnowLuma：先说明"导入的是什么"，再开选择框
      const [snowImport, setSnowImport] = useState(false);
      const [autoPrompted, setAutoPrompted] = useState(false);
      useEffect(() => {
        if (!autoPrompted && updates?.showPrompt) {
          setAutoPrompted(true);
          setUpdateOpen(true);
        }
      }, [updates?.showPrompt, autoPrompted]);
      const checkUpdates = async ({ openOnHit = true } = {}) => {
        setBusy("updates");
        try {
          const r = await api("/updates", { method: "POST", body: { action: "check" } });
          const n = r.pendingCount ?? 0;
          toast(n ? `发现 ${n} 个组件有更新（安装后需重启 DSH）` : "已是最新");
          if (n) setRestartHint({ staged: false, count: n });
          if (n && openOnHit) setUpdateOpen(true);
          await reload();
          return r;
        } catch (e) {
          toast(`✗ 检查更新失败：${e.message}`);
          return null;
        } finally { setBusy(""); }
      };
      // 插件冲突体检：只读扫描；结果必须带“未覆盖项”，不能把“没查到”说成“兼容”。
      const runCompat = async () => {
        setBusy("compat");
        try {
          const r = await api("/compat/scan");
          setCompat(r);
          setCompatError(null);
        } catch (e) {
          setCompat(null);
          setCompatError({
            message: String(e.message || e),
            code: e.code || "",
            hint: e.hint || "确认 DSH 已安装、DSH_HOME/profiles 可读；必要时重启 DSH 后重试。",
          });
        } finally { setBusy(""); }
      };
      // 闸门事件：L2/L3 才弹；L0/L1 只留在通知列表，不打断。
      const gateOverviewRef = useRef(overview);
      useEffect(() => { gateOverviewRef.current = overview; }, [overview]);
      const loadGateEvents = useCallback(async () => {
        try {
          const r = await api("/gate-events?limit=30&includeAcked=0");
          let events = r.events ?? [];
          // 已经连上 SnowLuma 时，旧的「send-channel-down」不该再弹（用户明明连着）。
          // 顺手自动确认掉，避免每次打开设置页都弹同一个 L2。
          const connected = gateOverviewRef.current?.bridge?.snowluma?.connected === true;
          if (connected) {
            const stale = events.filter((e) => e.dedupeKey === "snowluma:send-channel-down");
            if (stale.length) {
              api("/gate-events", { method: "POST", body: { ids: stale.map((e) => e.id) } }).catch(() => {});
              events = events.filter((e) => !stale.includes(e));
            }
          }
          setGateData({ ...r, events });
          // 概览还没加载时先不弹：否则无法判断“现在是否其实连着”，会误弹一次旧告警。
          if (!gateOverviewRef.current) return;
          const top = events.find((x) => (x.level === "L3" || x.level === "L2") && !dismissedGates.current.has(x.id));
          if (top) setGateAlert(top);
          else setGateAlert(null);
        } catch {}
      }, []);
      useEffect(() => {
        loadGateEvents();
        const timer = setInterval(loadGateEvents, 15000);
        return () => clearInterval(timer);
      }, [loadGateEvents]);
      const ackGate = async (id) => {
        try {
          await api("/gate-events", { method: "POST", body: id ? { ids: [id] } : { all: true } });
          setGateAlert(null);
          await loadGateEvents();
        } catch (e) { toast(`✗ 确认失败：${e.message}`); }
      };
      // pickedPath 为空 = 在常见位置里猜；点了「浏览…」就把用户选的路径传进去验证并保存。
      const detectSnowLuma = async (pickedPath = "") => {
        setBusy("detect-snowluma");
        try {
          const body = { action: "detect-snowluma", ...(pickedPath ? { path: pickedPath } : {}) };
          const result = await api("/bridge", { method: "POST", body });
          if (result.ok) {
            toast(`✓ ${result.message}`);
            await reload();
          } else {
            // 失败必须弹出来（不能只 toast 一下就没）；弹窗里直接给「浏览…」和下载页两个下一步。
            setSnowError({
              title: result.title || "没找到 SnowLuma",
              message: result.error || "没找到 SnowLuma",
              hint: result.hint || "点「浏览…」选 SnowLuma2 解压出来的根目录（里面有 app）。",
              tried: Array.isArray(result.tried) ? result.tried : [],
            });
          }
        } catch (error) {
          setSnowError({
            title: "检测失败",
            message: String(error?.message || error),
            hint: "确认 DSH 插件正常（必要时重启 DSH）后重试；还不行就点「浏览…」直接选目录。",
          });
        } finally {
          setBusy("");
        }
      };
      // 手动导入：只接受 SnowLuma 的启动文件（SnowLuma.exe / launcher.bat）。
      // 选完让后端验证并保存安装目录；失败会弹窗说明"这个文件为什么不行"。
      const pickSnowLumaFile = async () => {
        setSnowImport(false);
        try {
          const r = await browseNative("file", "选择 SnowLuma 的启动文件（SnowLuma.exe 或 app\launcher.bat）", "snowluma");
          if (r.ok && r.path) await detectSnowLuma(String(r.path));
          else if (!r.cancelled) toast(`✗ ${r.error || "打不开选择框"}`);
        } catch (e) { toast(`✗ ${e.message}`); }
      };
      // 弹窗里的「浏览…」：选完直接重试检测。
      const pickSnowLuma = async () => {
        try {
          const r = await browseNative("dir", "选择 SnowLuma2 解压出来的根目录（里面有 app）");
          if (r.ok && r.path) await detectSnowLuma(String(r.path));
          else if (!r.cancelled) toast(`✗ ${r.error || "打不开选择框"}`);
        } catch (e) { toast(`✗ ${e.message}`); }
      };
      const act = async (action) => {
        setBusy(action);
        try {
          const res = await api("/bridge", { method: "POST", body: { action } });
          toast(res.ok ? `✓ ${res.message ?? "完成"}` : `✗ ${res.error ?? "失败"}`);
          await reload();
        } catch (e) { toast(`✗ ${e.message}`); } finally { setBusy(""); }
      };
      const runLaunch = async (mode) => {
        const ids = mode === "stop"
          ? ["qq", "bili", "pet", "voice"]
          : Object.entries(launchSel).filter(([, on]) => on).map(([id]) => id);
        if (!ids.length) { toast("✗ 至少勾选一项"); return; }
        setBusy(mode === "stop" ? "launch-stop" : "launch-start");
        setLaunchErr(null);
        try {
          const res = await api("/bridge", { method: "POST", body: {
            action: mode === "stop" ? "stop-selected" : "start-selected",
            components: ids,
            voicePack: voiceBranch,
          } });
          setLaunchResult({ ...res, _mode: mode });
          const bad = (res.items ?? []).filter((x) => !x.ok);
          toast(bad.length
            ? `✗ ${bad.length} 项失败：${bad.map((x) => x.label).join("、")}`
            : `✓ ${mode === "stop" ? "已停止" : "已启动"}：${(res.items ?? []).map((x) => x.label).join("、")}`);
          await reload();
        } catch (e) {
          setLaunchErr({ message: e.message, code: e.code, hint: e.hint });
          toast(`✗ ${mode === "stop" ? "停止" : "启动"}失败：${e.message}${e.hint ? `；${e.hint}` : ""}`);
        } finally { setBusy(""); }
      };
      return h("div", null,
        h("div", { className: "qbw-infobox" },
          "一个窗口管两边：QQ 仍然由原来那个桥接进程收发消息，B站仍然用同一份 bili.config.json。",
          "合体插件不复制配置，只把参数、记忆、身份对齐和扩展接口装到一起。"),
        h("div", { className: "qbw-grid" },
          h("div", { className: "qbw-card" },
            h("h4", null, "QQ 桥接 ", h(StatusDot, { ok: bridge.running && bridge.ok, warn: bridge.running && !bridge.ok }, bridge.running ? "运行中" : "未运行")),
            h("div", { className: "qbw-kv" }, h("span", null, "端口"), h("span", null, bridge.port ?? "—")),
            h("div", { className: "qbw-kv" }, h("span", null, "PID"), h("span", null, bridge.pid ?? bridge.lockPid ?? "—")),
            h("div", { className: "qbw-kv" }, h("span", null, "模式"), h("span", null, overview?.mode?.effective ?? overview?.mode?.local ?? bridge.mode ?? "—")),
            h("div", { className: "qbw-kv" }, h("span", null, "群白名单"), h("span", null, `${overview?.mode?.allowGroups ?? 0} 个`)),
            h("div", { className: "qbw-kv" }, h("span", null, "私聊白名单"), h("span", null, `${overview?.mode?.allowPrivate ?? 0} 人`)),
            h("div", { className: "qbw-actions" },
              h(Btn, { onClick: () => act("start"), disabled: !!busy || bridge.running }, "启动"),
              h(Btn, { kind: "qbw-btn2", onClick: () => act("restart"), disabled: !!busy }, "重启"),
              h(Btn, { kind: "qbw-btn2", onClick: () => act("stop"), disabled: !!busy || !bridge.running }, "停止"))),
          h("div", { className: "qbw-card" },
            h("h4", null, "B站 ", h(StatusDot, { ok: Boolean(bili.available), warn: bili.enabled && !bili.available }, bili.available ? "记忆已生成" : "暂无记忆")),
            h("div", { className: "qbw-kv" }, h("span", null, "记忆同步"), h("span", null, bili.enabled ? "开" : "关")),
            h("div", { className: "qbw-kv" }, h("span", null, "记忆简报"), h("span", null, `${bili.briefChars ?? 0} 字`)),
            h("div", { className: "qbw-kv" }, h("span", null, "生成时间"), h("span", null, fmtTime(bili.generatedAt))),
            h("div", { className: "qbw-kv" }, h("span", null, "隐私复检"), h("span", null, bili.blocked ? "命中，已拦截" : "通过")),
            h("div", { className: "qbw-actions" },
              h(Btn, { kind: "qbw-btn2", onClick: async () => {
                setBusy("refresh-bili");
                try { const r = await api("/memory", { method: "POST", body: { action: "refresh-bili" } }); toast(r.ok ? "✓ B站记忆已刷新" : `✗ ${r.error ?? "失败"}`); await reload(); } catch (e) { toast(`✗ ${e.message}`); } finally { setBusy(""); }
              }, disabled: !!busy }, "刷新 B站记忆"))),
          h("div", { className: "qbw-card" },
            h("h4", null, "合体层 ", h(StatusDot, { ok: scheduler.running }, scheduler.running ? "生物钟在跑" : "生物钟未启动")),
            h("div", { className: "qbw-kv" }, h("span", null, "身份对齐"), h("span", null, `${align.links ?? 0} 条 / 候选 ${align.candidates ?? 0}`)),
            h("div", { className: "qbw-kv" }, h("span", null, "QQ→B站记忆"), h("span", null, memory.qqToBili?.enabled ? "开" : "关")),
            h("div", { className: "qbw-kv" }, h("span", null, "B站→QQ记忆"), h("span", null, memory.biliToQq?.enabled ? "开" : "关")),
            h("div", { className: "qbw-kv" }, h("span", null, "隐私策略"), h("span", null, `v${overview?.privacyPolicyVersion ?? "?"}`)),
            h("div", { className: "qbw-actions" },
              h(Btn, { kind: "qbw-btn2", onClick: () => act("refresh-bili"), disabled: !!busy }, "刷新 B站记忆"))),
          h("div", { className: "qbw-card" },
            h("h4", null, "启动"),
            h("div", { className: "qbw-hint", style: { marginBottom: "8px" } },
              "一键启动会按 QQ / B站 页里的「是否启动」开关拉起对应平台；也可以只启动一边。",
              qqStart ? "" : " QQ 启动开关已关闭。",
              biliStart ? "" : " B站 启动开关已关闭。"),
            h("div", { className: "qbw-kv" },
              h("span", null, "QQ"),
              h("span", null, qqStart ? (bridge.running ? "启动开关开 · 运行中" : "启动开关开 · 未运行") : "启动开关关")),
            h("div", { className: "qbw-kv" },
              h("span", null, "B站"),
              h("span", null, biliStart ? (scheduler.running ? "启动开关开 · 生物钟在跑" : "启动开关开 · 未运行") : "启动开关关")),
            h("div", { className: "qbw-group", style: { marginTop: "8px" } }, "一键启动 SurfCore-X"),
            h("div", { className: "qbw-actions", style: { marginTop: "4px" } },
              h("label", { className: "qbw-row", style: { alignItems: "center", gap: "6px", marginRight: "10px" } },
                h("input", { type: "checkbox", checked: launchSel.qq, onChange: (e) => setLaunchSel((v) => ({ ...v, qq: e.target.checked })) }),
                h("span", null, `QQ（含 SnowLuma）${launch.qq?.running ? " · 运行中" : " · 未运行"}`)),
              h("label", { className: "qbw-row", style: { alignItems: "center", gap: "6px", marginRight: "10px" } },
                h("input", { type: "checkbox", checked: launchSel.bili, onChange: (e) => setLaunchSel((v) => ({ ...v, bili: e.target.checked })) }),
                h("span", null, `B站${launch.bili?.running ? " · 运行中" : " · 未运行"}`)),
              h("label", { className: "qbw-row", style: { alignItems: "center", gap: "6px", marginRight: "10px" } },
                h("input", { type: "checkbox", checked: launchSel.pet, onChange: (e) => setLaunchSel((v) => ({ ...v, pet: e.target.checked })) }),
                h("span", null, `桌宠${launch.pet?.running ? " · 运行中" : (launch.pet?.installed ? " · 未运行" : " · 未安装")}`)),
              h("label", { className: "qbw-row", style: { alignItems: "center", gap: "6px" } },
                h("input", { type: "checkbox", checked: launchSel.voice, onChange: (e) => setLaunchSel((v) => ({ ...v, voice: e.target.checked })) }),
                h("span", null, `语音${launch.voice?.running ? " · 运行中" : " · 未运行"}`))),
            launchSel.voice ? h("div", { className: "qbw-actions", style: { marginTop: "2px", paddingTop: 0 } },
              h("span", { className: "qbw-hint" }, "语音分支："),
              h("label", { className: "qbw-row", style: { alignItems: "center", gap: "4px" } },
                h("input", { type: "radio", name: "voiceBranch", checked: voiceBranch === "voice-local", onChange: () => setVoiceBranch("voice-local") }),
                h("span", null, `本地模型${(launch.voice?.installed ?? []).includes("voice-local") ? "" : "（未安装）"}`)),
              h("label", { className: "qbw-row", style: { alignItems: "center", gap: "4px" } },
                h("input", { type: "radio", name: "voiceBranch", checked: voiceBranch === "voice-cloud", onChange: () => setVoiceBranch("voice-cloud") }),
                h("span", null, `云端模型${(launch.voice?.installed ?? []).includes("voice-cloud") ? "" : "（未安装）"}`))) : null,
            h("div", { className: "qbw-actions", style: { marginTop: "6px" } },
              h(Btn, { onClick: () => runLaunch("start"), disabled: !!busy }, busy === "launch-start" ? "启动中…" : "一键启动 SurfCore-X"),
              h(Btn, { kind: "qbw-btn2", onClick: () => runLaunch("stop"), disabled: !!busy }, busy === "launch-stop" ? "停止中…" : "一键停止（全部）"),
              h(Btn, { kind: "qbw-btn3", onClick: () => goTab?.("qq"), disabled: !!busy }, "去 QQ 页改启动开关"),
              h(Btn, { kind: "qbw-btn3", onClick: () => goTab?.("bili"), disabled: !!busy }, "去 B站 页改启动开关"),
              h(Btn, { kind: "qbw-btn3", onClick: () => goTab?.("voice"), disabled: !!busy }, "语音服务与音色")),
            [["qq", "QQ"], ["bili", "B站"], ["pet", "桌宠"], ["voice", "语音"]].map(([id, label]) =>
              launch[id]?.lastError ? h("div", { className: "qbw-hint", key: `launch-err-${id}`, style: { color: "#c0392b", marginTop: "2px" } },
                `${label}：${launch[id].lastError}`) : null),
            launchErr ? h("div", { className: "qbw-err", style: { marginTop: "6px" } },
              `${launchErr.code ? `（${launchErr.code}）` : ""}${launchErr.message}`,
              launchErr.hint ? h("div", { className: "qbw-hint" }, `建议：${launchErr.hint}`) : null) : null,
            (launchResult?.items ?? []).length ? h("div", { style: { marginTop: "6px" } },
              ...(launchResult.items).map((it) => h("div", { className: "qbw-kv", key: it.id },
                h("span", null, `${it.ok ? "✓" : "✗"} ${it.label}`),
                h("span", null, it.ok ? (it.message || (launchResult?._mode === "stop" ? "已停止" : "已启动")) : `${it.error || "失败"}${it.hint ? `；${it.hint}` : ""}`)))) : null,
            h("label", { className: "qbw-row", style: { alignItems: "center" } },
              h("span", { className: "qbw-label" }, "一键启动成功后弹窗提示"),
              h("input", {
                type: "checkbox",
                checked: unified?.bridge?.startupNotify !== false,
                onChange: (e) => setUnified(["bridge", "startupNotify"], e.target.checked),
              })),
            h("div", { className: "qbw-hint" }, "一键启动会按勾选项启动，已在跑的不重复启动；QQ 会按需打开已安装的 SnowLuma（仍需扫码）。一键停止只停 SurfCore-X 托管的 QQ 桥接、B站生物钟、桌宠和语音包，不会关闭 SnowLuma 本体。人格卡在「角色」页维护。")),
          h("div", { className: "qbw-card" },
            h("h4", null, "更新 ", (() => {
              const rows = updates.results ?? [];
              const bad = rows.filter((x) => !x.available);
              const stale = rows.filter((x) => x.versionStale);
              if (updates.pendingCount > 0) return h(StatusDot, { ok: false, warn: true }, `${updates.pendingCount} 个可更新`);
              if (bad.length) return h(StatusDot, { ok: false, warn: true }, `部分查不到（${bad[0].name}：${bad[0].reason || "网络/限流"}）`);
              if (stale.length) return h(StatusDot, { ok: false, warn: true }, "用的是缓存结果（上次拉取失败）");
              return h(StatusDot, { ok: true }, "已是最新");
            })()),
            h("div", { className: "qbw-kv" }, h("span", null, "上次检查"), h("span", null, updates.lastCheckAt ? fmtTime(updates.lastCheckAt) : "还没查过")),
            (() => {
              // 上次更新的结果必须能看见（成功/失败/待重启/未验证），不能只靠 toast 一闪而过
              const la = updates.lastApply;
              if (!la) return null;
              const color = la.status === "failed" ? "#c0392b" : (la.status === "applied_unverified" ? "#b9770e" : undefined);
              const text = la.status === "failed"
                ? `失败：${la.reason || "原因不明"}${la.hint ? `（${la.hint}）` : ""}`
                : la.status === "pending_restart"
                  ? "已排队，等待退出 DSH 后应用（尚未更新）"
                  : la.status === "applied_unverified"
                    ? `${la.reason || "已应用，尚未验证"}${la.hint ? `（${la.hint}）` : ""}`
                    : `${la.reason || "结果未知"}${la.hint ? `（${la.hint}）` : ""}`;
              return h("div", { className: "qbw-kv" }, h("span", null, "上次更新"), h("span", { style: { color } },
                text,
                la.status === "failed"
                  ? h(Btn, {
                    kind: "qbw-btn2", disabled: !!busy,
                    onClick: async () => {
                      setBusy("rollback");
                      try {
                        const r = await api("/updates", { method: "POST", body: { action: "rollback", id: la.component || "surfcore" } });
                        if (r.ok) toast(`✓ ${r.message ?? "已回滚"}（请重启 DSH）`);
                        else toast(`✗ 回滚失败：${r.reason ?? r.error ?? "原因不明"}${r.hint ? `；${r.hint}` : ""}`);
                        await reload();
                      } catch (e) { toast(`✗ 回滚失败：${e.message}`); } finally { setBusy(""); }
                    },
                  }, busy === "rollback" ? "回滚中…" : "回滚到更新前")
                  : null));
            })(),
            h("div", { className: "qbw-kv" }, h("span", null, "组件"), h("span", null,
              (updates.results ?? []).length
                ? updates.results.map((item) => {
                  // 三种结果必须说清（AGENTS 1.7）：有更新 / 已是最新 / 查不到（附原因）。
                  // 不允许把"查不到/失败"显示成"最新"（2026-10-29 事故）。
                  const ver = item.latestVersion
                    ? (item.ahead
                      ? ` 本地 v${item.installedVersion} 领先发布 v${item.latestVersion}`
                      : ` v${item.installedVersion ?? "?"}→v${item.latestVersion}`)
                      + (item.versionStale ? "（缓存）" : "")
                    : "";
                  const st = item.status ?? "";
                  if (st === "update") return `${item.name}（有更新${ver}）`;
                  if (st === "latest") return `${item.name}（已是最新${ver}）`;
                  if (st === "blocked") return `${item.name}（更新被阻止：${item.blocked || item.reason || "原因不明"}）`;
                  if (st === "failed") return `${item.name}（检查失败：${item.reason || "原因不明"}）`;
                  if (st === "unknown") return `${item.name}（查不到：${item.reason || "原因不明"}）`;
                  if (item.available) return `${item.name}${item.updateAvailable ? `（有更新${ver}）` : `（已是最新${ver}）`}`;
                  return `${item.name}（查不到：${item.reason || "原因不明"}）`;
                }).join(" · ")
                : "还没检查")),
            (() => {
              // 查不到/失败：原因 + 建议，常驻显示（不能只留一句"不可查"）
              const bad = (updates.results ?? []).filter((x) => x.status === "unknown" || x.status === "failed" || x.status === "blocked");
              if (!bad.length) return null;
              return h("div", { className: "qbw-hint", style: { color: "#c0392b", marginTop: "4px" } },
                bad.map((x) => `${x.name}：${x.reason || "原因不明"}${x.hint ? `（${x.hint}）` : ""}`).join("；"));
            })(),
            (updates.results ?? []).filter((item) => item.available && item.blocked && item.updateAvailable).length
              ? h("div", { className: "qbw-hint", style: { color: "#c0392b" } },
                "有组件因本地改动/未推送提交被拒，详情点「查看详情」。")
              : null,
            (updates.pending ?? []).length
              ? h("div", { className: "qbw-hint", style: { marginTop: "2px" } },
                "下载完成 ≠ 已更新：需要完全退出 DSH 再打开才会应用（只刷新页面不会生效）。")
              : null,
            h("div", { className: "qbw-actions" },
              h(Btn, { onClick: () => checkUpdates(), disabled: !!busy }, busy === "updates" ? "检查中…" : "检查更新"),
              h(Btn, { kind: "qbw-btn2", onClick: runCompat, disabled: !!busy }, busy === "compat" ? "体检中…" : "插件体检"),
              (updates.results ?? []).some((x) => x.status === "unknown" || x.status === "failed")
                ? h(Btn, {
                  kind: "qbw-btn2",
                  onClick: async () => {
                    const payload = {
                      at: new Date().toISOString(),
                      version: updates.results?.find((x) => x.id === "surfcore")?.installedVersion ?? "",
                      results: (updates.results ?? []).map((x) => ({
                        id: x.id, status: x.status, code: x.code, reason: x.reason, hint: x.hint,
                        installedVersion: x.installedVersion, latestVersion: x.latestVersion, channel: x.channel,
                      })),
                    };
                    try {
                      await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
                      toast("✓ 诊断信息已复制，可直接贴给开发者");
                    } catch (e) {
                      toast(`✗ 复制失败（${e.message}）：请截图更新卡片`);
                    }
                  },
                }, "复制诊断")
                : null,
              (updates.results ?? []).some((x) => x.updateAvailable && x.downloadUrl)
                ? h(Btn, { kind: "qbw-btn2", onClick: () => window.open((updates.results ?? []).find((x) => x.updateAvailable && x.downloadUrl).downloadUrl, "_blank", "noopener") }, "去下载新版")
                : null,
              (updates.pending ?? []).length
                ? h(Btn, {
                  onClick: async () => {
                    setBusy("apply-update");
                    try {
                      const ids = (updates.pending ?? []).map((x) => x.id);
                      const r = await api("/updates", { method: "POST", body: { action: "apply", ids } });
                      const staged = (r.results ?? []).filter((x) => x.ok && x.staged);
                      const failed = (r.results ?? []).filter((x) => !x.ok);
                      if (r.ok && staged.length) {
                        toast(`⏳ 已下载 ${staged.length} 个组件，退出并重新打开 DSH 后应用（尚未更新）`);
                        setRestartHint({ staged: true, count: staged.length });
                      }
                      else if (r.ok) toast(`✓ 已更新 ${r.updated} 个组件${r.restartRequired ? "，请重启对应服务" : ""}`);
                      else {
                        const f = failed[0] ?? {};
                        toast(`✗ 更新失败${f.code ? `（${f.code}）` : ""}：${f.reason ?? f.error ?? "原因不明"}${f.hint ? `；建议：${f.hint}` : ""}`);
                      }
                      await reload();
                    } catch (e) { toast(`✗ 更新失败：${e.message}`); } finally { setBusy(""); }
                  },
                }, busy === "apply-update" ? "更新中…" : `立即更新（${(updates.pending ?? []).length}）`)
                  : (updates.lastApply?.deterministic
                    ? h(Btn, { onClick: () => window.open("https://github.com/Mieksido/surfcore/releases/latest", "_blank", "noopener") },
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
