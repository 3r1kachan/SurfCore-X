    const SETTINGS_GROUPS = [
      ["角色与互动", ["characters", "purpose", "companion", "memory"]],
      ["平台接入", ["qq", "bili", "watch", "mc"]],
      ["运行管理", ["wake", "voice", "tokens", "modules"]],
      ["工具与维护", ["tools", "advanced", "diag"]],
    ];

    function SettingsNavigation({ tab, onChange, tabs }) {
      const labels = Object.fromEntries(tabs);
      // 横向一条：概览在最前，其余按 SETTINGS_GROUPS 的顺序摊平；组标题只在窄屏下拉里保留。
      const order = ["overview", ...SETTINGS_GROUPS.flatMap(([, ids]) => ids)];
      const ids = [...new Set(order)].filter((id) => labels[id]);
      return h("nav", { className: "qbw-tabs", role: "tablist", "aria-label": "SurfCore-X 设置导航" },
        ids.map((id) => h("button", {
          key: id,
          type: "button",
          role: "tab",
          "aria-selected": tab === id ? "true" : "false",
          className: `qbw-tab${tab === id ? " on" : ""}`,
          onClick: () => onChange(id),
        }, labels[id])));
    }

    function SettingsHeader({ overview, dirty, busy, loadFailed, qqEnabled, savedAt, save, reset, reload, toastText }) {
      const bridge = overview?.bridge;
      const bili = overview?.bili;
      const start = overview?.platformStart;
      const states = [
        ["QQ", start?.qq === false ? "已关闭" : !overview ? "状态未知" : !bridge?.running ? "未运行" : bridge.ok ? "运行中" : "待检查"],
        ["B站", start?.bili === false ? "已关闭" : !overview ? "状态未知" : bili?.available ? "可用" : "不可用"],
        ["生物钟", start?.bili === false ? "已关闭" : !overview ? "状态未知" : overview.scheduler?.running ? "运行中" : "未运行"],
      ];
      const stateText = busy === "save" ? "正在保存…" : dirty ? "有未保存的改动" : loadFailed ? "配置读取失败" : "无未保存改动";
      return h("header", { className: "qbw-head" },
        h("div", null, h("h2", { className: "qbw-title" }, "SurfCore-X"),
          h("p", { className: "qbw-sub" }, "基于SurfCore开发的模块化QQ养鱼插件")),
        h("div", { className: "qbw-head-right" },
          h("div", { className: "qbw-dots", "aria-label": "运行状态" }, states.map(([name, state]) =>
            h("span", { key: name, className: `qbw-dot ${state === "运行中" || state === "可用" ? "ok" : state === "待检查" || state === "不可用" ? "warn" : ""}` },
              h("i", { "aria-hidden": true }), `${name} · ${state}`))),
          h("div", { className: "qbw-head-actions" },
            h("span", { className: "qbw-head-state", role: "status" }, toastText || stateText),
            h(Btn, { onClick: () => save(false), disabled: !!busy || !dirty }, "保存"),
            h(Btn, { kind: "qbw-btn2", onClick: () => save(true), disabled: !!busy || !qqEnabled, title: qqEnabled ? undefined : "在 QQ 设置中打开启动开关后可重启" }, "保存并重启 QQ 桥接"),
            h(Btn, { kind: "qbw-btn2", onClick: reset, disabled: !!busy || !dirty }, "撤销改动"),
            h(Btn, { kind: "qbw-btn2", onClick: reload, disabled: !!busy }, "重新读取"))));
    }

    function settingsIssue({ action, cause, code, hint }) {
      return { ok: false, code: cause?.code || code, error: `${action}：${cause?.message || cause?.error || "未知错误"}`, hint: cause?.hint || hint };
    }

    function SettingsFeedback({ issue }) {
      return issue ? h("div", { className: "qbw-dangerbox qbw-settings-issue", role: "alert" },
        h("strong", null, issue.error), h("div", null, issue.hint)) : null;
    }
