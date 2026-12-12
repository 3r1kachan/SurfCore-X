    // ── 平台启动开关（2026-10-24 用户要求）──────────────────────────────────
    // 不是所有用户都想同时开 QQ 和 B站。开关放在各自标签页顶部：
    //   · 开 = DSH 启动时自动拉起该平台，并纳入「一键启动」；
    //   · 关 = 不自动启动、不被「一键启动」带上；保存后宿主会停掉正在跑的那一边。
    // 唯一真相是合体层 config.json 的 platforms.start.{qq,bili}（不是两份配置各存一份）。
    function PlatformStartCard({ platform, hint, enabled, onChange, running, overview }) {
      const start = overview?.platformStart ?? {};
      const savedEnabled = start[platform] !== false;
      const nextEnabled = enabled !== false;
      const pending = nextEnabled !== savedEnabled;
      return h("div", { className: "qbw-card", style: { marginBottom: "10px" } },
        h("h4", null, `${platform === "qq" ? "QQ" : "B站"} 启动`),
        h(Row, {
          label: "是否启动",
          hint,
        }, h("input", {
          type: "checkbox",
          checked: nextEnabled,
          onChange: (e) => onChange(e.target.checked),
        })),
        h("div", { className: "qbw-hint" },
          pending
            ? `改动还没保存：保存后会${nextEnabled ? "启动并纳入「一键启动」" : "停掉正在运行的一边，也不再参与「一键启动」"}。`
            : nextEnabled
              ? (savedEnabled && running ? "当前：运行中" : "当前：未运行；可在「概览」点单平台启动或「一键启动」。")
              : "当前：已关闭；不会被「一键启动」带上。"));
    }
