    function VoiceTab({ toast }) {
      const [packs, setPacks] = useState([]);
      const [packsDir, setPacksDir] = useState("");
      const [dirInput, setDirInput] = useState("");
      const [mirror, setMirror] = useState("");
      // 语音自检：三步（服务/合成/发送前置）各给结论，避免"语音坏了"只能靠猜。
      const [ttsCheck, setTtsCheck] = useState(null);
      const [ttsChecking, setTtsChecking] = useState(false);
      const [rules, setRules] = useState(null);
      const [err, setErr] = useState("");
      const [busyId, setBusyId] = useState("");
      const [pick, setPick] = useState("voice-local");
      const [switchMsg, setSwitchMsg] = useState("");
      const [msg, setMsg] = useState({});
      const [importPick, setImportPick] = useState(null);
      const [importErr, setImportErr] = useState(null);
      const [importDone, setImportDone] = useState(null);

      const load = useCallback(async () => {
        try {
          const r = await api("/voice/packs");
          setPacks(r.packs || []);
          setPacksDir(r.packsDir || "");
          setDirInput((prev) => prev || r.packsDir || "");
          setErr("");
          setRules(await api("/voice/rules"));
          const run = (r.packs || []).find((p) => p.running);
          if (run) setPick(run.id);
        } catch (e) { setErr(e.message); }
      }, []);
      useEffect(() => { load(); }, [load]);
      // 页面刷新/切回来时，导入仍在后台跑：自动轮询，不能只靠发起导入的那个调用栈。
      useEffect(() => {
        const active = (packs || []).some((p) => p.import && p.import.phase !== "完成" && p.import.phase !== "失败");
        if (!active) return undefined;
        const t = setInterval(() => { load(); }, 1500);
        return () => clearInterval(t);
      }, [packs, load]);

      const poll = useCallback(async (id, tries = 240) => {
        for (let i = 0; i < tries; i += 1) {
          await new Promise((r) => setTimeout(r, 1500));
          try {
            const r = await api("/voice/packs");
            setPacks(r.packs || []);
            const p = (r.packs || []).find((x) => x.id === id);
            if (!p) return "failed";
            if (p.install && p.install.phase === "失败") { setMsg((m) => ({ ...m, [id]: "✗ " + (p.install.error || "安装失败") })); return "failed"; }
            if (p.installed && !p.install) return "ok";
          } catch {}
        }
        return "timeout";
      }, []);

      const waitImport = async (id) => {
        for (let i = 0; i < 900; i += 1) {
          await new Promise((r) => setTimeout(r, 1000));
          let r;
          try { r = await api("/voice/packs"); } catch { continue; }
          setPacks(r.packs || []);
          const p = (r.packs || []).find((x) => x.id === id);
          const im = p?.import;
          if (!im) continue;
          if (im.phase === "失败") {
            if (im.code === "IMPORT_CANCELLED") {
              if (toast) toast("已取消导入（旧包未动）");
            } else {
              setImportErr({ id, ...im });
            }
            await load();
            return;
          }
          if (im.phase === "完成") {
            setImportDone({ id, ...(im.result || {}) });
            await load();
            return;
          }
        }
        setImportErr({ id, error: "导入进度长时间没有更新", hint: "检查桥接是否还在运行；如果文件仍在复制，稍等后刷新设置页。", code: "IMPORT_TIMEOUT" });
      };

      const startImportFlow = async (id) => {
        setImportErr(null);
        setImportDone(null);
        let picked;
        try {
          picked = await browseNative("dir", `选择解压后的 ${id === "voice-local" ? "voice-local" : "voice-cloud"} 文件夹`);
        } catch (e) {
          setImportErr({ id, error: `选择框打不开：${e.message || e}`, hint: "可以手动把包放到设置页显示的安装目录后重启桥接；或检查是否在本机桌面运行。" });
          return;
        }
        if (!picked?.ok) {
          if (!picked?.cancelled) {
            setImportErr({ id, error: picked?.error || "没有选到目录", hint: "重新点「导入离线包…」，选择解压出来的 voice-local / voice-cloud 文件夹。" });
          }
          return;
        }
        setBusyId("__import");
        try {
          const info = await api("/voice/packs/import-inspect", { method: "POST", body: { id, sourceDir: picked.path } });
          setImportPick({ id, info });
        } catch (e) {
          setImportErr({ id, sourceDir: picked.path, error: e.message, code: e.code, hint: e.hint, missing: e.missing });
        } finally {
          setBusyId("");
        }
      };

      const submitImport = async (allowUnverified = false) => {
        const job = importPick;
        if (!job) return;
        setImportPick(null);
        setBusyId("__import");
        try {
          await api("/voice/packs/import", { method: "POST", body: { id: job.id, sourceDir: job.info.sourceDir, allowUnverified } });
          await waitImport(job.id);
        } catch (e) {
          if (e.code === "IMPORT_UNVERIFIED" && !allowUnverified) {
            setImportPick({ ...job, unverified: true });
          } else {
            setImportErr({ id: job.id, sourceDir: job.info.sourceDir, error: e.message, code: e.code, hint: e.hint, missing: e.missing });
          }
        } finally {
          setBusyId("");
        }
      };

      const removeImportedSource = async (id, sourceDir) => {
        if (!sourceDir) return;
        if (!window.confirm(`删除导入用的源文件夹？\n\n${sourceDir}\n\n删除不影响 SurfCore-X 使用；zip 和父目录不会动。`)) return;
        try {
          const r = await api("/voice/packs/import-delete-source", { method: "POST", body: { id, sourceDir } });
          setImportDone((d) => (d ? { ...d, sourceDir: null } : d));
          if (toast) toast(`✓ 已删除源文件夹（释放 ${fmt(r.freedBytes || 0)}）`);
          await load();
        } catch (e) {
          setImportErr({ id, error: e.message, code: e.code, hint: e.hint, missing: e.missing });
        }
      };

      const removeImportBackup = async (id, backupDir) => {
        if (!backupDir) return;
        if (!window.confirm(`删除旧包备份？\n\n${backupDir}\n\n只有确认新包能正常启动/自检后才建议删除。`)) return;
        try {
          await api("/voice/packs/import-delete-backup", { method: "POST", body: { id, backupDir } });
          setImportDone((d) => (d ? { ...d, backupDir: null } : d));
          if (toast) toast("✓ 已删除旧包备份");
          await load();
        } catch (e) {
          setImportErr({ id, error: e.message, code: e.code, hint: e.hint, missing: e.missing });
        }
      };

      const runningId = ((packs.filter((p) => p.running)[0]) || {}).id || "";
      const toggle = async () => {
        setBusyId("__switch"); setSwitchMsg("");
        try {
          if (runningId === pick) {
            await api("/voice/packs/stop", { method: "POST", body: { id: pick } });
            setSwitchMsg("已停止");
          } else {
            const r = await api("/voice/packs/activate", { method: "POST", body: { id: pick } });
            setSwitchMsg(r.ok ? "已启动：" + (pick === "voice-cloud" ? "云端" : "本地") : ("启动失败：" + (r.error || "")));
          }
          await load();
        } catch (e) { setSwitchMsg("失败：" + e.message); }
        finally { setBusyId(""); }
      };

      // 网盘离线包：Electron 里新窗口会被拦，交给宿主用系统浏览器打开；失败则复制链接兜底。
      const NETDISK_URL = "https://pan.quark.cn/s/ec6cf2b123de?pwd=sxUZ";
      const copyNetdisk = async () => {
        try { await navigator.clipboard.writeText(NETDISK_URL); if (toast) toast("✓ 网盘链接已复制（提取码 sxUZ）"); }
        catch (e) { if (toast) toast(`复制失败：${e.message}；链接：${NETDISK_URL}`); }
      };
      const openNetdisk = async () => {
        try {
          const r = await api("/voice/packs/netdisk", { method: "POST" });
          if (r.ok) { if (toast) toast("✓ 已用浏览器打开网盘（提取码 sxUZ）"); return; }
          if (toast) toast(`✗ ${r.error || "打不开浏览器"}${r.hint ? `；${r.hint}` : ""}`);
        } catch (e) {
          if (toast) toast(`✗ ${e.message}`);
        }
        await copyNetdisk();
      };

      const runTtsCheck = async () => {
        setTtsChecking(true); setTtsCheck(null);
        try {
          const r = await api("/voice/tts-check", { method: "POST", body: {} });
          setTtsCheck(r);
          if (toast) toast(r.ok ? "✓ 语音自检通过" : `✗ 自检发现问题：${(r.stages || []).find((x) => !x.ok)?.name || "未知"}`);
        } catch (e) {
          setTtsCheck({ ok: false, error: e.message, stages: [] });
          if (toast) toast(`✗ 自检失败：${e.message}`);
        } finally { setTtsChecking(false); }
      };

      const stageRow = (st) => h("div", {
        key: st.name,
        style: { marginTop: "6px", padding: "6px 8px", borderRadius: "6px", background: st.ok ? "rgba(103,194,58,.10)" : "rgba(192,57,43,.12)" },
      },
        h("div", { style: { fontWeight: 600 } },
          `${st.ok ? "✅" : "❌"} ${st.name === "service" ? "服务" : st.name === "synth" ? "合成" : "发送前置"}`,
          st.ms ? h("span", { style: { fontWeight: 400, opacity: 0.7, marginLeft: "6px" } }, `${st.ms}ms`) : null),
        st.detail ? h("div", { className: "qbw-hint", style: { marginTop: "2px" } }, st.detail) : null,
        st.hint ? h("div", { className: "qbw-hint", style: { marginTop: "2px" } }, `建议：${st.hint}`) : null);

      const act = async (id, action, body) => {
        setBusyId(id);
        setMsg((m) => ({ ...m, [id]: action === "install" ? "开始安装…" : "处理中…" }));
        try {
          await api("/voice/packs/" + action, { method: "POST", body: { id, ...(action === "install" ? { mirror } : {}), ...(body || {}) } });
          if (action === "install") {
            const done = await poll(id);
            setMsg((m) => ({
              ...m,
              [id]: done === "ok"
                ? (id === "voice-cloud"
                  ? "✓ 安装完成 — 下一步：在下方「云端包：密钥与音色」填 AppID / Access Key / 音色 ID，否则启动不了"
                  : "✓ 安装完成")
                : done === "failed" ? "✗ 安装失败：见上方进度条下方的原因"
                  : "⏳ 还在安装（依赖阶段可能要几十分钟）；卡住可以点「取消安装」再来",
            }));
          }
          else setMsg((m) => ({ ...m, [id]: "" }));
          await load();
          if (action === "install" && id === "voice-cloud") {
            // 装完直接滚到密钥表单：新装不预置任何凭据，这一步不做云端包就是死的。
            setTimeout(() => {
              try { document.getElementById("surfcore-cloud-voice-form")?.scrollIntoView({ behavior: "smooth", block: "start" }); } catch {}
            }, 300);
          }
        } catch (e) {
          setMsg((m) => ({ ...m, [id]: e.message }));
        } finally { setBusyId(""); }
      };

      const fmt = (b) => (b >= 1e9 ? (b / 1e9).toFixed(1) + " GB" : Math.round(b / 1e6) + " MB");
      const saveRules = async () => {
        try { await api("/voice/rules", { method: "POST", body: rules }); toast("✓ 触发规则已保存"); }
        catch (e) { toast("✗ " + e.message); }
      };

      const card = (p) => h("div", {
        key: p.id,
        style: { border: "1px solid var(--dsw-alias-border-l2)", borderRadius: "10px", padding: "12px", marginBottom: "10px" },
      },
        h("div", { style: { display: "flex", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" } },
          h("strong", null, p.name),
          h("span", { style: { opacity: 0.75, fontSize: "12px" } },
            fmt(p.sizeBytes) + " · 端口 " + p.port + " · " + (p.install
              ? p.install.phase + " " + p.install.progress + "%"
              : p.running
                ? ((p.external ? "● 运行中（外部目录）" : "● 运行中")
                  + (p.enginePort && p.engineUp === false ? " · ⚠️ 音色引擎未起" : ""))
                : p.installed ? (p.needsCloudConfig ? "○ 已安装 · 待填云端密钥" : "○ 已安装 · 未运行") : "未安装"))),
        h("div", { style: { opacity: 0.8, margin: "6px 0", fontSize: "13px" } }, p.about && p.about.summary ? p.about.summary : ""),
        h("div", { style: { display: "flex", gap: "18px", flexWrap: "wrap", fontSize: "12px", opacity: 0.8 } },
          h("ul", { style: { margin: 0, paddingLeft: "18px" } }, ((p.about && p.about.pros) || []).map((x) => h("li", { key: x }, x))),
          h("ul", { style: { margin: 0, paddingLeft: "18px", opacity: 0.7 } }, ((p.about && p.about.cons) || []).map((x) => h("li", { key: x }, x)))),
        p.about && p.about.billing ? h("div", { style: { fontSize: "12px", marginTop: "6px", opacity: 0.75 } },
          p.about.billing, h("br"), p.about.disclaimer || "") : null,
        (p.install || busyId === p.id)
          ? h("div", null,
            h(ProgressBar, {
              pct: p.install?.progress ?? 0,
              // 依赖阶段没有百分比：显示"已 X 分钟 + 最近在装什么"，否则用户不知道卡没卡
              phase: (() => {
                if (!p.install) return "正在启动安装…";
                const mins = Math.max(0, Math.round((Date.now() - Number(p.install.startedAt || Date.now())) / 60000));
                const tail = String(p.install.logTail || "").split(String.fromCharCode(10)).filter(Boolean).pop() || "";
                const phase = String(p.install.phase || "安装中");
                // 阶段名里已经带百分比时不再拼日志尾，避免出现"下载中 93%…下载中 93%"
                const showTail = tail && !/%/.test(phase);
                return `${phase} · 已 ${mins} 分钟${showTail ? ` · ${tail.slice(-60)}` : ""}`;
              })(),
              err: p.install?.error,
              indeterminate: !p.install || (/依赖|模型/.test(String(p.install.phase || '')) && Number(p.install.progress || 0) >= 99),
            }),
            p.install && p.install.phase !== "完成" && p.install.phase !== "失败"
              ? h("div", { style: { marginTop: "6px" } },
                h(Btn, { kind: "qbw-btn2", onClick: async () => {
                  try {
                    await api("/voice/packs/cancel", { method: "POST", body: { id: p.id } });
                    if (toast) toast("已取消安装（已下载的模型会保留）");
                    await load();
                  } catch (e) { if (toast) toast(`✗ ${e.message}`); }
                } }, "取消安装"))
              : null)
          : null,
        p.import && p.import.phase !== "完成" && p.import.phase !== "失败"
          ? h("div", { style: { marginTop: "8px" } },
            h(ProgressBar, { pct: p.import.progress, phase: p.import.phase, indeterminate: p.import.progress < 5 }),
            h("div", { style: { marginTop: "6px" } },
              h(Btn, { kind: "qbw-btn2", onClick: async () => {
                try { await api("/voice/packs/import-cancel", { method: "POST", body: { id: p.id } }); if (toast) toast("正在取消导入…"); await load(); }
                catch (e) { if (toast) toast(`✗ ${e.message}`); }
              } }, "取消导入")))
          : null,
        p.import && p.import.phase === "失败" && p.import.error
          ? h("div", { className: "qbw-err", style: { marginTop: "6px" } }, `导入失败：${p.import.error}`, p.import.hint ? ` — ${p.import.hint}` : "")
          : null,
        p.installed && p.dir ? h("div", { style: { fontSize: "12px", marginTop: "4px", opacity: 0.7 } }, "路径：", h("code", null, p.dir)) : null,
        p.id === "voice-cloud" && p.needsCloudConfig
          ? h("div", { style: { fontSize: "12px", marginTop: "4px", opacity: 0.9, color: "#e6a23c" } },
            "还没有密钥：安装包不预置任何凭据，请到本页下方「云端包：密钥与音色」填 AppID / Access Key / 音色 ID，否则云端语音启动不了。")
          : null,
        p.enginePort && p.running && p.engineUp === false
          ? h("div", { style: { fontSize: "12px", marginTop: "4px", opacity: 0.85 } },
            `本地音色引擎（GPT-SoVITS ${p.enginePort}）还没起来：点「启动」会自动拉起，约 40 秒后再试；期间发语音会失败。`)
          : null,
        h("div", { style: { display: "flex", gap: "8px", marginTop: "8px", flexWrap: "wrap", alignItems: "center" } },
          !p.installed ? h(Btn, { disabled: busyId === p.id, onClick: () => act(p.id, "install") }, "安装（" + fmt(p.sizeBytes) + "）") : null,
          h(Btn, { kind: "qbw-btn2", disabled: busyId === "__import" || (p.import && p.import.phase !== "完成" && p.import.phase !== "失败"), onClick: () => startImportFlow(p.id) },
            p.installed ? "重新导入离线包…" : "导入离线包…"),
          p.external ? h("span", { style: { fontSize: "12px", opacity: 0.7 } }, p.dir ? `已在别处安装：${p.dir}` : "已在别处安装（端口在跑）") : null,
          p.external && p.dir
            ? h(Btn, { kind: "qbw-btn2", onClick: async () => {
              const parent = String(p.dir).replace(/[\/][^\/]+$/, "");
              try {
                await api("/config", { method: "POST", body: { qq: { voicePacks: { dir: parent.split("\\").join("/") } } } });
                if (toast) toast(`✓ 安装目录已指向 ${parent}`);
                await load();
              } catch (e) { if (toast) toast(`✗ ${e.message}`); }
            } }, "把安装目录设为这里")
            : null,
          p.installed ? h(Btn, { kind: "qbw-btn2", disabled: busyId === p.id, onClick: () => act(p.id, "remove") }, "卸载") : null,
          !p.installed ? h(Btn, { kind: "qbw-btn2", onClick: async () => {
            try {
              const r = await api("/voice/packs/clean", { method: "POST", body: { id: p.id } });
              const mb = ((r.freedBytes || 0) / 1024 / 1024).toFixed(1);
              toast(`✓ 已清理未完成的下载（${mb} MB）`);
              await load();
            } catch (e) { toast(`✗ ${e.message}`); }
          } }, "清理下载残留") : null,
          msg[p.id] ? h("span", { style: { fontSize: "12px", opacity: 0.8 } }, msg[p.id]) : null));

      const cloud = packs.find((p) => p.id === "voice-cloud");
      return h("div", null,
        h("div", { style: { fontSize: "13px", opacity: 0.85, marginBottom: "10px" } },
          "语音引擎不随插件分发。不装也能正常聊天，只是不能发语音。两个包互相独立，可只装一个。"),
        err ? h("div", { className: "qbw-err" }, err) : null,
        h("div", { style: { marginTop: "14px", padding: "12px", border: "1px solid var(--dsw-alias-border-l2)", borderRadius: "10px" } },
          h("div", { style: { display: "flex", gap: "16px", alignItems: "center", flexWrap: "wrap", fontSize: "13px" } },
            h("strong", null, "使用"),
            h("label", { style: { display: "flex", gap: "6px", alignItems: "center" } },
              h("input", { type: "radio", name: "voicePick", checked: pick === "voice-local", onChange: () => setPick("voice-local") }), "本地语音包"),
            h("label", { style: { display: "flex", gap: "6px", alignItems: "center" } },
              h("input", { type: "radio", name: "voicePick", checked: pick === "voice-cloud", onChange: () => setPick("voice-cloud") }), "云端语音包"),
            h(Btn, { disabled: busyId === "__switch", onClick: toggle }, busyId === "__switch" ? "处理中…" : (runningId === pick ? "停止" : "启动")),
            h("span", { style: { fontSize: "13px" } }, "语音系统：",
              runningId
                ? h("b", { style: { color: "#67c23a" } }, "● 已启动")
                : h("b", { style: { color: "#909399" } }, "○ 未启动")),
            h("span", { style: { fontSize: "13px" } }, "当前：",
              h("b", null, (runningId || pick) === "voice-cloud" ? "云端语音包" : "本地语音包"))),
          switchMsg ? h("div", { style: { fontSize: "12px", marginTop: "6px", opacity: 0.85 } }, switchMsg) : null,
          h("div", { style: { fontSize: "12px", opacity: 0.65, marginTop: "6px" } }, "只能运行一个；切换会自动停掉另一个。")),
        packs.map(card),
        h("div", { className: "qbw-card", style: { marginTop: "10px" } },
          h("h4", null, "语音自检"),
          h("div", { className: "qbw-hint", style: { marginTop: "2px" } },
            "三步分开看：服务是否在跑 → 能不能合成 → 能不能发（不真的发消息）。出问题时把结果发给开发者。"),
          h("div", { className: "qbw-actions", style: { marginTop: "8px" } },
            h(Btn, { onClick: runTtsCheck, disabled: ttsChecking }, ttsChecking ? "检测中…（合成可能要几秒）" : "开始自检")),
          ttsCheck ? h("div", { style: { marginTop: "8px" } },
            (ttsCheck.stages || []).map(stageRow),
            ttsCheck.ok ? null : h("div", { className: "qbw-hint", style: { marginTop: "6px" } }, `route=${ttsCheck.route || "?"} · ${ttsCheck.error || ""}`)
          ) : null),
        h("div", { style: { marginTop: "10px", padding: "10px 12px", borderRadius: "10px", border: "1px solid rgba(230,162,60,.45)", background: "rgba(230,162,60,.08)" } },
          h("div", { style: { fontSize: "13px", fontWeight: 600 } }, "网络不稳定装不上？用网盘下载离线包（本地包 / 云端包都适用）"),
          h("div", { style: { fontSize: "12px", opacity: 0.85, marginTop: "2px" } },
            "网盘里是完整的离线包。下载解压后，点对应卡片的「导入离线包…」，选择解压出来的 voice-local 或 voice-cloud 文件夹；导入会校验文件、保留旧包备份，失败会告诉你缺什么。"),
          h("div", { style: { fontSize: "12px", opacity: 0.8, marginTop: "2px" } },
            "语音包不参与 SurfCore-X 的「检查更新」：它是离线运行时/模型/vendor 包，不是代码 zip。需要新版本时用「重新导入离线包…」，导入会保留 config.toml、.venv、models、vendor。"),
          h("div", { style: { display: "flex", gap: "8px", marginTop: "8px", flexWrap: "wrap", alignItems: "center" } },
            h(Btn, { onClick: openNetdisk }, "打开网盘下载（提取码 sxUZ）"),
            h(Btn, { kind: "qbw-btn2", onClick: copyNetdisk }, "复制链接"),
            h("span", { style: { fontSize: "12px", opacity: 0.7 } }, "装完仍要按卡片提示启动/填密钥"))),
