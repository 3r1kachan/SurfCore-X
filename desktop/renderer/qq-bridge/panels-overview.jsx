import React, { useState } from 'react';
import { formatTime } from '../api.js';
import {
  Badge,
  BoolBadge,
  ConfirmButton,
  ErrorBlock,
  KVRow,
  Loading,
  Notice,
  RawValue,
  SnowLumaLogin,
  SnapshotView,
  errInfo,
  useAction,
} from './widgets.jsx';
import { lifecycleAbilities, snowlumaStateLabel, snowlumaStateTone } from './model.js';

const DESKTOP_API = '/dsh-surfcore/api/desktop/snowluma';

/** 系统浏览器打开官方 WebUI（Electron 内嵌不可用时的兜底）。 */
export function openOfficialWebui(embedApi, url, postJson) {
  if (embedApi && typeof embedApi.openExternal === 'function') {
    try {
      const out = embedApi.openExternal();
      if (out && typeof out.catch === 'function') out.catch(() => {});
      return;
    } catch {
      /* 降级到 window.open */
    }
  }
  if (typeof window !== 'undefined' && typeof window.open === 'function' && url) {
    try {
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch {
      /* 浏览器拦截时用户仍可复制地址 */
    }
  }
}

/**
 * 总览：生命周期控制（启动/停止/重启/外部实例提示）+ 管理员登录/登出 + QQ/OneBot 状态。
 * 所有操作失败都落到可见 ErrorBlock；外部实例不提供停止/重启。
 */
export function OverviewPanel({ sl, svc, dash, host, authed, embedApi, loginNotice, onLoginSuccess, onLoggedOut, reloadAll, onGoTab, postJson }) {
  const ab = lifecycleAbilities(host);
  const action = useAction();
  const [lastAction, setLastAction] = useState('');
  const webuiUrl = (host && host.webuiUrl) || (sl && sl.webui && sl.webui.url) || '';

  const lifecycle = async (kind) => {
    setLastAction(kind);
    const result = await action.run(() => postJson(`${DESKTOP_API}/${kind}`, {}), `SnowLuma ${kind} 失败`);
    if (result.ok) {
      setLastAction('');
      if (reloadAll) reloadAll();
      return;
    }
    setLastAction('');
  };

  const logout = async () => {
    await postJson('/dsh-surfcore/api/snowluma/logout', {});
    if (onLoggedOut) onLoggedOut();
  };

  const hostError = host && (host.error || host.hint) && ab.state === 'failed'
    ? errInfo({ code: 'SNOWLUMA_START_FAILED', error: host.error || 'SnowLuma 启动失败', hint: host.hint || '查看下方提示后重试启动；若仍失败请查看日志。' }, 'SnowLuma 启动失败')
    : null;

  const qq = dash && dash.qq && typeof dash.qq === 'object' ? dash.qq : null;
  const login = qq && qq.login && typeof qq.login === 'object' ? qq.login : null;
  const slQq = sl && sl.qq && typeof sl.qq === 'object' ? sl.qq : null;
  const connections = sl && sl.connections ? sl.connections : null;

  return (
    <div className="sc-qqbr-panel" data-qqbr-panel="overview">
      <section className="sc-qqbridge-card" aria-label="SnowLuma 生命周期">
        <div className="sc-qqbridge-card-head">
          <div className="sc-qqbridge-card-title">SnowLuma 生命周期</div>
          <Badge tone={snowlumaStateTone(ab.state)}>{snowlumaStateLabel(ab.state)}</Badge>
        </div>
        <div className="sc-qqbridge-card-body">
          <div className="sc-kv sc-qqbr-kv">
            <KVRow label="托管方式">
              {ab.external ? <Badge tone="info">外部实例（非本应用启动）</Badge> : ab.owned ? <Badge tone="ok">本应用启动</Badge> : <span className="sc-dim">—</span>}
            </KVRow>
            <KVRow label="进程 PID">{host && host.pid ? <span className="sc-mono">{String(host.pid)}</span> : <span className="sc-dim">—</span>}</KVRow>
            <KVRow label="WebUI 地址">{webuiUrl ? <span className="sc-mono sc-qqbr-break">{webuiUrl}</span> : <span className="sc-dim">—</span>}</KVRow>
            <KVRow label="安装目录">{(host && host.homeDir) || (sl && sl.install && sl.install.root) ? <span className="sc-mono sc-qqbr-break">{String((host && host.homeDir) || (sl && sl.install && sl.install.root))}</span> : <span className="sc-dim">—</span>}</KVRow>
            <KVRow label="更新时间">{host && host.updatedAt ? formatTime(host.updatedAt) : <span className="sc-dim">—</span>}</KVRow>
          </div>

          {ab.state === 'starting' ? <Notice tone="info">SnowLuma 正在启动，请稍候；启动完成后此卡片会自动刷新。</Notice> : null}
          {ab.external ? (
            <Notice tone="info">检测到 SnowLuma 由外部实例运行（不是本应用启动）。本页可以登录管理员并读取状态，但不会停止或重启该实例；需要重启时请在启动它的地方操作。</Notice>
          ) : null}
          {ab.state === 'not-installed' ? (
            <Notice tone="warn">
              未发现 SnowLuma 安装。SurfCore <strong>不附带、不打包、不自动部署</strong> SnowLuma；请先按官方渠道安装 SnowLuma 2.x，并确认桌面宿主解析到其安装目录（见应用「设置」或宿主日志）。安装后点击「刷新状态」。
            </Notice>
          ) : null}
          {ab.state === 'stopped' ? <Notice tone="info">SnowLuma 尚未启动。点击「启动 SnowLuma」由桌面宿主拉起本机已安装的 SnowLuma 进程。</Notice> : null}
          {hostError ? <ErrorBlock error={hostError} onRetry={() => lifecycle('start')} retryLabel="重试启动" /> : null}
          {action.error ? <ErrorBlock error={action.error} onRetry={() => lifecycle(lastAction || 'start')} /> : null}
          {action.error && action.error.authLost ? null : null}

          <div className="sc-qqbridge-actions">
            {ab.canStart ? (
              <button type="button" className="sc-btn primary" disabled={action.busy} onClick={() => lifecycle('start')}>
                {action.busy ? '启动中…' : '启动 SnowLuma'}
              </button>
            ) : null}
            {ab.canStop ? (
              <ConfirmButton
                label="停止 SnowLuma"
                title="确认停止 SnowLuma？"
                body="停止后 QQ 桥接与 OneBot 连接会断开，管理员登录态失效；需要重新启动并登录。"
                confirmLabel="确认停止"
                danger
                disabled={action.busy}
                onConfirm={() => lifecycle('stop').then((r) => { if (!r.ok) throw r.error || new Error('停止失败'); })}
              />
            ) : null}
            {ab.canRestart ? (
              <ConfirmButton
                label="重启 SnowLuma"
                title="确认重启 SnowLuma？"
                body="重启期间 OneBot 连接会短暂中断，管理员登录态失效，需要重新登录；QQ 账号登录请在官方 QQ 客户端确认。"
                confirmLabel="确认重启"
                disabled={action.busy}
                onConfirm={() => lifecycle('restart').then((r) => { if (!r.ok) throw r.error || new Error('重启失败'); })}
              />
            ) : null}
            <button type="button" className="sc-btn" disabled={action.busy} onClick={() => (reloadAll ? reloadAll() : null)}>
              刷新状态
            </button>
            <button type="button" className="sc-btn" onClick={() => onGoTab && onGoTab('webui')}>
              打开官方 WebUI
            </button>
          </div>
          <div className="sc-qqbr-hintline sc-dim">
            「打开官方 WebUI」进入本页「官方 WebUI」子页（内嵌官方界面）；内嵌不可用时可在那里改用系统浏览器打开。{webuiUrl ? ` 当前地址：${webuiUrl}` : ''}
          </div>
        </div>
      </section>

      {authed ? (
        <section className="sc-qqbridge-card" aria-label="SnowLuma 管理员会话">
          <div className="sc-qqbridge-card-head">
            <div className="sc-qqbridge-card-title">SnowLuma 管理员会话</div>
            <Badge tone="ok">已认证</Badge>
          </div>
          <div className="sc-qqbridge-card-body">
            <div className="sc-qqbridge-note">管理员会话有效。令牌只保存在 SurfCore 后端内存，页面与日志都看不到它；SnowLuma 重启或登出后需要重新登录。</div>
            {loginNotice ? <Notice tone="warn">{loginNotice}</Notice> : null}
            <div className="sc-qqbridge-actions">
              <ConfirmButton
                label="退出 SnowLuma 管理员"
                title="确认退出管理员会话？"
                body="退出后需要重新输入管理员密码（及双重验证）才能访问账号配置、日志、调试等分区。"
                confirmLabel="确认退出"
                onConfirm={() => logout().catch((cause) => { throw cause; })}
              />
            </div>
            <div className="sc-qqbr-hintline sc-dim">修改管理员密码、绑定/重置 TOTP、查看恢复码属于高风险安全操作，首版不代理，请到「官方 WebUI」子页的「系统设置 → 账号安全」中操作。</div>
          </div>
        </section>
      ) : (
        <SnowLumaLogin sl={sl} onSuccess={onLoginSuccess} />
      )}

      <section className="sc-qqbridge-card" aria-label="QQ 与 OneBot 状态">
        <div className="sc-qqbridge-card-head">
          <div className="sc-qqbridge-card-title">QQ 与 OneBot 状态</div>
          <Badge tone={login && login.connected ? (login.online ? 'ok' : 'warn') : 'muted'}>
            {login && login.connected ? (login.online ? 'OneBot 已连接 · QQ 在线' : 'OneBot 已连接 · QQ 离线') : 'OneBot 未连接'}
          </Badge>
        </div>
        <div className="sc-qqbridge-card-body">
          <div className="sc-kv sc-qqbr-kv">
            <KVRow label="QQ 昵称">{login && login.nickname ? String(login.nickname) : <span className="sc-dim">—</span>}</KVRow>
            <KVRow label="QQ 号">{login && (login.userId || login.uin) ? <span className="sc-mono">{String(login.userId || login.uin)}</span> : <span className="sc-dim">—</span>}</KVRow>
            <KVRow label="QQ 在线"><BoolBadge value={login && typeof login.online === 'boolean' ? login.online : undefined} trueText="在线" falseText="离线" /></KVRow>
            <KVRow label="OneBot 连接"><BoolBadge value={login && typeof login.connected === 'boolean' ? login.connected : undefined} trueText="已连接" falseText="未连接" /></KVRow>
          </div>
          {!login || !login.connected ? (
            <Notice tone="info">
              OneBot 尚未连接。请确认：① SnowLuma 已启动且 WebUI 可达；② 已在<strong>官方 QQ 客户端</strong>登录 QQ；③ 在「官方 WebUI」的进程注入/账号配置里把 SnowLuma 加载到该 QQ 进程。SnowLuma 加载已登录的 QQ 进程后 OneBot 端口才会就绪。
            </Notice>
          ) : null}
          {slQq ? (
            <details className="sc-qqbr-details">
              <summary>SnowLuma 报告的 QQ / OneBot 详情（原始字段）</summary>
              <SnapshotView data={slQq} />
            </details>
          ) : null}
          {connections ? (
            <details className="sc-qqbr-details">
              <summary>OneBot 连接列表（上游原始字段）</summary>
              <RawValue value={connections} />
            </details>
          ) : null}
          <div className="sc-qqbr-hintline sc-dim">
            OneBot 直连选项：SnowLuma 的 OneBot 服务地址/令牌在官方 WebUI 的系统设置里配置；SurfCore 后端按该地址直连 OneBot，不需要经过本页面。本页只展示连接状态，不读取 OneBot 令牌。
          </div>
          <div className="sc-qqbridge-actions">
            <button type="button" className="sc-btn" onClick={() => onGoTab && onGoTab('processes')}>
              进程注入（加载 QQ）
            </button>
            <button type="button" className="sc-btn" onClick={() => onGoTab && onGoTab('accounts')}>
              账号配置
            </button>
            <button type="button" className="sc-btn" onClick={() => openOfficialWebui(embedApi, webuiUrl, postJson)} disabled={!webuiUrl}>
              系统浏览器打开官方 WebUI
            </button>
          </div>
        </div>
      </section>
      {svc === undefined ? null : null}
    </div>
  );
}

export default OverviewPanel;
