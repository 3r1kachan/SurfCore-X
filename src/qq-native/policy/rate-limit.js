/**
 * Native QQ 本地限流（最小令牌桶，仅内存、可配置、可注入时钟，不发任何真实请求）。
 *
 * - 三个互相隔离的桶：login（登录）/ read（读取）/ write（写入）；再按 accountId 与 scope 分桶；
 * - 每次 acquire 先按经过的毫秒懒补充再尝试扣减 cost 枚令牌；被拒绝时给出 retryAfterMs（hint 也带等待时间）；
 * - 默认值只是保守的起始值（不是对真实 QQ 的实测调参），由 W1 worker 按配置覆盖；
 * - 仅内存：多进程/重启不共享限流状态（见残余风险说明）。
 */

import { POLICY_CODES as CODES, WRITE_OUTCOMES as OUT, failResult, sideEffectForOutcome } from './outcome.js';

export const RATE_LIMIT_KINDS = Object.freeze(['login', 'read', 'write']);

/** 保守默认值（容量 / 每秒补充）：login 1/30 每秒；read 20 容量、5/秒；write 5 容量、0.5/秒。 */
export const DEFAULT_RATE_LIMIT_CONFIG = Object.freeze({
  login: Object.freeze({ capacity: 2, refillPerSecond: 1 / 30 }),
  read: Object.freeze({ capacity: 20, refillPerSecond: 5 }),
  write: Object.freeze({ capacity: 5, refillPerSecond: 0.5 }),
});

const KIND_LABELS = Object.freeze({ login: '登录', read: '读取', write: '写入' });

function asId(value) {
  if (typeof value === 'string') {
    const t = value.trim();
    return t ? t : null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

function roundToken(n) {
  return Math.round(n * 1000) / 1000;
}

function bucketKey(accountId, kind, scope) {
  return `${accountId}\u0000${kind}\u0000${scope}`;
}

function normalizeBucketConfig(kind, override) {
  const base = DEFAULT_RATE_LIMIT_CONFIG[kind];
  if (override !== undefined && override !== null && (typeof override !== 'object' || Array.isArray(override))) {
    throw new TypeError(`限流配置 ${kind} 必须是对象，例如 { capacity: 5, refillPerSecond: 0.5 }`);
  }
  const o = override || {};
  const capacity = o.capacity === undefined ? base.capacity : o.capacity;
  const refillPerSecond = o.refillPerSecond === undefined ? base.refillPerSecond : o.refillPerSecond;
  if (!Number.isInteger(capacity) || capacity < 1) {
    throw new TypeError(`限流配置 ${kind}.capacity 必须是 >= 1 的整数（收到 ${String(capacity)}）`);
  }
  if (typeof refillPerSecond !== 'number' || !Number.isFinite(refillPerSecond) || refillPerSecond < 0) {
    throw new TypeError(`限流配置 ${kind}.refillPerSecond 必须是 >= 0 的有限数字（收到 ${String(refillPerSecond)}）`);
  }
  return Object.freeze({ capacity, refillPerSecond });
}

/** 合并默认值并校验；未知的桶类型 / 非法的容量或补充速率会抛 TypeError（配置错误快速暴露）。 */
export function normalizeRateLimitConfig(overrides = {}) {
  if (overrides === undefined || overrides === null) overrides = {};
  if (typeof overrides !== 'object' || Array.isArray(overrides)) {
    throw new TypeError('限流配置必须是对象：{ login?: {...}, read?: {...}, write?: {...} }');
  }
  for (const key of Object.keys(overrides)) {
    if (!RATE_LIMIT_KINDS.includes(key)) {
      throw new TypeError(`未知的限流桶类型「${key}」；只支持 ${RATE_LIMIT_KINDS.join(' / ')}`);
    }
  }
  const out = {};
  for (const kind of RATE_LIMIT_KINDS) out[kind] = normalizeBucketConfig(kind, overrides[kind]);
  return Object.freeze(out);
}

/** 仅内存的令牌桶限流器。now() 返回毫秒时间戳（默认 Date.now，测试可注入手动时钟）。 */
export class RateLimiter {
  constructor(options = {}) {
    const opts = options && typeof options === 'object' ? options : {};
    this._now = typeof opts.now === 'function' ? opts.now : Date.now;
    this._config = normalizeRateLimitConfig(opts.config !== undefined ? opts.config : opts.rates);
    this._buckets = new Map();
  }

  get config() {
    return this._config;
  }

  _parse(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return { error: failResult(CODES.INVALID_PARAMS, '限流检查需要对象参数', '请传入 { accountId, kind: "login" | "read" | "write", scope?, cost? }。') };
    }
    const accountId = asId(input.accountId);
    if (!accountId) {
      return { error: failResult(CODES.INVALID_PARAMS, '限流检查缺少合法的 accountId', '请传入非空的 accountId（与写账本使用同一账号标识）。') };
    }
    const kind = input.kind;
    if (!RATE_LIMIT_KINDS.includes(kind)) {
      return { error: failResult(CODES.INVALID_PARAMS, `未知的限流桶类型：${String(kind)}`, 'kind 只能是 login / read / write；三类桶互相隔离。', { accountId }) };
    }
    let scope = 'default';
    if (input.scope !== undefined && input.scope !== null) {
      if (typeof input.scope === 'string' && input.scope.trim()) scope = input.scope.trim();
      else if (typeof input.scope === 'number' && Number.isFinite(input.scope)) scope = String(input.scope);
      else {
        return { error: failResult(CODES.INVALID_PARAMS, '限流 scope 必须是非空字符串或数字', '省略 scope，或传入如 "group:123" 的字符串。', { accountId, kind }) };
      }
    }
    const cost = input.cost === undefined ? 1 : input.cost;
    if (!Number.isInteger(cost) || cost < 1) {
      return { error: failResult(CODES.INVALID_PARAMS, `限流 cost 必须是 >= 1 的整数（收到 ${String(cost)}）`, '省略 cost（默认 1）或传入正整数。', { accountId, kind, scope }) };
    }
    return { accountId, kind, scope, cost };
  }

  _evaluate(input, consume) {
    const parsed = this._parse(input);
    if (parsed.error) return parsed.error;
    const { accountId, kind, scope, cost } = parsed;
    const cfg = this._config[kind];
    const now = this._now();
    const key = bucketKey(accountId, kind, scope);
    let bucket = this._buckets.get(key);
    if (!bucket) {
      bucket = { accountId, kind, scope, tokens: cfg.capacity, updatedAt: now };
      this._buckets.set(key, bucket);
    } else if (now > bucket.updatedAt) {
      bucket.tokens = Math.min(cfg.capacity, bucket.tokens + ((now - bucket.updatedAt) / 1000) * cfg.refillPerSecond);
      bucket.updatedAt = now;
    }
    const after = bucket.tokens - cost;
    const common = { accountId, kind, scope, capacity: cfg.capacity, cost, refillPerSecond: cfg.refillPerSecond };

    if (after >= -1e-9) {
      if (consume) {
        bucket.tokens = Math.max(0, after);
        bucket.updatedAt = Math.max(bucket.updatedAt, now);
      }
      return {
        ok: true,
        allowed: true,
        ...common,
        remaining: roundToken(consume ? bucket.tokens : Math.max(0, after)),
        ...(consume ? {} : { tokens: roundToken(bucket.tokens) }),
      };
    }

    const remaining = roundToken(Math.max(0, bucket.tokens));
    let retryAfterMs = null;
    let retryable = false;
    let hint;
    if (cost > cfg.capacity) {
      hint = `单次请求需要 ${cost} 枚令牌，超过 ${kind} 桶容量 ${cfg.capacity}；重试不会成功，请调整限流配置或拆分请求。`;
    } else if (cfg.refillPerSecond > 0) {
      const deficit = cost - bucket.tokens;
      retryAfterMs = Math.max(1, Math.ceil((deficit / cfg.refillPerSecond) * 1000));
      retryable = true;
      hint = `请等待约 ${retryAfterMs}ms（约 ${Math.ceil(retryAfterMs / 1000)}s）后再以新的 operationId 重试；期间不要循环调用。`;
    } else {
      hint = `${kind} 令牌桶不会自动补充（refillPerSecond=0）；请调整限流配置，或由用户显式重试。`;
    }
    return failResult(
      CODES.RATE_LIMITED,
      `账号 ${accountId} 的${KIND_LABELS[kind]}请求触发本地限流（${kind} 令牌桶剩余 ${remaining} / 需要 ${cost}）`,
      hint,
      {
        outcome: OUT.FAILED_BEFORE_EFFECT,
        allowed: false,
        retryable,
        retryAfterMs,
        remaining,
        ...common,
        sideEffect: sideEffectForOutcome(OUT.FAILED_BEFORE_EFFECT),
      },
    );
  }

  /** 尝试消费令牌；成功返回 { ok:true, allowed:true, remaining, ... }，否则返回结构化 RATE_LIMITED 失败。 */
  acquire(input = {}) {
    return this._evaluate(input, true);
  }

  /** 只检查不消费；拒绝时返回与 acquire 相同的失败结构（retryAfterMs 可作等待参考）。 */
  peek(input = {}) {
    return this._evaluate(input, false);
  }

  /** 清空桶（测试/账号下线用）；filter 可按 accountId / kind / scope 过滤，省略全部清空。返回删除的桶数。 */
  reset(filter = undefined) {
    if (filter === undefined || filter === null) {
      const count = this._buckets.size;
      this._buckets.clear();
      return count;
    }
    if (typeof filter !== 'object' || Array.isArray(filter)) throw new TypeError('reset(filter) 需要对象或省略');
    const accountId = filter.accountId === undefined ? null : asId(filter.accountId);
    const kind = filter.kind === undefined ? null : filter.kind;
    const scope = filter.scope === undefined ? null : String(filter.scope);
    let count = 0;
    for (const [key, b] of [...this._buckets.entries()]) {
      if (accountId !== null && b.accountId !== accountId) continue;
      if (kind !== null && b.kind !== kind) continue;
      if (scope !== null && b.scope !== scope) continue;
      this._buckets.delete(key);
      count += 1;
    }
    return count;
  }
}
