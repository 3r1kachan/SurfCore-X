    // ── 角色人格（角色包 + 人格卡 + 记忆卡 + 存档）──────────────────────────
    // 数据层在 src/character-persona.js：每个角色一个目录包，切换时整套人格/记忆/行为账本
    // 一起换；这里只做管理界面，不直接改 memory-card.json。
    function CharactersTab({ overview, busy, setBusy, toast, reload, goTab, unified, setUnified }) {
      const [data, setData] = useState(null);
      const [err, setErr] = useState("");
      const [name, setName] = useState("");
      const [personaText, setPersonaText] = useState("");
      const [memoryText, setMemoryText] = useState("");
      const [fullText, setFullText] = useState("");
      const [showCreate, setShowCreate] = useState(false);
      const load = useCallback(async () => {
        try {
          const r = await api("/characters");
          setData(r);
          setErr("");
        } catch (e) { setErr(`读取角色失败：${e.message}`); }
      }, []);
      useEffect(() => { void load(); }, [load]);
      const act = async (action, extra = {}, okText = "✓ 已完成") => {
        setBusy(`character-${action}`);
        try {
          const r = await api("/characters", { method: "POST", body: { action, ...extra } });
          if (r.ok === false) throw new Error(r.error ?? "失败");
          toast(okText);
          await load();
          if (action === "load" || action === "restore" || action === "create") await reload?.();
          await new Promise((resolve) => setTimeout(resolve, 300));
          return r;
        } catch (e) { toast(`✗ ${e.message}`); return null; } finally { setBusy(""); }
      };
      const current = data?.current ?? null;
      const characters = data?.characters ?? [];
      const snapshots = data?.snapshots ?? [];
      const percent = Number(overview?.memoryCard?.percent ?? 0);
      return h("div", null,
        h("div", { className: "qbw-admin" },
          h("div", { className: "qbw-admin-head" },
            h("div", null,
              h("div", { className: "qbw-admin-title" },
                "角色人格",
                current ? h("span", { className: "qbw-badge ok" }, current.name) : h("span", { className: "qbw-badge warn" }, "还没有角色")),
              h("div", { className: "qbw-hint" },
                "一个角色 = 一份人格卡 + 一张衰减记忆卡 + 全量记忆卡 + B站 行为账本。加载别的角色会先把当前角色存档；切换时人格、记忆、当天额度/动态/看过的视频全都按角色隔离。人格卡就在本页下面直接编辑。"))),
          h("div", { className: "qbw-admin-grid" },
            h("div", { className: "qbw-admin-field" },
              h("span", null, "当前角色"),
              h("div", { className: "qbw-input", style: { display: "flex", alignItems: "center" } }, current ? `${current.name}（epoch ${current.epoch}）` : "（未加载）")),
            h("div", { className: "qbw-admin-field" },
              h("span", null, "记忆卡"),
              h("div", { className: "qbw-input", style: { display: "flex", alignItems: "center" } }, `${percent}% · ${snapshots.length} 个存档`))),
          h("div", { className: "qbw-admin-foot" },
            current ? h(Btn, { kind: "qbw-btn2", onClick: () => act("snapshot", { id: current.id, label: "手动" }, "✓ 已存一份"), disabled: !!busy }, "立即存档") : null,
            current ? h(Btn, { kind: "qbw-btn2", onClick: () => act("auto-snapshot", { id: current.id }, "✓ 自动存档已更新"), disabled: !!busy }, "更新自动存档") : null,
            current ? h(Btn, { kind: "qbw-btn2", onClick: () => goTab?.("memory") }, "管理记忆卡") : null,
            h(Btn, { onClick: () => setShowCreate((v) => !v) }, showCreate ? "收起新建" : "新建角色"))),
        err ? h("div", { className: "qbw-err" }, err) : null,
        h(PersonaEditor, { busy, setBusy, toast, unified, setUnified }),
        showCreate ? h("div", { className: "qbw-card", style: { marginTop: "10px" } },
          h("h4", null, "新建角色"),
          h("div", { className: "qbw-hint" }, "可以只填名字（空人格卡/空记忆卡），也可以把你自己预设的人格卡、记忆卡 JSON 一起导入。"),
          h("div", { className: "qbw-row" }, h("span", { className: "qbw-label" }, "角色名"), h("input", { className: "qbw-input", value: name, placeholder: "例如 小咪", onChange: (e) => setName(e.target.value) })),
          h("div", { className: "qbw-hint", style: { marginTop: "8px" } }, "人格卡（Markdown）"),
          h("input", { type: "file", accept: ".md,.txt,text/markdown,text/plain", onChange: async (e) => {
            const file = e.target.files && e.target.files[0];
            if (file) setPersonaText(await file.text());
          } }),
          h("textarea", { className: "qbw-textarea", value: personaText, placeholder: "# 角色卡：名字\n\n你是谁、说话方式…", onChange: (e) => setPersonaText(e.target.value) }),
          h("div", { className: "qbw-hint", style: { marginTop: "8px" } }, "记忆卡 JSON（可选；需要 records 数组）"),
          h("input", { type: "file", accept: ".json,application/json", onChange: async (e) => {
            const file = e.target.files && e.target.files[0];
            if (file) setMemoryText(await file.text());
          } }),
          h("textarea", { className: "qbw-textarea", value: memoryText, placeholder: "{\"version\":1,\"records\":[]}", onChange: (e) => setMemoryText(e.target.value) }),
          h("div", { className: "qbw-hint", style: { marginTop: "8px" } }, "全量记忆 JSONL（可选；每行一个 JSON；只存档、不加载到提示词）"),
          h("input", { type: "file", accept: ".jsonl,.json,text/plain", onChange: async (e) => {
            const file = e.target.files && e.target.files[0];
            if (file) setFullText(await file.text());
          } }),
          h("textarea", { className: "qbw-textarea", value: fullText, placeholder: "{\"id\":\"...\"}\n{\"id\":\"...\"}", onChange: (e) => setFullText(e.target.value) }),
          h("div", { className: "qbw-actions" },
            h(Btn, { onClick: async () => {
              if (!name.trim()) { toast("✗ 先填角色名"); return; }
              let memoryCard;
              if (memoryText.trim()) { try { memoryCard = JSON.parse(memoryText); } catch { toast("✗ 记忆卡不是合法 JSON"); return; } }
              const r = await act("create", { name: name.trim(), personaText, memoryCard, fullRecords: fullText, load: true }, "✓ 角色已创建并加载");
              if (r) { setName(""); setPersonaText(""); setMemoryText(""); setFullText(""); setShowCreate(false); }
            }, disabled: !!busy }, "创建并加载"),
            h(Btn, { kind: "qbw-btn2", onClick: async () => {
              if (!name.trim()) { toast("✗ 先填角色名"); return; }
              let memoryCard;
              if (memoryText.trim()) { try { memoryCard = JSON.parse(memoryText); } catch { toast("✗ 记忆卡不是合法 JSON"); return; } }
              const r = await act("create", { name: name.trim(), personaText, memoryCard, fullRecords: fullText }, "✓ 角色已创建");
              if (r) { setName(""); setPersonaText(""); setMemoryText(""); setFullText(""); setShowCreate(false); }
            }, disabled: !!busy }, "只创建"))) : null,
        h(Section, { title: `全部角色（${characters.length}）`, note: "加载别的角色会自动保存当前角色", defaultOpen: true },
          characters.length ? characters.map((item) => h("div", { key: item.id, className: "qbw-item" },
            h("div", null,
              h("div", { className: "qbw-label" }, item.name,
                item.current ? h("span", { className: "qbw-badge ok" }, "当前") : null,
                h("span", { className: "qbw-badge" }, item.snapshots ?? 0, " 档")),
              h("div", { className: "qbw-hint" }, `人格 ${item.personaChars ?? 0} 字 · 全量记忆 ${fmtBytes(item.fullMemoryBytes)} · 更新 ${fmtTime(item.updatedAt)}`)),
            h("div", { className: "qbw-rec-actions" },
              item.current ? null : h(Btn, { onClick: () => act("load", { id: item.id }, `✓ 已加载「${item.name}」`), disabled: !!busy }, busy === `character-load` ? "切换中…" : "加载"),
              item.current ? null : h(Btn, { kind: "qbw-btn2", onClick: async () => {
                if (!confirm(`删除角色「${item.name}」？不会硬删：整个目录会移进 backups/deleted-character-*，可手动恢复。`)) return;
                await act("delete", { id: item.id }, "✓ 已归档删除");
              }, disabled: !!busy }, "删除")))) : h("div", { className: "qbw-hint" }, "还没有角色；点上方「新建角色」。")),
        h(AdvancedSettings, { note: "存档 / 回档 / 自动存档规则：低频操作，展开再用" },
          h(Section, { title: `存档（${snapshots.length}）`, note: "自动存档 12 槽 · 手动/切换前不覆盖", collapsible: false },
            snapshots.length ? snapshots.map((item) => h("div", { key: item.slot, className: "qbw-item" },
              h("div", null,
                h("div", { className: "qbw-label" }, item.slot,
                  item.slot === "before-switch" ? h("span", { className: "qbw-badge warn" }, "切换前") : null),
                h("div", { className: "qbw-hint" }, `${fmtTime(item.createdAt)} · ${item.reason || ""} · 记忆 ${fmtBytes(item.memoryBytes)}`)),
              current ? h(Btn, { kind: "qbw-btn2", onClick: async () => {
                if (!confirm(`把「${current.name}」回档到 ${item.slot}？会先给当前状态再存一份。`)) return;
                await act("restore", { id: current.id, slot: item.slot }, "✓ 已回档");
              }, disabled: !!busy }, "回档") : null)) : h("div", { className: "qbw-hint" }, "还没有存档；切换角色或点「立即存档」。")),
          h("div", { className: "qbw-hint" }, "自动存档：180 / 90 / 60 / 30 / 15 / 10 / 7 / 5 / 3 / 2 / 1 天 + 每次切换前；全量记忆是 append-only，回档不会删掉后来真正发生过的记忆。")));
    }
