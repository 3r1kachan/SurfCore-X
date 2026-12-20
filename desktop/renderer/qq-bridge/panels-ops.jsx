import React, { useEffect, useMemo, useState } from 'react';
import { formatTime } from '../api.js';
import {
  AuthGate,
  Badge,
  BoolBadge,
  ConfirmButton,
  ErrorBlock,
  Loading,
  Notice,
  RawValue,
  SnapshotView,
  errInfo,
  slGet,
  slPost,
  useAction,
  useResource,
} from './widgets.jsx';
import {
  LIST_POLL_MS,
  LOG_POLL_MS,
  buildLogQuery,
  normalizeActions,
  normalizeLogFilters,
  normalizeLogs,
  normalizeProcesses,
  previewValue,
} from './model.js';

// ── 进程注入 ────────────────────────────────────────────────────────────────

const PROC_ACTIONS = {
  load: { label: '加载', title: '确认把 SnowLuma 加载到该 QQ 进程？', body: '加载会向该 QQ 进程注入 SnowLuma 运行时，OneBot 端口就绪后桥接才会工作。请确认 PID 属于你自己的 QQ 进程。', confirmLabel: '确认加载', danger: false },
  unload: { label: '卸载', title: '确认从该 QQ 进程卸载 SnowLuma？', body: '卸载后该 QQ 的 OneBot 连接会断开，QQ 桥接停止工作，直到重新加载。', confirmLabel: '确认卸载', danger: true },
  refresh: { label: '刷新注入状态', title: '确认刷新该进程的注入状态？', body: '刷新会让 SnowLuma 重新检查该 QQ 进程的注入/连接状态，不会关闭 QQ。', confirmLabel: '确认刷新', danger: false },
};

function ProcessRow({ proc, onChanged }) {
  const action = useAction();
  const [okText, setOkText] = useState('');
  const run = async (kind) => {
    setOkText('');
    const result = await action.run(() => slPost(`/processes/${encodeURIComponent(proc.pid)}/${kind}`, {}), `${PROC_ACTIONS[kind].label}失败`);
    if (result.ok) {
      setOkText(`${PROC_ACTIONS[kind].label}成功：${previewValue(result.value ?? {}, 160)}`);
      if (onChanged) onChanged();
      return;
    }
    throw result.error || new Error('操作失败');
  };
  return (
    <div className="sc-qqbr-proc" data-pid={proc.pid}>
      <div className="sc-qqbr-proc-head">
        <span className="sc-mono">PID {proc.pid || '—'}</span>
        {proc.name ? <span className="sc-qqbr-proc-name">{proc.name}</span> : null}
        <BoolBadge value={proc.loaded} trueText="已加载" falseText="未加载" />
        {proc.account ? <Badge tone="muted">QQ {proc.account}</Badge> : null}
      </div>
      {proc.pid ? (
        <div className="sc-qqbridge-actions">
          {['load', 'unload', 'refresh'].map((kind) => {
            const meta = PROC_ACTIONS[kind];
            return (
              <ConfirmButton
                key={kind}
                label={meta.label}
                title={meta.title}
                body={meta.body}
                confirmLabel={meta.confirmLabel}
                danger={meta.danger}
                disabled={action.busy}
                onConfirm={() => run(kind)}
              />
            );
          })}
        </div>
      ) : (
        <div className="sc-dim">该条目缺少有效 PID，无法执行注入操作。</div>
      )}
      {okText ? <Notice tone="info">{okText}</Notice> : null}
      {action.error ? <ErrorBlock error={action.error} /> : null}
    </div>
  );
}

/** 进程注入：GET /overview 的 processes + POST /processes/:pid/{load|unload|refresh}（全部需确认）。 */
export function ProcessesPanel({ authed, onGoLogin, pollMs = LIST_POLL_MS }) {
  const overview = useResource(() => slGet('/overview'), [authed], { enabled: authed, intervalMs: pollMs });
  const processes = useMemo(() => normalizeProcesses(overview.data && overview.data.processes), [overview.data]);
  return (
    <div className="sc-qqbr-panel" data-qqbr-panel="processes">
      <AuthGate authed={authed} title="进程注入需要 SnowLuma 管理员登录" onGoLogin={onGoLogin}>
        <section className="sc-qqbridge-card" aria-label="QQ 进程注入">
          <div className="sc-qqbridge-card-head">
            <div className="sc-qqbridge-card-title">QQ 进程（SnowLuma 注入）</div>
            <Badge tone="muted">{processes.length} 个</Badge>
          </div>
          <div className="sc-qqbridge-card-body">
            <div className="sc-qqbridge-note">SnowLuma 只能加载到<strong>已经登录 QQ 的官方客户端进程</strong>。先启动官方 QQ 并登录，再在这里加载；QQ 登录本身不在本页完成。</div>
            {overview.error ? <ErrorBlock error={overview.error} onRetry={overview.reload} /> : null}
            {overview.loading && !overview.data ? <Loading /> : null}
            {overview.data && processes.length === 0 ? (
              <Notice tone="info">SnowLuma 未报告任何 QQ 进程。请先启动并登录官方 QQ 客户端，然后点击「刷新」。</Notice>
            ) : null}
            {processes.map((proc) => (
              <ProcessRow key={proc.key} proc={proc} onChanged={overview.reload} />
            ))}
            <div className="sc-qqbridge-actions">
              <button type="button" className="sc-btn" onClick={() => overview.reload()}>
                刷新列表
              </button>
            </div>
            {overview.data && overview.data.partialErrors ? (
              <Notice tone="warn">部分上游数据读取失败：<span className="sc-mono">{previewValue(overview.data.partialErrors, 200)}</span></Notice>
            ) : null}
          </div>
        </section>
      </AuthGate>
    </div>
  );
}

// ── 日志 ────────────────────────────────────────────────────────────────────

const LEVELS = ['', 'error', 'warn', 'info', 'debug'];

/** 日志：GET /logs?level&account&limit，每 5 秒轮询；筛选改动后立即生效；清空仅清本地视图。 */
export function LogsPanel({ authed, onGoLogin, pollMs = LOG_POLL_MS }) {
  const [level, setLevel] = useState('');
  const [account, setAccount] = useState('');
  const [limit, setLimit] = useState(100);
  const [applied, setApplied] = useState(() => normalizeLogFilters({ level: '', account: '', limit: 100 }));
  const [paused, setPaused] = useState(false);
  const query = buildLogQuery(applied);
  const logs = useResource(() => slGet(`/logs?${query}`), [authed, query, paused], { enabled: authed && !paused, intervalMs: pollMs });
  const lines = useMemo(() => normalizeLogs(logs.data), [logs.data]);

  useEffect(() => {
    // 未认证时不请求；重新登录后按当前筛选立即拉取。
  }, [authed]);

  const apply = (event) => {
    if (event && event.preventDefault) event.preventDefault();
    setApplied(normalizeLogFilters({ level, account, limit }));
  };
  const clearFilters = () => {
    setLevel('');
    setAccount('');
    setLimit(100);
    setApplied(normalizeLogFilters({ level: '', account: '', limit: 100 }));
  };

  return (
    <div className="sc-qqbr-panel" data-qqbr-panel="logs">
      <AuthGate authed={authed} title="日志需要 SnowLuma 管理员登录" onGoLogin={onGoLogin}>
        <section className="sc-qqbridge-card" aria-label="SnowLuma 日志">
          <div className="sc-qqbridge-card-head">
            <div className="sc-qqbridge-card-title">SnowLuma 日志</div>
            <Badge tone={paused ? 'muted' : 'ok'}>{paused ? '已暂停轮询' : '自动刷新 5s'}</Badge>
          </div>
          <div className="sc-qqbridge-card-body">
            <form className="sc-qqbr-logbar" onSubmit={apply}>
              <label className="sc-qqbr-field">
                <span className="sc-qqbr-label">级别</span>
                <select className="sc-select" value={level} onChange={(e) => setLevel(e.target.value)} aria-label="日志级别">
                  {LEVELS.map((lv) => (
                    <option key={lv || 'all'} value={lv}>
                      {lv || '全部级别'}
                    </option>
                  ))}
                </select>
              </label>
              <label className="sc-qqbr-field">
                <span className="sc-qqbr-label">账号（QQ 号）</span>
                <input className="sc-input" type="text" inputMode="numeric" value={account} maxLength={20} onChange={(e) => setAccount(e.target.value)} placeholder="留空 = 全部账号" aria-label="按账号筛选日志" />
              </label>
              <label className="sc-qqbr-field">
                <span className="sc-qqbr-label">条数</span>
                <select className="sc-select" value={String(limit)} onChange={(e) => setLimit(Number(e.target.value))} aria-label="日志条数">
                  {[50, 100, 200, 500].map((n) => (
                    <option key={n} value={String(n)}>
                      {n} 条
                    </option>
                  ))}
                </select>
              </label>
              <div className="sc-qqbridge-actions">
                <button type="submit" className="sc-btn primary">
                  应用筛选
                </button>
                <button type="button" className="sc-btn" onClick={clearFilters}>
                  清空筛选
                </button>
                <button type="button" className="sc-btn" onClick={() => setPaused((p) => !p)}>
                  {paused ? '恢复轮询' : '暂停轮询'}
                </button>
                <button type="button" className="sc-btn" onClick={() => logs.reload()} disabled={paused}>
                  立即刷新
                </button>
              </div>
            </form>
            <div className="sc-qqbr-hintline sc-dim">
              当前查询：<span className="sc-mono">/logs?{query}</span>。「清空筛选」只重置本页筛选条件，不会删除 SnowLuma 的日志文件；清空日志文件请在官方 WebUI 操作。日志正文由后端脱敏（令牌/密码类字段显示为 ********）。
            </div>
            {logs.error ? <ErrorBlock error={logs.error} onRetry={logs.reload} /> : null}
            {logs.loading && !logs.data ? <Loading /> : null}
            {logs.data !== null && lines.length === 0 ? <Notice tone="info">当前筛选条件下没有日志。</Notice> : null}
            {lines.length > 0 ? (
              <ol className="sc-qqbr-logs" aria-label="日志列表">
                {lines.map((line) => (
                  <li key={line.key} className={`sc-qqbr-log sc-qqbr-log-${line.level || 'none'}`}>
                    <span className="sc-qqbr-log-time sc-mono">{line.time !== '' ? formatTime(line.time) : '—'}</span>
                    {line.level ? <span className="sc-qqbr-log-level">{line.level}</span> : null}
                    {line.account ? <span className="sc-qqbr-log-account sc-mono">{line.account}</span> : null}
                    <span className="sc-qqbr-log-text">{line.text}</span>
                  </li>
                ))}
              </ol>
            ) : null}
            {logs.loadedAt ? <div className="sc-dim sc-qqbr-hintline">最近一次成功读取：{formatTime(logs.loadedAt)}</div> : null}
          </div>
        </section>
      </AuthGate>
    </div>
  );
}

// ── 调试 ────────────────────────────────────────────────────────────────────

/** 调试：动作列表来自 /debug/actions；只读动作直接执行（仍确认）；写动作高风险，额外勾选并带 confirm:true；类型未知首版禁用。 */
export function DebugPanel({ authed, onGoLogin }) {
  const actionsRes = useResource(() => slGet('/debug/actions'), [authed], { enabled: authed });
  const actions = useMemo(() => normalizeActions(actionsRes.data), [actionsRes.data]);
  const [selectedId, setSelectedId] = useState('');
  const [paramsText, setParamsText] = useState('{}');
  const [ack, setAck] = useState(false);
  const [result, setResult] = useState(null);
  const action = useAction();

  useEffect(() => {
    if (actions.length === 0) return;
    if (!selectedId || !actions.some((a) => a.id === selectedId)) setSelectedId(actions[0].id);
  }, [actions, selectedId]);

  const selected = actions.find((a) => a.id === selectedId) || null;
  const declaredKeys = selected && selected.params ? Object.keys(selected.params) : null;
  const isWrite = selected && selected.type === 'write';
  const unknown = !selected || selected.type === 'unknown';

  const parseParams = () => {
    let parsed;
    try {
      parsed = JSON.parse(paramsText === '' ? '{}' : paramsText);
    } catch {
      return { error: '参数不是合法 JSON：请检查引号、逗号与括号。' };
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { error: '参数必须是 JSON 对象（例如 {"key":"value"}）。' };
    if (declaredKeys) {
      const unknownKeys = Object.keys(parsed).filter((k) => !declaredKeys.includes(k));
      if (unknownKeys.length > 0) return { error: `参数包含该动作未声明的字段：${unknownKeys.join('、')}。允许的字段：${declaredKeys.length ? declaredKeys.join('、') : '（无，请留空对象 {}）'}` };
    }
    return { params: parsed };
  };

  const invoke = async () => {
    if (!selected) throw errInfo({ code: 'qqbr.no-action', error: '请先选择一个调试动作', hint: '从动作列表中选择后重试。' });
    if (isWrite && !ack) throw errInfo({ code: 'qqbr.ack-required', error: '写动作需要先勾选确认', hint: '勾选「我了解这是写操作」后再执行。' });
    const { params, error } = parseParams();
    if (error) throw errInfo({ code: 'qqbr.bad-params', error, hint: '修正 JSON 参数后重试；不确定字段请查看该动作的参数声明。' });
    const body = { action: selected.id, params };
    if (isWrite) body.confirm = true;
    setResult(null);
    const out = await slPost('/debug/invoke', body);
    setResult({ action: selected.id, at: Date.now(), data: out });
    return out;
  };

  const onSelect = (id) => {
    setSelectedId(id);
    setParamsText('{}');
    setAck(false);
    setResult(null);
    action.setError(null);
  };

  return (
    <div className="sc-qqbr-panel" data-qqbr-panel="debug">
      <AuthGate authed={authed} title="调试需要 SnowLuma 管理员登录" onGoLogin={onGoLogin}>
        <section className="sc-qqbridge-card" aria-label="调试动作">
          <div className="sc-qqbridge-card-head">
            <div className="sc-qqbridge-card-title">调试（直接调用 SnowLuma 动作）</div>
            <Badge tone="warn">高风险</Badge>
          </div>
          <div className="sc-qqbridge-card-body">
            <Notice tone="warn">调试动作可能向 QQ 发送消息、踢人/禁言、修改群或账号状态，后果真实且不可撤销。首版只允许执行 SnowLuma 自己声明为只读（read）或写（write）的动作；类型未知的动作禁用。不确定时请到「官方 WebUI」操作。</Notice>
            {actionsRes.error ? <ErrorBlock error={actionsRes.error} onRetry={actionsRes.reload} /> : null}
            {actionsRes.loading && !actionsRes.data ? <Loading /> : null}
            {actionsRes.data !== null && actions.length === 0 ? <Notice tone="info">SnowLuma 未返回任何可执行的调试动作。</Notice> : null}
            {actions.length > 0 ? (
              <div className="sc-qqbr-actions-list" role="radiogroup" aria-label="调试动作列表">
                {actions.map((a) => (
                  <label key={a.id} className={a.id === selectedId ? 'sc-qqbr-action sc-qqbr-action-active' : 'sc-qqbr-action'}>
                    <input type="radio" name="qqbr-debug-action" value={a.id} checked={a.id === selectedId} onChange={() => onSelect(a.id)} />
                    <span className="sc-mono">{a.id}</span>
                    <Badge tone={a.type === 'write' ? 'bad' : a.type === 'read' ? 'ok' : 'warn'}>{a.type === 'write' ? '写操作 · 高风险' : a.type === 'read' ? '只读' : '类型未知 · 禁用'}</Badge>
                    {a.description ? <span className="sc-qqbr-action-desc">{a.description}</span> : null}
                  </label>
                ))}
              </div>
            ) : null}
          </div>
        </section>

        {selected ? (
          <section className="sc-qqbridge-card" aria-label="执行调试动作">
            <div className="sc-qqbridge-card-head">
              <div className="sc-qqbridge-card-title">
                执行动作 <span className="sc-mono">{selected.id}</span>
              </div>
              <Badge tone={selected.type === 'write' ? 'bad' : selected.type === 'read' ? 'ok' : 'warn'}>{selected.type === 'write' ? '写操作 · 高风险' : selected.type === 'read' ? '只读' : '类型未知'}</Badge>
            </div>
            <div className="sc-qqbridge-card-body">
              {unknown ? (
                <Notice tone="warn">该动作未被 SnowLuma 声明为只读或写操作，SurfCore 首版禁止调用。请到「官方 WebUI」的调试页面执行。</Notice>
              ) : null}
              {declaredKeys ? (
                <div className="sc-qqbr-hintline sc-dim">
                  声明的参数字段：{declaredKeys.length ? declaredKeys.map((k) => `${k}（${previewValue(selected.params[k], 40)}）`).join('、') : '无（留空对象 {}）'}
                </div>
              ) : null}
              <label className="sc-qqbr-field">
                <span className="sc-qqbr-label">JSON 参数</span>
                <textarea className="sc-input sc-qqbr-textarea sc-mono" rows={5} spellCheck={false} value={paramsText} disabled={action.busy || unknown} onChange={(e) => setParamsText(e.target.value)} aria-label="调试动作 JSON 参数" />
              </label>
              {isWrite ? (
                <label className="sc-qqbr-check sc-qqbr-check-danger">
                  <input type="checkbox" checked={ack} disabled={action.busy} onChange={(e) => setAck(e.target.checked)} /> 我了解这是写操作，会对真实 QQ 账号/群产生后果，确认执行
                </label>
              ) : null}
              <div className="sc-qqbridge-actions">
                {unknown ? (
                  <button type="button" className="sc-btn" disabled>
                    类型未知，已禁用
                  </button>
                ) : (
                  <ConfirmButton
                    label={isWrite ? '执行写动作（高风险）' : '执行只读动作'}
                    title={isWrite ? '确认执行写动作？' : '确认执行只读动作？'}
                    body={
                      isWrite
                        ? `动作 ${selected.id} 会修改真实状态。参数：${previewValue(paramsText, 200)}。${ack ? '' : '（尚未勾选写操作确认，执行会被拒绝）'}`
                        : `动作 ${selected.id} 只读取信息。参数：${previewValue(paramsText, 200)}。`
                    }
                    confirmLabel={isWrite ? '确认执行写动作' : '确认执行'}
                    danger={isWrite}
                    disabled={action.busy || (isWrite && !ack)}
                    onConfirm={() => invoke().catch((cause) => { throw cause; })}
                  />
                )}
                <button
                  type="button"
                  className="sc-btn"
                  disabled={action.busy}
                  onClick={() => {
                    setParamsText('{}');
                    setResult(null);
                    action.setError(null);
                  }}
                >
                  重置参数
                </button>
              </div>
              {action.error ? <ErrorBlock error={action.error} /> : null}
            </div>
          </section>
        ) : null}

        {result ? (
          <section className="sc-qqbridge-card" aria-label="调试结果">
            <div className="sc-qqbridge-card-head">
              <div className="sc-qqbridge-card-title">
                执行结果 <span className="sc-mono">{result.action}</span>
              </div>
              <Badge tone="ok">成功</Badge>
            </div>
            <div className="sc-qqbridge-card-body">
              <div className="sc-dim sc-qqbr-hintline">{formatTime(result.at)}</div>
              {result.data && typeof result.data === 'object' && !Array.isArray(result.data) ? <SnapshotView data={result.data} /> : <RawValue value={result.data} />}
            </div>
          </section>
        ) : null}
      </AuthGate>
    </div>
  );
}
