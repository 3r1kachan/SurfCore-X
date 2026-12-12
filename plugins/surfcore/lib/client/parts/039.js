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