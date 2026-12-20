import React from 'react';
import { Badge, ErrorBlock, Notice } from '../widgets.jsx';
import { formatBackendLabel, projectNativeState } from '../backend-model.js';

// ── 原生（Native）QQ 后端的诚实空态 / 状态投影视图 ──────────────────────────────
// 只消费 projectNativeState() 的纯派生结果：不请求 SnowLuma / LLBot 接口，
// 不画假二维码、不给假登录按钮，未确认在线的状态一律 muted / warn / bad。
// 配色全部用语义 token / 既有 class（sc-badge、sc-error-panel、sc-qqbr-notice），不写死颜色值。

const CHECK_TONE_ORDER = ['ok', 'warn', 'bad', 'muted'];

function normalizeCheckTone(tone) {
  return CHECK_TONE_ORDER.includes(tone) ? tone : 'muted';
}

/** 状态标题卡：状态徽标 + 标题 + 详情 + 下一步 + 唯一可做的刷新动作。 */
export function NativeStateCard({ projection, onRefresh }) {
  if (!projection || typeof projection !== 'object') return null;
  const p = projection;
  const tone = normalizeCheckTone(p.tone);
  const canRefresh = typeof onRefresh === 'function' && p.nextAction && p.nextAction.kind === 'refresh';
  return (
    <section
      className="sc-qqbridge-card sc-qqbr-native-state"
      data-qqbr-native-state="1"
      data-native-state={p.state}
      data-native-tone={tone}
      aria-labelledby="qqbr-native-state-title"
    >
      <div className="sc-qqbr-native-state-head">
        <Badge tone={tone}>{p.label || '未知'}</Badge>
        <h3 id="qqbr-native-state-title" className="sc-qqbr-native-state-title">
          {p.title || '原生 QQ 状态未知'}
        </h3>
      </div>
      {p.detail ? (
        <p className="sc-qqbr-native-state-detail" data-native-detail="1">
          {p.detail}
        </p>
      ) : null}
      {p.hint ? (
        <p className="sc-qqbr-native-state-hint" data-native-hint="1">
          <span className="sc-qqbr-native-hint-label">下一步</span>
          {p.hint}
        </p>
      ) : null}
      {canRefresh ? (
        <div className="sc-qqbridge-actions sc-qqbr-native-state-actions">
          <button type="button" className="sc-btn primary" data-native-action="refresh" onClick={() => onRefresh()}>
            {p.nextAction.label || '刷新状态'}
          </button>
        </div>
      ) : null}
    </section>
  );
}

/** 四张独立检查卡（引擎 / 登录 / 连接 / 能力）：每张卡的 tone 独立派生，不能互相借绿。 */
export function NativeChecks({ checks }) {
  const list = Array.isArray(checks) ? checks : [];
  if (!list.length) return null;
  return (
    <div className="sc-qqbr-native-checks" role="list" aria-label="原生 QQ 状态检查" data-qqbr-native-checks="1">
      {list.map((check) => {
        const tone = normalizeCheckTone(check.tone);
        return (
          <div
            key={check.key}
            role="listitem"
            className="sc-qqbr-native-check"
            data-native-check={check.key}
            data-native-check-tone={tone}
          >
            <div className="sc-qqbr-native-check-head">
              <span className="sc-qqbr-native-check-label">{check.label}</span>
              <Badge tone={tone}>{check.value}</Badge>
            </div>
            {check.detail ? <div className="sc-qqbr-native-check-detail sc-dim">{check.detail}</div> : null}
          </div>
        );
      })}
    </div>
  );
}

/** 前置条件清单：满足 / 未满足 / 未知 三态，绝不把未知画成已满足。 */
export function NativeRequirements({ requirements }) {
  const list = Array.isArray(requirements) ? requirements : [];
  if (!list.length) return null;
  return (
    <section className="sc-qqbr-native-reqs" data-qqbr-native-reqs="1" aria-label="原生 QQ 前置条件">
      <h4 className="sc-qqbr-native-subtitle">前置条件</h4>
      <ul className="sc-qqbr-native-reqs-list">
        {list.map((req) => {
          const tone = req.satisfied === true ? 'ok' : req.satisfied === false ? 'warn' : 'muted';
          const label = req.satisfied === true ? '已满足' : req.satisfied === false ? '未满足' : '未知';
          return (
            <li key={req.key} className="sc-qqbr-native-req" data-native-requirement={req.key} data-native-req-satisfied={String(req.satisfied)}>
              <Badge tone={tone}>{label}</Badge>
              <span className="sc-qqbr-native-req-label">{req.label}</span>
              {req.hint ? <span className="sc-qqbr-native-req-hint sc-dim"> {req.hint}</span> : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function capabilityTone(item) {
  if (item.availableNow) return 'ok';
  if (item.status === 'unsupported') return 'bad';
  return 'muted';
}

function capabilityLabel(item) {
  if (item.availableNow) return '当前可用';
  if (item.status === 'supported') return '已声明支持（当前不可用）';
  if (item.status === 'unsupported') return '不支持';
  return '未知';
}

/** 能力账本：声明支持 ≠ 当前可用；未验证一律 muted，不渲染成绿色。 */
export function NativeCapabilities({ capabilities }) {
  const caps = capabilities && typeof capabilities === 'object' && Array.isArray(capabilities.groups)
    ? capabilities
    : { known: false, groups: [], summary: { supported: 0, unknown: 0, unsupported: 0, total: 0, availableNow: 0 }, availability: 'unknown' };
  const summary = caps.summary || { supported: 0, unknown: 0, unsupported: 0, total: 0, availableNow: 0 };
  const availability = caps.availability || 'unknown';
  const tone = availability === 'full' ? 'ok' : availability === 'partial' || availability === 'none' ? 'warn' : 'muted';
  const badgeText = !caps.known
    ? '尚未探测'
    : availability === 'full'
      ? `可用 ${summary.availableNow}/${summary.total}`
      : availability === 'partial'
        ? `部分可用 ${summary.availableNow}/${summary.total}`
        : availability === 'none'
          ? `暂无可用项 0/${summary.total}`
          : '尚未验证';
  return (
    <section
      className="sc-qqbr-native-caps"
      data-qqbr-native-caps="1"
      data-native-caps-availability={availability}
      aria-label="原生 QQ 能力账本"
    >
      <div className="sc-qqbr-native-caps-head">
        <h4 className="sc-qqbr-native-subtitle">能力账本</h4>
        <Badge tone={tone}>{badgeText}</Badge>
      </div>
      {!caps.known ? (
        <p className="sc-qqbr-native-note sc-dim">尚未读取能力账本：未探测或未验证的能力不会显示为可用。</p>
      ) : (
        <>
          <div className="sc-qqbr-native-caps-summary sc-dim" data-native-caps-summary="1">
            已声明 {summary.total} 项：支持 {summary.supported} · 未知 {summary.unknown} · 不支持 {summary.unsupported} · 当前可用 {summary.availableNow}
          </div>
          {caps.groups.length === 0 ? <p className="sc-qqbr-native-note sc-dim">能力账本为空：后端未声明任何能力。</p> : null}
          {caps.groups.map((group) => (
            <div key={group.key} className="sc-qqbr-native-caps-group">
              <div className="sc-qqbr-native-caps-group-label">{group.label}</div>
              <ul className="sc-qqbr-native-caps-list">
                {group.items.map((item) => (
                  <li
                    key={item.key}
                    className="sc-qqbr-native-caps-item"
                    data-native-capability={item.id}
                    data-native-capability-status={item.status}
                    data-native-capability-available={item.availableNow ? 'true' : 'false'}
                  >
                    <div className="sc-qqbr-native-caps-item-head">
                      <Badge tone={capabilityTone(item)}>{capabilityLabel(item)}</Badge>
                      <span className="sc-qqbr-native-caps-item-label">{item.label}</span>
                    </div>
                    {item.source || item.lastCheckedAt ? (
                      <div className="sc-qqbr-native-caps-item-meta sc-dim">
                        {[item.source ? `来源：${item.source}` : '', item.lastCheckedAt ? `最近检查：${item.lastCheckedAt}` : '']
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    ) : null}
                    {item.reason ? <div className="sc-qqbr-native-caps-item-detail sc-dim">{item.reason}</div> : null}
                    {item.hint ? <div className="sc-qqbr-native-caps-item-detail sc-dim">下一步：{item.hint}</div> : null}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </>
      )}
    </section>
  );
}

/** 原生引擎事实：版本 / 引擎 / 进程。缺字段显示「未返回」，不猜。 */
export function NativeFacts({ engine }) {
  const e = engine && typeof engine === 'object' ? engine : {};
  const processText = e.processState ? `${e.processState}${e.pid ? ` · PID ${e.pid}` : ''}` : '未返回';
  return (
    <div className="sc-qqbr-native-facts" data-qqbr-native-facts="1" aria-label="原生引擎信息">
      <div className="sc-qqbr-native-fact">
        <div className="sc-qqbr-native-fact-label">引擎版本</div>
        <div className="sc-qqbr-native-fact-value" data-native-fact="version">{e.version || '未返回'}</div>
      </div>
      <div className="sc-qqbr-native-fact">
        <div className="sc-qqbr-native-fact-label">原生引擎</div>
        <div className="sc-qqbr-native-fact-value" data-native-fact="engine">{e.engine || '未返回'}</div>
      </div>
      <div className="sc-qqbr-native-fact">
        <div className="sc-qqbr-native-fact-label">引擎进程</div>
        <div className="sc-qqbr-native-fact-value" data-native-fact="process">{processText}</div>
      </div>
    </div>
  );
}

/**
 * 原生后端区块：仅在 backend 生效为 native 时由 qq-bridge.jsx 渲染。
 * snapshot 来自既有 /qq-backend；nativeStatus / capabilities 为可选的原生状态响应（本阶段页面尚不请求）。
 */
export function NativeMode({ snapshot, nativeStatus = null, capabilities = null, onRefresh }) {
  const projection = projectNativeState(snapshot, { nativeStatus, capabilities });
  const { state, tone, label, checks, engine, capabilities: caps, error } = projection;
  const configuredLabel = formatBackendLabel(projection.configured);
  const effectiveLabel = formatBackendLabel(projection.effective);
  return (
    <section
      className="sc-qqbr-native"
      data-qqbr-native-mode="1"
      data-native-state={state}
      data-native-tone={tone}
      aria-label="原生 QQ 后端"
    >
      <div className="sc-qqbr-native-banner">
        <Badge tone={projection.tone === 'ok' ? 'ok' : 'muted'}>{label}</Badge>
        <span className="sc-qqbr-native-banner-text sc-dim">
          原生 QQ 后端不依赖 SnowLuma 或 LLBot。本页只投影后端返回的真实状态：未登录、离线、未配置或状态未知时不会显示为在线。
        </span>
      </div>
      {projection.restartRequired ? (
        <Notice tone="warn">
          已保存的后端配置为 {configuredLabel}，但运行时实际生效的仍是 {effectiveLabel}；切换尚未生效，请到「设置」页重启 QQ 桥接（或重启桌面应用）后再回来查看。
        </Notice>
      ) : null}
      <NativeStateCard projection={projection} onRefresh={onRefresh} />
      {error ? <ErrorBlock error={error} /> : null}
      <NativeFacts engine={engine} />
      <NativeChecks checks={checks} />
      <NativeRequirements requirements={engine.requirements} />
      <NativeCapabilities capabilities={caps} />
      <section className="sc-qqbr-native-login" data-qqbr-native-login-note="1" aria-label="原生 QQ 登录">
        <h4 className="sc-qqbr-native-subtitle">QQ 登录</h4>
        <p className="sc-qqbr-native-note sc-dim">
          原生 QQ 登录入口尚未接入本阶段页面：这里不提供可点击的登录按钮，也不会显示二维码或伪造的在线账号。登录能力上线前，请使用已配置的兼容后端（SnowLuma 或 LLBot）；切换入口在上方「QQ 后端 / 接入方式」。
        </p>
      </section>
      <footer className="sc-qqbr-foot sc-dim" data-qqbr-native-footer="1">
        原生 QQ 后端当前为离线空态投影：不连接真实 QQ 网络、不发送任何 QQ 消息。状态与能力只来自后端返回的数据。
      </footer>
    </section>
  );
}
