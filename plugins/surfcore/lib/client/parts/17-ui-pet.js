    // ── 桌宠页：独立栏目，默认不安装，用户自己装 ───────────────────────────
    function PetTab({ toast, unified, setUnified }) {
      const [st, setSt] = useState(null);
      const [busy, setBusy] = useState("");
      const [err, setErr] = useState("");
      const [form, setForm] = useState({ source: "", electronPath: "", appDir: "", mirror: "" });
      const chatCfg = unified?.pet?.chat && typeof unified.pet.chat === "object" ? unified.pet.chat : {};
      const setChat = (key, value) => setUnified?.(["pet", "chat", key], value);

      const read = useCallback(async () => {
        try {
          const r = await api("/pet/status");
          setSt(r);
          setForm((f) => ({
            source: (r.source && r.source.trim()) ? r.source : (r.installed ? f.source : (r.defaults?.zipUrl || f.source)),
            electronPath: (r.electronPath && r.electronPath.trim()) ? r.electronPath : (r.electronDetected || f.electronPath),
            appDir: r.appDir ?? f.appDir,
            mirror: r.mirror ?? f.mirror ?? "",
          }));
          setErr("");
        } catch (e) { setErr(e.message); }
      }, []);
      useEffect(() => { read(); }, [read]);

      const act = async (action, body, busyKey) => {
        setBusy(busyKey || action); setErr("");
        try {
          const r = await api("/pet/" + action, { method: "POST", body: body ?? {} });
          if (r.ok === false) { setErr(r.error || "操作失败"); return; }
          if (toast) toast(action === "install" ? "✓ 桌宠安装完成" : action === "start" ? "✓ 桌宠已启动" : action === "stop" ? "✓ 桌宠已停止" : action === "remove" ? "✓ 桌宠已卸载" : "✓ 已保存");
          await read();
        } catch (e) { setErr(e.message); }
        finally { setBusy(""); }
      };

      // 专注模式：写 pet/focus.json（桌宠菜单也改同一份），并推事件让桌面立刻收住。
      const actFocus = async (enabled) => {
        setBusy("focus"); setErr("");
        try {
          const r = await api("/pet/focus", { method: "POST", body: { enabled, source: "settings" } });
          if (r.ok === false) throw new Error(r.error || "设置失败");
          if (toast) toast(`✓ 专注模式已${enabled ? "开启：不再主动打扰" : "关闭"}`);
          await read();
        } catch (e) { setErr(e.message); }
        finally { setBusy(""); }
      };

      const fmt = (n) => {
        const v = Number(n) || 0;
        return v > 1024 * 1024 ? (v / 1024 / 1024).toFixed(1) + " MB" : Math.max(1, Math.round(v / 1024)) + " KB";
      };
      const kv = (k, v) => h("div", { className: "qbw-kv", key: k }, h("span", null, k), h("span", null, v));

      return h("div", null,
        h("div", { className: "qbw-infobox" },
          "桌宠是独立组件：不随 SurfCore-X 安装，也不影响 QQ / B站 / 记忆 / 语音。",
          "填安装包地址 → 安装 → 填 Electron 路径 → 启动。卸载只删 ~/.dsh/surfcore/pet/app，不碰你的皮肤工程。"),
        h("div", { className: "qbw-card" },
          h("h4", null, "运行状态"),
          kv("状态", st ? (st.running ? "● 运行中" : st.installed ? "○ 已安装 · 未运行" : "未安装") : "读取中…"),
          st && st.installed ? kv("版本", st.version || "—") : null,
          st && st.installed ? kv("占用", fmt(st.sizeBytes)) : null,
          st && st.installed ? kv("目录", h("code", { className: "qbw-code" }, st.dir)) : null,
          st && st.installing ? h(ProgressBar, { pct: st.installing.progress, phase: st.installing.phase, err: st.installing.error, indeterminate: /依赖|模型/.test(String(st.installing.phase || '')) && Number(st.installing.progress || 0) >= 99 }) : null,
          h("div", { className: "qbw-actions" },
            !st || !st.installed ? h(Btn, { disabled: busy === "install" || !form.source.trim(), onClick: async () => {
              const r0 = await api("/pet/install", {
                method: "POST",
                body: {
                  source: form.source.trim(),
                  appDir: form.appDir.trim(),
                  electronPath: form.electronPath.trim(),
                },
              }).catch((e) => ({ ok: false, error: e.message }));
              if (r0 && r0.ok === false) { setErr(r0.error); return; }
              setBusy("install");
              for (let i = 0; i < 600; i += 1) {
                await new Promise((r) => setTimeout(r, 1200));
                const cur = await api("/pet/status").catch(() => null);
                if (!cur) continue;
                setSt(cur);
                const job = cur.installing;
                if (!job) break;
                if (job.phase === "失败") { setErr(job.error || "安装失败"); break; }
                if (job.phase === "完成") break;
              }
              setBusy("");
              if (toast) toast("✓ 安装流程结束");
              await read();
            } }, busy === "install" ? "安装中…" : "安装") : null,
            !st || !st.installed ? h("span", { style: { fontSize: "12px", opacity: 0.7 } }, form.source.trim() ? "" : "← 先在下方「安装设置」填安装包地址，按钮才可点") : null,
            err ? h("div", { className: "qbw-err", style: { width: "100%", marginTop: "6px" } }, err) : null,
            err ? h("div", { style: { display: "flex", gap: "8px", marginTop: "6px", flexWrap: "wrap" } },
              h(Btn, { kind: "qbw-btn2", onClick: () => setForm((f) => ({ ...f, source: st?.defaults?.zipUrl || "https://github.com/Mieksido/surfpet/releases/latest/download/pet-pack.zip" })) }, "用官方最新版"),
              h(Btn, { kind: "qbw-btn2", onClick: async () => {
                setBusy("clean"); setErr("");
                try {
                  const r = await api("/pet/clean", { method: "POST", body: {} });
                  if (r.ok === false) { setErr(r.error || "清理失败"); return; }
                  if (toast) toast("✓ 已清理安装目录，可以重新安装");
                  await read();
                } catch (e) { setErr(e.message); } finally { setBusy(""); }
              } }, busy === "clean" ? "清理中…" : "清理残留后重试")) : null,
            st && st.installed && !st.running ? h(Btn, {
              onClick: () => act("start", { electronPath: form.electronPath.trim() }),
              disabled: !!busy,
            }, "启动") : null,
            st && st.installed && st.running ? h(Btn, { kind: "qbw-btn2", onClick: () => act("stop"), disabled: !!busy }, "停止") : null,
            st && st.installed ? h(Btn, { kind: "qbw-btn2", onClick: () => act("remove"), disabled: !!busy }, "卸载") : null)),
        h("div", { className: "qbw-card", style: { marginTop: "10px" } },
          h("h4", null, "安装设置"),
          h("div", { className: "qbw-hint", style: { margin: "4px 0 8px" } }, "安装包：zip 的本地路径或 http(s) 链接；Electron：本机 electron.exe 的完整路径（安装包不带运行时）。"),
          h("div", { className: "qbw-row" }, h("span", { className: "qbw-label" }, "安装包地址"),
            h("input", { className: "qbw-input", value: form.source, placeholder: "D:/tools/pet-pack.zip 或 https://…", onChange: (e) => setForm((f) => ({ ...f, source: e.target.value })) }),
            h(Browse, { mode: "file", title: "选择安装包 zip", onPick: (v) => setForm((f) => ({ ...f, source: v })) })),
          h("div", { className: "qbw-row" }, h("span", { className: "qbw-label" }, "Electron 路径"),
            h("input", { className: "qbw-input", value: form.electronPath, placeholder: "D:/tools/electron/electron.exe", onChange: (e) => setForm((f) => ({ ...f, electronPath: e.target.value })) }),
            h(Browse, { mode: "file", title: "选择 electron.exe", onPick: (v) => setForm((f) => ({ ...f, electronPath: v })) })),
          h("div", { className: "qbw-row" }, h("span", { className: "qbw-label" }, "安装目录（可选）"),
            h("input", { className: "qbw-input", value: form.appDir, placeholder: "留空 = ~/.dsh/surfcore/pet/app", onChange: (e) => setForm((f) => ({ ...f, appDir: e.target.value })) }),
            h(Browse, { mode: "dir", title: "选择桌宠安装目录", onPick: (v) => setForm((f) => ({ ...f, appDir: v })) })),
          h("div", { className: "qbw-hint", style: { marginTop: "4px" } }, "沙箱 / 只读用户目录的环境里，把安装目录指到可写位置（例如工作区内）。"),
          h("div", { className: "qbw-hint", style: { marginTop: "4px" } },
            "Windows 请填**带盘符**的完整路径（例如 D:\dshwork\pet）；只写 /dshwork/pet 会被装到当前盘。"),
          h("div", { className: "qbw-hint", style: { marginTop: "6px" } },
            `官方最新包：${st?.defaults?.zipUrl || "https://github.com/Mieksido/surfpet/releases/latest/download/pet-pack.zip"}`),
          h("div", { className: "qbw-actions" },
            h(Btn, { kind: "qbw-btn2", onClick: () => setForm((f) => ({ ...f, source: st?.defaults?.zipUrl || "https://github.com/Mieksido/surfpet/releases/latest/download/pet-pack.zip" })) }, "用官方最新版"),
            h(Btn, { kind: "qbw-btn2", disabled: busy === "electron-detect", onClick: () => act("electron-detect") }, busy === "electron-detect" ? "检测中…" : "检测 Electron"),
            h(Btn, { kind: "qbw-btn2", disabled: busy === "electron-install", onClick: () => act("electron-install", { source: "auto" }) },
              busy === "electron-install" ? "下载中…（约 125MB，2~5 分钟）" : `下载 Electron ${st?.defaults?.electronVersion || "45.0.0"}`),
            h(Btn, { kind: "qbw-btn2", disabled: busy === "electron-install-gh", onClick: () => act("electron-install", { source: "github" }, "electron-install-gh") },
              busy === "electron-install-gh" ? "从 GitHub 下载中…" : "GitHub 官方源"),
            h(Btn, { kind: "qbw-btn2", disabled: busy === "config", onClick: () => act("config", form) }, busy === "config" ? "保存中…" : "保存设置")),
          h("div", { className: "qbw-row" }, h("span", { className: "qbw-label" }, "下载链路"),
            h("div", { style: { display: "flex", gap: "8px", flexWrap: "wrap" } },
              ...[
                { id: "", label: "官方（GitHub）" },
                { id: "https://gh-proxy.com", label: "镜像 · gh-proxy" },
                { id: "https://ghproxy.net", label: "镜像 · ghproxy" },
              ].map((opt) => h(Btn, {
                key: opt.id || "official",
                kind: (form.mirror || "") === opt.id ? "qbw-btn" : "qbw-btn2",
                onClick: () => act("config", { ...form, mirror: opt.id }),
              }, ((form.mirror || "") === opt.id ? "● " : "") + opt.label)))),
          h("div", { className: "qbw-hint", style: { marginTop: "4px" } },
            st?.electronDetected ? `已检测到 Electron：${st.electronDetected}` : "没检测到 Electron：点「下载 Electron」自动装到 ~/.dsh/surfcore/pet/runtime（约 125MB）")),
        // ── 桌宠对话：人设 / 记忆 / 模型都来自当前角色，这里只管长短与开关 ──
        h("div", { className: "qbw-card", style: { marginTop: "10px" } },
          h("h4", null, "对话",
            h("span", { className: "qbw-badge " + (st?.proactive?.online ? "ok" : "warn") }, st?.proactive?.online ? "桌宠在线" : "桌宠离线"),
            null),
          h("p", null, "在桌宠上右键「文本对话 / 语音对话」打开对话框；回复会用对应形式（文本或语音），气泡里始终显示文字。人设卡、记忆卡、目的状态跟 QQ / B站 共用当前角色。"),
          h("div", { className: "qbw-hint" },
            `角色：${st?.role?.name ?? "—"} · 模型：${st?.llm?.provider || "—"}/${st?.llm?.model || "—"} · 语音：${st?.voice?.enabled ? `${st.voice.route}（${st.voice.endpoint}）` : "未开启"} · 历史 ${st?.chat?.messages ?? 0} 条`),
          h(Row, { label: "专注模式（不主动打扰）", hint: "开 = 不主动搭话、不弹主动气泡（QQ / 桌宠载体都停）；你自己打开对话仍然正常。桌宠右键菜单里也能切" },
            h("input", {
              className: "qbw-switch",
              type: "checkbox",
              checked: st?.focus?.enabled === true,
              disabled: busy === "focus",
              onChange: (e) => actFocus(e.target.checked),
            })),
          h(Row, { label: "启用桌宠对话", hint: "关掉后对话框不再回话；主动搭话也不走桌宠" },
            h("input", { className: "qbw-switch", type: "checkbox", checked: chatCfg.enabled !== false, onChange: (e) => setChat("enabled", e.target.checked) })),
          h(Row, { label: "把桌宠对话写进记忆卡", hint: "和 QQ / B站 同一张衰减记忆卡（同一套遗忘规则）；关掉就只留在聊天记录里" },
            h("input", { className: "qbw-switch", type: "checkbox", checked: chatCfg.remember !== false, onChange: (e) => setChat("remember", e.target.checked) })),
          h(Row, { label: "文本回复上限（字）", hint: "默认 300" },
            h("input", { className: "qbw-input", type: "number", min: 40, max: 800, value: chatCfg.maxReplyChars ?? 300, onChange: (e) => setChat("maxReplyChars", Number(e.target.value) || 300) })),
          h(Row, { label: "语音回复上限（字）", hint: "默认 120；太长会按句号截断" },
            h("input", { className: "qbw-input", type: "number", min: 20, max: 300, value: chatCfg.voiceMaxChars ?? 120, onChange: (e) => setChat("voiceMaxChars", Number(e.target.value) || 120) })),
          h(Row, { label: "带多少轮上下文", hint: "默认 20 轮；越大越贵" },
            h("input", { className: "qbw-input", type: "number", min: 2, max: 60, value: chatCfg.historyTurns ?? 20, onChange: (e) => setChat("historyTurns", Number(e.target.value) || 20) })),
          h(Row, { label: "思考强度", hint: "默认 low：桌宠闲聊要快；off 最省" },
            h("select", { className: "qbw-select", value: chatCfg.reasoningEffort ?? "low", onChange: (e) => setChat("reasoningEffort", e.target.value) },
              h("option", { value: "off" }, "off（不思考）"), h("option", { value: "low" }, "low（默认）"),
              h("option", { value: "high" }, "high"), h("option", { value: "max" }, "max"))),
          h("div", { className: "qbw-hint" }, "改完点底部「保存」即生效（不用重启桌宠）；用量计入 token 额度「其他」。"),
          st?.proactive?.carrier !== "pet" ? h("div", { className: "qbw-hint" },
            "「主动搭话」目前由 QQ 载体发出：在「目的」页可以把载体切成桌宠。") : null),
        st && st.skins && st.skins.length ? h("div", { className: "qbw-card", style: { marginTop: "10px" } },
          h("h4", null, "内置形象"),
          h("div", { className: "qbw-chips" }, st.skins.map((x) => h("span", { className: "qbw-chip", key: x.id }, x.name))),
          h("div", { className: "qbw-hint", style: { marginTop: "6px" } }, "在桌宠上右键「穿什么呢」切换。")) : null,
        err ? h("div", { className: "qbw-err", style: { marginTop: "8px" } }, err) : null);
    }

    // ── Minecraft 控制 ─────────────────────────────────────────────────────
    function McTab({ toast }) {
      useStyleOnce();
      const [status, setStatus] = useState(null);
      const [busy, setBusy] = useState("");
      const load = useCallback(async () => {
        try {
          const r = await fetch(`${API}/mc/status`);
          setStatus(await r.json());
        } catch (e) {
          setStatus({ ok: false, error: String(e?.message ?? e) });
        }
      }, []);
      useEffect(() => {
        load();
        const timer = setInterval(load, 5000);
        return () => clearInterval(timer);
      }, [load]);
      const act = async (path) => {
        setBusy(path);
        try {
          const r = await fetch(`${API}/mc/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
          const j = await r.json();
          if (j.ok) toast?.(path === "start" ? `已启动 MC 唤醒器${j.pid ? `（PID ${j.pid}）` : ""}` : "已停止 MC 唤醒器");
          else toast?.(j.error || "操作失败");
          await load();
        } catch (e) {
          toast?.(String(e?.message ?? e));
        } finally {
          setBusy("");
        }
      };
      const agent = status?.agent ?? {};
      const game = status?.game ?? null;
      const focus = status?.focus ?? null;
      return h("div", null,
        h("div", { className: "qbw-card", style: { marginBottom: "10px" } },
          h("div", { className: "qbw-kv" }, h("span", null, "唤醒器"), h("span", null, agent.alive ? `运行中（PID ${agent.pid}）` : "未运行")),
          h("div", { className: "qbw-kv" }, h("span", null, "游戏"), h("span", null, game ? `${game.name ?? "?"} @ ${game.x}, ${game.y}, ${game.z} · 血 ${game.health} · 饿 ${game.food}` : "未连接（客户端没开/没进世界）")),
          h("div", { className: "qbw-kv" }, h("span", null, "MC 专注"), h("span", null, focus ? `进行中（到 ${new Date(focus.until).toLocaleTimeString()}）` : "未激活")),
          h("div", { className: "qbw-kv" }, h("span", null, "脚本"), h("span", { style: { fontSize: "12px", opacity: 0.8 } }, agent.path || "—")),
          h("div", { className: "qbw-actions", style: { marginTop: "8px" } },
            h(Btn, { onClick: () => act("start"), disabled: !!busy || agent.alive }, busy === "start" ? "启动中…" : "启动唤醒器"),
            h(Btn, { kind: "qbw-btn2", onClick: () => act("stop"), disabled: !!busy || !agent.alive }, busy === "stop" ? "停止中…" : "停止唤醒器"),
            h(Btn, { kind: "qbw-btn2", onClick: load, disabled: !!busy }, "刷新")),
          status?.error ? h("div", { className: "qbw-err", style: { marginTop: "8px" } }, String(status.error)) : null),
        h("div", { className: "qbw-card" },
          h("div", { className: "qbw-hint" }, "唤醒器会读游戏状态并把事件投到「普忒头服务器群」那个 QQ 会话（和 QQ 共用同一个身份）。游戏里不会因为群聊被打断；主人在私聊/被 @ 时才通知。"),
          h("div", { className: "qbw-hint", style: { marginTop: "6px" } }, "她的 MC 动作：走路/挖矿/右键/潜行/背包/丢东西/开容器（箱子、熔炉、高炉、烟熏炉）/合成（2×2 背包、3×3 工作台）/游戏内截图。")));
    }

    // ── 语音：服务状态 + 音色 + 听感 + 试听 ────────────────────────────────
    function VoiceTab({ toast }) {
      useStyleOnce();
      const [svc, setSvc] = useState(null);
      const [draft, setDraft] = useState(null);
      const [savedJson, setSavedJson] = useState("");
      const [busy, setBusy] = useState("");
      const [previewText, setPreviewText] = useState("呜哇，被你发现啦！我在认真思考呢，才没有摸鱼。");
      const [restart, setRestart] = useState(true);

      const loadServices = useCallback(async () => {
        try { setSvc(await api("/services")); } catch (e) { setSvc({ ok: false, error: String(e?.message ?? e) }); }
      }, []);
      const loadCfg = useCallback(async () => {
        try {
          const r = await api("/voice/settings");
          const v = r.voice ?? {};
          setDraft(v);
          setSavedJson(JSON.stringify(v));
        } catch (e) { toast?.(`读取语音配置失败：${e?.message ?? e}`); }
      }, [toast]);
      useEffect(() => {
        loadServices();
        loadCfg();
        const id = setInterval(loadServices, 10000);
        return () => clearInterval(id);
      }, [loadServices, loadCfg]);

      const dirty = Boolean(draft) && JSON.stringify(draft) !== savedJson;
      const setP = (pathArr, value) => setDraft((c) => {
        const next = JSON.parse(JSON.stringify(c ?? {}));
        setPath(next, pathArr, value);
        return next;
      });
      const tts = draft?.tts ?? {};
      const breeze = tts.breeze ?? {};
      const post = breeze.post ?? {};
      const trigger = draft?.trigger ?? {};

      const serviceAct = async (id, action) => {
        setBusy(`${id}:${action}`);
        try {
          const r = await api("/services", { method: "POST", body: { id, action } });
          toast?.(r.message || (r.ok ? "已执行" : (r.error || "操作失败")));
          await loadServices();
        } catch (e) { toast?.(String(e?.message ?? e)); } finally { setBusy(""); }
      };
      const saveVoice = async () => {
        setBusy("save");
        try {
          const r = await api("/voice/settings", { method: "POST", body: { voice: draft, restartBridge: restart } });
          setDraft(r.voice ?? draft);
          setSavedJson(JSON.stringify(r.voice ?? draft));
          toast?.(r.restarted ? (r.restarted.ok ? "✓ 已保存，桥接已重启" : `已保存，但桥接重启失败：${r.restarted.error ?? ""}`) : "✓ 已保存（没重启桥接，路由改动要重启才生效）");
          await loadServices();
        } catch (e) { toast?.(`保存失败：${e?.message ?? e}`); } finally { setBusy(""); }
      };
      const sendPreview = async () => {
        setBusy("preview");
        try {
          const r = await api("/voice/preview", { method: "POST", body: { text: previewText } });
          toast?.(r.ok
            ? `✓ 已发到 ${r.target ?? "主人私聊"}${r.verified ? "（回读确认语音已落地）" : ""}`
            : `试听失败：${r.error ?? "未知错误"}${r.hint ? `；${r.hint}` : ""}`);
        } catch (e) { toast?.(`试听失败：${e?.message ?? e}`); } finally { setBusy(""); }
      };

      const items = svc?.items ?? [];
      const breezeServer = svc?.breeze ?? null;
      const mc = svc?.mc ?? {};
      const svcRow = (item) => h("div", { className: "qbw-kv", key: item.id, style: { alignItems: "center" } },
        h("span", null,
          h("span", { style: { color: item.alive ? "#5bc97f" : "var(--dsw-alias-label-secondary)", marginRight: "6px" } }, item.alive ? "●" : "○"),
          `${item.label}（:${item.port}）`,
          item.alive && item.pid ? h("span", { style: { opacity: 0.7, fontSize: "12px" } }, ` pid ${item.pid}`) : null),
        h("span", { style: { display: "flex", gap: "6px" } },
          h(Btn, { kind: "qbw-btn2", disabled: !!busy || item.alive, onClick: () => serviceAct(item.id, "start") }, busy === `${item.id}:start` ? "启动中…" : "启动"),
          h(Btn, { kind: "qbw-btn2", disabled: !!busy || !item.alive, onClick: () => serviceAct(item.id, "stop") }, busy === `${item.id}:stop` ? "停止中…" : "停止"),
          h(Btn, { kind: "qbw-btn2", disabled: !!busy, onClick: () => serviceAct(item.id, "restart") }, busy === `${item.id}:restart` ? "重启中…" : "重启")));

      return h("div", null,
        h("div", { className: "qbw-card", style: { marginBottom: "10px" } },
          h("h4", { style: { margin: "0 0 8px" } }, "服务状态"),
          h("div", { className: "qbw-hint", style: { marginBottom: "8px" } }, "语音要能发出去，QQ 桥接和两个音色中继都得在跑；可以在这里一键启停（会话标题栏也有开关）。"),
          items.map(svcRow),

          breezeServer
            ? h("div", { className: "qbw-hint", style: { marginTop: "8px" } },
              breezeServer.configured
                ? `云端额度：今天已用 ${breezeServer.creditsToday} / ${breezeServer.maxCreditsPerDay} credits（${breezeServer.requestsToday} 条语音）`
                : `云端还没配 key：把 brz_… 写进 ${breezeServer.tokenFile || "state/breeze-token"}，或设环境变量 BREEZE_API_KEY`)
            : null,
          svc?.error ? h("div", { className: "qbw-err", style: { marginTop: "8px" } }, String(svc.error)) : null,
          h("div", { className: "qbw-actions", style: { marginTop: "8px" } }, h(Btn, { kind: "qbw-btn2", onClick: loadServices, disabled: !!busy }, "刷新状态"))),

        h("div", { className: "qbw-card", style: { marginBottom: "10px" } },
          h("h4", { style: { margin: "0 0 8px" } }, "音色"),
          h(Row, { label: "启用语音", hint: "总闸。关掉后她只能用文字，qq_send_voice 会被拒绝" },
            h("input", { className: "qbw-switch", type: "checkbox", checked: draft?.enabled !== false, onChange: (e) => setP(["enabled"], e.target.checked) })),
          h(Row, { label: "允许谁触发语音", hint: "owner = 只有主人说话时；anyone = 群里谁都能让她开口" },
            h("select", { className: "qbw-select", value: trigger.who === "owner" ? "owner" : "anyone", onChange: (e) => setP(["trigger", "who"], e.target.value) },
              h("option", { value: "anyone" }, "anyone（谁都可以）"),
              h("option", { value: "owner" }, "owner（仅主人）"))),
          h(Row, { label: "音色来源", hint: "cloud = BreezeBlue 收费音色；local = 免费 edge 音色（失败也会自动回落）" },
            h("select", { className: "qbw-select", value: tts.route === "cloud" ? "cloud" : "local", onChange: (e) => setP(["tts", "route"], e.target.value) },
              h("option", { value: "cloud" }, "cloud（BreezeBlue）"),
              h("option", { value: "local" }, "local（edge-tts）"))),
          h(Row, { label: "角色名", hint: "桥接按角色名选音色，保持与角色卡一致" },
            h("input", { className: "qbw-input", value: tts.character ?? "", onChange: (e) => setP(["tts", "character"], e.target.value) })),
          h(Row, { label: "云端音色", hint: "机灵版偏快、迷糊版更软；也可以直接填 voc_… 开头的 id" },
            h("select", { className: "qbw-select", value: breeze.voice ?? "voc_u3nxkd5578wc", onChange: (e) => setP(["tts", "breeze", "voice"], e.target.value) },
              h("option", { value: "voc_u3nxkd5578wc" }, "机灵版（默认）"),
              h("option", { value: "voc_8yud7hz7c9q2" }, "迷糊版"))),
          h(Row, { label: "语速", hint: "0.5 ~ 2.0；默认 1.05" },
            h("input", { className: "qbw-input", type: "number", step: "0.05", min: "0.5", max: "2", value: breeze.speed ?? 1.05, onChange: (e) => setP(["tts", "breeze", "speed"], Number(e.target.value) || 1.05) })),
          h(Row, { label: "情绪强度", hint: "guidance_scale 1 ~ 10；越大越贴 instructions" },
            h("input", { className: "qbw-input", type: "number", step: "0.5", min: "1", max: "10", value: breeze.guidanceScale ?? 6.5, onChange: (e) => setP(["tts", "breeze", "guidanceScale"], Number(e.target.value) || 6.5) })),
          h(Row, { label: "语气描述", hint: "交给云端音色的 instructions" },
            h("textarea", { className: "qbw-input", rows: 2, style: { width: "100%" }, value: breeze.instructions ?? "", onChange: (e) => setP(["tts", "breeze", "instructions"], e.target.value) })),
          h(Row, { label: "单条字数上限", hint: "超过就按句子截断；默认 200" },
            h("input", { className: "qbw-input", type: "number", min: "20", max: "1000", value: tts.maxChars ?? 200, onChange: (e) => setP(["tts", "maxChars"], Number(e.target.value) || 200) }))),

        h("div", { className: "qbw-card", style: { marginBottom: "10px" } },
          h("h4", { style: { margin: "0 0 8px" } }, "听感（后期处理）"),
          h("div", { className: "qbw-hint", style: { marginBottom: "8px" } }, "只在云端音色上生效：先压高频、加一点回声和随机底噪，再做响度标准化，让她听起来像手机外放，而不是录音室。"),
          h(Row, { label: "启用后期", hint: "关掉就是原始云端音频" },
            h("input", { className: "qbw-switch", type: "checkbox", checked: post.enabled !== false, onChange: (e) => setP(["tts", "breeze", "post", "enabled"], e.target.checked) })),
          h(Row, { label: "低通（Hz）", hint: "越小越闷；默认 7600" },
            h("input", { className: "qbw-input", type: "number", min: "1000", max: "16000", step: "100", value: post.lowpass ?? 7600, onChange: (e) => setP(["tts", "breeze", "post", "lowpass"], Number(e.target.value) || 7600) })),
          h(Row, { label: "响度（LUFS）", hint: "越小越轻：-22 很轻、-14 偏大；默认 -22" },
            h("input", { className: "qbw-input", type: "number", min: "-24", max: "-8", step: "1", value: post.lufs ?? -22, onChange: (e) => setP(["tts", "breeze", "post", "lufs"], Number(e.target.value) || -22) })),
          h(Row, { label: "额外增益（dB）", hint: "标准化之后再整体压/抬，-40 ~ 0；默认 0" },
            h("input", { className: "qbw-input", type: "number", min: "-40", max: "0", step: "1", value: post.gainDb ?? 0, onChange: (e) => setP(["tts", "breeze", "post", "gainDb"], Number(e.target.value) || 0) })),
          h(Row, { label: "底噪下限", hint: "0.005 = 很轻；默认 0.005" },
            h("input", { className: "qbw-input", type: "number", min: "0", max: "0.05", step: "0.001", value: post.ambienceMinLevel ?? 0.005, onChange: (e) => setP(["tts", "breeze", "post", "ambienceMinLevel"], Number(e.target.value) || 0) })),
          h(Row, { label: "底噪上限", hint: "默认 0.013" },
            h("input", { className: "qbw-input", type: "number", min: "0", max: "0.05", step: "0.001", value: post.ambienceMaxLevel ?? 0.013, onChange: (e) => setP(["tts", "breeze", "post", "ambienceMaxLevel"], Number(e.target.value) || 0) })),
          h("div", { className: "qbw-actions", style: { marginTop: "10px" } },
            h(Btn, { onClick: saveVoice, disabled: !!busy || !dirty }, busy === "save" ? "保存中…" : "保存语音设置"),
            h("label", { className: "qbw-hint", style: { display: "flex", alignItems: "center", gap: "6px" } },
              h("input", { type: "checkbox", checked: restart, onChange: (e) => setRestart(e.target.checked) }),
              "保存后重启桥接（改路由/角色必须重启才生效）"),
            dirty ? h("span", { className: "qbw-dirty" }, "● 有改动还没保存") : h("span", { className: "qbw-ok" }, "已保存"))),

        h("div", { className: "qbw-card" },
          h("h4", { style: { margin: "0 0 8px" } }, "试听"),
          h("div", { className: "qbw-hint", style: { marginBottom: "6px" } }, "会用当前保存的设置合成一条，发到主人私聊（先把设置保存了再试）。"),
          h("textarea", { className: "qbw-input", rows: 2, style: { width: "100%" }, value: previewText, onChange: (e) => setPreviewText(e.target.value) }),
          h("div", { className: "qbw-actions", style: { marginTop: "8px" } },
            h(Btn, { onClick: sendPreview, disabled: !!busy || !String(previewText ?? "").trim() }, busy === "preview" ? "发送中…" : "发到我私聊试听"))));
    }

    // ── 工具箱（她能调用的全部能力 + 实时状态）─────────────────────────────