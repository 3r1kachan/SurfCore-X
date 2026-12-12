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
