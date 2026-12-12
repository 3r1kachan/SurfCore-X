    // ── 作息窗口编辑器 ──────────────────────────────────────────────────────
    const NUMS = ["①", "②", "③", "④", "⑤", "⑥", "⑦", "⑧", "⑨", "⑩", "⑪", "⑫"];
    function WindowsEditor({ value, onChange }) {
      const list = Array.isArray(value) ? value : [];
      const upd = (i, patch) => onChange(list.map((w, j) => (j === i ? { ...w, ...patch } : w)));
      const del = (i) => onChange(list.filter((_, j) => j !== i));
      const add = () => onChange([...list, { start: "20:00", end: "22:00", wakes: 1 }]);
      return h("div", null,
        list.length === 0 ? h("div", { className: "qbw-warnbox" }, "没有窗口 = 永远不醒；至少加一个。") : null,
        h("div", { className: "qbw-list" }, list.map((w, i) => h("div", { className: "qbw-item", key: i },
          h("div", { style: { display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" } },
            h("span", { className: "qbw-hint", style: { minWidth: "18px" } }, NUMS[i] ?? String(i + 1)),
            h("input", { className: "qbw-input", style: { width: "90px", minWidth: "90px" }, value: w.start ?? "", onChange: (e) => upd(i, { start: e.target.value }) }),
            h("span", { className: "qbw-hint" }, "–"),
            h("input", { className: "qbw-input", style: { width: "90px", minWidth: "90px" }, value: w.end ?? "", onChange: (e) => upd(i, { end: e.target.value }) }),
            h("span", { className: "qbw-hint" }, "醒来"),
            h("input", { className: "qbw-input", style: { width: "64px", minWidth: "64px" }, type: "number", min: 1, max: 12, value: w.wakes ?? 1, onChange: (e) => upd(i, { wakes: Number(e.target.value) || 1 }) }),
            h("span", { className: "qbw-hint" }, "次")),
          h(Btn, { kind: "qbw-btn2", disabled: list.length <= 1, onClick: () => del(i), title: list.length <= 1 ? "至少保留一个窗口；要换时间直接改" : "删掉这个窗口" }, "×")))),
        h("div", { style: { marginTop: "8px" } },
          h(Btn, { kind: "qbw-btn2", onClick: add }, "+ 添加窗口"),
          h("span", { className: "qbw-hint", style: { marginLeft: "8px" } }, "至少保留一个窗口；最后一个的 × 会置灰，想换时段直接改时间")));
    }

    // ── 全部参数：把任意配置扁平化 ──────────────────────────────────────────
    function flatten(value, prefix = []) {
      const out = [];
      if (value == null || typeof value !== "object") {
        out.push({ path: prefix, value });
        return out;
      }
      if (Array.isArray(value)) {
        out.push({ path: prefix, value });
        return out;
      }
      for (const [key, item] of Object.entries(value)) {
        out.push(...flatten(item, [...prefix, key]));
      }
      return out;
    }
    function inferKind(value) {
      if (typeof value === "boolean") return "switch";
      if (typeof value === "number") return "number";
      if (Array.isArray(value)) return value.every((v) => typeof v === "string") ? "list" : "json";
      if (value && typeof value === "object") return "json";
      if (typeof value === "string" && value.length > 160) return "textarea";
      return "text";
    }
    function flattenFields(cfg) {
      return flatten(cfg).filter((item) => item.path.length > 0).map((item) => {
        const pathStr = item.path.join(".");
        // 阶段 7.3：先查 schema（人话名字 / 控件 / 单位 / 说明），查不到再按值猜。
        const schema = configFieldSchema(pathStr);
        return {
          path: item.path,
          label: schema?.label || labelize(pathStr),
          kind: schema?.kind || inferKind(item.value),
          options: schema?.options ?? null,
          hint: schema?.hint || "",
          unit: schema?.unit || "",
          advanced: schema?.advanced === true,
          value: item.value,
        };
      });
    }

    // ── 概览 ────────────────────────────────────────────────────────────────
    function UpdatesModal({ status, onClose, onDone, toast }) {
      const pending = Array.isArray(status?.pending) ? status.pending : [];
      // 远端只拿到提交号时显示「提交 abc1234」而不是 "vabc1234"（否则用户以为是乱码）
      const fmtV = (v) => {
        const t = String(v ?? "").trim();
        if (!t) return "?";
        return /^[0-9a-f]{7,40}$/i.test(t) ? `提交 ${t.slice(0, 7)}` : `v${t}`;
      };
      const [selected, setSelected] = useState(() => new Set(pending.map((item) => item.id)));
      const [never, setNever] = useState(false);
      const [working, setWorking] = useState(false);
      const toggle = (id) => setSelected((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id); else next.add(id);
        return next;
      });
      const applySelected = async () => {
        const ids = [...selected];
        if (!ids.length) return;
        setWorking(true);
        try {
          const r = await api("/updates", { method: "POST", body: { action: "apply", ids } });
          const failed = (r.results ?? []).filter((x) => !x.ok);
          const staged = (r.results ?? []).filter((x) => x.ok && x.staged);
          if (r.ok && staged.length) {
            // 延后应用：文件已下载到 staging，宿主退出后才覆盖（避免覆盖正在使用的模块导致崩溃）
            toast(`⏳ 已下载 ${staged.length} 个组件，退出并重新打开 DSH 后应用（尚未更新）`);
          } else if (r.ok) toast(`✓ 已更新 ${r.updated} 个组件${r.restartRequired ? "，请重启对应服务" : ""}`);
          else {
            const f = failed[0] ?? {};
            toast(`✗ 更新失败${f.code ? `（${f.code}）` : ""}：${f.reason ?? f.error ?? "原因不明"}${f.hint ? `；建议：${f.hint}` : ""}`);
          }
          onDone?.(r);
        } catch (e) { toast(`✗ 更新失败：${e.message}`); }
        finally { setWorking(false); }
      };
      const dismissThis = async () => {
        setWorking(true);
        try {
          await api("/updates", { method: "POST", body: { action: "dismiss" } });
          toast("✓ 本次更新不再提示（远端有新提交时会再提醒）");
        } catch (e) { toast(`✗ ${e.message}`); }
        finally { setWorking(false); onClose?.(); }
      };
      return h("div", { className: "qbw-modal-backdrop", onClick: (e) => { if (e.target === e.currentTarget && !working) onClose?.(); } },
        h("div", { className: "qbw-modal", style: { maxWidth: "600px", maxHeight: "82vh", display: "flex", flexDirection: "column" } },
          h("h3", { style: { flexShrink: 0 } }, pending.length > 1 ? `发现 ${pending.length} 个可用更新` : "发现可用更新"),
          h("div", { style: { flex: "1 1 auto", minHeight: 0, overflow: "auto", paddingRight: "2px" } },
          h("p", null, (() => {
            // 让用户一眼看到"这次更新到什么版本"（以前只有提交列表，用户不知道是哪个版本）
            const withVer = pending.filter((x) => x.latestVersion);
            if (!withVer.length) return "git 安装做快进（--ff-only）；zip 安装会下载新包覆盖代码。两种都不会动 config.json 与记忆卡。";
            const parts = withVer.map((x) => `${x.name} v${x.installedVersion || "?"} → ${fmtV(x.latestVersion)}`);
            return `${parts.join("　")}；更新不会动 config.json 与记忆卡。`;
          })()),
          h("p", { style: { fontSize: "12px", color: "#e6a23c", marginTop: "2px" } },
            "⚠️ 下载/更新完成后需要完全退出 DSH 再打开才会生效；只刷新设置页不会应用。"),
          pending.length ? pending.map((item) => h("div", { key: item.id, style: { border: "1px solid rgba(127,127,127,.24)", borderRadius: "10px", padding: "10px 12px", margin: "0 0 8px" } },
            h("label", { style: { display: "flex", gap: "8px", alignItems: "center", fontWeight: 600 } },
              h("input", { type: "checkbox", checked: selected.has(item.id), onChange: () => toggle(item.id), disabled: working }),
              item.name,
              h("span", { className: "qbw-chip", style: { marginLeft: "auto" } },
                item.channel === "version"
                  ? `v${item.installedVersion} → ${fmtV(item.latestVersion)}`
                  : item.channel === "release"
                    ? `${item.installedVersion ? `v${item.installedVersion}` : "未安装"} → ${fmtV(item.latestVersion)}`
                    : (item.latestVersion
                      ? `v${item.installedVersion || "?"} → ${fmtV(item.latestVersion)}（${item.behind} 个提交）`
                      : `${item.behind} 个提交（到 ${String(item.remote || "").slice(0, 7)}）`))),
            h("div", { className: "qbw-hint", style: { marginTop: "4px" } },
              `${item.dir} · ${item.branch ?? ""}${item.dirty ? ` · ⚠️ 本地有 ${item.dirty} 处改动` : ""}${item.ahead ? ` · ⚠️ 本地领先 ${item.ahead}` : ""} · ${item.channel === "release" ? "版本清单" : item.channel === "version" ? "提交追踪" : "git 仓库"}`),
            item.blocked ? h("div", { className: "qbw-hint", style: { color: "#c0392b" } }, `不能自动更新：${item.blocked}`) : null,
            item.blocked ? h("div", { className: "qbw-hint" }, "处理办法：本仓库有未提交改动时，先 commit/stash 再更新；或者直接用新版本的 zip 覆盖安装。") : null,
            (item.changelog ?? []).length ? h("ul", { style: { margin: "6px 0 0 18px", padding: 0, fontSize: "11.5px", lineHeight: "18px", opacity: 0.82 } },
              item.changelog.slice(0, 8).map((line, index) => h("li", { key: index }, line))) : null,
            (item.changelog ?? []).length > 8 ? h("div", { className: "qbw-hint" }, `…另有 ${item.changelog.length - 8} 条`) : null)) : h("p", null, "当前没有可用更新。"),
          h("label", { style: { display: "flex", gap: "8px", alignItems: "center", marginTop: "4px" } },
            h("input", { type: "checkbox", checked: never, onChange: (e) => setNever(e.target.checked), disabled: working }),
            h("span", { className: "qbw-hint" }, "不再提示本次更新（只对这次的远端版本生效；有更新提交时会重新提醒）")),
            (() => {
            const la = status?.lastApply;
            if (!la || la.status !== "failed") return null;
            return h("div", {
              className: "qbw-err",
              style: { marginTop: "6px", padding: "8px 10px", borderRadius: "8px", background: "rgba(192,57,43,.12)" },
            },
            h("div", { style: { fontWeight: 600 } }, `更新被阻止（${la.code || "failed"}）`),
            (la.mismatchCount || la.missingCount)
              ? h("div", { className: "qbw-hint", style: { marginTop: "2px" } },
                `清单不符 ${la.mismatchCount ?? 0} 个 / 缺失 ${la.missingCount ?? 0} 个`)
              : null,
            h("div", { className: "qbw-hint", style: { marginTop: "2px" } }, la.reason || "原因不明"),
            la.hint ? h("div", { className: "qbw-hint", style: { marginTop: "2px" } }, `建议：${la.hint}`) : null,
            h("div", { style: { display: "flex", gap: "8px", marginTop: "6px", flexWrap: "wrap" } },
              h(Btn, { kind: "qbw-btn2", onClick: async () => {
                try {
                  await navigator.clipboard.writeText(JSON.stringify({ at: la.at, code: la.code, reason: la.reason, hint: la.hint, version: la.version ?? "" }, null, 2));
                  toast("✓ 诊断信息已复制");
                } catch (e) { toast(`✗ 复制失败：${e.message}`); }
              } }, "复制诊断"),
              h(Btn, { kind: "qbw-btn2", onClick: () => window.open("https://github.com/Mieksido/surfcore/releases/latest", "_blank", "noopener") }, "去下载新版")));
          })(),
          working ? h(ProgressBar, { phase: "正在下载/应用更新…", indeterminate: true }) : null),
          h("div", { className: "qbw-actions", style: { flexShrink: 0, paddingTop: "10px" } },
            h(Btn, { kind: "qbw-btn2", onClick: () => (never ? dismissThis() : onClose?.()), disabled: working },
              never ? "不再提示本次" : "稍后"),
            h(Btn, {
              onClick: applySelected,
              disabled: working || !selected.size || status?.lastApply?.deterministic === true,
            },
              status?.lastApply?.deterministic === true
                ? "此版本无法自动更新（请手动下载）"
                : (working ? "更新中…" : `立即更新（${selected.size}）`)))));
    }

    // 插件冲突体检报告：只读结果；明确写出“未覆盖项”，避免把“没查到”当“兼容”。
    function CompatModal({ report, error, onClose, onRetry, busy, toast }) {
      const issues = Array.isArray(report?.issues) ? report.issues : [];
      const sevLabel = { blocker: "阻断", high: "高风险", warn: "警告", info: "信息" };
      const confLabel = { confirmed: "已确认", inferred: "按已知规则推断", unknown: "未覆盖/未知" };
      const copy = async () => {
        try {
          await navigator.clipboard.writeText(JSON.stringify(report ?? error, null, 2));
          toast?.("✓ 报告已复制");
        } catch (e) {
          toast?.(`✗ 复制失败：${e.message}；请截图报告`);
        }
      };
      const issueRows = issues.map((it, i) => h("div", {
        key: `${it.code}-${i}`,
        style: { border: "1px solid rgba(127,127,127,.25)", borderRadius: "8px", padding: "9px 10px", marginTop: "8px" },
      },
        h("div", { style: { display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" } },
          h("b", null, it.title || it.code),
          h("span", { className: "qbw-badge " + (it.severity === "blocker" || it.severity === "high" ? "bad" : "warn") },
            `${sevLabel[it.severity] ?? it.severity} · ${confLabel[it.confidence] ?? it.confidence}`),
          h("span", { className: "qbw-hint" }, it.code)),
        h("div", { className: "qbw-hint", style: { marginTop: "3px" } }, `影响：${it.impact || "未说明"}`),
        h("div", { className: "qbw-hint", style: { marginTop: "2px" } }, `建议：${it.recommendation || "未说明"}`),
        it.evidence ? h("details", { style: { marginTop: "4px" } },
          h("summary", { className: "qbw-hint" }, "证据"),
          h("pre", { className: "qbw-out", style: { maxHeight: "150px", overflow: "auto", marginTop: "3px", whiteSpace: "pre-wrap", wordBreak: "break-all" } },
            JSON.stringify(it.evidence, null, 2))) : null));
      const unknown = report?.coverage?.unknownBundles ?? [];
      return h("div", { className: "qbw-modal-backdrop", onClick: (e) => { if (e.target === e.currentTarget && !busy) onClose?.(); } },
        h("div", { className: "qbw-modal", style: { width: "min(720px, 94vw)", maxHeight: "86vh", overflow: "auto" } },
          h("h3", null, error ? "插件体检失败" : "插件冲突体检"),
          error ? h("div", null,
            h("div", { className: "qbw-err" }, `${error.code ? `（${error.code}）` : ""}${error.message}`),
            h("div", { className: "qbw-hint", style: { marginTop: "6px" } }, error.hint || "确认 DSH 已安装、profile 可读后重试。"))
            : h("div", null,
              h("div", { className: "qbw-hint" },
                report?.ok
                  ? "未发现已知冲突。注意：这不等于“兼容”，未覆盖项见下。"
                  : "发现需要处理的风险；报告只读，不会自动改配置。"),
              h("div", { className: "qbw-hint", style: { marginTop: "4px" } },
                `profile：${report?.profile?.name ?? "未知"} · SurfCore-X ${report?.versions?.surfcore ?? "?"} · DSH ${report?.versions?.dsh ?? "未知"} · ${report?.scannedAt ?? ""}`),
              h("div", { className: "qbw-hint", style: { marginTop: "4px" } },
                `已看：${report?.coverage?.packages ?? 0} 个包 / ${report?.coverage?.bundles?.length ?? 0} 个 bundle；已知工具 ${report?.coverage?.toolsKnown?.length ?? 0} 个`),
              unknown.length ? h("div", { className: "qbw-hint", style: { color: "#b9770e", marginTop: "4px" } },
                `未枚举工具的插件 ${unknown.length} 个：${unknown.map((x) => x.name).join("、")}`) : null,
              (report?.coverage?.unchecked ?? []).length
                ? h("div", { className: "qbw-hint", style: { marginTop: "2px" } }, `未检查：${report.coverage.unchecked.join("、")}`)
                : null,
              h("div", { style: { marginTop: "8px" } }, issues.length ? issueRows : h("div", { className: "qbw-hint" }, "没有已知问题。"))),
          h("div", { className: "qbw-actions", style: { marginTop: "12px" } },
            h(Btn, { kind: "qbw-btn2", onClick: copy, disabled: !report && !error }, "复制报告"),
            h(Btn, { kind: "qbw-btn2", onClick: onRetry, disabled: !!busy }, busy === "compat" ? "体检中…" : "重新体检"),
            h(Btn, { onClick: onClose, disabled: !!busy }, "关闭"))));
    }

    // 闸门 L2/L3 弹窗：必须说明“哪个门、挡了什么、影响、下一步”，不能只弹“已拒绝”。
    function GateAlertModal({ event, onClose, onAck }) {
      if (!event) return null;
      const urgent = event.level === "L3";
      return h("div", { className: "qbw-modal-backdrop", onClick: (e) => { if (e.target === e.currentTarget) onClose?.(); } },
        h("div", { className: "qbw-modal", style: { width: "min(620px, 94vw)", maxHeight: "86vh", overflow: "auto" } },
          h("h3", null, urgent ? "安全/成本警报（L3）" : "需要处理的安全提醒（L2）"),
          h("div", { className: "qbw-hint" }, `${event.level} · ${event.gate} · ${event.event}`),
          h("p", { style: { marginTop: "8px" } }, event.impact || event.reason?.message || "闸门触发了拦截。"),
          event.reason?.message ? h("div", { className: "qbw-hint" }, `原因：${event.reason.message}`) : null,
          event.recommendation ? h("div", { className: "qbw-hint", style: { marginTop: "4px" } }, `建议：${event.recommendation}`) : null,
          h("div", { className: "qbw-hint", style: { marginTop: "4px" } }, "这条记录会保留；确认后不再自动弹同一事件。"),
          h("div", { className: "qbw-actions", style: { marginTop: "12px" } },
            h(Btn, { onClick: () => onAck?.(event.id) }, urgent ? "确认并关闭" : "确认"),
            h(Btn, { kind: "qbw-btn2", onClick: onClose }, "稍后"))));
    }

    // 通用错误报告弹窗（AGENTS 1.7）：失败必须可见 + 给下一步。
    // 只在"用户必须知道并做个选择"的失败上用；普通提示仍用 toast。
    function ErrorModal({ title, message, hint, tried, actions = [], disabled, onClose }) {
      return h("div", { className: "qbw-modal-backdrop", onClick: (e) => { if (e.target === e.currentTarget) onClose?.(); } },
        h("div", { className: "qbw-modal" },
          h("h3", null, "⚠️ " + (title || "操作失败")),
          message ? h("p", null, message) : null,
          hint ? h("p", { className: "qbw-hint" }, hint) : null,
          (tried || []).length
            ? h("details", { style: { marginTop: "4px" } },
              h("summary", { style: { cursor: "pointer", fontSize: "12px", opacity: 0.8 } }, `试过 ${tried.length} 个位置（点开看）`),
              h("ul", { style: { margin: "6px 0 0", paddingLeft: "18px", fontSize: "11.5px", lineHeight: "17px", wordBreak: "break-all" } },
                tried.map((p, i) => h("li", { key: i }, p))))
            : null,
          h("div", { className: "qbw-actions" },
            ...(actions || []).map((a) => h(Btn, {
              key: a.label, ...(a.kind ? { kind: a.kind } : {}), disabled: disabled || a.disabled, onClick: a.onClick,
            }, a.label)),
            h(Btn, { kind: "qbw-btn2", onClick: onClose }, "关闭"))));
    }

    function OverviewTab({ overview, reload, busy, setBusy, toast, unified, setUnified, goTab }) {
      const bridge = overview?.bridge ?? {};
      const bili = overview?.bili ?? {};
      const memory = overview?.memory ?? {};
      const align = overview?.alignment ?? {};
      const scheduler = overview?.scheduler ?? {};
      const snow = overview?.snowluma ?? {};
      const platformStart = overview?.platformStart ?? {};
      const qqStart = platformStart.qq !== false;
      const biliStart = platformStart.bili !== false;
      // ── 一键启动 / 停止（QQ+B站+桌宠+语音）────────────────────────────
      const launch = overview?.launch ?? {};
      const [launchSel, setLaunchSel] = useState({ qq: true, bili: true, pet: false, voice: false });
      const [voiceBranch, setVoiceBranch] = useState("voice-local");
      const [launchResult, setLaunchResult] = useState(null);
      const [launchErr, setLaunchErr] = useState(null);