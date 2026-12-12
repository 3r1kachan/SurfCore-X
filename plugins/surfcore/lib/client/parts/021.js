    // ── B站自动化：今天用了多少（只读）──────────────────────────────────
    function AutomationCard({ data, onRefresh, busy }) {
      const u = data?.usage ?? {};
      const L = data?.limits ?? {};
      const mine = u.mine ?? {};
      const capText = (n) => (Number(n) > 0 ? n : "不限");
      const kindLine = (data?.dynamics?.kinds ?? []).map((k) => `${k.label}${k.postedAt ? "✓" : k.enabled ? "·" : "关"}`).join("  ");
      const kv = (label, value) => h("div", { className: "qbw-kv", key: label },
        h("span", null, label), h("span", null, value));
      return h("div", { className: "qbw-card" },
        h("div", { style: { display: "flex", alignItems: "center", gap: "8px" } },
          h("h4", { style: { margin: 0 } }, "今天（只读）"),
          h(Btn, { kind: "qbw-btn2", onClick: onRefresh, disabled: !!busy }, "刷新")),
        data?.ok === false
          ? h("div", { className: "qbw-err" }, `自动化快照读取不到（重启 DSH 后 /bili/automation 才可用）：${data.error ?? ""}`)
          : data
            ? h("div", { style: { marginTop: "6px" } },
            kv("普通评论", `${u.comment ?? 0} / ${capText(L.daily)}`),
            kv("回找我的人", `${u.reply ?? 0} / ${capText(L.replyDaily)}`),
            kv("主动搭话", `${u.ta ?? 0} / ${capText(L.taDaily)}`),
            kv("动态回复", `一类 ${mine.best ?? 0} · 二创 ${mine.game ?? 0} · 动漫 ${mine.anime ?? 0} · 游戏 ${mine.gaming ?? 0}（每类 ${capText(L.mineDaily)}）`),
            kv("分享型", `${data.share?.used ?? 0} / ${data.share?.daily ?? "?"}`),
            h("div", { className: "qbw-hint", style: { marginTop: "6px" } }, `四类动态：${kindLine || "—"}`),
            h("div", { className: "qbw-hint" }, `下一类：${data.dynamics?.next ? `${data.dynamics.next.label} ${data.dynamics.next.slotText}` : "—"}`),
            h("div", { className: "qbw-hint" },
              `QQ 分享：${data.qqShare?.enabled ? `下一班 ${data.qqShare.nextText ?? "—"} → ${(data.qqShare.groupsEffective ?? []).length} 个群` : "已关"}`))
          : h("div", { className: "qbw-hint" }, "读取中…"));
    }
