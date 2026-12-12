    // ── QQ 黑名单（人 / 群 / 私聊）──────────────────────────────────────────
    // 2026-10-23 用户要求：「白名单那里底下加一个黑名单功能，不响应黑名单中的人的消息，无论什么群」。
    // 三档分别对应 config.deny.users / deny.groups / deny.private：
    //   users   → 按**人**拦：无论在哪个群、还是私聊，他说的话都不响应（不入库、不触发唤醒）；
    //   groups  → 按群拦：整个群不响应（即使它在白名单里）；
    //   private → 按私聊对象拦。
    // 以前 deny.private / deny.groups 藏在「黑名单（高级）」折叠组里，和白名单隔着好几屏；
    // 现在统一收到这张卡，和 allow.* 一一对应，同一份数据只留一处可改（PITFALLS #27 的教训）。
    function BlacklistCard({ deny = {}, ownerQQ = "", onDenyChange }) {
      const people = Array.isArray(deny?.users) ? deny.users.map(String) : [];
      const groups = Array.isArray(deny?.groups) ? deny.groups.map(String) : [];
      const privates = Array.isArray(deny?.private) ? deny.private.map(String) : [];
      const ownerBlocked = Boolean(ownerQQ) && people.includes(String(ownerQQ));
      // 「只在私聊里被拉黑」的人：群里照样会回复。2026-10-23 真实踩过——
      // 要「彻底不理这个人」却填进了私聊黑名单，然后在群里测试发现还在回。
      const privateOnly = privates.filter((id) => !people.includes(id));
      const total = people.length + groups.length + privates.length;
      const setList = (key) => (list) => onDenyChange(key, list);
      return h("div", { className: "qbw-admin", style: { borderColor: "rgba(229,72,77,.40)", background: "linear-gradient(135deg,rgba(229,72,77,.08),rgba(255,176,32,.05))" } },
        h("div", { className: "qbw-admin-head" },
          h("div", null,
            h("div", { className: "qbw-admin-title" },
              "QQ 黑名单（人 / 群 / 私聊）",
              h("span", { className: "qbw-badge " + (total ? "warn" : "") }, `人 ${people.length} · 群 ${groups.length} · 私聊 ${privates.length}`)),
            h("div", { className: "qbw-hint" },
              "黑名单优先于白名单：名单里的群 / 私聊 / 人，桥接直接不响应 —— 不回复、不触发唤醒、不写进上下文和记忆。改完点底部「保存」，重启 QQ 桥接后生效。"))),
        h("div", { className: "qbw-admin-grid" },
          h("div", { className: "qbw-admin-field" },
            h("span", null, "拉黑的人（deny.users）"),
            h(IdListEditor, {
              value: people,
              placeholder: "QQ 号，逗号分隔：12345678，87654321",
              emptyHint: "还没有人：任何人都能触发（仍受上面的白名单约束）",
              onChange: setList("users"),
            }),
            h("small", null, "无论在哪个群、还是私聊，这个 QQ 说的话都不响应")),
          h("div", { className: "qbw-admin-field" },
            h("span", null, "拉黑的群（deny.groups）"),
            h(IdListEditor, {
              value: groups,
              placeholder: "群号，逗号分隔：123456789",
              emptyHint: "还没有群：白名单里的群都能触发",
              onChange: setList("groups"),
            }),
            h("small", null, "整个群不响应；即使它在群白名单里")),
          h("div", { className: "qbw-admin-field" },
            h("span", null, "仅拦私聊（deny.private）"),
            h(IdListEditor, {
              value: privates,
              placeholder: "QQ 号，逗号分隔：12345678",
              emptyHint: "还没有人：白名单里的私聊都能触发",
              onChange: setList("private"),
            }),
            h("small", null, "⚠️ 只在私聊里不理他；他在群里照常会被回复"))),
        privateOnly.length
          ? h("div", { className: "qbw-warnbox" },
              "⚠️ 有 ", h("b", null, String(privateOnly.length)), " 个人只填在「仅拦私聊」里：他们在群里照样会被回复。",
              h("span", { style: { marginLeft: "8px" } },
                h(Btn, { kind: "qbw-btn2", onClick: () => setList("users")([...new Set([...people, ...privateOnly])]) }, `把这 ${privateOnly.length} 人加到「拉黑的人」`)))
          : null,
        ownerBlocked
          ? h("div", { className: "qbw-dangerbox" },
              "⚠️ 管理员 QQ ", h("b", null, String(ownerQQ)), " 在黑名单里：审批、私聊、管理命令都会被忽略，智能体会静默失联。",
              h("span", { style: { marginLeft: "8px" } },
                h(Btn, { kind: "qbw-btn2", onClick: () => setList("users")(people.filter((id) => id !== String(ownerQQ))) }, "把管理员移出黑名单")))
          : null,
        h("div", { className: "qbw-admin-foot" },
          h("span", { className: "qbw-hint" },
            "「拉黑的人」只拦入站：她主动发消息仍受 allow.groups / allow.private 约束；拉黑也不会删掉已经记进记忆卡的内容。")));
    }
