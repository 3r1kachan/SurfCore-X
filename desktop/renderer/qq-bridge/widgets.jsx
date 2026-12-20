import React, { useCallback, useEffect, useRef, useState } from 'react';
import { formatTime, getJson, postJson, safeJson } from '../api.js';
import {
  LOCK_MS,
  computeLockedUntil,
  describeError,
  formatCountdown,
  isPlainObjectValue,
  validatePasswordStep,
  validateSecondStep,
} from './model.js';

// ── 接口与错误 ────────────────────────────────────────────────────────────────

export const SL_API = '/dsh-surfcore/api/snowluma';

/** GET /dsh-surfcore/api/snowluma<path> → data；失败抛 ApiError。 */
export function slGet(path) {
  return callGet(getJson, SL_API + path);
}

/** POST /dsh-surfcore/api/snowluma<path>（同源 JSON）→ data；失败抛 ApiError。 */
export function slPost(path, body) {
  return callPost(postJson, SL_API + path, body);
}

/** 统一错误视图：任何异常 → { code,title,error,hint,next,... }，hint 永远非空。 */
export function errInfo(cause, fallback = '操作失败') {
  return describeError(cause, fallback);
}

/** 把 {ok:true,data} 拆成 data；失败抛 ApiError（由调用方转 errInfo）。 */
export async function callGet(getJson, url) {
  const res = await getJson(url);
  return res && Object.prototype.hasOwnProperty.call(res, 'data') ? res.data : res;
}

export async function callPost(postJson, url, body) {
  const res = await postJson(url, body ?? {});
  return res && Object.prototype.hasOwnProperty.call(res, 'data') ? res.data : res;
}

/** 轮询资源 hook：data 保留上次成功值；错误带可行动信息；页面隐藏时跳过轮询。 */
export function useResource(loader, deps = [], { intervalMs = 0, enabled = true } = {}) {
  const loaderRef = useRef(loader);
  loaderRef.current = loader;
  const [state, setState] = useState({ data: null, error: null, loading: enabled, loadedAt: 0 });
  const seqRef = useRef(0);
  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);
  const key = deps.map((d) => String(d)).join('\u0001');
  const load = useCallback(async () => {
    if (!enabled) return;
    const seq = ++seqRef.current;
    setState((s) => ({ ...s, loading: s.data === null }));
    try {
      const data = await loaderRef.current();
      if (!aliveRef.current || seq !== seqRef.current) return;
      setState({ data, error: null, loading: false, loadedAt: Date.now() });
    } catch (cause) {
      if (!aliveRef.current || seq !== seqRef.current) return;
      if (cause && cause.name === 'AbortError') return;
      setState((s) => ({ ...s, loading: false, error: errInfo(cause, '读取失败'), loadedAt: Date.now() }));
    }
  }, [enabled, key]);
  // 动作响应（切换/保存/刷新）可以用它立即替换当前快照，并让仍在途的旧轮询结果作废。
  const replace = useCallback((data) => {
    if (!aliveRef.current) return;
    seqRef.current += 1;
    setState({ data, error: null, loading: false, loadedAt: Date.now() });
  }, []);
  useEffect(() => {
    if (!enabled) {
      seqRef.current += 1;
      return undefined;
    }
    load();
    if (!intervalMs) return undefined;
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      load();
    }, intervalMs);
    return () => clearInterval(timer);
  }, [load, enabled, intervalMs]);
  return { ...state, reload: load, replace };
}

/** 一次性动作 hook：run(fn) 返回 {ok, value|error}；错误同时写进 state 供界面展示。 */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);
  const run = useCallback(async (fn, fallback = '操作失败') => {
    setBusy(true);
    setError(null);
    try {
      const value = await fn();
      return { ok: true, value };
    } catch (cause) {
      const info = errInfo(cause, fallback);
      if (aliveRef.current) setError(info);
      return { ok: false, error: info };
    } finally {
      if (aliveRef.current) setBusy(false);
    }
  }, []);
  return { busy, error, setError, run };
}

/** 倒计时用的秒级 ticker（仅在 active 时跑）。 */
export function useTicker(active) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

// ── 展示组件 ─────────────────────────────────────────────────────────────────

export function Badge({ tone = 'muted', children }) {
  return <span className={`sc-badge ${tone}`}>{children}</span>;
}

export function BoolBadge({ value, trueText = '是', falseText = '否' }) {
  if (value === true) return <Badge tone="ok">{trueText}</Badge>;
  if (value === false) return <Badge tone="muted">{falseText}</Badge>;
  return <Badge tone="muted">—</Badge>;
}

/** 统一错误面板：标题 + 机器码 + 上游信息 + 提示 + 下一步 + 重试。 */
export function ErrorBlock({ error, onRetry, retryLabel = '重试' }) {
  if (!error) return null;
  const title = error.title || '操作失败';
  const code = error.code || '';
  const msg = error.error || error.message || '';
  const hint = error.hint || '';
  const next = error.next && error.next !== hint ? error.next : '';
  return (
    <div className="sc-error-panel sc-qqbr-error" role="alert" data-error-code={code}>
      <div className="sc-error-block">
        <div className="sc-error-title">{title}</div>
        {code ? <div className="sc-error-code">{code}</div> : null}
        {msg ? <div className="sc-error-msg">{msg}</div> : null}
        {hint ? <div className="sc-error-hint">提示：{hint}</div> : null}
        {next ? <div className="sc-error-hint">下一步：{next}</div> : null}
      </div>
      {onRetry ? (
        <div className="sc-qqbr-error-actions">
          <button type="button" className="sc-btn" onClick={() => onRetry()}>
            {retryLabel}
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** 行内提示条（非错误）：info / warn。 */
export function Notice({ tone = 'info', children }) {
  return (
    <div className={`sc-qqbr-notice sc-qqbr-notice-${tone}`} role={tone === 'warn' ? 'status' : 'note'}>
      {children}
    </div>
  );
}

export function Loading({ children = '读取中…' }) {
  return (
    <div className="sc-loading">
      <span className="sc-spinner" aria-hidden="true" /> {children}
    </div>
  );
}

export function KVRow({ label, children }) {
  return (
    <div className="sc-kv-row">
      <div className="sc-kv-key">{label}</div>
      <div className="sc-kv-val">{children}</div>
    </div>
  );
}

/** 任意值展示：原始类型直接显示，对象/数组走格式化 JSON。 */
export function RawValue({ value }) {
  if (value === null || value === undefined || value === '') return <span className="sc-dim">—</span>;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return <span>{String(value)}</span>;
  return <pre className="sc-json sc-qqbr-json">{safeJson(value)}</pre>;
}

/** 上游字段名不确定时的通用键值视图（不隐藏任何字段）。 */
export function SnapshotView({ data, labelMap }) {
  if (data === null || data === undefined) return null;
  if (!isPlainObjectValue(data)) return <RawValue value={data} />;
  const entries = Object.entries(data);
  if (entries.length === 0) return <div className="sc-dim">（上游未返回字段）</div>;
  return (
    <div className="sc-kv sc-qqbr-kv">
      {entries.map(([key, value]) => (
        <KVRow key={key} label={labelMap && labelMap[key] ? labelMap[key] : key}>
          {typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) ? formatTime(value) : <RawValue value={value} />}
        </KVRow>
      ))}
    </div>
  );
}

/** 二次确认按钮：点击后在原地展开确认面板（含后果说明），确认才执行；失败就地展示。 */
export function ConfirmButton({ label, title, body, confirmLabel = '确认执行', cancelLabel = '取消', danger = false, disabled = false, onConfirm }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);
  const cancel = () => {
    if (busy) return;
    setOpen(false);
    setError(null);
  };
  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
      if (aliveRef.current) {
        setOpen(false);
        setBusy(false);
      }
    } catch (cause) {
      if (aliveRef.current) {
        setError(errInfo(cause, '操作失败'));
        setBusy(false);
      }
    }
  };
  if (!open) {
    return (
      <span className="sc-qqbr-confirm-wrap">
        <button type="button" className={danger ? 'sc-btn sc-qqbr-danger' : 'sc-btn'} disabled={disabled} onClick={() => setOpen(true)}>
          {label}
        </button>
        {error ? <ErrorBlock error={error} /> : null}
      </span>
    );
  }
  return (
    <div className={danger ? 'sc-qqbr-confirm sc-qqbr-confirm-danger' : 'sc-qqbr-confirm'} role="alertdialog" aria-label={title || label}>
      <div className="sc-qqbr-confirm-title">{title || '请确认操作'}</div>
      {body ? <div className="sc-qqbr-confirm-body">{body}</div> : null}
      <div className="sc-qqbr-confirm-actions">
        <button type="button" className={danger ? 'sc-btn sc-qqbr-danger' : 'sc-btn'} disabled={busy} onClick={confirm}>
          {busy ? '执行中…' : confirmLabel}
        </button>
        <button type="button" className="sc-btn" disabled={busy} onClick={cancel}>
          {cancelLabel}
        </button>
      </div>
      {error ? <ErrorBlock error={error} /> : null}
    </div>
  );
}

// ── SnowLuma 管理员登录（密码 + 可选 TOTP / 恢复码） ────────────────────────────

/**
 * 管理员登录卡。≠ QQ 登录：QQ 登录只能在官方 QQ 客户端完成。
 * 密码只在本组件 state 与本次 POST /login 请求体里存在；成功后立即清空；不落任何存储。
 */
export function SnowLumaLogin({ sl, onSuccess, submit }) {
  const doLogin = submit || ((body) => slPost('/login', body));
  const [password, setPassword] = useState('');
  const [totp, setTotp] = useState('');
  const [recovery, setRecovery] = useState('');
  const [mode, setMode] = useState('totp');
  const [needsTotp, setNeedsTotp] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [fieldError, setFieldError] = useState(null);
  const [lockedUntil, setLockedUntil] = useState(0);
  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);
  const now = useTicker(lockedUntil > Date.now());
  const remainMs = lockedUntil - now;
  const locked = lockedUntil > 0 && remainMs > 0;

  const clearSecrets = () => {
    setPassword('');
    setTotp('');
    setRecovery('');
  };

  const submitStep = async (body) => {
    setBusy(true);
    setError(null);
    setFieldError(null);
    try {
      const data = await doLogin(body);
      if (!aliveRef.current) return;
      clearSecrets();
      setNeedsTotp(false);
      setBusy(false);
      if (onSuccess) onSuccess(data || {});
    } catch (cause) {
      if (!aliveRef.current) return;
      const info = errInfo(cause, '管理员登录失败');
      setBusy(false);
      if (info.code === 'SNOWLUMA_TOTP_REQUIRED') {
        setNeedsTotp(true);
        setTotp('');
        return;
      }
      if (info.code === 'SNOWLUMA_LOCKED' || info.locked || info.status === 429) {
        const until = computeLockedUntil('SNOWLUMA_LOCKED');
        setLockedUntil(until);
        setError(info);
        return;
      }
      setError(info);
    }
  };

  const onPasswordSubmit = (event) => {
    if (event && event.preventDefault) event.preventDefault();
    if (busy || locked) return;
    const bad = validatePasswordStep(password);
    if (bad) {
      setFieldError(bad);
      return;
    }
    submitStep({ password });
  };

  const onSecondSubmit = (event) => {
    if (event && event.preventDefault) event.preventDefault();
    if (busy || locked) return;
    const bad = mode === 'recovery' ? validateSecondStep('recovery', '', recovery) : validateSecondStep('totp', totp, '');
    if (bad) {
      setFieldError(bad);
      return;
    }
    const body = mode === 'recovery' ? { password, recoveryCode: String(recovery).trim() } : { password, totp: String(totp).replace(/\s+/g, '') };
    submitStep(body);
  };

  const back = () => {
    setNeedsTotp(false);
    setTotp('');
    setRecovery('');
    setError(null);
    setFieldError(null);
  };

  const auth = sl && sl.auth && typeof sl.auth === 'object' ? sl.auth : null;
  const upstream = auth && auth.upstream && typeof auth.upstream === 'object' ? auth.upstream : null;

  return (
    <section className="sc-qqbridge-card sc-qqbr-login" id="qqbr-login" aria-label="SnowLuma 管理员登录">
      <div className="sc-qqbridge-card-head">
        <div className="sc-qqbridge-card-title">SnowLuma 管理员登录</div>
        <Badge tone={auth && auth.authenticated ? 'ok' : 'warn'}>{auth && auth.authenticated ? '已认证' : '未登录'}</Badge>
      </div>
      <div className="sc-qqbridge-card-body">
        <div className="sc-qqbridge-note">
          这是 SnowLuma <strong>WebUI 的管理员登录</strong>，不是 QQ 登录。QQ 登录只能在官方 QQ 客户端完成；SnowLuma 加载已登录的 QQ 进程后，OneBot 才会就绪。
        </div>
        {locked ? (
          <div className="sc-error-panel sc-qqbr-error" role="alert" data-error-code="SNOWLUMA_LOCKED">
            <div className="sc-error-block">
              <div className="sc-error-title">登录尝试已锁定</div>
              <div className="sc-error-code">SNOWLUMA_LOCKED</div>
              <div className="sc-error-msg">连续失败次数过多（15 分钟内最多 5 次）。</div>
              <div className="sc-error-hint">提示：请等待 {formatCountdown(remainMs)} 后再试；期间不要连续重试。忘记密码需在官方 WebUI 所在机器重置。</div>
            </div>
          </div>
        ) : null}
        {!needsTotp ? (
          <form className="sc-qqbr-form" onSubmit={onPasswordSubmit} noValidate>
            <label className="sc-qqbr-field">
              <span className="sc-qqbr-label">管理员密码</span>
              <input
                className="sc-input"
                type="password"
                autoComplete="current-password"
                value={password}
                maxLength={256}
                disabled={busy || locked}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="首次打开官方 WebUI 时设置的密码"
                aria-label="SnowLuma 管理员密码"
              />
            </label>
            {fieldError ? <ErrorBlock error={{ ...fieldError, title: '输入有误', hint: fieldError.hint }} /> : null}
            {error ? <ErrorBlock error={error} /> : null}
            <div className="sc-qqbridge-actions">
              <button type="submit" className="sc-btn primary" disabled={busy || locked}>
                {busy ? '登录中…' : '登录 SnowLuma 管理员'}
              </button>
            </div>
            <div className="sc-qqbr-hintline sc-dim">密码只随本次登录请求发送给本机 SnowLuma，不会保存；令牌只保存在 SurfCore 后端内存。若开启双重验证，下一步会要求输入 6 位验证码或恢复码。</div>
          </form>
        ) : (
          <form className="sc-qqbr-form" onSubmit={onSecondSubmit} noValidate>
            <Notice tone="info">该账号开启了双重验证（TOTP）。请输入验证器当前的一次性验证码，或改用恢复码。</Notice>
            <div className="sc-qqbr-tabs" role="tablist" aria-label="双重验证方式">
              <button type="button" role="tab" aria-selected={mode === 'totp'} className={mode === 'totp' ? 'sc-btn primary' : 'sc-btn'} onClick={() => { setMode('totp'); setFieldError(null); }}>
                验证器验证码
              </button>
              <button type="button" role="tab" aria-selected={mode === 'recovery'} className={mode === 'recovery' ? 'sc-btn primary' : 'sc-btn'} onClick={() => { setMode('recovery'); setFieldError(null); }}>
                使用恢复码
              </button>
            </div>
            {mode === 'totp' ? (
              <label className="sc-qqbr-field">
                <span className="sc-qqbr-label">6 位验证码</span>
                <input
                  className="sc-input"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={totp}
                  maxLength={7}
                  disabled={busy || locked}
                  onChange={(e) => setTotp(e.target.value)}
                  placeholder="例如 123456"
                  aria-label="验证器 6 位验证码"
                />
              </label>
            ) : (
              <label className="sc-qqbr-field">
                <span className="sc-qqbr-label">恢复码</span>
                <input
                  className="sc-input"
                  type="text"
                  autoComplete="off"
                  value={recovery}
                  maxLength={128}
                  disabled={busy || locked}
                  onChange={(e) => setRecovery(e.target.value)}
                  placeholder="绑定验证器时保存的备用码"
                  aria-label="恢复码"
                />
              </label>
            )}
            {fieldError ? <ErrorBlock error={{ ...fieldError, title: '输入有误', hint: fieldError.hint }} /> : null}
            {error ? <ErrorBlock error={error} /> : null}
            <div className="sc-qqbridge-actions">
              <button type="submit" className="sc-btn primary" disabled={busy || locked}>
                {busy ? '验证中…' : mode === 'recovery' ? '用恢复码完成登录' : '提交验证码'}
              </button>
              <button type="button" className="sc-btn" disabled={busy} onClick={back}>
                返回上一步
              </button>
            </div>
            <div className="sc-qqbr-hintline sc-dim">验证码失败也计入 15 分钟内 5 次上限；锁定期间请等待倒计时结束。恢复码只能使用一次，请到官方 WebUI 重新生成。</div>
          </form>
        )}
        {upstream && upstream.reachable === false ? (
          <div className="sc-qqbridge-note sc-dim">上游状态：{String(upstream.error || '不可达')}。{String(upstream.hint || '请先启动 SnowLuma 并确认 WebUI 可达。')}</div>
        ) : null}
      </div>
    </section>
  );
}

// ── 未认证门：分区仍可见，只显示引导 ───────────────────────────────────────────

export function AuthGate({ authed, title, onGoLogin, children }) {
  if (authed) return children;
  return (
    <div className="sc-qqbr-gate" role="status" data-qqbr-gate="auth">
      <div className="sc-qqbr-gate-title">{title || '此分区需要 SnowLuma 管理员登录'}</div>
      <div className="sc-qqbr-gate-body">
        该分区通过本机 SnowLuma WebUI 的管理员会话读取数据，管理员未登录时不会发起请求。请先在「总览」的「SnowLuma 管理员登录」卡输入管理员密码（如开启双重验证还需 6 位验证码或恢复码）。
      </div>
      <div className="sc-qqbridge-actions">
        <button type="button" className="sc-btn primary" onClick={() => onGoLogin && onGoLogin()}>
          去登录 SnowLuma 管理员
        </button>
      </div>
      <div className="sc-qqbr-gate-note sc-dim">提示：SnowLuma 管理员登录不是 QQ 登录；QQ 登录只能在官方 QQ 客户端完成。</div>
    </div>
  );
}
