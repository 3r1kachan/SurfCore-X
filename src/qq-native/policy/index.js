/**
 * Native QQ 写策略 —— 最小但真实的离线模型（W1-09）。
 *
 * 这是纯策略/账本层：不读配置、不连网络、不接触真实 QQ 账号/token、不做持久化文件 I/O。
 * 传输（dispatch）、持久化（persist/store）、时钟（now/clock）、故障（createFaultyDispatch）都由调用方注入。
 *
 * 入口：
 *   - runLedgeredWrite(ledger, request)  —— 唯一允许派发的执行器（prepare → 可能已派发 → dispatch → 回执）
 *   - createSendLedger / SendLedger      —— 写账本（幂等 / 冲突 / 未决写阻断 / 用户处理 unknown / 崩溃恢复）
 *   - createFaultyDispatch               —— 离线故障注入夹具（超时 / 断连 / 拒绝 / 畸形响应）
 *   - RateLimiter                        —— 内存令牌桶（login / read / write 隔离）
 *   - withRetry / decideRetry            —— 只对 failed-before-effect + retryable 重试，unknown 永不重试
 *   - createManualClock                  —— 手动时钟（测试与故障注入用）
 *
 * 接线说明（未在本改动内做）：W1 worker 应在适配器层调用 runLedgeredWrite 并注入真实派发/持久化；
 * 现有 src/qq-native/* 与 src/qq-runtime/* 未改动，本目录尚无任何生产入口 import。
 */

export * from './outcome.js';
export * from './send-ledger.js';
export * from './rate-limit.js';
export * from './retry.js';

/**
 * 手动时钟：now() 返回当前毫秒时间戳；setTimeout / clearTimeout 与标准 setTimeout 同形。
 * advance(ms) 同步触发到期定时器（按到期时间排序）；advanceAsync(ms) 额外冲刷若干轮微任务。
 */
export function createManualClock(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  let current = Number.isFinite(opts.start) ? opts.start : 0;
  let seq = 0;
  const timers = new Map();

  function now() {
    return current;
  }

  function setTimeoutFn(fn, ms = 0, ...args) {
    if (typeof fn !== 'function') throw new TypeError('clock.setTimeout(fn, ms) 需要函数');
    const id = ++seq;
    const delay = typeof ms === 'number' && Number.isFinite(ms) && ms > 0 ? ms : 0;
    timers.set(id, { id, at: current + delay, fn, args });
    return id;
  }

  function clearTimeoutFn(id) {
    timers.delete(id);
  }

  function pendingTimers() {
    return timers.size;
  }

  function advance(ms = 0) {
    if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0) throw new RangeError('clock.advance(ms) 需要 >= 0 的有限毫秒数');
    const target = current + ms;
    for (;;) {
      let next = null;
      for (const t of timers.values()) {
        if (t.at > target) continue;
        if (next === null || t.at < next.at || (t.at === next.at && t.id < next.id)) next = t;
      }
      if (next === null) break;
      timers.delete(next.id);
      current = Math.max(current, next.at);
      next.fn(...next.args);
    }
    current = target;
    return current;
  }

  async function advanceAsync(ms = 0) {
    const at = advance(ms);
    for (let i = 0; i < 8; i += 1) await Promise.resolve();
    return at;
  }

  return { now, setTimeout: setTimeoutFn, clearTimeout: clearTimeoutFn, pendingTimers, advance, advanceAsync };
}
