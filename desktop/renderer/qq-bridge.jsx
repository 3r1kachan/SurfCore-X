import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { API, getJson, postJson } from './api.js';
import {
  ErrorBlock,
  callGet,
  errInfo,
  slGet,
  useResource,
} from './qq-bridge/widgets.jsx';
import {
  POLL_MS,
  SUBTABS,
  deriveBands,
  headerAction,
  pickEmbedApi,
} from './qq-bridge/model.js';
import { BackendPanel, SnowLumaMode } from './qq-bridge/backend.jsx';
import {
  LLBOT_HOST_POLL_INTERVAL_MS,
  fetchLlbotHostStatus,
  projectLlbotHost,
  resolveBackendMode,
} from './qq-bridge/backend-model.js';
import { NativeMode } from './qq-bridge/native/state.jsx';
import { OverviewPanel } from './qq-bridge/panels-overview.jsx';
import { AccountsPanel } from './qq-bridge/panels-config.jsx';
import { DebugPanel, LogsPanel, ProcessesPanel } from './qq-bridge/panels-ops.jsx';
import { SettingsPanel, UpdatesPanel, WebuiPanel } from './qq-bridge/panels-system.jsx';

/**
 * QQ 桥接 · SnowLuma 整合页
 *
 * 数据来源（全部相对路径，经桌面宿主同源代理）：
 *   GET  /dsh-surfcore/api/desktop/snowluma/status        宿主生命周期状态（顶层 {ok:true,state,...}）
 *   POST /dsh-surfcore/api/desktop/snowluma/{start|stop|restart}
 *   GET  /dsh-surfcore/api/snowluma/status                SnowLuma 可达性 + 管理员认证态
 *   GET  /dsh-surfcore/api/snowluma/overview              账号列表/进程/连接等
 *   GET  /dsh-surfcore/api/dashboard                      QQ 登录与 OneBot 连接状态
 *   GET  /dsh-surfcore/api/services                       服务列表（安装探测）
 * 管理员令牌只存在后端内存；本页从不读取、显示或存储令牌与密码。
 *
 * 重要事实：SnowLuma 是第三方独立软件，QQ 登录只能在官方 QQ 客户端完成；本页没有、也不会有用二维码登录 QQ 的入口。
 */
export function QqBridgePage({ refreshTick = 0 }) {
  const [tab, setTab] = useState('overview');
  const [actionError, setActionError] = useState({ error: null });
  const [busyKey, setBusyKey] = useState('');
  const [loginNotice, setLoginNotice] = useState('');
  const [pendingLoginScroll, setPendingLoginScroll] = useState(false);

  // 内置 LLBot 底座（宿主 API /desktop/llbot/*）：独立于 /qq-backend 快照与 SnowLuma 轮询。
  // 读取失败写入 llbotHostError（含 code/hint），由 BackendPanel 的「内置 LLBot 底座」错误块展示。
  const [llbotHost, setLlbotHost] = useState(null);
  const [llbotHostError, setLlbotHostError] = useState(null);
  const llbotSeqRef = useRef(0);
  const llbotAliveRef = useRef(true);
  useEffect(() => {
    llbotAliveRef.current = true;
    return () => {
      llbotAliveRef.current = false;
    };
  }, []);
  const refreshLlbotHost = useCallback(async () => {
    const seq = ++llbotSeqRef.current;
    try {
      const data = await fetchLlbotHostStatus();
      if (llbotAliveRef.current && seq === llbotSeqRef.current) {
        setLlbotHost(data);
        setLlbotHostError(null);
      }
      return data;
    } catch (cause) {
      if (llbotAliveRef.current && seq === llbotSeqRef.current) {
        setLlbotHostError({ ...errInfo(cause, '读取内置 LLBot 状态失败'), title: '读取内置 LLBot 状态失败' });
      }
      throw cause;
    }
  }, []);
  // 每 5s 轮询；页面隐藏时跳过（恢复可见后下一次 tick 立即刷新）。
  useEffect(() => {
    refreshLlbotHost().catch(() => {});
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      refreshLlbotHost().catch(() => {});
    }, LLBOT_HOST_POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [refreshLlbotHost]);

  // 后端选择的快照决定其它接口是否允许轮询。外部后端生效时，SnowLuma 专属资源保持 enabled=false，
  // 既不请求也不展示 SnowLuma 的未安装/未登录报错；后端快照未到达前同样先不探测 SnowLuma。
  const backend = useResource(() => callGet(getJson, `${API}/qq-backend`), [refreshTick], { intervalMs: POLL_MS });
  const backendData = backend.data && backend.data.ok !== false ? backend.data : null;
  const backendMode = resolveBackendMode(backendData);
  const nativeActive = backendMode.nativeActive === true;
  const legacyEnabled = backendMode.known && !backendMode.externalActive;
  const host = useResource(() => callGet(getJson, `${API}/desktop/snowluma/status`), [refreshTick], { intervalMs: POLL_MS, enabled: legacyEnabled && !nativeActive });
  const sl = useResource(() => slGet('/status'), [refreshTick], { intervalMs: POLL_MS, enabled: legacyEnabled && !nativeActive });
  const svc = useResource(() => callGet(getJson, `${API}/services`), [refreshTick], { intervalMs: POLL_MS, enabled: legacyEnabled && !nativeActive });
  const dash = useResource(() => callGet(getJson, `${API}/dashboard`), [refreshTick], { intervalMs: POLL_MS, enabled: legacyEnabled && !nativeActive });

  const reloadAll = useCallback(() => {
    backend.reload();
    refreshLlbotHost().catch(() => {});
    host.reload();
    sl.reload();
    svc.reload();
    dash.reload();
  }, [backend.reload, refreshLlbotHost, host.reload, sl.reload, svc.reload, dash.reload]);

  const reloadRef = useMemo(() => reloadAll, [reloadAll]);
  useEffect(() => {
    if (refreshTick) reloadRef();
  }, [refreshTick, reloadRef]);

  const hostData = legacyEnabled && host.data && host.data.ok !== false ? host.data : null;
  const slData = legacyEnabled && sl.data && sl.data.ok !== false ? sl.data : null;
  const authed = Boolean(slData && slData.auth && slData.auth.authenticated === true);
  const bands = deriveBands({ svc: svc.data, dash: dash.data, host: hostData, sl: slData });
  const embedApi = useMemo(() => (typeof window !== 'undefined' ? pickEmbedApi(window) : null), []);
  const webuiUrl = (hostData && hostData.webuiUrl) || (slData && slData.webui && slData.webui.url) || '';
  const action = headerAction({ host: hostData, authenticated: authed });
  const llbotBuiltin = projectLlbotHost(llbotHost);
  const llbotBuiltinActive = llbotBuiltin.builtinActive === true;

  const statusError = legacyEnabled && sl.error ? { ...sl.error, title: '读取 SnowLuma 状态失败' } : null;
  const hostReadError = legacyEnabled && host.error ? { ...host.error, title: '读取 SnowLuma 生命周期状态失败' } : null;

  const goLogin = useCallback(() => {
    setTab('overview');
    setPendingLoginScroll(true);
  }, []);

  useEffect(() => {
    if (!pendingLoginScroll || tab !== 'overview') return;
    setPendingLoginScroll(false);
    const timer = setTimeout(() => {
      if (typeof document === 'undefined') return;
      const el = document.getElementById('qqbr-login');
      if (el && typeof el.scrollIntoView === 'function') {
        try {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } catch {
          el.scrollIntoView();
        }
      }
    }, 60);
    return () => clearTimeout(timer);
  }, [pendingLoginScroll, tab]);

  const startSnowLuma = async () => {
    setBusyKey('start');
    setActionError({ error: null });
    try {
      await postJson(`${API}/desktop/snowluma/start`, {});
      reloadAll();
    } catch (cause) {
      setActionError({ error: errInfo(cause, '启动 SnowLuma 失败') });
    } finally {
      setBusyKey('');
    }
  };

  const onHeaderAction = () => {
    if (action.kind === 'start') {
      startSnowLuma();
      return;
    }
    if (action.kind === 'goto' && action.target) {
      setTab(action.target);
      return;
    }
    if (action.kind === 'refresh') reloadAll();
  };

  const onLoginSuccess = (data) => {
    setLoginNotice(data && data.mustChangePassword ? 'SnowLuma 提示需要先修改管理员密码：请到「官方 WebUI」子页修改，再回来使用其它分区。' : '');
    reloadAll();
  };

  const onLoggedOut = () => {
    setLoginNotice('');
    reloadAll();
  };

  const onGoTab = useCallback((next) => {
    setTab(next);
  }, []);

  const renderPanel = () => {
    switch (tab) {
      case 'overview':
        return (
          <OverviewPanel
            sl={slData}
            svc={svc.data}
            dash={dash.data}
            host={hostData}
            authed={authed}
            embedApi={embedApi}
            loginNotice={loginNotice}
            onLoginSuccess={onLoginSuccess}
            onLoggedOut={onLoggedOut}
            reloadAll={reloadAll}
            onGoTab={onGoTab}
            postJson={postJson}
          />
        );
      case 'accounts':
        return <AccountsPanel authed={authed} onGoLogin={goLogin} />;
      case 'processes':
        return <ProcessesPanel authed={authed} onGoLogin={goLogin} />;
      case 'logs':
        return <LogsPanel authed={authed} onGoLogin={goLogin} />;
      case 'debug':
        return <DebugPanel authed={authed} onGoLogin={goLogin} />;
      case 'settings':
        return <SettingsPanel authed={authed} onGoLogin={goLogin} onGoTab={onGoTab} embedApi={embedApi} webuiUrl={webuiUrl} />;
      case 'updates':
        return <UpdatesPanel authed={authed} onGoLogin={goLogin} onGoTab={onGoTab} embedApi={embedApi} webuiUrl={webuiUrl} />;
      case 'webui':
        return <WebuiPanel host={hostData} webuiUrl={webuiUrl} onGoTab={onGoTab} />;
      default:
        return null;
    }
  };

  return (
    <div className="sc-qqbridge sc-qqbr" data-qqbridge-page="1" data-qqbr-root="1">
      <header className="sc-qqbr-head">
        <div className="sc-qqbr-head-main">
          <h2 className="sc-qqbr-title">QQ 桥接</h2>
          <div className="sc-qqbr-sub">
            {backendMode.externalActive && nativeActive
              ? '后端配置与运行时实际生效的后端不一致（兼容后端与原生 QQ 之间切换后尚未重启）。请到「设置」页重启 QQ 桥接或重启桌面应用；本页已按运行时实际生效的后端展示，不显示未经确认的在线状态。'
              : backendMode.externalActive
                ? llbotBuiltinActive
                  ? `当前使用 LLBot 后端（内置 LLBot 底座 v${llbotBuiltin.version} 可用）。在「后端」区域启动/停止底座、查看插件就绪状态与外部连接参数；SnowLuma 专属管理面板已收起，切回 legacy-snowluma 并重启 QQ 桥接后恢复。`
                  : '当前使用 LLBot / 外部 OneBot 后端。在此查看 QQ 后端、LLBot 自动发现、接入配置与运行时状态；SnowLuma 专属管理面板已收起，切回 legacy-snowluma 并重启 QQ 桥接后恢复。'
                : nativeActive
                  ? '当前使用原生 QQ（Native）后端：本页只投影后端返回的真实状态与空态（未配置 / 未登录 / 离线 / 未知），不连接真实 QQ，也不显示未经后端确认的在线状态。'
                  : '整合 SnowLuma 的 QQ 运行状态、账号配置、进程注入、日志、调试与系统设置；高风险操作（改密/TOTP、备份导入导出、更新重启、任意调试写动作）引导至官方 WebUI。'}
          </div>
        </div>
        <div className="sc-qqbr-head-actions">
          {!backendMode.externalActive ? (
            nativeActive ? null : (
              <button type="button" className={action.kind === 'start' || action.kind === 'goto' ? 'sc-btn primary' : 'sc-btn'} disabled={action.kind === 'wait' || busyKey === 'start'} onClick={onHeaderAction}>
                {busyKey === 'start' ? '启动中…' : action.label}
              </button>
            )
          ) : null}
          <button type="button" className="sc-btn" onClick={reloadAll}>
            刷新
          </button>
        </div>
      </header>

      <BackendPanel
        snapshot={backendData}
        onSnapshot={backend.replace}
        llbotHost={llbotHost}
        llbotHostError={llbotHostError}
        onRefreshLlbotHost={refreshLlbotHost}
      />

      {backend.error ? (
        <ErrorBlock error={{ ...backend.error, title: '读取 QQ 后端配置失败' }} onRetry={backend.reload} retryLabel="重试读取" />
      ) : null}

      <SnowLumaMode snapshot={backendData} mode={backendMode}>
        {actionError.error ? (
          <div className="sc-qqbr-head-error">
            <ErrorBlock error={actionError.error} />
            <div className="sc-qqbridge-actions">
              <button type="button" className="sc-btn" disabled={busyKey === 'start'} onClick={startSnowLuma}>
                重试启动
              </button>
            </div>
          </div>
        ) : null}

        <ol className="sc-qqbr-bands" aria-label="SnowLuma 四段状态">
          {bands.map((band) => (
            <li key={band.key} className={`sc-qqbr-band sc-qqbr-band-${band.tone}`} data-band={band.key} data-tone={band.tone}>
              <span className="sc-qqbr-band-step" aria-hidden="true">
                {band.step}
              </span>
              <div className="sc-qqbr-band-main">
                <div className="sc-qqbr-band-top">
                  <span className="sc-qqbr-band-title">{band.title}</span>
                  <span className={`sc-badge ${band.tone}`}>{band.label}</span>
                </div>
                {band.detail ? <div className="sc-qqbr-band-detail sc-dim">{band.detail}</div> : null}
              </div>
            </li>
          ))}
        </ol>

        {statusError ? <ErrorBlock error={statusError} onRetry={sl.reload} retryLabel="重试读取" /> : null}
        {hostReadError ? <ErrorBlock error={hostReadError} onRetry={host.reload} retryLabel="重试读取" /> : null}
        {legacyEnabled && svc.error && !hostData ? <ErrorBlock error={{ ...svc.error, title: '读取服务列表失败' }} onRetry={svc.reload} /> : null}
        {legacyEnabled && dash.error && !dash.data ? <ErrorBlock error={{ ...dash.error, title: '读取 QQ 连接状态失败' }} onRetry={dash.reload} /> : null}

        <nav className="sc-qqbr-tabs" role="tablist" aria-label="QQ 桥接分区">
          {SUBTABS.map((item) => {
            const gated = item.id !== 'overview' && item.id !== 'webui';
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                id={`qqbr-tab-${item.id}`}
                aria-selected={tab === item.id}
                aria-controls={`qqbr-panel-${item.id}`}
                className={tab === item.id ? 'sc-qqbr-tab sc-qqbr-tab-active' : 'sc-qqbr-tab'}
                onClick={() => setTab(item.id)}
              >
                {item.label}
                {gated && !authed ? <span className="sc-qqbr-tab-lock" aria-label="需要管理员登录" title="需要 SnowLuma 管理员登录">·需登录</span> : null}
              </button>
            );
          })}
        </nav>

        <div className="sc-qqbr-tabpanel" role="tabpanel" id={`qqbr-panel-${tab}`} aria-labelledby={`qqbr-tab-${tab}`}>
          {renderPanel()}
        </div>

        <footer className="sc-qqbr-foot sc-dim">
          SnowLuma 是第三方独立软件：SurfCore 不附带、不打包、不复制、不自动部署它，只发现并启动本机已安装的实例，并通过本机回环接口读写。QQ 登录只能在官方 QQ 客户端完成；SnowLuma 管理员登录 ≠ QQ 登录。{webuiUrl ? ` 官方 WebUI：${webuiUrl}` : ''}
        </footer>
      </SnowLumaMode>

      {nativeActive ? <NativeMode snapshot={backendData} onRefresh={backend.reload} /> : null}

      {backendMode.externalActive ? (
        <footer className="sc-qqbr-foot sc-dim" data-qqbr-external-footer="1">
          {llbotBuiltinActive
            ? `当前使用 LLBot 后端（内置 LLBot 底座 v${llbotBuiltin.version} 可用）：内置底座由 SurfCore 桌面宿主负责启动/停止，无需另外下载或手动启动外部 LLBot。请在上方「内置 LLBot 底座」查看 OneBot11 / NT 协议插件是否就绪；未就绪时打开 WebUI → 插件市场安装/启用并完成配置，QQ 登录须在官方 QQ 客户端完成，并按要求填写 Auth Token。切换到外部 OneBot 后端时，展开「外部 LLBot / 其他 OneBot 连接参数与自动发现」填写；切换或保存后需重启 QQ 桥接生效。`
            : '当前使用 LLBot / 外部 OneBot 后端：在上方填写外部 LLBot 连接参数并测试连接；需要先在外部 LLBot 中启用 OneBot 11 插件。配置或切换后需重启 QQ 桥接生效。'}
        </footer>
      ) : null}
    </div>
  );
}

export default QqBridgePage;
