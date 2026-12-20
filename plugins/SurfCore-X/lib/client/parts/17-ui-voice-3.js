    // ── 语音：服务状态 + 音色 + 听感 + 试听 ────────────────────────────────
    function VoiceTab({ toast }) {
      useStyleOnce();
      const [svc, setSvc] = useState(null);
      const [draft, setDraft] = useState(null);
      const [savedJson, setSavedJson] = useState("");
      const [busy, setBusy] = useState("");
      const [previewText, setPreviewText] = useState("呜哇，被你发现啦！我在认真思考呢，才没有摸鱼。");
      const [restart, setRestart] = useState(true);

      const loadServices = useCallback(async () => {
        try { setSvc(await api("/services")); } catch (e) { setSvc({ ok: false, error: String(e?.message ?? e) }); }
      }, []);
      const loadCfg = useCallback(async () => {
        try {
          const r = await api("/voice/settings");
          const v = r.voice ?? {};
          setDraft(v);
          setSavedJson(JSON.stringify(v));
        } catch (e) { toast?.(`读取语音配置失败：${e?.message ?? e}`); }
      }, [toast]);
      useEffect(() => {
        loadServices();
        loadCfg();
        const id = setInterval(loadServices, 10000);
        return () => clearInterval(id);
      }, [loadServices, loadCfg]);

      const dirty = Boolean(draft) && JSON.stringify(draft) !== savedJson;
      const setP = (pathArr, value) => setDraft((c) => {
        const next = JSON.parse(JSON.stringify(c ?? {}));
        setPath(next, pathArr, value);
        return next;
      });
      const tts = draft?.tts ?? {};
      const breeze = tts.breeze ?? {};
      const post = breeze.post ?? {};
      const trigger = draft?.trigger ?? {};

      const serviceAct = async (id, action) => {
        setBusy(`${id}:${action}`);
        try {
          const r = await api("/services", { method: "POST", body: { id, action } });
          toast?.(r.message || (r.ok ? "已执行" : (r.error || "操作失败")));
          await loadServices();
        } catch (e) { toast?.(String(e?.message ?? e)); } finally { setBusy(""); }
      };
      const saveVoice = async () => {
        setBusy("save");
        try {
          const r = await api("/voice/settings", { method: "POST", body: { voice: draft, restartBridge: restart } });
          setDraft(r.voice ?? draft);
          setSavedJson(JSON.stringify(r.voice ?? draft));
          toast?.(r.restarted ? (r.restarted.ok ? "✓ 已保存，桥接已重启" : `已保存，但桥接重启失败：${r.restarted.error ?? ""}`) : "✓ 已保存（没重启桥接，路由改动要重启才生效）");
          await loadServices();
        } catch (e) { toast?.(`保存失败：${e?.message ?? e}`); } finally { setBusy(""); }
      };
      const sendPreview = async () => {
        setBusy("preview");
        try {
          const r = await api("/voice/preview", { method: "POST", body: { text: previewText } });
          toast?.(r.ok
            ? `✓ 已发到 ${r.target ?? "主人私聊"}${r.verified ? "（回读确认语音已落地）" : ""}`
            : `试听失败：${r.error ?? "未知错误"}${r.hint ? `；${r.hint}` : ""}`);
        } catch (e) { toast?.(`试听失败：${e?.message ?? e}`); } finally { setBusy(""); }
      };

      const items = svc?.items ?? [];
      const breezeServer = svc?.breeze ?? null;
      const mc = svc?.mc ?? {};
      const svcRow = (item) => h("div", { className: "qbw-kv", key: item.id, style: { alignItems: "center" } },
        h("span", null,
          h("span", { style: { color: item.alive ? "#5bc97f" : "var(--dsw-alias-label-secondary)", marginRight: "6px" } }, item.alive ? "●" : "○"),
          `${item.label}（:${item.port}）`,
          item.alive && item.pid ? h("span", { style: { opacity: 0.7, fontSize: "12px" } }, ` pid ${item.pid}`) : null),
        h("span", { style: { display: "flex", gap: "6px" } },
          h(Btn, { kind: "qbw-btn2", disabled: !!busy || item.alive, onClick: () => serviceAct(item.id, "start") }, busy === `${item.id}:start` ? "启动中…" : "启动"),
          h(Btn, { kind: "qbw-btn2", disabled: !!busy || !item.alive, onClick: () => serviceAct(item.id, "stop") }, busy === `${item.id}:stop` ? "停止中…" : "停止"),
          h(Btn, { kind: "qbw-btn2", disabled: !!busy, onClick: () => serviceAct(item.id, "restart") }, busy === `${item.id}:restart` ? "重启中…" : "重启")));

      return h("div", null,
        h("div", { className: "qbw-card", style: { marginBottom: "10px" } },
          h("h4", { style: { margin: "0 0 8px" } }, "服务状态"),
          h("div", { className: "qbw-hint", style: { marginBottom: "8px" } }, "语音要能发出去，QQ 桥接和两个音色中继都得在跑；可以在这里一键启停（会话标题栏也有开关）。"),
          items.map(svcRow),

          breezeServer
            ? h("div", { className: "qbw-hint", style: { marginTop: "8px" } },
              breezeServer.configured
                ? `云端额度：今天已用 ${breezeServer.creditsToday} / ${breezeServer.maxCreditsPerDay} credits（${breezeServer.requestsToday} 条语音）`
                : `云端还没配 key：把 brz_… 写进 ${breezeServer.tokenFile || "state/breeze-token"}，或设环境变量 BREEZE_API_KEY`)
            : null,
          svc?.error ? h("div", { className: "qbw-err", style: { marginTop: "8px" } }, String(svc.error)) : null,
          h("div", { className: "qbw-actions", style: { marginTop: "8px" } }, h(Btn, { kind: "qbw-btn2", onClick: loadServices, disabled: !!busy }, "刷新状态"))),

        h("div", { className: "qbw-card", style: { marginBottom: "10px" } },
          h("h4", { style: { margin: "0 0 8px" } }, "音色"),
          h(Row, { label: "启用语音", hint: "总闸。关掉后她只能用文字，qq_send_voice 会被拒绝" },
            h("input", { className: "qbw-switch", type: "checkbox", checked: draft?.enabled !== false, onChange: (e) => setP(["enabled"], e.target.checked) })),
          h(Row, { label: "允许谁触发语音", hint: "owner = 只有主人说话时；anyone = 群里谁都能让她开口" },
            h("select", { className: "qbw-select", value: trigger.who === "owner" ? "owner" : "anyone", onChange: (e) => setP(["trigger", "who"], e.target.value) },
              h("option", { value: "anyone" }, "anyone（谁都可以）"),
              h("option", { value: "owner" }, "owner（仅主人）"))),
          h(Row, { label: "音色来源", hint: "cloud = BreezeBlue 收费音色；local = 免费 edge 音色（失败也会自动回落）" },
            h("select", { className: "qbw-select", value: tts.route === "cloud" ? "cloud" : "local", onChange: (e) => setP(["tts", "route"], e.target.value) },
              h("option", { value: "cloud" }, "cloud（BreezeBlue）"),
              h("option", { value: "local" }, "local（edge-tts）"))),
          h(Row, { label: "角色名", hint: "桥接按角色名选音色，保持与角色卡一致" },
            h("input", { className: "qbw-input", value: tts.character ?? "", onChange: (e) => setP(["tts", "character"], e.target.value) })),
          h(Row, { label: "云端音色", hint: "机灵版偏快、迷糊版更软；也可以直接填 voc_… 开头的 id" },
            h("select", { className: "qbw-select", value: breeze.voice ?? "voc_u3nxkd5578wc", onChange: (e) => setP(["tts", "breeze", "voice"], e.target.value) },
              h("option", { value: "voc_u3nxkd5578wc" }, "机灵版（默认）"),
              h("option", { value: "voc_8yud7hz7c9q2" }, "迷糊版"))),
          h(Row, { label: "语速", hint: "0.5 ~ 2.0；默认 1.05" },
            h("input", { className: "qbw-input", type: "number", step: "0.05", min: "0.5", max: "2", value: breeze.speed ?? 1.05, onChange: (e) => setP(["tts", "breeze", "speed"], Number(e.target.value) || 1.05) })),
          h(Row, { label: "情绪强度", hint: "guidance_scale 1 ~ 10；越大越贴 instructions" },
            h("input", { className: "qbw-input", type: "number", step: "0.5", min: "1", max: "10", value: breeze.guidanceScale ?? 6.5, onChange: (e) => setP(["tts", "breeze", "guidanceScale"], Number(e.target.value) || 6.5) })),
          h(Row, { label: "语气描述", hint: "交给云端音色的 instructions" },
            h("textarea", { className: "qbw-input", rows: 2, style: { width: "100%" }, value: breeze.instructions ?? "", onChange: (e) => setP(["tts", "breeze", "instructions"], e.target.value) })),
          h(Row, { label: "单条字数上限", hint: "超过就按句子截断；默认 200" },
            h("input", { className: "qbw-input", type: "number", min: "20", max: "1000", value: tts.maxChars ?? 200, onChange: (e) => setP(["tts", "maxChars"], Number(e.target.value) || 200) }))),

        h("div", { className: "qbw-card", style: { marginBottom: "10px" } },
          h("h4", { style: { margin: "0 0 8px" } }, "听感（后期处理）"),
          h("div", { className: "qbw-hint", style: { marginBottom: "8px" } }, "只在云端音色上生效：先压高频、加一点回声和随机底噪，再做响度标准化，让她听起来像手机外放，而不是录音室。"),
          h(Row, { label: "启用后期", hint: "关掉就是原始云端音频" },
            h("input", { className: "qbw-switch", type: "checkbox", checked: post.enabled !== false, onChange: (e) => setP(["tts", "breeze", "post", "enabled"], e.target.checked) })),
          h(Row, { label: "低通（Hz）", hint: "越小越闷；默认 7600" },
            h("input", { className: "qbw-input", type: "number", min: "1000", max: "16000", step: "100", value: post.lowpass ?? 7600, onChange: (e) => setP(["tts", "breeze", "post", "lowpass"], Number(e.target.value) || 7600) })),
          h(Row, { label: "响度（LUFS）", hint: "越小越轻：-22 很轻、-14 偏大；默认 -22" },
            h("input", { className: "qbw-input", type: "number", min: "-24", max: "-8", step: "1", value: post.lufs ?? -22, onChange: (e) => setP(["tts", "breeze", "post", "lufs"], Number(e.target.value) || -22) })),
          h(Row, { label: "额外增益（dB）", hint: "标准化之后再整体压/抬，-40 ~ 0；默认 0" },
            h("input", { className: "qbw-input", type: "number", min: "-40", max: "0", step: "1", value: post.gainDb ?? 0, onChange: (e) => setP(["tts", "breeze", "post", "gainDb"], Number(e.target.value) || 0) })),
          h(Row, { label: "底噪下限", hint: "0.005 = 很轻；默认 0.005" },
            h("input", { className: "qbw-input", type: "number", min: "0", max: "0.05", step: "0.001", value: post.ambienceMinLevel ?? 0.005, onChange: (e) => setP(["tts", "breeze", "post", "ambienceMinLevel"], Number(e.target.value) || 0) })),
          h(Row, { label: "底噪上限", hint: "默认 0.013" },
            h("input", { className: "qbw-input", type: "number", min: "0", max: "0.05", step: "0.001", value: post.ambienceMaxLevel ?? 0.013, onChange: (e) => setP(["tts", "breeze", "post", "ambienceMaxLevel"], Number(e.target.value) || 0) })),
          h("div", { className: "qbw-actions", style: { marginTop: "10px" } },
            h(Btn, { onClick: saveVoice, disabled: !!busy || !dirty }, busy === "save" ? "保存中…" : "保存语音设置"),
            h("label", { className: "qbw-hint", style: { display: "flex", alignItems: "center", gap: "6px" } },
              h("input", { type: "checkbox", checked: restart, onChange: (e) => setRestart(e.target.checked) }),
              "保存后重启桥接（改路由/角色必须重启才生效）"),
            dirty ? h("span", { className: "qbw-dirty" }, "● 有改动还没保存") : h("span", { className: "qbw-ok" }, "已保存"))),

        h("div", { className: "qbw-card" },
          h("h4", { style: { margin: "0 0 8px" } }, "试听"),
          h("div", { className: "qbw-hint", style: { marginBottom: "6px" } }, "会用当前保存的设置合成一条，发到主人私聊（先把设置保存了再试）。"),
          h("textarea", { className: "qbw-input", rows: 2, style: { width: "100%" }, value: previewText, onChange: (e) => setPreviewText(e.target.value) }),
          h("div", { className: "qbw-actions", style: { marginTop: "8px" } },
            h(Btn, { onClick: sendPreview, disabled: !!busy || !String(previewText ?? "").trim() }, busy === "preview" ? "发送中…" : "发到我私聊试听"))));
    }

    // ── 工具箱（她能调用的全部能力 + 实时状态）─────────────────────────────