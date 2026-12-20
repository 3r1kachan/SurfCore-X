/**
 * W1-05 Native worker —— 公共事件清洗（宿主侧最后一道闸）。
 *
 * 子进程事件跨进程边界 → 不可信输入：只认类型白名单，深拷贝限深限节点，
 * 去掉任何名字像凭据的键（token/secret/password/cookie/authorization/credential…）。
 * 即使 worker 将来被替换或出错，宿主也不会把原始令牌/超大对象搬进 runtime。
 *
 * 仅离线/mock：本文件不读 env、不发网络请求。
 */

import { NATIVE_EVENT_TYPES, NATIVE_IPC_LIMITS, isPlainObject, shortText } from './action-map.js';

const MAX_ARRAY_ITEMS = 64;
const MAX_OBJECT_KEYS = 64;
const MAX_NODES = 512;

/** 键名归一化后命中即视为凭据：一律不复制（连占位符都不留）。 */
const SENSITIVE_KEY_PARTS = Object.freeze([
  'token', 'secret', 'password', 'passwd', 'authorization', 'cookie', 'credential', 'privatekey', 'apikey',
]);

/** 明确允许透传的会话状态字符串（防注入奇怪状态到宿主 UI）。 */
const SESSION_STATE_PATTERN = /^[A-Za-z][A-Za-z0-9_-]{0,31}$/;

export function isSensitiveKey(key) {
  const normalized = String(key).replace(/[_-]/g, '').toLowerCase();
  return SENSITIVE_KEY_PARTS.some((part) => normalized.includes(part));
}

function sanitizeValue(value, depth, state, limits) {
  if (state.nodes >= MAX_NODES) {
    state.truncated = true;
    return null;
  }
  state.nodes += 1;
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') {
    return value.length > limits.maxStringLength ? `${value.slice(0, limits.maxStringLength)}…` : value;
  }
  if (depth >= limits.maxDepth) {
    state.truncated = true;
    return '[truncated]';
  }
  if (Array.isArray(value)) {
    const out = [];
    for (const item of value.slice(0, MAX_ARRAY_ITEMS)) {
      out.push(sanitizeValue(item, depth + 1, state, limits));
    }
    if (value.length > MAX_ARRAY_ITEMS) state.truncated = true;
    return out;
  }
  if (isPlainObject(value)) {
    const out = {};
    let count = 0;
    for (const [key, item] of Object.entries(value)) {
      if (count >= MAX_OBJECT_KEYS) { state.truncated = true; break; }
      if (typeof key !== 'string' || key.length === 0 || key.length > limits.maxKeyLength) continue;
      if (isSensitiveKey(key)) continue;
      out[key] = sanitizeValue(item, depth + 1, state, limits);
      count += 1;
    }
    return out;
  }
  return null; // 函数/符号/Date 等一律不跨边界
}

/**
 * 清洗一个 worker 事件。返回 `{type, payload}` 或 null（非法就丢弃，绝不抛）。
 * 注意：`payload` 永远是新对象，宿主可以安全地 emit 给监听者。
 */
export function sanitizeWorkerEvent(event, limits = NATIVE_IPC_LIMITS) {
  try {
    if (!isPlainObject(event)) return null;
    if (typeof event.type !== 'string' || !NATIVE_EVENT_TYPES.includes(event.type)) return null;
    const state = { nodes: 0, truncated: false };
    const payload = sanitizeValue(event.payload, 0, state, limits);
    return { type: event.type, payload: payload ?? null };
  } catch {
    return null;
  }
}

/**
 * 从 worker 事件 payload 提取会话状态（仅允许简单标识符，长度 ≤32）。
 * W1-05 只用于更新 `sessionState`，绝不把它当 online/good 的证据。
 */
export function extractSessionState(payload) {
  if (!isPlainObject(payload)) return null;
  const candidate = payload.sessionState ?? payload.state;
  if (typeof candidate !== 'string' || !SESSION_STATE_PATTERN.test(candidate)) return null;
  return candidate;
}

/** 对 stderr 诊断尾巴做同样的脱敏 + 截断（只用于内部错误说明，不进公共事件原文）。 */
export function sanitizeDiagnosticText(value, maxLength = 500) {
  let text = shortText(value ?? '', maxLength * 2);
  text = text.replace(/(token|secret|password|cookie|authorization)\s*[:=]\s*[^\s,;]+/gi, '$1=********');
  return text.length > maxLength ? `${text.slice(0, maxLength)}…` : text;
}
