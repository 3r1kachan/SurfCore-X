    // ── 桌宠对话测试：验证人设 / 模型 / 语音链路（也能看到气泡是否弹出）────
    function PetChatTestCard({ toast }) {
      const [status, setStatus] = useState(null);
      const [text, setText] = useState("在干嘛呀");
      const [modality, setModality] = useState("text");
      const [busy, setBusy] = useState("");
      const [reply, setReply] = useState(null);
      const [err, setErr] = useState("");
      const load = async () => {
        try { setStatus(await api("/pet/status")); } catch (e) { setErr(e.message); }
      };
      useEffect(() => { void load(); }, []);
      const send = async () => {
        setBusy("chat"); setErr(""); setReply(null);
        try {
          const r = await api("/pet/chat-test", { method: "POST", body: { text: text.trim() || "在吗", modality } });
          if (!r.ok) throw new Error(r.error || "发送失败");
          setReply(r.reply ?? null);
          toast("✓ 她回了；桌宠那边也会弹气泡");
          await load();
        } catch (e) { setErr(e.message); } finally { setBusy(""); }
      };
      const chat = status?.chat ?? {};
      const llm = status?.llm ?? {};
      const voice = status?.voice ?? {};
      const proactive = status?.proactive ?? {};
      return h("div", { className: "qbw-card" },
        h("h4", null, "桌宠对话",
          h("span", { className: "qbw-badge " + (proactive.online ? "ok" : "warn") }, proactive.online ? "桌宠在线" : "桌宠离线")),
        h("p", null, "对话走 DSH 默认模型，人设卡 / 记忆卡来自当前角色；用量计入 token 额度「其他」。语音回复走「语音」页的 TTS 配置。"),
        h("div", { className: "qbw-hint" },
          `角色：${status?.role?.name ?? "—"} · 模型：${llm.provider || "—"}/${llm.model || "—"} · 语音：${voice.enabled ? `${voice.route}（${voice.endpoint}）` : "未开启"} · 历史 ${chat.messages ?? 0} 条`),
        h("div", { style: { display: "flex", gap: "8px", alignItems: "center", marginTop: "8px", flexWrap: "wrap" } },
          h("input", {
            className: "qbw-input",
            style: { flex: "1 1 220px" },
            value: text,
            placeholder: "对她说一句…",
            onChange: (e) => setText(e.target.value),
            onKeyDown: (e) => { if (e.key === "Enter") void send(); },
          }),
          h("select", { className: "qbw-select", value: modality, onChange: (e) => setModality(e.target.value) },
            h("option", { value: "text" }, "文本回复"), h("option", { value: "voice" }, "语音回复")),
          h(Btn, { kind: "qbw-btn2", onClick: send, disabled: !!busy || !proactive.online }, busy === "chat" ? "发送中…" : "发一句试试")),
        !proactive.online ? h("div", { className: "qbw-hint", style: { marginTop: "4px" } }, "主动搭话走 QQ：桥接在线就能发。") : null,
        err ? h("div", { className: "qbw-err", style: { marginTop: "6px" } }, err) : null,
        reply ? h("div", { className: "qbw-hint", style: { marginTop: "8px" } },
          `她回（${reply.modality === "voice" ? "语音" : "文本"}）：${reply.text}`) : null);
    }

    function PurposeTab({ qq, setQq, unified, setUnified, overview, busy, setBusy, toast, reload, goTab }) {
      return h("div", null,
        h("div", { className: "qbw-infobox" },
          "「目的」现在是一个独立栏目：管她什么时候主动找你、想说什么；载体固定 QQ（桌宠已移除）。",
          "主动搭话都走 QQ：私聊直接发你，群里按群策略来。"),
        h("div", { className: "qbw-hint" }, "载体：QQ（桌宠已移除，陪伴能力改在 QQ 侧；设置页「陪伴」页可试一句）"),
        h(PurposeCard, { cfg: qq, set: setQq, busy, setBusy, toast, carrier: qq?.purpose?.carrier }));
    }
