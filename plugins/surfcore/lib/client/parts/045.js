    // ── 会话标题栏开关：SnowLuma / QQ 桥接 / QQ 语音 / MC 操控 ─────────────
    // 挂 conversation.session.header.utilities（和 dsh-better-sidebar 同一个插槽）：
    // 侧边栏没有宽度变量，用 shell.overlay 定位会压到它，所以不放浮层。
    function BridgePills() {
      useStyleOnce();
      const [svc, setSvc] = useState(null);
      const [mc, setMc] = useState(null);
      const [busy, setBusy] = useState("");
      const loadAll = useCallback(async () => {
        try { setSvc(await api("/services")); } catch { /* 桥接没起也要能点 */ }
        try { setMc(await api("/mc/status")); } catch { /* ignore */ }
      }, []);
      useEffect(() => {
        loadAll();
        const id = setInterval(() => { if (!document.hidden) loadAll(); }, 10000);
        return () => clearInterval(id);
      }, [loadAll]);
      const items = svc?.items ?? [];
      const svcOf = (id) => items.find((x) => x.id === id) ?? {};
      const bridge = svcOf("bridge");
      const snowOn = Boolean(svcOf("snowluma").alive);
      const bridgeOn = Boolean(bridge.alive && bridge.bridgeOk !== false);
      const edgeOn = Boolean(svcOf("tts-edge").alive);
      const breezeOn = Boolean(svcOf("tts-breeze").alive);
      const voiceOn = edgeOn || breezeOn;
      const mcOn = Boolean(mc?.agent?.alive);
      const runSteps = async (tag, steps) => {
        if (busy) return;
        setBusy(tag);
        try {
          for (const [id, action] of steps) {
            try { await api("/services", { method: "POST", body: { id, action } }); } catch { /* 单个失败不挡后面 */ }
          }
        } finally {
          setBusy("");
          await loadAll();
        }
      };
      const toggleSnow = () => runSteps("snow", snowOn ? [["snowluma", "stop"]] : [["snowluma", "start"]]);
      const toggleBridge = () => runSteps("bridge", bridgeOn ? [["bridge", "stop"]] : [["bridge", "start"]]);
      const toggleVoice = () => runSteps("voice", voiceOn
        ? [["tts-breeze", "stop"], ["tts-edge", "stop"]]
        : [["tts-edge", "start"], ["tts-breeze", "start"]]);
      const toggleMc = async () => {
        if (busy) return;
        setBusy("mc");
        try { await api(`/mc/${mcOn ? "stop" : "start"}`, { method: "POST", body: {} }); } catch { /* ignore */ } finally {
          setBusy("");
          await loadAll();
        }
      };
      const pill = (key, on, text, title, onClick, loading) => h("button", {
        key,
        onClick,
        title,
        disabled: Boolean(busy),
        style: {
          display: "inline-flex",
          alignItems: "center",
          gap: "6px",
          height: "24px",
          padding: "0 9px",
          borderRadius: "999px",
          cursor: busy ? "default" : "pointer",
          fontSize: "12px",
          lineHeight: 1,
          whiteSpace: "nowrap",
          border: `1px solid ${on ? "rgba(91,201,127,0.62)" : "var(--dsw-alias-border, rgba(128,128,128,0.42))"}`,
          background: on ? "rgba(91,201,127,0.16)" : "transparent",
          color: "inherit",
          opacity: loading ? 0.6 : 1,
        },
      },
      h("span", { style: { color: on ? "#5bc97f" : "var(--dsw-alias-label-secondary, #8a8a8a)", fontSize: "10px" } }, on ? "●" : "○"),
      text);
      return h("div", { style: { display: "inline-flex", gap: "6px", marginLeft: "8px", flexWrap: "wrap" } },
        pill("snow", snowOn, "SnowLuma", snowOn ? "点击停止 SnowLuma 网关（3000）" : "点击启动 SnowLuma 网关（3000）；桥接和语音都靠它", toggleSnow, busy === "snow"),
        pill("bridge", bridgeOn, "QQ 桥接", bridgeOn ? "点击停止 QQ 桥接（3100）" : "点击启动 QQ 桥接（3100）；需要 SnowLuma 已在线", toggleBridge, busy === "bridge"),
        pill("voice", voiceOn, "QQ 语音", voiceOn ? `点击停止两个音色服务（本地 ${edgeOn ? "开" : "关"} / 云端 ${breezeOn ? "开" : "关"}）` : "点击启动两个音色服务（本地 8765 + 云端 8767）", toggleVoice, busy === "voice"),
        pill("mc", mcOn, "MC 操控", mcOn ? "点击停止 MC 唤醒器" : "点击启动 MC 唤醒器", toggleMc, busy === "mc"));
    }
