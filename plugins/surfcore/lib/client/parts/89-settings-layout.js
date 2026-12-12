    const SETTINGS_GROUPS = [
      ["角色与互动", ["characters", "purpose", "companion", "memory"]],
      ["平台接入", ["qq", "bili", "watch", "mc"]],
      ["运行管理", ["wake", "voice", "tokens", "modules"]],
      ["工具与维护", ["tools", "advanced", "diag"]],
    ];

    function SettingsNavigation({ tab, onChange, tabs }) {
      const labels = Object.fromEntries(tabs);
      const item = (id) => h("button", {
        key: id, type: "button", className: `qbw-tab${tab === id ? " on" : ""}`,
        "aria-current": tab === id ? "page" : undefined,
        onClick: () => onChange(id),
      }, labels[id]);
      return h("nav", { className: "qbw-tabs", "aria-label": "SurfCore-X 设置导航" },
        h("div", { className: "qbw-nav-desktop" }, item("overview"),
          SETTINGS_GROUPS.map(([title, ids]) => h("div", { key: title, className: "qbw-nav-group" },
            h("div", { className: "qbw-nav-caption" }, title), ids.map(item)))),
        h("select", { className: "qbw-select qbw-nav-compact", "aria-label": "切换设置页面", value: tab, onChange: (e) => onChange(e.target.value) },
          h("option", { value: "overview" }, labels.overview),
          SETTINGS_GROUPS.map(([title, ids]) => h("optgroup", { label: title, key: title },
            ids.map((id) => h("option", { value: id, key: id }, labels[id]))))));
    }

    function SettingsHeader({ overview }) {
      const bridge = overview?.bridge;
      const bili = overview?.bili;
      const start = overview?.platformStart;
      const states = [
        ["QQ", start?.qq === false ? "已关闭" : !overview ? "状态未知" : !bridge?.running ? "未运行" : bridge.ok ? "运行中" : "待检查"],
        ["B站", start?.bili === false ? "已关闭" : !overview ? "状态未知" : bili?.available ? "可用" : "不可用"],
        ["生物钟", start?.bili === false ? "已关闭" : !overview ? "状态未知" : overview.scheduler?.running ? "运行中" : "未运行"],
      ];
      return h("header", { className: "qbw-head" },
        h("div", null, h("h2", { className: "qbw-title" }, "SurfCore-X"),
          h("p", { className: "qbw-sub" }, "插件设置")),
        h("div", { className: "qbw-dots", "aria-label": "运行状态" }, states.map(([name, state]) =>
          h("span", { key: name, className: `qbw-dot ${state === "运行中" || state === "可用" ? "ok" : state === "待检查" || state === "不可用" ? "warn" : ""}` },
            h("i", { "aria-hidden": true }), `${name} · ${state}`))));
    }

    function settingsIssue({ action, cause, code, hint }) {
      return { ok: false, code: cause?.code || code, error: `${action}：${cause?.message || cause?.error || "未知错误"}`, hint: cause?.hint || hint };
    }

    function SettingsFeedback({ issue }) {
      return issue ? h("div", { className: "qbw-dangerbox qbw-settings-issue", role: "alert" },
        h("strong", null, issue.error), h("div", null, issue.hint)) : null;
    }

    function SettingsFooter({ dirty, busy, loadFailed, qqEnabled, save, reset, reload, toastText }) {
      return h("footer", { className: "qbw-foot" },
        h("div", { className: "qbw-foot-state", role: "status" },
          h("strong", { className: dirty ? "qbw-dirty" : undefined }, busy === "save" ? "正在保存…" : dirty ? "有未保存的改动" : loadFailed ? "配置读取失败" : "无未保存改动"),
          toastText ? h("span", null, toastText) : null),
        h("div", { className: "qbw-foot-actions" },
          h(Btn, { onClick: () => save(false), disabled: !!busy || !dirty }, "保存"),
          h(Btn, { kind: "qbw-btn2", onClick: () => save(true), disabled: !!busy || !qqEnabled, title: qqEnabled ? undefined : "在 QQ 设置中打开启动开关后可重启" }, "保存并重启 QQ 桥接"),
          h(Btn, { kind: "qbw-btn2", onClick: reset, disabled: !!busy || !dirty }, "撤销改动"),
          h(Btn, { kind: "qbw-btn2", onClick: reload, disabled: !!busy }, "重新读取")));
    }
