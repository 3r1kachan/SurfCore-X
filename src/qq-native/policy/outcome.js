/**
 * Native QQ 写策略 —— outcome 三态、sideEffect 与结构化失败（纯函数，无 I/O / 无网络）。
 *
 * 契约（docs/plans/qq-native-contract-and-acceptance.md §1.9 / 首部第 3 条）：
 *   写操作只承认三种终态：confirmed / failed-before-effect / unknown。
 *   - confirmed：远端明确成功，才有回执；
 *   - failed-before-effect：明确未过派发边界 / 远端明确拒绝 → 未生效，可安全重试；
 *   - unknown：越过派发边界后超时、断连、无明确响应 → 可能已生效，永不自动重试。
 */

export const WRITE_OUTCOMES = Object.freeze({
  CONFIRMED: 'confirmed',
  FAILED_BEFORE_EFFECT: 'failed-before-effect',
  UNKNOWN: 'unknown',
});

export const TERMINAL_OUTCOMES = Object.freeze(Object.values(WRITE_OUTCOMES));

/** 策略层用到的错误码（契约统一前缀 QQ_RUNTIME_*；Native 账本自有码用 QQ_NATIVE_*）。 */
export const POLICY_CODES = Object.freeze({
  INVALID_PARAMS: 'QQ_RUNTIME_INVALID_PARAMS',
  CONFIRM_REQUIRED: 'QQ_RUNTIME_CONFIRM_REQUIRED',
  POLICY_BLOCKED: 'QQ_RUNTIME_POLICY_BLOCKED',
  RESULT_UNKNOWN: 'QQ_RUNTIME_RESULT_UNKNOWN',
  COMMIT_TIMEOUT: 'QQ_RUNTIME_COMMIT_TIMEOUT',
  RATE_LIMITED: 'QQ_RUNTIME_RATE_LIMITED',
  REQUEST_FAILED: 'QQ_RUNTIME_REQUEST_FAILED',
  TIMEOUT: 'QQ_RUNTIME_TIMEOUT',
  CANCELLED: 'QQ_RUNTIME_CANCELLED',
  INVALID_RESPONSE: 'QQ_RUNTIME_INVALID_RESPONSE',
  UPSTREAM_ERROR: 'QQ_RUNTIME_UPSTREAM_ERROR',
  BACKEND_DISCONNECTED: 'QQ_RUNTIME_BACKEND_DISCONNECTED',
  // Native 写账本专属（QQ_NATIVE_* 前缀沿用 src/qq-native/capabilities.js 的 NATIVE_CODES 约定）。
  WRITE_BLOCKED: 'QQ_NATIVE_WRITE_BLOCKED',
  OPERATION_CONFLICT: 'QQ_NATIVE_OPERATION_CONFLICT',
  OPERATION_IN_PROGRESS: 'QQ_NATIVE_OPERATION_IN_PROGRESS',
  LEDGER_PERSIST_FAILED: 'QQ_NATIVE_LEDGER_PERSIST_FAILED',
  LEDGER_NOT_FOUND: 'QQ_NATIVE_LEDGER_NOT_FOUND',
  LEDGER_STATE: 'QQ_NATIVE_LEDGER_STATE',
  LEDGER_RECOVERED_PREPARED: 'QQ_NATIVE_LEDGER_RECOVERED_PREPARED',
  LEDGER_USER_VERIFIED_NOT_SENT: 'QQ_NATIVE_LEDGER_USER_VERIFIED_NOT_SENT',
});

/** unknown 的默认可行动提示（给用户/UI 看；不要改成"请重试"）。 */
export const UNKNOWN_HINT =
  '结果未知：该操作可能已经生效。请先在 QQ 客户端核对实际结果，不要自动重试；确认后由用户显式确认并使用新的 operationId 重发。';

/** failed-before-effect 的默认提示：未过派发边界，可安全重试。 */
export const FAILED_BEFORE_EFFECT_HINT = '未产生副作用；请修正原因后使用新的 operationId 重试。';

const MAX_TEXT = 600;

function clipText(value, fallback) {
  if (typeof value !== 'string') return fallback;
  const t = value.trim();
  if (!t) return fallback;
  return t.length > MAX_TEXT ? `${t.slice(0, MAX_TEXT)}…` : t;
}

/**
 * 统一失败对象：{ ok:false, code, error, hint, ...extra }。
 * 三者任一为空都会被兜底成非空文案；extra 不能覆盖 ok/code/error/hint。
 */
export function failResult(code, error, hint, extra = undefined) {
  const out = {
    ok: false,
    code: clipText(code, POLICY_CODES.REQUEST_FAILED),
    error: clipText(error, 'Native QQ 写策略执行失败'),
    hint: clipText(hint, '请检查 Native QQ 写策略状态后重试。'),
  };
  if (extra && typeof extra === 'object' && !Array.isArray(extra)) {
    for (const key of Object.keys(extra)) {
      if (key === 'ok' || key === 'code' || key === 'error' || key === 'hint') continue;
      if (extra[key] !== undefined) out[key] = extra[key];
    }
  }
  return out;
}

/** outcome → sideEffect 投影（契约里的 { attempted, known, committed } 三字段）。 */
export function sideEffectForOutcome(outcome) {
  if (outcome === WRITE_OUTCOMES.CONFIRMED) return { attempted: true, known: true, committed: true };
  if (outcome === WRITE_OUTCOMES.FAILED_BEFORE_EFFECT) return { attempted: false, known: true, committed: false };
  if (outcome === WRITE_OUTCOMES.UNKNOWN) return { attempted: true, known: false, committed: null };
  return { attempted: false, known: false, committed: null };
}

export function isTerminalOutcome(value) {
  return typeof value === 'string' && TERMINAL_OUTCOMES.includes(value);
}

export function normalizeOutcome(value) {
  return isTerminalOutcome(value) ? value : null;
}

/** 是否为结果未知（只看 outcome 或统一错误码，不信 retryable 字段）。 */
export function isUnknownOutcome(result) {
  if (!result || typeof result !== 'object') return false;
  return result.outcome === WRITE_OUTCOMES.UNKNOWN || result.code === POLICY_CODES.RESULT_UNKNOWN;
}

// 派发返回/异常里这些 code 无法证明"没生效"：没有明确 outcome/sideEffect 时一律按 unknown 处理。
const AMBIGUOUS_CODES = new Set([
  POLICY_CODES.RESULT_UNKNOWN,
  POLICY_CODES.COMMIT_TIMEOUT,
  POLICY_CODES.TIMEOUT,
  POLICY_CODES.CANCELLED,
  POLICY_CODES.BACKEND_DISCONNECTED,
  POLICY_CODES.UPSTREAM_ERROR,
  POLICY_CODES.INVALID_RESPONSE,
  POLICY_CODES.REQUEST_FAILED,
]);

/**
 * 把 dispatch() 的返回值收敛成内部判定 { outcome, code, error, hint, retryable, receipt }。
 * 优先级：显式 outcome → sideEffect → ok 布尔值/错误码分类。
 * 只有明确"成功"或明确"派发前失败/远端明确拒绝"才不是 unknown。
 */
export function classifyDispatchResult(result, context = {}) {
  const action = clipText(context.action, '写操作');
  const unknown = (code, error, hint) => ({
    outcome: WRITE_OUTCOMES.UNKNOWN,
    code: clipText(code, POLICY_CODES.RESULT_UNKNOWN),
    error: clipText(error, `写操作「${action}」已越过派发边界但未收到明确回执`),
    hint: clipText(hint, UNKNOWN_HINT),
    retryable: false,
    receipt: null,
  });
  const failed = (code, error, hint, retryable) => ({
    outcome: WRITE_OUTCOMES.FAILED_BEFORE_EFFECT,
    code: clipText(code, POLICY_CODES.POLICY_BLOCKED),
    error: clipText(error, `写操作「${action}」被明确拒绝，未生效`),
    hint: clipText(hint, FAILED_BEFORE_EFFECT_HINT),
    retryable: retryable === true,
    receipt: null,
  });
  const ok = (receipt) => ({
    outcome: WRITE_OUTCOMES.CONFIRMED,
    code: null,
    error: null,
    hint: null,
    retryable: false,
    receipt: receipt === undefined ? null : receipt,
  });

  if (result === null || result === undefined || typeof result !== 'object' || Array.isArray(result)) {
    return unknown(
      POLICY_CODES.INVALID_RESPONSE,
      `写操作「${action}」的派发返回不是结构化结果`,
      '无法确认是否生效：请先在 QQ 客户端核对；不要自动重试，确认后使用新的 operationId。',
    );
  }

  const explicit = normalizeOutcome(result.outcome);
  if (explicit === WRITE_OUTCOMES.UNKNOWN) return unknown(result.code, result.error, result.hint);
  if (explicit === WRITE_OUTCOMES.FAILED_BEFORE_EFFECT) {
    return failed(result.code, result.error, result.hint, result.retryable === true);
  }
  if (explicit === WRITE_OUTCOMES.CONFIRMED) return ok(result.receipt ?? result.data ?? null);

  const se = result.sideEffect;
  if (se && typeof se === 'object') {
    if (se.known === false) return unknown(result.code, result.error, result.hint);
    if (se.known === true && se.committed === true) return ok(result.receipt ?? result.data ?? null);
    if (se.known === true && se.committed === false) {
      return failed(result.code, result.error, result.hint, result.retryable === true);
    }
  }

  if (result.ok === true) return ok(result.receipt ?? result.data ?? null);
  if (result.ok === false) {
    const code = typeof result.code === 'string' && result.code.trim() ? result.code.trim() : POLICY_CODES.REQUEST_FAILED;
    // 显式未知码不看 retryable；其它"模糊传输码"也一律 unknown（写后不得自动重试）。
    if (code === POLICY_CODES.RESULT_UNKNOWN || AMBIGUOUS_CODES.has(code)) {
      return unknown(code, result.error, result.hint);
    }
    return failed(code, result.error, result.hint, result.retryable === true);
  }
  return unknown(POLICY_CODES.INVALID_RESPONSE, `写操作「${action}」的派发返回缺少 ok/outcome 判定`, UNKNOWN_HINT);
}

/**
 * dispatch() 在派发边界之后抛出异常（网络重置、超时异常等）→ 一律 unknown，retryable=false。
 */
export function classifyDispatchError(error, context = {}) {
  const action = clipText(context.action, '写操作');
  const raw =
    error && typeof error.message === 'string'
      ? error.message.trim()
      : typeof error === 'string'
        ? error.trim()
        : '';
  const reason = raw ? (raw.length > 300 ? `${raw.slice(0, 300)}…` : raw) : '未知异常';
  return {
    outcome: WRITE_OUTCOMES.UNKNOWN,
    code: POLICY_CODES.RESULT_UNKNOWN,
    error: `写操作「${action}」在派发后抛出异常：${reason}`,
    hint: UNKNOWN_HINT,
    retryable: false,
    receipt: null,
  };
}
