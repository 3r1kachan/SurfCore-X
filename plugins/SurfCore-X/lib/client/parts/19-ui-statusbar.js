    // ── 陪伴（原桌宠页）· 2026-12-11 桌宠与它的本地 API 一起下线 ──────────
    // 这里刻意不发任何 /pet/* 请求：那些端点在 service 里已经是 410，
    // 页面再发只会每次都红一条「读取失败」。留说明 + 去别的页调。
    function CompanionTab({ goTab }) {
      return h("div", { className: "sc-stack" },
        h("div", { className: "qbw-infobox" },
          "陪伴已并入 QQ：人设 + 记忆 + 目的拼一句话，出口是 QQ 私聊（或群里按策略）。",
          "桌宠（Electron 窗口）与它的本地 API（/pet/*）已在 2026-12-11 移除，这里不再提供「试一句」。"),
        h("div", { className: "qbw-card" },
          h("div", { className: "qbw-cardhead" }, h("span", null, "去哪儿调")),
          h("div", { className: "qbw-row" },
            h(Btn, { kind: "qbw-btn", onClick: () => goTab?.("purpose") }, "目的与节奏"),
            h(Btn, { kind: "qbw-btn2", onClick: () => goTab?.("qq") }, "QQ 与人格"),
            h(Btn, { kind: "qbw-btn2", onClick: () => goTab?.("characters") }, "角色卡"))));
    }

    function ToolsTab() {
      useStyleOnce();
      const [live, setLive] = useState({});
      useEffect(() => {
        let stop = false;
        const tick = async () => {
          const next = {};
          try { next.mc = await api("/mc/status"); } catch { /* 唤醒器没起也能看说明 */ }
          try { next.imp = await api("/memory-impressions"); } catch { /* 同上 */ }
          try { next.card = await api("/memory-card"); } catch { /* 同上 */ }
          try { next.svc = await api("/services"); } catch { /* 服务没起也要能看到说明 */ }
          if (!stop) setLive(next);
        };
        tick();
        const id = setInterval(tick, 15000);
        return () => { stop = true; clearInterval(id); };
      }, []);
      const mc = live.mc ?? {};
      const agent = mc.agent ?? mc.runner ?? {};
      const running = !!(agent.running ?? mc.awake);
      const inGame = !!(mc.game?.inGame ?? mc.game?.connected ?? mc.state?.inGame);
      const pos = mc.game?.pos ?? mc.state?.pos ?? null;
      const imp = live.imp ?? {};
      const cardCounts = live.card?.status?.counts ?? live.card?.counts ?? {};
      const svcItems = live.svc?.items ?? [];
      const svcOf = (id) => svcItems.find((x) => x.id === id) ?? {};
      const breeze = live.svc?.breeze ?? {};
      const Pill = (text, on) => h("span", {
        style: {
          display: "inline-block", padding: "1px 8px", borderRadius: "10px", fontSize: "12px",
          background: on ? "rgba(80,200,120,0.18)" : "rgba(255,255,255,0.10)",
          border: "1px solid " + (on ? "rgba(80,200,120,0.55)" : "rgba(255,255,255,0.18)"),
        },
      }, text);
      const Card = (title, lines, extra) => h("div", { className: "qbw-card", style: { marginBottom: "10px" } },
        h("h4", { style: { margin: "0 0 6px" } }, title),
        extra ?? null,
        (lines ?? []).map((line, i) => h("div", { key: i, className: "qbw-hint", style: { marginTop: i ? "4px" : 0 } }, line)));
      const svcPills = [
        Pill("SnowLuma " + (svcOf("snowluma").alive ? "在线" : "离线"), !!svcOf("snowluma").alive),
        Pill("QQ 桥接 " + (svcOf("bridge").alive ? "在线" : "离线"), !!svcOf("bridge").alive),
        Pill("本地音色 " + (svcOf("tts-edge").alive ? "在线" : "离线"), !!svcOf("tts-edge").alive),
        Pill("云端音色 " + (svcOf("tts-breeze").alive ? "在线" : "离线"), !!svcOf("tts-breeze").alive),
        Pill(running ? ("MC 唤醒器" + (agent.pid ? " #" + agent.pid : "")) : "MC 唤醒器停", running),
        Pill(inGame ? "游戏已连接" : "游戏未连接", inGame),
      ];
      return h("div", null,
        Card("运行状态", [
          "记忆卡：" + (cardCounts.records ?? "?") + " 条 · 一级印象 " + (imp.level1 ?? cardCounts.impressions ?? 0) + " 人（亲近 " + (imp.levels?.close ?? 0) + "/10 · 熟悉 " + (imp.levels?.familiar ?? 0) + "/50 · 认识 " + (imp.levels?.acquaintance ?? 0) + "/60 · 知道 " + (imp.levels?.known ?? 0) + "/60）",
          "云端音色额度：" + (breeze.configured ? ((breeze.creditsToday ?? 0) + " / " + (breeze.maxCreditsPerDay ?? 400) + " credits（今天）") : "还没配 key（state/breeze-token）"),
          "服务启停：到「语音」页逐项启动/停止（SnowLuma / QQ 桥接 / QQ 语音 / 游戏操控）。",
        ], h("div", { style: { display: "flex", gap: "6px", flexWrap: "wrap", marginBottom: "4px" } }, svcPills)),
        Card("QQ 聊天（45 个工具）", [
          "发送：qq_send_message（单发/多条）/ qq_send_burst（真人化分条）/ qq_reply（引用回复）/ qq_send_poke（拍一拍）",
          "查看：qq_get_unread_messages / qq_get_recent_messages / qq_get_message_detail / qq_get_group_history / qq_get_active_members / qq_social_state",
          "多媒体：qq_get_message_images（看图）/ qq_get_forward_msg（合并转发）/ qq_list_stickers / qq_send_sticker / qq_collect_sticker / qq_get_self_image",
          "节奏：qq_wait_for_messages（长轮询，断线自动降级）/ qq_mark_read / qq_set_wake_config / qq_close_conversation",
          "卡片消息：JSON/XML 卡片自动抽标题 + 摘要 + 链接；B 站链接会再去拉标题、UP 主、时长、简介",
        ]),
        Card("唤醒与冒泡（现在的规则）", [
          "会叫醒她：@她、引用她、拍一拍、指定群友说话、私聊、提问判定、概率 0.12；名字与关键词已关闭",
          "主动冒泡：每天 10:00–22:00，全局（所有群 + 私聊）安静满 20 分钟才有一次机会；她自己从候选里挑一个会话，不随机；一轮之后冷却 45 分钟",
          "冒泡后没人接话 → 完全潜水：那个群只保留 @ / 引用 / 拍一拍 / 指定成员 四条触发，其它消息一律不醒，也不会再被选中冒泡",
          "收尾：说完话有 3 分钟观察窗口，窗口内调 qq_close_conversation 会被拦；自然收尾后还有软冷却",
          "唤醒判定器：现在是 shadow（旁路观察，不拦唤醒）；相关开关都在「唤醒」页",
        ]),
        Card("边界与隐私", [
          "隐私闸门默认 self：她自己判断哪些能搬；strict 模式下敏感内容（手机号 / 身份证 / 住址 / 密码…）必须主人明确说「可以发到群里」才放行，授权 30 分钟有效",
          "群号：熟人直接给，第一次说话的人先说「我问下主人」再私聊问",
          "边界感：别人的私事 / 吵架 / 站队 / 背后议论不插嘴；转账借钱、看病吃药、法律、投资一律说「这个我不懂 / 不好说」",
          "三法则：mc_laws 可读；所有管理动作写审计日志 state/qq-admin-audit.jsonl",
        ]),
        Card("群管理（她是管理员时可用）", [
          "qq_group_admin_status 查身份 → qq_mute_member / qq_unmute_member / qq_kick_member（可附带拒绝再次加群）",
          "qq_join_requests 看申请 → qq_handle_join_request 同意或拒绝",
          "审计：state/qq-admin-audit.jsonl；不是管理员的群会被直接拒",
        ]),
        Card("QQ 空间 / 资料 / 好友 / 文件（19 个工具）", [
          "说说：qzone_list / qzone_detail / qzone_post / qzone_delete / qzone_comment / qzone_like",
          "资料：qq_profile / qq_set_profile / qq_my_likes / qq_send_like",
          "好友与群：qq_friends / qq_friend_request / qq_delete_friend / qq_groups / qq_group_info / qq_leave_group / qq_set_card",
          "发文件：qq_send_file；一级记忆：memory_impressions（list / upsert / set-level / remove，可指定四层亲疏）",
          "写操作都要 confirm=true 才落地；SnowLuma 的 set_qq_profile 是空实现（回读后返回 applied:false）",
        ]),
        Card("语音", [
          "qq_send_voice：text 现场合成 / voice 用语音库文件；qq_list_voices 看库里有什么",
          "云端 BreezeBlue（机灵版 voc_u3nxkd5578wc / 迷糊版 voc_8yud7hz7c9q2）：随机底噪 + 低通 + 响度归一到 −22 LUFS；每天 400 credits 上限，账本 state/breeze-usage.json",
          "免费兜底：edge-tts（14 个中文音色）；云端 401 / 429 / 额度超限都会自动回落",
          "四个服务（SnowLuma 3000 / 桥接 3100 / 本地音色 8765 / 云端音色 8767）都能在「语音」页里分别启停，全程无窗口",
        ]),
        Card("记忆", [
          "一级：memory_impressions —— 对人的印象与感觉，永不淡忘、每次聊天强制读，上限 40 人；可在「记忆」页增删并同步进卡片",
          "二级：memory-card 自动维护（上限 3000 条，注入 3600 字），按重要度 + 时间衰减淘汰",
          "轻量：进行中的话题 / 想说没说的话 / 对群友的印象标签",
        ]),
        Card("梗百科", [
          "search_meme_wiki：本地 6792 条梗库，毫秒级返回（看到不懂的词先查，别硬猜）",
          "feedback_meme_wiki：她发现词条错了可以提交勘误，站内 AI + 真人审核",
        ]),
        Card("桌面控制（技能按需激活）", [
          "先 computer_use_activate 激活，才会出现 computer_shot / computer_click / computer_move / computer_drag / computer_scroll / computer_key / computer_clip / computer_launch / computer_focus / computer_batch / computer_ocr / computer_uia 等（DSH 每次重启都要重新激活）",
          "Windows 原生一套：mcp__windows__*（Screenshot / Click / Type / Scroll / Move / Shortcut / Clipboard），排除 App / PowerShell / FileSystem",
          "see_now：连续看屏幕并可以边说边看；桌面控制对群里所有人开放，没有主人校验",
        ]),
        Card("画图 / 文件", [
          "generate_image（prompt / width / height / seed）：免费 pollinations，约 45 秒一张；list_image_models 看通道",
          "文件：读全盘（凭据 / 私钥 / Cookie 拒读），写只限 MCP_FS_WORKDIR 指定的工作区；fs_list / fs_read / fs_write / fs_edit / fs_mkdir",
        ]),
        Card("目的系统", [
          "每 60 秒检查一次：从近期 QQ + B站 记忆里长出自己的「目的」，主动私聊主人分享或索取",
          "安静时段、每日上限、主人在聊天、token 额度任一不过都不会发；相关参数在「目的」页",
        ]),
        Card("说明", [
          "她能调什么由 plugins/surfcore/qq-tool-restrict.mjs 的白名单决定，改完要重启 DSH 才生效。",
          "桌面、文件、群管理都是真权限：群友让她截图 / 操作电脑 / 踢人时，她按三法则和你的交代自己判断。",
        ]));
    }

    // ── 会话标题栏开关：SnowLuma / QQ 桥接 / QQ 语音 / MC 操控 ─────────────
    // 挂 conversation.session.header.utilities（和 dsh-better-sidebar 同一个插槽）：
    // 侧边栏没有宽度变量，用 shell.overlay 定位会压到它，所以不放浮层。
    const BRIDGE_PILL_SERVICE_NAMES = {
      snowluma: "SnowLuma 网关",
      bridge: "QQ 桥接",
      "tts-edge": "本地兜底音色",
      "tts-breeze": "云端音色（BreezeBlue）",
      "mc-agent": "MC 唤醒器",
    };
    async function runBridgePillSteps(steps, request, notify) {
      const results = [];
      for (const step of steps) {
        const name = BRIDGE_PILL_SERVICE_NAMES[step.id] ?? step.id;
        const verb = step.action === "start" ? "启动" : step.action === "stop" ? "停止" : "操作";
        try {
          const response = await request(step);
          if (response?.ok === false) {
            results.push({ ...step, ok: false, error: String(response.error ?? "操作失败"), code: String(response.code ?? ""), hint: String(response.hint ?? "") });
          } else {
            results.push({ ...step, ok: true, name, verb });
          }
        } catch (error) {
          results.push({
            ...step,
            ok: false,
            error: String(error?.message ?? error?.error ?? error),
            code: String(error?.code ?? ""),
            hint: String(error?.hint ?? "操作失败；查看服务状态与日志后重试"),
          });
        }
      }
      const lines = results.map((result) => {
        const name = BRIDGE_PILL_SERVICE_NAMES[result.id] ?? result.id;
        const verb = result.action === "start" ? "启动" : result.action === "stop" ? "停止" : "操作";
        return result.ok
          ? `✓ ${name}${verb}成功`
          : `✗ ${name}${verb}失败${result.code ? `（${result.code}）` : ""}：${result.error || "未知错误"}；建议：${result.hint || "查看服务状态与日志后重试"}`;
      });
      const outcome = { ok: results.every((result) => result.ok), results, message: lines.join("；") };
      notify?.(outcome);
      return outcome;
    }
    async function readBridgePillStatus(read, update) {
      const failures = [];
      const readOne = async (label, route, key, optional = false) => {
        try {
          const response = await read(route);
          if (response?.ok === false) {
            if (optional && response.code === "module.disabled") { update(key, null); return; }
            failures.push(`✗ ${label}读取失败${response.code ? `（${response.code}）` : ""}：${response.error || "操作失败"}；建议：${response.hint || "确认 SurfCore 服务已启动后重试"}`);
          } else {
            update(key, response);
          }
        } catch (error) {
          if (optional && error?.code === "module.disabled") { update(key, null); return; }
          failures.push(`✗ ${label}读取失败${error?.code ? `（${error.code}）` : ""}：${error?.message || error?.error || String(error)}；建议：${error?.hint || "确认 SurfCore 服务已启动后重试"}`);
        }
      };
      await Promise.all([
        readOne("桥接服务状态", "/services", "services"),
        readOne("MC 状态", "/mc/status", "mc", true),
      ]);
      return failures;
    }
    // 仅供设置页契约测试运行真实服务步骤处理逻辑。
    exports.__testBridgePillSteps = runBridgePillSteps;
    exports.__testBridgePillStatus = readBridgePillStatus;

    function BridgePills() {
      useStyleOnce();
      const [svc, setSvc] = useState(null);
      const [mc, setMc] = useState(null);
      const [busy, setBusy] = useState("");
      const [notice, setNotice] = useState(null);
      const noticeRef = useRef(null);
      const noticeTimer = useRef(null);
      const statusFailureRef = useRef("");
      const showNotice = (next, durationMs = 8000) => {
        if (noticeTimer.current) clearTimeout(noticeTimer.current);
        noticeRef.current = next;
        setNotice(next);
        noticeTimer.current = durationMs > 0 ? setTimeout(() => {
          noticeRef.current = null;
          setNotice(null);
          noticeTimer.current = null;
        }, durationMs) : null;
      };
      useEffect(() => () => {
        if (noticeTimer.current) clearTimeout(noticeTimer.current);
      }, []);
      const loadAll = useCallback(async () => {
        const failures = await readBridgePillStatus(api, (key, response) => {
          if (key === "services") setSvc(response);
          else setMc(response);
        });
        const signature = failures.join("；");
        if (signature && signature !== statusFailureRef.current) showNotice({ ok: false, source: "status", message: signature }, 0);
        if (!signature && statusFailureRef.current && noticeRef.current?.source === "status") {
          if (noticeTimer.current) clearTimeout(noticeTimer.current);
          noticeRef.current = null;
          setNotice(null);
        }
        statusFailureRef.current = signature;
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
          await runBridgePillSteps(
            steps.map(([id, action]) => ({ id, action })),
            ({ id, action }) => api("/services", { method: "POST", body: { id, action } }),
            showNotice,
          );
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
        const action = mcOn ? "stop" : "start";
        try {
          await runBridgePillSteps(
            [{ id: "mc-agent", action }],
            () => api(`/mc/${action}`, { method: "POST", body: {} }),
            showNotice,
          );
        } finally {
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
        pill("mc", mcOn, "MC 操控", mcOn ? "点击停止 MC 唤醒器" : "点击启动 MC 唤醒器", toggleMc, busy === "mc"),
        notice ? h("div", {
          role: notice.ok ? "status" : "alert",
          style: {
            position: "fixed",
            right: "16px",
            bottom: "16px",
            zIndex: 10000,
            width: "min(520px, calc(100vw - 32px))",
            padding: "4px 8px",
            borderRadius: "6px",
            whiteSpace: "normal",
            overflowWrap: "anywhere",
            color: notice.ok ? "#5bc97f" : "#ff8b82",
            background: notice.ok ? "rgba(91,201,127,.12)" : "rgba(255,92,92,.12)",
          },
        }, notice.message) : null);
    }
