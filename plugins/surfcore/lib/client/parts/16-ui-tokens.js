    // ── 每日 token 额度（2026-10-23 用户要求）─────────────────────────────
    // 一个页面管三件事：
    //   · 分项额度：QQ / B站 / 其他；
    //   · 总额度：SurfCore-X 所有花费的天花板；
    //   · 今日用量 + 80% 提醒（提醒由主组件统一弹，服务端保证每天只给一次）。
    //
    // 金额和 token 可以同时填：两种单位各自比较，谁先到 80% 谁触发提醒，
    // 谁先到 100% 谁拦截。快捷按钮只在本地加数，点底部「保存」才写盘。
    const CNY_CHIPS = [1, 3, 5, 10];
    const TOKEN_CHIPS = [20e6, 50e6, 100e6, 200e6];

    function parseBudgetInput(text, unit) {
      const raw = String(text ?? "").trim();
      if (!raw) return null;
      if (unit === "cny") {
        const cleaned = raw.replace(/[¥￥]/g, "").replace(/(?:人民币|元|块|CNY|cny)/gi, "").replace(/[,\s，]/g, "");
        if (!/^\d+(?:\.\d+)?$/.test(cleaned)) return undefined;
        const n = Number(cleaned);
        return Number.isFinite(n) && n > 0 ? Math.round(n * 10000) / 10000 : null;
      }
      const cleaned = raw.replace(/(?:tokens?|个)/gi, "").replace(/[,\s，]/g, "").toLowerCase();
      const m = cleaned.match(/^(\d+(?:\.\d+)?)(k|m|b|万|亿)?$/);
      if (!m) return undefined;
      const base = Number(m[1]);
      const mult = m[2] === "k" ? 1e3 : m[2] === "m" ? 1e6 : m[2] === "b" ? 1e9
        : m[2] === "万" ? 1e4 : m[2] === "亿" ? 1e8 : 1;
      const n = base * mult;
      return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
    }

    function formatBudgetInput(value, unit) {
      if (value == null || !Number.isFinite(Number(value)) || Number(value) <= 0) return "";
      const n = Number(value);
      if (unit === "cny") return String(Math.round(n * 10000) / 10000);
      if (n >= 1e6 && n % 1e6 === 0) return `${n / 1e6}M`;
      if (n >= 1e4 && n % 1e4 === 0) return `${n / 1e4}万`;
      return String(n);
    }

    const fmtMoney = (n) => `¥${(Number(n) || 0).toFixed(2)}`;
    const fmtTokenNum = (n) => Math.round(Number(n) || 0).toLocaleString("en-US");
    const fmtBudgetValue = (n, unit) => (unit === "cny" ? fmtMoney(n) : `${fmtTokenNum(n)} token`);
    const budgetRatio = (used, limit) => (Number(limit) > 0 ? (Number(used) || 0) / Number(limit) : null);
    const fmtPercent = (r) => (r == null ? "—" : `${(r * 100).toFixed(1)}%`);

    function LimitField({ label, unit, value, onChange, disabled, hint }) {
      const [text, setText] = useState(() => formatBudgetInput(value, unit));
      const focused = useRef(false);
      useEffect(() => {
        if (!focused.current) setText(formatBudgetInput(value, unit));
      }, [value, unit]);
      const commit = (raw) => {
        const parsed = parseBudgetInput(raw, unit);
        if (parsed === undefined) {
          setText(formatBudgetInput(value, unit));
          return;
        }
        setText(formatBudgetInput(parsed, unit));
        onChange(parsed);
      };
      return h("label", { className: "qbw-budget-field" },
        h("span", null, label),
        h("input", {
          className: "qbw-input",
          inputMode: unit === "cny" ? "decimal" : "numeric",
          value: text,
          disabled,
          placeholder: unit === "cny" ? "¥8 / 8元 / 留空 = 不限" : "8M / 8000000 / 留空 = 不限",
          onFocus: () => { focused.current = true; },
          onChange: (e) => {
            const next = e.target.value;
            setText(next);
            const parsed = parseBudgetInput(next, unit);
            if (parsed !== undefined) onChange(parsed);
          },
          onBlur: () => { focused.current = false; commit(text); },
          onKeyDown: (e) => { if (e.key === "Enter") e.currentTarget.blur(); },
        }),
        hint ? h("small", null, hint) : null);
    }

    function BudgetChips({ unit, onAdd, disabled }) {
      const list = unit === "cny" ? CNY_CHIPS : TOKEN_CHIPS;
      return h("div", { className: "qbw-chips" }, list.map((amount) => h("button", {
        key: amount,
        type: "button",
        className: "qbw-chip",
        disabled,
        onClick: () => onAdd(amount),
      }, amount >= 1e6 ? `+${amount / 1e6}M` : `+${amount}${unit === "cny" ? "元" : " token"}`)));
    }

    function BudgetMeter({ ratio, used, limit, unit }) {
      if (limit == null) {
        return h("div", { className: "qbw-budget-meter-empty" },
          h("span", null, "未设上限"),
          h("span", null, `今日 ${fmtBudgetValue(used, unit)}`));
      }
      const r = Number(ratio) || 0;
      const cls = r >= 1 ? "bad" : r >= 0.8 ? "warn" : "";
      return h("div", { className: "qbw-budget-meter" },
        h("div", { className: "qbw-meter-head" },
          h("span", null, `今日 ${fmtBudgetValue(used, unit)} / ${fmtBudgetValue(limit, unit)}`),
          h("b", { className: r >= 1 ? "qbw-err" : r >= 0.8 ? "qbw-dirty" : "" }, fmtPercent(ratio))),
        h("div", { className: "qbw-meter " + cls }, h("i", { style: { width: `${Math.min(100, Math.max(0, r * 100))}%` } })));
    }

    function BudgetScopeCard({
      scope, title, subtitle, usage, limits, ratios, blocked, onChange, disabled, total = false, extra = null,
    }) {
      const pair = limits?.[scope] ?? { cny: null, tokens: null };
      const setUnit = (unit, value) => onChange(scope, { ...pair, [unit]: value });
      const add = (unit, amount) => setUnit(unit, Math.round(((pair[unit] ?? 0) + amount) * 10000) / 10000);
      const maxRatio = Math.max(ratios?.cny ?? 0, ratios?.tokens ?? 0);
      const unlimited = pair.cny == null && pair.tokens == null;
      const state = blocked ? "已达上限" : maxRatio >= 0.8 ? "已到 80%" : unlimited ? "不限" : "正常";
      const badge = blocked ? "bad" : maxRatio >= 0.8 ? "warn" : unlimited ? "" : "ok";
      return h("div", { className: "qbw-card qbw-budget-card" + (total ? " total" : "") },
        h("div", { className: "qbw-budget-head" },
          h("div", null,
            h("h4", null, title, h("span", { className: "qbw-badge " + badge, style: { marginLeft: "8px" } }, state)),
            h("p", null, subtitle)),
          h("div", { className: "qbw-budget-today" },
            h("b", null, fmtMoney(usage?.cost)),
            h("span", null, `${fmtTokenNum(usage?.tokens)} token`))),
        h("div", { className: "qbw-budget-lines" },
          h("div", { className: "qbw-budget-line" },
            h(LimitField, {
              label: "人民币额度",
              unit: "cny",
              value: pair.cny,
              disabled,
              onChange: (v) => setUnit("cny", v),
              hint: "支持 ¥8 / 8元；留空 = 这一单位不限",
            }),
            h(BudgetChips, { unit: "cny", onAdd: (n) => add("cny", n), disabled }),
            pair.cny != null ? h("button", { type: "button", className: "qbw-chip", onClick: () => setUnit("cny", null), disabled }, "清空") : null),
          h("div", { className: "qbw-budget-line" },
            h(LimitField, {
              label: "token 额度",
              unit: "tokens",
              value: pair.tokens,
              disabled,
              onChange: (v) => setUnit("tokens", v),
              hint: "支持 8M / 8000000 / 2万；留空 = 这一单位不限",
            }),
            h(BudgetChips, { unit: "tokens", onAdd: (n) => add("tokens", n), disabled }),
            pair.tokens != null ? h("button", { type: "button", className: "qbw-chip", onClick: () => setUnit("tokens", null), disabled }, "清空") : null)),
        h("div", { className: "qbw-budget-meters" },
          h(BudgetMeter, { ratio: ratios?.cny, used: usage?.cost, limit: pair.cny ?? null, unit: "cny" }),
          h(BudgetMeter, { ratio: ratios?.tokens, used: usage?.tokens, limit: pair.tokens ?? null, unit: "tokens" })),
        extra ? h("div", { className: "qbw-budget-extra" }, extra) : null);
    }

    function TokenTab({ budget, limits, onChange, disabled, alertedToday, onSave, busy, toast }) {
      useStyleOnce();
      if (!budget || !limits) {
        return h("div", { className: "qbw-hint" }, "正在读取额度与今日用量…");
      }
      const usage = budget.usage ?? {};
      const ratios = budget.ratios ?? {};
      const blocked = budget.blocked ?? {};
      const totalPair = limits.total ?? { cny: null, tokens: null };
      const setScope = (scope, pair) => onChange({ ...limits, [scope]: pair });
      const sum = (unit) => {
        const n = ["qq", "bili", "other"].reduce((acc, key) => acc + (Number(limits[key]?.[unit]) || 0), 0);
        return n > 0 ? Math.round(n * 10000) / 10000 : null;
      };
      const totalRatio = Math.max(ratios.total?.cny ?? 0, ratios.total?.tokens ?? 0);
      const alertedText = alertedToday?.at ? fmtTime(new Date(alertedToday.at).toISOString()) : "";
      return h("div", null,
        h("div", { className: "qbw-budget-summary" },
          h("div", null,
            h("div", { className: "qbw-kicker" }, `今日 · ${budget.day ?? "—"} · 每天 00:00 重置`),
            h("div", { className: "qbw-budget-big" },
              h("b", null, fmtMoney(usage.total?.cost)),
              h("span", null, `${fmtTokenNum(usage.total?.tokens)} token`)),
            h("div", { className: "qbw-hint" },
              "数据来源：DSH session/event 实时累计（QQ + B站 + 其他后台会话）。",
              totalPair.cny != null || totalPair.tokens != null
                ? ` 总额度已用 ${fmtPercent(totalRatio)}。`
                : " 还没设总额度。")),
          h("div", { className: "qbw-budget-status" },
            blocked.total ? h("span", { className: "qbw-badge bad" }, "总额已达上限：QQ 不再唤醒 / B站 不再叫醒") : null,
            alertedToday ? h("span", { className: "qbw-badge warn" }, `今天已提醒过${alertedText ? `（${alertedText}）` : ""}`) : null,
            h("span", { className: "qbw-badge" }, `价目表 ${budget.priceTable?.version ?? "—"}`),
            budget.source ? h("span", { className: "qbw-badge" }, budget.source) : null)),
        h("div", { className: "qbw-budget-grid" },
          h(BudgetScopeCard, {
            scope: "qq",
            title: "QQ",
            subtitle: "群聊 + 私聊 + 被 @ 唤醒；到上限后不再唤醒，消息留在未读。",
            usage: usage.qq,
            limits,
            ratios: ratios.qq,
            blocked: blocked.qq,
            onChange: setScope,
            disabled,
          }),
          h(BudgetScopeCard, {
            scope: "bili",
            title: "B站",
            subtitle: "生物钟叫醒、评论区倾听、私信、直播间、动态提醒；到上限后暂停叫醒。",
            usage: usage.bili,
            limits,
            ratios: ratios.bili,
            blocked: blocked.bili,
            onChange: setScope,
            disabled,
          }),
          h(BudgetScopeCard, {
            scope: "other",
            title: "其他花费",
            subtitle: "其他后台会话；也计入 SurfCore-X 总额。",
            usage: usage.other,
            limits,
            ratios: ratios.other,
            blocked: blocked.other,
            onChange: setScope,
            disabled,
          }),
          h(BudgetScopeCard, {
            scope: "total",
            title: "SurfCore-X 总额度",
            subtitle: "整个插件的天花板：QQ + B站 + 其他一起算；任一单位到 100% 就同时停两边。",
            usage: usage.total,
            limits,
            ratios: ratios.total,
            blocked: blocked.total,
            onChange: setScope,
            disabled,
            total: true,
            extra: h("div", null,
              h("div", { className: "qbw-budget-quick" },
                h("span", { className: "qbw-hint" }, "一键设置："),
                h("button", {
                  type: "button", className: "qbw-chip", disabled,
                  onClick: () => setScope("total", { cny: 8, tokens: null }),
                }, "设为 ¥8"),
                h("button", {
                  type: "button", className: "qbw-chip", disabled,
                  onClick: () => setScope("total", { cny: null, tokens: 8_000_000 }),
                }, "设为 8M"),
                h("button", {
                  type: "button", className: "qbw-chip", disabled,
                  onClick: () => setScope("total", { cny: sum("cny"), tokens: sum("tokens") }),
                }, "= QQ+B站+其他 之和"),
                h("button", {
                  type: "button", className: "qbw-chip" + ((totalPair.cny != null || totalPair.tokens != null) ? " on" : ""), disabled,
                  onClick: () => {
                    if (totalPair.cny == null && totalPair.tokens == null) {
                      toast?.("先给总额度填一个数，再点「只留总额度」");
                      return;
                    }
                    onChange({
                      ...limits,
                      qq: { cny: null, tokens: null },
                      bili: { cny: null, tokens: null },
                      other: { cny: null, tokens: null },
                    });
                  },
                }, "只留总额度"),
                h("button", {
                  type: "button", className: "qbw-chip", disabled,
                  onClick: () => setScope("total", { cny: null, tokens: null }),
                }, "清空总额")),
              h("div", { className: "qbw-hint", style: { marginTop: "6px" } },
                "总限额是额外天花板：QQ / B站 的分项额度仍然各自生效，两者谁先到就按谁停。"))}),
        ),
        h("div", { className: "qbw-budget-note" },
          h("div", { className: "qbw-hint" },
            "· 金额与 token 是两套独立额度：可以只填一种，也可以两种都填；两种都填时先到的那条生效。",
            "· 80% 弹窗每天只弹第一次（分项或总额都算）；之后同一天其他项再到 80% 不再打扰，页面右上角会保留「今天已提醒过」。",
            "· 保存后立即生效：QQ 下一次唤醒、B站 下一次叫醒开始按新额度判断。"),
          h(Btn, { onClick: onSave, disabled: !!busy }, busy === "save" ? "保存中…" : "保存额度")));
    }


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
