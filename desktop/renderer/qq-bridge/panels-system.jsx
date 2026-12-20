import React, { useCallback, useEffect, useRef, useState } from 'react';
import { formatTime } from '../api.js';
import {
  AuthGate,
  Badge,
  ErrorBlock,
  Loading,
  Notice,
  RawValue,
  SnapshotView,
  slGet,
  useResource,
} from './widgets.jsx';
import { LIST_POLL_MS, embedView, pickEmbedApi } from './model.js';
import { openOfficialWebui } from './panels-overview.jsx';

/** 高风险 / 首版不代理的官方安全与维护操作：只给说明与跳转，不在 SurfCore 里代填。 */
const OFFICIAL_ONLY = [
  { key: 'password', title: '修改管理员密码', why: '改密会让当前管理员会话失效，且需要旧密码 + 新密码二次输入；首版不代理，避免 SurfCore 接触新密码。' },
  { key: 'totp', title: '绑定 / 重置 TOTP、查看恢复码', why: '二维码/密钥/恢复码属于最高敏感凭据，绝不经由 SurfCore 页面与日志；只在官方 WebUI 里操作。' },
  { key: 'tls', title: 'TLS 证书与私钥', why: '私钥属于密钥材料，SurfCore 不读取、不显示、不代理上传。' },
  { key: 'backup', title: '备份导出 / 导入', why: '导出包含全部配置与凭据，导入会整体覆盖当前状态；首版只引导到官方 WebUI，二期再评估带二次确认的受控代理。' },
  { key: 'update', title: '检查更新 / 下载更新 / 更新后重启', why: '更新会重启 SnowLuma 并中断 OneBot；本页只读展示更新检查结果，执行更新请到官方 WebUI。' },
  { key: 'logs-clear', title: '清空日志文件 / 清空数据', why: '不可撤销的数据删除，首版不代理。' },
];

function SystemResourceCard({ title, path, authed, children, labelMap, onGoLogin, intervalMs = 0 }) {
  const res = useResource(() => slGet(path), [authed], { enabled: authed, intervalMs });
  return (
    <section className="sc-qqbridge-card" aria-label={title}>
      <div className="sc-qqbridge-card-head">
        <div className="sc-qqbridge-card-title">{title}</div>
        <Badge tone="muted">只读 · {path}</Badge>
      </div>
      <div className="sc-qqbridge-card-body">
        <AuthGate authed={authed} title={`${title}需要 SnowLuma 管理员登录`} onGoLogin={onGoLogin}>
          {res.error ? <ErrorBlock error={res.error} onRetry={res.reload} /> : null}
          {res.loading && !res.data ? <Loading /> : null}
          {res.data !== null ? <SnapshotView data={res.data} labelMap={labelMap} /> : null}
          {children || null}
          {res.loadedAt ? <div className="sc-dim sc-qqbr-hintline">最近一次成功读取：{formatTime(res.loadedAt)}</div> : null}
        </AuthGate>
      </div>
    </section>
  );
}

/**
 * 系统设置：只读展示 SnowLuma 的系统信息 / 设置 / 存储 / 最近通知，以及「仅官方 WebUI 可做」的安全操作清单。
 * 修改类设置（外观、通知、平台、服务、高级、开发者等）请到「官方 WebUI」子页原样操作。
 */
export function SettingsPanel({ authed, onGoLogin, onGoTab, embedApi, webuiUrl }) {
  const [sys, setSys] = useState(null);
  const gotoOfficial = () => (onGoTab ? onGoTab('webui') : null);
  return (
    <div className="sc-qqbr-panel" data-qqbr-panel="settings">
      <section className="sc-qqbridge-card" aria-label="安全操作策略">
        <div className="sc-qqbridge-card-head">
          <div className="sc-qqbridge-card-title">账号安全与高风险操作（首版只读，不代理）</div>
          <Badge tone="warn">高风险</Badge>
        </div>
        <div className="sc-qqbridge-card-body">
          <div className="sc-qqbridge-note">以下操作涉及凭据、整体数据或服务重启，SurfCore 不代填、不代发、不缓存；请点击「到官方 WebUI 操作」在官方界面完成（内嵌不可用时可用系统浏览器打开）。</div>
          <ul className="sc-qqbr-official-list">
            {OFFICIAL_ONLY.map((item) => (
              <li key={item.key}>
                <div className="sc-qqbr-official-title">{item.title}</div>
                <div className="sc-qqbr-official-why sc-dim">{item.why}</div>
              </li>
            ))}
          </ul>
          <div className="sc-qqbridge-actions">
            <button type="button" className="sc-btn primary" onClick={gotoOfficial}>
              到官方 WebUI 操作
            </button>
            <button type="button" className="sc-btn" onClick={() => openOfficialWebui(embedApi, webuiUrl)} disabled={!embedApi && !webuiUrl}>
              用系统浏览器打开官方 WebUI
            </button>
          </div>
        </div>
      </section>

      <SystemResourceCard title="系统信息" path="/system" authed={authed} onGoLogin={onGoLogin} intervalMs={LIST_POLL_MS} />
      <SystemResourceCard title="系统设置（当前值）" path="/system/settings" authed={authed} onGoLogin={onGoLogin}>
        <div className="sc-qqbr-hintline sc-dim">修改外观、通知、平台、服务、高级、开发者等设置请到「官方 WebUI」子页；本页只读展示，避免误改导致服务不可达。</div>
      </SystemResourceCard>
      <SystemResourceCard title="存储" path="/system/storage" authed={authed} onGoLogin={onGoLogin} />
      <SystemResourceCard title="最近通知" path="/notifications/recent" authed={authed} onGoLogin={onGoLogin} intervalMs={LIST_POLL_MS} />
      {sys === null ? null : <RawValue value={sys} />}
    </div>
  );
}

/**
 * 更新与备份：只读检查更新（/update/check）；执行更新、下载、备份导出/导入一律引导官方 WebUI。
 */
export function UpdatesPanel({ authed, onGoLogin, onGoTab, embedApi, webuiUrl }) {
  const update = useResource(() => slGet('/update/check'), [authed], { enabled: authed });
  return (
    <div className="sc-qqbr-panel" data-qqbr-panel="updates">
      <AuthGate authed={authed} title="更新与备份需要 SnowLuma 管理员登录" onGoLogin={onGoLogin}>
        <section className="sc-qqbridge-card" aria-label="更新检查">
          <div className="sc-qqbridge-card-head">
            <div className="sc-qqbridge-card-title">更新检查（只读）</div>
            <Badge tone="muted">GET /update/check</Badge>
          </div>
          <div className="sc-qqbridge-card-body">
            {update.error ? <ErrorBlock error={update.error} onRetry={update.reload} /> : null}
            {update.loading && !update.data ? <Loading /> : null}
            {update.data !== null ? <SnapshotView data={update.data} /> : null}
            <Notice tone="info">
              SurfCore 不代下载、不代安装、不代重启更新。若上方显示有新版本，请点击「到官方 WebUI 操作」在官方界面执行；更新会重启 SnowLuma 并短暂中断 OneBot 连接，完成后需重新登录管理员。
            </Notice>
            <div className="sc-qqbridge-actions">
              <button type="button" className="sc-btn" onClick={() => update.reload()}>
                重新检查
              </button>
              <button type="button" className="sc-btn primary" onClick={() => onGoTab && onGoTab('webui')}>
                到官方 WebUI 操作
              </button>
              <button type="button" className="sc-btn" onClick={() => openOfficialWebui(embedApi, webuiUrl)} disabled={!embedApi && !webuiUrl}>
                系统浏览器打开
              </button>
            </div>
            {update.loadedAt ? <div className="sc-dim sc-qqbr-hintline">最近一次成功读取：{formatTime(update.loadedAt)}</div> : null}
          </div>
        </section>

        <section className="sc-qqbridge-card" aria-label="备份与恢复">
          <div className="sc-qqbridge-card-head">
            <div className="sc-qqbridge-card-title">备份导出 / 导入</div>
            <Badge tone="warn">首版不代理</Badge>
          </div>
          <div className="sc-qqbridge-card-body">
            <div className="sc-qqbridge-note">备份包含 SnowLuma 的全部配置与凭据；导入会整体覆盖当前数据且不可撤销。首版 SurfCore 不提供导出/导入按钮，也不读取备份文件内容。需要时请到「官方 WebUI」的「系统设置 → 数据/备份」中操作，并自行妥善保管备份文件。</div>
            <div className="sc-qqbridge-actions">
              <button type="button" className="sc-btn primary" onClick={() => onGoTab && onGoTab('webui')}>
                到官方 WebUI 操作
              </button>
            </div>
          </div>
        </section>
      </AuthGate>
    </div>
  );
}

// ── 官方 WebUI（Electron 内嵌官方界面；独立 webContents，不经过 iframe） ───────────

function measureRect(el) {
  if (!el || typeof el.getBoundingClientRect !== 'function') return null;
  const r = el.getBoundingClientRect();
  const x = Math.max(0, Math.round(r.left));
  const y = Math.max(0, Math.round(r.top));
  const width = Math.max(0, Math.round(r.width));
  const height = Math.max(0, Math.round(r.height));
  if (width < 8 || height < 8) return null;
  return { x, y, width, height };
}

/**
 * 官方 WebUI 子页：内嵌官方 SnowLuma WebUI（WebContentsView，原生视图覆盖在占位容器上）。
 * - 独立分区登录态（与 SurfCore 代理的管理员令牌互不相通）；
 * - 滚动/缩放/容器尺寸变化时同步视图位置；离开子页即隐藏；
 * - 内嵌不可用或加载失败 → 可见错误 + 系统浏览器兜底。
 */
export function WebuiPanel({ host, webuiUrl, onGoTab }) {
  const containerRef = useRef(null);
  const apiRef = useRef(null);
  const [apiReady, setApiReady] = useState(false);
  const [view, setView] = useState({ state: 'idle', tone: 'muted', label: '尚未打开', error: null });
  const [hidden, setHidden] = useState(false);
  const [opened, setOpened] = useState(false);
  const stateRef = useRef({ state: 'idle' });

  useEffect(() => {
    const api = pickEmbedApi(typeof window !== 'undefined' ? window : undefined);
    apiRef.current = api;
    setApiReady(Boolean(api));
    if (!api) return undefined;
    let off = null;
    const apply = (s) => {
      stateRef.current = s || {};
      setView(embedView(s));
    };
    try {
      const pending = api.getState();
      if (pending && typeof pending.then === 'function') pending.then(apply).catch(() => {});
      const un = api.onState(apply);
      off = typeof un === 'function' ? un : null;
    } catch {
      /* 状态订阅失败时仍可手动打开 */
    }
    return () => {
      if (off) {
        try {
          off();
        } catch {
          /* ignore */
        }
      }
      try {
        api.hide();
      } catch {
        /* ignore */
      }
    };
  }, []);

  const syncBounds = useCallback(() => {
    const api = apiRef.current;
    const el = containerRef.current;
    if (!api || !el) return;
    const st = String(stateRef.current && stateRef.current.state ? stateRef.current.state : '');
    if (st !== 'ready' && st !== 'loading') return;
    const rect = measureRect(el);
    if (!rect) return;
    try {
      const out = api.setBounds(rect);
      if (out && typeof out.catch === 'function') out.catch(() => {});
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (!opened) return undefined;
    let raf = 0;
    const schedule = () => {
      if (raf) return;
      const run = () => {
        raf = 0;
        syncBounds();
      };
      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') raf = window.requestAnimationFrame(run);
      else run();
    };
    window.addEventListener('scroll', schedule, true);
    window.addEventListener('resize', schedule);
    let ro = null;
    if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
      ro = new ResizeObserver(schedule);
      ro.observe(containerRef.current);
    }
    schedule();
    return () => {
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
      if (ro) ro.disconnect();
      if (raf && typeof window.cancelAnimationFrame === 'function') window.cancelAnimationFrame(raf);
    };
  }, [opened, syncBounds]);

  // 状态变为 ready 时再同步一次位置（视图刚挂上时尺寸可能已变化）。
  useEffect(() => {
    if (view.state === 'ready') syncBounds();
  }, [view.state, syncBounds]);

  const open = async () => {
    const api = apiRef.current;
    const el = containerRef.current;
    if (!api) return;
    const rect = measureRect(el);
    if (!rect) {
      setView({ state: 'error', tone: 'bad', label: '内嵌 WebUI 加载失败', error: { code: 'SNOWLUMA_EMBED_NO_SPACE', error: '官方 WebUI 容器不可见（尺寸为 0）', hint: '请等待页面布局完成后再点击「打开官方 WebUI」。' } });
      return;
    }
    setOpened(true);
    setHidden(false);
    try {
      const out = await api.open(rect);
      if (out) {
        stateRef.current = out;
        setView(embedView(out));
      }
    } catch (cause) {
      setView(embedView({ ok: false, state: 'error', code: cause && cause.code ? cause.code : 'SNOWLUMA_EMBED_ERROR', error: cause && cause.message ? cause.message : '打开内嵌 WebUI 失败', hint: '请改用系统浏览器打开官方 WebUI。' }));
    }
  };

  const reload = async () => {
    const api = apiRef.current;
    if (!api) return;
    try {
      const out = await api.reload();
      if (out) setView(embedView(out));
      setHidden(false);
      syncBounds();
    } catch (cause) {
      setView(embedView({ ok: false, state: 'error', code: 'SNOWLUMA_EMBED_ERROR', error: cause && cause.message ? cause.message : '重新加载失败', hint: '请改用系统浏览器打开官方 WebUI。' }));
    }
  };

  const hideView = () => {
    const api = apiRef.current;
    if (!api) return;
    try {
      api.hide();
      setHidden(true);
    } catch {
      /* ignore */
    }
  };

  const openExternal = () => openOfficialWebui(apiRef.current, webuiUrl, null);
  const hostState = host && host.state ? String(host.state) : '';
  const canAttempt = hostState === 'running' || hostState === 'external' || hostState === 'needs-login';

  return (
    <div className="sc-qqbr-panel" data-qqbr-panel="webui">
      <section className="sc-qqbridge-card" aria-label="官方 WebUI">
        <div className="sc-qqbridge-card-head">
          <div className="sc-qqbridge-card-title">官方 SnowLuma WebUI（内嵌原样界面）</div>
          <Badge tone={view.tone}>{view.label}</Badge>
        </div>
        <div className="sc-qqbridge-card-body">
          <div className="sc-qqbridge-note">
            这里是 SnowLuma 官方 WebUI 的原样界面，用于完成 SurfCore 首版不代理的高风险操作：修改管理员密码、TOTP/恢复码、TLS、备份导入导出、更新、清空日志，以及全部官方设置项。它由桌面端以独立 webContents 加载（不是 iframe），拥有自己独立的登录态：需要在这里再登录一次 SnowLuma 管理员；这里登录不会让 SurfCore 的代理分区变成已认证，反之亦然。
          </div>
          {!apiReady ? (
            <Notice tone="warn">
              当前环境没有可用的内嵌能力（仅 SurfCore 桌面端 Electron 窗口内可用）。请点击下方「用系统浏览器打开官方 WebUI」。
            </Notice>
          ) : null}
          {apiReady && !canAttempt ? (
            <Notice tone="info">
              SnowLuma 当前状态为「{hostState || '未知'}」，尚未运行。请先到「总览」启动 SnowLuma；启动完成后回到本页再点击「打开官方 WebUI」。
            </Notice>
          ) : null}
          {view.error ? (
            <div data-embed-code={view.error.code || ''}>
              <ErrorBlock error={{ ...view.error, title: view.error.code === 'SNOWLUMA_NOT_READY' ? 'SnowLuma 尚未就绪，内嵌界面未打开' : '内嵌官方 WebUI 不可用', next: '可点击「重试打开」；若仍失败，请用系统浏览器打开官方 WebUI（下方按钮）。' }} onRetry={apiReady ? open : undefined} retryLabel="重试打开" />
            </div>
          ) : null}
          <div className="sc-qqbridge-actions">
            {!hidden && (view.state === 'ready' || view.state === 'loading') ? (
              <button type="button" className="sc-btn primary" disabled={!apiReady || !canAttempt} onClick={open}>
                重新定位 / 显示官方 WebUI
              </button>
            ) : (
              <button type="button" className="sc-btn primary" disabled={!apiReady || !canAttempt} onClick={open}>
                打开官方 WebUI
              </button>
            )}
            <button type="button" className="sc-btn" disabled={!apiReady || view.state !== 'ready' && view.state !== 'loading' && view.state !== 'error'} onClick={reload}>
              重新加载内嵌页面
            </button>
            <button type="button" className="sc-btn" disabled={!apiReady || view.state === 'idle'} onClick={hideView}>
              收起内嵌页面
            </button>
            <button type="button" className="sc-btn" onClick={openExternal} disabled={!webuiUrl && !apiReady}>
              用系统浏览器打开官方 WebUI
            </button>
            <button type="button" className="sc-btn" onClick={() => onGoTab && onGoTab('overview')}>
              回总览
            </button>
          </div>
          {webuiUrl ? <div className="sc-qqbr-hintline sc-dim">官方地址：<span className="sc-mono sc-qqbr-break">{webuiUrl}</span>（仅本机回环地址；请勿把带管理员会话的浏览器页面分享给他人）</div> : null}
          <div className="sc-qqbr-embed-frame-wrap">
            <div ref={containerRef} className="sc-qqbr-embed-frame" data-qqbr-embed="official-webui" aria-label="官方 WebUI 显示区域">
              {view.state !== 'ready' && view.state !== 'loading' ? (
                <div className="sc-qqbr-embed-placeholder">
                  <div>官方 WebUI 将在此区域显示（原生视图，不在页面 DOM 内）。</div>
                  <div className="sc-dim">点击「打开官方 WebUI」加载；离开本子页或切换页签时会自动收起。</div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

export { RawValue };
