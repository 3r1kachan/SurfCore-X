// 桌面页统一请求层：所有请求都走相对路径 /dsh-surfcore/api/...，不硬编码宿主端口。
// 失败必须可行动：错误对象带 code / error / hint，界面根据这些字段展示，不静默。
export const API = '/dsh-surfcore/api';

export class ApiError extends Error {
  constructor({ code = '', error = '请求失败', hint = '', status = 0 } = {}) {
    super(error + (hint ? `（${hint}）` : ''));
    this.name = 'ApiError';
    this.code = code;
    this.detail = error;
    this.hint = hint;
    this.status = status;
  }
}

/** 把任意异常整理成 { code, error, hint }，保证 hint 永远非空（UI 必须能给出下一步）。 */
export function toErrorView(cause, fallback = '请求失败') {
  if (cause instanceof ApiError) {
    return {
      code: cause.code || '',
      error: cause.detail || cause.message || fallback,
      hint: cause.hint || '请稍后重试；若仍失败，请查看桌面宿主日志。',
    };
  }
  if (cause && typeof cause === 'object' && (cause.error || cause.code || cause.hint)) {
    return {
      code: cause.code ? String(cause.code) : '',
      error: typeof cause.error === 'string' ? cause.error : cause.message || fallback,
      hint: cause.hint ? String(cause.hint) : '请稍后重试；若仍失败，请查看桌面宿主日志。',
    };
  }
  return {
    code: '',
    error: cause && cause.message ? String(cause.message) : String(cause ?? fallback),
    hint: '请稍后重试；若仍失败，请查看桌面宿主日志。',
  };
}

function networkError(cause) {
  return new ApiError({
    code: 'client.network',
    error: `无法连接 SurfCore 接口：${cause && cause.message ? cause.message : String(cause)}`,
    hint: '确认 SurfCore 桌面宿主正在运行，然后点击「刷新」重试。',
  });
}

async function readJson(res) {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

function checkResponse(res, data) {
  if (!res.ok || !data || data.ok === false) {
    const status = res.status || 0;
    throw new ApiError({
      status,
      code: data && data.code ? String(data.code) : `http.${status || 'error'}`,
      error:
        data && data.error
          ? String(data.error)
          : `接口返回 HTTP ${status}${res.statusText ? ' ' + res.statusText : ''}`,
      hint: data && data.hint ? String(data.hint) : '点击「刷新」重试；若仍失败，查看桌面宿主日志。',
    });
  }
  return data;
}

export async function getJson(url, { signal } = {}) {
  let res;
  try {
    res = await fetch(url, {
      headers: { accept: 'application/json' },
      cache: 'no-store',
      signal,
    });
  } catch (cause) {
    if (cause && cause.name === 'AbortError') throw cause;
    throw networkError(cause);
  }
  const data = await readJson(res);
  return checkResponse(res, data);
}

export async function postJson(url, body) {
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(body ?? {}),
    });
  } catch (cause) {
    throw networkError(cause);
  }
  const data = await readJson(res);
  return checkResponse(res, data);
}

/** 任意值 → 可安全交给 React 的字符串（对象走 JSON，不产生 [object Object]）。 */
export function displayText(value, fallback = '—') {
  if (value === null || value === undefined || value === '') return fallback;
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') return String(value);
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    try {
      return String(value);
    } catch {
      return fallback;
    }
  }
}

/** 安全 JSON.stringify（循环引用 / BigInt 不炸页面）。 */
export function safeJson(value) {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    try {
      return String(value);
    } catch {
      return '[无法序列化]';
    }
  }
}

/** 时间戳/ISO 字符串/秒或毫秒数字 → 毫秒；无法解析返回 NaN。 */
export function toMs(value) {
  if (value === null || value === undefined || value === '') return NaN;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return NaN;
    return value < 1e12 ? value * 1000 : value;
  }
  if (typeof value === 'string') {
    const s = value.trim();
    if (/^\d+$/.test(s)) {
      const n = Number(s);
      return n < 1e12 ? n * 1000 : n;
    }
    const t = Date.parse(s);
    return Number.isNaN(t) ? NaN : t;
  }
  return NaN;
}

const pad2 = (n) => String(n).padStart(2, '0');

/** 本地时间 YYYY-MM-DD HH:mm:ss；解析失败回退原字符串（still 可读）。 */
export function formatTime(value) {
  if (value === null || value === undefined || value === '') return '—';
  const ms = toMs(value);
  if (!Number.isFinite(ms)) return displayText(value);
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return displayText(value);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

/** 只要时分秒（“上次更新”这类用）。 */
export function formatClock(value) {
  const ms = typeof value === 'number' ? value : toMs(value);
  if (!Number.isFinite(ms)) return '—';
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '—';
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}
