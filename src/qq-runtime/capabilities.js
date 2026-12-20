// QQ 运行时 —— 能力目录（CORE / COMMON / SNOWLUMA）+ 三态能力账本（supported / unknown / unsupported）。
//
// W1-01 起：目录常量 / 动作元数据 / 报告契约的单一事实源迁到 ./contract.js（零依赖、可单测）；
// 本文件保留旧导出名（全部从 contract.js 再导出，值与旧版相同）+ CapabilityLedger 状态机实现。
// 旧调用方（adapter.js、core.js、测试）的 import 不需要改。
//
// 设计要点（docs/plans/self-hosted-qq-protocol.md / docs/reviews/qq-backend-contract.md）：
//   - 能力分三级：OneBot v11 核心（协议端必须具备）/ 常见扩展（多数实现）/ SnowLuma 专有扩展（别家不可假设）。
//   - 「声明」与「证据」分开：
//       * 声明（declared / disabled）：调用方或后端显式告诉运行时的契约，属于支持的来源之一；
//       * 证据（probe / observed / negative）：来自真实请求的结果。
//     status 解析优先级：disabled → 明确不支持（negative）→ 声明 → 正向证据 → unknown。
//   - 只有无副作用的只读 action（PROBE_SAFE_ACTIONS）允许被自动探测 / refreshCapabilities() 探测。
//     写操作（发送 / 点赞 / 群管 / QZone ...）永远不会被自动探测，只能由用户显式调用并传
//     { allowUnknown: true } 执行一次；只有明确成功才记 observed supported。
//   - 失败分类：只有后端明确回答「不支持」（QQ_RUNTIME_UNSUPPORTED_CAPABILITY）才算 unsupported；
//     超时 / 断线 / 鉴权失败 / 畸形回包 / 限流 / 其它错误一律视为「不确定」，
//     若此前只有 probe/observed 证据 → 降级为 unknown（绝不把不确定当成 supported）。
//   - 缓存失效：ledger.generation 每次 invalidate() / setVersion() 递增；证据带 version。
//     探测在发起时记下 generation，返回时 generation 变了就丢弃结果（并发探测合并 + 失效正确）。
//
// 策略约定（W1，与 core.js / w1-core-health 对齐）：
//   - 能力为 unknown 时默认拒绝执行；只有只读探针（PROBE_SAFE_ACTIONS）可用 { probe: true }；
//   - 写操作一律不允许 allowUnknown（即使调用方传了也会被 core 拒绝，UNSUPPORTED_CAPABILITY）；
//   - 只有 GET_ 开头的只读动作才可能出现在 PROBE_SAFE_ACTIONS；账本本身只记录、不执行策略。

import {
  CAPABILITY_LEVELS,
  CAPABILITY_STATUS,
  CAPABILITY_SOURCES,
  PROBE_SAFE_ACTIONS,
  isProbeSafeAction,
  ONE_BOT_CORE_ACTIONS,
  ONE_BOT_COMMON_ACTIONS,
  SNOWLUMA_EXTENSION_ACTIONS,
  ACTION_CAPABILITY_TABLE,
  capabilityLevelOf,
  isConclusiveUnsupported,
  withCapabilityReportMeta,
  ACTION_METADATA,
  actionMetadata,
  capabilitySnapshotFromReport
} from './contract.js';

export {
  CAPABILITY_LEVELS,
  CAPABILITY_STATUS,
  CAPABILITY_SOURCES,
  PROBE_SAFE_ACTIONS,
  isProbeSafeAction,
  ONE_BOT_CORE_ACTIONS,
  ONE_BOT_COMMON_ACTIONS,
  SNOWLUMA_EXTENSION_ACTIONS,
  ACTION_CAPABILITY_TABLE,
  capabilityLevelOf,
  isConclusiveUnsupported,
  // W1 新增：动作风险元数据 / 能力快照 / 报告标注（旧调用方可继续只用上面的旧名）
  QQ_CONTRACT_VERSION,
  ACTION_RISK_LEVELS,
  ACTION_METADATA,
  actionMetadata,
  riskLevelOf,
  isReadOnlyAction,
  CAPABILITY_SUPPORTS,
  CAPABILITY_SNAPSHOT_SOURCES,
  capabilityAction,
  capabilitySnapshot,
  capabilitySnapshotFromReport,
  withCapabilityReportMeta
} from './contract.js';

function setEquals(a, b) {
  if (a.size !== b.size) return false;
  for (const v of a) if (!b.has(v)) return false;
  return true;
}

/**
 * 三态能力账本。BackendAdapter 持有一个；也可以单独用于诊断 / 测试。
 */
export class CapabilityLedger {
  constructor({ kind = 'base', version = '0.0.0' } = {}) {
    this.kind = kind || 'base';
    this._version = version === undefined || version === null || version === '' ? '0.0.0' : String(version);
    this._declared = new Set();
    this._disabled = new Set();
    this._evidence = new Map(); // action → { status:'supported'|'unsupported', source, version, at, evidence }
    this.generation = 0;
    this.declarationRevision = 0;
    this.invalidations = 0;
    this.invalidatedAt = null;
    this.invalidationReason = null;
    this.updatedAt = Date.now();
  }

  get version() { return this._version; }

  /** 版本变化 = 缓存键变化：递增 generation 并清空所有探测 / 观测证据（声明保留）。 */
  setVersion(version) {
    const v = version === undefined || version === null || version === '' ? '0.0.0' : String(version);
    if (v === this._version) return false;
    this._version = v;
    this.invalidate('version-change');
    return true;
  }

  /** 替换声明集合（declared = 显式声明支持；disabled = 显式禁用 / 明确不支持）。 */
  setDeclared(actions, disabled = []) {
    const nextDeclared = new Set();
    for (const a of actions || []) if (typeof a === 'string' && a) nextDeclared.add(a);
    const nextDisabled = new Set();
    for (const a of disabled || []) if (typeof a === 'string' && a) nextDisabled.add(a);
    if (setEquals(nextDeclared, this._declared) && setEquals(nextDisabled, this._disabled)) return false;
    // 新声明 / 新禁用都会让对应 action 的旧证据失效（声明与证据冲突时以最新状态为准）。
    for (const a of nextDisabled) this._evidence.delete(a);
    for (const a of nextDeclared) if (!this._declared.has(a)) this._evidence.delete(a);
    this._declared = nextDeclared;
    this._disabled = nextDisabled;
    this.declarationRevision += 1;
    this.updatedAt = Date.now();
    return true;
  }

  /**
   * 连接实例变化 / 停启 / 心跳超时 / 版本变化时调用：清空全部 probe/observed/negative 证据并递增 generation。
   * 显式声明保留（它是契约，不依赖某一次连接）。
   */
  invalidate(reason = 'manual') {
    this.generation += 1;
    this.invalidations += 1;
    this.invalidatedAt = Date.now();
    this.invalidationReason = String(reason || 'manual');
    this._evidence.clear();
    this.updatedAt = Date.now();
  }

  /**
   * 记录一次真实请求结果。返回解析后的状态。
   * @param {string} action
   * @param {{ok:boolean, code?:string, data?:any, retcode?:number, httpStatus?:number, error?:string}} result
   * @param {{source?:'probe'|'observed', at?:number, version?:string}} [opts]
   */
  recordOutcome(action, result, opts = {}) {
    if (typeof action !== 'string' || !action) return null;
    if (this._disabled.has(action)) return CAPABILITY_STATUS.UNSUPPORTED;
    const at = Number.isFinite(opts.at) ? opts.at : Date.now();
    const source = opts.source === 'probe' ? CAPABILITY_SOURCES.PROBE : CAPABILITY_SOURCES.OBSERVED;
    if (result && result.ok === true) {
      if (this._declared.has(action)) { this.updatedAt = at; return CAPABILITY_STATUS.SUPPORTED; }
      const version = opts.version !== undefined && opts.version !== null && opts.version !== '' ? String(opts.version) : this._version;
      this._evidence.set(action, {
        status: CAPABILITY_STATUS.SUPPORTED,
        source,
        version,
        at,
        evidence: Object.freeze({ kind: source === CAPABILITY_SOURCES.PROBE ? 'probe-ok' : 'request-ok', action, at, retcode: result.retcode ?? 0, httpStatus: result.httpStatus ?? null })
      });
      this.updatedAt = at;
      return CAPABILITY_STATUS.SUPPORTED;
    }
    const code = result && typeof result === 'object' ? result.code : undefined;
    if (isConclusiveUnsupported(code)) {
      // 后端明确回答「不支持」：强证据，可以覆盖之前的声明 / 正向证据。
      const version = opts.version !== undefined && opts.version !== null && opts.version !== '' ? String(opts.version) : this._version;
      this._evidence.set(action, {
        status: CAPABILITY_STATUS.UNSUPPORTED,
        source: CAPABILITY_SOURCES.NEGATIVE,
        version,
        at,
        evidence: Object.freeze({ kind: 'backend-rejected', action, at, code, retcode: result.retcode ?? null, httpStatus: result.httpStatus ?? null, error: result.error ?? null })
      });
      this.updatedAt = at;
      return CAPABILITY_STATUS.UNSUPPORTED;
    }
    // 不确定（超时 / 断线 / 鉴权 / 限流 / 畸形回包 / 其它错误）：
    //   - 只有 probe/observed 证据的 → 降级为 unknown（删掉正向证据）；
    //   - 已有明确 negative 证据的 → 保留 unsupported（一次超时不推翻「不支持」）；
    //   - 声明 → 保留（声明是契约，不是探测缓存）。
    const prev = this._evidence.get(action);
    if (prev && prev.status === CAPABILITY_STATUS.SUPPORTED && !this._declared.has(action)) {
      this._evidence.delete(action);
      this.updatedAt = at;
      return CAPABILITY_STATUS.UNKNOWN;
    }
    return this.statusOf(action).status;
  }

  /** 三态解析：{ status, source, version, evidence }。 */
  statusOf(action) {
    if (this._disabled.has(action)) {
      return { status: CAPABILITY_STATUS.UNSUPPORTED, source: CAPABILITY_SOURCES.DISABLED, version: this._version, evidence: { kind: 'declared-unsupported', action } };
    }
    const ev = this._evidence.get(action);
    if (ev && ev.status === CAPABILITY_STATUS.UNSUPPORTED) {
      return { status: CAPABILITY_STATUS.UNSUPPORTED, source: CAPABILITY_SOURCES.NEGATIVE, version: ev.version, evidence: ev.evidence };
    }
    if (this._declared.has(action)) {
      return { status: CAPABILITY_STATUS.SUPPORTED, source: CAPABILITY_SOURCES.DECLARED, version: this._version, evidence: { kind: 'declared-supported', action } };
    }
    if (ev && ev.status === CAPABILITY_STATUS.SUPPORTED) {
      return { status: CAPABILITY_STATUS.SUPPORTED, source: ev.source, version: ev.version, evidence: ev.evidence };
    }
    return { status: CAPABILITY_STATUS.UNKNOWN, source: CAPABILITY_SOURCES.DEFAULT, version: this._version, evidence: null };
  }

  isDisabled(action) { return this._disabled.has(action); }
  isDeclared(action) { return this._declared.has(action); }

  /** 当前已知 supported 的 action（声明 + 正向证据），有序去重。这就是旧 capabilities getter 的来源。 */
  supportedActions() {
    const out = [];
    for (const a of this._declared) {
      if (this.statusOf(a).status === CAPABILITY_STATUS.SUPPORTED && !out.includes(a)) out.push(a);
    }
    for (const a of this._evidence.keys()) {
      if (this.statusOf(a).status === CAPABILITY_STATUS.SUPPORTED && !out.includes(a)) out.push(a);
    }
    return out;
  }

  /** 单项明细：{ action, level, snowlumaOnly, status, source, version, evidence }。 */
  describe(action) {
    const meta = ACTION_CAPABILITY_TABLE[action];
    const s = this.statusOf(action);
    return {
      action,
      level: meta?.level ?? 'unknown',
      snowlumaOnly: meta?.snowlumaOnly === true,
      status: s.status,
      source: s.source,
      version: s.version,
      evidence: s.evidence ?? null
    };
  }

  /**
   * 完整结构化报告（不 throw）。
   * W1 新增：第二参 meta（可选）透传契约标注——accountId / backendId / backendVersion /
   * buildId / protocol / probedAt / expiresAt / warnings / generatedAt / now。
   * 报告在旧字段（backend/generation/updatedAt(ms)/summary/actions…）之上追加：
   * contractVersion、generatedAt(ISO)、backendId、backendVersion、buildId、protocol、
   * accountId、probedAt、expiresAt、warnings。旧字段名与值不变。
   */
  report(extraNames = [], meta = {}) {
    const names = new Set([...Object.keys(ACTION_CAPABILITY_TABLE), ...this._declared, ...this._evidence.keys()]);
    for (const a of extraNames || []) if (typeof a === 'string' && a) names.add(a);
    const actions = [...names].map((a) => this.describe(a));
    const summary = { supported: 0, unknown: 0, unsupported: 0, total: actions.length };
    for (const it of actions) summary[it.status] = (summary[it.status] || 0) + 1;
    return withCapabilityReportMeta({
      backend: { kind: this.kind, version: this._version },
      generation: this.generation,
      declarationRevision: this.declarationRevision,
      updatedAt: this.updatedAt,
      invalidatedAt: this.invalidatedAt,
      invalidationReason: this.invalidationReason,
      summary,
      actions
    }, meta);
  }
}

export default {
  CapabilityLedger,
  CAPABILITY_LEVELS,
  CAPABILITY_STATUS,
  CAPABILITY_SOURCES,
  PROBE_SAFE_ACTIONS,
  isProbeSafeAction,
  capabilityLevelOf,
  ACTION_METADATA,
  actionMetadata,
  capabilitySnapshotFromReport,
  withCapabilityReportMeta
};
