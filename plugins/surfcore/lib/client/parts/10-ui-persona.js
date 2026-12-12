    // ── 人格卡编辑器（嵌在「角色」页里，不再单开「人设」标签）──────────────
    // 用户反馈「人设 / 角色」两个栏目重复：角色包和人格卡本来就是同一件事的两面。
    // 现在只有一个「角色」页：上面切角色，下面直接编辑当前角色的人格卡。
    function PersonaEditor({ busy, setBusy, toast, unified, setUnified }) {
      const [data, setData] = useState(null);
      const [tab, setTab] = useState("core");
      const [scene, setScene] = useState("qq-group");
      const [draft, setDraft] = useState({ core: "", daily: "", scenes: {} });
      const [err, setErr] = useState("");
      const sceneLabels = data?.sceneLabels ?? { "qq-group": "QQ 群聊", "qq-private": "QQ 私聊", bili: "B站", pet: "桌宠" };
      const load = useCallback(async () => {
        try {
          const r = await api("/persona");
          const layers = r.layers ?? {};
          setData(r);
          setDraft({
            core: layers.core?.text ?? r.text ?? "",
            daily: layers.daily?.text ?? "",
            scenes: layers.scenes ?? {},
          });
          setErr("");
        } catch (e) { setErr(e.message); }
      }, []);
      useEffect(() => { load(); }, [load]);
      const current = tab === "core" ? draft.core : tab === "daily" ? draft.daily : (draft.scenes?.[scene]?.text ?? "");
      const currentPath = tab === "core" ? data?.layers?.core?.path : tab === "daily" ? data?.layers?.daily?.path : data?.layers?.scenes?.[scene]?.path;
      const setCurrent = (value) => {
        setDraft((d) => {
          if (tab === "core") return { ...d, core: value };
          if (tab === "daily") return { ...d, daily: value };
          return { ...d, scenes: { ...d.scenes, [scene]: { ...(d.scenes?.[scene] ?? {}), text: value } } };
        });
      };
      const save = async () => {
        setBusy("persona-save");
        try {
          const body = { layer: tab === "scene" ? "scene" : tab, scene: tab === "scene" ? scene : "", text: current };
          const r = await api("/persona", { method: "POST", body });
          toast(`✓ 已保存${tab === "core" ? "人格核心" : tab === "daily" ? "人格日常" : `场景：${sceneLabels[scene] || scene}`}（${r.chars} 字）`);
          await load();
        } catch (e) { toast(`✗ ${e.message}${e.hint ? `；${e.hint}` : ""}`); } finally { setBusy(""); }
      };
      const restore = async (name) => {
        setBusy("persona-restore");
        try { await api("/persona", { method: "POST", body: { action: "restore", name } }); toast("✓ 已从备份恢复"); await load(); }
        catch (e) { toast(`✗ ${e.message}${e.hint ? `；${e.hint}` : ""}`); } finally { setBusy(""); }
      };
      const layerLabel = tab === "core" ? "人格核心" : tab === "daily" ? "人格日常" : `场景人格：${sceneLabels[scene] || scene}`;
      return h("div", null,
        h("div", { className: "qbw-infobox", style: { borderColor: "#d68910", background: "rgba(214,137,16,.10)" } },
          h("div", { style: { fontWeight: 700, marginBottom: "4px" } }, "人格卡已分层（本次改动）"),
          "现在的人格卡拆成三层，全部由你手动编辑，系统不会自动改写：",
          h("ul", { style: { margin: "4px 0 2px 18px", padding: 0 } },
            h("li", null, h("b", null, "人格核心"), "：身份、价值观、说话方式、底线；每次必注入，放最前。"),
            h("li", null, h("b", null, "场景人格"), "：QQ 群聊、QQ 私聊、B站、桌宠分别选择；只注入当前会话的场景。"),
            h("li", null, h("b", null, "人格日常"), "：近期状态、习惯、心情；放最后，超预算先裁它。")),
          h("div", { className: "qbw-hint", style: { marginTop: "3px" } },
            "QQ 群聊/私聊按会话自动选场景；B站/桌宠各用各的。没有填写的层不会注入。保存后下一条 QQ 消息/下一次 B站/桌宠对话生效。")),
        h("div", { className: "qbw-actions", style: { marginTop: "8px" } },
          h(Btn, { kind: tab === "core" ? undefined : "qbw-btn2", onClick: () => setTab("core"), disabled: !!busy }, "人格核心"),
          h(Btn, { kind: tab === "daily" ? undefined : "qbw-btn2", onClick: () => setTab("daily"), disabled: !!busy }, "人格日常"),
          h(Btn, { kind: tab === "scene" ? undefined : "qbw-btn2", onClick: () => setTab("scene"), disabled: !!busy }, "场景人格")),
        tab === "scene" ? h("div", { className: "qbw-actions", style: { marginTop: "2px", paddingTop: "2px" } },
          ...Object.entries(sceneLabels).map(([id, label]) => h(Btn, {
            key: id, kind: scene === id ? undefined : "qbw-btn3", onClick: () => setScene(id), disabled: !!busy,
          }, label))) : null,
        h("div", { className: "qbw-group", style: { marginTop: "8px" } },
          layerLabel,
          currentPath ? h("small", null, ` · ${currentPath} · ${current.length} 字`) : null),
        err ? h("div", { className: "qbw-err" }, err) : null,
        h("textarea", {
          className: "qbw-textarea card", value: current, onChange: (e) => setCurrent(e.target.value), spellCheck: false,
          placeholder: tab === "core" ? "# 角色卡：名字\n\n你是谁、说话方式、价值观、底线…" : tab === "daily" ? "近期状态、习惯、心情、关系温度…（可留空）" : "这个场景下额外的行为方式、称呼、禁忌…（可留空）",
        }),
        h("div", { className: "qbw-actions" },
          h(Btn, { onClick: save, disabled: !!busy }, busy === "persona-save" ? "保存中…" : "保存当前层"),
          h(Btn, { kind: "qbw-btn2", onClick: load, disabled: !!busy }, "重新读取"),
          h("span", { className: "qbw-hint" }, "只保存当前选中的层；其它层不动。")),
        data?.path ? h(Row, {
          label: "旧人格卡文件（仅兼容）",
          hint: "角色系统启用时以角色包内的 persona.md 为准；这一栏只给没有角色的旧布局用。",
        }, h("input", {
          className: "qbw-input wide",
          value: unified?.persona?.file ?? "",
          onChange: (e) => setUnified(["persona", "file"], e.target.value),
          placeholder: "roles/你的角色.md",
        })) : null,
        data?.backups?.length ? h(Section, { title: "人格卡历史备份", note: `${data.backups.length} 份` },
          data.backups.slice(0, 12).map((b) => h("div", { key: b.name, className: "qbw-item" },
            h("div", null, h("div", { className: "qbw-label" }, b.name), h("div", { className: "qbw-hint" }, `${fmtBytes(b.bytes)} · ${fmtTime(new Date(b.mtime).toISOString())}`)),
            h(Btn, { kind: "qbw-btn2", onClick: () => restore(b.name), disabled: !!busy }, "恢复")))) : null);
    }

    // ── 记忆卡（角色的长期记忆）────────────────────────────────────────────
    // 和下面「双向脱敏同步」分开：那边是 QQ⇄B站 搬运，这边是她自己的记忆 +
    // 清晰度 / 遗忘 / 容量规则。容量 80/90/100% 时主界面还会弹窗提醒。
    function MemoryCardPanel({ data, reload, busy, setBusy, toast, unified, setUnified, onChanged, view = "all" }) {
      const [manual, setManual] = useState({ open: false, text: "", importance: 70, scope: "qq" });
      const [selected, setSelected] = useState([]);
      const [mergeTitle, setMergeTitle] = useState("");
      const [mergePinned, setMergePinned] = useState(true);
      if (!data) return h("div", { className: "qbw-card" }, h("div", { className: "qbw-hint" }, "记忆卡读取中…"));
      const status = data.status ?? {};
      // 关键：表单必须绑到**可编辑的 unified.memoryCard**，不能绑服务端快照 data.config。
      // 旧写法导致输入一个字符后 React 又用旧快照值覆盖 → 输入框看起来完全没反应。
      const config = {
        ...(data.config ?? {}),
        ...(unified?.memoryCard ?? {}),
        injectMaxChars: {
          ...(data.config?.injectMaxChars ?? {}),
          ...(unified?.memoryCard?.injectMaxChars ?? {}),
        },
      };
      const level = Math.max(Number(status.level) || 0, Number(status.alertLevel) || 0);
      const percent = Math.max(0, Math.min(100, Number(status.percent) || 0));
      const meterClass = "qbw-meter" + (level >= 2 ? " bad" : level >= 1 ? " warn" : "");
      const needsAttention = level > 0 && level > (Number(status.acknowledgedLevel) || 0);
      const selectedRecords = (data.records ?? []).filter((record) => selected.includes(record.id));
      const selectedHasNonOwner = selectedRecords.some((record) => !record.tags?.includes('owner'));
      const act = async (action, extra = {}) => {
        setBusy(`mc-${action}`);
        try {
          const r = await api("/memory-card", { method: "POST", body: { action, ...extra } });
          toast(action === "maintain" ? `✓ 已整理：新增 QQ ${r.addedQq ?? 0} / 桌宠 ${r.addedPet ?? 0} / B站 ${r.addedBili ?? 0} / 全量归档 ${r.addedFull ?? 0} 条`
            : action === "compact" ? `✓ 已压缩（降级 ${r.steps ?? 0} 档）`
              : action === "merge-memories" ? `✓ 已合并 ${r.merged ?? 0} 条为一个事件`
                : action === "set-first-meet" ? `✓ 已设为初次相遇（${r.merged ?? 1} 条）`
                  : (item.staged ? "✓ 已下载，退出 DSH 后自动应用" : "✓ 已更新"));
          await reload();
          onChanged?.();
        } catch (e) { toast(`✗ ${e.message}`); } finally { setBusy(""); }
      };
      const pin = (record) => act("pin", { id: record.id, pinned: !record.pinned });
      const forget = (record) => {
        if (!confirm(`确定忘掉「${record.title || record.text.slice(0, 20)}」？这是不可逆的（会先备份整张卡）。`)) return;
        act("forget", { id: record.id });
      };
      const toggleSelect = (id) => setSelected((list) => list.includes(id) ? list.filter((item) => item !== id) : [...list, id]);
      const setFirstMeet = async () => {
        if (!selected.length) { toast("✗ 先勾选至少一条和主人的互动"); return; }
        const msg = selected.length > 1
          ? `把选中的 ${selected.length} 条合并成一个「和主人的初次相遇」事件？原记录会从衰减卡移除，但全量卡已保留。`
          : "把这条设为和主人的初次相遇？";
        if (!confirm(msg)) return;
        await act("set-first-meet", { ids: selected });
        setSelected([]);
      };
      const clearFirstMeet = async () => {
        if (!confirm("取消手动指定的初次相遇，恢复为“最早一条主人互动”？")) return;
        await act("clear-first-meet");
        setSelected([]);
      };
      const mergeSelected = async () => {
        if (selected.length < 2) { toast("✗ 至少选 2 条记忆才能合并成事件"); return; }
        if (selectedRecords.some((record) => record.firstMet)) {
          toast("✗ 初次相遇记录不能合并；请先「恢复自动」");
          return;
        }
        const msg = `把选中的 ${selected.length} 条记忆合并成一个事件${mergePinned ? "（合并后置顶）" : ""}？原记录会从衰减卡移除，但全量卡已保留。`;
        if (!confirm(msg)) return;
        await act("merge-memories", { ids: selected, title: mergeTitle.trim(), pinned: mergePinned });
        setSelected([]);
        setMergeTitle("");
      };
      const setConfig = (key, value) => setUnified(["memoryCard", key], value);
      const setInject = (key, value) => setUnified(["memoryCard", "injectMaxChars", key], value);
      const addManual = async () => {
        if (!manual.text.trim()) { toast("✗ 先写点内容"); return; }
        await act("add", { text: manual.text.trim(), importance: Number(manual.importance) || 70, scope: manual.scope });
        setManual({ open: false, text: "", importance: 70, scope: "qq" });
      };
      const fmtDate = (iso) => { try { return new Date(iso).toLocaleDateString("sv-SE"); } catch { return ""; } };
      const clarityLabel = { vivid: "清晰", clear: "清楚", fuzzy: "模糊", trace: "只剩印象", forgotten: "已遗忘" };
      const platformLabel = { qq: "QQ", bili: "B站", shared: "共享" };
      const summary = h("div", null,
        h("div", { className: "qbw-infobox" },
          h("b", null, "当前提示词加载："),
          status.loadedLabel || "衰减记忆卡（日常加载）",
          "。全量记忆卡（所有记忆保持清晰、永不遗忘）只存档，不会自动注入；在下方「全量记忆卡」里查看 / 搜索。",
          h("div", { className: "qbw-hint", style: { marginTop: "4px" } },
            `QQ 注入文件：${status.paths?.promptQq ?? "—"} · B站 注入文件：${status.paths?.promptBili ?? "—"}`)),
        h("div", { className: "qbw-card", style: { borderColor: level >= 2 ? "rgba(229,72,77,.45)" : level >= 1 ? "rgba(255,176,32,.45)" : undefined } },
          h("div", { className: "qbw-meter-head" },
            h("div", null, h("b", null, "记忆卡"), h("span", { className: "qbw-hint" }, "长期记忆 · 角色卡管“她是谁”，这张卡管“她记得什么”")),
            h("div", null, h("span", { className: "qbw-chip " + (level >= 2 ? "bad" : level >= 1 ? "warn" : "on") }, status.levelLabel ?? "正常"))),
          h("div", { className: "qbw-meter-head", style: { marginTop: "6px" } },
            h("span", null, `${status.chars ?? 0} / ${status.unlimited ? `警告值 ${status.warnChars ?? 0}` : `${status.maxChars ?? 0}`} 字（${status.percent ?? 0}%）`),
            h("span", { className: "qbw-hint" }, `清晰 ${status.counts?.vivid ?? 0} · 清楚 ${status.counts?.clear ?? 0} · 模糊 ${status.counts?.fuzzy ?? 0} · 印象 ${status.counts?.trace ?? 0} · 锚点 ${status.counts?.anchors ?? 0} · 最初 ${status.counts?.initial ?? 0}`)),
          h("div", { className: meterClass }, h("i", { style: { width: `${percent}%` } })),
          needsAttention ? h("div", { className: "qbw-warnbox" },
            h("b", null, status.unlimited ? `记忆卡到警告值的 ${status.percent}% 了。` : `容量到 ${status.percent}% 了。`),
            status.unlimited
              ? "已设为不限制字数，不会自动压缩或删除；建议手动整理，或把上限/警告值调低。"
              : "建议压缩：会先把最不重要的旧记忆模糊化，置顶的、和主人相关的重要记忆不会动。",
            !status.unlimited && level >= 3 ? "（已满 100%，新记忆会自动压缩，但仍建议检查。）" : "") : null,
          h("div", { className: "qbw-hint" },
            `最近整理：${fmtTime(status.lastMaintenanceAt)} · 上次每日遗忘：${status.lastDecayDate || "还没跑"} · 注入预算 QQ ${config.injectMaxChars?.qq ?? 0} / B站 ${config.injectMaxChars?.bili ?? 0} 字`),
          h("div", { className: "qbw-search", style: { marginTop: "8px" } },
            h("span", { className: "qbw-label" }, "衰减卡字数上限"),
            h("input", {
              className: "qbw-input", type: "number", min: 0, step: 1000,
              value: config.maxChars ?? 0,
              placeholder: "0 = 不限制",
              onChange: (e) => setConfig("maxChars", e.target.value === "" ? "" : Number(e.target.value)),
              style: { minWidth: "130px" },
            }),
            h("span", { className: "qbw-hint" }, "0 = 无上限；正数 = 软上限（达到后只告警/可手动压缩，不自动删）")),
          h("div", { className: "qbw-search", style: { marginTop: "6px" } },
            h("span", { className: "qbw-label" }, "容量警告字数"),
            h("input", {
              className: "qbw-input", type: "number", min: 0, step: 1000,
              value: config.warnChars ?? 60000,
              placeholder: "0 = 不警告",
              onChange: (e) => setConfig("warnChars", e.target.value === "" ? "" : Number(e.target.value)),
              style: { minWidth: "130px" },
            }),
            h("span", { className: "qbw-hint" }, "无上限时：到 80/90/100% 只告警；默认 60000 字，0 = 关闭告警")),
          h("div", { className: "qbw-actions" },
            h(Btn, { onClick: () => act("maintain"), disabled: !!busy }, busy === "mc-maintain" ? "整理中…" : "立即整理"),
            h(Btn, { kind: "qbw-btn2", onClick: () => act("compact", { targetRatio: 0.8 }), disabled: !!busy }, busy === "mc-compact" ? "压缩中…" : "压缩到 80%"),
            h(Btn, { kind: "qbw-btn2", onClick: () => setManual((m) => ({ ...m, open: !m.open })), disabled: !!busy }, manual.open ? "收起手动记忆" : "手动记一条"),
            needsAttention ? h(Btn, { kind: "qbw-btn2", onClick: () => act("ack", { level }), disabled: !!busy }, "确认提醒") : null)),
        manual.open ? h("div", { className: "qbw-card" },
          h("h4", null, "手动记一条"),
          h("div", { className: "qbw-hint" }, "自动记忆之外，你（管理员）可以直接写一条；scope=QQ 的不会进 B站 提示词。"),
          h("textarea", { className: "qbw-textarea", style: { marginTop: "8px" }, value: manual.text, onChange: (e) => setManual((m) => ({ ...m, text: e.target.value })), placeholder: "例：2026-10-22 主人说周末带我去看海。" }),
          h("div", { className: "qbw-actions" },
            h("label", { className: "qbw-hint" }, "重要度 ",
              h("input", { className: "qbw-input", type: "number", min: 1, max: 100, value: manual.importance, onChange: (e) => setManual((m) => ({ ...m, importance: Number(e.target.value) })), style: { width: "90px", minWidth: "90px" } })),
            h("select", { className: "qbw-select", value: manual.scope, onChange: (e) => setManual((m) => ({ ...m, scope: e.target.value })) },
              h("option", { value: "qq" }, "QQ（不进 B站）"),
              h("option", { value: "bili" }, "B站（公开经历）"),
              h("option", { value: "shared" }, "共享（两边都可见）")),
            h(Btn, { onClick: addManual, disabled: !!busy }, "记下"))) : null);
      const details = h("div", null,
        h(Section, { title: "记忆卡规则", note: "容量 / 遗忘 / 注入边界", collapsible: false },
          h(Row, { label: "启用记忆卡", hint: "关掉 = QQ / B站 都不再注入记忆（已存的文件不删）" },
            h("input", { className: "qbw-switch", type: "checkbox", checked: config.enabled !== false, onChange: (e) => setConfig("enabled", e.target.checked) })),
          h(Row, { label: "全量卡上限（GB）", hint: "默认 10GB；填 0 = 不限制。全量卡只存档、不参与提示词，超过只告警、绝不自动删除" },
            h("input", {
              className: "qbw-input", type: "number", min: 0, max: 100, step: 0.5,
              value: config.fullMaxBytes === 0 ? 0 : Math.round((Number(config.fullMaxBytes ?? 10 * 1024 ** 3) / 1024 ** 3) * 10) / 10,
              onChange: (e) => {
                const gb = Number(e.target.value);
                setConfig("fullMaxBytes", Number.isFinite(gb) && gb > 0 ? Math.round(gb * 1024 ** 3) : 0);
              },
            })),
          h(Row, { label: "QQ 注入上限（字）", hint: "每条 QQ 提示词最多带这么多记忆；完整卡仍可在控制台看" },
            h("input", { className: "qbw-input", type: "number", min: 400, max: 8000, value: config.injectMaxChars?.qq ?? 2200, onChange: (e) => setInject("qq", Number(e.target.value)) })),
          h(Row, { label: "B站 注入上限（字）", hint: "B站每次醒来注入的记忆预算" },
            h("input", { className: "qbw-input", type: "number", min: 400, max: 8000, value: config.injectMaxChars?.bili ?? 2000, onChange: (e) => setInject("bili", Number(e.target.value)) })),
          h(Row, { label: "最近 N 天保持清楚", hint: "这段时间内的事至少是「清楚」" },
            h("input", { className: "qbw-input", type: "number", min: 1, max: 60, value: config.recentDays ?? 7, onChange: (e) => setConfig("recentDays", Number(e.target.value)) })),
          h(Row, { label: "多少天后开始模糊", hint: "新记忆的保护期；到期后每天降一档" },
            h("input", { className: "qbw-input", type: "number", min: 0, max: 60, value: config.fuzzyAfterDays ?? 7, onChange: (e) => setConfig("fuzzyAfterDays", Number(e.target.value)) })),
          h(Row, { label: "多少天后可以遗忘", hint: "只对「不重要且非主人」的记忆生效" },
            h("input", { className: "qbw-input", type: "number", min: 7, max: 365, value: config.forgetAfterDays ?? 60, onChange: (e) => setConfig("forgetAfterDays", Number(e.target.value)) })),
          h(Row, { label: "每日整理时间（点）", hint: "到点后第一次 tick 执行；本地时间" },
            h("input", { className: "qbw-input", type: "number", min: 0, max: 23, value: config.dailyHour ?? 4, onChange: (e) => setConfig("dailyHour", Number(e.target.value)) })),
          h(Row, { label: "满 100% 自动压缩", hint: "仅正数上限时生效：自动把不重要的旧记忆压到 90%，并保留告警；0=无上限时不会自动压缩" },
            h("input", { className: "qbw-switch", type: "checkbox", checked: config.autoCompact !== false, onChange: (e) => setConfig("autoCompact", e.target.checked) })),
          h(Row, { label: "容量告警提醒我", hint: "80/90/100% 时私聊 ownerQQ，并在设置页弹窗提醒压缩记忆卡；同一档 12 小时只发一次。关掉则两处都不提醒" },
            h("input", { className: "qbw-switch", type: "checkbox", checked: config.notifyOwner !== false, onChange: (e) => setConfig("notifyOwner", e.target.checked) })),
          h(Row, { label: "B站 提示词带 QQ 记忆", hint: "默认关：QQ 的私事不跨平台（隐私红线）" },
            h("input", { className: "qbw-switch", type: "checkbox", checked: config.includeQqInBili === true, onChange: (e) => setConfig("includeQqInBili", e.target.checked) }))),
        h(Section, { title: "最近记忆", note: `${data.records?.length ?? 0} 条（按重要度）`, collapsible: false },
          h("div", { className: "qbw-infobox" },
            h("b", null, "初次相遇："),
            data.firstMet?.source === "manual" ? "手动指定" : "自动（最早一条主人互动）",
            data.firstMet?.at ? ` · ${fmtDate(data.firstMet.at)}` : "",
            data.firstMet?.mergedCount > 1 ? ` · 由 ${data.firstMet.mergedCount} 条合并` : "",
            h("div", { className: "qbw-hint", style: { marginTop: "4px" } },
              data.firstMet?.preview || "（还没有主人互动；有了以后会自动把最早一条标为初次相遇）")),
          h("div", { className: "qbw-search" },
            h("span", { className: "qbw-label" }, "多选操作"),
            h("span", { className: "qbw-hint" }, `已选 ${selected.length} 条${selectedHasNonOwner ? "（含非主人记忆）" : ""}；多选会合并为一个事件；初次相遇只能选主人的互动`),
            h(Btn, { onClick: setFirstMeet, disabled: !!busy || !selected.length || selectedHasNonOwner }, "设为初次相遇"),
            h(Btn, { onClick: mergeSelected, disabled: !!busy || selected.length < 2 }, "合并为一个事件"),
            data.firstMet?.source === "manual" ? h(Btn, { kind: "qbw-btn2", onClick: clearFirstMeet, disabled: !!busy }, "恢复自动") : null),
          h("div", { className: "qbw-search" },
            h("input", {
              className: "qbw-input", placeholder: "合并后的事件标题（可选；默认取第一条的标题）",
              value: mergeTitle, onChange: (e) => setMergeTitle(e.target.value),
              style: { flex: 1, minWidth: "240px" },
            }),
            h("label", { className: "qbw-hint", style: { display: "inline-flex", alignItems: "center", gap: "5px" } },
              h("input", { type: "checkbox", checked: mergePinned, onChange: (e) => setMergePinned(e.target.checked) }),
              "合并后置顶"),
            h("span", { className: "qbw-hint" }, "合并会移除原记录（全量卡已保留），只留一个事件；可稍后取消置顶")),
          h("div", { className: "qbw-hint", style: { marginBottom: "6px" } },
            `「最初」是独立判定：只算和主人的互动，从首次互动起 30 天窗口；前 10 天最容易被标为最初，之后逐渐降低。当前标记 ${status.counts?.initial ?? 0} 条。`),
          (data.records ?? []).slice(0, 30).map((record) => h("div", { key: record.id, className: "qbw-rec" },
            h("div", null,
              h("div", { className: "qbw-rec-title" },
                h("input", {
                  type: "checkbox", checked: selected.includes(record.id),
                  onChange: () => toggleSelect(record.id),
                  title: "选中后可合并为一个事件；初次相遇只能选主人的互动",
                  style: { verticalAlign: "middle", marginRight: "6px" },
                }),
                h("span", { className: "qbw-chip " + (record.clarity === "vivid" ? "on" : record.clarity === "fuzzy" ? "warn" : record.clarity === "trace" ? "bad" : "") }, clarityLabel[record.clarity] ?? record.clarity),
                h("span", { className: "qbw-chip" }, platformLabel[record.platform] ?? record.platform),
                record.tags?.includes("merged") ? h("span", { className: "qbw-chip on" }, "合并事件") : null,
                record.isSelf ? h("span", { className: "qbw-chip" }, "她自己说的") : null,
                record.isInitial ? h("span", { className: "qbw-chip on" }, record.firstMet ? "初次相遇" : `最初 ${record.initialTier ?? ""}`) : null,
                ` 重要 ${record.importance}`,
                record.pinned ? h("span", { className: "qbw-chip on" }, "置顶") : null),
              h("div", { className: "qbw-rec-text" }, `${fmtDate(record.date)} · ${record.title || ""}`),
              h("div", { className: "qbw-rec-text" }, record.text),
              record.botReply ? h("div", { className: "qbw-rec-text" }, `她回：${record.botReply}`) : null),
            h("div", { className: "qbw-rec-actions" },
              h(Btn, { kind: "qbw-btn2", onClick: () => pin(record), disabled: !!busy }, record.pinned ? "取消置顶" : "置顶"),
              h(Btn, { kind: "qbw-btn2", onClick: () => forget(record), disabled: !!busy || record.pinned }, "忘记"))))),
        h("div", { className: "qbw-cols" },
          h("div", null,
            h("div", { className: "qbw-group" }, "QQ 注入预览 ", h("small", null, `${status.promptChars?.qq ?? 0} 字`)),
            h("div", { className: "qbw-scroll" }, h("pre", null, data.promptQq || "（还没有记忆；点「立即整理」）"))),
          h("div", null,
            h("div", { className: "qbw-group" }, "B站 注入预览 ", h("small", null, `${status.promptChars?.bili ?? 0} 字`)),
            h("div", { className: "qbw-scroll" }, h("pre", null, data.promptBili || "（还没有 B站 记忆）")))),
        h(Section, { title: "完整记忆卡（memory-card.md）", note: `${data.markdown?.length ?? 0} 字`, collapsible: false },
          h("div", { className: "qbw-scroll" }, h("pre", null, data.markdown || "（空）"))),
        (data.backups ?? []).length ? h(Section, { title: "记忆卡备份", note: `${data.backups.length} 份`, collapsible: false },
          data.backups.slice(0, 12).map((b) => h("div", { key: b.name, className: "qbw-item" },
            h("div", null, h("div", { className: "qbw-label" }, b.name), h("div", { className: "qbw-hint" }, `${fmtBytes(b.bytes)} · ${fmtTime(new Date(b.mtime).toISOString())}`)),
            h(Btn, { kind: "qbw-btn2", onClick: async () => { if (!confirm(`用 ${b.name} 覆盖当前记忆卡？会先备份当前卡。`)) return; await act("restore", { name: b.name }); }, disabled: !!busy }, "恢复")))) : null);
      if (view === "details") return details;
      if (view === "summary") return summary;
      return h("div", null, summary, details);
    }

    // ── 全量记忆卡（只存档，不参与日常提示词）──────────────────────────────
    function FullMemoryCardPanel({ reloadKey = 0, busy, toast }) {
      const [data, setData] = useState(null);
      const [q, setQ] = useState("");
      const [err, setErr] = useState("");
      const [loading, setLoading] = useState(false);
      const load = useCallback(async (query = "") => {
        setLoading(true);
        try {
          const r = await api(`/memory-card/full?q=${encodeURIComponent(query)}&limit=40`);
          setData(r);
          setErr("");
        } catch (e) { setErr(e.message); } finally { setLoading(false); }
      }, []);
      useEffect(() => { load(q); }, [load, reloadKey]);
      const status = data?.status ?? {};
      const fmtDate = (iso) => { try { return new Date(iso).toLocaleDateString("sv-SE"); } catch { return ""; } };
      const platformLabel = { qq: "QQ", bili: "B站", shared: "共享" };
      const search = async () => { await load(q); };
      return h("div", { className: "qbw-card" },
        h("div", { className: "qbw-meter-head" },
          h("div", null,
            h("b", null, "全量记忆卡（只存档）"),
            h("span", { className: "qbw-hint" }, "所有记忆永久清晰、不模糊、不遗忘；不参与日常提示词")),
          h("div", null, h("span", { className: "qbw-chip" }, "未加载到提示词"))),
        h("div", { className: "qbw-warnbox" },
          h("b", null, "当前提示词加载的是上面的衰减记忆卡。"),
          " 这张全量卡只用于「以后回查/召回」：日常 QQ / B站 不会自动带它；需要某段记忆时，用下面的搜索找到原文。"),
        h("div", { className: "qbw-meter-head", style: { marginTop: "6px" } },
          h("span", null, `${status.records ?? 0} 条 · ${fmtBytes(status.bytes ?? 0)} / ${status.unlimited ? "不限制" : fmtBytes(status.maxBytes ?? 0)}（${status.percent ?? 0}%）`),
          h("span", { className: "qbw-hint" },
            `更新 ${fmtTime(status.updatedAt)} · 最近归档 ${fmtTime(status.lastArchiveAt)}`)),
        status.level >= 1 ? h("div", { className: "qbw-warnbox" },
          `全量卡已达到软上限的 ${status.percent}%。它不会自动删除或压缩；建议导出 / 备份，或把更早的档案移到外部存储。`) : null,
        data?.corrupt ? h("div", { className: "qbw-dangerbox" }, "全量卡文件损坏过，已自动备份原始文件并新建空卡；请到备份目录检查。") : null,
        h("div", { className: "qbw-search" },
          h("input", {
            className: "qbw-input", placeholder: "按关键词搜索全量记忆（例如：第一次、难过、B站、某个群友）",
            value: q, onChange: (e) => setQ(e.target.value),
            onKeyDown: (e) => { if (e.key === "Enter") search(); },
          }),
          h(Btn, { onClick: search, disabled: loading || !!busy }, loading ? "搜索中…" : "搜索"),
          h(Btn, { kind: "qbw-btn2", onClick: () => { setQ(""); load(""); }, disabled: loading || !!busy }, "显示最近")),
        err ? h("div", { className: "qbw-err" }, err) : null,
        h("div", { className: "qbw-group" }, data?.query ? `搜索结果（${data.records?.length ?? 0} 条）` : "最近归档（40 条）",
          h("small", null, data?.query ? `关键词：${data.query}` : "按时间倒序")),
        (data?.records ?? []).length ? (data.records.map((record) => h("div", { key: record.id, className: "qbw-rec" },
          h("div", null,
            h("div", { className: "qbw-rec-title" },
              h("span", { className: "qbw-chip on" }, "清晰"),
              h("span", { className: "qbw-chip" }, platformLabel[record.platform] ?? record.platform),
              record.isSelf ? h("span", { className: "qbw-chip" }, "她自己说的") : null,
              ` 重要 ${record.importance}`,
              record.matchScore ? h("span", { className: "qbw-chip warn" }, `匹配 ${record.matchScore}`) : null),
            h("div", { className: "qbw-rec-text" }, `${fmtDate(record.date)} · ${record.title || ""}`),
            h("div", { className: "qbw-rec-text" }, record.text),
            record.botReply ? h("div", { className: "qbw-rec-text" }, `她回：${record.botReply}`) : null),
          h("div", { className: "qbw-rec-actions" },
            h("span", { className: "qbw-hint" }, record.archivedAt ? `归档 ${fmtDate(record.archivedAt)}` : ""))))) : h("div", { className: "qbw-hint" }, "（没有匹配的全量记忆）"),
        h(Section, { title: "全量卡原文（memory-card-full.md）", note: `${data?.markdownChars ?? 0} 字`, defaultOpen: false },
          h("div", { className: "qbw-scroll" }, h("pre", null, data?.markdownPreview || "（还没有归档）"))),
        h("div", { className: "qbw-hint" }, `文件：${data?.paths?.markdown ?? ""} · 这张卡没有 prompt 注入文件，所以不会被自动加载。`));
    }

    // ── 记忆 ────────────────────────────────────────────────────────────────
