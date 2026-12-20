import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  API,
  displayText,
  formatClock,
  formatTime,
  getJson,
  postJson,
  safeJson,
  toErrorView,
  toMs,
} from './api.js';
import { DEFAULT_INSET, GRID, MIN_H, MIN_W, insetRect, snapRect } from './layout-grid.js';

// ── 布局常量 ────────────────────────────────────────────────────────────────
export const LAYOUT_KEY = 'surfcore.desktop.dashboard.layout.v1';
const POLL_MS = 5000;

// ── 布局纯函数（不依赖 DOM，方便单测/排查） ────────────────────────────────
// 持久化的一直是「用户意图」：{ [cardId]: {x,y,w,h,hidden?} }。
// 显示/拖动/缩放时再按当前容器宽算 effectiveRect：只有真的放不下才夹取，绝不写回覆盖用户保存的坐标。
function errorTextOf(cause) {
  return String((cause && cause.message) || cause || '未知错误');
}

/**
 * 读取已保存布局并给出结果状态。
 * · ok:true  → layout 可用（可能为空对象＝从没保存过）。
 * · ok:false → 本地存储读不出来 / 内容已损坏；layout 为空对象，但调用方不得把自动布局写回去覆盖旧值，
 *              直到用户真的改动布局（拖动/缩放/增删/重置）再尝试写一份新的。reason 是给人看的原因。
 */
export function readLayout() {
  let raw;
  try {
    raw = window.localStorage.getItem(LAYOUT_KEY);
  } catch (cause) {
    return {
      layout: {},
      ok: false,
      reason: `读取本地保存的布局失败：${errorTextOf(cause)}。本次先按自动布局显示，不会覆盖已保存的布局；拖动任意卡片或点「重置布局」可重试保存。`,
    };
  }
  if (!raw) return { layout: {}, ok: true, reason: '' };
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      layout: {},
      ok: false,
      reason: '本地保存的布局缓存已损坏（不是合法 JSON）。本次先按自动布局显示，暂不覆盖旧缓存；拖动任意卡片或点「重置布局」会重新写入一份有效布局。',
    };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      layout: {},
      ok: false,
      reason: '本地保存的布局缓存格式不对（期望「卡片id → {x,y,w,h}」对象）。本次先按自动布局显示，暂不覆盖旧缓存；拖动任意卡片或点「重置布局」会重新写入一份有效布局。',
    };
  }
  return { layout: sanitizeLayout(parsed), ok: true, reason: '' };
}

/**
 * 把任意来源（localStorage 缓存 / 宿主接口保存的 state.layout）净化成 {id:{x,y,w,h,hidden?}}：
 * 只保留坐标是有限数字的记录，坏记录直接丢弃。不依赖容器宽度、不改写已有坐标。
 */
export function sanitizeLayout(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [id, rec] of Object.entries(raw)) {
    if (!rec || typeof rec !== 'object' || Array.isArray(rec)) continue;
    const x = Number(rec.x);
    const y = Number(rec.y);
    const w = Number(rec.w);
    const h = Number(rec.h);
    if (![x, y, w, h].every(Number.isFinite)) continue;
    out[id] = { x, y, w, h, ...(rec.hidden === true ? { hidden: true } : {}) };
  }
  return out;
}

/** 兼容旧调用：只要布局对象；需要区分「读失败」请用 readLayout()。 */
export function loadLayout() {
  return readLayout().layout;
}

/** 单卡片越界修正：x/y>=0，右边缘不超出容器；窄窗允许缩到容器宽。 */
export function clampRect(rec, containerW) {
  const W = Math.max(1, Number(containerW) || MIN_W);
  const src = rec && typeof rec === 'object' ? rec : {};
  let x = Number(src.x);
  let y = Number(src.y);
  let w = Number(src.w);
  let h = Number(src.h);
  if (!Number.isFinite(x)) x = 0;
  if (!Number.isFinite(y)) y = 0;
  if (!Number.isFinite(w)) w = MIN_W;
  if (!Number.isFinite(h)) h = 260;
  w = Math.round(Math.min(Math.max(w, MIN_W), W));
  h = Math.round(Math.max(h, MIN_H));
  x = Math.round(Math.min(Math.max(x, 0), Math.max(0, W - w)));
  y = Math.round(Math.max(y, 0));
  return { x, y, w, h, ...(src.hidden === true ? { hidden: true } : {}) };
}

/**
 * 生效矩形：渲染 / 拖动起点 / 缩放起点用。只在当前容器真的装不下时才做必要夹取
 * （w 超过容器宽才缩、x 超出可视范围才夹），结果只用于显示，不回写持久化布局——
 * 窗口再变宽时仍按已保存的用户坐标显示（旧版把 clamp 结果写回，窗口一窄就永久吃掉坐标）。
 */
export function effectiveRect(rec, containerW) {
  return clampRect(rec, containerW);
}

/** 存储层的记录修复：只兜底类型/负数，不依赖容器宽度（不会因窗口尺寸变化改写 x/y/w/h）。 */
function normalizeStoredRect(rec) {
  const src = rec && typeof rec === 'object' ? rec : {};
  let x = Number(src.x);
  let y = Number(src.y);
  let w = Number(src.w);
  let h = Number(src.h);
  if (!Number.isFinite(x)) x = 0;
  if (!Number.isFinite(y)) y = 0;
  if (!Number.isFinite(w)) w = MIN_W;
  if (!Number.isFinite(h)) h = 260;
  return {
    x: Math.round(Math.max(x, 0)),
    y: Math.round(Math.max(y, 0)),
    w: Math.round(Math.max(w, MIN_W)),
    h: Math.round(Math.max(h, MIN_H)),
    ...(src.hidden === true ? { hidden: true } : {}),
  };
}

function gridMetrics(containerW, grid) {
  const W = Math.max(1, Number(containerW) || MIN_W);
  // 每列至少约 320px；最多 4 列；容器不够一列 280 时保底 1 列。
  let cols = Math.floor((W + grid) / (320 + grid));
  cols = Math.max(1, Math.min(cols, 4));
  while (cols > 1 && (W - grid * (cols - 1)) / cols < MIN_W) cols -= 1;
  let colW = Math.floor((W - grid * (cols - 1)) / cols);
  // 列宽向下吸附到网格倍数，自动排布从第一格起就对齐；吸附后不足最小卡宽就再减一列。
  let aligned = Math.floor(colW / grid) * grid;
  while (cols > 1 && aligned < MIN_W) {
    cols -= 1;
    colW = Math.floor((W - grid * (cols - 1)) / cols);
    aligned = Math.floor(colW / grid) * grid;
  }
  if (aligned >= MIN_W) colW = aligned;
  return { cols, colW, W };
}

/** 初始自动排布：按容器宽度多列，最短列优先（masonry），互不重叠。 */
export function computeAutoLayout(defs, containerW, grid = GRID) {
  const { cols, colW, W } = gridMetrics(containerW, grid);
  const heights = new Array(cols).fill(0);
  const out = {};
  for (const def of defs) {
    let c = 0;
    for (let i = 1; i < cols; i += 1) {
      if (heights[i] < heights[c]) c = i;
    }
    const snappedH = snapRect({ x: 0, y: 0, w: colW, h: def.defaultH }, W, grid).h;
    out[def.id] = {
      x: c * (colW + grid),
      y: heights[c],
      w: Math.max(MIN_W, colW),
      h: snappedH,
    };
    heights[c] += snappedH + grid;
  }
  return out;
}

/**
 * 只做两件事：① 把不是合法数字/为负的旧记录修成合法值（不按容器宽度改写已保存的 x/y/w/h）；
 * ② 给布局里完全没有记录的新卡（例如新装模块的 section）在已有卡片下方自动落位。
 * 旧版本在这里按 containerW 把每张卡 clamp 后写回 → 窗口一窄用户坐标就被永久改写，已移除该行为。
 */
function reconcileLayout(prev, defs, containerW, grid) {
  if (!prev || Object.keys(prev).length === 0) return computeAutoLayout(defs, containerW, grid);
  const next = { ...prev };
  let changed = false;
  let maxBottom = 0;
  for (const def of defs) {
    const rec = prev[def.id];
    if (!rec) continue;
    const fixed = normalizeStoredRect(rec);
    if (
      fixed.x !== rec.x ||
      fixed.y !== rec.y ||
      fixed.w !== rec.w ||
      fixed.h !== rec.h ||
      Boolean(fixed.hidden) !== Boolean(rec.hidden)
    ) {
      next[def.id] = fixed;
      changed = true;
    }
    const use = next[def.id] || rec;
    if (!use.hidden) maxBottom = Math.max(maxBottom, use.y + use.h);
  }
  const missing = defs.filter((d) => !prev[d.id]);
  if (missing.length) {
    const { cols, colW } = gridMetrics(containerW, grid);
    const rowH = Math.max(MIN_H, ...missing.map((d) => d.defaultH));
    const startY = maxBottom > 0 ? Math.ceil((maxBottom + grid) / grid) * grid : 0;
    missing.forEach((def, i) => {
      next[def.id] = snapRect(
        {
          x: (i % cols) * (colW + grid),
          y: startY + Math.floor(i / cols) * (Math.ceil(rowH / grid) * grid + grid),
          w: colW,
          h: def.defaultH,
        },
        containerW, grid,
      );
    });
    changed = true;
  }
  return changed ? next : prev;
}

export function buildCardDefs(data) {
  const defs = [
    { id: 'core', kind: 'core', title: '核心 API 连接信息', defaultH: 560 },
    { id: 'qq-login', kind: 'qq-login', title: 'QQ 登录状态', defaultH: 320 },
    { id: 'qq-bridge', kind: 'qq-bridge', title: 'QQ 桥接状态', defaultH: 290 },
    { id: 'qq-account', kind: 'qq-account', title: 'QQ 账号信息', defaultH: 220 },
    { id: 'qq-groups', kind: 'qq-groups', title: '所在群聊', defaultH: 600 },
    { id: 'qq-privates', kind: 'qq-privates', title: '私聊列表与对话记录', defaultH: 600 },
  ];
  const seen = new Set(defs.map((d) => d.id));
  const modules = Array.isArray(data?.modules) ? data.modules : [];
  modules.forEach((m, mi) => {
    if (!m || typeof m !== 'object') return;
    const moduleId = String(m.id ?? `module-${mi}`);
    const moduleName = displayText(m.name ?? m.appTitle ?? moduleId, moduleId);
    const sections = Array.isArray(m.sections) ? m.sections : [];
    sections.forEach((s, si) => {
      if (!s || typeof s !== 'object') return;
      if (s.kind === 'appearance') return; // 声明性主题分区不是仪表盘卡片。
      const sectionId = String(s.id ?? `section-${si}`);
      let id = `section:${moduleId}:${sectionId}`;
      let n = 1;
      while (seen.has(id)) {
        id = `section:${moduleId}:${sectionId}#${n}`;
        n += 1;
      }
      seen.add(id);
      const title = displayText(s.title ?? s.id ?? '未命名分区', '未命名分区');
      defs.push({
        id,
        kind: 'section',
        title,
        moduleId,
        moduleName,
        moduleEnabled: m.enabled,
        moduleRunning: m.running,
        section: s,
        defaultH: 300,
        optionLabel: `${moduleName} · ${title}`,
      });
    });
  });
  return defs;
}

// ── 展示小部件 ──────────────────────────────────────────────────────────────
function Badge({ tone = 'muted', children, title }) {
  return (
    <span className={`sc-badge ${tone}`} title={title}>
      {children}
    </span>
  );
}

function BoolBadge({ value, on = '是', off = '否', unknown = '未知' }) {
  if (value === true || value === 1 || value === 'true') return <Badge tone="ok">{on}</Badge>;
  if (value === false || value === 0 || value === 'false') return <Badge tone="bad">{off}</Badge>;
  return <Badge tone="muted">{unknown}</Badge>;
}

function ErrorBlock({ error }) {
  if (error === null || error === undefined || error === '') return null;
  let code = '';
  let message = '';
  let hint = '';
  if (typeof error === 'string') {
    message = error;
  } else if (typeof error === 'object') {
    code = error.code ?? '';
    message = error.error ?? error.message ?? '';
    hint = error.hint ?? '';
    if (!code && !message && !hint) message = displayText(error, '未知错误');
  } else {
    message = String(error);
  }
  return (
    <div className="sc-error-block" role="alert">
      {code ? <div className="sc-error-code">{displayText(code)}</div> : null}
      {message ? <div className="sc-error-msg">{displayText(message)}</div> : null}
      {hint ? <div className="sc-error-hint">提示：{displayText(hint)}</div> : null}
    </div>
  );
}

function RawValue({ value, mono = false }) {
  if (value === null || value === undefined || value === '') return <span className="sc-dim">—</span>;
  if (value === true) return <Badge tone="ok">是</Badge>;
  if (value === false) return <Badge tone="bad">否</Badge>;
  if (typeof value === 'number' || typeof value === 'bigint') {
    return <span className={mono ? 'sc-mono' : undefined}>{String(value)}</span>;
  }
  if (typeof value === 'string') {
    return <span className={mono ? 'sc-mono sc-wrap' : 'sc-wrap'}>{value}</span>;
  }
  if (typeof value === 'object') {
    return <pre className="sc-json">{safeJson(value)}</pre>;
  }
  return <span className="sc-wrap">{String(value)}</span>;
}

function KVRow({ label, children, title }) {
  return (
    <div className="sc-kv-row" title={title}>
      <div className="sc-kv-key">{label}</div>
      <div className="sc-kv-val">{children}</div>
    </div>
  );
}

/** 对象 → 键值/JSON 友好展示（对象/数组值走格式化 JSON，避免 [object Object]）。 */
function KVTable({ obj }) {
  if (obj === null || obj === undefined) return <div className="sc-dim">—</div>;
  if (typeof obj !== 'object' || Array.isArray(obj)) return <RawValue value={obj} />;
  const entries = Object.entries(obj);
  if (!entries.length) return <div className="sc-dim">（暂无字段）</div>;
  return (
    <div className="sc-kv">
      {entries.map(([key, value]) => (
        <KVRow key={key} label={key}>
          <RawValue value={value} />
        </KVRow>
      ))}
    </div>
  );
}

function mcpServerNames(servers) {
  if (Array.isArray(servers)) {
    return servers.map((s) => {
      if (typeof s === 'string') return s;
      if (s && typeof s === 'object') {
        if (s.name !== undefined && s.name !== null && s.name !== '') return String(s.name);
        if (s.id !== undefined && s.id !== null && s.id !== '') return String(s.id);
        return safeJson(s);
      }
      return String(s);
    });
  }
  if (typeof servers === 'string' && servers) return [servers];
  if (servers && typeof servers === 'object') return Object.keys(servers);
  return [];
}

// ── 业务卡片内容 ────────────────────────────────────────────────────────────
const PORT_LABELS = {
  host: '桌面宿主 (host)',
  bridgeConsole: '桥接控制台 (bridgeConsole)',
  snowlumaHttp: 'SnowLuma HTTP',
  snowlumaWs: 'SnowLuma WS',
  snowlumaWebui: 'SnowLuma WebUI',
};

function CoreCard({ core }) {
  const c = core && typeof core === 'object' ? core : {};
  const agent = c.agent && typeof c.agent === 'object' ? c.agent : {};
  const mcp = c.mcp && typeof c.mcp === 'object' ? c.mcp : {};
  const ports = c.ports && typeof c.ports === 'object' && !Array.isArray(c.ports) ? c.ports : null;
  const sd = c.snowlumaDesktop && typeof c.snowlumaDesktop === 'object' ? c.snowlumaDesktop : {};

  const apiKeyText = agent.apiKeyMasked ? displayText(agent.apiKeyMasked) : agent.apiKeySet ? '已配置' : '未配置';
  const apiKeySet = Boolean(agent.apiKeySet || agent.apiKeyMasked);
  const mcpNames = mcpServerNames(mcp.servers);
  let mcpCount = mcp.count;
  if (mcpCount === undefined || mcpCount === null) {
    if (Array.isArray(mcp.servers)) mcpCount = mcp.servers.length;
    else if (mcp.servers && typeof mcp.servers === 'object') mcpCount = Object.keys(mcp.servers).length;
  }
  const portEntries = ports ? Object.entries(ports) : [];

  const stateText = displayText(sd.state);
  const stateLower = String(sd.state ?? '').toLowerCase();
  const stateTone = stateLower === 'needs-login'
    ? 'warn'
    : /(error|fail|crash|exited)/.test(stateLower)
      ? 'bad'
      : /(ok|ready|running|started|online|up)/.test(stateLower)
        ? 'ok'
        : 'muted';
  const needsLogin = stateLower === 'needs-login';

  const openWebui = () => {
    if (!sd.webuiUrl) return;
    // Electron 主进程的 setWindowOpenHandler 会把 http(s) 交给系统浏览器打开。
    window.open(sd.webuiUrl, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="sc-core-card">
      <div className="sc-kv">
        <KVRow label="版本 version">
          <RawValue value={c.version} mono />
        </KVRow>
        <KVRow label="模式 mode">
          <RawValue value={c.mode} />
        </KVRow>
        <KVRow label="本地模式 localMode">
          <RawValue value={c.localMode} />
        </KVRow>
        <KVRow label="hostUrl">
          <RawValue value={c.hostUrl} mono />
        </KVRow>
        <KVRow label="dshBaseUrl">
          <RawValue value={c.dshBaseUrl} mono />
        </KVRow>
      </div>

      <div className="sc-subhead">Agent</div>
      <div className="sc-kv">
        <KVRow label="enabled">
          <BoolBadge value={agent.enabled} on="已启用" off="未启用" />
        </KVRow>
        <KVRow label="provider">
          <RawValue value={agent.provider} />
        </KVRow>
        <KVRow label="model">
          <RawValue value={agent.model} />
        </KVRow>
        <KVRow label="reasoningEffort">
          <RawValue value={agent.reasoningEffort} />
        </KVRow>
        <KVRow label="baseUrl">
          <RawValue value={agent.baseUrl} mono />
        </KVRow>
        <KVRow label="chatUrl">
          <RawValue value={agent.chatUrl} mono />
        </KVRow>
        <KVRow label="API Key">
          <Badge tone={apiKeySet ? 'ok' : 'warn'} title={agent.apiKeySet === undefined ? '后端未返回 apiKeySet' : undefined}>
            {apiKeyText}
          </Badge>
        </KVRow>
      </div>

      <div className="sc-subhead">
        DSH
      </div>
      {c.dsh && typeof c.dsh === 'object' && !Array.isArray(c.dsh) ? (
        <KVTable obj={c.dsh} />
      ) : (
        <RawValue value={c.dsh} />
      )}

      <div className="sc-subhead">
        MCP <span className="sc-subhead-note">Server 数量：{displayText(mcpCount)}</span>
      </div>
      {mcpNames.length ? (
        <div className="sc-chips">
          {mcpNames.map((name, i) => (
            <span className="sc-chip" key={`${name}-${i}`}>
              {name}
            </span>
          ))}
        </div>
      ) : (
        <div className="sc-dim">{mcp.servers === undefined || mcp.servers === null ? '—' : '（未返回 Server 名称）'}</div>
      )}

      <div className="sc-subhead">端口</div>
      {portEntries.length ? (
        <div className="sc-port-table">
          {portEntries.map(([key, value]) => (
            <div className="sc-port-row" key={key}>
              <span className="sc-port-name" title={key}>
                {PORT_LABELS[key] || key}
              </span>
              <code className="sc-port-val">{displayText(value)}</code>
            </div>
          ))}
        </div>
      ) : (
        <div className="sc-dim">—</div>
      )}

      <div className="sc-subhead">SnowLuma 桌面端</div>
      <div className="sc-kv">
        <KVRow label="state">
          <Badge tone={stateTone}>{stateText}</Badge>
        </KVRow>
        <KVRow label="owned（桌面端托管）">
          <BoolBadge value={sd.owned} on="是" off="否" />
        </KVRow>
        <KVRow label="pid">
          <RawValue value={sd.pid} mono />
        </KVRow>
        <KVRow label="homeDir">
          <RawValue value={sd.homeDir} mono />
        </KVRow>
        <KVRow label="webuiUrl">
          <RawValue value={sd.webuiUrl} mono />
        </KVRow>
      </div>
      {needsLogin ? (
        <div className="sc-snowluma-cta">
          <button
            type="button"
            className="sc-btn primary"
            onClick={openWebui}
            disabled={!sd.webuiUrl}
            title={sd.webuiUrl ? `在系统浏览器打开 ${sd.webuiUrl}` : '后端没有返回 webuiUrl，无法打开'}
          >
            打开 SnowLuma 控制台
          </button>
          {!sd.webuiUrl ? <span className="sc-hint">后端没有返回 webuiUrl，无法打开。</span> : null}
        </div>
      ) : null}
      {sd.error ? <ErrorBlock error={sd.error} /> : null}
      {sd.hint ? <div className="sc-hint">提示：{displayText(sd.hint)}</div> : null}
    </div>
  );
}

function QqLoginCard({ qq }) {
  const q = qq && typeof qq === 'object' ? qq : {};
  const login = q.login && typeof q.login === 'object' ? q.login : {};
  return (
    <div>
      <div className="sc-flag-row">
        {q.available !== undefined ? (
          <Badge tone={q.available ? 'ok' : 'bad'}>QQ 可用：{q.available ? '是' : '否'}</Badge>
        ) : null}
        {q.degraded !== undefined ? (
          <Badge tone={q.degraded ? 'warn' : 'ok'}>降级：{q.degraded ? '是' : '否'}</Badge>
        ) : null}
      </div>
      {q.error ? <ErrorBlock error={q.error} /> : null}
      <div className="sc-kv sc-gap-top">
        <KVRow label="connected">
          <BoolBadge value={login.connected} on="已连接" off="未连接" />
        </KVRow>
        <KVRow label="online">
          <BoolBadge value={login.online} on="在线" off="离线" />
        </KVRow>
        <KVRow label="userId">
          <RawValue value={login.userId} mono />
        </KVRow>
        <KVRow label="nickname">
          <RawValue value={login.nickname} />
        </KVRow>
        <KVRow label="snowlumaUrl">
          <RawValue value={login.snowlumaUrl} mono />
        </KVRow>
        <KVRow label="webuiUrl">
          <RawValue value={login.webuiUrl} mono />
        </KVRow>
        <KVRow label="owned（桌面端托管）">
          <BoolBadge value={login.owned} on="是" off="否" />
        </KVRow>
      </div>
      {login.webuiUrl ? (
        <div className="sc-snowluma-cta">
          <button
            type="button"
            className="sc-btn"
            onClick={() => window.open(login.webuiUrl, '_blank', 'noopener,noreferrer')}
            title={`在系统浏览器打开 ${login.webuiUrl}`}
          >
            打开 SnowLuma 控制台
          </button>
        </div>
      ) : null}
    </div>
  );
}

function QqBridgeCard({ qq }) {
  const q = qq && typeof qq === 'object' ? qq : {};
  const bridge = q.bridge && typeof q.bridge === 'object' ? q.bridge : {};
  const login = q.login && typeof q.login === 'object' ? q.login : {};
  return (
    <div className="sc-kv">
      <KVRow label="running">
        <BoolBadge value={bridge.running} on="运行中" off="未运行" />
      </KVRow>
      <KVRow label="port">
        <RawValue value={bridge.port} mono />
      </KVRow>
      <KVRow label="dshReady">
        <BoolBadge value={bridge.dshReady} on="就绪" off="未就绪" />
      </KVRow>
      <KVRow label="snowluma 连接">
        {typeof bridge.snowluma === 'boolean' ? (
          <BoolBadge value={bridge.snowluma} on="已连接" off="未连接" />
        ) : (
          <RawValue value={bridge.snowluma} />
        )}
      </KVRow>
      <KVRow label="账号在线">
        <BoolBadge value={login.online} on="在线" off="离线" />
      </KVRow>
      <KVRow label="root">
        <RawValue value={bridge.root} mono />
      </KVRow>
    </div>
  );
}

function QqAccountCard({ qq }) {
  const q = qq && typeof qq === 'object' ? qq : {};
  const account = q.account && typeof q.account === 'object' ? q.account : {};
  return (
    <div className="sc-kv">
      <KVRow label="userId">
        <RawValue value={account.userId} mono />
      </KVRow>
      <KVRow label="nickname">
        <RawValue value={account.nickname} />
      </KVRow>
      <KVRow label="updatedAt" title={displayText(account.updatedAt)}>
        <RawValue value={account.updatedAt === undefined || account.updatedAt === null || account.updatedAt === '' ? null : formatTime(account.updatedAt)} />
      </KVRow>
    </div>
  );
}

// 会话 / 消息辅助 ────────────────────────────────────────────────────────────
function messagesOf(c) {
  return c && Array.isArray(c.recentMessages) ? c.recentMessages.filter((m) => m && typeof m === 'object') : [];
}

function msgSenderName(m) {
  const sender = m?.sender;
  if (typeof sender === 'string' && sender) return sender;
  if (sender && typeof sender === 'object') {
    const n = sender.nickname ?? sender.name ?? sender.card ?? sender.userId ?? sender.id;
    if (n !== undefined && n !== null && n !== '') return String(n);
  }
  if (m?.userId !== undefined && m?.userId !== null && m?.userId !== '') return String(m.userId);
  return '未知发送者';
}

function msgTextOf(m) {
  const t = m?.text ?? m?.plain;
  if (t === undefined || t === null || t === '') return '（空消息）';
  return typeof t === 'string' ? t : displayText(t);
}

function isAdminMessage(m) {
  return Boolean(m) && (m.isAdmin === true || m.role === 'admin' || m.role === 'owner');
}

function sortMessagesAsc(list) {
  return list
    .map((m, i) => ({ m, i, t: toMs(m.time), seq: Number(m.seq ?? m.messageId) }))
    .sort((a, b) => {
      if (Number.isFinite(a.t) && Number.isFinite(b.t) && a.t !== b.t) return a.t - b.t;
      if (Number.isFinite(a.seq) && Number.isFinite(b.seq) && a.seq !== b.seq) return a.seq - b.seq;
      return a.i - b.i;
    })
    .map((x) => x.m);
}

function shortTime(v) {
  const s = formatTime(v);
  return /^\d{4}-\d{2}-\d{2} /.test(s) ? s.slice(5, 16) : s;
}

function convNameOf(c, kind) {
  if (kind === 'groups') return displayText(c.name ?? c.groupName ?? c.id, '未命名群聊');
  return displayText(c.name ?? c.nickname ?? c.userId ?? c.id, '未命名私聊');
}

function msgHaystack(m) {
  return [msgSenderName(m), msgTextOf(m), m?.userId, m?.role, m?.isAdmin ? '管理员' : '', m?.isOwner ? '群主' : '']
    .filter((x) => x !== undefined && x !== null && x !== '')
    .join(' ')
    .toLowerCase();
}

function ConversationCard({ kind, qq }) {
  const [query, setQuery] = useState('');
  const [selectedKey, setSelectedKey] = useState(null);
  const q = qq && typeof qq === 'object' ? qq : {};
  const rawList = kind === 'groups' ? (Array.isArray(q.groups) ? q.groups : []) : Array.isArray(q.privates) ? q.privates : [];

  // 给每个会话一个稳定 key（原始列表顺序参与冲突消解，搜索过滤后不变）。
  const convs = [];
  const keyCounts = new Map();
  rawList.forEach((c, i) => {
    if (!c || typeof c !== 'object') return;
    const base = String(c.id ?? (kind === 'groups' ? c.groupId : c.userId) ?? c.name ?? i);
    const n = keyCounts.get(base) || 0;
    keyCounts.set(base, n + 1);
    convs.push({ c, key: n ? `${base}#${n}` : base, index: i });
  });

  const needle = query.trim().toLowerCase();
  const hayOfConv = (it) => {
    const c = it.c;
    const parts = [convNameOf(c, kind), c.id, c.userId, c.groupId, c.botRole, c.lastMessageAt];
    for (const m of messagesOf(c)) parts.push(msgSenderName(m), msgTextOf(m));
    return parts
      .filter((x) => x !== undefined && x !== null && x !== '')
      .map((x) => (typeof x === 'string' ? x : displayText(x)))
      .join(' ')
      .toLowerCase();
  };
  const filtered = needle ? convs.filter((it) => hayOfConv(it).includes(needle)) : convs;
  const active = filtered.find((it) => it.key === selectedKey) || filtered[0] || null;
  const activeConv = active ? active.c : null;
  const sorted = activeConv ? sortMessagesAsc(messagesOf(activeConv)) : [];

  let visibleMsgs = sorted;
  if (needle && activeConv) {
    const matched = sorted.filter((m) => msgHaystack(m).includes(needle));
    if (matched.length) {
      visibleMsgs = matched;
    } else {
      const nameHay = [convNameOf(activeConv, kind), activeConv.id, activeConv.userId, activeConv.groupId]
        .filter((x) => x !== undefined && x !== null && x !== '')
        .join(' ')
        .toLowerCase();
      visibleMsgs = nameHay.includes(needle) ? sorted : [];
    }
  }

  const hasData = kind === 'groups' ? Array.isArray(q.groups) : Array.isArray(q.privates);
  const listLabel = kind === 'groups' ? '群列表' : '私聊列表';
  const placeholder = kind === 'groups' ? '搜索群聊 / 成员 / 消息…' : '搜索私聊 / 好友 / 消息…';

  return (
    <>
      <div className="sc-search">
        <span className="sc-search-icon" aria-hidden="true">
          ⌕
        </span>
        <input
          type="search"
          className="sc-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={placeholder}
          aria-label={placeholder}
          spellCheck={false}
        />
        {query ? (
          <button type="button" className="sc-search-clear" onClick={() => setQuery('')} aria-label="清除搜索" title="清除搜索">
            ×
          </button>
        ) : null}
      </div>

      {!hasData ? (
        <div className="sc-empty">暂无{kind === 'groups' ? '群聊' : '私聊'}数据（接口未返回列表）</div>
      ) : convs.length === 0 ? (
        <div className="sc-empty">暂无{kind === 'groups' ? '群聊' : '私聊'}数据</div>
      ) : (
        <>
          <div className="sc-list-label">
            <span>{listLabel}</span>
            <span className="sc-list-count">
              {needle ? `${filtered.length}/${convs.length}` : convs.length}
            </span>
          </div>
          {filtered.length ? (
            <div className="sc-conv-list" aria-label={listLabel}>
              {filtered.map((it, idx) => {
                const c = it.c;
                const activeNow = active && active.key === it.key;
                const msgs = sortMessagesAsc(messagesOf(c));
                const last = msgs[msgs.length - 1];
                const preview = last ? `${msgSenderName(last)}：${msgTextOf(last)}` : '';
                const isGroup = kind === 'groups';
                const adminTag = isGroup && (c.botRole === 'owner' || c.botRole === 'admin');
                return (
                  <button
                    type="button"
                    key={it.key}
                    className={`sc-conv${activeNow ? ' active' : ''}`}
                    style={{ animationDelay: `${Math.min(idx, 8) * 18}ms` }}
                    onClick={() => setSelectedKey(it.key)}
                    aria-pressed={activeNow}
                    title={activeNow ? '当前会话' : '点击查看最近消息'}
                  >
                    <div className="sc-conv-top">
                      <span className="sc-conv-name">{convNameOf(c, kind)}</span>
                      {adminTag ? <span className="sc-tag-admin">管理员</span> : null}
                      <span className="sc-conv-time" title={displayText(c.lastMessageAt)}>
                        {shortTime(c.lastMessageAt)}
                      </span>
                    </div>
                    <div className="sc-conv-sub">
                      {isGroup ? (
                        <>
                          成员 {displayText(c.memberCount)} · 最近消息 {formatTime(c.lastMessageAt)}
                          {c.botRole ? ` · botRole ${displayText(c.botRole)}` : ''}
                          {c.botIsAdmin !== undefined ? ` · botIsAdmin ${c.botIsAdmin ? '是' : '否'}` : ''}
                        </>
                      ) : (
                        <>
                          QQ {displayText(c.userId ?? c.id)} · 最近消息 {formatTime(c.lastMessageAt)}
                        </>
                      )}
                    </div>
                    {preview ? <div className="sc-conv-preview">{preview}</div> : null}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="sc-empty">没有匹配的会话</div>
          )}
        </>
      )}

      {active ? (
        <>
          <div className="sc-list-label sc-msg-label">
            <span>
              {kind === 'groups' ? '最近消息' : '对话记录'} · {convNameOf(activeConv, kind)}
            </span>
            <span className="sc-list-count">
              时间正序 · {visibleMsgs.length}/{sorted.length}
            </span>
          </div>
          {visibleMsgs.length ? (
            <ul className="sc-msg-list">
              {visibleMsgs.map((m, i) => (
                <li
                  key={`${m.messageId ?? m.seq ?? i}-${i}`}
                  className={`sc-msg${m.isSelf ? ' is-self' : ''}`}
                  style={{ animationDelay: `${Math.min(i, 12) * 14}ms` }}
                >
                  <div className="sc-msg-head">
                    <span className="sc-msg-sender">{msgSenderName(m)}</span>
                    {isAdminMessage(m) ? <span className="sc-tag-admin">管理员</span> : null}
                    {m.isOwner && m.ownerLabel && m.ownerLabel !== '管理员' ? (
                      <span className="sc-tag-owner">{displayText(m.ownerLabel)}</span>
                    ) : null}
                    {m.isSelf ? <span className="sc-tag-self">我</span> : null}
                    <time className="sc-msg-time" title={displayText(m.time)}>
                      {formatTime(m.time)}
                    </time>
                  </div>
                  <div className="sc-msg-text">{msgTextOf(m)}</div>
                </li>
              ))}
            </ul>
          ) : (
            <div className="sc-empty">{needle ? '没有匹配的消息' : '暂无最近消息'}</div>
          )}
        </>
      ) : (
        <div className="sc-empty">{convs.length && !filtered.length ? '换个关键词试试，或清除搜索。' : '请选择一个会话查看最近消息'}</div>
      )}
      {needle ? (
        <div className="sc-search-info">
          搜索「{query.trim()}」：会话 {filtered.length}/{convs.length} · 消息 {visibleMsgs.length}/{sorted.length}
        </div>
      ) : null}
    </>
  );
}

function SectionCard({ def }) {
  const s = def.section && typeof def.section === 'object' ? def.section : {};
  const hasData = s.data !== undefined && s.data !== null;
  const dataIsPlainObject = hasData && typeof s.data === 'object' && !Array.isArray(s.data);
  return (
    <div className="sc-section-card">
      <div className="sc-section-meta">
        <span className="sc-chip">{def.moduleName}</span>
        {def.moduleEnabled !== undefined ? (
          <Badge tone={def.moduleEnabled ? 'ok' : 'muted'}>模块{def.moduleEnabled ? '已启用' : '未启用'}</Badge>
        ) : null}
        {def.moduleRunning !== undefined ? (
          <Badge tone={def.moduleRunning ? 'ok' : 'muted'}>{def.moduleRunning ? '运行中' : '未运行'}</Badge>
        ) : null}
        {s.kind ? <span className="sc-dim">kind: {displayText(s.kind)}</span> : null}
      </div>
      {s.error ? <ErrorBlock error={s.error} /> : null}
      {hasData ? (
        dataIsPlainObject ? (
          <KVTable obj={s.data} />
        ) : (
          <RawValue value={s.data} />
        )
      ) : !s.error ? (
        <div className="sc-empty">暂无数据</div>
      ) : null}
    </div>
  );
}

// ── 群管理通知弹窗 ──────────────────────────────────────────────────────────
const NOTICE_TYPE_LABELS = {
  mute: '禁言',
  unmute: '解除禁言',
  kick: '移出群聊',
  remove: '移除',
  ban: '封禁',
  'remove-group': '移出群聊',
  'kick-member': '移出群聊',
  'set-admin': '设置管理员',
  'unset-admin': '取消管理员',
};

function noticeTypeLabel(type) {
  if (type === undefined || type === null || type === '') return '群管理事件';
  const key = String(type);
  return NOTICE_TYPE_LABELS[key] || NOTICE_TYPE_LABELS[key.toLowerCase()] || key;
}

function NoticeItem({ n, index }) {
  const delay = `${Math.min(index, 6) * 35}ms`;
  if (!n || typeof n !== 'object') {
    return (
      <div className="sc-notice" style={{ animationDelay: delay }}>
        <div className="sc-notice-text">{displayText(n, '（无法识别的事件）')}</div>
      </div>
    );
  }
  const who = [n.name, n.userId !== undefined && n.userId !== null && n.userId !== '' ? `QQ ${displayText(n.userId)}` : '']
    .filter(Boolean)
    .join(' · ');
  const operator = [
    n.operatorName,
    n.operatorId !== undefined && n.operatorId !== null && n.operatorId !== '' ? `QQ ${displayText(n.operatorId)}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <div className="sc-notice" style={{ animationDelay: delay }}>
      <div className="sc-notice-head">
        <span className="sc-badge warn">{noticeTypeLabel(n.type)}</span>
        <span className="sc-notice-index">#{index + 1}</span>
        <span className="sc-notice-time">{formatTime(n.time)}</span>
        {n.durationSec !== undefined && n.durationSec !== null && n.durationSec !== '' ? (
          <span className="sc-notice-duration">时长 {displayText(n.durationSec)} 秒</span>
        ) : null}
      </div>
      <div className="sc-notice-text">{displayText(n.text, '（事件没有文本说明）')}</div>
      <div className="sc-notice-meta">
        <span>群：{displayText(n.groupName ?? n.groupId, '—')}</span>
        <span>人：{who || '—'}</span>
        {operator ? <span>操作人：{operator}</span> : null}
        {n.id !== undefined && n.id !== null ? <span>事件ID：{displayText(n.id)}</span> : null}
      </div>
    </div>
  );
}

function NoticesModal({ notices, busy, error, onAck }) {
  if (!notices.length) return null;
  return (
    <div className="sc-modal-overlay">
      <div className="sc-modal" role="dialog" aria-modal="true" aria-labelledby="sc-notice-title">
        <div className="sc-modal-head">
          <div className="sc-modal-kicker">群管理通知</div>
          <h2 id="sc-notice-title" className="sc-modal-title">
            有 {notices.length} 条群管理事件需要确认
          </h2>
        </div>
        <div className="sc-modal-body">
          {notices.map((n, i) => (
            <NoticeItem key={n && n.id !== undefined && n.id !== null ? String(n.id) : `notice-${i}`} n={n} index={i} />
          ))}
          {error ? <ErrorBlock error={error} /> : null}
        </div>
        <div className="sc-modal-foot">
          <span className="sc-modal-tip">确认后宿主会把这些事件标记为已读；之后的新事件会再次弹窗。</span>
          <button type="button" className="sc-btn primary" onClick={onAck} disabled={busy}>
            {busy ? '正在确认…' : '知道了'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── 仪表盘主体 ──────────────────────────────────────────────────────────────
export function Dashboard({ refreshTick = 0, activeTab = true, appearance, onDashboardData, onCustomize }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [updatedAt, setUpdatedAt] = useState(0);
  // 启动：先同步读 localStorage 兜底（首帧就有布局）；ok:false 时只显示原因，绝不把自动布局写回覆盖旧缓存。
  const initialLayoutRef = useRef(null);
  if (initialLayoutRef.current === null) initialLayoutRef.current = readLayout();
  const [layout, setLayout] = useState(() => initialLayoutRef.current.layout);
  const [layoutTouched, setLayoutTouched] = useState(false);
  const [layoutSyncTick, setLayoutSyncTick] = useState(0);
  const grid = appearance?.gridSize ?? GRID;
  const defaultInset = appearance?.insetPercent ?? DEFAULT_INSET;
  const sectionInsets = appearance?.sectionInsets;
  const [saveError, setSaveError] = useState(() => (initialLayoutRef.current.ok ? '' : initialLayoutRef.current.reason));
  // 宿主端布局持久化（/dsh-surfcore/api/desktop/ui-state）：桌面宿主每次启动端口随机 → localStorage 按 origin 隔离，
  // 单靠它「重启应用/重开窗口」必丢布局。启动先 localStorage 兜底，再 GET 服务端覆盖（服务端为准）；保存同时 POST + localStorage。
  const [hostRetry, setHostRetry] = useState(0);
  const [hostReadError, setHostReadError] = useState(null);
  const [hostSaveError, setHostSaveError] = useState(null);
  const [containerW, setContainerW] = useState(0);
  const [active, setActive] = useState(null);
  const [layoutPreview, setLayoutPreview] = useState(null);
  const [ackedIds, setAckedIds] = useState(() => new Set());
  const [ackBusy, setAckBusy] = useState(false);
  const [ackError, setAckError] = useState(null);

  const gridRef = useRef(null);
  const abortRef = useRef(null);
  const seqRef = useRef(0);
  const widthRef = useRef(MIN_W);
  const dragRef = useRef(null);
  const resizeRef = useRef(null);
  const tickRef = useRef(refreshTick);
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  widthRef.current = containerW || MIN_W;
  const layoutTouchedRef = useRef(false);
  const hostModeRef = useRef('unknown'); // unknown | ok | unavailable（404/连不上：静默只用 localStorage）
  const hostPostBusyRef = useRef(false);
  const hostPostNextRef = useRef(null);

  const load = useCallback(async () => {
    const seq = (seqRef.current += 1);
    if (abortRef.current) {
      try {
        abortRef.current.abort();
      } catch {
        /* ignore */
      }
    }
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setBusy(true);
    try {
      const d = await getJson(`${API}/dashboard`, { signal: ctrl.signal });
      if (seq !== seqRef.current) return;
      if (!d || typeof d !== 'object' || Array.isArray(d)) {
        const issue = {
          code: 'dashboard.bad-shape',
          error: '仪表盘接口返回格式不正确（期望 JSON 对象）',
          hint: '查看桌面宿主日志，确认 /dsh-surfcore/api/dashboard 的实现；然后点击「重试」。',
        };
        setError(issue);
        onDashboardData?.(null, issue);
        return;
      }
      setData(d);
      onDashboardData?.(d);
      setError(null);
      setUpdatedAt(Date.now());
    } catch (cause) {
      if (cause && cause.name === 'AbortError') return;
      if (seq !== seqRef.current) return;
      const issue = toErrorView(cause, '读取仪表盘失败');
      setError(issue);
      onDashboardData?.(null, issue);
    } finally {
      if (seq === seqRef.current) setBusy(false);
    }
  }, [onDashboardData]);

  // 所有「用户意图」的布局变更都走这里：打上 touched 标记。
  // 只有 touched 之后才允许写宿主 —— 防止自动排布 / 读取后的布局把宿主里保存的用户布局覆盖掉。
  const changeLayout = useCallback((updater) => {
    layoutTouchedRef.current = true;
    setLayoutTouched(true);
    setLayout(updater);
  }, []);

  // 串行 POST 到宿主：同一时间只有一个写请求在飞，期间的新布局只保留最新一份，等当前请求结束再发，
  // 避免旧请求后到把新布局覆盖掉。
  const pushLayoutToHost = useCallback(async (nextLayout) => {
    if (hostModeRef.current === 'unavailable') return;
    if (hostPostBusyRef.current) {
      hostPostNextRef.current = nextLayout;
      return;
    }
    hostPostBusyRef.current = true;
    let pending = nextLayout;
    try {
      for (;;) {
        try {
          await postJson(`${API}/desktop/ui-state`, {
            layout: pending,
            savedAt: new Date().toISOString(),
          });
          hostModeRef.current = 'ok';
          setHostSaveError(null);
          setHostReadError(null);
        } catch (cause) {
          if (cause && cause.status === 404) {
            // 旧版宿主没有这个接口：静默降级为只用 localStorage。
            hostModeRef.current = 'unavailable';
            setHostSaveError(null);
          } else {
            setHostSaveError(toErrorView(cause, '布局保存到桌面宿主失败'));
          }
          hostPostNextRef.current = null;
          break;
        }
        if (hostPostNextRef.current === null) break;
        pending = hostPostNextRef.current;
        hostPostNextRef.current = null;
      }
    } finally {
      hostPostBusyRef.current = false;
    }
  }, []);

  // 启动：先同步 localStorage 兜底（上面 useState 已完成），再 GET 宿主保存的状态覆盖（服务端为准）。
  // GET 404 / 连不上 → 静默只用 localStorage；其它失败（500/坏文件）→ 明确告知，且绝不把自动布局回写覆盖。
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await getJson(`${API}/desktop/ui-state`);
        if (cancelled) return;
        hostModeRef.current = 'ok';
        const state =
          res && typeof res === 'object' && !Array.isArray(res) && res.state && typeof res.state === 'object' && !Array.isArray(res.state)
            ? res.state
            : null;
        const serverLayout = state ? sanitizeLayout(state.layout) : {};
        const hasServerLayout = Object.keys(serverLayout).length > 0;
        if (hasServerLayout && !layoutTouchedRef.current) {
          // 服务端为准：覆盖本地缓存兜底值；随后 localStorage 持久化 effect 会把这份镜像写入本机缓存。
          setLayout(serverLayout);
          setLayoutSyncTick((n) => n + 1);
        }
        // 迁移：宿主还没保存过、但本地缓存里已有用户布局 → 把本地布局推给宿主（只推真正存过的布局，不推自动排布）。
        if (
          !hasServerLayout &&
          !layoutTouchedRef.current &&
          initialLayoutRef.current.ok &&
          Object.keys(initialLayoutRef.current.layout).length > 0
        ) {
          void pushLayoutToHost(initialLayoutRef.current.layout);
        }
      } catch (cause) {
        if (cancelled) return;
        if (cause && (cause.status === 404 || cause.code === 'client.network')) {
          hostModeRef.current = 'unavailable';
          return;
        }
        hostModeRef.current = 'ok';
        setHostReadError(toErrorView(cause, '读取桌面宿主保存的布局失败'));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [hostRetry, pushLayoutToHost]);

  // 用户真的改过布局后：防抖 200ms 把最新布局写到宿主（只发用户意图，不发 clamp / 自动排布结果）。
  useEffect(() => {
    if (!layoutTouched || hostModeRef.current === 'unavailable') return undefined;
    const timer = setTimeout(() => {
      void pushLayoutToHost(layout);
    }, 200);
    return () => clearTimeout(timer);
  }, [layout, layoutTouched, pushLayoutToHost]);

  const retryHostLayout = () => {
    if (hostSaveError) {
      void pushLayoutToHost(layoutRef.current);
      return;
    }
    setHostRetry((n) => n + 1);
  };

  // 在其它页签保留布局实例（待写工作不会取消）。个性化页另主动刷新一次分区数据。
  useEffect(() => {
    load();
    if (!activeTab) return undefined;
    const timer = setInterval(() => {
      load();
    }, POLL_MS);
    return () => {
      clearInterval(timer);
      if (abortRef.current) {
        try {
          abortRef.current.abort();
        } catch {
          /* ignore */
        }
      }
    };
  }, [load, activeTab]);

  // 顶栏「刷新」：立即重新拉取（挂载时 refreshTick 已由首次加载覆盖，不重复请求）。
  useEffect(() => {
    if (tickRef.current === refreshTick) return;
    tickRef.current = refreshTick;
    load();
  }, [refreshTick, load]);

  const hasData = Boolean(data);
  const defs = useMemo(() => buildCardDefs(data), [data]);

  // 测量容器宽度（窗口缩放 / 侧栏变化都会触发），用于自动排布与 clamp。
  useEffect(() => {
    const el = gridRef.current;
    if (!el || !activeTab) return undefined;
    const measure = () => {
      const w = Math.round(el.getBoundingClientRect().width);
      setContainerW((prev) => (prev === w ? prev : w));
    };
    measure();
    let ro = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(measure);
      ro.observe(el);
    }
    window.addEventListener('resize', measure);
    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [hasData, activeTab]);

  // 只给「还没有记录的卡」自动落位 + 修复非法存储值；不按容器宽度改写已保存的 x/y/w/h。
  // layoutSyncTick：宿主保存的布局应用后也要过一遍（给新增卡片补位），不能只在 data/宽度变化时才跑。
  useEffect(() => {
    if (!data || containerW <= 0 || defs.length === 0) return;
    setLayout((prev) => reconcileLayout(prev, defs, containerW, grid));
  }, [data, defs, containerW, layoutSyncTick, grid]);

  // localStorage 持久化：键名固定，值为 { [cardId]: {x,y,w,h,hidden?} }。
  // 读取失败但用户还没动过布局时，绝不把自动排布写回去覆盖旧缓存。
  useEffect(() => {
    if (!initialLayoutRef.current.ok && !layoutTouched) return;
    try {
      window.localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout));
      setSaveError('');
    } catch (cause) {
      setSaveError(
        `布局保存到本机缓存失败：${cause && cause.message ? cause.message : cause}。本窗口内调整仍生效，但重启后会丢失；请检查磁盘/本地存储权限后拖动任意卡片或点「重置布局」重试。`,
      );
    }
  }, [layout, layoutTouched]);

  const stopBodyBusy = useCallback(() => {
    try {
      document.body.classList.remove('sc-layout-busy');
    } catch {
      /* ignore */
    }
  }, []);
  useEffect(() => () => stopBodyBusy(), [stopBodyBusy]);

  // ── 拖动 / 缩放 ──────────────────────────────────────────────────────────
  const beginMove = (e, id) => {
    if (e.button !== 0 || dragRef.current || resizeRef.current) return;
    if (e.target && e.target.closest && e.target.closest('button, a, input, select, textarea, label, [data-nodrag]')) return;
    const rec = layoutRef.current[id];
    if (!rec || rec.hidden) return;
    const eff = effectiveRect(rec, widthRef.current);
    e.preventDefault();
    e.stopPropagation();
    dragRef.current = {
      id,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: eff.x,
      origY: eff.y,
      w: eff.w,
      outer: eff,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    setActive({ id, mode: 'move' });
    try {
      document.body.classList.add('sc-layout-busy');
    } catch {
      /* ignore */
    }
  };

  const onMove = (e) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const W = widthRef.current;
    const nx = Math.max(0, Math.min(Math.round(d.origX + (e.clientX - d.startX)), Math.max(0, W - d.w)));
    const ny = Math.max(0, Math.round(d.origY + (e.clientY - d.startY)));
    if (!d.preview && Math.abs(e.clientX - d.startX) + Math.abs(e.clientY - d.startY) < 3) return;
    d.preview = { ...d.outer, x: nx, y: ny };
    setLayoutPreview({ id: d.id, rect: d.preview });
  };

  // 拖动/缩放结束后把卡片吸附到最近的网格格点（松手才磁吸，拖动过程中保持跟手）。
  const snapCard = useCallback((id, rect) => {
    if (!rect) return; // Pointer click/cancel must not re-snap a legacy rectangle to the new grid.
    changeLayout((prev) => {
      const cur = prev[id];
      if (!cur) return prev;
      // 以「当前生效矩形」为吸附起点：保存的坐标若比当前窗口宽，只在这次用户操作后按可视范围落定，不回写未操作的卡片。
      const snapped = normalizeStoredRect(snapRect(rect, widthRef.current, grid));
      if (
        snapped.x === cur.x &&
        snapped.y === cur.y &&
        snapped.w === cur.w &&
        snapped.h === cur.h &&
        Boolean(snapped.hidden) === Boolean(cur.hidden)
      ) {
        return prev;
      }
      return { ...prev, [id]: snapped };
    });
  }, [changeLayout, grid]);

  const onMoveEnd = (e) => {
    const d = dragRef.current;
    if (!d) return;
    if (e && e.pointerId !== undefined && d.pointerId !== e.pointerId) return;
    dragRef.current = null;
    try {
      if (e && e.currentTarget && e.currentTarget.releasePointerCapture) e.currentTarget.releasePointerCapture(d.pointerId);
    } catch {
      /* ignore */
    }
    if (e?.type === 'pointerup') snapCard(d.id, d.preview);
    setLayoutPreview(null);
    setActive(null);
    stopBodyBusy();
  };

  const beginResize = (e, id) => {
    if (e.button !== 0 || dragRef.current || resizeRef.current) return;
    const rec = layoutRef.current[id];
    if (!rec || rec.hidden) return;
    const eff = effectiveRect(rec, widthRef.current);
    e.preventDefault();
    e.stopPropagation();
    resizeRef.current = {
      id,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origW: eff.w,
      origH: eff.h,
      x: eff.x,
      outer: eff,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    setActive({ id, mode: 'resize' });
    try {
      document.body.classList.add('sc-layout-busy');
    } catch {
      /* ignore */
    }
  };

  const onResizeMove = (e) => {
    const d = resizeRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const W = widthRef.current;
    const available = Math.max(1, W - d.x);
    const nw = Math.max(Math.min(MIN_W, available), Math.min(Math.round(d.origW + (e.clientX - d.startX)), available));
    const nh = Math.max(MIN_H, Math.round(d.origH + (e.clientY - d.startY)));
    if (!d.preview && Math.abs(e.clientX - d.startX) + Math.abs(e.clientY - d.startY) < 3) return;
    d.preview = { ...d.outer, w: nw, h: nh };
    setLayoutPreview({ id: d.id, rect: d.preview });
  };

  const onResizeEnd = (e) => {
    const d = resizeRef.current;
    if (!d) return;
    if (e && e.pointerId !== undefined && d.pointerId !== e.pointerId) return;
    resizeRef.current = null;
    try {
      if (e && e.currentTarget && e.currentTarget.releasePointerCapture) e.currentTarget.releasePointerCapture(d.pointerId);
    } catch {
      /* ignore */
    }
    if (e?.type === 'pointerup') snapCard(d.id, d.preview);
    setLayoutPreview(null);
    setActive(null);
    stopBodyBusy();
  };

  // ── 布局操作 ────────────────────────────────────────────────────────────
  const addSection = (id) => {
    const def = defs.find((d) => d.id === id);
    if (!def) return;
    changeLayout((prev) => {
      const rec = prev[id];
      if (rec) {
        // 找回被移除的分区：恢复移除前的坐标/大小（normalizeStoredRect 只修非法数字，不按当前窗口宽缩水）。
        return { ...prev, [id]: normalizeStoredRect({ ...rec, hidden: false }) };
      }
      let maxBottom = 0;
      for (const d of defs) {
        const r = prev[d.id];
        if (!r || r.hidden) continue;
        const eff = effectiveRect(r, widthRef.current);
        maxBottom = Math.max(maxBottom, eff.y + eff.h);
      }
      const { cols, colW } = gridMetrics(widthRef.current, grid);
      void cols;
      const w = Math.max(MIN_W, Math.min(colW || widthRef.current, widthRef.current));
      return {
        ...prev,
        [id]: normalizeStoredRect(snapRect({ x: 0, y: maxBottom > 0 ? Math.ceil(maxBottom / grid) * grid + grid : 0, w, h: def.defaultH }, widthRef.current, grid)),
      };
    });
  };

  const removeSection = (id) => {
    changeLayout((prev) => (prev[id] ? { ...prev, [id]: { ...prev[id], hidden: true } } : prev));
  };

  const resetLayout = () => {
    changeLayout(computeAutoLayout(defs, widthRef.current, grid));
    setActive(null);
  };

  // ── 通知确认 ────────────────────────────────────────────────────────────
  const rawNotices = Array.isArray(data?.notices) ? data.notices : [];
  const noticeEntries = [];
  rawNotices.forEach((n, i) => {
    if (!n || typeof n !== 'object') return;
    const key = n.id !== undefined && n.id !== null ? `id:${String(n.id)}` : `idx:${i}`;
    if (ackedIds.has(key)) return;
    noticeEntries.push({ n, key });
  });
  const visibleNotices = noticeEntries.map((x) => x.n);

  const ackNotices = async () => {
    if (ackBusy) return;
    const keys = noticeEntries.map((x) => x.key);
    const ids = visibleNotices.map((n) => n.id);
    setAckBusy(true);
    setAckError(null);
    try {
      await postJson(`${API}/dashboard/notices/ack`, { ids });
      setAckedIds((prev) => {
        const next = new Set(prev);
        keys.forEach((k) => next.add(k));
        return next;
      });
      await load();
    } catch (cause) {
      setAckError(toErrorView(cause, '确认通知失败'));
    } finally {
      setAckBusy(false);
    }
  };

  // ── 渲染 ────────────────────────────────────────────────────────────────
  const hiddenDefs = defs.filter((d) => {
    const rec = layout[d.id];
    return Boolean(rec && rec.hidden);
  });
  const visible = [];
  let maxBottom = 0;
  if (data && containerW > 0) {
    for (const def of defs) {
      const rec = layout[def.id];
      if (!rec || rec.hidden) continue;
      const outer = effectiveRect(layoutPreview?.id === def.id ? layoutPreview.rect : rec, containerW);
      const override = sectionInsets && Object.hasOwn(sectionInsets, def.id) ? sectionInsets[def.id] : defaultInset;
      const r = insetRect(outer, grid, override);
      visible.push({ def, r });
      maxBottom = Math.max(maxBottom, outer.y + outer.h);
    }
  }
  const canvasHeight = Math.max(MIN_H, maxBottom);

  const renderCardBody = (def) => {
    const d = data || {};
    const qq = d.qq && typeof d.qq === 'object' ? d.qq : {};
    switch (def.kind) {
      case 'core':
        return <CoreCard core={d.core} />;
      case 'qq-login':
        return <QqLoginCard qq={qq} />;
      case 'qq-bridge':
        return <QqBridgeCard qq={qq} />;
      case 'qq-account':
        return <QqAccountCard qq={qq} />;
      case 'qq-groups':
        return <ConversationCard kind="groups" qq={qq} />;
      case 'qq-privates':
        return <ConversationCard kind="privates" qq={qq} />;
      case 'section':
        return <SectionCard def={def} />;
      default:
        return null;
    }
  };

  // 只有当前卡片需要参与拖动/缩放；记录指针事件的元素在重新渲染后保持不变。
  return (
    <div className="sc-dash" hidden={!activeTab}>
      <div className="sc-dash-bar">
        <div className="sc-dash-heading">
          <h1 className="sc-dash-title">主页面 · 仪表盘</h1>
          <div className="sc-dash-sub">
            每 5 秒自动刷新 · 上次更新 {updatedAt ? formatClock(updatedAt) : '—'}
            {` · 网格 ${grid}px`}
            {data && data.time !== undefined && data.time !== null ? ` · 数据时间 ${formatTime(data.time)}` : ''}
            {busy ? ' · 更新中…' : ''}
          </div>
        </div>
        <div className="sc-dash-actions">
          {onCustomize ? <button type="button" className="sc-btn" onClick={() => onCustomize()}>布局个性化</button> : null}
          <label className="sc-add-wrap" title="从所有模块的 sections 中选择未显示的分区加回布局">
            <span className="sc-add-label">添加分区</span>
            <select
              className="sc-select"
              value=""
              aria-label="添加分区"
              disabled={!hiddenDefs.length}
              onChange={(e) => {
                const id = e.target.value;
                if (id) addSection(id);
              }}
            >
              <option value="">
                {hiddenDefs.length ? `选择未显示的分区（${hiddenDefs.length}）…` : '没有未显示的分区'}
              </option>
              {hiddenDefs.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.optionLabel || d.title}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="sc-btn"
            onClick={resetLayout}
            disabled={!defs.length}
            title="按当前窗口宽度重新自动排布全部卡片，并恢复被移除的分区"
          >
            重置布局
          </button>
        </div>
      </div>

      {saveError ? (
        <div className="sc-warn-line" role="alert">
          {saveError}
        </div>
      ) : null}

      {hostReadError || hostSaveError ? (
        <div className="sc-error-panel" role="alert">
          <div className="sc-error-panel-head">
            <span className="sc-error-panel-title">
              {hostSaveError ? '布局保存到桌面宿主失败' : '读取桌面宿主保存的布局失败'}
            </span>
            <button type="button" className="sc-btn" onClick={retryHostLayout}>
              重试
            </button>
          </div>
          <ErrorBlock error={hostSaveError || hostReadError} />
          <div className="sc-error-note">
            {hostSaveError
              ? '本次调整仍保存在当前窗口和本机缓存里；修好后点「重试」会重新把当前布局写入宿主。'
              : '当前显示的是本机缓存/自动布局，未改动前不会覆盖宿主里已保存的布局；点「重试」重新读取。'}
          </div>
        </div>
      ) : null}

      {error ? (
        <div className="sc-error-panel" role="alert">
          <div className="sc-error-panel-head">
            <span className="sc-error-panel-title">{data ? '仪表盘刷新失败' : '仪表盘加载失败'}</span>
            <button type="button" className="sc-btn" onClick={() => load()} disabled={busy}>
              {busy ? '重试中…' : '重试'}
            </button>
          </div>
          <ErrorBlock error={error} />
          {data ? (
            <div className="sc-error-note">当前仍显示上次成功的数据（更新于 {formatClock(updatedAt)}）。</div>
          ) : null}
        </div>
      ) : null}

      {!data && !error ? (
        <div className="sc-loading" role="status">
          <span className="sc-spinner" aria-hidden="true" />
          正在读取仪表盘数据…
        </div>
      ) : null}

      {data ? (
        <div
          className={`sc-grid${active ? ' is-layout-active' : ''}`}
          ref={gridRef}
          style={{ height: `${canvasHeight}px`, '--sc-grid-step': `${grid}px` }}
          onDragStart={(e) => e.preventDefault()}
        >
          {containerW <= 0 ? (
            <div className="sc-empty">正在排布布局…</div>
          ) : visible.length === 0 ? (
            <div className="sc-empty sc-grid-empty">当前没有显示任何卡片，点击「重置布局」恢复全部卡片。</div>
          ) : null}
          {visible.map(({ def, r }, idx) => {
            const isActive = Boolean(active && active.id === def.id);
            const isChat = def.kind === 'qq-groups' || def.kind === 'qq-privates';
            return (
              <section
                key={def.id}
                className={`sc-card${isActive ? ' is-active' : ''}${isActive && active.mode === 'resize' ? ' is-resizing' : ''}`}
                style={{
                  left: `${r.x}px`,
                  top: `${r.y}px`,
                  width: `${r.w}px`,
                  height: `${r.h}px`,
                  animationDelay: `${Math.min(idx, 10) * 28}ms`,
                }}
                data-card-id={def.id}
                aria-label={def.title}
              >
                <header
                  className="sc-card-head"
                  title="拖动标题栏移动卡片"
                  onPointerDown={(e) => beginMove(e, def.id)}
                  onPointerMove={onMove}
                  onPointerUp={onMoveEnd}
                  onPointerCancel={onMoveEnd}
                   onLostPointerCapture={onMoveEnd}
                >
                  <span className="sc-card-grip" aria-hidden="true">
                    ⠿
                  </span>
                  <span className="sc-card-title">{def.title}</span>
                   {def.kind === 'section' ? (
                    <span className="sc-card-module" title={def.moduleName}>
                      {def.moduleName}
                    </span>
                   ) : null}
                   {onCustomize ? (
                     <button type="button" className="sc-card-customize" onClick={() => onCustomize(def.id)} aria-label={`自定义「${def.title}」缩进`} title="自定义分区缩进">↔</button>
                   ) : null}
                  {def.kind === 'section' ? (
                    <button
                      type="button"
                      className="sc-card-remove"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        removeSection(def.id);
                      }}
                      title="从布局移除该分区（之后可用「添加分区」找回）"
                    >
                      移除
                    </button>
                  ) : null}
                </header>
                <div className={`sc-card-body${isChat ? ' sc-chat-body' : ''}`}>{renderCardBody(def)}</div>
                <button
                  type="button"
                  className="sc-resize"
                  data-nodrag
                  aria-label={`调整「${def.title}」大小`}
                  title="拖动右下角调整大小"
                  onPointerDown={(e) => beginResize(e, def.id)}
                  onPointerMove={onResizeMove}
                  onPointerUp={onResizeEnd}
                  onPointerCancel={onResizeEnd}
                   onLostPointerCapture={onResizeEnd}
                />
              </section>
            );
          })}
        </div>
      ) : null}

      {activeTab ? <NoticesModal notices={visibleNotices} busy={ackBusy} error={ackError} onAck={ackNotices} /> : null}
    </div>
  );
}
