import React, { useEffect, useMemo, useState } from 'react';
import {
  AuthGate,
  Badge,
  ErrorBlock,
  KVRow,
  Loading,
  Notice,
  RawValue,
  SnapshotView,
  errInfo,
  slGet,
  slPost,
  useResource,
} from './widgets.jsx';
import {
  CONFIG_FIELD_LABELS,
  LIST_POLL_MS,
  buildConfigForm,
  buildConfigPatch,
  fieldKind,
  isFieldEditable,
  isMaskedValue,
  normalizeQqAccounts,
  previewValue,
  verifySavedPatch,
} from './model.js';

function labelOf(key) {
  return CONFIG_FIELD_LABELS[key] ? `${CONFIG_FIELD_LABELS[key]}（${key}）` : key;
}

/**
 * 通用配置表单：只提交用户真正改过的字段；掩码 ********、空值、非法 JSON 不提交并给字段级错误；
 * 保存后回读校验，不一致的字段明确列出。
 */
export function ConfigForm({ original, savePatch, reloadKey }) {
  const [drafts, setDrafts] = useState(() => buildConfigForm(original));
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [warning, setWarning] = useState(null);
  const [saveError, setSaveError] = useState(null);
  const [attempted, setAttempted] = useState(false);

  useEffect(() => {
    setDrafts(buildConfigForm(original));
    setAttempted(false);
    setSaveError(null);
  }, [original, reloadKey]);

  const diff = useMemo(() => buildConfigPatch(original, drafts), [original, drafts]);
  const entries = original && typeof original === 'object' && !Array.isArray(original) ? Object.entries(original) : [];

  const setField = (key, value) => {
    setNotice(null);
    setWarning(null);
    setDrafts((d) => ({ ...d, [key]: value }));
  };

  const save = async () => {
    setAttempted(true);
    setNotice(null);
    setWarning(null);
    setSaveError(null);
    if (diff.errorCount > 0) {
      setNotice({ tone: 'bad', text: `有 ${diff.errorCount} 个字段输入无效，未提交。请按字段下方的提示修正后再保存。` });
      return;
    }
    if (diff.count === 0) {
      setNotice({ tone: 'info', text: '没有修改任何字段，无需保存。' });
      return;
    }
    setBusy(true);
    try {
      const fresh = await savePatch(diff.patch);
      const bad = verifySavedPatch(diff.patch, fresh);
      if (bad.length > 0) {
        setWarning(`已提交，但回读发现以下字段与提交值不一致：${bad.join('、')}。可能被 SnowLuma 规范化或拒绝，请核对后重试或到官方 WebUI 修改。`);
      } else {
        setNotice({ tone: 'ok', text: `已保存 ${diff.count} 个修改字段，并回读校验一致：${Object.keys(diff.patch).join('、')}。` });
      }
    } catch (cause) {
      setSaveError(errInfo(cause, '保存配置失败'));
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setDrafts(buildConfigForm(original));
    setAttempted(false);
    setNotice(null);
    setWarning(null);
    setSaveError(null);
  };

  if (entries.length === 0) {
    return <div className="sc-dim">（配置为空或没有字段）</div>;
  }

  return (
    <div className="sc-qqbr-config">
      {entries.map(([key, value]) => {
        const editable = isFieldEditable(key, value);
        const id = `qqbr-cfg-${key}`;
        if (!editable) {
          const masked = isMaskedValue(value);
          return (
            <div className="sc-qqbr-field sc-qqbr-field-readonly" key={key}>
              <div className="sc-qqbr-label">{labelOf(key)}</div>
              {masked ? (
                <div className="sc-mono sc-dim">********（已隐藏；保存不会覆盖原值）</div>
              ) : (
                <RawValue value={value} />
              )}
              <div className="sc-dim sc-qqbr-field-note">
                {masked ? '密钥类字段已脱敏，只读。' : '只读：该字段不在本页可保存的白名单内，或类型未知；如需修改请到官方 WebUI。'}
              </div>
            </div>
          );
        }
        const kind = fieldKind(value);
        const draft = drafts[key];
        const err = attempted || drafts[key] !== undefined ? diff.errors[key] : undefined;
        return (
          <div className="sc-qqbr-field" key={key}>
            <label className="sc-qqbr-label" htmlFor={id}>
              {labelOf(key)}
            </label>
            {kind === 'bool' ? (
              <label className="sc-qqbr-check">
                <input id={id} type="checkbox" checked={draft === true} disabled={busy} onChange={(e) => setField(key, e.target.checked)} /> {draft === true ? '开启' : '关闭'}
              </label>
            ) : kind === 'json' ? (
              <textarea id={id} className="sc-input sc-qqbr-textarea sc-mono" rows={4} spellCheck={false} value={draft ?? ''} disabled={busy} onChange={(e) => setField(key, e.target.value)} aria-label={labelOf(key)} />
            ) : (
              <input id={id} className="sc-input" type={kind === 'number' ? 'text' : 'text'} inputMode={kind === 'number' ? 'decimal' : undefined} value={draft ?? ''} disabled={busy} onChange={(e) => setField(key, e.target.value)} aria-label={labelOf(key)} />
            )}
            {err ? (
              <div className="sc-qqbr-field-error" role="alert">
                {err}
              </div>
            ) : null}
          </div>
        );
      })}

      <div className="sc-qqbr-diff" aria-live="polite">
        {diff.errorCount > 0 ? <Badge tone="bad">{diff.errorCount} 个字段无效</Badge> : null}
        {diff.count > 0 ? <Badge tone="info">待保存 {diff.count} 项修改</Badge> : <Badge tone="muted">没有修改</Badge>}
      </div>
      {diff.count > 0 ? (
        <ul className="sc-qqbr-diff-list">
          {Object.entries(diff.patch).map(([key, value]) => (
            <li key={key}>
              <span className="sc-mono">{key}</span> → {previewValue(value)}
            </li>
          ))}
        </ul>
      ) : null}
      {notice ? <Notice tone={notice.tone === 'bad' ? 'warn' : 'info'}>{notice.text}</Notice> : null}
      {warning ? (
        <Notice tone="warn">
          <span role="alert">{warning}</span>
        </Notice>
      ) : null}
      {saveError ? <ErrorBlock error={saveError} onRetry={save} retryLabel="重试保存" /> : null}
      <div className="sc-qqbridge-actions">
        <button type="button" className="sc-btn primary" disabled={busy || diff.count === 0 || diff.errorCount > 0} onClick={save}>
          {busy ? '保存中…' : '保存修改（只提交改动字段）'}
        </button>
        <button type="button" className="sc-btn" disabled={busy} onClick={reset}>
          放弃修改
        </button>
      </div>
      <div className="sc-qqbr-hintline sc-dim">保存由后端合并到最新配置：只发送你改动的字段；脱敏字段（********）与空值不会覆盖原值。提交后会自动回读校验。</div>
    </div>
  );
}

/** 全局配置（/global-config）：与账号配置相同的安全编辑规则。 */
export function GlobalConfigSection({ authed, onGoLogin }) {
  const cfg = useResource(() => slGet('/global-config'), [authed], { enabled: authed });
  const [override, setOverride] = useState(null);
  const original = override ?? cfg.data;
  const savePatch = async (patch) => {
    await slPost('/global-config', patch);
    const fresh = await slGet('/global-config');
    setOverride(fresh);
    cfg.reload();
    return fresh;
  };
  return (
    <section className="sc-qqbridge-card" aria-label="全局配置">
      <div className="sc-qqbridge-card-head">
        <div className="sc-qqbridge-card-title">全局配置</div>
        <Badge tone="muted">/global-config</Badge>
      </div>
      <div className="sc-qqbridge-card-body">
        <AuthGate authed={authed} title="全局配置需要 SnowLuma 管理员登录" onGoLogin={onGoLogin}>
          {cfg.loading && !cfg.data ? <Loading /> : null}
          {cfg.error ? <ErrorBlock error={cfg.error} onRetry={cfg.reload} /> : null}
          {original ? <ConfigForm original={original} savePatch={savePatch} reloadKey={cfg.loadedAt} /> : null}
          {!cfg.loading && !cfg.error && cfg.data === null ? <div className="sc-dim">（后端未返回全局配置）</div> : null}
        </AuthGate>
      </div>
    </section>
  );
}

/**
 * 账号配置：左侧/上方是 QQ 账号列表（来自 /overview 的 qqList），选中后读写 /config/:uin。
 * 未登录时账号列表不可读 → 只显示登录引导。
 */
export function AccountsPanel({ authed, onGoLogin, pollMs = LIST_POLL_MS }) {
  const overview = useResource(() => slGet('/overview'), [authed], { enabled: authed, intervalMs: pollMs });
  const accounts = useMemo(() => normalizeQqAccounts(overview.data && overview.data.qqList), [overview.data]);
  const [selected, setSelected] = useState('');
  useEffect(() => {
    if (accounts.length === 0) return;
    if (!selected || !accounts.some((a) => a.uin === selected)) {
      const first = accounts.find((a) => a.uin);
      if (first) setSelected(first.uin);
    }
  }, [accounts, selected]);
  const current = accounts.find((a) => a.uin === selected) || null;
  const cfg = useResource(() => (selected ? slGet(`/config/${encodeURIComponent(selected)}`) : Promise.resolve(null)), [authed, selected], { enabled: authed && Boolean(selected) });
  const [override, setOverride] = useState(null);
  useEffect(() => {
    setOverride(null);
  }, [selected, cfg.loadedAt]);
  const original = override ?? cfg.data;

  const savePatch = async (patch) => {
    await slPost(`/config/${encodeURIComponent(selected)}`, patch);
    const fresh = await slGet(`/config/${encodeURIComponent(selected)}`);
    setOverride(fresh);
    cfg.reload();
    return fresh;
  };

  return (
    <div className="sc-qqbr-panel" data-qqbr-panel="accounts">
      <AuthGate authed={authed} title="账号配置需要 SnowLuma 管理员登录" onGoLogin={onGoLogin}>
        {overview.error ? <ErrorBlock error={overview.error} onRetry={overview.reload} /> : null}
        {overview.loading && !overview.data ? <Loading /> : null}
        {overview.data ? (
          <section className="sc-qqbridge-card" aria-label="QQ 账号列表">
            <div className="sc-qqbridge-card-head">
              <div className="sc-qqbridge-card-title">QQ 账号（来自 /overview 的 qqList）</div>
              <Badge tone="muted">{accounts.length} 个</Badge>
            </div>
            <div className="sc-qqbridge-card-body">
              {accounts.length === 0 ? (
                <Notice tone="info">SnowLuma 未报告任何 QQ 账号。请先在官方 QQ 客户端登录 QQ，并在「官方 WebUI」的进程注入里把 SnowLuma 加载到该 QQ 进程；之后这里会出现可配置的账号。</Notice>
              ) : (
                <div className="sc-qqbr-account-list" role="tablist" aria-label="选择 QQ 账号">
                  {accounts.map((a) => (
                    <button
                      key={a.key}
                      type="button"
                      role="tab"
                      aria-selected={a.uin === selected}
                      className={a.uin === selected ? 'sc-btn primary sc-qqbr-account' : 'sc-btn sc-qqbr-account'}
                      disabled={!a.uin}
                      onClick={() => setSelected(a.uin)}
                    >
                      <span className="sc-mono">{a.uin || '（无 QQ 号）'}</span>
                      {a.nickname ? <span> · {a.nickname}</span> : null}
                      {a.online === true ? ' · 在线' : a.online === false ? ' · 离线' : ''}
                    </button>
                  ))}
                </div>
              )}
              {overview.data && Array.isArray(overview.data.partialErrors) ? null : null}
              {overview.data && overview.data.partialErrors ? (
                <Notice tone="warn">
                  部分上游数据读取失败：<span className="sc-mono">{previewValue(overview.data.partialErrors, 200)}</span>。其余分区仍可正常使用。
                </Notice>
              ) : null}
            </div>
          </section>
        ) : null}

        {selected ? (
          <section className="sc-qqbridge-card" aria-label="账号配置编辑">
            <div className="sc-qqbridge-card-head">
              <div className="sc-qqbridge-card-title">
                账号配置 <span className="sc-mono">{selected}</span>
              </div>
              <Badge tone="muted">/config/{selected}</Badge>
            </div>
            <div className="sc-qqbridge-card-body">
              {current ? (
                <div className="sc-qqbr-account-meta">
                  <Badge tone={current.online === true ? 'ok' : current.online === false ? 'bad' : 'muted'}>{current.online === true ? 'QQ 在线' : current.online === false ? 'QQ 离线' : '在线状态未知'}</Badge>
                </div>
              ) : null}
              {cfg.error ? <ErrorBlock error={cfg.error} onRetry={cfg.reload} /> : null}
              {cfg.loading && !cfg.data ? <Loading /> : null}
              {original ? <ConfigForm original={original} savePatch={savePatch} reloadKey={cfg.loadedAt} /> : null}
              {!cfg.loading && !cfg.error && cfg.data === null ? <div className="sc-dim">（该账号的配置为空）</div> : null}
              <details className="sc-qqbr-details">
                <summary>查看上游原始配置（已脱敏）</summary>
                <SnapshotView data={cfg.data} />
              </details>
            </div>
          </section>
        ) : null}
      </AuthGate>
      <GlobalConfigSection authed={authed} onGoLogin={onGoLogin} />
    </div>
  );
}

export default AccountsPanel;
