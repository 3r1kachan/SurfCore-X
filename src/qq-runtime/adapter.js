// QQ 运行时（OneBot v11 壳）—— 错误模型、能力表与 BackendAdapter 基类。
//
// W1-01：错误码全集 / Result 构造器 / outcome / 能力目录与动作元数据 / 健康与能力报告构造器 /
// 配置 schema 校验的单一事实源都在 ./contract.js（零依赖、可独立测试）。
// 本文件 = 兼容再导出（旧导出名与旧值全部保留，另把 contract.js 的新导出也一并带出）+ BackendAdapter。
// 旧调用方（core.js / engine.js / server.js / 测试）的 import 名与形状都不需要改。
// 设计约定见 docs/plans/qq-runtime-standalone.md §2.4 与 docs/plans/qq-native-contract-and-acceptance.md。

import {
  QQ_RUNTIME_CODES,
  QQ_DEFAULT_REQUEST_TIMEOUT_MS,
  fail,
  okResult,
  normalizeError,
  isProbeSafeAction,
  PROBE_SAFE_ACTIONS,
  CAPABILITY_LEVELS,
  CAPABILITY_STATUS,
  CAPABILITY_SOURCES,
  ACTION_CAPABILITY_TABLE,
  ONE_BOT_CORE_ACTIONS,
  ONE_BOT_COMMON_ACTIONS
} from './contract.js';
import { CapabilityLedger } from './capabilities.js';

// 旧导出兼容层：contract.js 的全部导出（错误码全集、fail/okResult、successResult/errorResult、
// QQEngineError、normalizeRuntimeCode、outcome、SIDE_EFFECTS、ACTION_METADATA、createHealthReport、
// capabilitySnapshot*、validateQQConfig…）统一经 adapter.js 对外可见。
export * from './contract.js';

export const DEFAULT_REQUEST_TIMEOUT_MS = QQ_DEFAULT_REQUEST_TIMEOUT_MS;

export { CapabilityLedger };

/* OneBot v11 action 能力分级与目录（CORE / COMMON / SNOWLUMA）见 ./contract.js；capabilities.js / 本文件原样再导出。 */

/* -------------------------------------------------------------------------- */
/* BackendAdapter                                                              */
/* -------------------------------------------------------------------------- */

export class BackendAdapter {
  /**
   * @param {object} [options]
   * @param {string} [options.kind]
   * @param {string} [options.version]
   * @param {string[]} [options.extraActions]    额外声明支持的 action（如 SnowLuma 后端可声明 QZone / 语音转写等）
   * @param {string[]} [options.supportedActions] 完整白名单（可选）
   * @param {string[]} [options.disabledActions]  明确禁用的 action（即使在上面的表里）
   * @param {boolean} [options.assumeCore=false]   是否显式声明具备 OneBot v11 核心能力（默认 false = 不假定，capabilities 为空 / unknown）
   * @param {boolean} [options.assumeCommon=false] 是否显式声明具备常见扩展能力（默认 false）
   * @param {boolean} [options.passthroughUnknown=false] 是否放行「目录外 action」（仅对不在能力表里的 action 生效，仍不会绕过明确 unsupported）
   *
   * 三态能力契约：
   *   - 声明（assumeCore / assumeCommon / extraActions / supportedActions / disabledActions）→ supported / unsupported
   *   - 只读探测（refreshCapabilities / 启动 _probeIdentity）成功 → probe supported；明确不支持 → negative unsupported；其它失败 → unknown
   *   - 已声明支持的 action 执行成功 → observed supported；unknown 一律拒绝（写动作即使传 allowUnknown 也不执行，只读探针仅可用 { probe: true }）
   *   - 没有任何声明或证据 → unknown（core.request 默认返回 QQ_RUNTIME_UNSUPPORTED_CAPABILITY）
   */
  constructor(options = {}) {
    this.kind = options.kind || 'base';
    this.version = options.version || '0.0.0';
    this.assumeCore = options.assumeCore === true;
    this.assumeCommon = options.assumeCommon === true;
    this.passthroughUnknown = options.passthroughUnknown === true;
    this._extraActions = new Set(Array.isArray(options.extraActions) ? options.extraActions.filter((a) => typeof a === 'string') : []);
    this._supportedActions = Array.isArray(options.supportedActions)
      ? new Set(options.supportedActions.filter((a) => typeof a === 'string'))
      : null;
    this._disabledActions = new Set(Array.isArray(options.disabledActions) ? options.disabledActions.filter((a) => typeof a === 'string') : []);
    this._listeners = new Map();
    this._ledger = new CapabilityLedger({ kind: this.kind, version: this.version });
    this._probeInFlight = null;
    this._syncCapabilityDeclaration();
  }

  /* ---- 三态能力契约 ---- */

  /** 纯声明集合（不含探测 / 观测证据）。 */
  _declaredActions() {
    const out = [];
    const add = (a) => { if (!this._disabledActions.has(a) && !out.includes(a)) out.push(a); };
    if (this._supportedActions) {
      for (const a of this._supportedActions) add(a);
      return out;
    }
    for (const a of ONE_BOT_CORE_ACTIONS) if (this.assumeCore) add(a);
    for (const a of ONE_BOT_COMMON_ACTIONS) if (this.assumeCommon) add(a);
    for (const a of this._extraActions) add(a);
    return out;
  }

  /** 把当前声明同步进账本（声明没变时是 no-op，不会误清证据）。 */
  _syncCapabilityDeclaration() {
    return this._ledger.setDeclared(this._declaredActions(), [...this._disabledActions]);
  }

  /**
   * 旧 getter（兼容）：返回「当前已知 supported」的 action 字符串数组（声明 + 探测/观测确认）。
   * 类型保持不变（string[]），供 core.status().capabilities / server.js / 旧测试使用。
   * 需要三态明细请用 capabilitiesReport() / capabilityState(action)。
   */
  get capabilities() {
    this._syncCapabilityDeclaration();
    return this._ledger.supportedActions();
  }

  /** 单项三态明细：{ action, level, snowlumaOnly, status, source, version, evidence }。 */
  capabilityState(action) {
    this._syncCapabilityDeclaration();
    return this._ledger.describe(action);
  }

  /**
   * 面向 core.request 门控的三态：passthroughUnknown 只对「能力表外」的 unknown action 生效
   * （视为已声明），不会把明确 unsupported / disabled 放行。
   */
  supportStatus(action) {
    if (typeof action !== 'string' || !action) return { action, level: 'unknown', snowlumaOnly: false, status: CAPABILITY_STATUS.UNKNOWN, source: CAPABILITY_SOURCES.DEFAULT, version: this._ledger.version, evidence: null };
    const info = this.capabilityState(action);
    if (info.status === CAPABILITY_STATUS.UNKNOWN && this.passthroughUnknown && !ACTION_CAPABILITY_TABLE[action]) {
      return { ...info, status: CAPABILITY_STATUS.SUPPORTED, source: CAPABILITY_SOURCES.DECLARED, evidence: { kind: 'passthrough-unknown', action } };
    }
    return info;
  }

  /** 该 action 当前是否 supported（unknown / unsupported 都是 false）。 */
  supports(action) {
    if (typeof action !== 'string' || !action) return false;
    return this.supportStatus(action).status === CAPABILITY_STATUS.SUPPORTED;
  }

  /** 能力明细：{action, level, snowlumaOnly, supported, status, source}。 */
  capabilityInfo(action) {
    const st = this.supportStatus(action);
    return {
      action,
      level: st.level,
      snowlumaOnly: st.snowlumaOnly === true,
      supported: st.status === CAPABILITY_STATUS.SUPPORTED,
      status: st.status,
      source: st.source
    };
  }

  /** 完整能力矩阵（供状态页 / 诊断使用）。 */
  getCapabilityMatrix() {
    this._syncCapabilityDeclaration();
    const names = new Set([...Object.keys(ACTION_CAPABILITY_TABLE), ...this._extraActions, ...(this._supportedActions ? this._supportedActions : [])]);
    for (const it of this.capabilitiesReport().actions) names.add(it.action);
    return [...names].map((a) => this.capabilityInfo(a));
  }

  /**
   * 结构化能力报告：{ backend:{kind,version}, generation, updatedAt, summary, actions:[{action,level,snowlumaOnly,status,source,version,evidence}] }。
   * W1 起追加：contractVersion、generatedAt(ISO)、backendId、backendVersion、buildId、protocol、accountId、probedAt、expiresAt、warnings。
   * meta（可选）透传：{ accountId, backendId, backendVersion, buildId, protocol, probedAt, expiresAt, warnings, generatedAt, now }。
   */
  capabilitiesReport(meta = {}) {
    this._syncCapabilityDeclaration();
    const extra = [...this._extraActions, ...(this._supportedActions ? [...this._supportedActions] : [])];
    return this._ledger.report(extra, meta);
  }

  /** 声明本后端支持某个 SnowLuma 专有 / 扩展 action（显式声明，立即生效）。 */
  declareAction(action) {
    if (typeof action !== 'string' || !action) return;
    this._extraActions.add(action);
    if (this._supportedActions) this._supportedActions.add(action);
    this._syncCapabilityDeclaration();
  }

  /** 更换后端版本 = 缓存键变化：递增 generation 并让所有探测 / 观测证据失效（声明保留）。 */
  setCapabilityVersion(version) {
    const v = version === undefined || version === null || version === '' ? '0.0.0' : String(version);
    this.version = v;
    return this._ledger.setVersion(v);
  }

  /** 手动让能力证据失效（连接实例变化 / 停启 / 心跳超时等调用；声明保留，generation 递增）。 */
  invalidateCapabilities(reason = 'manual') {
    this._ledger.invalidate(reason);
  }

  /**
   * 把一次真实请求的结果记入账本。分类规则在 CapabilityLedger.recordOutcome。
   * version：get_version_info 成功且回报了 app_version 时用回报版本，否则用当前后端版本。
   */
  _recordCapabilityOutcome(action, result, source = 'observed') {
    let version;
    if (action === 'get_version_info' && result && result.ok === true && result.data && typeof result.data === 'object') {
      const av = result.data.app_version ?? result.data.version;
      if (av !== undefined && av !== null && String(av).trim() !== '') version = String(av);
    }
    try { return this._ledger.recordOutcome(action, result, { source, version }); } catch { return null; }
  }

  /** 子类可覆盖：返回 null 表示可以探测；返回失败对象表示拒绝（未启动 / 未配置地址）。 */
  _probePrecondition() { return null; }

  /**
   * 显式刷新能力：只探测只读 action（默认 PROBE_SAFE_ACTIONS = get_login_info / get_status / get_version_info）。
   *   - 写操作 / 非只读 action 一律拒绝探测 → { ok:false, code:QQ_RUNTIME_INVALID_ARGUMENT, error, hint }
   *   - 并发调用合并：同一 generation 内只跑一轮探测，返回同一个 Promise
   *   - 失效正确：探测发起时记 generation，返回时若 generation 已变 → 结果丢弃（stale:true），只返回当前报告
   *   - 超时 / 断线 / 未知 → 保持或降级为 unknown；只有明确不支持才 unsupported
   */
  async refreshCapabilities(options = {}) {
    const o = options && typeof options === 'object' ? options : {};
    let requested;
    if (o.actions === undefined) requested = [...PROBE_SAFE_ACTIONS];
    else if (Array.isArray(o.actions)) requested = o.actions.filter((a) => typeof a === 'string' && a.trim());
    else return fail(QQ_RUNTIME_CODES.INVALID_ARGUMENT, 'refreshCapabilities() 的 actions 必须是 action 名称数组', '省略 actions 探测全部只读能力，或传入 get_login_info / get_status / get_version_info 的子集。');
    if (requested.length === 0) {
      return fail(QQ_RUNTIME_CODES.INVALID_ARGUMENT, 'refreshCapabilities() 没有可探测的只读 action', '省略 actions 探测全部只读能力（get_login_info / get_status / get_version_info），或传入其中至少一个。');
    }
    const unsafe = [...new Set(requested)].filter((a) => !isProbeSafeAction(a));
    if (unsafe.length > 0) {
      return fail(QQ_RUNTIME_CODES.INVALID_ARGUMENT, `拒绝自动探测非只读 action：${unsafe.join(', ')}`, `只有 ${PROBE_SAFE_ACTIONS.join(' / ')} 允许被自动探测；写操作（发送 / 点赞 / 群管 / QZone 等）永不自动探测，必须由后端显式声明支持（assumeCore / assumeCommon / extraActions / supportedActions / declareAction）后才能调用；unknown 的能力不会被 allowUnknown 放行。`, { actions: unsafe });
    }
    let pre = null;
    try { pre = this._probePrecondition(); } catch (err) { pre = normalizeError(err, QQ_RUNTIME_CODES.REQUEST_FAILED); }
    if (pre && pre.ok === false) return pre;

    const gen = this._ledger.generation;
    if (this._probeInFlight && this._probeInFlight.gen === gen) return this._probeInFlight.promise;
    const timeoutMs = Number(o.timeoutMs) > 0 ? Number(o.timeoutMs) : Math.min(Number(this.timeoutMs) > 0 ? Number(this.timeoutMs) : DEFAULT_REQUEST_TIMEOUT_MS, 5000);
    const targets = [...new Set(requested)];
    const record = { gen, promise: null };
    record.promise = (async () => {
      const results = [];
      for (const action of targets) {
        let r;
        try { r = await this.request(action, {}, { timeoutMs, __probe: true }); } catch (err) { r = normalizeError(err, QQ_RUNTIME_CODES.REQUEST_FAILED); }
        if (!r || typeof r !== 'object') r = fail(QQ_RUNTIME_CODES.INVALID_RESPONSE, `探测 action「${action}」失败：后端没有返回结构化结果`, '请检查后端适配器的 request() 实现。');
        if (gen === this._ledger.generation) this._recordCapabilityOutcome(action, r, 'probe');
        results.push({ action, ok: r.ok === true, code: r.code ?? null, error: r.ok === true ? null : (r.error ?? null), hint: r.ok === true ? null : (r.hint ?? null), retcode: r.retcode ?? null, status: this._ledger.statusOf(action).status });
      }
      if (gen !== this._ledger.generation) {
        return { ok: true, stale: true, reason: this._ledger.invalidationReason, data: this.capabilitiesReport(), probed: [], results: [] };
      }
      return { ok: true, stale: false, data: this.capabilitiesReport(), probed: results.filter((x) => x.ok).map((x) => x.action), results };
    })().catch((err) => normalizeError(err, QQ_RUNTIME_CODES.REQUEST_FAILED)).finally(() => {
      if (this._probeInFlight === record) this._probeInFlight = null;
    });
    this._probeInFlight = record;
    return record.promise;
  }

  /* ---- 事件发射器 ---- */
  on(event, handler) {
    if (typeof handler !== 'function') throw new TypeError('handler must be a function');
    let set = this._listeners.get(event);
    if (!set) { set = new Set(); this._listeners.set(event, set); }
    set.add(handler);
    return () => this.off(event, handler);
  }

  off(event, handler) {
    const set = this._listeners.get(event);
    if (!set) return false;
    if (handler === undefined) { this._listeners.delete(event); return true; }
    const removed = set.delete(handler);
    if (set.size === 0) this._listeners.delete(event);
    return removed;
  }

  once(event, handler) {
    const wrapped = (...args) => { this.off(event, wrapped); handler(...args); };
    return this.on(event, wrapped);
  }

  emit(event, ...args) {
    const set = this._listeners.get(event);
    if (!set) return 0;
    let n = 0;
    for (const handler of [...set]) {
      n += 1;
      try { handler(...args); } catch (err) {
        // 订阅者异常不能打断运行时事件流；把错误事件交给关心的人。
        if (event !== 'listener_error') {
          try { this.emit('listener_error', { event, error: err?.message ?? String(err) }); } catch { /* ignore */ }
        }
      }
    }
    return n;
  }

  listenerCount(event) {
    return this._listeners.get(event)?.size ?? 0;
  }

  /* ---- 子类需要覆盖的生命周期 / 请求接口 ---- */

  async start() {
    return fail(QQ_RUNTIME_CODES.UNSUPPORTED_CAPABILITY, `后端 ${this.kind} 未实现 start()`, '该后端不支持生命周期控制，请直接调用 request()。');
  }

  async stop() {
    return okResult(this.getState ? this.getState() : { kind: this.kind });
  }

  async restart(options) {
    await this.stop();
    return this.start(options);
  }

  async request() {
    return fail(QQ_RUNTIME_CODES.UNSUPPORTED_CAPABILITY, `后端 ${this.kind} 未实现 request()`, '请使用实现了 request() 的后端适配器。');
  }

  async loginInfo() {
    return this.request('get_login_info', {});
  }

  /** 同步状态快照（不含任何 token）。 */
  getState() {
    return {
      kind: this.kind,
      version: this.version,
      connected: false,
      wsConnected: false,
      loggedIn: false,
      selfId: null,
      nickname: null,
      online: null,
      receiveHealthy: null,
      lastError: null,
      downReason: null
    };
  }

  /** 异步健康检查。子类可覆盖。 */
  async health() {
    const st = this.getState();
    const healthy = st.connected === true && st.loggedIn === true && st.online !== false;
    if (healthy) return { ok: true, healthy: true, ...st };
    const code = st.connected ? QQ_RUNTIME_CODES.LOGIN_REQUIRED : QQ_RUNTIME_CODES.BACKEND_DISCONNECTED;
    return { ...fail(code, undefined, undefined), healthy: false, ...st };
  }
}
