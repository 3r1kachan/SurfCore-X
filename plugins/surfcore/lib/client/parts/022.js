    // ── B站 → QQ 自动分享（写根 config.json 的 biliBridge，保存后需重启桥接）──
    // 放在 B站 页最上面 + 默认展开：以前埋在页面最底部、还是折叠的，
    // 用户找了半天都找不到（见 PITFALLS #21）。
    function QqShareSection({ qq, set, data, busy, setBusy, toast }) {
      const fields = QQ_BILI_SHARE_FIELDS;
      const share = data?.qqShare;
      const [shareMsg, setShareMsg] = useState("");
      const shareNow = async () => {
        if (!confirm("现在就让角色往白名单群分享一条 B站 视频？这会真的发到群里，并占用今天的一个分享名额。")) return;
        setBusy("share-now");
        setShareMsg("");
        try {
          // 先确认网关在线：SnowLuma 没起来时桥接仍会「投递成功」，但群里什么都收不到。
          const s = await api("/bridge");
          if (s?.status?.running && s.status.snowluma?.connected !== true) {
            throw new Error("SnowLuma 没连上（先启动 SnowLuma，再点这里）");
          }
          const r = await api("/bili/share-now", { method: "POST", body: { action: "share-now" } });
          if (!r.ok) throw new Error(r.error ?? r.why ?? "桥接返回失败");
          setShareMsg(`✓ 已投递：${r.card?.title ?? "一条视频"}（${r.sent ?? 0} 个群）`);
          toast(`✓ 已投递：${r.card?.title ?? "一条视频"}（${r.sent ?? 0} 个群）`);
        } catch (e) {
          // 不能只弹 toast：toast 一闪而过，「没反应」的观感就是这么来的。
          setShareMsg(`✗ ${e.message}`);
          toast(`✗ ${e.message}`);
        } finally { setBusy(""); }
      };
      return h(Section, {
        title: "定时分享视频到群（B站 → QQ）",
        note: "每天按时间点发「标题 + 链接」+ 角色短评；改完点底部「保存并重启 QQ 桥接」",
        defaultOpen: true,
      },
        h("div", { className: "qbw-hint", style: { margin: "6px 0" } },
          share
            ? `开关：${share.enabled ? "开" : "关"} · 今天最后一班 ${share.lastSlot || "—"} · 下一班 ${share.nextText || "—"} · ${(share.groupsEffective ?? []).length} 个群 · 形式：${{ text: "文本链接", miniapp: "小程序卡片（已下架）", off: "不发" }[share.cardMode] ?? "文本链接"}`
            : "状态读取中…"),
        fields.map((f) => h(Field, {
          key: f.path.join("."),
          f,
          value: getPath(qq, f.path),
          onChange: (v) => set(f.path, v),
        })),
        h("div", { className: "qbw-actions", style: { borderTop: "none", marginTop: "6px", paddingTop: "0" } },
          h(Btn, { kind: "qbw-btn2", onClick: shareNow, disabled: !!busy }, busy === "share-now" ? "发送中…" : "立即分享一次"),
          h("span", { className: "qbw-hint" }, "会真的发到白名单群；用来验证排期和卡片是否正常。")),
        shareMsg ? h("div", { className: shareMsg.startsWith("✓") ? "qbw-ok" : "qbw-err", style: { marginTop: "4px" } }, shareMsg) : null);
    }
