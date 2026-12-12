    // ── 语音页：语音包安装 / 启停 / 试听 / 触发规则 ─────────────────

    // 云端实时用量：模型 / 今日 / 本月 / 估算费用 / 剩余额度（5 秒刷新）
    function CloudStats() {
      const [st, setSt] = useState(null);
      const [err, setErr] = useState("");
      useEffect(() => {
        let alive = true;
        const tick = async () => {
          try {
            const r = await api("/voice/packs/cloud-stats?id=voice-cloud");
            if (alive) { setSt(r); setErr(""); }
          } catch (e) { if (alive) setErr(e.message); }
        };
        tick();
        const timer = setInterval(tick, 5000);
        return () => { alive = false; clearInterval(timer); };
      }, []);
      const cell = (label, value, hint) => h("div", { style: { minWidth: "110px" } },
        h("div", { style: { fontSize: "11px", opacity: 0.6 } }, label),
        h("div", { style: { fontSize: "15px", fontWeight: 600 } }, value),
        hint ? h("div", { style: { fontSize: "11px", opacity: 0.55 } }, hint) : null);
      return h("div", { style: { marginTop: "10px", padding: "10px", borderRadius: "8px", background: "rgba(127,127,127,.06)" } },
        h("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "6px" } },
          h("strong", { style: { fontSize: "13px" } }, "云端用量"),
          h("span", { style: { fontSize: "11px", opacity: 0.6 } }, "每 5 秒刷新")),
        err ? h("div", { style: { fontSize: "12px", color: "#e66" } }, err) : null,
        st ? h("div", { style: { display: "flex", gap: "20px", flexWrap: "wrap" } },
          cell("当前模型", st.model || "—", st.speaker ? "音色 " + st.speaker : ""),
          cell("今日", st.todayChars + " 字", st.todayCalls + " 次"),
          cell("本月", st.monthChars + " 字", st.monthCalls + " 次"),
          cell("估算费用", st.monthCost == null ? "未设单价" : "¥" + st.monthCost, st.pricePerKChar ? "¥" + st.pricePerKChar + "/千字" : "在下方填"),
          cell("剩余额度", st.remainChars == null ? "未设额度" : st.remainChars + " 字", st.monthlyQuota ? "额度 " + st.monthlyQuota : "在下方填")) : null,
        h("div", { style: { display: "flex", gap: "10px", alignItems: "center", marginTop: "8px", flexWrap: "wrap", fontSize: "12px" } },
          "单价 ¥", h("input", { type: "number", step: "0.01", value: st ? st.pricePerKChar || "" : "", onChange: async (e) => {
            await api("/voice/rules", { method: "POST", body: { pricePerKChar: Number(e.target.value) } }).catch(() => {});
          }, style: { width: "80px" } }), "/千字",
          "本月额度", h("input", { type: "number", value: st ? st.monthlyQuota || "" : "", onChange: async (e) => {
            await api("/voice/rules", { method: "POST", body: { monthlyQuota: Number(e.target.value) } }).catch(() => {});
          }, style: { width: "100px" } }), "字"),
        h("div", { style: { fontSize: "11px", opacity: 0.55, marginTop: "6px" } },
          "费用/额度是按你填的数字估算的（火山不提供余额查询）；字数来自本机实际合成日志。"));
    }


    // 云端密钥表单：始终可见，已配置也只打码显示，随时能改。
    function CloudForm({ toast }) {
      const [cfg, setCfg] = useState(null);
      const [form, setForm] = useState({ appId: "", accessKey: "", speaker: "" });
      const [busy, setBusy] = useState(false);
      const [msg, setMsg] = useState("");

      const read = useCallback(async () => {
        try {
          const r = await api("/voice/packs/cloud-config?id=voice-cloud");
          setCfg(r);
          setForm({ appId: r.appId || "", accessKey: "", speaker: r.speaker || "" });
        } catch (e) { setMsg(e.message); }
      }, []);
      useEffect(() => { read(); }, [read]);

      const save = async () => {
        setBusy(true); setMsg("保存中…");
        let saved = false;
        try {
          await api("/voice/packs/cloud-config", { method: "POST", body: { id: "voice-cloud", ...form } });
          saved = true;
          setMsg("已保存");
          try { await read(); } catch {}
          // 通知是界面层的事：失败也不能把"保存成功"改写成失败（2026-10-30 用户反馈）
          try { toast("✓ 云端密钥已保存"); } catch {}
        } catch (e) {
          setMsg(saved ? "已保存（界面提示失败）" : "保存失败：" + e.message);
        } finally { setBusy(false); }
      };
      const test = async () => {
        setBusy(true); setMsg("测试中…");
        try { const r = await api("/voice/packs/test", { method: "POST", body: { id: "voice-cloud" } }); setMsg("✅ 连接成功，" + r.ms + "ms"); }
        catch (e) { setMsg("❌ " + e.message); }
        finally { setBusy(false); }
      };

      const downloadSample = async () => {
        setBusy(true); setMsg("下载参考音频…");
        try {
          const res = await fetch(`${API}/voice/packs/sample?id=voice-cloud`, { headers: { accept: "audio/wav" } });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const blob = await res.blob();
          const disp = res.headers.get("content-disposition") || "";
          const m = /filename\*=UTF-8''([^;]+)/i.exec(disp);
          const name = m ? decodeURIComponent(m[1]) : "小语-参考音频19秒.wav";
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = name;
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 10000);
          setMsg(`✓ 已开始下载：${name}`);
        } catch (e) {
          setMsg(`下载失败：${e.message}；可点「打开所在目录」手动复制`);
        } finally { setBusy(false); }
      };

      const openSampleFolder = async () => {
        setBusy(true); setMsg("打开目录…");
        try {
          const r = await api("/voice/packs/sample-open", { method: "POST", body: { id: "voice-cloud" } });
          if (!r.ok) throw new Error(r.error || "打开目录失败");
          setMsg(`✓ 已打开：${r.path || r.dir || ""}`);
        } catch (e) {
          setMsg(`打开目录失败：${e.message}`);
        } finally { setBusy(false); }
      };

      const row = (label, node) => h("div", { style: { display: "flex", gap: "8px", alignItems: "center", marginTop: "6px", flexWrap: "wrap" } },
        h("span", { style: { width: "96px", fontSize: "13px" } }, label), node);

      return h("div", { id: "surfcore-cloud-voice-form", style: { marginTop: "14px", padding: "12px", border: "1px solid var(--dsw-alias-border-l2)", borderRadius: "10px" } },
        h(CloudStats, null),
        h("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginTop: "12px" } },
          h("strong", null, "云端包：密钥与音色"),
          h("span", { style: { fontSize: "12px", opacity: 0.75 } }, cfg && cfg.configured ? "已配置（可随时修改）" : "未配置 —— 填完才能用")),
        h("ol", { style: { fontSize: "12px", margin: "8px 0", paddingLeft: "20px", lineHeight: "1.7", opacity: 0.8 } },
          h("li", null,
            h(Btn, { kind: "qbw-btn2", disabled: busy, onClick: downloadSample }, "下载参考音频"),
            "（19 秒，包里自带，不用自己录） ",
            h(Btn, { kind: "qbw-btn2", disabled: busy, onClick: openSampleFolder }, "打开所在目录")),
          h("li", null, h("a", { href: "https://console.volcengine.com/speech/service/8", target: "_blank", rel: "noreferrer" }, "打开火山引擎控制台 ↗"), " → 语音技术 → 声音复刻 → 上传 wav → 训练，拿到 S_xxxxxxxx"),
          h("li", null, "把下面三项填进来，点「保存」，再点「测试连接」")),
        row("AppID", h("input", { type: "text", value: form.appId, placeholder: "控制台「语音技术」页里的 AppID", onChange: (e) => setForm({ ...form, appId: e.target.value }), style: { width: "240px" } })),
        row("Access Key", h("input", { type: "password", value: form.accessKey, placeholder: cfg && cfg.hasAccessKey ? "已保存：" + cfg.accessKeyMasked + "（留空则不修改）" : "控制台里的 Access Key", onChange: (e) => setForm({ ...form, accessKey: e.target.value }), style: { width: "240px" } })),
        row("音色 ID", h("input", { type: "text", value: form.speaker, placeholder: "S_xxxxxxxx", onChange: (e) => setForm({ ...form, speaker: e.target.value }), style: { width: "240px" } })),
        h("div", { style: { display: "flex", gap: "8px", marginTop: "10px", alignItems: "center", flexWrap: "wrap" } },
          h(Btn, { disabled: busy, onClick: save }, busy ? "保存中…" : "保存"),
          h(Btn, { kind: "qbw-btn2", disabled: busy, onClick: test }, "测试连接"),
          msg ? h("span", { style: { fontSize: "12px", opacity: 0.85 } }, msg) : null),
        h("div", { style: { fontSize: "12px", opacity: 0.65, marginTop: "6px" } },
          "密钥只写在本机包内的 config.toml，不上传任何服务器。安装包不预置任何密钥，AppID 和 Access Key 都要自己填（别人的填进去会花别人的额度）。"));
    }

    function GroupPolicyPanel({ toast }) {
      const [state, setState] = useState(null);
      const [busy, setBusy] = useState("");
      const [err, setErr] = useState("");
      const load = useCallback(async () => {
        setBusy("load");
        try {
          const r = await api("/group-policy");
          setState(r);
          setErr(r.ok ? "" : (r.error || "读取失败"));
        } catch (e) {
          setErr(String(e?.message ?? e));
        } finally {
          setBusy("");
        }
      }, []);
      useEffect(() => { load(); }, [load]);
      const policy = state?.policy || {};
      const groups = Array.isArray(state?.groups) ? state.groups : [];
      const save = async (patch, note) => {
        setBusy("save");
        try {
          const r = await api("/group-policy", { method: "POST", body: { policy: { ...policy, ...patch } } });
          if (!r.ok) throw new Error(r.error || "保存失败");
          setState(r);
          toast?.(note || "✓ 已保存");
        } catch (e) {
          toast?.(`✗ ${e.message}`);
        } finally {
          setBusy("");
        }
      };
      const setOverride = (key, value) => {
        const overrides = { ...(policy.overrides || {}) };
        if (value === "auto") delete overrides[key];
        else overrides[key] = value;
        save({ overrides }, "✓ 已保存（立即生效）");
      };
      const setSpam = async (next) => {
        setBusy("spam");
        try {
          const r = await api("/group-policy", { method: "POST", body: { ignoreSpamCommands: next } });
          if (!r.ok) throw new Error(r.error || "保存失败");
          setState((prev) => ({ ...(prev || {}), ignoreSpamCommands: next }));
          toast?.(next ? "✓ 已开启 #短指令过滤" : "✓ 已关闭过滤（群友发 #sl 也会唤醒她）");
        } catch (e) {
          toast?.(`✗ ${e.message}`);
        } finally {
          setBusy("");
        }
      };
      const tierLabel = (tier) => (tier === "large" ? "大群" : "小群");
      const sourceLabel = { memberCount: "按人数", activity: "按活跃度", override: "手动指定", default: "默认小群", disabled: "已关闭", "not-group": "非群" };
      return h("div", { className: "qbw-card", style: { marginBottom: "10px" } },
        h("h4", { style: { margin: "0 0 6px" } }, "群分层 · 大群只认点名"),
        h("p", { style: { fontSize: "12px", opacity: 0.75, margin: "0 0 8px" } },
          "小群保持原来的积极唤醒；大群（人数或活跃度超阈值）只在她真的被 @、被引用、被指定发言或私聊时醒。",
          "把某个群改成小群会显著提高它的唤醒频率，", h("b", {}, "将大大加快您的 Token 消耗速度"), "。"),
        err ? h("div", { className: "qbw-err", style: { marginBottom: "8px" } }, err, "（桥接没启动时也会这样；先到「概览」启动 QQ 桥接）") : null,
        h("div", { style: { display: "flex", gap: "10px", flexWrap: "wrap", alignItems: "center", marginBottom: "8px" } },
          h("label", { style: { display: "flex", gap: "6px", alignItems: "center", fontSize: "13px" } },
            h("input", {
              type: "checkbox",
              checked: policy.enabled !== false,
              disabled: busy === "save",
              onChange: (e) => save({ enabled: e.target.checked }, e.target.checked ? "✓ 群分层已启用" : "✓ 群分层已关闭（全部按小群）"),
            }),
            "启用群分层"),
          h("label", { style: { display: "flex", gap: "6px", alignItems: "center", fontSize: "13px" } },
            "大群人数阈值",
            h("input", {
              className: "qbw-input",
              type: "number",
              min: 20,
              max: 5000,
              defaultValue: policy.largeThreshold ?? 200,
              style: { width: "90px" },
              onBlur: (e) => {
                const v = Number(e.target.value);
                if (!Number.isFinite(v) || v === Number(policy.largeThreshold)) return;
                save({ largeThreshold: v }, "✓ 人数阈值已保存");
              },
            })),
          h("label", { style: { display: "flex", gap: "6px", alignItems: "center", fontSize: "13px" } },
            "10 分钟活跃阈值",
            h("input", {
              className: "qbw-input",
              type: "number",
              min: 5,
              max: 5000,
              defaultValue: policy.activeMessageThreshold ?? 60,
              style: { width: "90px" },
              onBlur: (e) => {
                const v = Number(e.target.value);
                if (!Number.isFinite(v) || v === Number(policy.activeMessageThreshold)) return;
                save({ activeMessageThreshold: v }, "✓ 活跃阈值已保存");
              },
            })),
          h(Btn, { kind: "qbw-btn2", disabled: busy === "load", onClick: load }, busy === "load" ? "刷新中…" : "刷新")),
        h("div", { style: { borderTop: "1px solid rgba(127,127,127,.2)", margin: "8px 0" } }),
        groups.length === 0
          ? h("div", { className: "qbw-hint" }, "还没有群会话记录（等某个群来第一条消息后出现）。")
          : h("div", {},
            h("div", { style: { fontSize: "12px", opacity: 0.65, marginBottom: "6px" } }, "下面的覆盖选择即保存，改完下一轮唤醒就按新档位走。"),
            ...groups.map((g) => h("div", {
              key: g.key,
              style: { display: "flex", gap: "10px", alignItems: "center", justifyContent: "space-between", padding: "7px 0", borderBottom: "1px solid rgba(127,127,127,.12)", flexWrap: "wrap" },
            },
              h("div", { style: { minWidth: "180px" } },
                h("div", { style: { fontSize: "13px" } }, g.name || g.key),
                h("div", { style: { fontSize: "11px", opacity: 0.6 } },
                  `${g.key} · ${g.memberCount || 0} 人 · 近 10 分钟 ${g.activityCount || 0} 条 · ${tierLabel(g.tier)}（${sourceLabel[g.source] || g.source}）`)),
              h("select", {
                className: "qbw-input",
                value: g.override || "auto",
                disabled: busy === "save",
                style: { width: "130px" },
                onChange: (e) => setOverride(g.key, e.target.value),
              },
                h("option", { value: "auto" }, "跟随自动"),
                h("option", { value: "small" }, "强制小群"),
                h("option", { value: "large" }, "强制大群"))))),
        h("div", { style: { borderTop: "1px solid rgba(127,127,127,.2)", margin: "10px 0 8px" } }),
        h("label", { style: { display: "flex", gap: "8px", alignItems: "flex-start", fontSize: "13px" } },
          h("input", {
            type: "checkbox",
            checked: state?.ignoreSpamCommands !== false,
            disabled: busy === "spam",
            style: { marginTop: "3px" },
            onChange: (e) => setSpam(e.target.checked),
          }),
          h("span", {},
            "忽略群里的 # 短指令（#sl、#help 这类刷屏）",
            h("span", { style: { display: "block", fontSize: "11px", opacity: 0.6 } },
              "只拦非主人的纯指令消息，进出都不留未读；话题标签（#B站#）和带 @/引用的消息不受影响。配置项：socialV2.ignoreSpamCommands"))));
    }

    function WakeTab({ toast }) {
      useStyleOnce();
      const [data, setData] = useState(null);
      const [drafts, setDrafts] = useState({});
      const [busy, setBusy] = useState("");
      const load = useCallback(async () => {
        try {
          const r = await fetch(`${API}/wake`);
          setData(await r.json());
        } catch (e) {
          setData({ ok: false, error: String(e?.message ?? e) });
        }
      }, []);
      useEffect(() => {
        load();
        const timer = setInterval(load, 10000);
        return () => clearInterval(timer);
      }, [load]);
      const convs = Array.isArray(data?.conversations) ? data.conversations : [];
      const trigOf = (c) => ({ ...(c.wakeConfig?.triggers || {}), ...(drafts[c.key] || {}) });
      const setTrig = (key, patch) => setDrafts((prev) => {
        const base = prev[key] || (convs.find((x) => x.key === key)?.wakeConfig?.triggers || {});
        return { ...prev, [key]: { ...base, ...patch } };
      });
      const save = async (key) => {
        const trig = trigOf(convs.find((x) => x.key === key) || { key });
        setBusy(key);
        try {
          const r = await fetch(`${API}/wake`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "set-triggers", key, triggers: trig }) });
          const j = await r.json();
          if (j.ok) {
            toast?.(`已保存 ${key}`);
            setDrafts((prev) => { const next = { ...prev }; delete next[key]; return next; });
            await load();
          } else toast?.(j.error || "保存失败");
        } catch (e) {
          toast?.(String(e?.message ?? e));
        } finally {
          setBusy("");
        }
      };
      const privacy = data?.privacy || null;
      const privacyAct = async (body) => {
        setBusy("privacy");
        try {
          const r = await fetch(`${API}/wake`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
          const j = await r.json();
          toast?.(j.ok ? (body.action === "privacy-mode" ? `隐私判定已切到 ${body.mode}` : (body.op === "grant" ? "已授权 30 分钟" : "已撤销授权")) : (j.error || "操作失败"));
          await load();
        } catch (e) {
          toast?.(String(e?.message ?? e));
        } finally {
          setBusy("");
        }
      };
      const checkbox = (key, c, field, label) => h("label", { class: "sc-check", style: { display: "inline-flex", gap: "6px", alignItems: "center", marginRight: "14px" } }, [
        h("input", { type: "checkbox", checked: Boolean(trigOf(c)[field]), onChange: (e) => setTrig(key, { [field]: e.target.checked }) }),
        h("span", {}, label),
      ]);
      return h("div", { class: "sc-stack", style: { display: "grid", gap: "14px" } }, [
        h(GroupPolicyPanel, { toast }),
        h(Section, { title: "唤醒规则（每个会话一份）", note: "关键词和「叫名字」已按你的要求关掉；私聊不受触发词限制，任何消息都会唤醒。", defaultOpen: true }, [
          data?.error ? h("div", { class: "sc-hint" }, `读取失败：${data.error}`) : null,
          convs.length === 0 ? h("div", { class: "sc-hint" }, "还没有会话记录（等某个群/私聊来第一条消息后出现）。") : null,
          ...convs.map((c) => h("div", { key: c.key, style: { border: "1px solid rgba(127,127,127,.25)", borderRadius: "10px", padding: "12px", marginBottom: "10px" } }, [
            h("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" } }, [
              h("strong", {}, c.key),
              h(Btn, { onClick: () => save(c.key), disabled: busy === c.key }, busy === c.key ? "保存中…" : "保存"),
            ]),
            h("div", { class: "sc-hint" }, `未读 ${c.unreadCount ?? 0} · 上次唤醒 ${c.lastWakeReason || "—"} · 模式 ${c.wakeConfig?.mode || "diving"}`),
            h("div", { style: { margin: "8px 0" } }, [
              checkbox(c.key, c, "atMention", "@ 或引用"),
              checkbox(c.key, c, "question", "被提问"),
              checkbox(c.key, c, "poke", "拍一拍"),
              checkbox(c.key, c, "anyMessage", "任何消息（活跃）"),
            ]),
            h("div", { style: { display: "flex", gap: "16px", alignItems: "center", flexWrap: "wrap" } }, [
              h("label", { style: { display: "inline-flex", gap: "6px", alignItems: "center" } }, [
                h("span", {}, "随机参与概率"),
                h("input", { type: "number", min: "0", max: "1", step: "0.01", value: Number(trigOf(c).probability ?? 0), onChange: (e) => setTrig(c.key, { probability: Number(e.target.value) }), style: { width: "80px" } }),
              ]),
              h("label", { style: { display: "inline-flex", gap: "6px", alignItems: "center" } }, [
                h("span", {}, "合并窗口(ms)"),
                h("input", { type: "number", min: "1000", step: "500", value: Number(c.wakeConfig?.batchWindowMs ?? 8000), disabled: true, style: { width: "90px" } }),
              ]),
            ]),
            h("div", { class: "sc-hint", style: { marginTop: "6px" } }, `关键词：${(trigOf(c).keywords || []).length ? (trigOf(c).keywords || []).join("、") : "（已禁用）"}`),
          ])),
        ]),
        h(Section, { title: "隐私闸门（私聊内容搬进群）", note: "默认由她自己判断哪些算敏感；strict 模式改回正则硬拦。", defaultOpen: true }, [
          h(Row, { label: "当前模式" }, h("div", {}, privacy?.mode === "strict" ? "strict（正则硬拦）" : "self（她自己判断）")),
          h(Row, { label: "授权状态" }, h("div", {}, privacy?.active ? `已授权，到 ${new Date(privacy.until).toLocaleString("zh-CN", { hour12: false })}` : "未授权（她会先问你）")),
          h("div", { style: { display: "flex", gap: "8px", marginTop: "8px", flexWrap: "wrap" } }, [
            h(Btn, { onClick: () => privacyAct({ action: "privacy", op: "grant", note: "设置页按钮" }), disabled: busy === "privacy" }, "授权 30 分钟"),
            h(Btn, { onClick: () => privacyAct({ action: "privacy", op: "revoke" }), disabled: busy === "privacy" }, "撤销授权"),
            h(Btn, { onClick: () => privacyAct({ action: "privacy-mode", mode: privacy?.mode === "strict" ? "self" : "strict" }), disabled: busy === "privacy" }, privacy?.mode === "strict" ? "切回自己判断" : "改成正则硬拦"),
          ]),
          h("div", { class: "sc-hint", style: { marginTop: "8px" } }, "群号/邀请：熟面孔直接给，陌生人先问你（写在每轮提示里）。"),
        ]),
      ]);
    }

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

        h("div", { style: { marginTop: "10px", padding: "10px 12px", border: "1px solid var(--dsw-alias-border-l2)", borderRadius: "10px" } },
          h("div", { style: { fontSize: "13px", fontWeight: 600 } }, "下载链路"),
          h("div", { style: { fontSize: "12px", opacity: 0.75, marginTop: "2px" } },
            "官方源慢或连不上时换镜像。内容都有 sha256 校验，镜像方看不到你的会话，但能看到你下了什么。"),
          h("div", { style: { display: "flex", gap: "8px", marginTop: "8px", flexWrap: "wrap" } },
            ...[
              { id: "", label: "官方（GitHub）" },
              { id: "https://ghfast.top", label: "镜像 · ghfast" },
              { id: "https://gh-proxy.com", label: "镜像 · gh-proxy" },
              { id: "https://ghproxy.net", label: "镜像 · ghproxy" },
            ].map((opt) => h(Btn, {
              key: opt.id || "official",
              kind: mirror === opt.id ? "qbw-btn" : "qbw-btn2",
              onClick: () => setMirror(opt.id),
            }, (mirror === opt.id ? "● " : "") + opt.label))),
          h("div", { style: { fontSize: "12px", opacity: 0.65, marginTop: "6px" } },
            mirror ? `当前：${mirror}（下载时会拼在原地址前面）` : "当前：官方源；分卷下载默认 3 路并发")),
        h("div", { style: { marginTop: "10px", padding: "10px 12px", border: "1px solid var(--dsw-alias-border-l2)", borderRadius: "10px" } },
          h("div", { style: { fontSize: "13px", fontWeight: 600 } }, "安装目录"),
          h("div", { style: { fontSize: "12px", opacity: 0.75, marginTop: "2px" } },
            "默认在 ~/.dsh/surfcore/state/voice-packs；磁盘紧张或用户目录只读时改到这里。改完要重启桥接，已装的包请手动移动过去。安装依赖默认走清华源（可用 SURFCORE_PIP_INDEX 覆盖）。"),
          h("div", { style: { display: "flex", gap: "8px", marginTop: "8px", flexWrap: "wrap" } },
            h("input", { className: "qbw-input", value: dirInput, placeholder: packsDir || "D:/voice-packs", style: { flex: "1 1 320px" }, onChange: (e) => setDirInput(e.target.value) }),
            h(Browse, { mode: "dir", title: "选择语音包安装目录", onPick: (v) => setDirInput(v) }),
            h(Btn, { kind: "qbw-btn2", onClick: async () => {
              const next = String(dirInput || "").trim();
              if (!next) { toast("✗ 目录不能为空"); return; }
              if (!/^[A-Za-z]:/.test(next) && !next.startsWith("/")) { toast("✗ 请填绝对路径，例如 D:/voice-packs"); return; }
              try {
                await api("/config", { method: "POST", body: { qq: { voicePacks: { dir: next.split(String.fromCharCode(92)).join("/") } } } });
                toast("✓ 已保存；重启桥接后生效（已装的包请先移动到新目录）");
                await load();
              } catch (e) { toast(`✗ ${e.message}`); }
            } }, "保存路径")),
          h("div", { style: { fontSize: "12px", opacity: 0.65, marginTop: "6px" } }, "当前生效：", h("code", null, packsDir || "（读不到）"))),
        h("div", { className: "qbw-hint", style: { marginTop: "10px" } },
          "⚠️ 改完语音总开关 / TTS / 发语音工具后，需要重启 DSH：工具列表在 MCP 进程启动时就固定了，不重启她还会说“没有语音入口”。"),

        cloud && cloud.installed ? h(CloudForm, { toast }) : null,

        importPick ? h("div", { className: "qbw-modal-backdrop", onClick: (e) => { if (e.target === e.currentTarget) setImportPick(null); } },
          h("div", { className: "qbw-modal" },
            h("h3", null, "确认导入离线包"),
            h("div", { style: { fontSize: "13px", lineHeight: "1.8" } },
              h("div", null, "类型：", h("b", null, importPick.id === "voice-local" ? "本地语音包（voice-local）" : "云端语音包（voice-cloud）")),
              h("div", null, "来源：", h("code", null, importPick.info.sourceDir)),
              h("div", null, "目标：", h("code", null, importPick.info.targetDir || "标准安装目录")),
              h("div", null, "大小：", fmt(importPick.info.sizeBytes)),
              h("div", null, "版本：", importPick.info.version || "—"),
              h("div", null, "完整性：", importPick.info.verified ? "manifest 已校验" : "未验证（没有 manifest 或未声明哈希）")),
            (importPick.info.warnings || []).length
              ? h("div", { className: "qbw-hint", style: { marginTop: "8px" } },
                (importPick.info.warnings || []).map((w, i) => h("div", { key: i }, "⚠️ ", w.message, w.hint ? ` ${w.hint}` : "")))
              : null,
            h("div", { className: "qbw-actions" },
              h(Btn, { kind: "qbw-btn2", onClick: () => setImportPick(null) }, "取消"),
              h(Btn, { onClick: () => submitImport(!importPick.info.verified) },
                importPick.info.verified ? "开始导入" : "仍要导入（未验证）")))
        ) : null,

        importErr ? h(ErrorModal, {
          title: "离线包导入失败",
          message: [
            importErr.code ? `错误代码：${importErr.code}` : "",
            importErr.error || "导入失败",
            (importErr.missing || []).length ? `缺失：${importErr.missing.join("、")}` : "",
          ].filter(Boolean).join("；"),
          hint: importErr.hint || "重新选择目录；如果包不完整，重新下载后再导入。",
          actions: [
            importErr.id ? {
              label: "重新选择目录",
              onClick: () => { const id = importErr.id; setImportErr(null); startImportFlow(id); },
            } : null,
            importErr.id && importErr.code === "IMPORT_TARGET_RUNNING" ? {
              label: "先停止语音包",
              onClick: async () => {
                try {
                  await api("/voice/packs/stop", { method: "POST", body: { id: importErr.id } });
                  const id = importErr.id; setImportErr(null); startImportFlow(id);
                } catch (e) { if (toast) toast(`✗ ${e.message}`); }
              },
            } : null,
          ].filter(Boolean),
          onClose: () => setImportErr(null),
        }) : null,

        importDone ? h("div", { className: "qbw-modal-backdrop", onClick: (e) => { if (e.target === e.currentTarget) setImportDone(null); } },
          h("div", { className: "qbw-modal" },
            h("h3", null, "已导入，尚未验证运行"),
            h("div", { style: { fontSize: "13px", lineHeight: "1.8" } },
              h("div", null, "目标：", h("code", null, importDone.targetDir || "")),
              importDone.sourceDir ? h("div", null, "源文件夹仍保留：", h("code", null, importDone.sourceDir)) : null,
              importDone.backupDir ? h("div", null, "旧包备份：", h("code", null, importDone.backupDir)) : null,
              h("div", null, "完整性：", importDone.verified ? "manifest 已校验" : "未验证")),
            h("div", { className: "qbw-hint", style: { marginTop: "8px" } },
              "文件已导入；语音服务能否正常出声还没有验证。请点「启动语音包」后再试一条语音；有旧包备份时，确认新包可用前不要删除。"),
            h("div", { className: "qbw-actions" },
              h(Btn, { onClick: async () => { setImportDone(null); await act(importDone.id, "start"); } }, "启动语音包"),
              importDone.sourceDir && !importDone.alreadyInPlace
                ? h(Btn, { kind: "qbw-btn2", onClick: () => removeImportedSource(importDone.id, importDone.sourceDir) }, "删除源文件夹")
                : null,
              importDone.backupDir
                ? h(Btn, { kind: "qbw-btn2", onClick: () => removeImportBackup(importDone.id, importDone.backupDir) }, "删除旧备份")
                : null,
              h(Btn, { kind: "qbw-btn2", onClick: () => setImportDone(null) }, "关闭")))
        ) : null,

        rules ? h("div", { style: { marginTop: "16px", paddingTop: "12px", borderTop: "1px solid var(--dsw-alias-border-l2)" } },
          h("strong", null, "触发规则"),
          h("div", { style: { display: "flex", gap: "10px", alignItems: "center", marginTop: "8px", flexWrap: "wrap", fontSize: "13px" } },
            "允许谁触发",
            h("select", { value: rules.triggerWho, onChange: (e) => setRules({ ...rules, triggerWho: e.target.value }), style: { width: "180px" } },
              h("option", { value: "owner" }, "仅主人（推荐）"),
              h("option", { value: "anyone" }, "任何人"),
              h("option", { value: "list" }, "指定成员"))),
          h("div", { style: { display: "flex", gap: "10px", alignItems: "center", marginTop: "8px", flexWrap: "wrap", fontSize: "13px" } },
            "频率上限",
            h("input", { type: "number", min: 1, max: 60, value: rules.maxPerMinute, onChange: (e) => setRules({ ...rules, maxPerMinute: Number(e.target.value) }), style: { width: "70px" } }), "条/分钟",
            h("input", { type: "number", min: 1, max: 600, value: rules.maxPerHour, onChange: (e) => setRules({ ...rules, maxPerHour: Number(e.target.value) }), style: { width: "70px" } }), "条/小时"),
          h("label", { style: { display: "flex", gap: "6px", alignItems: "center", marginTop: "8px", fontSize: "13px" } },
            h("input", { type: "checkbox", checked: !!rules.aiEnabled, onChange: (e) => setRules({ ...rules, aiEnabled: e.target.checked }) }),
            "允许 AI 主动发语音（默认关；关着只有你手动试发才出声）"),
          h("div", { style: { marginTop: "8px" } }, h(Btn, { onClick: saveRules }, "保存触发规则")),
          h("div", { style: { fontSize: "12px", opacity: 0.7, marginTop: "6px" } },
            "仅主人可触发：群聊里最后一条消息必须是你发的（5 分钟内），且一条消息最多换一条语音。")) : null);
    }
