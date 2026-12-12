    // ── QQ 白名单（群 / 人）──────────────────────────────────────────────────
    // 功能一直都在（allow.groups / allow.private），但以前只藏在 QQ 页折叠的
    // 「白名单与权限」组里，用户找不到。这里单独做成卡片，并把常见错误
    // （管理员不在私聊白名单、白名单为空时全放行）直接显示出来。
    function parseIdListText(text) {
      return [...new Set(String(text ?? "").split(/[\s,，;；]+/).map((item) => item.trim()).filter(Boolean))];
    }

    // 逗号分隔的 ID 输入框：本地保留原始文本（能正常打逗号），同时把解析结果
    // 同步给父组件；chips 可单个删除。外部 reset / reload 时跟着更新。
    function IdListEditor({ value, onChange, placeholder, ownerQQ = "", emptyHint = "" }) {
      const list = (Array.isArray(value) ? value : []).map(String);
      const asText = list.join("，");
      const [text, setText] = useState(asText);
      const last = useRef(asText);
      useEffect(() => {
        if (asText !== last.current) { last.current = asText; setText(asText); }
      }, [asText]);
      const parsed = parseIdListText(text);
      const commit = (nextText) => {
        const next = parseIdListText(nextText);
        last.current = next.join("，");
        onChange(next);
      };
      const change = (nextText) => { setText(nextText); commit(nextText); };
      const remove = (id) => {
        const next = parsed.filter((item) => item !== id);
        setText(next.join("，")); commit(next.join("，"));
      };
      return h("div", null,
        h("input", {
          className: "qbw-input wide", value: text, placeholder,
          onChange: (e) => change(e.target.value),
          onBlur: () => { const next = parseIdListText(text); setText(next.join("，")); commit(next.join("，")); },
        }),
        h("div", { style: { display: "flex", gap: "5px", flexWrap: "wrap", marginTop: "7px" } },
          parsed.length
            ? parsed.map((id) => h("span", {
                key: id,
                className: "qbw-chip" + (ownerQQ && id === String(ownerQQ) ? " on" : "") + (/^\d{4,15}$/.test(id) ? "" : " bad"),
              },
                ownerQQ && id === String(ownerQQ) ? "管理员 " : "",
                id,
                h("span", {
                  title: "移除", style: { cursor: "pointer", opacity: 0.65, marginLeft: "1px" },
                  onClick: () => remove(id),
                }, "×")))
            : h("span", { className: "qbw-hint" }, emptyHint || "（空）")));
    }

    function WhitelistCard({ allow = {}, allowAll = false, ownerQQ = "", onAllowChange, onAllowAllChange }) {
      const groups = Array.isArray(allow?.groups) ? allow.groups.map(String) : [];
      const people = Array.isArray(allow?.private) ? allow.private.map(String) : [];
      const ownerMissing = Boolean(ownerQQ) && !people.includes(String(ownerQQ));
      const setList = (key) => (list) => onAllowChange(key, list);
      return h("div", { className: "qbw-admin", style: { borderColor: "rgba(47,191,113,.45)", background: "linear-gradient(135deg,rgba(47,191,113,.10),rgba(31,111,235,.06))" } },
        h("div", { className: "qbw-admin-head" },
          h("div", null,
            h("div", { className: "qbw-admin-title" },
              "QQ 白名单（群 / 人）",
              h("span", { className: "qbw-badge " + (groups.length && people.length && !ownerMissing ? "ok" : "warn") }, `群 ${groups.length} · 人 ${people.length}`),
              allowAll ? h("span", { className: "qbw-badge warn" }, "空名单 = 全放行") : null),
            h("div", { className: "qbw-hint" },
              "只有名单里的群和私聊 QQ 能触发 QQ 侧智能体；没进名单的会被拦截。改完点底部「保存」，重启 QQ 桥接后生效。"))),
        h("div", { className: "qbw-admin-grid" },
          h("div", { className: "qbw-admin-field" },
            h("span", null, "群白名单（allow.groups）"),
            h(IdListEditor, {
              value: groups,
              placeholder: "群号，逗号分隔：123456789，987654321",
              emptyHint: "还没有群：机器人不会在任何群响应（除非开启下面的全放行）",
              onChange: setList("groups"),
            }),
            h("small", null, "群号在 QQ 群资料里看；填 5~12 位数字")),
          h("div", { className: "qbw-admin-field" },
            h("span", null, "私聊白名单（allow.private）"),
            h(IdListEditor, {
              value: people, ownerQQ: String(ownerQQ || ""),
              placeholder: "QQ 号，逗号分隔：12345678，87654321",
              emptyHint: "还没有人：所有私聊都会被拦截（管理员也进不来）",
              onChange: setList("private"),
            }),
            h("small", null, "管理员的 QQ 必须在里面，否则审批 / 私聊都不通"))),
        ownerMissing
          ? h("div", { className: "qbw-warnbox" },
              "⚠️ 管理员 QQ ", h("b", null, String(ownerQQ)), " 不在私聊白名单里：私聊和审批会被拦截。",
              h("span", { style: { marginLeft: "8px" } },
                h(Btn, { kind: "qbw-btn2", onClick: () => setList("private")([...people, String(ownerQQ)]) }, "把管理员加进去")))
          : null,
        allowAll
          ? h("div", { className: "qbw-dangerbox" }, "⚠️ 「白名单为空时全部放行」开着：任何群 / 任何 QQ 都能触发智能体。建议先填名单，再关掉这个开关。")
          : null,
        h("div", { className: "qbw-admin-foot" },
          h("label", { className: "qbw-admin-check" },
            h("input", {
              type: "checkbox", className: "qbw-switch", checked: allowAll,
              onChange: (e) => onAllowAllChange(e.target.checked),
            }),
            h("span", null, "白名单为空时全部放行（不推荐）")),
          h("span", { className: "qbw-hint" }, "黑名单（deny.*）优先于白名单，在下面的「QQ 黑名单」卡片里设置。")));
    }
