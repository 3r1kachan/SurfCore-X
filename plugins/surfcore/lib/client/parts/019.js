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
