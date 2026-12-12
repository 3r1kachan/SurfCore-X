    // ── 对齐表里的「称呼」单元格 ─────────────────────────────────────────────
    // 称呼是管理员点名：以后 QQ / B站 都只用这个叫法，不再用群名片 / B站昵称。
    // 每行独立组件，才有自己的未保存状态（改一行、按 Enter 或点保存就写回）。
    function AliasCell({ link, onSave, busy, disabled }) {
      const current = String(link?.label ?? "");
      const [value, setValue] = useState(current);
      useEffect(() => { setValue(current); }, [current]);
      const dirty = value.trim() !== current.trim();
      const commit = () => { if (dirty && !busy && !disabled) onSave(link.id, value.trim()); };
      return h("div", { style: { display: "flex", gap: "4px", alignItems: "center", flexWrap: "wrap" } },
        h("input", {
          className: "qbw-input",
          style: { minWidth: "110px", width: "120px" },
          placeholder: disabled ? "重启 DSH 后可设" : "设个称呼",
          value,
          disabled: !!disabled,
          onChange: (e) => setValue(e.target.value),
          onKeyDown: (e) => { if (e.key === "Enter") commit(); },
        }),
        dirty && !disabled ? h(Btn, { kind: "qbw-btn2", onClick: commit, disabled: !!busy }, "保存") : null);
    }
