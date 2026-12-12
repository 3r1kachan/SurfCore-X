    // ── B站 扫码登录（鱼 / 主人）────────────────────────────────────────────
    // 用宿主启动 Edge headless 打开官方登录页，把页面里的二维码取出来显示给用户；
    // 扫码成功后宿主只保存 cookie（鱼写 credentials.json，主人写 owner-credentials.json），
    // 客户端永远拿不到 cookie，只拿到 mid/昵称。
    function BiliQrModal({ target = "owner", onClose, onConfirmed }) {
      const [state, setState] = useState({ phase: "starting" });
      const [allowSameAsOwner, setAllowSameAsOwner] = useState(false);
      const [notice, setNotice] = useState("");
      const idRef = useRef("");
      const confirmedRef = useRef(onConfirmed);
      useEffect(() => { confirmedRef.current = onConfirmed; }, [onConfirmed]);

      const start = useCallback(async () => {
        idRef.current = "";
        setState({ phase: "starting" });
        try {
          const result = await api("/bili/qr/start", { method: "POST", body: { target, allowSameAsOwner } });
          if (!result?.id || !result?.image) throw new Error(result?.error || "没有拿到二维码");
          idRef.current = result.id;
          setState({ phase: "waiting", id: result.id, image: result.image, expected: result.expected ?? {} });
        } catch (e) {
          const message = String(e?.message ?? e);
          setState({
            phase: "error",
            error: (message.includes("未知接口") || message.includes("只支持 GET/POST"))
              ? `${message}（宿主插件还是旧代码：重启 DSH 或重载 surfcore 后这个接口才注册）`
              : message,
          });
        }
      }, [target, allowSameAsOwner]);

      useEffect(() => { start(); }, [start]);

      useEffect(() => {
        const id = state.id;
        if (!id || (state.phase !== "waiting" && state.phase !== "scanned")) return undefined;
        let stopped = false;
        const timer = setInterval(async () => {
          try {
            const result = await api(`/bili/qr/poll?id=${encodeURIComponent(id)}`);
            if (stopped) return;
            if (result.status === "confirmed") {
              stopped = true; clearInterval(timer); idRef.current = "";
              setState({ phase: "confirmed", account: result.account || {} });
              confirmedRef.current?.(result.account, target);
            } else if (result.status === "scanned") {
              setState((s) => ({ ...s, phase: "scanned" }));
            } else if (result.status === "expired") {
              stopped = true; clearInterval(timer); idRef.current = "";
              setState({ phase: "expired" });
            } else if (result.status === "wrong-account") {
              stopped = true; clearInterval(timer); idRef.current = "";
              setState({ phase: "wrong", error: result.error, account: result.account, expected: result.expected });
            } else if (result.status === "failed") {
              stopped = true; clearInterval(timer); idRef.current = "";
              setState({ phase: "error", error: result.error });
            }
          } catch { /* 网络抖动继续轮询；二维码过期会被宿主判 expired */ }
        }, 1500);
        return () => { stopped = true; clearInterval(timer); };
      }, [state.id, state.phase, target]);

      useEffect(() => () => {
        const id = idRef.current;
        idRef.current = "";
        if (id) api("/bili/qr/cancel", { method: "POST", body: { id } }).catch(() => {});
      }, []);

      const close = async () => {
        const id = idRef.current;
        idRef.current = "";
        if (id) await api("/bili/qr/cancel", { method: "POST", body: { id } }).catch(() => {});
        onClose?.();
      };

      const title = target === "fish" ? "扫码绑定示例账号的 B站 账号" : "扫码登录主人的 B站 账号";
      const live = state.phase === "waiting" || state.phase === "scanned";
      return h("div", { className: "qbw-modal-backdrop", onClick: (e) => { if (e.target === e.currentTarget) close(); } },
        h("div", { className: "qbw-modal", style: { maxWidth: "430px" } },
          h("h3", null, title),
          state.phase === "starting" ? h("p", { className: "qbw-hint" }, "正在打开 B站 登录页并取二维码…（约 5~10 秒）") : null,
          live ? h("div", null,
            h("img", {
              src: state.image, alt: "B站登录二维码",
              style: { width: "220px", height: "220px", imageRendering: "pixelated", display: "block", margin: "12px auto", background: "#fff", padding: "10px", borderRadius: "10px" },
            }),
            h("p", { className: "qbw-hint", style: { textAlign: "center" } },
              state.phase === "scanned" ? "已扫码，请在手机上确认登录" : "打开 B站 App → 扫一扫 → 确认登录"),
            h("p", { className: "qbw-hint", style: { textAlign: "center" } },
              target === "owner"
                ? "只保存 cookie 用来读取偏好；不会用主人号发评论/动态。"
                : "绑定后她会用这个号看视频、评论、发动态。"),
            state.expected?.mid ? h("p", { className: "qbw-hint", style: { textAlign: "center" } }, `期望账号：${state.expected.name || (target === "fish" ? "示例账号" : "主人")}（${state.expected.mid}）；扫错号会被拒绝。`) : null,
            target === "fish" ? h("label", { className: "qbw-hint", style: { display: "flex", gap: "6px", alignItems: "center", justifyContent: "center", marginTop: "8px" } },
              h("input", { type: "checkbox", checked: allowSameAsOwner, onChange: (e) => setAllowSameAsOwner(e.target.checked) }),
              "我只有一个 B站 号（主人=示例账号），允许用主人号当示例账号") : null) : null,
          state.phase === "confirmed" ? h("div", null,
            h("p", { style: { textAlign: "center", fontSize: "15px", color: "#67c23a", fontWeight: 600 } }, "✅ 登录成功"),
            h("p", { style: { textAlign: "center" } },
              `${state.account?.name || "（未取到昵称）"}（${state.account?.mid || "?"}）`),
            h("p", { className: "qbw-hint", style: { textAlign: "center" } },
              "已写入凭据。可以在「B站 登录账号」卡片点「核查登录」再确认一次；如果 B站 上改了名，核查会显示最新昵称。"),
            state.account?.savedAt ? h("p", { className: "qbw-hint", style: { textAlign: "center" } }, `保存时间：${new Date(state.account.savedAt).toLocaleString("zh-CN", { hour12: false })}`) : null) : null,
          state.phase === "expired" ? h("div", null,
            h("p", { className: "qbw-err" }, "二维码已过期。"),
            h("p", { className: "qbw-hint" }, "建议：点下面「重新生成」；如果一直过期，确认手机 B站 App 能正常扫码。")) : null,
          state.phase === "wrong" ? h("div", null,
            h("p", { className: "qbw-err" }, `✗ ${state.error || "扫错账号"}`),
            h("p", { className: "qbw-hint" }, "扫错号不会保存。要点：① 想用主人同一个号 → 勾下方「我只有一个 B站 号」再扫；② 想换到别的号 → 点下面「换号（清除旧凭据）」再扫。"),
            h("p", { className: "qbw-hint" }, state.hint || "")) : null,
          state.phase === "error" ? h("div", null,
            h("p", { className: "qbw-err" }, `✗ ${state.error || "扫码失败"}`),
            h("p", { className: "qbw-hint" }, state.hint || "建议：点「重新生成」再试；仍失败请重启 DSH（旧代码可能没有扫码接口）。")) : null,
          notice ? h("p", { className: "qbw-hint", style: { textAlign: "center" } }, notice) : null,
          h("div", { className: "qbw-actions", style: { justifyContent: "center" } },
            state.phase === "confirmed" ? h(Btn, { onClick: close }, "完成") : null,
            live || state.phase === "confirmed" ? null : h(Btn, { onClick: start }, "重新生成"),
            h(Btn, {
              kind: "qbw-btn2",
              onClick: async () => {
                try {
                  const r = await api("/bili/account/reset", { method: "POST", body: { target } });
                  setNotice(`✓ 已清除旧凭据并归档 ${r.archived?.length ?? 0} 个文件；点「重新生成」扫新号即可。`);
                } catch (e) { setNotice(`✗ ${e.message}`); }
              },
            }, "换号（清除旧凭据）"),
            h(Btn, { kind: "qbw-btn2", onClick: close }, "取消"))));
    }
