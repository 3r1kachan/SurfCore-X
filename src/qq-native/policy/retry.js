/**
 * Native QQ 策略层重试（纯函数判定 + 最小异步循环，可注入 sleep / random / signal）。
 *
 * 契约（contract-and-acceptance §1.9）：默认「1 次只读、写 0 次」——
 *   - read：maxAttempts=2（首次 + 最多 1 次重试）；
 *   - write：maxAttempts=1（默认完全不重试；仅当调用方显式放开上限且结果明确是
 *     failed-before-effect + retryable:true 时才会重试）。
 * 铁律：outcome=unknown / code=QQ_RUNTIME_RESULT_UNKNOWN / blocked:true 永不重试，与 retryable 字段无关。
 * 重试写的调用方必须为每一次 attempt 使用新的 operationId（本模块不会替你复用旧 operationId）。
 */

import {
  POLICY_CODES as CODES,
  WRITE_OUTCOMES as OUT,
  UNKNOWN_HINT,
  failResult,
  sideEffectForOutcome,
  isUnknownOutcome,
} from './outcome.js';

export const RETRY_KINDS = Object.freeze(['read', 'write']);

export const DEFAULT_RETRY_POLICY = Object.freeze({
  read: Object.freeze({ maxAttempts: 2, baseDelayMs: 200, maxDelayMs: 5000, jitterRatio: 0.2 }),
  write: Object.freeze({ maxAttempts: 1, baseDelayMs: 300, maxDelayMs: 5000, jitterRatio: 0.2 }),
});

/** 合并默认策略并校验；每个 kind 的覆盖值写在 policy[kind] 下，例如 { write: { maxAttempts: 2 } }。 */
export function resolveRetryPolicy(kind = 'read', policy = undefined) {
  if (!RETRY_KINDS.includes(kind)) {
    throw new TypeError(`未知的重试类别「${String(kind)}」；只支持 ${RETRY_KINDS.join(' / ')}`);
  }
  if (policy !== undefined && policy !== null) {
    if (typeof policy !== 'object' || Array.isArray(policy)) throw new TypeError('重试策略必须是对象：{ read?: {...}, write?: {...} }');
    for (const key of Object.keys(policy)) {
      if (!RETRY_KINDS.includes(key)) throw new TypeError(`未知的重试策略类别「${key}」；只支持 read / write`);
    }
  }
  const base = DEFAULT_RETRY_POLICY[kind];
  const o = (policy && typeof policy === 'object' && policy[kind]) || {};
  if (typeof o !== 'object' || Array.isArray(o)) throw new TypeError(`重试策略 ${kind} 必须是对象`);
  const maxAttempts = o.maxAttempts === undefined ? base.maxAttempts : o.maxAttempts;
  const baseDelayMs = o.baseDelayMs === undefined ? base.baseDelayMs : o.baseDelayMs;
  const maxDelayMs = o.maxDelayMs === undefined ? base.maxDelayMs : o.maxDelayMs;
  const jitterRatio = o.jitterRatio === undefined ? base.jitterRatio : o.jitterRatio;
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 10) {
    throw new TypeError(`重试策略 ${kind}.maxAttempts 必须是 1..10 的整数（收到 ${String(maxAttempts)}）`);
  }
  if (typeof baseDelayMs !== 'number' || !Number.isFinite(baseDelayMs) || baseDelayMs < 0) {
    throw new TypeError(`重试策略 ${kind}.baseDelayMs 必须是 >= 0 的有限数字（收到 ${String(baseDelayMs)}）`);
  }
  if (typeof maxDelayMs !== 'number' || !Number.isFinite(maxDelayMs) || maxDelayMs < 0) {
    throw new TypeError(`重试策略 ${kind}.maxDelayMs 必须是 >= 0 的有限数字（收到 ${String(maxDelayMs)}）`);
  }
  if (typeof jitterRatio !== 'number' || !Number.isFinite(jitterRatio) || jitterRatio < 0 || jitterRatio > 1) {
    throw new TypeError(`重试策略 ${kind}.jitterRatio 必须在 0..1 之间（收到 ${String(jitterRatio)}）`);
  }
  return { kind, maxAttempts, baseDelayMs, maxDelayMs, jitterRatio };
}

/**
 * 第 attempt 次尝试失败后的等待：指数退避（base * 2^(attempt-1)）+ 比例抖动，封顶 maxDelayMs。
 * random() 返回 [0,1)，测试可注入固定值（0.5 → 无抖动偏移）。
 */
export function computeBackoffDelay(attempt, policy = {}, random = Math.random) {
  if (!Number.isInteger(attempt) || attempt < 1) throw new TypeError('computeBackoffDelay() 的 attempt 必须是 >= 1 的整数');
  const base = Number.isFinite(policy.baseDelayMs) && policy.baseDelayMs >= 0 ? policy.baseDelayMs : 0;
  const max = Number.isFinite(policy.maxDelayMs) && policy.maxDelayMs >= 0 ? policy.maxDelayMs : base;
  const jitter = Number.isFinite(policy.jitterRatio) && policy.jitterRatio >= 0 ? Math.min(1, policy.jitterRatio) : 0;
  const exp = Math.min(base * 2 ** Math.max(0, attempt - 1), max);
  let r = 0.5;
  if (typeof random === 'function') {
    const v = Number(random());
    if (Number.isFinite(v)) r = Math.min(1, Math.max(0, v));
  }
  const jittered = exp * (1 - jitter + 2 * jitter * r);
  return Math.max(0, Math.min(Math.round(jittered), max));
}

/**
 * 是否重试的纯判定：返回 { retry, delayMs, reason, kind, attempt }。
 * 优先级：unknown → blocked → 不可重试 → 次数上限 → 写操作必须 failed-before-effect → 退避（尊重 retryAfterMs）。
 */
export function decideRetry(result, options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const { kind = 'read', attempt = 1, policy = undefined, random = Math.random } = opts;
  const p = resolveRetryPolicy(kind, policy);
  if (!Number.isInteger(attempt) || attempt < 1) throw new TypeError('decideRetry() 的 attempt 必须是 >= 1 的整数');
  const no = (reason) => ({ retry: false, delayMs: 0, reason, kind, attempt });
  if (!result || typeof result !== 'object') return no('not-a-result');
  if (isUnknownOutcome(result)) return no('unknown-never-retried');
  if (result.blocked === true) return no('blocked');
  if (result.retryable !== true) return no('not-retryable');
  if (attempt >= p.maxAttempts) return no('max-attempts');
  if (kind === 'write' && result.outcome !== OUT.FAILED_BEFORE_EFFECT) return no('write-needs-failed-before-effect');
  const backoff = computeBackoffDelay(attempt, p, random);
  const serverAfter = Number.isFinite(result.retryAfterMs) && result.retryAfterMs > 0 ? Math.ceil(result.retryAfterMs) : 0;
  const delayMs = Math.max(backoff, serverAfter);
  return {
    retry: true,
    delayMs,
    reason: kind === 'write' ? 'failed-before-effect-retryable' : 'retryable',
    kind,
    attempt,
  };
}

function defaultSleep(ms, signal) {
  return new Promise((resolve) => {
    if (signal && signal.aborted) {
      resolve();
      return;
    }
    let done = false;
    let timer = null;
    const finish = () => {
      if (done) return;
      done = true;
      if (timer !== null) clearTimeout(timer);
      if (signal && typeof signal.removeEventListener === 'function') signal.removeEventListener('abort', finish);
      resolve();
    };
    timer = setTimeout(finish, Math.max(0, ms));
    if (signal && typeof signal.addEventListener === 'function') signal.addEventListener('abort', finish, { once: true });
  });
}

/**
 * 对 operation({ attempt, signal, kind }) 做有界重试并返回最后一次结果。
 * - 抛异常不重试（写操作抛异常按 unknown 返回，因为不知道操作有没有生效；读操作返回结构化失败）；
 * - sleep(ms, { signal, attempt }) 可注入（测试用立即 resolve 的函数）；
 * - signal 中止后立即停止（不再发起下一次尝试），返回 CANCELLED 结构化失败；
 * - 只返回结果对象本身，不修改它（调用方可用 onAttempt 观察每轮结果）。
 */
export async function withRetry(operation, options = {}) {
  if (typeof operation !== 'function') throw new TypeError('withRetry() 需要 async operation({ attempt, signal, kind }) 函数');
  const opts = options && typeof options === 'object' ? options : {};
  const { kind = 'read', policy = undefined, sleep = null, random = Math.random, signal = null, onAttempt = null } = opts;
  resolveRetryPolicy(kind, policy); // 提前校验配置
  let attempt = 1;

  const cancelled = (atAttempt) =>
    failResult(
      CODES.CANCELLED,
      `重试在第 ${atAttempt} 次尝试前被取消（signal 已中止）`,
      '已取消，未执行后续尝试；需要时由用户重新发起。',
      {
        retryable: false,
        cancelled: true,
        kind,
        attempt: atAttempt,
        ...(kind === 'write'
          ? { outcome: OUT.FAILED_BEFORE_EFFECT, sideEffect: sideEffectForOutcome(OUT.FAILED_BEFORE_EFFECT) }
          : {}),
      },
    );

  for (;;) {
    if (signal && signal.aborted) return cancelled(attempt);
    let result;
    try {
      result = await operation({ attempt, signal, kind });
    } catch (err) {
      const raw = err && typeof err.message === 'string' && err.message.trim() ? err.message.trim() : String(err);
      const msg = raw.length > 300 ? `${raw.slice(0, 300)}…` : raw;
      if (kind === 'write') {
        return failResult(
          CODES.REQUEST_FAILED,
          `写操作在第 ${attempt} 次尝试时抛出异常：${msg}`,
          '异常发生在重试包装层，按结果未知处理：请先在 QQ 客户端核对实际结果；不要自动重试，确认后由用户用新的 operationId 重发。',
          { outcome: OUT.UNKNOWN, retryable: false, sideEffect: sideEffectForOutcome(OUT.UNKNOWN), attempt, kind },
        );
      }
      return failResult(CODES.REQUEST_FAILED, `第 ${attempt} 次尝试抛出异常：${msg}`, '异常未自动重试；请检查操作实现与输入后重试。', {
        retryable: false,
        attempt,
        kind,
      });
    }
    if (typeof onAttempt === 'function') {
      try {
        onAttempt({ attempt, result, kind });
      } catch {
        /* 观察回调不得影响重试判定 */
      }
    }
    const decision = decideRetry(result, { kind, attempt, policy, random });
    if (!decision.retry) return result;
    await (typeof sleep === 'function' ? sleep(decision.delayMs, { signal, attempt }) : defaultSleep(decision.delayMs, signal));
    if (signal && signal.aborted) return cancelled(attempt + 1);
    attempt += 1;
  }
}
