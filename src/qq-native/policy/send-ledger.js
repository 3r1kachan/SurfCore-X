/**
 * Native QQ 写账本（最小但真实的状态机，离线、无网络、可注入时钟 / 持久化 / 故障）。
 *
 * 状态流转（R07 / W1-09 判据）：
 *
 *   prepare()  ──▶  phase=prepared            已记账，但还没有获得派发许可
 *        │
 *        ├─ commitDispatch() 持久化成功 ──▶ phase=dispatch-committed（「可能已派发」）
 *        │        │  dispatch 返回明确成功 ──▶ settle(confirmed)          ──▶ 可重复查询，不二次派发
 *        │        │  未过边界/明确拒绝      ──▶ settle(failed-before-effect) ──▶ 可用新 operationId 重试
 *        │        └─ 超时/断连/无明确回执   ──▶ settle(unknown)             ──▶ 阻断同账号新写，永不自动重放
 *        └─ commitDispatch() 持久化失败 / 派发前失败 ──▶ settle(failed-before-effect)（fail-closed：绝不 dispatch）
 *
 * 不变量：
 *   1. 只有 commitDispatch() 返回 ok 的调用方才允许调用 dispatch()；
 *   2. 已结算（phase=settled）的记录不可被再次 settle，也不可被迟到回执静默覆盖；
 *   3. outcome=unknown 的记录永远不能再触发 dispatch；只能由用户核对后调用 resolveUnknown()
 *      解除对同账号新写的阻断；真正的重发必须使用新的 operationId + resendOf + userConfirmed:true；
 *   4. 同一 (accountId, operationId) 只会派发一次；重复请求只返回账本里的既有结果；
 *   5. 同一 operationId 对应不同的 action 或规范化载荷指纹 → 拒绝（不派发）；
 *   6. 只要账号存在未决写（派发中 / 未处理的 unknown），prepare() 就拒绝该账号新的写操作。
 *
 * 本模块不做 I/O：持久化通过构造参数 persist(snapshot) 注入（抛错 = 写失败），
 * 实际文件/数据库适配器由 W1 worker 层接线；dispatch 也由调用方注入。
 */

import { createHash } from 'node:crypto';
import {
  POLICY_CODES as CODES,
  WRITE_OUTCOMES as OUT,
  TERMINAL_OUTCOMES,
  UNKNOWN_HINT,
  FAILED_BEFORE_EFFECT_HINT,
  failResult,
  sideEffectForOutcome,
  classifyDispatchResult,
  classifyDispatchError,
} from './outcome.js';

export const LEDGER_VERSION = 1;

export const LEDGER_PHASES = Object.freeze({
  PREPARED: 'prepared',
  DISPATCH_COMMITTED: 'dispatch-committed',
  SETTLED: 'settled',
});

const PHASE_VALUES = Object.freeze(Object.values(LEDGER_PHASES));
const HISTORY_USER_RESOLVED = 'user-resolved';

function asId(value) {
  if (typeof value === 'string') {
    const t = value.trim();
    return t ? t : null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

function errText(err) {
  if (err && typeof err.message === 'string' && err.message.trim()) return err.message.trim();
  return String(err);
}

function cloneJson(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function recordKey(accountId, operationId) {
  return `${accountId}\u0000${operationId}`;
}

/** 严格规范化成可稳定序列化的 JSON（键排序、拒绝函数/undefined/NaN/循环/非普通对象）。 */
function canonicalJson(value, seen = new Set(), depth = 0) {
  if (value === null) return null;
  const t = typeof value;
  if (t === 'string' || t === 'boolean') return value;
  if (t === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('不支持 NaN / Infinity');
    return Object.is(value, -0) ? 0 : value;
  }
  if (t !== 'object') throw new TypeError(`不支持 ${t} 类型`);
  if (depth > 32) throw new TypeError('嵌套超过 32 层');
  if (seen.has(value)) throw new TypeError('存在循环引用');
  if (Array.isArray(value)) {
    seen.add(value);
    try {
      return value.map((item, index) => {
        if (item === undefined) throw new TypeError(`数组下标 ${index} 为 undefined`);
        return canonicalJson(item, seen, depth + 1);
      });
    } finally {
      seen.delete(value);
    }
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) throw new TypeError('只接受普通对象 / 数组 / 字符串 / 数字 / 布尔 / null');
  seen.add(value);
  try {
    const out = {};
    for (const key of Object.keys(value).sort()) {
      if (value[key] === undefined) throw new TypeError(`属性 ${key} 的值为 undefined`);
      out[key] = canonicalJson(value[key], seen, depth + 1);
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

function payloadFingerprint(action, canonicalPayload) {
  const canonical = JSON.stringify({ v: 1, action, payload: canonicalPayload });
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

/**
 * 把账本记录投影成对外结果。
 * - outcome 已结算：confirmed → ok:true；failed-before-effect / unknown → ok:false 且 code/error/hint 非空；
 * - 尚未结算：prepared → OPERATION_IN_PROGRESS（blocked）；dispatch-committed 无回执 → 视作 unknown（pending）。
 */
export function recordToResult(record) {
  if (!record || typeof record !== 'object') {
    return failResult(CODES.LEDGER_NOT_FOUND, '没有可用的写账本记录', '请先调用 prepare() 记录写操作。');
  }
  const base = {
    accountId: record.accountId,
    operationId: record.operationId,
    action: record.action,
    fromLedger: true,
  };
  const at = record.settledAt ?? record.updatedAt ?? null;

  if (record.outcome === null || record.outcome === undefined) {
    if (record.phase === LEDGER_PHASES.PREPARED) {
      return failResult(
        CODES.OPERATION_IN_PROGRESS,
        `写操作「${record.action}」处于 prepared，尚未记录「可能已派发」`,
        '该 operationId 正在处理，或进程在派发前中断；请调用 recover() 把 prepared 记为 failed-before-effect 后，再用新的 operationId 重试。',
        { ...base, phase: record.phase, blocked: true, retryable: false },
      );
    }
    return failResult(
      CODES.RESULT_UNKNOWN,
      `写操作「${record.action}」已记录「可能已派发」但还没有回执（phase=${record.phase}）`,
      UNKNOWN_HINT,
      {
        ...base,
        outcome: OUT.UNKNOWN,
        phase: record.phase,
        retryable: false,
        sideEffect: sideEffectForOutcome(OUT.UNKNOWN),
        pending: true,
      },
    );
  }

  if (record.outcome === OUT.CONFIRMED) {
    const result = {
      ok: true,
      outcome: OUT.CONFIRMED,
      ...base,
      data: record.receipt ?? null,
      receipt: record.receipt ?? null,
      retryable: false,
      sideEffect: sideEffectForOutcome(OUT.CONFIRMED),
      at,
    };
    if (record.userResolved === true) {
      result.userResolved = true;
      result.resolution = record.resolution ?? null;
    }
    return result;
  }

  if (record.outcome === OUT.FAILED_BEFORE_EFFECT) {
    const extra = {
      ...base,
      outcome: OUT.FAILED_BEFORE_EFFECT,
      retryable: record.retryable === true,
      sideEffect: sideEffectForOutcome(OUT.FAILED_BEFORE_EFFECT),
      at,
    };
    if (Number.isFinite(record.retryAfterMs)) extra.retryAfterMs = record.retryAfterMs;
    if (record.userResolved === true) {
      extra.userResolved = true;
      extra.resolution = record.resolution ?? null;
    }
    if (record.recovered === true) extra.recovered = true;
    return failResult(
      record.code || CODES.POLICY_BLOCKED,
      record.error || `写操作「${record.action}」在派发前失败，未生效`,
      record.hint || FAILED_BEFORE_EFFECT_HINT,
      extra,
    );
  }

  if (record.outcome === OUT.UNKNOWN) {
    return failResult(
      record.code || CODES.RESULT_UNKNOWN,
      record.error || `写操作「${record.action}」结果未知（可能已派发）`,
      record.hint || UNKNOWN_HINT,
      {
        ...base,
        outcome: OUT.UNKNOWN,
        retryable: false,
        sideEffect: sideEffectForOutcome(OUT.UNKNOWN),
        at,
        pending: record.userResolved !== true,
        userResolved: record.userResolved === true,
        ...(record.recovered === true ? { recovered: true } : {}),
      },
    );
  }

  return failResult(
    CODES.INVALID_RESPONSE,
    `写账本记录「${record.operationId}」的 outcome 非法：${String(record.outcome)}`,
    '账本快照可能损坏；请停止写操作并检查账本存储。',
    { ...base },
  );
}

/** 内存写账本。默认不持久化；传入 persist(snapshot) 或使用 createSendLedger({store}) 即可注入持久化。 */
export class SendLedger {
  constructor(options = {}) {
    const opts = options && typeof options === 'object' ? options : {};
    this._now = typeof opts.now === 'function' ? opts.now : Date.now;
    this._persistFn = typeof opts.persist === 'function' ? opts.persist : null;
    this._records = new Map();
    if (opts.snapshot) this.restore(opts.snapshot);
  }

  _nowMs() {
    return this._now();
  }

  _tryPersist() {
    if (!this._persistFn) return { persisted: true };
    try {
      this._persistFn(this.snapshot());
      return { persisted: true };
    } catch (err) {
      return { persisted: false, persistError: errText(err) };
    }
  }

  snapshot() {
    return {
      version: LEDGER_VERSION,
      savedAt: this._nowMs(),
      records: [...this._records.values()].map((record) => cloneJson(record)),
    };
  }

  restore(snapshot) {
    if (!snapshot || typeof snapshot !== 'object' || snapshot.version !== LEDGER_VERSION || !Array.isArray(snapshot.records)) {
      return failResult(
        CODES.INVALID_PARAMS,
        `写账本快照格式不合法（需要 version=${LEDGER_VERSION} 且 records 为数组）`,
        '请传入 SendLedger.snapshot() 产生的快照；不要恢复损坏的账本。',
      );
    }
    const next = new Map();
    for (const raw of snapshot.records) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return failResult(CODES.INVALID_PARAMS, '写账本快照里有非对象记录', '请检查账本存储是否损坏；拒绝恢复该快照。');
      }
      const accountId = asId(raw.accountId);
      const operationId = asId(raw.operationId);
      if (!accountId || !operationId) {
        return failResult(CODES.INVALID_PARAMS, '写账本快照里有缺失 accountId / operationId 的记录', '请检查账本存储是否损坏；拒绝恢复该快照。');
      }
      if (!PHASE_VALUES.includes(raw.phase)) {
        return failResult(CODES.INVALID_PARAMS, `写账本快照记录「${operationId}」的 phase 非法：${String(raw.phase)}`, '请检查账本存储是否损坏；拒绝恢复该快照。');
      }
      if (raw.outcome !== null && !TERMINAL_OUTCOMES.includes(raw.outcome)) {
        return failResult(CODES.INVALID_PARAMS, `写账本快照记录「${operationId}」的 outcome 非法：${String(raw.outcome)}`, '请检查账本存储是否损坏；拒绝恢复该快照。');
      }
      const key = recordKey(accountId, operationId);
      if (next.has(key)) {
        return failResult(CODES.INVALID_PARAMS, `写账本快照里有重复记录（账号 ${accountId} / operationId ${operationId}）`, '请检查账本存储是否损坏；拒绝恢复该快照。');
      }
      const rec = cloneJson(raw);
      rec.accountId = accountId;
      rec.operationId = operationId;
      if (!Array.isArray(rec.history)) rec.history = [];
      next.set(key, rec);
    }
    this._records = next;
    return { ok: true, restored: next.size };
  }

  get(accountId, operationId) {
    const a = asId(accountId);
    const o = asId(operationId);
    if (!a || !o) return null;
    const rec = this._records.get(recordKey(a, o));
    return rec ? cloneJson(rec) : null;
  }

  list(accountId = undefined) {
    const a = accountId === undefined || accountId === null ? null : asId(accountId);
    const out = [];
    for (const rec of this._records.values()) {
      if (a !== null && rec.accountId !== a) continue;
      out.push(cloneJson(rec));
    }
    return out;
  }

  /**
   * 未决写：outcome=null 且 phase ∈ {prepared, dispatch-committed}，或 outcome=unknown 且尚未被用户处理。
   * 不传 accountId 返回所有账号的未决写（审计/对账用）。
   */
  pendingWrites(accountId = undefined) {
    const a = accountId === undefined || accountId === null ? null : asId(accountId);
    const out = [];
    for (const rec of this._records.values()) {
      if (a !== null && rec.accountId !== a) continue;
      const inFlight =
        (rec.outcome === null || rec.outcome === undefined) &&
        (rec.phase === LEDGER_PHASES.PREPARED || rec.phase === LEDGER_PHASES.DISPATCH_COMMITTED);
      const unresolvedUnknown = rec.outcome === OUT.UNKNOWN && rec.userResolved !== true;
      if (inFlight || unresolvedUnknown) out.push(cloneJson(rec));
    }
    return out;
  }

  /** 明确检查 API：该账号当前能否发起新的写操作。 */
  assertAccountWritable(accountId) {
    const account = asId(accountId);
    if (!account) {
      return failResult(CODES.INVALID_PARAMS, 'assertAccountWritable() 缺少合法的 accountId', '请传入非空的 accountId。');
    }
    const pending = this.pendingWrites(account);
    if (pending.length === 0) return { ok: true, accountId: account, writable: true };
    const ids = pending.map((rec) => rec.operationId);
    return failResult(
      CODES.WRITE_BLOCKED,
      `账号 ${account} 有未决写操作（${ids.join('、')}），暂时不能发起新的写操作`,
      '请先在 QQ 客户端核对实际结果；派发中的操作等待其完成，unknown 记录由用户调用 resolveUnknown() 处理或 recover() 对账后再发起新写。',
      {
        blocked: true,
        accountId: account,
        pendingOperationIds: ids,
        pendingWrites: pending.map((rec) => ({
          operationId: rec.operationId,
          action: rec.action,
          phase: rec.phase,
          outcome: rec.outcome ?? null,
        })),
      },
    );
  }

  /**
   * 记录一次写操作的意图（prepared）。新操作在落盘前会检查：
   * 同账号未决写阻断、同 operationId 幂等/冲突、以及重发（resendOf）的用户确认要求。
   */
  prepare(input = {}) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return failResult(CODES.INVALID_PARAMS, 'prepare() 需要对象参数', '请传入 { accountId, operationId, action, payload }。');
    }
    const accountId = asId(input.accountId);
    if (!accountId) {
      return failResult(CODES.INVALID_PARAMS, 'prepare() 缺少合法的 accountId', '请传入非空的 accountId 字符串（例如 "10001"）。');
    }
    const operationId = asId(input.operationId);
    if (!operationId) {
      return failResult(CODES.INVALID_PARAMS, 'prepare() 缺少合法的 operationId', '请为每次写操作生成唯一的 operationId（非空字符串）；同一 operationId 不会二次派发。');
    }
    const action = typeof input.action === 'string' ? input.action.trim() : '';
    if (!action) {
      return failResult(CODES.INVALID_PARAMS, 'prepare() 缺少 action', '请传入写动作名（例如 send_private_msg / send_group_msg）。');
    }
    const rawPayload = input.payload === undefined ? null : input.payload;
    let canonicalPayload;
    try {
      canonicalPayload = canonicalJson(rawPayload);
    } catch (err) {
      return failResult(CODES.INVALID_PARAMS, `prepare() 的 payload 不可规范化：${errText(err)}`, 'payload 必须是 JSON 可序列化的普通对象 / 数组 / 字符串 / 数字 / 布尔 / null，且不含循环引用。');
    }
    const fingerprint = payloadFingerprint(action, canonicalPayload);
    const key = recordKey(accountId, operationId);

    // 1) 同 operationId 幂等：相同 action+载荷只返回既有记录（无论任何阶段都不再派发）。
    const existing = this._records.get(key);
    if (existing) {
      if (existing.action !== action || existing.payloadFingerprint !== fingerprint) {
        return failResult(
          CODES.OPERATION_CONFLICT,
          `operationId「${operationId}」已用于另一个不同的写操作（账号 ${accountId}，action=${existing.action}）`,
          '同一 operationId 只对应首次的 action 与载荷；请为新内容生成新的 operationId，旧记录原样保留。',
          {
            accountId,
            operationId,
            conflictWith: { action: existing.action, phase: existing.phase, outcome: existing.outcome ?? null },
          },
        );
      }
      return { ok: true, duplicate: true, record: cloneJson(existing) };
    }

    // 2) 重发（resendOf）：必须由用户显式确认、使用新 operationId、且原记录确实出现过 unknown。
    let resendOf = null;
    if (input.resendOf !== undefined && input.resendOf !== null) {
      const originalId = asId(input.resendOf);
      if (!originalId) {
        return failResult(CODES.INVALID_PARAMS, 'prepare() 的 resendOf 不是合法的 operationId', 'resendOf 应为原 unknown 操作的 operationId，或省略。', { accountId, operationId });
      }
      if (originalId === operationId) {
        return failResult(CODES.INVALID_PARAMS, '重发必须使用新的 operationId，不能复用原 operationId', '请生成新的 operationId，并携带 resendOf=原 operationId 与 userConfirmed:true。', { accountId, operationId, resendOf: originalId });
      }
      if (input.userConfirmed !== true) {
        return failResult(
          CODES.CONFIRM_REQUIRED,
          `重发结果未知的操作「${originalId}」需要用户显式确认`,
          '请先在 QQ 客户端核对是否已生效；由用户显式确认（userConfirmed:true）并使用新的 operationId 才可重发，避免重复发送。',
          { accountId, operationId, resendOf: originalId },
        );
      }
      const original = this._records.get(recordKey(accountId, originalId));
      if (!original) {
        return failResult(CODES.LEDGER_NOT_FOUND, `找不到 resendOf 指向的账本记录「${originalId}」（账号 ${accountId}）`, '重发只能关联同一账号下真实存在过的 unknown 操作；请检查 operationId 或直接发起新的写操作。', { accountId, operationId, resendOf: originalId });
      }
      if (!(original.outcome === OUT.UNKNOWN || original.wasUnknown === true)) {
        return failResult(
          CODES.INVALID_PARAMS,
          `resendOf 指向的操作「${originalId}」从未进入过 unknown（outcome=${original.outcome ?? '未结算'}）`,
          '只有结果未知的操作才需要用户确认后重发；其它情况请直接发起新的 operationId。',
          { accountId, operationId, resendOf: originalId },
        );
      }
      resendOf = originalId;
    }

    // 3) 未决写阻断（R07）：被自己这条已存在的记录之外的原因阻挡时，新写一律拒绝。
    const pending = this.pendingWrites(accountId);
    if (pending.length > 0) {
      const ids = pending.map((rec) => rec.operationId);
      return failResult(
        CODES.WRITE_BLOCKED,
        `账号 ${accountId} 有未决写操作（${ids.join('、')}），已阻止新的写操作`,
        '请先在 QQ 客户端核对实际结果，并调用 resolveUnknown() 处理未决项（可能已派发，不要自动重试）；或 recover() 对账后再用新的 operationId 显式重发。',
        {
          blocked: true,
          accountId,
          operationId,
          pendingOperationIds: ids,
          pendingWrites: pending.map((rec) => ({
            operationId: rec.operationId,
            action: rec.action,
            phase: rec.phase,
            outcome: rec.outcome ?? null,
          })),
        },
      );
    }

    // 4) 写 prepared（落盘失败则回滚内存，fail-closed：没有 prepared 就不可能有派发许可）。
    const now = this._nowMs();
    const record = {
      version: LEDGER_VERSION,
      accountId,
      operationId,
      action,
      payloadFingerprint: fingerprint,
      phase: LEDGER_PHASES.PREPARED,
      outcome: null,
      createdAt: now,
      updatedAt: now,
      dispatchCommittedAt: null,
      settledAt: null,
      history: [{ phase: LEDGER_PHASES.PREPARED, at: now }],
      attempts: 0,
      receipt: null,
      code: null,
      error: null,
      hint: null,
      retryable: null,
      retryAfterMs: null,
      wasUnknown: false,
      userResolved: false,
      resolution: null,
      resolvedAt: null,
      resendOf,
      resendConfirmed: resendOf ? true : null,
      recovered: false,
    };
    this._records.set(key, record);
    if (this._persistFn) {
      try {
        this._persistFn(this.snapshot());
      } catch (err) {
        this._records.delete(key);
        return failResult(
          CODES.LEDGER_PERSIST_FAILED,
          `写账本无法持久化 prepared 记录（操作「${operationId}」）：${errText(err)}`,
          '账本存储失败：本次既未写入记录也未派发；修复存储后可用同一 operationId 重试。',
          {
            accountId,
            operationId,
            outcome: OUT.FAILED_BEFORE_EFFECT,
            retryable: true,
            sideEffect: sideEffectForOutcome(OUT.FAILED_BEFORE_EFFECT),
          },
        );
      }
    }
    return { ok: true, duplicate: false, record: cloneJson(record) };
  }

  /**
   * 把 prepared 记录原子地推进到 dispatch-committed（「可能已派发」）。
   * 只有本方法返回 ok:true 后调用方才能调用 dispatch()；落盘失败会回滚到 prepared 并返回 notDispatched:true。
   */
  commitDispatch(input = {}) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return failResult(CODES.INVALID_PARAMS, 'commitDispatch() 需要对象参数', '请传入 { accountId, operationId }。');
    }
    const accountId = asId(input.accountId);
    const operationId = asId(input.operationId);
    if (!accountId || !operationId) {
      return failResult(CODES.INVALID_PARAMS, 'commitDispatch() 缺少合法的 accountId / operationId', '请传入非空的 accountId 与 operationId。');
    }
    const key = recordKey(accountId, operationId);
    const rec = this._records.get(key);
    if (!rec) {
      return failResult(CODES.LEDGER_NOT_FOUND, `写账本没有操作「${operationId}」（账号 ${accountId}）`, '请先调用 prepare() 记录写操作。', { accountId, operationId });
    }
    if (rec.phase !== LEDGER_PHASES.PREPARED || rec.outcome !== null) {
      return failResult(
        CODES.LEDGER_STATE,
        `操作「${operationId}」当前 phase=${rec.phase}${rec.outcome ? ` outcome=${rec.outcome}` : ''}，不能再次提交「可能已派发」`,
        '只有 prepared 记录能提交派发边界；已提交过的记录永不二次派发（崩溃后的遗留记录请用 recover() 对账）。',
        { accountId, operationId, phase: rec.phase, outcome: rec.outcome ?? null, retryable: false },
      );
    }
    const now = this._nowMs();
    const next = {
      ...cloneJson(rec),
      phase: LEDGER_PHASES.DISPATCH_COMMITTED,
      updatedAt: now,
      dispatchCommittedAt: now,
      attempts: (rec.attempts ?? 0) + 1,
      history: [...rec.history, { phase: LEDGER_PHASES.DISPATCH_COMMITTED, at: now }],
    };
    this._records.set(key, next);
    if (this._persistFn) {
      try {
        this._persistFn(this.snapshot());
      } catch (err) {
        this._records.set(key, rec);
        return failResult(
          CODES.LEDGER_PERSIST_FAILED,
          `写账本无法持久化「可能已派发」记录（操作「${operationId}」）：${errText(err)}`,
          '未写入派发许可，因此没有调用 dispatch；修复账本存储后用新的 operationId 重试。',
          {
            accountId,
            operationId,
            outcome: null,
            retryable: true,
            notDispatched: true,
            sideEffect: sideEffectForOutcome(OUT.FAILED_BEFORE_EFFECT),
          },
        );
      }
    }
    return { ok: true, record: cloneJson(next) };
  }

  /**
   * 写入回执（终态）。已结算记录不可覆盖；unknown 强制 retryable=false。
   * settle 的持久化失败不丢内存结算（fail-open），返回值带 persisted:false/persistError 供上层告警。
   */
  settle(input = {}) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return failResult(CODES.INVALID_PARAMS, 'settle() 需要对象参数', '请传入 { accountId, operationId, outcome, ... }。');
    }
    const accountId = asId(input.accountId);
    const operationId = asId(input.operationId);
    if (!accountId || !operationId) {
      return failResult(CODES.INVALID_PARAMS, 'settle() 缺少合法的 accountId / operationId', '请传入非空的 accountId 与 operationId。');
    }
    const key = recordKey(accountId, operationId);
    const rec = this._records.get(key);
    if (!rec) {
      return failResult(CODES.LEDGER_NOT_FOUND, `写账本没有操作「${operationId}」（账号 ${accountId}）`, '请先调用 prepare() 记录写操作。', { accountId, operationId });
    }
    if (rec.outcome !== null || rec.phase === LEDGER_PHASES.SETTLED) {
      return failResult(
        CODES.LEDGER_STATE,
        `写操作「${operationId}」已结算（outcome=${rec.outcome ?? 'null'}），禁止覆盖`,
        '账本终态不可改写；unknown 只能由用户调用 resolveUnknown() 显式处理，迟到的回执不得自动覆盖或触发重放。',
        { accountId, operationId, outcome: rec.outcome ?? null, phase: rec.phase },
      );
    }
    const outcome = input.outcome;
    if (!TERMINAL_OUTCOMES.includes(outcome)) {
      return failResult(CODES.INVALID_PARAMS, `settle() 的 outcome 非法：${String(outcome)}`, 'outcome 只能是 confirmed / failed-before-effect / unknown。', { accountId, operationId });
    }
    const now = this._nowMs();
    let code = typeof input.code === 'string' ? input.code : null;
    let error = typeof input.error === 'string' ? input.error : null;
    let hint = typeof input.hint === 'string' ? input.hint : null;
    let retryable = input.retryable === true;
    let retryAfterMs = null;

    if (outcome === OUT.UNKNOWN) {
      retryable = false;
      code = code || CODES.RESULT_UNKNOWN;
      error = error && error.trim() ? error : `写操作「${rec.action}」结果未知（可能已派发，但没有明确回执）`;
      hint = hint && hint.trim() ? hint : UNKNOWN_HINT;
    } else if (outcome === OUT.FAILED_BEFORE_EFFECT) {
      code = code || CODES.POLICY_BLOCKED;
      error = error && error.trim() ? error : `写操作「${rec.action}」在派发前失败，未生效`;
      hint = hint && hint.trim() ? hint : FAILED_BEFORE_EFFECT_HINT;
      retryAfterMs = Number.isFinite(input.retryAfterMs) && input.retryAfterMs > 0 ? Math.ceil(input.retryAfterMs) : null;
    } else {
      retryable = false;
      code = null;
      error = null;
      hint = null;
    }

    const receipt = outcome === OUT.CONFIRMED ? (input.receipt ?? null) : null;
    const next = {
      ...rec,
      phase: LEDGER_PHASES.SETTLED,
      outcome,
      code,
      error,
      hint,
      retryable,
      receipt,
      retryAfterMs,
      wasUnknown: rec.wasUnknown === true || outcome === OUT.UNKNOWN,
      settledAt: now,
      updatedAt: now,
      history: [...rec.history, { phase: LEDGER_PHASES.SETTLED, outcome, at: now }],
    };
    this._records.set(key, next);
    const pr = this._tryPersist();
    return {
      ok: true,
      record: cloneJson(next),
      persisted: pr.persisted,
      ...(pr.persistError ? { persistError: pr.persistError } : {}),
    };
  }

  /**
   * 用户显式处理 unknown（唯一解除阻断的入口；resolvedBy 必须为 'user'）。
   * - resolution='confirmed'（核对后确认已发送）→ outcome=confirmed, userResolved=true（不伪造 receipt）；
   * - resolution='not-sent'（核对后确认未生效）→ outcome=failed-before-effect, retryable=true, resolution='not-sent'。
   * 此方法只改账本结果，不会调用 dispatch；真正重发必须由用户发起新的 operationId + resendOf + userConfirmed:true。
   */
  resolveUnknown(input = {}) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return failResult(CODES.INVALID_PARAMS, 'resolveUnknown() 需要对象参数', '请传入 { accountId, operationId, resolution: "confirmed" | "not-sent", resolvedBy: "user" }。');
    }
    const accountId = asId(input.accountId);
    const operationId = asId(input.operationId);
    if (!accountId || !operationId) {
      return failResult(CODES.INVALID_PARAMS, 'resolveUnknown() 缺少合法的 accountId / operationId', '请传入非空的 accountId 与 operationId。');
    }
    const resolvedBy = input.resolvedBy === undefined || input.resolvedBy === null ? 'user' : input.resolvedBy;
    if (resolvedBy !== 'user') {
      return failResult(
        CODES.POLICY_BLOCKED,
        '结果未知的写操作只能由用户显式核对后处理（resolvedBy 必须为 "user"）',
        '请先在 QQ 客户端核对实际结果，再由用户调用 resolveUnknown({ resolution: "confirmed" | "not-sent", resolvedBy: "user" })。',
        { accountId, operationId },
      );
    }
    const key = recordKey(accountId, operationId);
    const rec = this._records.get(key);
    if (!rec) {
      return failResult(CODES.LEDGER_NOT_FOUND, `写账本没有操作「${operationId}」（账号 ${accountId}）`, '请检查 operationId / accountId；只有账本里 outcome=unknown 的记录才能被用户处理。', { accountId, operationId });
    }
    if (rec.outcome !== OUT.UNKNOWN) {
      return failResult(
        CODES.LEDGER_STATE,
        `写操作「${operationId}」当前 outcome=${rec.outcome ?? '未结算'}，不是 unknown，无需用户处理`,
        '只有 outcome=unknown 的记录需要用户核对；其它状态请直接查看记录结果。',
        { accountId, operationId, outcome: rec.outcome ?? null, phase: rec.phase },
      );
    }
    if (rec.userResolved === true) {
      return failResult(CODES.LEDGER_STATE, `写操作「${operationId}」已经由用户处理过（resolution=${rec.resolution ?? '未知'}）`, '同一条 unknown 记录只需处理一次；如需再次写，请使用新的 operationId。', { accountId, operationId, resolution: rec.resolution ?? null });
    }
    const resolution = input.resolution;
    if (resolution !== 'confirmed' && resolution !== 'not-sent') {
      return failResult(CODES.INVALID_PARAMS, `resolveUnknown() 的 resolution 非法：${String(resolution)}`, 'resolution 只能是 "confirmed"（核对后确认已发送）或 "not-sent"（核对后确认未生效）。', { accountId, operationId });
    }
    const now = this._nowMs();
    let next;
    if (resolution === 'confirmed') {
      next = {
        ...rec,
        outcome: OUT.CONFIRMED,
        code: null,
        error: null,
        hint: null,
        retryable: false,
        retryAfterMs: null,
        userResolved: true,
        resolution: 'confirmed',
        resolvedAt: now,
        updatedAt: now,
        history: [...rec.history, { phase: HISTORY_USER_RESOLVED, outcome: OUT.CONFIRMED, resolution: 'confirmed', at: now }],
      };
    } else {
      next = {
        ...rec,
        outcome: OUT.FAILED_BEFORE_EFFECT,
        code: CODES.LEDGER_USER_VERIFIED_NOT_SENT,
        error: `用户核对后确认写操作「${rec.action}」未生效（原结果 unknown）`,
        hint: '未生效；可安全地使用新的 operationId 重试（旧 operationId 不会重放）。',
        retryable: true,
        retryAfterMs: null,
        userResolved: true,
        resolution: 'not-sent',
        resolvedAt: now,
        updatedAt: now,
        history: [...rec.history, { phase: HISTORY_USER_RESOLVED, outcome: OUT.FAILED_BEFORE_EFFECT, resolution: 'not-sent', at: now }],
      };
    }
    this._records.set(key, next);
    const pr = this._tryPersist();
    return {
      ok: true,
      record: cloneJson(next),
      persisted: pr.persisted,
      ...(pr.persistError ? { persistError: pr.persistError } : {}),
    };
  }

  /**
   * 崩溃恢复（在加载持久化快照后、接受新写之前调用）：
   * - prepared（从未提交过「可能已派发」）→ failed-before-effect, retryable=true；
   * - dispatch-committed 但没有 outcome（可能已派发）→ unknown, retryable=false（继续阻断同账号新写，等待用户处理）。
   */
  recover() {
    const now = this._nowMs();
    const recovered = [];
    for (const [key, rec] of [...this._records.entries()]) {
      if (rec.outcome !== null && rec.outcome !== undefined) continue;
      if (rec.phase === LEDGER_PHASES.PREPARED) {
        const next = {
          ...rec,
          phase: LEDGER_PHASES.SETTLED,
          outcome: OUT.FAILED_BEFORE_EFFECT,
          code: CODES.LEDGER_RECOVERED_PREPARED,
          error: `崩溃恢复：写操作「${rec.action}」停在 prepared，从未获得派发许可`,
          hint: '未派发、未生效；可安全地用新的 operationId 重试。',
          retryable: true,
          retryAfterMs: null,
          receipt: null,
          recovered: true,
          settledAt: now,
          updatedAt: now,
          history: [...rec.history, { phase: LEDGER_PHASES.SETTLED, outcome: OUT.FAILED_BEFORE_EFFECT, at: now, recovered: true }],
        };
        this._records.set(key, next);
        recovered.push({ accountId: rec.accountId, operationId: rec.operationId, outcome: OUT.FAILED_BEFORE_EFFECT });
      } else if (rec.phase === LEDGER_PHASES.DISPATCH_COMMITTED) {
        const next = {
          ...rec,
          phase: LEDGER_PHASES.SETTLED,
          outcome: OUT.UNKNOWN,
          code: CODES.RESULT_UNKNOWN,
          error: `崩溃恢复：写操作「${rec.action}」已记录「可能已派发」但没有回执，结果未知`,
          hint: UNKNOWN_HINT,
          retryable: false,
          retryAfterMs: null,
          receipt: null,
          wasUnknown: true,
          recovered: true,
          settledAt: now,
          updatedAt: now,
          history: [...rec.history, { phase: LEDGER_PHASES.SETTLED, outcome: OUT.UNKNOWN, at: now, recovered: true }],
        };
        this._records.set(key, next);
        recovered.push({ accountId: rec.accountId, operationId: rec.operationId, outcome: OUT.UNKNOWN });
      }
    }
    if (recovered.length === 0) return { ok: true, recovered, persisted: true };
    const pr = this._tryPersist();
    return {
      ok: true,
      recovered,
      persisted: pr.persisted,
      ...(pr.persistError ? { persistError: pr.persistError } : {}),
    };
  }

  /** 查记录并投影为对外结果（不派发、不改账本）。 */
  resultFor(accountId, operationId) {
    const a = asId(accountId);
    const o = asId(operationId);
    if (!a || !o) {
      return failResult(CODES.INVALID_PARAMS, 'resultFor() 需要合法的 accountId 与 operationId', '请传入非空的 accountId 与 operationId。');
    }
    const rec = this._records.get(recordKey(a, o));
    if (!rec) {
      return failResult(CODES.LEDGER_NOT_FOUND, `写账本没有操作「${o}」（账号 ${a}）`, '请先调用 prepare()，或检查 accountId / operationId 是否正确。', { accountId: a, operationId: o });
    }
    return recordToResult(rec);
  }
}

/**
 * 内存持久化适配器（测试 / mock 用）：
 * save(snapshot) 保存 JSON 副本；load() 返回副本；可注入写失败（failNextSave / failAtSaveAttempt）。
 * 真实 worker 应使用文件 / 数据库实现同一 save/load 接口，并在恢复时调用 ledger.recover()。
 */
export class MemoryLedgerStore {
  constructor(options = {}) {
    const opts = options && typeof options === 'object' ? options : {};
    this._raw = opts.snapshot ? JSON.stringify(opts.snapshot) : null;
    this._failSaves = 0;
    this._failAttempts = new Set();
    this._failMessage = 'mock：账本存储写失败';
    this.saveCount = 0;
    this.saveAttempts = 0;
  }

  save(snapshot) {
    this.saveAttempts += 1;
    if (this._failSaves > 0 || this._failAttempts.has(this.saveAttempts)) {
      if (this._failSaves > 0) this._failSaves -= 1;
      else this._failAttempts.delete(this.saveAttempts);
      throw new Error(this._failMessage);
    }
    this._raw = JSON.stringify(snapshot);
    this.saveCount += 1;
  }

  load() {
    return this._raw === null ? null : JSON.parse(this._raw);
  }

  /** 接下来 times 次 save() 抛错。 */
  failNextSave(times = 1, message = undefined) {
    this._failSaves = Math.max(1, Math.floor(Number(times) || 1));
    if (typeof message === 'string' && message.trim()) this._failMessage = message.trim();
    return this;
  }

  /** 第 attempt 次 save() 调用（从 1 起，含此前失败的调用）抛错一次。 */
  failAtSaveAttempt(attempt, message = undefined) {
    const n = Math.floor(Number(attempt));
    if (!Number.isFinite(n) || n < 1) throw new TypeError('failAtSaveAttempt(attempt) 需要 >= 1 的整数');
    this._failAttempts.add(n);
    if (typeof message === 'string' && message.trim()) this._failMessage = message.trim();
    return this;
  }

  clearFaults() {
    this._failSaves = 0;
    this._failAttempts.clear();
    return this;
  }

  raw() {
    return this._raw;
  }
}

/**
 * 工厂：可注入时钟 now、快照恢复 store（load/save）或裸 persist(snapshot) 函数。
 */
export function createSendLedger(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const { store = null, now = Date.now, persist = null } = opts;
  const persistFn =
    typeof persist === 'function'
      ? persist
      : store && typeof store.save === 'function'
        ? (snapshot) => store.save(snapshot)
        : null;
  const ledger = new SendLedger({ now, persist: persistFn });
  if (store && typeof store.load === 'function') {
    const snap = store.load();
    if (snap !== null && snap !== undefined) {
      const restored = ledger.restore(snap);
      if (!restored.ok) throw new Error(`无法从持久化快照恢复写账本：${restored.error}`);
    }
  }
  return ledger;
}

/**
 * 派发边界的超时 / 取消竞速：
 * - 调用前调用方已成功 commitDispatch（「可能已派发」已落账）；
 * - 无论 dispatch 永不 resolve、抛错、返回畸形值，还是 timeout/abort，结果只能是 confirmed / failed-before-effect / unknown 之一；
 *   这里一旦越过边界，超时与取消一律归为 unknown（可能已生效）。
 */
function runDispatchWithBoundary({ dispatch, ctx, timeoutMs, clock, signal }) {
  return new Promise((resolve) => {
    let settled = false;
    let timerId = null;
    let controller = null;
    if (typeof AbortController === 'function') controller = new AbortController();
    const setT =
      clock && typeof clock.setTimeout === 'function'
        ? (fn, ms) => clock.setTimeout(fn, ms)
        : (fn, ms) => setTimeout(fn, ms);
    const clearT =
      clock && typeof clock.clearTimeout === 'function'
        ? (id) => clock.clearTimeout(id)
        : (id) => clearTimeout(id);
    const cleanup = () => {
      if (timerId !== null) {
        try {
          clearT(timerId);
        } catch {
          /* timer 清理失败不影响已定结果 */
        }
        timerId = null;
      }
      if (signal && typeof signal.removeEventListener === 'function') {
        signal.removeEventListener('abort', onAbort);
      }
    };
    const finish = (desc) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(desc);
    };
    const finishTimeout = () => {
      try {
        if (controller) controller.abort(new Error('dispatch timeout'));
      } catch {
        /* ignore */
      }
      finish({
        outcome: OUT.UNKNOWN,
        code: CODES.RESULT_UNKNOWN,
        error: `写操作「${ctx.action}」越过派发边界后超时（timeoutMs=${timeoutMs}）仍未收到回执`,
        hint: UNKNOWN_HINT,
        retryable: false,
        receipt: null,
      });
    };
    function onAbort() {
      try {
        if (controller) controller.abort(signal && signal.reason !== undefined ? signal.reason : new Error('dispatch aborted'));
      } catch {
        /* ignore */
      }
      finish({
        outcome: OUT.UNKNOWN,
        code: CODES.RESULT_UNKNOWN,
        error: `写操作「${ctx.action}」越过派发边界后被取消，无法确认是否生效`,
        hint: UNKNOWN_HINT,
        retryable: false,
        receipt: null,
      });
    }
    timerId = setT(finishTimeout, timeoutMs);
    if (signal && typeof signal.addEventListener === 'function') {
      signal.addEventListener('abort', onAbort, { once: true });
    }
    let returned;
    try {
      returned = dispatch({
        ...ctx,
        timeoutMs,
        signal: controller ? controller.signal : undefined,
        attempt: 1,
      });
    } catch (err) {
      finish(classifyDispatchError(err, { action: ctx.action }));
      return;
    }
    Promise.resolve(returned).then(
      (value) => {
        if (settled) return;
        finish(classifyDispatchResult(value, { action: ctx.action }));
      },
      (err) => {
        if (settled) return;
        finish(classifyDispatchError(err, { action: ctx.action }));
      },
    );
  });
}

function attachPersistWarning(result, settleResult) {
  if (settleResult && settleResult.ok && settleResult.persisted === false && result && typeof result === 'object') {
    const warnings = Array.isArray(result.warnings) ? result.warnings.slice() : [];
    warnings.push(`写账本结算未能持久化：${settleResult.persistError || 'unknown'}`);
    result.warnings = warnings;
  }
  return result;
}

/**
 * 账本化写操作执行器（唯一允许调用 dispatch 的入口）：
 *   prepare →（preflight / signal / rate-limit 门禁）→ commitDispatch（落盘「可能已派发」）→ dispatch → settle → 结果
 * - 同一 operationId 的重复请求只返回账本结果，绝不再调 dispatch；
 * - 未过派发边界的失败（参数、限流、preflight、commitDispatch 写失败、派发前取消）→ failed-before-effect / retryable 可选；
 * - 过了派发边界后：超时 / 取消 / 异常 / 无明确 ok → unknown（retryable:false）。
 */
export async function runLedgeredWrite(ledger, request = {}) {
  if (!(ledger instanceof SendLedger)) {
    return failResult(CODES.INVALID_PARAMS, 'runLedgeredWrite() 需要 SendLedger 实例', '请用 createSendLedger() 创建写账本后再调用。');
  }
  if (!request || typeof request !== 'object' || Array.isArray(request)) {
    return failResult(CODES.INVALID_PARAMS, 'runLedgeredWrite() 需要请求对象', '请传入 { accountId, operationId, action, payload, dispatch }。');
  }
  const {
    accountId,
    operationId,
    action,
    payload = null,
    dispatch,
    timeoutMs = 5000,
    clock = null,
    signal = null,
    rateLimiter = null,
    rateScope = 'default',
    preflight = null,
  } = request;
  if (typeof dispatch !== 'function') {
    return failResult(CODES.INVALID_PARAMS, 'runLedgeredWrite() 缺少 dispatch 函数', '请传入 dispatch: async (ctx) => Result，用于把已记录「可能已派发」的写操作交给传输层。');
  }
  if (typeof timeoutMs !== 'number' || !Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    return failResult(CODES.INVALID_PARAMS, `runLedgeredWrite() 的 timeoutMs 必须是正数（收到 ${String(timeoutMs)}）`, '请传入 timeoutMs > 0（毫秒）；timeoutMs=0 不合法，超时从派发边界起算。');
  }
  if (signal !== null && signal !== undefined && (typeof signal !== 'object' || typeof signal.aborted !== 'boolean')) {
    return failResult(CODES.INVALID_PARAMS, 'signal 必须是 AbortSignal', '请传入 AbortSignal 或省略该参数。');
  }
  if (rateLimiter !== null && rateLimiter !== undefined && typeof rateLimiter.acquire !== 'function') {
    return failResult(CODES.INVALID_PARAMS, 'rateLimiter 必须是 RateLimiter 实例（带 acquire 方法）', '请用 new RateLimiter({ now, config }) 创建限流器，或省略该参数。');
  }
  if (preflight !== null && preflight !== undefined && typeof preflight !== 'function') {
    return failResult(CODES.INVALID_PARAMS, 'preflight 必须是函数', 'preflight 应为 async () => ({ ok:true }) 或 ({ ok:false, code, error, hint, retryable })。');
  }
  const actionName = typeof action === 'string' && action.trim() ? action.trim() : '写操作';
  const isAborted = () => Boolean(signal && signal.aborted === true);

  // 1) prepare（含参数校验、幂等/冲突、重发确认与未决写阻断）。
  const prep = ledger.prepare({
    accountId,
    operationId,
    action,
    payload,
    resendOf: request.resendOf,
    userConfirmed: request.userConfirmed,
  });
  if (!prep.ok) return prep;
  if (prep.duplicate) return ledger.resultFor(prep.record.accountId, prep.record.operationId);

  const rec = prep.record;
  const ids = { accountId: rec.accountId, operationId: rec.operationId };
  const settleAndResult = (fields) => {
    const sr = ledger.settle({ ...ids, ...fields });
    return attachPersistWarning(ledger.resultFor(ids.accountId, ids.operationId), sr);
  };
  const cancelBeforeDispatch = () =>
    settleAndResult({
      outcome: OUT.FAILED_BEFORE_EFFECT,
      code: CODES.CANCELLED,
      error: `写操作「${actionName}」在派发前被取消`,
      hint: '尚未越过派发边界，未生效；可用新的 operationId 重新发起。',
      retryable: true,
    });

  // 2) 派发前门禁：均未越过派发边界，失败只落 failed-before-effect，不调 dispatch。
  if (isAborted()) return cancelBeforeDispatch();

  if (preflight) {
    let pre;
    try {
      pre = await preflight({ ...ids, action: actionName, payload, signal });
    } catch (err) {
      pre = {
        ok: false,
        code: CODES.POLICY_BLOCKED,
        error: `写操作「${actionName}」的派发前校验抛出异常：${errText(err)}`,
        hint: '派发前校验失败，未产生副作用；修正后使用新的 operationId 重试。',
        retryable: true,
      };
    }
    if (pre && pre.ok === false) {
      return settleAndResult({
        outcome: OUT.FAILED_BEFORE_EFFECT,
        code: pre.code || CODES.POLICY_BLOCKED,
        error: pre.error || `写操作「${actionName}」被派发前校验拒绝`,
        hint: pre.hint || '尚未派发，未产生副作用；请修正后使用新的 operationId 重试。',
        retryable: pre.retryable === true,
      });
    }
  }
  if (isAborted()) return cancelBeforeDispatch();

  if (rateLimiter) {
    let gate;
    try {
      gate = rateLimiter.acquire({ accountId: rec.accountId, kind: 'write', scope: rateScope });
    } catch (err) {
      gate = {
        ok: false,
        code: CODES.RATE_LIMITED,
        error: `账号 ${rec.accountId} 的本地写限流检查失败：${errText(err)}`,
        hint: '限流器异常，本次未派发；请检查限流器配置后使用新的 operationId 重试。',
        retryable: false,
      };
    }
    if (!gate || gate.ok !== true) {
      const g = gate && typeof gate === 'object' ? gate : {};
      return settleAndResult({
        outcome: OUT.FAILED_BEFORE_EFFECT,
        code: g.code || CODES.RATE_LIMITED,
        error: g.error || `账号 ${rec.accountId} 的写操作被本地限流`,
        hint: g.hint || '请等待令牌补充后使用新的 operationId 重试。',
        retryable: g.retryable === true,
        retryAfterMs: Number.isFinite(g.retryAfterMs) ? g.retryAfterMs : null,
      });
    }
  }
  if (isAborted()) return cancelBeforeDispatch();

  // 3) 记录「可能已派发」——只有持久化成功才拿到派发许可，失败则绝不调用 dispatch。
  const committed = ledger.commitDispatch(ids);
  if (!committed.ok) {
    return settleAndResult({
      outcome: OUT.FAILED_BEFORE_EFFECT,
      code: committed.code || CODES.LEDGER_PERSIST_FAILED,
      error: committed.error || `写账本未能记录「可能已派发」（操作「${rec.operationId}」），未调用 dispatch`,
      hint: committed.hint || '未写入派发许可，因此没有调用 dispatch；修复账本存储后用新的 operationId 重试。',
      retryable: true,
    });
  }

  // 4) 派发边界之后：只能由 dispatch 的明确结果决定 confirmed / failed-before-effect，否则一律 unknown。
  const desc = await runDispatchWithBoundary({
    dispatch,
    ctx: { ...ids, action: actionName, payload },
    timeoutMs,
    clock,
    signal,
  });

  // 5) 结算：unknown 强制 retryable=false；已结算记录不可再 settle。
  return settleAndResult({
    outcome: desc.outcome,
    code: desc.code,
    error: desc.error,
    hint: desc.hint,
    retryable: desc.outcome === OUT.FAILED_BEFORE_EFFECT ? desc.retryable === true : false,
    receipt: desc.outcome === OUT.CONFIRMED ? (desc.receipt ?? null) : null,
  });
}

export const FAULT_TYPES = Object.freeze([
  'ok',
  'timeout-after-accept',
  'ack-lost',
  'timeout-before-accept',
  'hang',
  'network-error-after-accept',
  'network-error',
  'reject',
  'throw',
  'invalid-response',
]);

/**
 * 故障注入夹具（离线 mock 传输层）：按 plan 顺序返回一步故障，之后重复 defaultAfterPlan。
 * 返回的 dispatch 函数带只读统计：calls（被调用次数）、delivered（mock「服务端已接受」次数）、events（审计）。
 * 用法：createFaultyDispatch({ plan: ['timeout-after-accept', 'ok'] })
 */
export function createFaultyDispatch(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const plan = Array.isArray(opts.plan) && opts.plan.length > 0 ? opts.plan.slice() : ['ok'];
  const defaultAfterPlan = opts.defaultAfterPlan ?? 'ok';
  const receiptBase = Number.isFinite(opts.receiptBase) ? opts.receiptBase : 1000;
  const now = typeof opts.now === 'function' ? opts.now : Date.now;
  let calls = 0;
  let delivered = 0;
  const events = [];

  function normalizeStep(raw) {
    if (typeof raw === 'string') return { type: raw };
    if (raw && typeof raw === 'object') return { type: raw.type || 'ok', ...raw };
    return { type: 'ok' };
  }

  async function dispatch(ctx = {}) {
    calls += 1;
    const call = calls;
    const step = normalizeStep(call <= plan.length ? plan[call - 1] : defaultAfterPlan);
    const type = step.type;
    const event = { call, type, at: now(), delivered: false, operationId: ctx.operationId ?? null, action: ctx.action ?? null };
    const push = (extra) => {
      Object.assign(event, extra);
      events.push(event);
    };
    switch (type) {
      case 'ok': {
        delivered += 1;
        const receipt = step.receipt ?? { message_id: receiptBase + call, echo: `mock-${ctx.operationId ?? 'op'}-${call}` };
        push({ delivered: true, note: 'mock：明确成功并带回执' });
        return step.shape === 'contract' ? { ok: true, data: receipt, sideEffect: { attempted: true, known: true, committed: true } } : { ok: true, data: receipt, receipt };
      }
      case 'timeout-after-accept':
      case 'ack-lost': {
        delivered += 1;
        push({ delivered: true, note: 'mock：服务端已接受，但回执丢失（Promise 永不 resolve）' });
        return new Promise(() => {});
      }
      case 'timeout-before-accept':
      case 'hang': {
        push({ delivered: false, note: 'mock：请求未到达服务端，但调用方无从得知 → 仍然 unknown' });
        return new Promise(() => {});
      }
      case 'network-error-after-accept': {
        delivered += 1;
        push({ delivered: true, note: 'mock：写入后连接中断（抛异常）' });
        const err = new Error(step.message || 'mock：回执前连接被重置（ECONNRESET）');
        err.code = 'ECONNRESET';
        throw err;
      }
      case 'network-error': {
        push({ delivered: false, note: 'mock：网络不可达（抛异常，调用方无法确认）' });
        throw new Error(step.message || 'mock：网络不可达');
      }
      case 'reject': {
        push({ delivered: false, note: 'mock：远端明确拒绝（未生效）' });
        return {
          ok: false,
          outcome: OUT.FAILED_BEFORE_EFFECT,
          code: step.code || 'QQ_RUNTIME_PERMISSION_DENIED',
          error: step.error || 'mock：远端明确拒绝（无权限）',
          hint: step.hint || 'mock：请更换有权限的目标或账号后重试；不要自动重试。',
          retryable: step.retryable === true,
        };
      }
      case 'throw': {
        push({ delivered: false, note: 'mock：dispatch 抛异常' });
        throw new Error(step.message || 'mock：dispatch 抛出异常');
      }
      case 'invalid-response': {
        const didDeliver = step.delivered === true;
        if (didDeliver) delivered += 1;
        push({ delivered: didDeliver, note: 'mock：返回畸形结果' });
        return step.value === undefined ? 'not-a-result' : step.value;
      }
      default: {
        push({ delivered: false, note: `mock：未知故障步骤 ${type}` });
        return {
          ok: false,
          outcome: OUT.UNKNOWN,
          code: CODES.RESULT_UNKNOWN,
          error: `mock：未知故障步骤 ${type}`,
          hint: UNKNOWN_HINT,
          retryable: false,
        };
      }
    }
  }

  Object.defineProperties(dispatch, {
    calls: { get: () => calls, enumerable: true },
    delivered: { get: () => delivered, enumerable: true },
    events: { get: () => events.map((e) => ({ ...e })), enumerable: true },
    plan: { get: () => plan.slice(), enumerable: true },
  });
  return dispatch;
}
