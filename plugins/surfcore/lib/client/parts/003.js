    // ── 管理员卡片（QQ / B站 两个标签页共用同一份身份）──────────────────────
    // 为什么放在最上面：用户要求管理员的 QQ 号与 B站 UID 默认是同一个人，
    // 这是比「鱼群保护 / 作息」更基础的身份设置。两个标签页改的是同一个
    // unified.admin，保存时由宿主投影到 qq.ownerQQ 与 bili.owner.mid。
    // 主人特权操作审计：只读桥接写好的 state/owner-audit.jsonl。
    function AuditModal({ onClose, toast }) {
      const [data, setData] = useState(null);
      const [err, setErr] = useState("");
      const [busy, setBusy] = useState(false);
      const load = async () => {
        try { setData(await api("/owner-audit?limit=50")); setErr(""); }
        catch (e) { setErr(e.message); }
      };
      useEffect(() => { load(); }, []);
      const mask = (id) => String(id ?? "").replace(/^(\d{3})\d+(\d{2})$/, "$1***$2");
      const openFolder = async () => {
        setBusy(true);
        try {
          const r = await api("/owner-audit/open", { method: "POST", body: { action: "open" } });
          toast?.(r.ok ? "✓ 已打开所在文件夹" : `✗ ${r.error || "打不开文件夹"}`);
        } catch (e) { toast?.(`✗ ${e.message}`); }
        finally { setBusy(false); }
      };
      const entries = Array.isArray(data?.entries) ? data.entries : [];
      return h("div", { className: "qbw-modal-backdrop", onClick: (e) => { if (e.target === e.currentTarget) onClose?.(); } },
        h("div", { className: "qbw-modal", style: { maxWidth: "760px", maxHeight: "82vh", overflow: "auto" } },
          h("h3", null, "管理操作记录",
            h("span", { style: { fontSize: "11px", opacity: 0.6, marginLeft: "8px" } }, "最近 50 条 · 只读")),
          err ? h("p", { style: { color: "#e66" } }, err) : null,
          data?.health && data.health.writable === false
            ? h("p", { style: { color: "#e6a23c" } }, `⚠️ 审计写入异常：${data.health.lastError || "未知错误"}`)
            : null,
          entries.length
            ? h("div", { style: { fontSize: "12px", lineHeight: "18px" } },
              entries.slice().reverse().map((e, i) => h("div", { key: i, style: { borderBottom: "1px solid rgba(127,127,127,.18)", padding: "5px 0" } },
                h("div", null, h("b", null, e.event || "?"), " · ", new Date(e.at).toLocaleString("zh-CN", { hour12: false })),
                h("div", { style: { opacity: 0.8 } },
                  `操作者：${e.actor?.isOwner ? "主人" : "群友"} ${mask(e.actor?.id)} · 授权：${e.auth?.rule || "—"}/${e.auth?.decision || "—"} · 结果：${e.result?.ok ? "成功" : (e.result?.errorCode || "失败")}`),
                e.ref?.session ? h("div", { style: { opacity: 0.55 } }, `关联：${e.ref.session}${e.ref.role ? " · " + e.ref.role : ""}`) : null)))
            : h("p", { className: "qbw-hint" }, "还没有记录。"),
          h("div", { className: "qbw-actions" },
            h(Btn, { kind: "qbw-btn2", onClick: load, disabled: busy }, "刷新"),
            h(Btn, { kind: "qbw-btn2", onClick: openFolder, disabled: busy }, "打开所在文件夹"),
            h(Btn, { kind: "qbw-btn2", onClick: onClose }, "关闭"))));
    }

    function AdminCard({ admin, onChange, qqPrivate = [], qqAllowAll = false, toast }) {
      const [auditOpen, setAuditOpen] = useState(false);
      const [uidCheck, setUidCheck] = useState(null); // {ok, match, actualName, error, hint}
      const [uidChecking, setUidChecking] = useState(false);
      const value = admin && typeof admin === "object" ? admin : {};
      const set = (key, next) => onChange({ ...value, [key]: next });
      const configured = Boolean(value.qq || value.biliMid || value.biliName);
      const aligned = Boolean(value.qq && value.biliMid);
      const privateList = (Array.isArray(qqPrivate) ? qqPrivate : []).map(String);
      const blockedPrivate = Boolean(value.qq) && !qqAllowAll && !privateList.includes(String(value.qq));
      const badge = aligned ? "ok" : configured ? "warn" : "bad";
      const badgeText = aligned ? "同一个人 ✓" : configured ? "只填了一边" : "未设置";
      const digits = (next) => String(next ?? "").replace(/[^\d]/g, "");
      // 核查 UID 与昵称是否同一个人：查 B站 公开名片，把真实昵称带回来比对。
      const checkUid = async () => {
        const mid = String(value.biliMid ?? "").trim();
        if (!/^\d{4,20}$/.test(mid)) {
          setUidCheck({ ok: false, error: "B站 UID 必须是 4~20 位数字", hint: "个人空间地址 space.bilibili.com/<数字> 里的那串数字" });
          return;
        }
        setUidChecking(true); setUidCheck(null);
        try {
          const r = await api("/bili/verify-user", { method: "POST", body: { mid, name: String(value.biliName ?? "").trim() } });
          setUidCheck(r);
          if (r.ok && r.match) toast(`✓ UID 与昵称一致：${r.actualName}（${r.mid}）`);
          else if (r.ok && !r.match) toast(`✗ 昵称对不上：B站 是「${r.actualName}」`);
          else toast(`✗ ${r.error || "核查失败"}`);
        } catch (e) {
          setUidCheck({ ok: false, error: e.message, hint: "检查网络能否访问 api.bilibili.com；稍后重试" });
          toast(`✗ 核查失败：${e.message}`);
        } finally { setUidChecking(false); }
      };
      return h("div", { className: "qbw-admin" },
        h("div", { className: "qbw-admin-head" },
          h("div", null,
            h("div", { className: "qbw-admin-title" },
              "管理员（QQ ⇄ B站 · 同一个人）",
              h("span", { className: "qbw-badge " + badge }, badgeText),
              h("span", { className: "qbw-pill" }, "对 TA 温柔 · 不回嘴")),
            h("div", { className: "qbw-hint" },
              "默认就是同一个人：这里填一次，QQ 的 ownerQQ 和 B站 的 owner.mid 会同时写成这两个号（QQ 侧保存后需重启桥接，B站 下一轮生效）。"))),
        h("div", { className: "qbw-admin-grid" },
          h("label", { className: "qbw-admin-field" },
            h("span", null, "管理员 QQ"),
            h("input", {
              className: "qbw-input", inputMode: "numeric", placeholder: "例如 1000100001",
              value: value.qq ?? "",
              onChange: (e) => set("qq", digits(e.target.value)),
            }),
            h("small", null, "审批、管理命令、封闭模式都用这个 QQ")),
          h("label", { className: "qbw-admin-field" },
            h("span", null, "管理员 B站 UID（mid）"),
            h("input", {
              className: "qbw-input", inputMode: "numeric", placeholder: "例如 1000100011",
              value: value.biliMid ?? "",
              onChange: (e) => set("biliMid", digits(e.target.value)),
            }),
            h("small", null, "B站 评论区 / 私信 / 直播间认主用这个 mid（4~20 位数字）"),
            h("div", { style: { display: "flex", gap: "8px", alignItems: "center", marginTop: "6px", flexWrap: "wrap" } },
              h(Btn, { kind: "qbw-btn2", onClick: checkUid, disabled: uidChecking || !String(value.biliMid ?? "").trim() },
                uidChecking ? "核查中…" : "核查 UID 与昵称"),
              uidCheck
                ? h("span", { className: "qbw-hint", style: { color: uidCheck.ok ? (uidCheck.match ? "#67c23a" : "#e6a23c") : "#c0392b" } },
                  uidCheck.ok
                    ? (uidCheck.match
                      ? `✓ 同一个人：${uidCheck.actualName}（${uidCheck.mid}）`
                      : `⚠ B站 上的昵称是「${uidCheck.actualName}」`)
                    : `✗ ${uidCheck.error || "核查失败"}`)
                : null),
            uidCheck && uidCheck.ok && !uidCheck.match
              ? h(Btn, { kind: "qbw-btn2", onClick: () => { set("biliName", uidCheck.actualName || ""); setUidCheck({ ...uidCheck, match: true, inputName: uidCheck.actualName }); } }, "用 B站 昵称填上")
              : null,
            uidCheck && !uidCheck.ok && uidCheck.hint
              ? h("small", null, `建议：${uidCheck.hint}`)
              : null),
          h("label", { className: "qbw-admin-field" },
            h("span", null, "怎么称呼 TA"),
            h("input", {
              className: "qbw-input", placeholder: "留空就用 B站 昵称",
              value: value.displayName ?? "",
              onChange: (e) => set("displayName", e.target.value),
            }),
            h("small", null, "人格卡和提示词里都用这个称呼")),
          h("label", { className: "qbw-admin-field" },
            h("span", null, "B站 昵称"),
            h("input", {
              className: "qbw-input", placeholder: "例如 你的B站昵称",
              value: value.biliName ?? "",
              onChange: (e) => set("biliName", e.target.value),
            }),
            h("small", null, "B站 提示词里用来认人"))),
        h("div", { className: "qbw-admin-foot" },
          h("label", { className: "qbw-admin-check" },
            h("input", {
              type: "checkbox", className: "qbw-switch",
              checked: value.gentle !== false,
              onChange: (e) => set("gentle", e.target.checked),
            }),
            h("span", null, "对管理员更温柔、绝不回嘴")),
          h("span", { className: "qbw-hint" }, "QQ 消息和 B站 回复都适用；关掉 = 只按人格卡。")),
        blockedPrivate
          ? h("div", { className: "qbw-warnbox" }, "⚠️ 管理员 QQ 不在私聊白名单 allow.private 里：私聊会被拦截（白名单为空时也没人放行）。去下面的「QQ 白名单」把 TA 加进去。")
          : null,
        configured && !aligned
          ? h("div", { className: "qbw-warnbox" }, "⚠️ 只填了一边：QQ 和 B站 要分别是同一个人的两个号，两边才都认得出。")
          : null,
        h("div", { className: "qbw-actions", style: { marginTop: "8px" } },
          h(Btn, { kind: "qbw-btn3", onClick: () => setAuditOpen(true) }, "管理操作记录（最近 50 条）")),
        auditOpen ? h(AuditModal, { onClose: () => setAuditOpen(false), toast }) : null);
    }
