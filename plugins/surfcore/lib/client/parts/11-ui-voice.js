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