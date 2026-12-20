import { appearanceRegistry } from './env-shim.js';
import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import '../../plugins/SurfCore-X/lib/client.js';
import { API, getJson, postJson } from './api.js';
import { buildCardDefs, Dashboard } from './dashboard.jsx';
import { QqBridgePage } from './qq-bridge.jsx';
import { collectAppearancePresets } from './appearance.js';
import { Personalization, useAppearancePrefs } from './personalization.jsx';
import { BRAND_MARK_DATA_URL } from './brand.js';

// 顶部四枚页签（顺序即滑块指示条的下标；index.html 里 .sc-tabs[data-active="..."] 按这四个 id 定位）。
const TABS = [
  { id: 'dashboard', label: '主页面' },
  { id: 'persona', label: '人格' },
  { id: 'qqbridge', label: 'QQ 桥接' },
  { id: 'settings', label: '设置' },
];

function Pill({ on, text, title, onClick, disabled, muted }) {
  return (
    <button className={'sc-pill' + (on ? ' on' : '') + (muted ? ' muted' : '')} title={title} onClick={onClick} disabled={disabled}>
      <span className="dot">{on ? '●' : '○'}</span>
      {text}
    </button>
  );
}

function shortError(error) {
  if (error === null || error === undefined) return '未知错误';
  if (typeof error === 'string') return error;
  return error.message || error.error || String(error);
}

/**
 * 主页面顶部快捷开关（原在设置页顶部，现搬到主页面）：全部来自插件 /app/modules 的 switches（全局 SnowLuma/QQ 桥接 + 各模块 app.switches）。
 * 桌面端不硬编码任何开关；模块未启用时照样显示但置灰，并在 title 里写明启用路径，点击走接口拿 409 + hint。
 */
function Pills({ refreshTick = 0 }) {
  const [svc, setSvc] = useState(null);
  const [snow, setSnow] = useState(null);
  const [mc, setMc] = useState(null);
  const [mods, setMods] = useState(null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [loadErr, setLoadErr] = useState('');
  const tickRef = useRef(refreshTick);

  const loadAll = useCallback(async () => {
    const [a, b, c, d] = await Promise.allSettled([
      getJson(`${API}/services`),
      getJson(`${API}/mc/status`),
      getJson(`${API}/app/modules`),
      getJson(`${API}/desktop/snowluma/status`),
    ]);
    const failures = [];
    if (a.status === 'fulfilled') setSvc(a.value);
    else failures.push(`服务状态：${shortError(a.reason)}`);
    if (b.status === 'fulfilled') setMc(b.value);
    else failures.push(`MC 状态：${shortError(b.reason)}`);
    if (c.status === 'fulfilled') setMods(c.value);
    else failures.push(`模块开关：${shortError(c.reason)}`);
    if (d.status === 'fulfilled' && d.value?.ok !== false) setSnow(d.value);
    else if (d.status === 'rejected') failures.push(`SnowLuma 状态：${shortError(d.reason)}`);
    setLoadErr(failures.join('；'));
  }, []);

  useEffect(() => {
    loadAll();
    const id = setInterval(() => {
      if (!document.hidden) loadAll();
    }, 5000);
    return () => clearInterval(id);
  }, [loadAll]);

  // 顶栏「刷新」→ 立即重读开关状态。
  useEffect(() => {
    if (tickRef.current === refreshTick) return;
    tickRef.current = refreshTick;
    loadAll();
  }, [refreshTick, loadAll]);

  const items = svc?.items ?? [];
  const svcOf = (id) => items.find((x) => x.id === id) ?? {};
  const switches = Array.isArray(mods?.switches) ? mods.switches : [];

  const isSwitchOn = (sw) => {
    if (sw.kind === 'mc') return Boolean(mc?.agent?.alive);
        if ((sw.services ?? []).includes('snowluma')) {
      if (snow) return ['running', 'external', 'needs-login', 'starting'].includes(snow.state);
    }
    return (sw.services ?? []).some((id) => {
      const item = svcOf(id);
      return Boolean(item.alive && item.bridgeOk !== false);
    });
  };

  const toggle = async (sw, on) => {
    if (busy) return;
    setBusy(sw.id);
    setErr('');
    const action = on ? 'stop' : 'start';
    const failures = [];
    try {
      if (sw.kind === 'mc') {
        try {
          const r = await postJson(`${API}/mc/${action}`, {});
          if (r.ok === false) failures.push(`${sw.label} ${action}：${r.error || '失败'}${r.hint ? '（' + r.hint + '）' : ''}`);
        } catch (error) {
          failures.push(`${sw.label} ${action}：${shortError(error)}`);
        }
      } else {
        const list = action === 'stop' ? [...(sw.services ?? [])].reverse() : sw.services ?? [];
        for (const id of list) {
          try {
            const r = id === 'snowluma'
              ? await postJson(`${API}/desktop/snowluma/${action}`, {})
              : await postJson(`${API}/services`, { id, action });
            if (r.ok === false) failures.push(`${id} ${action}：${r.error || r.message || '失败'}${r.hint ? '（' + r.hint + '）' : ''}`);
          } catch (error) {
            failures.push(`${id} ${action}：${shortError(error)}`);
          }
        }
      }
    } finally {
      setBusy('');
      if (failures.length) setErr(failures.join('；'));
      await loadAll();
    }
  };

  const shownErr = err || loadErr;
  return (
    <>
      <div className="sc-pills">
        {!mods && !loadErr ? <span className="sc-pills-loading">正在读取开关…</span> : null}
        {switches.map((sw) => {
          const on = isSwitchOn(sw);
          const muted = Boolean(sw.module && sw.moduleEnabled === false);
          const guide = muted ? `（模块未启用：先到「模块」里启用「${sw.moduleLabel || sw.module}」）` : '';
          return (
            <Pill
              key={sw.id}
              on={on}
              muted={muted}
              text={sw.label}
              title={`${sw.title || sw.label}${guide}`}
              onClick={() => toggle(sw, on)}
              disabled={Boolean(busy)}
            />
          );
        })}
      </div>
      {shownErr ? (
        <div className="sc-err" title={shownErr}>
          {shownErr}
        </div>
      ) : null}
    </>
  );
}

/**
 * 设置页 / 人格页 = 插件注册的 QQBIliWhaleSection（顶部快捷开关已搬到主页面）。
 * 桌面端按入口只显示对应的 tab：设置页用默认设置页签，人格页只看「角色」「目的」。
 * 插件缺失/加载失败不白屏，显示可读错误与重试。
 */
function SettingsView({ kind = '设置页', initialTab, tabIds, hideNav = false }) {
  const result = React.useMemo(() => {
    try {
      const entry = window.__surfcoreLoaded?.get('surfcore');
      if (!entry) throw new Error('SurfCore 客户端模块没有注册');
      const mod = entry.factory((id) => {
        if (id === 'react') return React;
        throw new Error(`SurfCore 客户端请求了未知依赖：${id}`);
      });
      const Settings = mod.QQBIliWhaleSection;
      if (typeof Settings !== 'function') throw new Error('SurfCore 客户端模块没有导出 QQBIliWhaleSection');
      return { Settings };
    } catch (error) {
      return { error };
    }
  }, []);

  if (result.error) {
    return (
      <div className="sc-error-panel" role="alert">
        <div className="sc-error-panel-title">{kind}加载失败</div>
        <div className="sc-error-msg">{shortError(result.error)}</div>
        <div className="sc-error-hint">
          提示：确认 plugins/SurfCore-X/lib/client.js 已随桌面 bundle 构建；修改后执行 node scripts/build-renderer.mjs 并重启桌面端。
        </div>
      </div>
    );
  }
  const Settings = result.Settings;
  return <Settings initialTab={initialTab} tabIds={tabIds} hideNav={hideNav} />;
}

class RenderBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    try {
      console.error('[surfcore-desktop] 界面渲染错误', error, info);
    } catch {
      /* ignore */
    }
  }

  render() {
    if (this.state.error) {
      const detail = String(this.state.error?.stack || this.state.error?.message || this.state.error);
      return (
        <div className="sc-error-panel sc-fatal" role="alert">
          <div className="sc-error-panel-title">界面渲染出错（已拦截，避免白屏）</div>
          <pre className="sc-fatal-stack">{detail}</pre>
          <div className="sc-error-hint">提示：点击「重试」重新渲染；若仍失败，查看桌面端控制台日志。</div>
          <button type="button" className="sc-btn" onClick={() => this.setState({ error: null })}>
            重试
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function App() {
  const [tab, setTab] = useState('dashboard');
  const [refreshTick, setRefreshTick] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [personaVisited, setPersonaVisited] = useState(false);
  const [personaTab, setPersonaTab] = useState('characters');
  const [settingsVisited, setSettingsVisited] = useState(false);
  const [settingsPage, setSettingsPage] = useState('business');
  const [sectionId, setSectionId] = useState('');
  const [dashboardData, setDashboardData] = useState(null);
  const [dashboardIssue, setDashboardIssue] = useState(null);
  const clientPresets = useSyncExternalStore(appearanceRegistry.subscribe, appearanceRegistry.snapshot);
  const { presets, issues } = useMemo(() => collectAppearancePresets(dashboardData, clientPresets), [dashboardData, clientPresets]);
  const sections = useMemo(() => buildCardDefs(dashboardData), [dashboardData]);
  const prefs = useAppearancePrefs(presets);
  const onDashboardData = useCallback((data, issue = null) => {
    if (data) setDashboardData(data);
    setDashboardIssue(issue);
  }, []);
  const timerRef = useRef(null);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  const doRefresh = () => {
    setRefreshTick((n) => n + 1);
    setRefreshing(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setRefreshing(false), 900);
  };

  const openTab = (next) => {
    setTab(next);
    if (next === 'persona') setPersonaVisited(true);
    if (next === 'settings') setSettingsVisited(true);
  };

  const customize = (id) => {
    setSectionId(id);
    setSettingsPage('personalization');
    openTab('settings');
  };

  const usingPersonalization = tab === 'settings' && settingsPage === 'personalization';

  return (
    <>
      <div className="sc-topbar">
        <div className="sc-brand">
          <img className="sc-brand-mark" src={BRAND_MARK_DATA_URL} width="24" height="24" alt="" aria-hidden="true" draggable="false" />
          SurfCore-X <small>桌面控制台</small>
        </div>
        <div className="sc-tabs" role="tablist" aria-label="主导航" data-active={tab}>
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={'sc-tab' + (tab === t.id ? ' active' : '')}
              onClick={() => openTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="sc-topbar-spacer" />
        <button
          type="button"
          className={'sc-btn sc-refresh' + (refreshing ? ' is-refreshing' : '')}
          onClick={doRefresh}
          title="刷新当前页面数据：主页面（含顶部快捷开关）与 QQ 桥接页立即重新拉取状态；不会丢弃设置页里未保存的修改"
        >
          <span className="sc-refresh-icon" aria-hidden="true">
            ↻
          </span>
          刷新
        </button>
      </div>

      {!usingPersonalization && (prefs.serverIssue || prefs.cacheIssue || prefs.pending || prefs.dirty) ? (
        <div className="sc-appearance-banner" role="status">
          <span>{prefs.serverIssue || prefs.cacheIssue ? '个性化状态异常' : prefs.dirty ? '正在预览未保存的个性化' : '个性化尚未同步到桌面宿主'}</span>
          <button type="button" className="sc-btn" onClick={() => customize('')}>打开个性化</button>
        </div>
      ) : null}

      {tab === 'dashboard' ? <div className="sc-pills-bar" role="region" aria-label="快捷开关">
        <Pills refreshTick={refreshTick} />
      </div> : null}
      <div className="sc-dashboard-wrap" hidden={tab !== 'dashboard'}>
        <RenderBoundary key="dashboard">
          <Dashboard refreshTick={refreshTick} activeTab={tab === 'dashboard'} appearance={prefs.draft} onDashboardData={onDashboardData} onCustomize={customize} />
        </RenderBoundary>
      </div>

      {/* 人格页首次打开后保持挂载（display:none 切换）：保留「角色」「目的」里未保存的修改；子导航只列这两个页签。 */}
      <div className="sc-settings-wrap" data-page="persona" style={{ display: tab === 'persona' ? 'flex' : 'none' }}>
        {personaVisited ? (
          <>
            <nav className="sc-settings-nav" aria-label="人格分类">
              <button type="button" className="sc-btn" aria-current={personaTab === 'characters' ? 'page' : undefined} onClick={() => setPersonaTab('characters')}>角色</button>
              <button type="button" className="sc-btn" aria-current={personaTab === 'purpose' ? 'page' : undefined} onClick={() => setPersonaTab('purpose')}>目的</button>
            </nav>
            <div className="sc-main">
              <RenderBoundary key="persona">
                <SettingsView kind="人格页" initialTab={personaTab} tabIds={['characters', 'purpose']} hideNav />
              </RenderBoundary>
            </div>
          </>
        ) : null}
      </div>

      {tab === 'qqbridge' ? (
        <RenderBoundary key="qqbridge">
          <QqBridgePage refreshTick={refreshTick} />
        </RenderBoundary>
      ) : null}

      {/* 设置页首次打开后保持挂载（display:none 切换）：保留插件设置里未保存的修改与当前页签；顶部快捷开关已搬到主页面。 */}
      <div className="sc-settings-wrap" style={{ display: tab === 'settings' ? 'flex' : 'none' }}>
        {settingsVisited ? (
          <>
            <nav className="sc-settings-nav" aria-label="设置分类">
              <button type="button" className="sc-btn" aria-current={settingsPage === 'business' ? 'page' : undefined} onClick={() => setSettingsPage('business')}>功能设置</button>
              <button type="button" className="sc-btn" aria-current={settingsPage === 'personalization' ? 'page' : undefined} onClick={() => setSettingsPage('personalization')}>个性化</button>
            </nav>
            <div className="sc-main" hidden={settingsPage !== 'business'}>
              <RenderBoundary key="settings">
                <SettingsView />
              </RenderBoundary>
            </div>
            {settingsPage === 'personalization' ? <div className="sc-main">
              <RenderBoundary key="personalization">
                <Personalization prefs={prefs} presets={presets} issues={issues} sections={sections} sectionId={sectionId}
                  onSectionChange={setSectionId} sourceIssue={dashboardIssue} retrySource={doRefresh} />
              </RenderBoundary>
            </div> : null}
          </>
        ) : null}
      </div>
    </>
  );
}

createRoot(document.getElementById('root')).render(<App />);
