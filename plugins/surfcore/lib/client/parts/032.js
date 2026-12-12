    // ── 一级记忆：对人的印象（每次聊天强制读取，永不淡忘）──────────────────
    function ImpressionsPanel({ busy, setBusy, toast }) {
      const LEVELS = [{"key":"close","label":"亲近","max":10,"maxChars":300},{"key":"familiar","label":"熟悉","max":50,"maxChars":150},{"key":"acquaintance","label":"认识","max":60,"maxChars":60},{"key":"known","label":"知道","max":60,"maxChars":40}];
      const [state, setState] = useState(null);
      const [err, setErr] = useState("");
      const [draft, setDraft] = useState({ target: "", text: "", importance: 70, level: "close" });
      const load = useCallback(async () => {
        try { const r = await api("/memory-impressions"); setState(r); setErr(""); } catch (e) { setErr(e.message); }
      }, []);
      useEffect(() => { load(); }, [load]);
      const entries = state?.entries ?? [];
      const caps = state?.levelCaps ?? {};
      const counts = state?.levels ?? {};
      const grouped = (key) => entries.filter((it) => String(it.level ?? "close") === key);
      const save = async () => {
        const target = draft.target.trim();
        const text = draft.text.trim();
        if (!target || !text) { toast("✗ 名字和印象都要写"); return; }
        setBusy("impression-save");
        try {
          const r = await api("/memory-impressions", { method: "POST", body: { action: "upsert", target, text, importance: draft.importance, level: draft.level } });
          if (!r.ok) throw new Error(r.error ?? "保存失败");
          setState(r); setDraft({ target: "", text: "", importance: 70, level: "close" }); toast("✓ 已记下这份印象");
        } catch (e) { toast(`✗ ${e.message}`); } finally { setBusy(""); }
      };
      const setLevel = async (target, level) => {
        setBusy("impression-level");
        try {
          const r = await api("/memory-impressions", { method: "POST", body: { action: "set-level", target, level } });
          if (!r.ok) throw new Error(r.error ?? "改层失败");
          setState(r); toast("✓ 亲疏已更新");
        } catch (e) { toast(`✗ ${e.message}`); } finally { setBusy(""); }
      };
      const remove = async (target) => {
        if (!confirm(`删除对「${target}」的印象？`)) return;
        setBusy("impression-remove");
        try {
          const r = await api("/memory-impressions", { method: "POST", body: { action: "remove", target } });
          if (!r.ok) throw new Error(r.error ?? "删除失败");
          setState(r); toast("✓ 已删除");
        } catch (e) { toast(`✗ ${e.message}`); } finally { setBusy(""); }
      };
      const syncNow = async () => {
        setBusy("impression-sync");
        try {
          const r = await api("/memory-impressions", { method: "POST", body: { action: "sync" } });
          if (!r.ok) throw new Error(r.error ?? "同步失败");
          setState(r); toast(`✓ 已同步进卡片（一级 ${r.level1 ?? 0} 条）`);
        } catch (e) { toast(`✗ ${e.message}`); } finally { setBusy(""); }
      };
      const summary = LEVELS.map((lv) => `${lv.label} ${counts[lv.key] ?? 0}/${(caps[lv.key]?.max ?? lv.max)}`).join(" · ");
      return h("div", { className: "qbw-card", style: { marginBottom: "10px" } },
        h("h4", { style: { margin: "0 0 6px" } }, "一级记忆 · 我对这些人的印象（分层）"),
        h("p", { style: { fontSize: "12px", opacity: 0.75, margin: "0 0 8px" } },
          "每次聊天都会整块塞进她脑子里，永不淡忘。四层名额与字数：亲近 10 人×300 字、熟悉 50×150、认识 60×60、知道 60×40；每 ",
          String(state?.consolidateDays ?? 7), " 天按最近更新时间重排一次，久没更新的人往后排。她也可以用 memory_impressions 自己改亲疏。"),
        h("div", { style: { fontSize: "12px", marginBottom: "8px", opacity: 0.9 } }, summary),
        err ? h("div", { className: "qbw-error" }, err) : null,
        h("div", { style: { display: "flex", gap: "6px", marginBottom: "8px" } },
          h(Btn, { onClick: load, disabled: !!busy }, "刷新"),
          h(Btn, { onClick: syncNow, disabled: !!busy }, "同步进卡片")),
        entries.length
          ? h("div", null, ...LEVELS.map((lv) => {
            const items = grouped(lv.key);
            const cap = caps[lv.key] ?? lv;
            return h("div", { key: lv.key, style: { marginBottom: "8px" } },
              h("div", { style: { fontSize: "12px", fontWeight: 600, opacity: 0.85, margin: "6px 0 4px" } },
                `${lv.label}（${items.length}/${cap.max ?? lv.max} 人 · 每人 ${cap.maxChars ?? lv.maxChars} 字）`),
              items.length ? items.map((it) => h("div", { key: it.target, style: { display: "flex", gap: "8px", alignItems: "baseline", padding: "5px 0", borderBottom: "1px solid rgba(255,255,255,0.07)" } },
                h("b", { style: { minWidth: "96px" } }, it.target),
                h("span", { style: { flex: 1, fontSize: "13px" } }, it.text),
                h("select", {
                  value: String(it.level ?? "close"),
                  onChange: (ev) => setLevel(it.target, ev.target.value),
                  style: { width: "88px" },
                  title: "改亲近程度",
                }, ...LEVELS.map((x) => h("option", { key: x.key, value: x.key }, x.label))),
                h(Btn, { onClick: () => remove(it.target), disabled: !!busy }, "删")))
                : h("div", { style: { fontSize: "12px", opacity: 0.55 } }, "这一层还没有人。"));
          }))
          : h("div", { style: { fontSize: "13px", opacity: 0.7 } }, "还没有记下任何印象。"),
        h("div", { style: { marginTop: "10px", paddingTop: "10px", borderTop: "1px solid rgba(255,255,255,0.1)" } },
          h("div", { style: { fontSize: "13px", marginBottom: "6px" } }, "新增 / 覆盖一条"),
          h("div", { style: { display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" } },
            h("input", { placeholder: "是谁（主人 / 群友昵称）", value: draft.target, onChange: (e) => setDraft({ ...draft, target: e.target.value }), style: { width: "150px" } }),
            h("input", { placeholder: "你对他/她的印象、感觉（一句话）", value: draft.text, onChange: (e) => setDraft({ ...draft, text: e.target.value }), style: { flex: 1, minWidth: "240px" } }),
            h("select", { value: draft.level, onChange: (e) => setDraft({ ...draft, level: e.target.value }), style: { width: "88px" } }, ...LEVELS.map((x) => h("option", { key: x.key, value: x.key }, x.label))),
            h("input", { type: "number", min: 1, max: 100, value: draft.importance, onChange: (e) => setDraft({ ...draft, importance: Number(e.target.value) }), style: { width: "72px" }, title: "重要度" }),
            h(Btn, { onClick: save, disabled: !!busy }, "记下"))));
    }
    function MemoryTab({ qq, unified, setUnified, overview, busy, setBusy, toast, reload }) {
      const [data, setData] = useState(null);
      const [card, setCard] = useState(null);
      const [fullVersion, setFullVersion] = useState(0);
      const [err, setErr] = useState("");
      const load = useCallback(async () => {
        try { const r = await api("/memory"); setData(r); setErr(""); } catch (e) { setErr(e.message); }
      }, []);
      const loadCard = useCallback(async () => {
        try { const r = await api("/memory-card"); setCard(r); } catch (e) { setErr(e.message); }
      }, []);
      useEffect(() => { load(); loadCard(); }, [load, loadCard]);
      const biliToQq = qq?.biliBridge?.memory?.enabled !== false && qq?.biliBridge?.enabled !== false;
      // 开关必须绑“可编辑草稿”，不能直接绑服务端快照 qq.biliBridge：
      // 旧写法点了只改 unified.__biliToQqToggle，checked 却读 qq 快照 → 点完立刻弹回（PITFALLS #16）。
      const biliToQqDraft = typeof unified?.__biliToQqToggle === "boolean" ? unified.__biliToQqToggle : biliToQq;
      const qqToBili = unified?.memory?.qqToBili ?? {};
      const setQqToBili = (key, value) => setUnified(["memory", "qqToBili", key], value);
      const syncNow = async () => {
        setBusy("sync");
        try { const r = await api("/memory", { method: "POST", body: { action: "sync" } }); toast(r.ok ? `✓ 已同步（${r.stats?.kept ?? 0} 条，脱敏 ${r.stats?.redactions ?? 0} 处）` : `✗ ${r.error ?? "失败"}`); await load(); await reload(); }
        catch (e) { toast(`✗ ${e.message}`); } finally { setBusy(""); }
      };
      const scan = async () => {
        setBusy("scan");
        try { const r = await api("/memory", { method: "POST", body: { action: "scan-align" } }); toast(`✓ 扫描完成：QQ 候选 +${r.qq?.added ?? 0}，B站候选 +${r.bili?.added ?? 0}`); await load(); await reload(); }
        catch (e) { toast(`✗ ${e.message}`); } finally { setBusy(""); }
      };
      const purge = async () => {
        if (!confirm("清空 QQ→B站 记忆和原始公开 feed？对齐表与 B站→QQ 简报不受影响。")) return;
        setBusy("purge");
        try {
          const r = await api("/memory", { method: "POST", body: { action: "purge" } });
          toast(r.ok ? "✓ 已清空 QQ→B站 记忆" : `✗ ${r.error ?? "失败"}`);
          await load();
          await reload();
        } catch (e) { toast(`✗ ${e.message}`); } finally { setBusy(""); }
      };
      const status = data?.status ?? overview?.memory ?? {};
      return h("div", null,
        h(ImpressionsPanel, { busy, setBusy, toast }),
        h(MemoryCardPanel, { view: "summary", data: card, reload: loadCard, busy, setBusy, toast, unified, setUnified, onChanged: () => setFullVersion((v) => v + 1) }),
        h("div", { className: "qbw-group" }, "双向脱敏同步（QQ ⇄ B站）", h("small", null, "只搬运公开、脱敏后的近况；和上面的记忆卡不是一回事")),
        h("div", { className: "qbw-dangerbox" },
          h("b", null, "隐私红线（锁定，不可关）："),
          "私信/私聊永不跨平台；密码、令牌、cookie、手机号、身份证、银行卡、住址、真实姓名、精确位置、外部链接一律剔除；",
          "QQ 号/群号/B站 mid 不写进记忆正文；生成后还要过一遍 assertSafeOutput，命中就拒绝落盘。"),
        h("div", { className: "qbw-grid" },
          h("div", { className: "qbw-card" },
            h("h4", null, "B站 → QQ"),
            h("p", null, "默认开启，保持原行为。B站只读公开打分/评论/收藏/公开动态/日记公开见闻；不读任何私信。"),
            h(Row, { label: "同步 B站记忆到 QQ", hint: "关掉 = QQ 侧的她不提 B站经历" },
              h("input", { className: "qbw-switch", type: "checkbox", checked: biliToQqDraft, onChange: (e) => {
                // 保存时由 normalizedQq 落到 biliBridge.memory.enabled（见主组件）。
                setUnified(["__biliToQqToggle"], e.target.checked);
              } })),
            h("div", { className: "qbw-hint" }, `状态：${biliToQqDraft ? "开" : "关"} · 简报 ${status.biliToQq?.briefChars ?? 0} 字 · ${fmtTime(status.biliToQq?.generatedAt)}`),
            h("div", { className: "qbw-kv" }, h("span", null, "隐私复检"), h("span", null, status.biliToQq?.blocked ? "命中拦截" : "通过")),
            h("div", { className: "qbw-hint" }, "保存后需重启 QQ 桥接才生效（底部「保存并重启 QQ 桥接」）。"),
            h("div", { className: "qbw-actions" },
              h(Btn, { kind: "qbw-btn2", onClick: async () => {
                setBusy("refresh-bili");
                try { const r = await api("/memory", { method: "POST", body: { action: "refresh-bili" } }); toast(r.ok ? "✓ 已刷新" : `✗ ${r.error ?? "失败"}`); await load(); } catch (e) { toast(`✗ ${e.message}`); } finally { setBusy(""); }
              }, disabled: !!busy }, "立即刷新"))),
          h("div", { className: "qbw-card" },
            h("h4", null, "QQ → B站"),
            h("p", null, "默认关闭。只读白名单群里的公开消息；私信、命令、媒体消息不会进入。"),
            h(Row, { label: "同步 QQ 记忆到 B站", hint: "开启后 B站每次醒来会看到群里的近况（已脱敏）" },
              h("input", { className: "qbw-switch", type: "checkbox", checked: qqToBili.enabled === true, onChange: (e) => setQqToBili("enabled", e.target.checked) })),
            h("div", { className: "qbw-kv" }, h("span", null, "上次同步"), h("span", null, fmtTime(status.qqToBili?.last?.at))),
            h("div", { className: "qbw-kv" }, h("span", null, "保留条数 / 字数"), h("span", null, `${status.qqToBili?.last?.kept ?? 0} 条 / ${status.qqToBili?.chars ?? 0} 字`)),
            h("div", { className: "qbw-kv" }, h("span", null, "丢弃（隐私/命令/媒体）"), h("span", null, status.qqToBili?.last?.dropped ?? 0)),
            h("div", { className: "qbw-actions" },
              h(Btn, { onClick: syncNow, disabled: !!busy || qqToBili.enabled !== true }, busy === "sync" ? "同步中…" : "立即同步"),
              h(Btn, { kind: "qbw-btn2", onClick: scan, disabled: !!busy }, "扫描身份候选"),
              h(Btn, { kind: "qbw-btn2", onClick: purge, disabled: !!busy }, busy === "purge" ? "清理中…" : "清空 QQ→B站 记忆")))),
        h(AdvancedSettings, { note: "记忆卡规则 / 最近记忆 / 全量卡 / 同步范围 / 注入预览 / 审计：展开后同样可改" },
          h(MemoryCardPanel, { view: "details", data: card, reload: loadCard, busy, setBusy, toast, unified, setUnified, onChanged: () => setFullVersion((v) => v + 1) }),
          h(FullMemoryCardPanel, { reloadKey: fullVersion, busy, toast }),
          h(Section, { title: "同步范围与隐私参数", note: "QQ → B站", collapsible: false },
            h(Row, { label: "回看天数", hint: "只读最近 N 天的公开群消息" },
              h("input", { className: "qbw-input", type: "number", min: 1, max: 90, value: qqToBili.lookbackDays ?? 7, onChange: (e) => setQqToBili("lookbackDays", Number(e.target.value)) })),
            h(Row, { label: "最多消息条数", hint: "防止一次读太多" },
              h("input", { className: "qbw-input", type: "number", min: 20, max: 5000, value: qqToBili.maxMessages ?? 300, onChange: (e) => setQqToBili("maxMessages", Number(e.target.value)) })),
            h(Row, { label: "记忆最大字符", hint: "超过会截断，保留边界说明" },
              h("input", { className: "qbw-input", type: "number", min: 1200, max: 20000, value: qqToBili.maxChars ?? 6000, onChange: (e) => setQqToBili("maxChars", Number(e.target.value)) })),
            h(Row, { label: "包含管理员消息", hint: "默认不包含：管理员消息常含指令/隐私" },
              h("input", { className: "qbw-switch", type: "checkbox", checked: qqToBili.includeOwner === true, onChange: (e) => setQqToBili("includeOwner", e.target.checked) })),
            h(Row, { label: "使用群昵称", hint: "关掉 = 只写「群友」；开 = 用群名片（不带 QQ 号）" },
              h("input", { className: "qbw-switch", type: "checkbox", checked: qqToBili.useNicknames !== false, onChange: (e) => setQqToBili("useNicknames", e.target.checked) })),
            h(Row, { label: "只同步这些群", hint: "逗号分隔群号；留空 = 跟随 allow.groups", },
              h(IdListEditor, {
                value: qqToBili.includeGroups ?? [],
                placeholder: "群号，逗号分隔：123456789，987654321",
                emptyHint: "留空 = 跟随 allow.groups",
                onChange: (list) => setQqToBili("includeGroups", list),
              }))),
          h("div", { className: "qbw-cols" },
            h("div", null,
              h("div", { className: "qbw-group" }, "QQ → B站 预览 ", h("small", null, status.qqToBili?.path ?? "")),
              h("div", { className: "qbw-scroll" }, h("pre", null, data?.qqPreview?.text || "（还没有生成；开启同步后点「立即同步」）"))),
            h("div", null,
              h("div", { className: "qbw-group" }, "B站 → QQ 简报预览 ", h("small", null, status.biliToQq?.path ?? "")),
              h("div", { className: "qbw-scroll" }, h("pre", null, data?.biliPreview || "（还没有生成；点「立即刷新」）")))),
          h(Section, { title: "同步审计（只记数量，不记内容）", note: `${data?.audit?.length ?? 0} 条`, collapsible: false },
            (data?.audit ?? []).slice().reverse().map((item, i) => h("div", { className: "qbw-item", key: i },
              h("div", null,
                h("div", { className: "qbw-label" }, `${item.direction ?? "?"} ${item.ok === false ? "失败" : "成功"}`),
                h("div", { className: "qbw-hint" }, `扫描 ${item.scanned ?? 0} · 保留 ${item.kept ?? 0} · 丢弃 ${item.dropped ?? 0} · 脱敏 ${item.redactions ?? 0} 处 · ${fmtTime(item.at)}`)))))),
        err ? h("div", { className: "qbw-err" }, err) : null);
    }
