    // ── 诊断 ────────────────────────────────────────────────────────────────
    function DiagnosticsTab({ busy, setBusy, toast, reload }) {
      const [diag, setDiag] = useState(null);
      const [logs, setLogs] = useState(null);
      const [err, setErr] = useState("");
      const [backups, setBackups] = useState([]);
      const [flow, setFlow] = useState(null);   // 一键安装：页面内弹窗（不依赖原生 confirm/prompt）

      const load = useCallback(async () => {
        try {
          const r = await api("/diagnostics");
          setDiag(r);
          setErr("");
        } catch (e) { setErr(e.message); }
        try {
          const c = await api("/config");
          setBackups(c.backups ?? []);
        } catch {}
      }, []);
      useEffect(() => { load(); }, [load]);

      const loadLogs = async () => {
        setBusy("logs");
        try {
          const r = await api("/logs?lines=160");
          setLogs(r);
        } catch (e) { toast(`✗ ${e.message}`); } finally { setBusy(""); }
      };
      const openInstall = async () => {
        setFlow({ phase: "scan", owner: "", selected: [], groups: [], snow: null, steps: [], error: "" });
        try {
          const scan = await api("/diagnostics", { method: "POST", body: { action: "install-scan" } });
          const groups = scan.groups ?? [];
          setFlow({
            phase: "form",
            snow: scan.snow ?? {},
            groups,
            selected: groups.map((g) => g.id),
            owner: scan.snow?.uin || "",
            steps: [],
            error: scan.error || "",
          });
        } catch (e) {
          setFlow({ phase: "error", steps: [], groups: [], selected: [], owner: "", snow: null,
            error: /未知 action/.test(String(e.message)) ? "后端还是旧版本：关掉 DSH 再开一次" : e.message });
        }
      };
      const startInstall = async () => {
        const chosen = flow?.selected ?? [];
        setFlow((f) => ({ ...f, phase: "running", steps: [] }));
        try {
          await api("/diagnostics", { method: "POST", body: {
            action: "install-run",
            ownerQQ: String(flow?.owner ?? "").trim(),
            groups: chosen,
          } });
          for (let i = 0; i < 120; i += 1) {
            await new Promise((r) => setTimeout(r, 2500));
            const d = await api("/diagnostics").catch(() => null);
            if (!d) continue;
            setDiag(d);
            setFlow((f) => (f ? { ...f, steps: d.install?.steps ?? [], phase: d.install?.running ? "running" : "done" } : f));
            if (!d.install?.running) break;
          }
          await reload();
        } catch (e) {
          setFlow((f) => (f ? { ...f, phase: "error", error: e.message } : f));
        }
      };
      const doctorFix = async () => {
        setBusy("doctor");
        try {
          const r = await api("/diagnostics", { method: "POST", body: { action: "doctor-fix" } });
          const changed = r.changed ?? [];
          toast(changed.length
            ? `✓ 已补齐：${changed.join("、")}${r.restartRequired ? "（重启 DSH 生效）" : ""}`
            : "✓ 没有需要补的");
          await load();
        } catch (e) {
          const msg = /未知 action/.test(String(e.message))
            ? "后端还是旧版本：关掉 DSH 再开一次，让插件加载新代码"
            : e.message;
          toast(`✗ ${msg}`);
        } finally { setBusy(""); }
      };
      const backupAll = async () => {
        setBusy("backup");
        try {
          const r = await api("/diagnostics", { method: "POST", body: { action: "backup" } });
          toast(`✓ 已备份 ${r.created?.length ?? 0} 个文件`);
          await load();
        } catch (e) { toast(`✗ ${e.message}`); } finally { setBusy(""); }
      };
      const restore = async (name) => {
        if (!confirm(`确定用备份 ${name} 覆盖当前文件？会先自动备份当前文件。`)) return;
        setBusy("restore");
        try {
          const r = await api("/diagnostics", { method: "POST", body: { action: "restore", name } });
          toast(`✓ 已恢复 ${r.target}`);
          await load();
          await reload();
        } catch (e) { toast(`✗ ${e.message}`); } finally { setBusy(""); }
      };

      const checkRows = (diag?.checks ?? []).map((c) => h("div", { className: "qbw-kv", key: c.name },
        h("span", null, `${c.level === "warn" ? "⚠️" : c.ok ? "✓" : "✗"} ${c.name}`),
        h("span", null, `${c.detail ?? ""}${c.fix ? ` · 怎么补：${c.fix}` : ""}`)));
      const pathRows = Object.entries(diag?.paths ?? {}).map(([k, v]) => h("div", { className: "qbw-kv", key: k },
        h("span", null, k),
        h("span", null, String(v))));
      const backupRows = backups.slice(0, 20).map((b) => h("div", { className: "qbw-item", key: b.name },
        h("div", null,
          h("div", { className: "qbw-label" }, b.name),
          h("div", { className: "qbw-hint" }, `${fmtBytes(b.bytes)} · ${fmtTime(new Date(b.mtime).toISOString())}`)),
        h(Btn, { kind: "qbw-btn2", onClick: () => restore(b.name), disabled: !!busy }, "恢复")));

      const actionBar = h("div", { className: "qbw-actions", style: { borderTop: "none", marginTop: 0, paddingTop: 0 } },
        h(Btn, { kind: "qbw-btn", onClick: openInstall }, "一键安装（全部）"),
        h(Btn, { kind: "qbw-btn2", onClick: doctorFix, disabled: !!busy }, busy === "doctor" ? "配置中…" : "只补缺失项"),
        h(Btn, { kind: "qbw-btn2", onClick: load, disabled: !!busy }, "重新体检"),
        h(Btn, { kind: "qbw-btn2", onClick: backupAll, disabled: !!busy }, "备份全部配置"));

      const installRows = (diag?.install?.steps ?? []).map((x) => h("div", { className: "qbw-kv", key: x.key + x.at },
        h("span", null, `${x.status === "ok" ? "✓" : x.status === "fail" ? "✗" : "⏳"} ${x.name}`),
        h("span", null, x.detail ?? "")));
      const installCard = (diag?.install?.steps ?? []).length
        ? h("div", { className: "qbw-card" },
            h("h4", null, "一键安装进度 ", h("span", { className: "qbw-badge " + (diag.install.running ? "" : "ok") }, diag.install.running ? "进行中" : "已结束")),
            installRows)
        : null;

      const cards = diag ? h("div", { className: "qbw-grid", style: { marginTop: "8px" } },
        h("div", { className: "qbw-card" },
          h("h4", null, "本分支 ", h("span", { className: "qbw-badge ok" }, `v${diag.fork?.version ?? "?"}`)),
          h("div", { className: "qbw-kv" }, h("span", null, "身份"), h("span", null, diag.fork?.name ?? "SurfCore-X")),
          h("div", { className: "qbw-kv" }, h("span", null, "基线"), h("span", null, diag.fork?.base ?? "surfcore 0.7.23")),
          h("div", { className: "qbw-kv" }, h("span", null, "版本线"), h("span", null, "独立（不跟随上游自动更新）")),
          h("div", { className: "qbw-kv" }, h("span", null, "模块"), h("span", null,
            `${diag.modules?.running ?? 0}/${diag.modules?.enabled ?? 0} 运行中${(diag.modules?.failed ?? []).length ? ` · 未起来：${diag.modules.failed.join("、")}` : ""}`)),
          h("div", { className: "qbw-kv" }, h("span", null, "工具面"), h("span", null, diag.fork?.toolProfile ?? "balanced")),
          h("div", { className: "qbw-hint" }, diag.fork?.note ?? "本分支版本线独立，上游新功能按 docs/guides/UPSTREAM-PORT-PLAN.md 手工比对。")),
        h("div", { className: "qbw-card" },
          h("h4", null, "体检 ", h("span", { className: "qbw-badge " + (diag.ok ? "ok" : "bad") }, diag.ok ? "通过" : "有项不可用")),
          checkRows),
        h("div", { className: "qbw-card" },
          h("h4", null, "路径"),
          pathRows),
        installCard) : null;

      const backupSection = h(Section, { title: `备份（${backups.length}）`, note: "写文件前自动生成", collapsible: false }, backupRows);

      const logBlock = logs ? h("div", null,
        h("div", { className: "qbw-group" }, "插件日志"),
        h("div", { className: "qbw-out" }, logs.plugin || "（空）"),
        h("div", { className: "qbw-group" }, "桥接日志"),
        h("div", { className: "qbw-out" }, logs.bridge || "（空）")) : null;

      const installModal = flow ? h("div", {
        style: { position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center" },
        onClick: (e) => { if (e.target === e.currentTarget && flow.phase !== "running") setFlow(null); },
      },
        h("div", {
          style: { width: "min(620px, 92vw)", maxHeight: "80vh", overflow: "auto", background: "var(--qbw-bg2, #1b1d21)", border: "1px solid var(--qbw-line, #333)", borderRadius: "10px", padding: "16px 18px", boxShadow: "0 12px 40px rgba(0,0,0,0.5)" },
        },
          h("h3", { style: { margin: "0 0 10px" } }, flow.phase === "done" ? "安装完成" : flow.phase === "error" ? "安装中断" : "一键安装"),

          flow.phase === "scan" ? h("div", { className: "qbw-hint" }, "正在探测 SnowLuma（端口 / token / 群列表）…") : null,
          flow.phase === "error" ? h("div", null,
            h("div", { className: "qbw-err" }, flow.error || "未知错误"),
            h("div", { className: "qbw-hint", style: { marginTop: "8px" } }, "常见原因：DSH 里跑的还是旧版本（关掉 DSH 再开一次），或 SnowLuma 没登录。")) : null,

          flow.phase === "form" ? h("div", null,
            h("div", { className: "qbw-hint", style: { marginBottom: "8px" } },
              flow.snow?.online ? `已连上 SnowLuma：${flow.snow.nickname || ""}（${flow.snow.uin || "?"}）` : `没连上 SnowLuma：${flow.error || "先启动并扫码登录"}`),
            h("div", { className: "qbw-group" }, "主人 QQ（你的号，不是机器人号）"),
            h("input", { className: "qbw-input", value: flow.owner, onChange: (e) => setFlow({ ...flow, owner: e.target.value }), style: { width: "100%" } }),
            h("div", { className: "qbw-group", style: { marginTop: "10px" } }, `把哪些群加进白名单（${flow.groups.length} 个）`),
            flow.groups.length === 0
              ? h("div", { className: "qbw-hint" }, "她还没进任何群。装好后把她拉进群，再到「QQ → 白名单」加群号。")
              : h("div", null, flow.groups.map((g) => h("label", { key: g.id, style: { display: "flex", gap: "8px", alignItems: "center", padding: "4px 0" } },
                  h("input", { type: "checkbox", checked: flow.selected.includes(g.id), onChange: (e) => setFlow({
                    ...flow,
                    selected: e.target.checked ? [...flow.selected, g.id] : flow.selected.filter((x) => x !== g.id),
                  }) }),
                  h("span", null, `${g.name}（${g.id}）`)))),
            h("div", { className: "qbw-hint", style: { marginTop: "8px" } }, "不会自动放行：只有你勾选的群会被加白。")) : null,

          flow.phase === "running" || flow.phase === "done" ? h("div", null,
            (() => {
              const steps = flow.steps ?? [];
              const done = steps.filter((x) => x.status === "ok" || x.status === "fail").length;
              const pct = steps.length ? Math.round((done / steps.length) * 100) : 0;
              const cur = steps.find((x) => x.status !== "ok" && x.status !== "fail");
              return h(ProgressBar, {
                pct,
                phase: flow.phase === "done" ? "安装完成" : `第 ${done + 1}/${steps.length || "?"} 步：${cur?.name ?? "准备中"}`,
                indeterminate: flow.phase === "running" && !cur,
              });
            })(),
            (flow.steps ?? []).map((x) => h("div", { className: "qbw-kv", key: x.key + x.at },
              h("span", null, `${x.status === "ok" ? "✓" : x.status === "fail" ? "✗" : "⏳"} ${x.name}`),
              h("span", null, x.detail ?? ""))),
            flow.phase === "running" ? h("div", { className: "qbw-hint", style: { marginTop: "10px" } }, "安装中，请别关这个窗口…") : null,
            flow.phase === "done" ? h("div", { className: "qbw-hint", style: { marginTop: "10px" } }, "如果刚注册过 DSH 组件，需要重启 DSH 才生效。") : null) : null,

          h("div", { className: "qbw-actions", style: { marginTop: "14px" } },
            flow.phase === "form" ? h(Btn, { kind: "qbw-btn", onClick: startInstall }, "开始安装") : null,
            flow.phase === "form" ? h(Btn, { kind: "qbw-btn2", onClick: () => setFlow(null) }, "取消") : null,
            flow.phase === "done" || flow.phase === "error" ? h(Btn, { kind: "qbw-btn", onClick: () => setFlow(null) }, "关闭") : null))) : null;

      return h("div", null,
        actionBar,
        cards,
        installModal,
        h(AdvancedSettings, { note: "备份恢复 / 插件与桥接日志：排障时再展开" },
          h("div", { className: "qbw-actions" }, h(Btn, { kind: "qbw-btn2", onClick: loadLogs, disabled: !!busy }, busy === "logs" ? "读取中…" : "读取日志")),
          backupSection,
          logBlock),
        err ? h("div", { className: "qbw-err" }, err) : null);
    }
    // ── 角色人格（角色包 + 人格卡 + 记忆卡 + 存档）──────────────────────────
    // 数据层在 src/character-persona.js：每个角色一个目录包，切换时整套人格/记忆/行为账本
    // 一起换；这里只做管理界面，不直接改 memory-card.json。
    function CharactersTab({ overview, busy, setBusy, toast, reload, goTab, unified, setUnified }) {
      const [data, setData] = useState(null);
      const [err, setErr] = useState("");
      const [name, setName] = useState("");
      const [personaText, setPersonaText] = useState("");
      const [memoryText, setMemoryText] = useState("");
      const [fullText, setFullText] = useState("");
      const [showCreate, setShowCreate] = useState(false);
      const load = useCallback(async () => {
        try {
          const r = await api("/characters");
          setData(r);
          setErr("");
        } catch (e) { setErr(`读取角色失败：${e.message}`); }
      }, []);
      useEffect(() => { void load(); }, [load]);
      const act = async (action, extra = {}, okText = "✓ 已完成") => {
        setBusy(`character-${action}`);
        try {
          const r = await api("/characters", { method: "POST", body: { action, ...extra } });
          if (r.ok === false) throw new Error(r.error ?? "失败");
          toast(okText);
          await load();
          if (action === "load" || action === "restore" || action === "create") await reload?.();
          await new Promise((resolve) => setTimeout(resolve, 300));
          return r;
        } catch (e) { toast(`✗ ${e.message}`); return null; } finally { setBusy(""); }
      };
      const current = data?.current ?? null;
      const characters = data?.characters ?? [];
      const snapshots = data?.snapshots ?? [];
      const percent = Number(overview?.memoryCard?.percent ?? 0);
      return h("div", null,
        h("div", { className: "qbw-admin" },
          h("div", { className: "qbw-admin-head" },
            h("div", null,
              h("div", { className: "qbw-admin-title" },
                "角色人格",
                current ? h("span", { className: "qbw-badge ok" }, current.name) : h("span", { className: "qbw-badge warn" }, "还没有角色")),
              h("div", { className: "qbw-hint" },
                "一个角色 = 一份人格卡 + 一张衰减记忆卡 + 全量记忆卡 + B站 行为账本。加载别的角色会先把当前角色存档；切换时人格、记忆、当天额度/动态/看过的视频全都按角色隔离。人格卡就在本页下面直接编辑。"))),
          h("div", { className: "qbw-admin-grid" },
            h("div", { className: "qbw-admin-field" },
              h("span", null, "当前角色"),
              h("div", { className: "qbw-input", style: { display: "flex", alignItems: "center" } }, current ? `${current.name}（epoch ${current.epoch}）` : "（未加载）")),
            h("div", { className: "qbw-admin-field" },
              h("span", null, "记忆卡"),
              h("div", { className: "qbw-input", style: { display: "flex", alignItems: "center" } }, `${percent}% · ${snapshots.length} 个存档`))),
          h("div", { className: "qbw-admin-foot" },
            current ? h(Btn, { kind: "qbw-btn2", onClick: () => act("snapshot", { id: current.id, label: "手动" }, "✓ 已存一份"), disabled: !!busy }, "立即存档") : null,
            current ? h(Btn, { kind: "qbw-btn2", onClick: () => act("auto-snapshot", { id: current.id }, "✓ 自动存档已更新"), disabled: !!busy }, "更新自动存档") : null,
            current ? h(Btn, { kind: "qbw-btn2", onClick: () => goTab?.("memory") }, "管理记忆卡") : null,
            h(Btn, { onClick: () => setShowCreate((v) => !v) }, showCreate ? "收起新建" : "新建角色"))),
        err ? h("div", { className: "qbw-err" }, err) : null,
        h(PersonaEditor, { busy, setBusy, toast, unified, setUnified }),
        showCreate ? h("div", { className: "qbw-card", style: { marginTop: "10px" } },
          h("h4", null, "新建角色"),
          h("div", { className: "qbw-hint" }, "可以只填名字（空人格卡/空记忆卡），也可以把你自己预设的人格卡、记忆卡 JSON 一起导入。"),
          h("div", { className: "qbw-row" }, h("span", { className: "qbw-label" }, "角色名"), h("input", { className: "qbw-input", value: name, placeholder: "例如 小咪", onChange: (e) => setName(e.target.value) })),
          h("div", { className: "qbw-hint", style: { marginTop: "8px" } }, "人格卡（Markdown）"),
          h("input", { type: "file", accept: ".md,.txt,text/markdown,text/plain", onChange: async (e) => {
            const file = e.target.files && e.target.files[0];
            if (file) setPersonaText(await file.text());
          } }),
          h("textarea", { className: "qbw-textarea", value: personaText, placeholder: "# 角色卡：名字\n\n你是谁、说话方式…", onChange: (e) => setPersonaText(e.target.value) }),
          h("div", { className: "qbw-hint", style: { marginTop: "8px" } }, "记忆卡 JSON（可选；需要 records 数组）"),
          h("input", { type: "file", accept: ".json,application/json", onChange: async (e) => {
            const file = e.target.files && e.target.files[0];
            if (file) setMemoryText(await file.text());
          } }),
          h("textarea", { className: "qbw-textarea", value: memoryText, placeholder: "{\"version\":1,\"records\":[]}", onChange: (e) => setMemoryText(e.target.value) }),
          h("div", { className: "qbw-hint", style: { marginTop: "8px" } }, "全量记忆 JSONL（可选；每行一个 JSON；只存档、不加载到提示词）"),
          h("input", { type: "file", accept: ".jsonl,.json,text/plain", onChange: async (e) => {
            const file = e.target.files && e.target.files[0];
            if (file) setFullText(await file.text());
          } }),
          h("textarea", { className: "qbw-textarea", value: fullText, placeholder: "{\"id\":\"...\"}\n{\"id\":\"...\"}", onChange: (e) => setFullText(e.target.value) }),
          h("div", { className: "qbw-actions" },
            h(Btn, { onClick: async () => {
              if (!name.trim()) { toast("✗ 先填角色名"); return; }
              let memoryCard;
              if (memoryText.trim()) { try { memoryCard = JSON.parse(memoryText); } catch { toast("✗ 记忆卡不是合法 JSON"); return; } }
              const r = await act("create", { name: name.trim(), personaText, memoryCard, fullRecords: fullText, load: true }, "✓ 角色已创建并加载");
              if (r) { setName(""); setPersonaText(""); setMemoryText(""); setFullText(""); setShowCreate(false); }
            }, disabled: !!busy }, "创建并加载"),
            h(Btn, { kind: "qbw-btn2", onClick: async () => {
              if (!name.trim()) { toast("✗ 先填角色名"); return; }
              let memoryCard;
              if (memoryText.trim()) { try { memoryCard = JSON.parse(memoryText); } catch { toast("✗ 记忆卡不是合法 JSON"); return; } }
              const r = await act("create", { name: name.trim(), personaText, memoryCard, fullRecords: fullText }, "✓ 角色已创建");
              if (r) { setName(""); setPersonaText(""); setMemoryText(""); setFullText(""); setShowCreate(false); }
            }, disabled: !!busy }, "只创建"))) : null,
        h(Section, { title: `全部角色（${characters.length}）`, note: "加载别的角色会自动保存当前角色", defaultOpen: true },
          characters.length ? characters.map((item) => h("div", { key: item.id, className: "qbw-item" },
            h("div", null,
              h("div", { className: "qbw-label" }, item.name,
                item.current ? h("span", { className: "qbw-badge ok" }, "当前") : null,
                h("span", { className: "qbw-badge" }, item.snapshots ?? 0, " 档")),
              h("div", { className: "qbw-hint" }, `人格 ${item.personaChars ?? 0} 字 · 全量记忆 ${fmtBytes(item.fullMemoryBytes)} · 更新 ${fmtTime(item.updatedAt)}`)),
            h("div", { className: "qbw-rec-actions" },
              item.current ? null : h(Btn, { onClick: () => act("load", { id: item.id }, `✓ 已加载「${item.name}」`), disabled: !!busy }, busy === `character-load` ? "切换中…" : "加载"),
              item.current ? null : h(Btn, { kind: "qbw-btn2", onClick: async () => {
                if (!confirm(`删除角色「${item.name}」？不会硬删：整个目录会移进 backups/deleted-character-*，可手动恢复。`)) return;
                await act("delete", { id: item.id }, "✓ 已归档删除");
              }, disabled: !!busy }, "删除")))) : h("div", { className: "qbw-hint" }, "还没有角色；点上方「新建角色」。")),
        h(AdvancedSettings, { note: "存档 / 回档 / 自动存档规则：低频操作，展开再用" },
          h(Section, { title: `存档（${snapshots.length}）`, note: "自动存档 12 槽 · 手动/切换前不覆盖", collapsible: false },
            snapshots.length ? snapshots.map((item) => h("div", { key: item.slot, className: "qbw-item" },
              h("div", null,
                h("div", { className: "qbw-label" }, item.slot,
                  item.slot === "before-switch" ? h("span", { className: "qbw-badge warn" }, "切换前") : null),
                h("div", { className: "qbw-hint" }, `${fmtTime(item.createdAt)} · ${item.reason || ""} · 记忆 ${fmtBytes(item.memoryBytes)}`)),
              current ? h(Btn, { kind: "qbw-btn2", onClick: async () => {
                if (!confirm(`把「${current.name}」回档到 ${item.slot}？会先给当前状态再存一份。`)) return;
                await act("restore", { id: current.id, slot: item.slot }, "✓ 已回档");
              }, disabled: !!busy }, "回档") : null)) : h("div", { className: "qbw-hint" }, "还没有存档；切换角色或点「立即存档」。")),
          h("div", { className: "qbw-hint" }, "自动存档：180 / 90 / 60 / 30 / 15 / 10 / 7 / 5 / 3 / 2 / 1 天 + 每次切换前；全量记忆是 append-only，回档不会删掉后来真正发生过的记忆。")));
    }
