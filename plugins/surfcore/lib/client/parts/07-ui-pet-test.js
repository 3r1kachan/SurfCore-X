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

    // ── 对话收尾判断：每段对话有自然终点；收尾不是潜水 ──────────────────
    // 2026-10-24 用户要求：发完最后一句后判断这段能不能结束，可以就不回复；
    // 结束不是终止，而是合理结束 + 下次更好的开始。
    function ClosureCard({ cfg, set, overview, busy, reload }) {
      const C = cfg?.socialV2?.closure && typeof cfg.socialV2.closure === "object" ? cfg.socialV2.closure : {};
      const cv = (key, fallback) => (C[key] === undefined || C[key] === null || C[key] === "" ? fallback : C[key]);
      const setC = (key, value) => set(["socialV2", "closure", key], value);
      const st = overview?.bridge?.closure ?? null;
      const latest = st?.active ?? null;
      const enabledNow = st ? st.enabled !== false : cv("enabled", true) !== false;
      const at = (ms) => (ms ? new Date(ms).toLocaleString("zh-CN", { hour12: false }) : "—");
      const reasonText = {
        natural: "自然收尾", "topic-done": "话题聊完", "explicit-end": "对方道别",
        busy: "各自去忙", tired: "聊累了", other: "自然收尾",
      }[latest?.reason] ?? "自然收尾";
      const verdictText = { close: "可以自然收尾", linger: "先等一等", continue: "还在聊" }[latest?.verdict] ?? "—";
      const cooldownLeft = latest?.cooldownUntil > Date.now()
        ? Math.max(1, Math.ceil((latest.cooldownUntil - Date.now()) / 60000)) : 0;
      const minutes = Math.round(Number(cv("cooldownMs", 1200000)) / 60000);

      return h("div", { className: "qbw-card", style: { marginBottom: "10px" } },
        h("div", { style: { display: "flex", justifyContent: "space-between", gap: "10px", alignItems: "flex-start", flexWrap: "wrap" } },
          h("div", null,
            h("h4", { style: { margin: 0 } }, "对话收尾判断",
              h("span", { className: "qbw-badge " + (enabledNow ? "ok" : "warn") }, enabledNow ? "开" : "关")),
            h("p", { style: { marginTop: "4px" } },
              "一段对话有自然终点：双方都收尾时不再补一句，而是记下「收在这、下次怎么接」。不是潜水——被叫到、被提问、私聊仍会醒。")),
          h(Btn, { kind: "qbw-btn2", onClick: () => reload?.(), disabled: !!busy }, "刷新状态")),
        latest ? h("div", { className: "qbw-hint", style: { marginTop: "6px" } },
          `最近一次：${latest.key} · ${at(latest.at)} · ${reasonText}`,
          latest.summary ? h("div", null, `收在：「${latest.summary}」`) : null,
          latest.nextOpening ? h("div", null, `下次可以接：「${latest.nextOpening}」`) : null,
          h("div", null, `当前判断：${verdictText}${latest.score != null ? `（${Math.round(latest.score * 100)}%）` : ""}${cooldownLeft ? ` · 软冷却还剩约 ${cooldownLeft} 分钟` : ""}`),
          Array.isArray(latest.reasons) && latest.reasons.length
            ? h("div", null, `依据：${latest.reasons.slice(0, 4).join("；")}`) : null)
          : h("div", { className: "qbw-hint", style: { marginTop: "6px" } }, "还没有收过尾；下次她判断这段聊完了，这里会出现收尾记录。"),
        h("details", { open: true, style: { marginTop: "10px", borderTop: "1px dashed #e1e6f0", paddingTop: "8px" } },
          h("summary", { style: { cursor: "pointer", fontWeight: 600 } }, "收尾规则"),
          h(Row, { label: "启用对话收尾判断", hint: "关掉后不会注入判断参数，也不能用 qq_close_conversation" },
            h("input", { className: "qbw-switch", type: "checkbox", checked: cv("enabled", true) !== false, onChange: (e) => setC("enabled", e.target.checked) })),
          h(Row, { label: "收尾后软冷却（分钟）", hint: "只压普通概率唤醒/回复检查/主动机会；@、提问、关键词、私聊不受影响" },
            h("input", { className: "qbw-input", type: "number", min: 1, max: 1440, value: minutes,
              onChange: (e) => setC("cooldownMs", Math.max(1, Math.round(Number(e.target.value) || 1)) * 60000) })),
          h(Row, { label: "对方还在问时拒绝收尾", hint: "默认开；防止用「结束」逃避该回的问题（桥接会返回 409）" },
            h("input", { className: "qbw-switch", type: "checkbox", checked: cv("requireNoOpenQuestion", true) !== false, onChange: (e) => setC("requireNoOpenQuestion", e.target.checked) })),
          h(Row, { label: "每次唤醒注入判断参数", hint: "有近期对话才注入；关掉后仍可收尾，但模型看不到实时信号" },
            h("input", { className: "qbw-switch", type: "checkbox", checked: cv("promptInWake", true) !== false, onChange: (e) => setC("promptInWake", e.target.checked) })),
          h(Row, { label: "收尾摘要上限（字）", hint: "summary 写这次收在哪" },
            h("input", { className: "qbw-input", type: "number", min: 20, max: 500, value: cv("maxSummaryChars", 160), onChange: (e) => setC("maxSummaryChars", Number(e.target.value) || 160) })),
          h(Row, { label: "下次接法上限（字）", hint: "nextOpening 写下一次可以怎么开始" },
            h("input", { className: "qbw-input", type: "number", min: 10, max: 300, value: cv("maxNextOpeningChars", 120), onChange: (e) => setC("maxNextOpeningChars", Number(e.target.value) || 120) }))),
        h("div", { className: "qbw-hint", style: { marginTop: "6px" } },
          "和 mark_read 的区别：mark_read 只是划走消息；收尾会留下结束点和下次的接法。",
          "和潜水的区别：收尾不改下一次唤醒，也不需要沉睡前观察；长时间不参与才用潜水。",
          "改完先保存，再点底部「重启 QQ 桥接」才生效（桥接只在启动时读 config.json）。"));
    }

    // ── QQ 标签页 ───────────────────────────────────────────────────────────
    function QQTab({ cfg, set, admin, setAdmin, unified, setUnified, overview, busy, setBusy, toast, reload, goTab }) {
      const [query, setQuery] = useState("");
      const tools = Object.keys(cfg?.socialV2?.tools ?? {});
      const groups = [...QQ_FIELDS];
      if (tools.length) {
        groups.push({ group: "二代 · 工具开关", note: "关掉即从模型工具面移除；工具面模式（socialV2.toolProfile = full / balanced / compact）决定一次给模型多少只读工具，默认 balanced 省上下文", fields: tools.map((key) => F(`socialV2.tools.${key}`, TOOL_LABELS[key] ?? key, key, "switch")) });
      }
      groups.push({ group: "表情包", fields: [
        F("socialV2.sticker.enabled", "启用表情包", "", "switch"),
        F("socialV2.sticker.syncTtlMs", "同步 TTL（ms）", "", "number"),
        F("socialV2.sticker.maxListCount", "列表上限", "", "number", { min: 1 }),
        F("socialV2.sticker.includeInPrompt", "注入提示词", "", "switch"),
        F("socialV2.sticker.promptMaxStickers", "提示词最多几张", "", "number", { min: 0 }),
        F("socialV2.sticker.collect.enabled", "允许收藏表情", "", "switch"),
        F("socialV2.sticker.collect.maxPerMinute", "每分钟最多收藏", "", "number", { min: 0 }),
        F("socialV2.sticker.collect.maxPerHour", "每小时最多收藏", "", "number", { min: 0 }),
        F("socialV2.sticker.collect.maxRemarkChars", "备注最大字符", "", "number", { min: 0 }),
      ]});
      groups.push({ group: "语音", fields: [
        F("socialV2.voice.enabled", "启用语音发送", "", "switch"),
F("socialV2.voice.dir", "语音库目录", "相对 surfcore 根目录；也可以点「浏览…」选绝对路径（需打开下面的开关）", "text", { browse: "dir" }),
        F("socialV2.voice.maxSeconds", "最长秒数", "", "number", { min: 1 }),
        F("socialV2.voice.maxBytes", "最大字节", "", "number"),
        F("socialV2.voice.maxPerMinute", "每分钟最多", "", "number", { min: 0 }),
        F("socialV2.voice.maxPerHour", "每小时最多", "", "number", { min: 0 }),
        F("socialV2.voice.allowAbsolutePath", "允许绝对路径", "⚠️ 会扩大文件读取面", "switch"),
        F("socialV2.voice.defaultVolume", "默认音量倍数", "", "number", { min: 0, max: 4, step: 0.1 }),
        F("socialV2.voice.loudness", "响度档位", "quiet / normal / loud", "select", { options: [["quiet", "quiet"], ["normal", "normal"], ["loud", "loud"]] }),
F("socialV2.voice.ffmpegPath", "ffmpeg 路径", "留空走 PATH", "text", { wide: true, browse: "file" }),
        F("socialV2.voice.autoReadback", "自动回读", "", "switch"),
      ]});
      const filtered = query.trim()
        ? groups.map((g) => ({ ...g, fields: g.fields.filter((f) => `${g.group} ${f.label} ${f.hint ?? ""} ${f.path.join(".")}`.toLowerCase().includes(query.trim().toLowerCase())) })).filter((g) => g.fields.length)
        : groups;

      const testGreeting = async () => {
        setBusy("greeting-test");
        try {
          const r = await api("/bridge", { method: "POST", body: { action: "greeting-test" } });
          toast(r.ok ? `✓ ${r.message ?? "早安问候已试发"}` : `✗ ${r.error ?? "试发失败"}`);
        } catch (e) { toast(`✗ ${e.message}`); } finally { setBusy(""); }
      };

      return h("div", null,
        h(PlatformStartCard, {
          platform: "qq",
          hint: "开 = DSH 启动时自动拉起 QQ 桥接，并纳入「一键启动」；关 = 不自动启动、也不参与一键启动（保存后会停掉当前桥接）。",
          enabled: unified?.platforms?.start?.qq !== false,
          onChange: (value) => setUnified(["platforms", "start", "qq"], value),
          running: Boolean(overview?.bridge?.running || overview?.bridge?.ok),
          overview,
        }),
        h(AdminCard, { admin, onChange: setAdmin, qqPrivate: cfg?.allow?.private ?? [], qqAllowAll: cfg?.allowAllWhenEmpty === true, toast }),
        h(WhitelistCard, {
          allow: cfg?.allow ?? {},
          allowAll: cfg?.allowAllWhenEmpty === true,
          ownerQQ: admin?.qq || cfg?.ownerQQ || overview?.mode?.ownerQQ || "",
          onAllowChange: (key, list) => set(["allow", key], list),
          onAllowAllChange: (value) => set(["allowAllWhenEmpty"], value),
        }),
        h(BlacklistCard, {
          deny: cfg?.deny ?? {},
          ownerQQ: admin?.qq || cfg?.ownerQQ || overview?.mode?.ownerQQ || "",
          onDenyChange: (key, list) => set(["deny", key], list),
        }),
        // 目的机制已独立成「目的」栏目；QQ 页只留一张指路卡，避免两处各改一半。
        h("div", { className: "qbw-card", style: { marginBottom: "10px" } },
          h("h4", null, "主动找主人 · 目的机制"),
          h("p", null, "已独立成「目的」栏目：可选载体（桌宠 / QQ）、主动搭话形式、节奏、素材、预览与试一次。",
            "目的状态和 QQ / B站 / 记忆共用当前角色；载体切到桌宠后不会同时私聊你。"),
          h("div", { className: "qbw-actions", style: { borderTop: "none", marginTop: "6px", paddingTop: "0" } },
            h(Btn, { kind: "qbw-btn2", onClick: () => goTab?.("purpose") }, "去「目的」页设置"))),
        h(AdvancedSettings, { note: "工具开关 / 早安问候 / 全部 QQ 参数：展开后同样可改" },
          h(QqFishGuardStatusCard, { busy }),
          h(ClosureCard, { cfg, set, overview, busy, reload }),
          h("div", { className: "qbw-search" },
            h("input", { className: "qbw-input", placeholder: "搜索 QQ 高级参数（白名单在顶部卡片）", value: query, onChange: (e) => setQuery(e.target.value) }),
            h(Btn, { kind: "qbw-btn2", onClick: () => api("/mode", { method: "GET" }).then((r) => toast(`当前模式：${r.dshSetting?.mode ?? r.localMode ?? "—"}`)).catch((e) => toast(`✗ ${e.message}`)) }, "查看模式")),
          h("div", { className: "qbw-infobox" },
            "QQ 参数写入 ", h("code", { className: "qbw-code" }, "<surfcore>/config.json"), "。",
            "保存后需要重启桥接才会全部生效（桥接只在启动时读配置）；B站参数下一轮即生效。"),
          // 定时分享是「往 QQ 群发」，用户会先来 QQ 页找；这里只做指路，真正的开关在 B站 页顶部。
          h("div", { className: "qbw-card", style: { marginBottom: "10px" } },
            h("h4", null, "定时分享视频到群"),
            h("p", null, "每天按时间点往白名单群发 B站 视频卡片 + 角色短评；时间点、目标群、卡片样式都在「B站」页顶部。"),
            h("div", { className: "qbw-actions", style: { borderTop: "none", marginTop: "6px", paddingTop: "0" } },
              h(Btn, { kind: "qbw-btn2", onClick: () => goTab?.("bili") }, "去 B站 页设置"))),
          h("div", { className: "qbw-card", style: { marginBottom: "10px" } },
            h("h4", null, "QQ 早安问候"),
            h("p", null, "每天固定时间给指定 QQ 发一句早安；只在 DSH 在线时发，换着花样，不 @ 人。"),
            h("p", { className: "qbw-hint" },
              "⚠️ 示例账号需要和早安对象「互为 QQ 好友」：QQ 对陌生人/单向好友的私聊会直接拒绝（result=16「请先添加对方为好友」）。",
              "桥接发之前会先查示例账号这边的好友列表并提示；请确保对方也加了示例账号，别只单向添加。",
              "08:00 没发出去时会在 3 小时内补发，DSH 掉线则每 10 分钟重试；试发失败会直接显示原因。"),
            h(Field, {
              f: { path: ["greetings", "enabled"], label: "启用早安问候", kind: "switch" },
              value: getPath(cfg, ["greetings", "enabled"]),
              onChange: (v) => set(["greetings", "enabled"], v),
            }),
            h(Field, {
              f: { path: ["greetings", "morning", "time"], label: "问候时间", hint: "HH:MM，例如 08:00", kind: "text" },
              value: getPath(cfg, ["greetings", "morning", "time"]),
              onChange: (v) => set(["greetings", "morning", "time"], v),
            }),
            h(Field, {
              f: { path: ["greetings", "morning", "uin"], label: "要问候的 QQ", hint: "必须是 allow.private 里的 QQ，且与示例账号「互为好友」", kind: "text" },
              value: getPath(cfg, ["greetings", "morning", "uin"]),
              onChange: (v) => set(["greetings", "morning", "uin"], v),
            }),
            h(Field, {
              f: { path: ["greetings", "morning", "name"], label: "怎么称呼 TA", hint: "可空；留空就用「QQ 号」", kind: "text" },
              value: getPath(cfg, ["greetings", "morning", "name"]),
              onChange: (v) => set(["greetings", "morning", "name"], v),
            }),
            h("div", { className: "qbw-actions", style: { borderTop: "none", marginTop: "6px", paddingTop: "0" } },
              h(Btn, { kind: "qbw-btn2", onClick: testGreeting, disabled: !!busy }, busy === "greeting-test" ? "试发中…" : "立即试发"),
              h("span", { className: "qbw-hint" }, "试发读取的是已保存的配置；改了先点底部「保存」再试发。"))),
          h(FieldGroups, {
            groups: filtered,
            cfg,
            set,
            readOnly: (f) => f.readOnly || (f.path.join(".") === "self.mid") || (f.path.join(".") === "self.name"),
            groupExtra: (g) => g.group === "连接与身份" ? h(Row, { label: "运行模式", hint: "chat=普通安全聊天；reserved=一代仿真；reserved2=二代工具仿真；closed-agent=仅主人私聊全工具。只运行当前模式，其他模式配置不生效" },
              h("select", { className: "qbw-select", value: overview?.mode?.effective ?? "reserved2", onChange: async (e) => {
                try { await api("/mode", { method: "POST", body: { mode: e.target.value } }); toast(`✓ 模式已切到 ${e.target.value}`); await reload(); } catch (err) { toast(`✗ ${err.message}`); }
              } },
                [["chat", "chat（一代普通）"], ["reserved", "reserved（一代仿真）"], ["reserved2", "reserved2（二代仿真）"], ["closed-agent", "closed-agent（封闭）"], ["simulation", "simulation（=reserved2）"]].map(([v, l]) => h("option", { key: v, value: v }, l)))) : null,
          })),
        h("div", { className: "qbw-actions" },
          h(Btn, { kind: "qbw-btn2", onClick: async () => {
            setBusy("restart");
            try { const r = await api("/bridge", { method: "POST", body: { action: "restart" } }); toast(r.ok ? "✓ 桥接已重启" : `✗ ${r.error ?? r.message ?? "失败"}`); await reload(); } catch (e) { toast(`✗ ${e.message}`); } finally { setBusy(""); }
          }, disabled: !!busy || unified?.platforms?.start?.qq === false, title: unified?.platforms?.start?.qq === false ? "先在顶部打开「启动 QQ」" : undefined }, "重启 QQ 桥接")));
    }

    // ── B站标签页 ───────────────────────────────────────────────────────────
    // ── B站自动化：今天用了多少（只读）──────────────────────────────────
    function AutomationCard({ data, onRefresh, busy }) {
      const u = data?.usage ?? {};
      const L = data?.limits ?? {};
      const mine = u.mine ?? {};
      const capText = (n) => (Number(n) > 0 ? n : "不限");
      const kindLine = (data?.dynamics?.kinds ?? []).map((k) => `${k.label}${k.postedAt ? "✓" : k.enabled ? "·" : "关"}`).join("  ");
      const kv = (label, value) => h("div", { className: "qbw-kv", key: label },
        h("span", null, label), h("span", null, value));
      return h("div", { className: "qbw-card" },
        h("div", { style: { display: "flex", alignItems: "center", gap: "8px" } },
          h("h4", { style: { margin: 0 } }, "今天（只读）"),
          h(Btn, { kind: "qbw-btn2", onClick: onRefresh, disabled: !!busy }, "刷新")),
        data?.ok === false
          ? h("div", { className: "qbw-err" }, `自动化快照读取不到（重启 DSH 后 /bili/automation 才可用）：${data.error ?? ""}`)
          : data
            ? h("div", { style: { marginTop: "6px" } },
            kv("普通评论", `${u.comment ?? 0} / ${capText(L.daily)}`),
            kv("回找我的人", `${u.reply ?? 0} / ${capText(L.replyDaily)}`),
            kv("主动搭话", `${u.ta ?? 0} / ${capText(L.taDaily)}`),
            kv("动态回复", `一类 ${mine.best ?? 0} · 二创 ${mine.game ?? 0} · 动漫 ${mine.anime ?? 0} · 游戏 ${mine.gaming ?? 0}（每类 ${capText(L.mineDaily)}）`),
            kv("分享型", `${data.share?.used ?? 0} / ${data.share?.daily ?? "?"}`),
            h("div", { className: "qbw-hint", style: { marginTop: "6px" } }, `四类动态：${kindLine || "—"}`),
            h("div", { className: "qbw-hint" }, `下一类：${data.dynamics?.next ? `${data.dynamics.next.label} ${data.dynamics.next.slotText}` : "—"}`),
            h("div", { className: "qbw-hint" },
              `QQ 分享：${data.qqShare?.enabled ? `下一班 ${data.qqShare.nextText ?? "—"} → ${(data.qqShare.groupsEffective ?? []).length} 个群` : "已关"}`))
          : h("div", { className: "qbw-hint" }, "读取中…"));
    }

    // ── B站 → QQ 自动分享（写根 config.json 的 biliBridge，保存后需重启桥接）──
    // 放在 B站 页最上面 + 默认展开：以前埋在页面最底部、还是折叠的，
    // 用户找了半天都找不到（见 PITFALLS #21）。
    function QqShareSection({ qq, set, data, busy, setBusy, toast }) {
      const fields = QQ_BILI_SHARE_FIELDS;
      const share = data?.qqShare;
      const [shareMsg, setShareMsg] = useState("");
      const shareNow = async () => {
        if (!confirm("现在就让角色往白名单群分享一条 B站 视频？这会真的发到群里，并占用今天的一个分享名额。")) return;
        setBusy("share-now");
        setShareMsg("");
        try {
          // 先确认网关在线：SnowLuma 没起来时桥接仍会「投递成功」，但群里什么都收不到。
          const s = await api("/bridge");
          if (s?.status?.running && s.status.snowluma?.connected !== true) {
            throw new Error("SnowLuma 没连上（先启动 SnowLuma，再点这里）");
          }
          const r = await api("/bili/share-now", { method: "POST", body: { action: "share-now" } });
          if (!r.ok) throw new Error(r.error ?? r.why ?? "桥接返回失败");
          setShareMsg(`✓ 已投递：${r.card?.title ?? "一条视频"}（${r.sent ?? 0} 个群）`);
          toast(`✓ 已投递：${r.card?.title ?? "一条视频"}（${r.sent ?? 0} 个群）`);
        } catch (e) {
          // 不能只弹 toast：toast 一闪而过，「没反应」的观感就是这么来的。
          setShareMsg(`✗ ${e.message}`);
          toast(`✗ ${e.message}`);
        } finally { setBusy(""); }
      };
      return h(Section, {
        title: "定时分享视频到群（B站 → QQ）",
        note: "每天按时间点发「标题 + 链接」+ 角色短评；改完点底部「保存并重启 QQ 桥接」",
        defaultOpen: true,
      },
        h("div", { className: "qbw-hint", style: { margin: "6px 0" } },
          share
            ? `开关：${share.enabled ? "开" : "关"} · 今天最后一班 ${share.lastSlot || "—"} · 下一班 ${share.nextText || "—"} · ${(share.groupsEffective ?? []).length} 个群 · 形式：${{ text: "文本链接", miniapp: "小程序卡片（已下架）", off: "不发" }[share.cardMode] ?? "文本链接"}`
            : "状态读取中…"),
        fields.map((f) => h(Field, {
          key: f.path.join("."),
          f,
          value: getPath(qq, f.path),
          onChange: (v) => set(f.path, v),
        })),
        h("div", { className: "qbw-actions", style: { borderTop: "none", marginTop: "6px", paddingTop: "0" } },
          h(Btn, { kind: "qbw-btn2", onClick: shareNow, disabled: !!busy }, busy === "share-now" ? "发送中…" : "立即分享一次"),
          h("span", { className: "qbw-hint" }, "会真的发到白名单群；用来验证排期和卡片是否正常。")),
        shareMsg ? h("div", { className: shareMsg.startsWith("✓") ? "qbw-ok" : "qbw-err", style: { marginTop: "4px" } }, shareMsg) : null);
    }
