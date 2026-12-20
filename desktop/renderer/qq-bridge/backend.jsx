import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Badge, ErrorBlock, Notice, errInfo } from './widgets.jsx';
import { SUBTABS } from './model.js';
import {
  createLlbotDraft,
  fetchBackendConfig,
  formatBackendLabel,
  formatLoginSummary,
  formatRuntimeError,
  llbotHostAction,
  llbotTestSuccessSummary,
  mergeBackendOptions,
  openLlbotWebui,
  projectNativeState,
  projectLlbotHost,
  resolveBackendMode,
  saveBackendChoice,
  saveLlbotBackend,
  testLlbotBackend,
} from './backend-model.js';

// ── 外部后端分支：收起 SnowLuma 管理界面（不发起任何 SnowLuma 请求） ─────────────

/** 外部后端下的提示 + 显式折叠区。SnowLuma 的 8 个子页签只作为不可用占位展示。 */
export function ExternalBackendNotice({ mode }) {
  return (
    <section className="sc-qqbr-legacy" aria-label="SnowLuma（旧版兼容）" data-qqbr-snowluma-folded="1">
      <div className="sc-qqbr-notice sc-qqbr-notice-warn sc-qqbr-backend-banner" role="status" data-qqbr-external="1">
        当前使用 LLBot/外部 OneBot 后端；SnowLuma 管理面板仅在切回 legacy-snowluma 后可用（保存切换后需重启 QQ 桥接生效）。
      </div>
      {mode && mode.restartRequired ? (
        <Notice tone="info">
          已保存的后端配置为 {formatBackendLabel(mode.configured)}，但运行时生效后端仍为 {formatBackendLabel(mode.effective)}。请到「设置」页重启 QQ 桥接或重启桌面应用；重启前不会显示也不请求 SnowLuma 管理面板。
        </Notice>
      ) : null}
      <details className="sc-qqbr-details sc-qqbr-legacy-details" data-qqbr-legacy-details="1">
        <summary>SnowLuma（旧版兼容）— 查看已收起的 8 个管理子页签</summary>
        <p className="sc-qqbr-hintline sc-dim">
          以下 SnowLuma 管理入口仅在当前生效后端为 legacy-snowluma 且重启 QQ 桥接后恢复。现在不会请求 SnowLuma 接口，也不会显示 SnowLuma 的未安装/未登录报错。
        </p>
        <ul className="sc-qqbr-legacy-tabs" aria-label="SnowLuma 已收起的子页签">
          {SUBTABS.map((item) => (
            <li key={item.id}>
              <span className="sc-qqbr-tab sc-qqbr-tab-disabled" aria-disabled="true">
                {item.label}
              </span>
            </li>
          ))}
        </ul>
        <p className="sc-qqbr-hintline sc-dim">
          SnowLuma 管理员登录与各管理面板仅在切回 legacy-snowluma 并重启 QQ 桥接生效后恢复；QQ 登录仍只能在官方 QQ 客户端完成。
        </p>
      </details>
    </section>
  );
}

/** 页面级渲染分支：外部生效时只显示收起区，旧版分支才渲染原有完整 SnowLuma UI。 */
export function SnowLumaMode({ snapshot, mode: providedMode, children }) {
  const mode = providedMode || resolveBackendMode(snapshot);
  // 原生后端生效（或已保存但未生效）时不渲染 SnowLuma 管理界面，也不请求 SnowLuma 接口。
  if (mode.nativeActive) return null;
  if (mode.externalActive) return <ExternalBackendNotice mode={mode} />;
  return <>{children}</>;
}

function BoolStatusBadge({ value, trueText, falseText, unknownText = '未知' }) {
  if (value === true) return <Badge tone="ok">{trueText}</Badge>;
  if (value === false) return <Badge tone="muted">{falseText}</Badge>;
  return <Badge tone="muted">{unknownText}</Badge>;
}

function safeDomId(value) {
  return String(value).replace(/[^a-zA-Z0-9_-]/g, '-');
}

// ── 内置 LLBot 底座面板（宿主 /desktop/llbot/* 的纯展示；动作由 BackendPanel 注入） ────────

function llbotPluginText(value) {
  if (value === true) return '已就绪';
  if (value === false) return '未就绪';
  return '未知';
}

function llbotPluginTone(value) {
  if (value === true) return 'ok';
  if (value === false) return 'warn';
  return 'muted';
}

function LlbotPluginHints({ projection }) {
  if (!projection || !projection.known) return null;
  const plugins = projection.plugins || {};
  const notReady = [];
  const unknown = [];
  if (plugins.onebot11 === false) notReady.push('OneBot11 插件');
  if (plugins.ntProtocol === false) notReady.push('NT 协议插件');
  if (plugins.onebot11 === null || plugins.onebot11 === undefined) unknown.push('OneBot11 插件');
  if (plugins.ntProtocol === null || plugins.ntProtocol === undefined) unknown.push('NT 协议插件');
  return (
    <>
      {notReady.length ? (
        <div className="sc-qqbr-hintline sc-dim" data-qqbr-llbot-plugin-hint="not-ready">
          {notReady.join('、')}尚未就绪：点击「打开 WebUI」→ 进入插件市场安装/启用并完成配置；QQ 登录须在官方 QQ 客户端完成，并按插件要求填写 Auth Token。
        </div>
      ) : null}
      {unknown.length ? (
        <div className="sc-qqbr-hintline sc-dim" data-qqbr-llbot-plugin-hint="unknown">
          宿主未返回 {unknown.join('、')} 的就绪状态：请点击「打开 WebUI」→ 插件市场确认是否已安装/启用；QQ 登录须在官方 QQ 客户端完成，并按插件要求填写 Auth Token。
        </div>
      ) : null}
      {projection.pluginsReady ? (
        <div className="sc-qqbr-hintline sc-dim" data-qqbr-llbot-plugin-hint="ready">
          OneBot11 与 NT 协议插件均已就绪。若 QQ 尚未登录，请先登录官方 QQ 客户端；OneBot 11 的 Auth Token 需与插件配置一致。
        </div>
      ) : null}
    </>
  );
}

/**
 * 内置 LLBot 底座：状态徽标 + owned/pid/WebUI/数据目录 + 插件就绪 + 启动/停止/重启/打开 WebUI/刷新。
 * 纯展示组件：builtin = { host, error, busy, actionError, feedback, onStart, onStop, onRestart, onRefresh, onOpenWebui, onRetryAction }。
 * host 是宿主 /desktop/llbot/status 的响应；error 是读取状态失败时的错误视图；actionError 是动作失败的错误视图。
 */
export function LlbotBuiltinPanel({ builtin = null }) {
  const b = builtin && typeof builtin === 'object' ? builtin : {};
  const p = projectLlbotHost(b.host);
  const readError = b.error || null;
  const actionError = b.actionError || null;
  const feedback = b.feedback || null;
  const busy = b.busy ? String(b.busy) : '';
  const actionBusy = Boolean(busy);
  const badgeLabel = readError ? '状态读取失败' : p.known ? p.stateLabel : '读取中…';
  const badgeTone = readError ? 'bad' : p.known ? p.stateTone : 'muted';

  return (
    <section
      className="sc-qqbr-backend-wizard sc-qqbr-llbot-builtin"
      aria-labelledby="qqbr-builtin-llbot-title"
      data-qqbr-llbot-builtin="1"
      data-qqbr-llbot-state={p.state}
      aria-busy={actionBusy}
    >
      <div className="sc-qqbr-backend-wizard-head">
        <h4 id="qqbr-builtin-llbot-title" className="sc-qqbr-backend-subtitle">
          内置 LLBot 底座
        </h4>
        <div className="sc-qqbr-backend-discovery-badges" data-qqbr-llbot-badges="1">
          <Badge tone="info">内置底座 v{p.version}</Badge>
          <Badge tone={badgeTone}>{badgeLabel}</Badge>
        </div>
      </div>
      <p className="sc-qqbr-backend-wizard-intro" data-qqbr-llbot-summary="1">
        内置 LLBot 底座随桌面版提供，由桌面宿主负责启动/停止，无需另外下载或手动启动外部 LLBot。状态每 5 秒自动刷新一次（页面隐藏时暂停）；也可以随时点击「刷新状态」。
      </p>

      <div className="sc-qqbr-backend-runtime" role="group" aria-label="内置 LLBot 状态详情" data-qqbr-llbot-detail="1">
        <div className="sc-qqbr-backend-runtime-grid">
          <div className="sc-qqbr-backend-runtime-item">
            <div className="sc-qqbr-backend-runtime-label">进程归属（owned）</div>
            <div className="sc-qqbr-backend-runtime-value" data-qqbr-llbot-owned={p.owned ? 'true' : 'false'}>
              {p.known ? (p.owned ? 'owned：是（由 SurfCore 启动并管理）' : 'owned：否（非本程序启动）') : 'owned：—'}
            </div>
          </div>
          <div className="sc-qqbr-backend-runtime-item">
            <div className="sc-qqbr-backend-runtime-label">进程 PID</div>
            <div className="sc-qqbr-backend-runtime-value" data-qqbr-llbot-pid={p.pid || '—'}>
              {p.pid || '—'}
            </div>
          </div>
          <div className="sc-qqbr-backend-runtime-item">
            <div className="sc-qqbr-backend-runtime-label">WebUI 地址（仅本机 http://127.0.0.1…）</div>
            <div className="sc-qqbr-backend-runtime-value sc-qqbr-break" data-qqbr-llbot-webui={p.webuiRaw || '—'}>
              {p.webuiUrl ? (
                <a
                  href={p.webuiUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-qqbr-llbot-webui-link="1"
                  title="仅允许打开 http://127.0.0.1 本机地址"
                >
                  {p.webuiUrl}
                </a>
              ) : p.webuiUnsafe ? (
                <span data-qqbr-llbot-webui-unsafe="1">
                  已拒绝显示 WebUI 链接（仅允许 http://127.0.0.1…）：{p.webuiRaw}
                </span>
              ) : (
                '—'
              )}
            </div>
          </div>
          <div className="sc-qqbr-backend-runtime-item">
            <div className="sc-qqbr-backend-runtime-label">数据目录</div>
            <div className="sc-qqbr-backend-runtime-value sc-qqbr-break" data-qqbr-llbot-datadir="1">
              {p.dataDir || '—'}
            </div>
          </div>
        </div>
      </div>

      <div
        className="sc-qqbr-backend-discovery"
        role="group"
        aria-label="内置 LLBot 插件状态"
        data-qqbr-llbot-plugins="1"
      >
        <div className="sc-qqbr-backend-subtitle">插件状态</div>
        <div className="sc-qqbr-backend-discovery-badges">
          <span data-qqbr-llbot-plugin="onebot11">
            OneBot11 插件：<Badge tone={llbotPluginTone(p.plugins.onebot11)}>{llbotPluginText(p.plugins.onebot11)}</Badge>
          </span>
          <span data-qqbr-llbot-plugin="ntProtocol">
            NT 协议插件：<Badge tone={llbotPluginTone(p.plugins.ntProtocol)}>{llbotPluginText(p.plugins.ntProtocol)}</Badge>
          </span>
          <Badge tone={!p.known ? 'muted' : p.pluginsReady ? 'ok' : 'warn'}>
            {!p.known ? '插件状态未知' : p.pluginsReady ? '插件已就绪' : '插件未就绪'}
          </Badge>
        </div>
        <LlbotPluginHints projection={p} />
      </div>

      <div className="sc-qqbridge-actions sc-qqbr-backend-form-actions" role="group" aria-label="内置 LLBot 操作" data-qqbr-llbot-actions="1">
        <button
          type="button"
          className="sc-btn primary"
          data-qqbr-llbot-start="1"
          aria-busy={busy === 'start'}
          disabled={!p.canStart || actionBusy}
          onClick={() => b.onStart && b.onStart()}
        >
          {busy === 'start' ? '启动中…' : p.startLabel}
        </button>
        <button
          type="button"
          className="sc-btn"
          data-qqbr-llbot-stop="1"
          aria-busy={busy === 'stop'}
          disabled={!p.canStop || actionBusy}
          onClick={() => b.onStop && b.onStop()}
        >
          {busy === 'stop' ? '停止中…' : '停止'}
        </button>
        <button
          type="button"
          className="sc-btn"
          data-qqbr-llbot-restart="1"
          aria-busy={busy === 'restart'}
          disabled={!p.canRestart || actionBusy}
          onClick={() => b.onRestart && b.onRestart()}
        >
          {busy === 'restart' ? '重启中…' : '重启'}
        </button>
        <button
          type="button"
          className="sc-btn"
          data-qqbr-llbot-open-webui="1"
          disabled={!p.webuiUrl}
          title={p.webuiUrl ? '在系统浏览器打开内置 LLBot WebUI（仅限 http://127.0.0.1）' : '宿主尚未返回安全的 http://127.0.0.1 WebUI 地址'}
          onClick={() => b.onOpenWebui && b.onOpenWebui()}
        >
          打开 WebUI
        </button>
        <button
          type="button"
          className="sc-btn"
          data-qqbr-llbot-refresh="1"
          aria-busy={busy === 'refresh'}
          disabled={actionBusy}
          onClick={() => b.onRefresh && b.onRefresh()}
        >
          {busy === 'refresh' ? '刷新中…' : '刷新状态'}
        </button>
      </div>

      {readError ? (
        <div data-qqbr-llbot-read-error="1">
          <ErrorBlock error={{ ...readError, title: '读取内置 LLBot 状态失败' }} onRetry={b.onRefresh} retryLabel="重试读取状态" />
        </div>
      ) : null}
      {p.error ? (
        <div data-qqbr-llbot-state-error="1">
          <ErrorBlock error={p.error} onRetry={b.onStart} retryLabel="重试启动" />
        </div>
      ) : null}
      {actionError ? (
        <div data-qqbr-llbot-action-error="1">
          <ErrorBlock error={actionError} onRetry={b.onRetryAction} retryLabel="重试" />
        </div>
      ) : null}
      {feedback ? (
        <div
          className="sc-qqbr-notice sc-qqbr-notice-info sc-qqbr-backend-feedback"
          role="status"
          aria-live="polite"
          data-qqbr-llbot-feedback={feedback.kind || 'info'}
        >
          {feedback.text}
        </div>
      ) : null}
    </section>
  );
}

// ── 纯展示层（可由 SSR 测试直接按后端快照渲染） ────────────────────────────────

/**
 * 后端区 / LLBot 向导的纯展示组件。所有写操作通过回调交由容器执行；
 * 绝不把 accessToken / wsToken 的服务端值传入 value 或 placeholder。
 */
export function BackendView({
  snapshot = null,
  draft,
  busy = '',
  testResult = null,
  testError = null,
  saveError = null,
  switchError = null,
  refreshError = null,
  feedback = null,
  builtin = null,
  onDraftChange,
  onToggleClear,
  onRefresh,
  onTest,
  onSave,
  onSwitch,
  onRetrySwitch,
}) {
  const mode = resolveBackendMode(snapshot);
  const nativeMode = mode.nativeActive;
  const nativeProjection = nativeMode ? projectNativeState(snapshot) : null;
  const builtinPanel = builtin && typeof builtin === 'object' ? builtin : null;
  const builtinState = projectLlbotHost(builtinPanel && builtinPanel.host);
  // 「内置 LLBot 可用/运行中」时，后端选项与向导文案改为内置底座说明（外部字段随后折叠）。
  const builtinActive = builtinState.builtinActive === true;
  const options = mergeBackendOptions(snapshot && snapshot.supportedBackends, { known: mode.known }).map((opt) => {
    if (opt.id !== 'llbot' || !builtinActive) return opt;
    return {
      ...opt,
      shortNote: `内置 · v${builtinState.version} · 无需外部安装`,
      description:
        '内置 LLBot（已内置，点击启动即可）：SurfCore 桌面版自带 LLBot 底座与 OneBot11 / NT 协议插件，点击上方「内置 LLBot 底座」的「启动」即可使用；仍可切换到 external-onebot，或展开外部 LLBot 参数填写外部实例。',
      serverNote: '',
    };
  });
  const llbot = snapshot && snapshot.llbot && typeof snapshot.llbot === 'object' ? snapshot.llbot : {};
  const runtime = snapshot && snapshot.runtime && typeof snapshot.runtime === 'object' ? snapshot.runtime : {};
  const d = draft || createLlbotDraft(null);
  const locked = Boolean(busy) || !mode.known;
  const anyBusy = Boolean(busy);
  const tokenConfigured = llbot.tokenConfigured === true;
  const runtimeErrorText = formatRuntimeError(runtime.error);
  const success = testResult ? llbotTestSuccessSummary(testResult) : null;
  const notes = Array.isArray(llbot.notes) ? llbot.notes.filter((x) => x !== null && x !== undefined && x !== '') : [];
  const builtinLabel = builtinState.known ? builtinState.stateLabel : builtinPanel && builtinPanel.error ? '读取失败' : '读取中…';
  const wizardIntro = builtinActive
    ? `内置 LLBot（已内置，点击启动即可）：SurfCore 桌面版自带 LLBot ${builtinState.version} 底座与 OneBot11 / NT 协议插件，上方「内置 LLBot 底座」当前状态为「${builtinState.stateLabel}」。启动后点击「打开 WebUI」，在插件市场安装/配置 OneBot11 与 NT 协议插件；QQ 登录须在官方 QQ 客户端完成，并按要求填写 Auth Token。外部 LLBot / 其他 OneBot 后端的连接参数已收进下方折叠区，需要时再展开。`
    : builtinState.known || (builtinPanel && builtinPanel.error)
      ? `未检测到可用的内置 LLBot 底座（上方状态：${builtinLabel}）：请查看上方「内置 LLBot 底座」的失败信息并点击「重试启动」。也可以继续使用外部 LLBot：填写下方连接参数并测试连接；需要先在外部 LLBot 中启用 OneBot 11 插件，Auth Token 在 auth.luckylillia.com 获取。`
      : '正在读取内置 LLBot 底座状态… 仍可先填写下方外部 LLBot 连接参数并测试连接。';

  return (
    <section className="sc-qqbridge-card sc-qqbr-backend" aria-labelledby="qqbr-backend-title" data-qqbr-backend="1" aria-busy={anyBusy}>
      <div className="sc-qqbridge-card-head sc-qqbr-backend-head">
        <h3 id="qqbr-backend-title" className="sc-qqbridge-card-title sc-qqbr-backend-title">
          QQ 后端 / 接入方式
        </h3>
        <div className="sc-qqbr-backend-summary" aria-label="当前 QQ 后端">
          {mode.known ? (
            <>
              <span className="sc-qqbr-backend-summary-label">当前配置</span>
              <Badge tone={mode.externalConfigured || mode.nativeConfigured ? 'info' : 'ok'}>{mode.configuredLabel}</Badge>
              <span className="sc-qqbr-backend-summary-label">运行时生效</span>
              <Badge tone={mode.externalEffective || mode.nativeEffective ? 'info' : 'muted'}>{mode.effectiveLabel}</Badge>
              {mode.restartRequired ? <Badge tone="warn">配置与运行态不一致 · 需重启</Badge> : null}
            </>
          ) : (
            <Badge tone="muted">当前后端：读取中…</Badge>
          )}
        </div>
      </div>
      <div className="sc-qqbridge-card-body sc-qqbr-backend-body">
        <p className="sc-qqbr-backend-intro">
          选择 QQ 桥接使用的后端与接入方式。切换按钮只保存后端选择，不会自动重启桥接；保存后请到「设置」页重启 QQ 桥接，或重启桌面应用使其生效。
        </p>

        <LlbotBuiltinPanel builtin={builtinPanel} />

        <div className="sc-qqbr-backend-choices" role="group" aria-label="选择 QQ 后端接入方式">
          {options.map((opt) => {
            const active = mode.known && mode.configured === opt.id;
            const switching = busy === `switch:${opt.id}`;
            const unavailable = opt.available === false;
            const disabled = anyBusy || unavailable || active || !mode.known;
            const titleId = `qqbr-backend-opt-${safeDomId(opt.id)}-title`;
            const descId = `qqbr-backend-opt-${safeDomId(opt.id)}-desc`;
            const buttonText = switching
              ? '切换中…'
              : !mode.known
                ? '读取中…'
                : unavailable
                  ? '当前不可用'
                  : active
                    ? '当前配置'
                    : `切换到 ${opt.label}`;
            return (
              <article
                key={opt.id}
                className={`sc-qqbr-backend-choice${active ? ' sc-qqbr-backend-choice-active' : ''}${unavailable ? ' sc-qqbr-backend-choice-unavailable' : ''}`}
                data-backend-option={opt.id}
                data-active={active ? '1' : '0'}
                aria-labelledby={titleId}
                aria-describedby={descId}
              >
                <div className="sc-qqbr-backend-choice-head">
                  <div id={titleId} className="sc-qqbr-backend-choice-title">
                    {opt.label}
                  </div>
                  <div className="sc-qqbr-backend-choice-badges">
                    {opt.recommended ? <Badge tone="info">推荐</Badge> : null}
                    {active ? <Badge tone={mode.nativeConfigured ? 'info' : 'ok'}>当前配置</Badge> : null}
                    {unavailable ? <Badge tone="muted">不可用</Badge> : null}
                  </div>
                </div>
                {opt.shortNote ? <div className="sc-qqbr-backend-choice-short">{opt.shortNote}</div> : null}
                <p id={descId} className="sc-qqbr-backend-choice-desc">
                  {opt.description}
                </p>
                {opt.serverNote ? (
                  <div className="sc-qqbr-backend-choice-server-note">
                    {opt.serverNote}
                  </div>
                ) : null}
                <div className="sc-qqbridge-actions sc-qqbr-backend-choice-actions">
                  <button
                    type="button"
                    className={active ? 'sc-btn' : 'sc-btn primary'}
                    data-backend-switch={opt.id}
                    aria-pressed={active}
                    aria-busy={switching}
                    disabled={disabled}
                    title={unavailable ? opt.serverNote || '当前后端不支持此接入方式' : active ? '已是当前配置的后端' : undefined}
                    onClick={() => onSwitch && onSwitch(opt.id)}
                  >
                    {buttonText}
                  </button>
                </div>
              </article>
            );
          })}
        </div>

        {switchError ? (
          <div data-qqbr-backend-switch-error="1">
            <ErrorBlock error={switchError} onRetry={onRetrySwitch} retryLabel="重试切换" />
          </div>
        ) : null}

        {feedback ? (
          <div
            className={`sc-qqbr-notice sc-qqbr-notice-${feedback.kind === 'success' ? 'info' : 'info'} sc-qqbr-backend-feedback`}
            role="status"
            aria-live="polite"
            data-qqbr-backend-feedback={feedback.kind || 'info'}
          >
            {feedback.text}
          </div>
        ) : null}

        <section className="sc-qqbr-backend-wizard" aria-labelledby="qqbr-llbot-title" data-qqbr-llbot-wizard="1">
          <div className="sc-qqbr-backend-wizard-head">
            <h4 id="qqbr-llbot-title" className="sc-qqbr-backend-subtitle">
              LLBot 接入向导
            </h4>
            <Badge tone={mode.configured === 'llbot' ? 'ok' : 'muted'}>
              {mode.configured === 'llbot' ? '已设为当前配置' : '尚未设为当前后端'}
            </Badge>
          </div>
          <p className="sc-qqbr-backend-wizard-intro" data-qqbr-llbot-intro={builtinActive ? 'builtin' : 'external'}>
            {wizardIntro}
          </p>

          <div className="sc-qqbr-backend-runtime" role="group" aria-label="QQ 桥接运行时状态" data-qqbr-runtime="1">
            <div className="sc-qqbr-backend-subtitle">运行时状态</div>
            {!mode.known ? (
              <div className="sc-dim sc-qqbr-hintline">读取后端配置后显示运行时状态。</div>
            ) : (
              <div className="sc-qqbr-backend-runtime-grid">
                <div className="sc-qqbr-backend-runtime-item">
                  <div className="sc-qqbr-backend-runtime-label">QQ 桥接进程</div>
                  <BoolStatusBadge value={runtime.running} trueText="运行中" falseText="未运行" />
                </div>
                <div className="sc-qqbr-backend-runtime-item">
                  <div className="sc-qqbr-backend-runtime-label">实际生效后端</div>
                  <div className="sc-qqbr-backend-runtime-value" data-qqbr-runtime-effective={mode.effective || ''}>
                    {formatBackendLabel(mode.effective || runtime.backendEffective)}
                  </div>
                </div>
                <div className="sc-qqbr-backend-runtime-item">
                  <div className="sc-qqbr-backend-runtime-label">{nativeMode ? '连接状态' : 'OneBot 连接'}</div>
                  {nativeMode && nativeProjection ? (
                    <Badge
                      tone={
                        nativeProjection.connection.state === 'connected' && nativeProjection.login.state === 'online'
                          ? 'ok'
                          : nativeProjection.connection.state === 'unknown'
                            ? 'muted'
                            : 'warn'
                      }
                    >
                      {nativeProjection.connection.state === 'connected'
                        ? nativeProjection.login.state === 'online'
                          ? '已连接'
                          : '已连接（登录未确认）'
                        : nativeProjection.connection.state === 'connecting'
                          ? '连接中'
                          : nativeProjection.connection.state === 'disconnected'
                            ? '未连接'
                            : '未知'}
                    </Badge>
                  ) : (
                    <BoolStatusBadge value={runtime.connected} trueText="已连接" falseText="未连接" />
                  )}
                </div>
                <div className="sc-qqbr-backend-runtime-item">
                  <div className="sc-qqbr-backend-runtime-label">登录账号</div>
                  <div className="sc-qqbr-backend-runtime-value" data-qqbr-runtime-login="1">
                    {nativeMode && nativeProjection
                      ? nativeProjection.login.text || (nativeProjection.login.state === 'online' ? '已登录（未返回账号信息）' : '未返回登录状态')
                      : formatLoginSummary(runtime.login)}
                  </div>
                </div>
              </div>
            )}
            {runtimeErrorText ? (
              <div className="sc-qqbr-notice sc-qqbr-notice-warn sc-qqbr-backend-runtime-error" role="alert" data-qqbr-runtime-error="1">
                运行时错误：{runtimeErrorText}
              </div>
            ) : null}
          </div>

          <details
            className="sc-qqbr-details sc-qqbr-backend-external"
            data-qqbr-external-fields={builtinActive ? 'folded' : 'open'}
            open={!builtinActive}
          >
            <summary className="sc-qqbr-backend-subtitle sc-qqbr-backend-external-summary">
              {builtinActive
                ? '外部 LLBot / 其他 OneBot 连接参数与自动发现（可选；使用内置 LLBot 时无需填写）'
                : 'LLBot 连接参数与自动发现（外部 LLBot / 其他 OneBot 后端）'}
            </summary>
          <div className="sc-qqbr-backend-discovery" role="group" aria-label="LLBot 自动发现结果" data-qqbr-discovery="1">
            <div className="sc-qqbr-backend-subtitle">自动发现结果</div>
            {!mode.known ? (
              <div className="sc-dim sc-qqbr-hintline">读取后端配置后显示 LLBot 自动发现结果。</div>
            ) : (
              <>
                <div className="sc-qqbr-backend-discovery-badges">
                  <BoolStatusBadge value={llbot.discovered} trueText="已自动发现" falseText="未自动发现" unknownText="发现状态未知" />
                  <BoolStatusBadge value={llbot.installed} trueText="已检测到 LLBot" falseText="未检测到 LLBot" unknownText="安装状态未知" />
                  <Badge tone={tokenConfigured ? 'ok' : 'muted'}>{tokenConfigured ? '访问令牌已配置（不回显）' : '访问令牌未配置'}</Badge>
                </div>
                <div className="sc-qqbr-hintline sc-dim">
                  {llbot.discoveredFrom ? `发现来源：${String(llbot.discoveredFrom)}` : '发现来源：未返回（可手动填写下方目录与地址后测试连接）'}
                </div>
                {llbot.installDir || llbot.dataDir ? (
                  <div className="sc-qqbr-hintline sc-dim sc-qqbr-break">
                    {llbot.installDir ? `发现安装目录：${String(llbot.installDir)}` : ''}
                    {llbot.installDir && llbot.dataDir ? '；' : ''}
                    {llbot.dataDir ? `发现数据目录：${String(llbot.dataDir)}` : ''}
                  </div>
                ) : null}
                {notes.length ? (
                  <ul className="sc-qqbridge-list sc-qqbr-backend-notes">
                    {notes.map((note, index) => (
                      <li key={index}>{typeof note === 'object' ? JSON.stringify(note) : String(note)}</li>
                    ))}
                  </ul>
                ) : null}
              </>
            )}
          </div>

          <form
            className="sc-qqbr-backend-form"
            aria-label="LLBot 连接配置"
            onSubmit={(event) => {
              event.preventDefault();
              if (!locked && onSave) onSave();
            }}
            noValidate
          >
            <label className="sc-qqbr-field sc-qqbr-backend-field" htmlFor="qqbr-llbot-install-dir">
              <span className="sc-qqbr-label">LLBot 安装目录</span>
              <input
                id="qqbr-llbot-install-dir"
                name="llbotInstallDir"
                className="sc-input"
                type="text"
                autoComplete="off"
                data-llbot-field="installDir"
                value={d.installDir}
                disabled={locked}
                placeholder="例如 LLBot 的安装目录；留空由后端尝试自动发现"
                onChange={(e) => onDraftChange && onDraftChange('installDir', e.target.value)}
              />
            </label>
            <label className="sc-qqbr-field sc-qqbr-backend-field" htmlFor="qqbr-llbot-data-dir">
              <span className="sc-qqbr-label">LLBot 数据目录</span>
              <input
                id="qqbr-llbot-data-dir"
                name="llbotDataDir"
                className="sc-input"
                type="text"
                autoComplete="off"
                data-llbot-field="dataDir"
                value={d.dataDir}
                disabled={locked}
                placeholder="可选：LLBot 的数据目录"
                onChange={(e) => onDraftChange && onDraftChange('dataDir', e.target.value)}
              />
            </label>
            <label className="sc-qqbr-field sc-qqbr-backend-field" htmlFor="qqbr-llbot-http-url">
              <span className="sc-qqbr-label">HTTP 地址（OneBot 11 HTTP 服务）</span>
              <input
                id="qqbr-llbot-http-url"
                name="llbotHttpUrl"
                className="sc-input"
                type="text"
                autoComplete="off"
                data-llbot-field="httpUrl"
                value={d.httpUrl}
                disabled={locked}
                placeholder="如 http://127.0.0.1:<端口>"
                onChange={(e) => onDraftChange && onDraftChange('httpUrl', e.target.value)}
              />
            </label>
            <label className="sc-qqbr-field sc-qqbr-backend-field" htmlFor="qqbr-llbot-ws-url">
              <span className="sc-qqbr-label">WebSocket 地址（可选）</span>
              <input
                id="qqbr-llbot-ws-url"
                name="llbotWsUrl"
                className="sc-input"
                type="text"
                autoComplete="off"
                data-llbot-field="wsUrl"
                value={d.wsUrl}
                disabled={locked}
                placeholder="可选：如 ws://127.0.0.1:<端口>"
                onChange={(e) => onDraftChange && onDraftChange('wsUrl', e.target.value)}
              />
            </label>
            <label className="sc-qqbr-field sc-qqbr-backend-field sc-qqbr-backend-field-wide" htmlFor="qqbr-llbot-access-token">
              <span className="sc-qqbr-label">访问令牌（Access Token）</span>
              <input
                id="qqbr-llbot-access-token"
                name="llbotAccessToken"
                className="sc-input"
                type="password"
                autoComplete="new-password"
                spellCheck={false}
                data-llbot-field="accessToken"
                aria-describedby="qqbr-llbot-token-hint"
                value={d.accessToken}
                disabled={locked || d.accessTokenClear === true}
                placeholder={tokenConfigured ? '已配置（留空不覆盖）' : '请输入 OneBot 访问令牌'}
                onChange={(e) => onDraftChange && onDraftChange('accessToken', e.target.value)}
              />
              <span id="qqbr-llbot-token-hint" className="sc-qqbr-hintline sc-dim">
                访问令牌只随本次测试/保存请求发送，不会回显或预填；留空保留已保存的令牌，输入新值则替换。
              </span>
            </label>
            <div className="sc-qqbr-backend-clear-row">
              {tokenConfigured ? (
                <label className="sc-qqbr-check sc-qqbr-backend-clear" htmlFor="qqbr-llbot-clear-access-token">
                  <input
                    id="qqbr-llbot-clear-access-token"
                    type="checkbox"
                    data-llbot-clear="accessToken"
                    checked={d.accessTokenClear === true}
                    disabled={locked || Boolean(d.accessToken)}
                    onChange={(e) => onToggleClear && onToggleClear(e.target.checked)}
                  />
                  <span>清空已配置的访问令牌（保存时发送 null；输入新令牌会取消清空）</span>
                </label>
              ) : (
                <span className="sc-qqbr-hintline sc-dim">当前未保存访问令牌；填写新令牌后测试或保存即可。</span>
              )}
            </div>
            <label className="sc-qqbr-field sc-qqbr-backend-field" htmlFor="qqbr-llbot-ws-token">
              <span className="sc-qqbr-label">WebSocket 令牌（可选）</span>
              <input
                id="qqbr-llbot-ws-token"
                name="llbotWsToken"
                className="sc-input"
                type="password"
                autoComplete="new-password"
                spellCheck={false}
                data-llbot-field="wsToken"
                aria-describedby="qqbr-llbot-ws-token-hint"
                value={d.wsToken}
                disabled={locked}
                placeholder="可选：留空保留已保存的 wsToken"
                onChange={(e) => onDraftChange && onDraftChange('wsToken', e.target.value)}
              />
              <span id="qqbr-llbot-ws-token-hint" className="sc-qqbr-hintline sc-dim">
                wsToken 仅在你输入新值时随保存请求发送；不会回显或预填。
              </span>
            </label>

            <div className="sc-qqbridge-actions sc-qqbr-backend-form-actions">
              <button type="button" className="sc-btn" onClick={onRefresh} disabled={anyBusy} aria-busy={busy === 'refresh'} data-qqbr-llbot-refresh-button="1" title="重新读取后端配置与 LLBot 自动发现结果（GET）">
                {busy === 'refresh' ? '重新发现中…' : '重新发现/刷新'}
              </button>
              <button type="button" className="sc-btn" onClick={onTest} disabled={locked} aria-busy={busy === 'test'} data-qqbr-llbot-test-button="1">
                {busy === 'test' ? '测试中…' : '测试连接'}
              </button>
              <button type="submit" className="sc-btn primary" disabled={locked} aria-busy={busy === 'save'} data-qqbr-llbot-save-button="1">
                {busy === 'save' ? '保存中…' : '保存并设为 LLBot'}
              </button>
            </div>
          </form>
          </details>

          {refreshError ? (
            <div data-qqbr-backend-refresh-error="1">
              <ErrorBlock error={refreshError} onRetry={onRefresh} retryLabel="重试重新发现/刷新" />
            </div>
          ) : null}

          {testError ? (
            <div data-qqbr-llbot-test="error">
              <ErrorBlock error={testError} onRetry={onTest} retryLabel="重试测试" />
            </div>
          ) : null}
          {success ? (
            <div className="sc-qqbr-notice sc-qqbr-notice-info sc-qqbr-backend-test-result" role="status" aria-live="polite" data-qqbr-llbot-test="ok">
              <div className="sc-qqbr-backend-result-title">LLBot 连接测试成功</div>
              <div>
                登录账号：<strong>{success.nickname || '未返回昵称'}</strong>
                {success.userId ? `（QQ ${success.userId}）` : ''}
              </div>
              <div>在线状态：{success.online} · 连接质量：{success.good}</div>
              {success.version ? <div className="sc-qqbr-break">版本：{success.version}</div> : null}
            </div>
          ) : null}
          {saveError ? (
            <div data-qqbr-llbot-save="error">
              <ErrorBlock error={saveError} onRetry={onSave} retryLabel="重试保存" />
            </div>
          ) : null}
        </section>
      </div>
    </section>
  );
}

// ── 容器：请求、草稿、防重复提交与响应校验 ───────────────────────────────────────

export function BackendPanel({
  snapshot = null,
  onSnapshot,
  llbotHost = null,
  llbotHostError = null,
  onRefreshLlbotHost = null,
}) {
  const [draft, setDraft] = useState(() => createLlbotDraft(null));
  const [busy, setBusyState] = useState('');
  const [testResult, setTestResult] = useState(null);
  const [testError, setTestError] = useState(null);
  const [saveError, setSaveError] = useState(null);
  const [switchError, setSwitchError] = useState(null);
  const [refreshError, setRefreshError] = useState(null);
  const [feedback, setFeedback] = useState(null);
  // 内置 LLBot 底座动作状态（独立于上面 /qq-backend 的 busy 锁：切换后端与启停底座互不阻塞）
  const [llbotBusy, setLlbotBusy] = useState('');
  const [llbotActionError, setLlbotActionError] = useState(null);
  const [llbotFeedback, setLlbotFeedback] = useState(null);
  const busyRef = useRef(false);
  const llbotBusyRef = useRef(false);
  const aliveRef = useRef(true);
  const hydratedRef = useRef(false);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const syncDraft = useCallback((snap) => {
    const ll = snap && snap.llbot && typeof snap.llbot === 'object' ? snap.llbot : null;
    setDraft(createLlbotDraft(ll));
  }, []);

  // 首次拿到快照时填充非秘密字段；之后轮询不覆盖用户正在编辑的草稿（令牌也永远不会被填充）。
  useEffect(() => {
    if (hydratedRef.current || !snapshot) return;
    hydratedRef.current = true;
    syncDraft(snapshot);
  }, [snapshot, syncDraft]);

  const begin = useCallback((key) => {
    if (busyRef.current) return false;
    busyRef.current = true;
    if (aliveRef.current) setBusyState(key);
    return true;
  }, []);

  const end = useCallback(() => {
    busyRef.current = false;
    if (aliveRef.current) setBusyState('');
  }, []);

  const report = useCallback((setter, cause, fallback, extra) => {
    if (!aliveRef.current) return;
    setter(extra ? { ...errInfo(cause, fallback), ...extra } : errInfo(cause, fallback));
  }, []);

  const refresh = useCallback(async () => {
    if (!begin('refresh')) return;
    if (aliveRef.current) {
      setRefreshError(null);
      setFeedback(null);
      setTestResult(null);
    }
    try {
      const data = await fetchBackendConfig();
      if (!aliveRef.current) return;
      if (typeof onSnapshot === 'function') onSnapshot(data);
      syncDraft(data);
      setRefreshError(null);
      setFeedback({ kind: 'info', text: '已重新读取 QQ 后端配置与 LLBot 自动发现结果。' });
    } catch (cause) {
      report(setRefreshError, cause, '刷新 QQ 后端配置失败，请重试');
    } finally {
      end();
    }
  }, [begin, end, onSnapshot, report, syncDraft]);

  const test = useCallback(async () => {
    if (!begin('test')) return;
    if (aliveRef.current) {
      setTestError(null);
      setTestResult(null);
      setFeedback(null);
    }
    try {
      const data = await testLlbotBackend(draft);
      if (!aliveRef.current) return;
      setTestResult(data);
    } catch (cause) {
      report(setTestError, cause, '测试 LLBot 连接失败，请重试');
    } finally {
      end();
    }
  }, [begin, draft, end, report]);

  const save = useCallback(async () => {
    if (!begin('save')) return;
    if (aliveRef.current) {
      setSaveError(null);
      setFeedback(null);
      setTestResult(null);
    }
    try {
      const data = await saveLlbotBackend(draft);
      if (!aliveRef.current) return;
      if (typeof onSnapshot === 'function') onSnapshot(data);
      syncDraft(data);
      setSaveError(null);
      setFeedback({
        kind: 'success',
        text: '已保存并设为 LLBot；需重启 QQ 桥接生效。请到「设置」页重启 QQ 桥接，或重启桌面应用。',
      });
    } catch (cause) {
      report(setSaveError, cause, '保存 LLBot 配置失败，请重试');
    } finally {
      end();
    }
  }, [begin, draft, end, onSnapshot, report, syncDraft]);

  const switchBackend = useCallback(
    async (id) => {
      if (!id || !begin(`switch:${id}`)) return;
      if (aliveRef.current) {
        setSwitchError(null);
        setFeedback(null);
        setTestResult(null);
      }
      try {
        const data = await saveBackendChoice(id);
        if (!aliveRef.current) return;
        if (typeof onSnapshot === 'function') onSnapshot(data);
        syncDraft(data);
        const label = formatBackendLabel(data.backend || id);
        setSwitchError(null);
        setFeedback({
          kind: 'success',
          text: `已保存并切换为 ${label}；需重启 QQ 桥接生效。请到「设置」页重启 QQ 桥接，或重启桌面应用。`,
        });
      } catch (cause) {
        report(setSwitchError, cause, '切换 QQ 后端失败，请重试', { target: id });
      } finally {
        end();
      }
    },
    [begin, end, onSnapshot, report, syncDraft],
  );

  const retrySwitch = useCallback(() => {
    if (switchError && switchError.target) switchBackend(switchError.target);
  }, [switchBackend, switchError]);

  const updateDraft = useCallback((field, value) => {
    setDraft((d) => {
      const next = { ...d, [field]: value };
      if (field === 'accessToken' && value !== '') next.accessTokenClear = false;
      return next;
    });
    if (aliveRef.current) {
      setTestResult(null);
      setTestError(null);
      setSaveError(null);
    }
  }, []);

  const toggleClear = useCallback((checked) => {
    setDraft((d) => ({ ...d, accessTokenClear: checked === true, ...(checked === true ? { accessToken: '' } : {}) }));
    if (aliveRef.current) {
      setTestResult(null);
      setTestError(null);
      setSaveError(null);
    }
  }, []);

  const LLBOT_ACTION_LABELS = { start: '启动', stop: '停止', restart: '重启' };

  /** 内置 LLBot 启停：宿主 POST /desktop/llbot/<action> → 成功后刷新 /desktop/llbot/status。失败必须可见（含 code/hint）。 */
  const runLlbotAction = useCallback(
    async (action) => {
      if (llbotBusyRef.current) return;
      if (typeof onRefreshLlbotHost !== 'function') {
        if (aliveRef.current) {
          setLlbotFeedback(null);
          setLlbotActionError({
            title: '内置 LLBot 操作失败',
            code: 'LLBOT_HOST_UNAVAILABLE',
            error: '当前页面没有接入内置 LLBot 状态的刷新通道，无法确认操作结果。',
            hint: '请刷新页面或重启桌面应用后重试；若仍失败，请查看桌面宿主日志。',
            action,
          });
        }
        return;
      }
      const label = LLBOT_ACTION_LABELS[action] || action;
      llbotBusyRef.current = true;
      if (aliveRef.current) {
        setLlbotBusy(action);
        setLlbotActionError(null);
        setLlbotFeedback(null);
      }
      try {
        await llbotHostAction(action);
        if (!aliveRef.current) return;
        setLlbotActionError(null);
        setLlbotFeedback({ kind: 'success', text: `已请求${label}内置 LLBot；上方状态将自动刷新。` });
        try {
          await onRefreshLlbotHost();
        } catch (refreshCause) {
          // 读取失败由 llbotHostError（上方「读取内置 LLBot 状态失败」）展示，不误报成本次动作失败。
          if (aliveRef.current) {
            setLlbotFeedback({ kind: 'info', text: `已请求${label}内置 LLBot；但刷新状态失败，请查看上方「读取内置 LLBot 状态失败」并重试。` });
          }
          return;
        }
      } catch (cause) {
        if (aliveRef.current) setLlbotFeedback(null);
        report(setLlbotActionError, cause, `${label}内置 LLBot 失败，请重试`, { action });
      } finally {
        llbotBusyRef.current = false;
        if (aliveRef.current) setLlbotBusy('');
      }
    },
    [onRefreshLlbotHost, report],
  );

  /** 刷新内置 LLBot 状态：读取失败写入 llbotHostError，由面板的读取失败 ErrorBlock 展示并提供重试。 */
  const refreshLlbot = useCallback(async () => {
    if (llbotBusyRef.current) return;
    if (typeof onRefreshLlbotHost !== 'function') {
      if (aliveRef.current) {
        setLlbotFeedback(null);
        setLlbotActionError({
          title: '刷新内置 LLBot 状态失败',
          code: 'LLBOT_HOST_UNAVAILABLE',
          error: '当前页面没有接入内置 LLBot 状态的刷新通道。',
          hint: '请刷新页面或重启桌面应用后重试；若仍失败，请查看桌面宿主日志。',
          retry: 'refresh',
        });
      }
      return;
    }
    llbotBusyRef.current = true;
    if (aliveRef.current) {
      setLlbotBusy('refresh');
      setLlbotActionError(null);
      setLlbotFeedback(null);
    }
    try {
      await onRefreshLlbotHost();
      if (aliveRef.current) setLlbotFeedback({ kind: 'info', text: '已刷新内置 LLBot 底座状态。' });
    } catch (cause) {
      // qq-bridge 的刷新函数已把错误写入 llbotHostError（上方「读取内置 LLBot 状态失败」块带 code/hint 与重试）。
      if (aliveRef.current) setLlbotFeedback(null);
    } finally {
      llbotBusyRef.current = false;
      if (aliveRef.current) setLlbotBusy('');
    }
  }, [onRefreshLlbotHost]);

  /** 打开内置 LLBot WebUI：只允许宿主返回的 http://127.0.0.1… 地址；优先桌面桥，其次 window.open。 */
  const openWebui = useCallback(() => {
    const projected = projectLlbotHost(llbotHost);
    if (!projected.webuiUrl) {
      if (aliveRef.current) {
        setLlbotFeedback(null);
        setLlbotActionError({
          title: '打开内置 LLBot WebUI 失败',
          code: 'LLBOT_WEBUI_URL_UNSAFE',
          error: '没有可打开的安全 WebUI 地址：宿主未返回 WebUI 地址，或返回的地址不是本机 http://127.0.0.1…（已拒绝打开）。',
          hint: '请先启动内置 LLBot 并点击「刷新状态」；若状态为运行中仍没有 WebUI 地址，请查看桌面宿主日志确认 LLBot 是否正常监听。',
          retry: 'webui',
        });
      }
      return;
    }
    let res;
    try {
      res = openLlbotWebui(projected.webuiUrl);
    } catch (cause) {
      res = {
        ok: false,
        code: 'LLBOT_WEBUI_OPEN_FAILED',
        error: String((cause && cause.message) || cause || '打开 WebUI 失败'),
        hint: '请手动复制并访问上方 WebUI 地址（仅 http://127.0.0.1…）。',
      };
    }
    if (!res || res.ok === false) {
      if (aliveRef.current) {
        setLlbotFeedback(null);
        setLlbotActionError({
          title: '打开内置 LLBot WebUI 失败',
          code: (res && res.code) || 'LLBOT_WEBUI_OPEN_FAILED',
          error: (res && res.error) || '无法打开系统浏览器窗口。',
          hint: (res && res.hint) || '请手动复制并访问上方 WebUI 地址（仅 http://127.0.0.1…）。',
          retry: 'webui',
        });
      }
      return;
    }
    if (aliveRef.current) {
      setLlbotActionError(null);
      setLlbotFeedback({
        kind: 'info',
        text:
          res.via === 'desktop.openExternal'
            ? `已通过桌面宿主打开内置 LLBot WebUI：${res.url}`
            : `已请求浏览器新窗口打开内置 LLBot WebUI：${res.url}（若无反应，请手动复制该地址）`,
      });
    }
  }, [llbotHost]);

  const retryLlbotAction = useCallback(() => {
    const info = llbotActionError;
    if (!info) return;
    if (info.action && LLBOT_ACTION_LABELS[info.action]) {
      runLlbotAction(info.action);
      return;
    }
    if (info.retry === 'webui') {
      openWebui();
      return;
    }
    refreshLlbot();
  }, [llbotActionError, openWebui, refreshLlbot, runLlbotAction]);

  const builtin = {
    host: llbotHost,
    error: llbotHostError,
    busy: llbotBusy,
    actionError: llbotActionError,
    feedback: llbotFeedback,
    onStart: () => runLlbotAction('start'),
    onStop: () => runLlbotAction('stop'),
    onRestart: () => runLlbotAction('restart'),
    onRefresh: refreshLlbot,
    onOpenWebui: openWebui,
    onRetryAction: retryLlbotAction,
  };

  return (
    <BackendView
      snapshot={snapshot}
      draft={draft}
      busy={busy}
      testResult={testResult}
      testError={testError}
      saveError={saveError}
      switchError={switchError}
      refreshError={refreshError}
      feedback={feedback}
      builtin={builtin}
      onDraftChange={updateDraft}
      onToggleClear={toggleClear}
      onRefresh={refresh}
      onTest={test}
      onSave={save}
      onSwitch={switchBackend}
      onRetrySwitch={retrySwitch}
    />
  );
}
