    // ── 口味权重 / 一键抓取 ─────────────────────────────────────────────────
    // 用户反馈（2026-10-23）：示例账号总盯着一两个偏好，而且新用户不知道「爱看」填什么。
    // 这个组件做两件事：① 每个偏好一个 0~5 的权重；② 从用户自己的 B站 数据里抓候选词，
    // 勾选后填进「爱看」（不自动保存，仍走底部「保存」）。
    function TasteEditor({ cfg, set, toast }) {
      const [newWord, setNewWord] = useState("");
      const [scan, setScan] = useState(null);
      const [scanErr, setScanErr] = useState("");
      const [scanning, setScanning] = useState(false);
      const [picked, setPicked] = useState([]);
      const [target, setTarget] = useState("owner");
      const [qrTarget, setQrTarget] = useState("");
      const [accounts, setAccounts] = useState(null);
      useEffect(() => {
        api("/bili/accounts").then(setAccounts).catch(() => { /* 旧宿主没有这个接口 */ });
      }, []);
      const prefs = cfg?.preferences ?? {};
      const like = Array.isArray(prefs.like) ? prefs.like : [];
      const extras = Array.isArray(prefs.keywords) ? prefs.keywords : [];
      const weights = prefs.weights && typeof prefs.weights === "object" && !Array.isArray(prefs.weights) ? prefs.weights : {};
      const weightOf = (label) => {
        const value = Number(weights[label]);
        return Number.isFinite(value) ? value : 1;
      };
      const setWeight = (label, value) => {
        const next = Math.max(0, Math.min(5, Number(value) || 0));
        set(["preferences", "weights"], { ...weights, [label]: Math.round(next * 100) / 100 });
      };
      const removeWord = (label, kind) => {
        const list = kind === "extra" ? extras : like;
        set(["preferences", kind === "extra" ? "keywords" : "like"], list.filter((word) => word !== label));
        const next = { ...weights };
        delete next[label];
        set(["preferences", "weights"], next);
      };
      const addWord = () => {
        const word = newWord.replace(/\s+/g, " ").trim();
        if (!word) return;
        const exists = [...like, ...extras].some((item) => String(item).toLowerCase() === word.toLowerCase());
        if (!exists) set(["preferences", "like"], [...like, word]);
        setNewWord("");
      };
      const runScan = async () => {
        setScanning(true); setScanErr("");
        try {
          const result = await api(`/preferences/scan?sources=history,favorites,local&limit=24&target=${target}`);
          if (result?.ok === false) throw new Error(result.error || "扫描失败");
          // 旧宿主不认 target 会直接按鱼扫；不能把鱼的结果冒充主人，宁可让用户重载插件。
          if (target !== "fish" && result.target !== target) {
            setScan(null);
            setScanErr("宿主插件还是旧代码（不认「抓取主人/两者」）：重启 DSH 或重载 surfcore 后再抓。");
            return;
          }
          if (result.ownerLoginRequired) { setScan(null); setQrTarget("owner"); return; }
          const fishMissing = (result.sources ?? []).some((item) => item.name === "fish-credential");
          if (fishMissing) { setScan(null); setQrTarget("fish"); return; }
          setScan(result); setPicked([]);
        } catch (e) {
          const message = String(e?.message ?? e);
          setScanErr(message.includes("未知接口") ? `${message}（宿主插件还是旧代码：重启 DSH 或重载 surfcore 后这个接口才注册）` : message);
        }
        finally { setScanning(false); }
      };
      const onQrConfirmed = (account, role) => {
        setQrTarget("");
        setAccounts((prev) => ({
          ...(prev ?? {}),
          [role]: { configured: true, mid: account.mid, name: account.name, savedAt: account.savedAt },
        }));
        toast(`✓ 已登录 ${account.name || account.mid}（${account.mid}）`);
        setTimeout(() => { runScan(); }, 250);
      };
      const exists = (keyword) => [...like, ...extras].some((item) => String(item).toLowerCase() === String(keyword).toLowerCase());
      const candidates = Array.isArray(scan?.candidates) ? scan.candidates : [];
      // 大小写重复的关键词（DeepSeek / Deepseek / deepseek）在选题器里会合并成一条，
      // 但设置页仍会显示三行；提前说清楚，免得用户以为「权重没生效」。
      const duplicateGroups = (() => {
        const map = new Map();
        for (const label of [...like, ...extras]) {
          const key = String(label).toLowerCase();
          if (!map.has(key)) map.set(key, []);
          map.get(key).push(label);
        }
        return [...map.values()].filter((group) => group.length > 1);
      })();
      const toggle = (keyword) => setPicked((list) => list.includes(keyword) ? list.filter((item) => item !== keyword) : [...list, keyword]);
      const addPicked = () => {
        const add = picked.filter((keyword) => !exists(keyword));
        if (!add.length) { toast("没有可加入的新关键词"); return; }
        set(["preferences", "like"], [...like, ...add]);
        setPicked([]);
        toast(`✓ 已加入 ${add.length} 个关键词（点底部「保存」才生效）`);
      };
      const pickTop = (count) => setPicked(candidates
        .filter((item) => !exists(item.keyword))
        .slice(0, count)
        .map((item) => item.keyword));
      const weightRow = (label, kind) => h("div", { className: "qbw-item", key: `${kind}:${label}` },
        h("div", { style: { display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" } },
          h("span", { className: "qbw-label" }, label),
          kind === "extra" ? h("span", { className: "qbw-badge" }, "额外关键词") : null,
          h("span", { className: "qbw-hint" }, "权重"),
          h("input", {
            type: "range", min: 0, max: 5, step: 0.5,
            style: { width: "130px" },
            value: weightOf(label),
            onChange: (e) => setWeight(label, e.target.value),
          }),
          h("span", { className: "qbw-hint", style: { minWidth: "34px", display: "inline-block" } }, weightOf(label).toFixed(1)),
          weightOf(label) === 0 ? h("span", { className: "qbw-badge warn" }, "停用") : null),
        h("div", { style: { display: "flex", gap: "6px" } },
          h(Btn, { kind: "qbw-btn2", onClick: () => removeWord(label, kind), title: "删掉这个关键词" }, "×")));
      return h("div", null,
        h("div", { className: "qbw-hint", style: { marginBottom: "6px" } },
          "权重 0 = 停用（不搜、不计分）；1 = 默认；越高，每轮选题分到的条数越多。",
          "所有偏好至少会分到 1 条（条数不够时按权重抽样轮换）。改完点底部「保存」，下一轮醒来生效。"),
        h("div", { className: "qbw-list" }, like.length ? like.map((label) => weightRow(label, "like")) : h("div", { className: "qbw-hint" }, "还没有「爱看」关键词：手动加一个，或点下面「一键抓取」。")),
        extras.length ? h("div", { style: { marginTop: "10px" } },
          h("div", { className: "qbw-hint" }, "额外关键词（只用来扩大搜索，默认权重 0.75，可调）："),
          h("div", { className: "qbw-list", style: { marginTop: "4px" } }, extras.map((label) => weightRow(label, "extra")))) : null,
        duplicateGroups.length ? h("div", { className: "qbw-warnbox" },
          "检测到 ", duplicateGroups.length, " 组大小写重复（",
          duplicateGroups.map((group) => group.join(" / ")).join("；"),
          "）：选题器会按同一条合并计分，想省事可以删掉多余的。") : null,
        h("div", { className: "qbw-actions", style: { marginTop: "10px" } },
          h("input", { className: "qbw-input", placeholder: "新关键词（如：猫咪 / 异环 / 手书）", value: newWord, onChange: (e) => setNewWord(e.target.value), onKeyDown: (e) => { if (e.key === "Enter") addWord(); } }),
          h(Btn, { kind: "qbw-btn2", onClick: addWord, disabled: !newWord.trim() }, "+ 加到爱看"),
          h("select", { className: "qbw-select", value: target, onChange: (e) => setTarget(e.target.value), title: "抓谁的口味" },
            h("option", { value: "owner" }, "抓取主人"),
            h("option", { value: "fish" }, "抓取示例账号"),
            h("option", { value: "both" }, "两者都抓")),
          h(Btn, { onClick: runScan, disabled: scanning }, scanning ? "抓取中…" : "一键抓取我的偏好")),
        accounts ? h("div", { className: "qbw-hint", style: { marginTop: "4px" } },
          "主人账号：", accounts.owner?.configured ? `${accounts.owner.name || "（未取到昵称）"}（${accounts.owner.mid}）已扫码登录` : "未登录（点抓取会弹二维码）",
          " · 示例账号：", accounts.fish?.configured ? `${accounts.fish.name || "（未取到昵称）"}（${accounts.fish.mid}）已绑定` : "未绑定（B站 页可扫码）") : null,
        h("div", { className: "qbw-hint", style: { marginTop: "4px" } },
          "抓取是只读的：读当前选中账号的观看历史 / 收藏夹 + 本地观看记录；不读浏览器登录的账号、不读 QQ 聊天、不点赞、不改账号。",
          "抓主人需要先用主人的 B站 App 扫二维码；扫错号会被拒绝。"),
        scanErr ? h("div", { className: "qbw-err", style: { marginTop: "6px" } }, `✗ ${scanErr}`) : null,
        scan ? h("div", { style: { marginTop: "8px" } },
          (scan.accounts ?? []).length ? h("div", { className: "qbw-hint" },
            `抓取账号：${(scan.accounts ?? []).map((item) => `${item.role === "owner" ? "主人" : "示例账号"} ${item.name || item.mid}（${item.mid}）`).join(" · ")}`) : null,
          h("div", { className: "qbw-hint" }, `来源：${(scan.sources ?? []).map((item) => `${item.ok ? "✓" : "✗"} ${item.name}${item.items != null ? `（${item.items}）` : ""}${item.error ? ` ${item.error}` : ""}`).join(" · ")}`),
          candidates.length ? h("div", { className: "qbw-chips" }, candidates.map((item) => {
            const already = exists(item.keyword);
            return h("button", {
              key: item.key, type: "button",
              className: "qbw-chip" + (picked.includes(item.keyword) ? " on" : ""),
              title: `命中 ${item.count} 次 · ${(item.sources ?? []).join("/")}${item.samples?.length ? `\n例：${item.samples.join("\n例：")}` : ""}`,
              disabled: already,
              onClick: () => toggle(item.keyword),
            }, `${item.keyword}`, h("span", { className: "qbw-badge" }, already ? "已有" : String(item.count)));
          })) : h("div", { className: "qbw-hint" }, "没抓到候选：可能是观看记录太少，或候选都已包含在现有偏好里。"),
          candidates.length ? h("div", { className: "qbw-actions", style: { marginTop: "8px" } },
            h(Btn, { onClick: addPicked, disabled: !picked.length }, `加入爱看（${picked.length}）`),
            h(Btn, { kind: "qbw-btn2", onClick: () => pickTop(6), disabled: !candidates.length }, "选前 6 个"),
            h(Btn, { kind: "qbw-btn2", onClick: () => setPicked([]), disabled: !picked.length }, "清空选择"),
            h("span", { className: "qbw-hint" }, "加入后仍要点底部「保存」")) : null) : null,
        qrTarget ? h(BiliQrModal, {
          target: qrTarget,
          onClose: () => setQrTarget(""),
          onConfirmed: onQrConfirmed,
        }) : null);
    }

    function BiliTab({ cfg, set, qq, setQqPath, admin, setAdmin, unified, setUnified, qqPrivate, qqAllowAll, overview, busy, setBusy, toast, reload }) {
      const [query, setQuery] = useState("");
      const [cookie, setCookie] = useState({ sessdata: "", bili_jct: "", buvid3: "" });
      const [cookieMsg, setCookieMsg] = useState("");
      const [qrFish, setQrFish] = useState(false);
      const [accounts, setAccounts] = useState(null);
      const [accountCheck, setAccountCheck] = useState({});
      const loadAccounts = useCallback(async () => {
        try { setAccounts(await api("/bili/accounts")); } catch { setAccounts(null); }
      }, []);
      useEffect(() => { loadAccounts(); }, [loadAccounts]);
      const verifyAccount = async (target) => {
        setAccountCheck((s) => ({ ...s, [target]: { busy: true } }));
        try {
          const r = await api("/bili/account/verify", { method: "POST", body: { target } });
          setAccountCheck((s) => ({ ...s, [target]: r }));
          if (r.ok) toast(`✓ ${target === "owner" ? "主人" : "示例账号"} 登录有效：${r.account?.name}（${r.account?.mid}）`);
          else toast(`✗ 核查失败：${r.error || "原因不明"}`);
          await loadAccounts();
        } catch (e) {
          setAccountCheck((s) => ({ ...s, [target]: { ok: false, error: e.message } }));
        }
      };
      const [deps, setDeps] = useState("");
      const [pending, setPending] = useState([]);
      const [pendingMsg, setPendingMsg] = useState("");
      const [automation, setAutomation] = useState(null);
      const bili = overview?.bili ?? {};

      const loadAutomation = useCallback(async () => {
        try { setAutomation(await api("/bili/automation")); }
        catch (e) { setAutomation({ ok: false, error: String(e?.message ?? e) }); }
      }, []);
      useEffect(() => { loadAutomation(); }, [loadAutomation]);

      const loadPending = useCallback(async () => {
        try { const r = await api("/bili/pending"); setPending(r.items ?? []); } catch {}
      }, []);
      useEffect(() => { loadPending(); }, [loadPending]);

      const accountCard = h("div", { className: "qbw-card", style: { marginTop: "10px" } },
        h("h4", null, "B站 登录账号"),
        h("div", { className: "qbw-hint", style: { marginTop: "2px" } },
          "显示扫码登录的账号；「核查」会读凭据文件再问一次 B站，确认登录还有效、mid 没串。"),
        [["fish", "示例账号"], ["owner", "主人"]].map(([target, label]) => {
          const acc = target === "owner" ? accounts?.owner : accounts?.fish;
          const chk = accountCheck[target] || {};
          return h("div", { key: target, style: { marginTop: "8px", padding: "8px 10px", border: "1px solid rgba(127,127,127,.2)", borderRadius: "8px" } },
            h("div", { style: { fontWeight: 600 } },
              `${label}：`,
              acc?.configured ? `${acc.name || "（未取到昵称）"}（${acc.mid}）` : "未登录",
              chk.busy ? h("span", { className: "qbw-hint" }, " 核查中…") : null),
            acc?.savedAt ? h("div", { className: "qbw-hint" }, `保存时间：${new Date(acc.savedAt).toLocaleString("zh-CN", { hour12: false })}`) : null,
            h("div", { style: { display: "flex", gap: "8px", marginTop: "6px", flexWrap: "wrap" } },
              h(Btn, { kind: "qbw-btn2", onClick: () => verifyAccount(target), disabled: !!chk.busy || !acc?.configured }, "核查登录"),
              target === "fish" ? h(Btn, { kind: "qbw-btn2", onClick: () => setQrFish(true) }, acc?.configured ? "重新扫码" : "扫码登录") : null),
            chk.ok === true ? h("div", { className: "qbw-hint", style: { color: "#67c23a", marginTop: "4px" } },
              `✓ 登录有效：${chk.account?.name || "（未取到昵称）"}（${chk.account?.mid}）`) : null,
            chk.ok === false ? h("div", { className: "qbw-err", style: { marginTop: "4px" } },
              `✗ ${chk.error || "核查失败"}${chk.hint ? `（建议：${chk.hint}）` : ""}`) : null);
        }));

      const groups = query.trim()
        ? BILI_FIELDS.map((g) => ({ ...g, fields: g.fields.filter((f) => `${g.group} ${f.label} ${f.hint ?? ""} ${f.path.join(".")}`.toLowerCase().includes(query.trim().toLowerCase())) })).filter((g) => g.fields.length)
        : BILI_FIELDS;
      const runDeps = async () => {
        setBusy("deps"); setDeps("检查中…");
        try {
          const r = await api("/bili/deps");
          const lines = (r.items ?? []).map((i) => `${i.ok ? "✓" : "✗"} ${i.name} — ${i.detail ?? ""}`);
          if (r.self) lines.push("", `她自己：${r.self.name}（mid ${r.self.mid}）✓`);
          setDeps([...lines, "", r.ok ? "全部可用 ✓" : "有项不可用 ✗"].join("\n"));
          await reload();
        } catch (e) { setDeps(`✗ ${e.message}`); } finally { setBusy(""); }
      };
      const saveCookie = async () => {
        setBusy("cookie"); setCookieMsg("");
        try {
          const r = await api("/bili/cookie", { method: "POST", body: { action: "cookie", ...cookie } });
          setCookieMsg(`✓ ${r.detail ?? "已写入"}`);
          setCookie({ sessdata: "", bili_jct: "", buvid3: "" });
          await reload();
        } catch (e) { setCookieMsg(`✗ ${e.message}`); } finally { setBusy(""); }
      };
      const testNotify = async () => {
        setBusy("notify");
        try { const r = await api("/bili/notify-config"); const t = await api("/bili/notify", { method: "POST", body: { action: "notify-test" } }); setDeps(`${r.notify?.type ?? "?"} 测试：\n${t.out || ""}${t.err ? "\n" + t.err : ""}`); }
        catch (e) { setDeps(`✗ ${e.message}`); } finally { setBusy(""); }
      };
      const pendingAct = async (action, id) => {
        setBusy(action + id); setPendingMsg("");
        try {
          const r = await api("/bili/pending", { method: "POST", body: { action, id } });
          setPendingMsg(r.ok ? "✓ 完成" : `✗ ${r.error ?? r.err ?? "失败"}`);
          await loadPending();
        } catch (e) { setPendingMsg(`✗ ${e.message}`); } finally { setBusy(""); }
      };

      return h("div", null,
        h(PlatformStartCard, {
          platform: "bili",
          hint: "开 = DSH 启动时自动运行 B站 生物钟，并纳入「一键启动」；关 = 生物钟不自动跑、也不参与一键启动（保存后会停掉当前生物钟）。B站→QQ 的定时分享/记忆是桥接里的独立任务，由下面的「定时分享视频到群」和 QQ 侧「启用 B站 桥接」控制。",
          enabled: unified?.platforms?.start?.bili !== false,
          onChange: (value) => setUnified(["platforms", "start", "bili"], value),
          running: Boolean(overview?.scheduler?.running),
          overview,
        }),
        h(AdminCard, { admin, onChange: setAdmin, qqPrivate, qqAllowAll, toast }),
        h("div", { className: "qbw-card", style: { marginBottom: "10px" } },
          h("h4", null, "B站 账号"),
          h("div", { className: "qbw-kv" }, h("span", null, "登录态"), h("span", null, bili.available ? `记忆已生成 · ${bili.briefChars ?? 0} 字` : "暂无记忆（先扫码登录）")),
          h("div", { className: "qbw-kv" }, h("span", null, "隐私复检"), h("span", null, bili.blocked ? "命中拦截" : "通过")),
          h("p", null, "推荐扫码登录示例账号（用 B站 App 扫一扫）；手动粘贴 cookie 和待审核队列在「高级设置」里。"),
          h("div", { className: "qbw-actions", style: { borderTop: "none", marginTop: "6px", paddingTop: "0" } },
            h(Btn, { onClick: () => setQrFish(true), disabled: !!busy }, "扫码登录示例账号"))),
        h(QqShareSection, { qq, set: setQqPath, data: automation, busy, setBusy, toast }),
        h(Section, { title: "作息窗口", note: "C 模式：每个窗口至少 1 次；全天上限见「每天最多醒来」，剩余次数按该时段最近评分分配，相邻两次至少隔「最小间隔」", defaultOpen: true },
          h("div", { style: { padding: "6px 0" } }, h(WindowsEditor, { value: cfg?.night?.windows, onChange: (v) => set(["night", "windows"], v) }))),
        h(AdvancedSettings, { note: "凭据 / 鱼群状态 / 口味权重 / 待审核 / 全部 B站 参数：展开后同样可改" },
          h(FishGuardStatusCard, { busy, toast }),
          h(AutomationCard, { data: automation, onRefresh: loadAutomation, busy }),
          h("div", { className: "qbw-search" },
            h("input", { className: "qbw-input", placeholder: "搜索 B站 参数", value: query, onChange: (e) => setQuery(e.target.value) }),
            h(Btn, { kind: "qbw-btn2", onClick: runDeps, disabled: !!busy }, busy === "deps" ? "体检中…" : "依赖体检"),
            h(Btn, { kind: "qbw-btn2", onClick: testNotify, disabled: !!busy }, "发条通知测试")),
          h("div", { className: "qbw-infobox" },
            "B站参数写入 ", h("code", { className: "qbw-code" }, "~/.dsh/surfcore/bili.config.json"), "；",
            "cookie 单独写入 ", h("code", { className: "qbw-code" }, "~/.dsh/surfcore/bili/credentials.json"), "，永不回显。",
            "人设卡已合体到「角色」页，这里不再重复一套。"),
          h("div", { className: "qbw-grid" },
            h("div", { className: "qbw-card" }, h("h4", null, "B站状态"),
              h("div", { className: "qbw-kv" }, h("span", null, "记忆"), h("span", null, bili.available ? `${bili.briefChars} 字` : "暂无")),
              h("div", { className: "qbw-kv" }, h("span", null, "生成时间"), h("span", null, fmtTime(bili.generatedAt))),
              h("div", { className: "qbw-actions" }, h(Btn, { kind: "qbw-btn2", onClick: runDeps, disabled: !!busy }, "依赖体检"))),
            h("div", { className: "qbw-card" }, h("h4", null, "手动粘贴凭据（备用）"),
              h("p", null, "只在 Edge 不可用 / 扫码失败时用；平时优先上面的扫码登录。"),
              h("div", { className: "qbw-list" },
                h("input", { className: "qbw-input", placeholder: "SESSDATA", value: cookie.sessdata, onChange: (e) => setCookie((s) => ({ ...s, sessdata: e.target.value })) }),
                h("input", { className: "qbw-input", placeholder: "bili_jct", value: cookie.bili_jct, onChange: (e) => setCookie((s) => ({ ...s, bili_jct: e.target.value })) }),
                h("input", { className: "qbw-input", placeholder: "buvid3（可空）", value: cookie.buvid3, onChange: (e) => setCookie((s) => ({ ...s, buvid3: e.target.value })) }),
                h(Btn, { kind: "qbw-btn2", onClick: saveCookie, disabled: !!busy || !cookie.sessdata || !cookie.bili_jct }, "写入凭据"),
                cookieMsg ? h("div", { className: cookieMsg.startsWith("✓") ? "qbw-ok" : "qbw-err" }, cookieMsg) : null)),
          accountCard,
            h("div", { className: "qbw-card" }, h("h4", null, "待审核"),
              h("p", null, "她回复别人之前，草稿先到这儿；你点「发」才发。"),
              pending.length === 0 ? h("p", null, "（队列是空的）") : pending.map((x) => h("div", { key: x.id, className: "qbw-item", style: { marginTop: "6px" } },
                h("div", null,
                  h("div", { className: "qbw-label" }, `→ ${x.who || "对方"}`, h("span", { className: "qbw-badge" }, String(x.at ?? "").slice(5, 16).replace("T", " "))),
                  x.src ? h("div", { className: "qbw-hint" }, `他说：${String(x.src).slice(0, 80)}`) : null,
                  h("div", { className: "qbw-hint", style: { color: "var(--dsw-alias-label-primary)" } }, `你要回：${x.message}`)),
                h("div", { style: { display: "flex", gap: "6px" } },
                  h(Btn, { onClick: () => pendingAct("pending-approve", x.id), disabled: !!busy }, "发"),
                  h(Btn, { kind: "qbw-btn2", onClick: () => pendingAct("pending-reject", x.id), disabled: !!busy }, "删")))),
              pendingMsg ? h("div", { className: pendingMsg.startsWith("✓") ? "qbw-ok" : "qbw-err" }, pendingMsg) : null,
              h("div", { className: "qbw-actions" }, h(Btn, { kind: "qbw-btn2", onClick: loadPending, disabled: !!busy }, "刷新待审")))),
          query.trim() ? null : h(Section, { title: "口味权重 / 一键抓取", note: "每个偏好 0~5 权重；也能从你的 B站 观看历史/收藏夹里抓候选词", collapsible: false },
            h("div", { style: { padding: "6px 0" } }, h(TasteEditor, { cfg, set, toast }))),
          h(FieldGroups, { groups, cfg, set }),
          deps ? h("div", { className: "qbw-out" }, deps) : null),
        qrFish ? h(BiliQrModal, {
          target: "fish",
          onClose: () => setQrFish(false),
          onConfirmed: async (account) => {
            setCookieMsg(`✓ 已绑定 ${account.name || account.mid}（${account.mid}）`);
            await loadAccounts();
            await verifyAccount("fish");
            await reload();
          },
        }) : null);
    }
