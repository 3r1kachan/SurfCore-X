/**
 * Native QQ 脱敏辅助（日志 / 诊断 / 错误消息统一走这里）。
 *
 * 覆盖：
 *  - 键名：token / cookie / password / authorization / qr 内容 / 验证码 code / 凭据密钥等 → [REDACTED]；
 *  - 已知秘密值：调用方登记过的明文（当前会话用过的 token/cookie 等）在任何字符串里都被替换；
 *  - UIN / QQ 号 / 账号 id：数值与文本里的完整号码都按 `12*****89` 形态脱敏；
 *  - 形如 `Bearer <token>`、`?token=...`、`password=...` 的自由文本。
 *
 * 刻意保留结构化错误码（如 `QQ_NATIVE_TIMEOUT` / `CREDENTIAL_UNAVAILABLE`）：
 * 键名恰好是 `code` 时，只有“非结构化错误码”的值才会被脱敏（验证码通常是 6 位数字）。
 * 同样保留 `qrId`（契约明确它不是凭据）。
 *
 * 安全声明：脱敏只是兜底，绝不能把未脱敏对象直接写入日志是调用方的第一责任。
 */

export const REDACTED = '[REDACTED]';

const SECRET_KEY_RE = /(?:token|cookie|password|passwd|pwd|secret|authorization|credential|private_?key|api_?key|session_?key|access_?key|wrapped_?key|data_?key|aes_?key|master_?key)/i;

const QR_SAFE_KEYS = new Set([
  'qr_id', 'qr_status', 'qr_state', 'qr_version', 'qr_attempt', 'qr_ttl', 'qr_expires', 'qr_expires_at', 'qr_expiresat',
]);

const IDENTIFIER_KEY_RE = /^(?:uin|qq|qq_number|qq_uin|self_id|user_id|sender_id|owner_id|group_id|peer_id|buddy_id|member_id|operator_id|account_id|accountid)$/;

/** camelCase / kebab-case → snake_case 小写，便于键名规则匹配。 */
export function normalizeSensitiveKeyName(key) {
  return String(key)
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[\s-]+/g, '_')
    .toLowerCase();
}

function isVerificationCodeKey(k) {
  if (k === 'code') return true;
  if (/(?:verification|verify|sms|auth|login|otp|pass)_?code$/.test(k)) return true;
  if (/^code_(?:verification|verify|sms|auth|login)$/.test(k)) return true;
  return false;
}

/**
 * 键名分类：'secret' | 'code' | 'identifier' | null。
 * `secret` 整值替换为 [REDACTED]；`code` 仅值不像结构化错误码时替换；
 * `identifier` 用 redactUin 脱敏。
 */
export function classifySensitiveKey(rawKey) {
  if (typeof rawKey !== 'string' || !rawKey) return null;
  const k = normalizeSensitiveKeyName(rawKey);
  if (k === 'credential_ref' || k === 'credentialref') return null;
  if (SECRET_KEY_RE.test(k)) return 'secret';
  if (k === 'auth' || k === 'authentication') return 'secret';
  if (k === 'qr' || k.startsWith('qr_') || k.endsWith('_qr')) {
    if (!QR_SAFE_KEYS.has(k)) return 'secret';
  }
  if (isVerificationCodeKey(k)) return 'code';
  if (IDENTIFIER_KEY_RE.test(k)) return 'identifier';
  return null;
}

/**
 * 是否是结构化错误码（用于在键名恰为 `code` 时避免把 `QQ_NATIVE_*` 也涂掉）。
 * 只认带下划线的大写下划线串或本仓已知前缀。
 */
export function isStructuredErrorCode(value) {
  if (typeof value !== 'string') return false;
  const v = value.trim();
  if (!v) return false;
  return /^(?:QQ_|CREDENTIAL_|DPAPI_|NATIVE_|SECRET_|STORE_)[A-Z0-9_]+$/.test(v) || /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+$/.test(v);
}

/**
 * 脱敏 UIN / QQ 号 / 账号 id：保留首尾各 2 位，中间用 * 代替。
 * 例：'123456789' → '12*****89'；短值也不返回原值。
 */
export function redactUin(value) {
  const s = value === null || value === undefined ? '' : String(value).trim();
  if (!s) return '';
  const chars = Array.from(s);
  if (chars.length <= 2) return '*'.repeat(Math.max(1, chars.length));
  if (chars.length <= 4) return `${chars[0]}${'*'.repeat(chars.length - 2)}${chars[chars.length - 1]}`;
  const middle = '*'.repeat(Math.max(3, chars.length - 4));
  return `${chars.slice(0, 2).join('')}${middle}${chars.slice(-2).join('')}`;
}

/** 向下取整到可见字符的脱敏，用于账号别名（非纯数字）也隐藏中段。 */
export function redactIdentifier(value) {
  return redactUin(value);
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function collectSecrets(options) {
  const out = [];
  const add = (value) => {
    if (typeof value === 'string' && value.length > 0 && !out.includes(value)) out.push(value);
  };
  const src = options && options.secrets;
  if (Array.isArray(src)) src.forEach(add);
  else if (src instanceof Set) for (const s of src) add(s);
  return out.sort((a, b) => b.length - a.length);
}

function collectUins(options) {
  const out = [];
  const add = (value) => {
    if (value === null || value === undefined) return;
    const s = String(value).trim();
    if (s && !out.includes(s)) out.push(s);
  };
  const src = options && options.uins;
  if (Array.isArray(src)) src.forEach(add);
  else if (src instanceof Set) for (const u of src) add(u);
  return out.sort((a, b) => b.length - a.length);
}

const ASSIGNMENT_KEYS = 'access_token|refresh_token|id_token|token|cookie|password|passwd|pwd|authorization|secret|client_secret|api_key|apikey|qr_code|qr_data|qr_url|qrcode|code';

const ASSIGNMENT_RE = new RegExp(
  `(["']?)\\b(${ASSIGNMENT_KEYS})\\b\\1(\\s*[:=]\\s*)("[^"]*"|'[^']*'|[^\\s,;&]+)`,
  'gi',
);

/**
 * 自由文本脱敏。options.secrets 为已知秘密字符串列表（按长度倒序做字面替换），
 * options.uins 为已知 UIN / QQ 号列表（按数字边界替换成 redactUin 形态）。
 */
export function redactString(input, options = {}) {
  let text = String(input);
  const opts = options && typeof options === 'object' ? options : {};
  for (const secret of collectSecrets(opts)) text = text.split(secret).join(REDACTED);
  for (const uin of collectUins(opts)) {
    if (!uin) continue;
    try {
      text = text.replace(new RegExp(`(?<!\\d)${escapeRegExp(uin)}(?!\\d)`, 'g'), redactUin(uin));
    } catch {
      text = text.split(uin).join(redactUin(uin));
    }
  }
  // Authorization 头先于通用赋值规则处理，避免只把 "Bearer" 这个词换掉而把后面的令牌留下。
  text = text.replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{4,}/gi, (_m, scheme) => `${scheme} ${REDACTED}`);
  // Cookie 头整行处理（`Cookie: a=b; c=d` 只匹配第一个 value 是不够的）。
  text = text.replace(/(^|[\r\n])([ \t]*(?:set-)?cookie[ \t]*[:=][ \t]*)[^\r\n]*/gi, (_m, lead, prefix) => `${lead}${prefix}${REDACTED}`);
  // URL query 里的敏感参数。
  text = text.replace(
    /([?&](?:access_token|refresh_token|id_token|token|cookie|password|passwd|authorization|code|key|api_key|secret|qr|qr_code|ticket|sig|signature)=)([^&#\s]+)/gi,
    (_m, prefix) => `${prefix}${REDACTED}`,
  );
  // key=value / key: value / "key":"value" 形态。
  text = text.replace(ASSIGNMENT_RE, (match, openQuote, key, sep, value) => {
    const bare = value.length >= 2 && (value[0] === '"' || value[0] === "'") && value[value.length - 1] === value[0]
      ? value.slice(1, -1)
      : value;
    if (key.toLowerCase() === 'code' && isStructuredErrorCode(bare)) return match;
    const quote = value[0] === '"' || value[0] === "'" ? value[0] : '';
    return `${openQuote}${key}${openQuote}${sep}${quote}${REDACTED}${quote}`;
  });
  return text;
}

function stripQuotes(value) {
  if (typeof value !== 'string') return value;
  if (value.length >= 2 && (value[0] === '"' || value[0] === "'") && value[value.length - 1] === value[0]) {
    return value.slice(1, -1);
  }
  return value;
}

function redactValue(value, state, depth) {
  if (value === null) return null;
  const type = typeof value;
  if (type === 'string') return redactString(value, state);
  if (type === 'number' || type === 'boolean') return value;
  if (type === 'bigint') return redactString(value.toString(), state);
  if (type === 'undefined') return undefined;
  if (type === 'function') return '[Function]';
  if (type === 'symbol') return String(value);
  if (depth > 16) return '[Truncated]';
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value)) return `[Buffer ${value.length} bytes]`;
  if (value instanceof Error) {
    const out = {
      name: value.name || 'Error',
      message: redactString(value.message || '', state),
    };
    if (value.code !== undefined) {
      out.code = typeof value.code === 'string' && isStructuredErrorCode(value.code) ? value.code : REDACTED;
    }
    if (value.hint !== undefined) out.hint = redactString(String(value.hint), state);
    if (state.includeStack && value.stack) out.stack = redactString(value.stack, state);
    return out;
  }
  if (state.seen.has(value)) return '[Circular]';
  state.seen.set(value, true);
  try {
    if (Array.isArray(value)) return value.map((item) => redactValue(item, state, depth + 1));
    if (value instanceof Map) {
      const out = {};
      for (const [k, v] of value) out[String(k)] = redactValue(v, state, depth + 1);
      return out;
    }
    if (value instanceof Set) return [...value].map((item) => redactValue(item, state, depth + 1));
    const out = {};
    for (const key of Object.keys(value)) {
      const cls = classifySensitiveKey(key);
      let v;
      try {
        v = value[key];
      } catch {
        out[key] = '[Unreadable]';
        continue;
      }
      if (cls === 'secret') out[key] = REDACTED;
      else if (cls === 'identifier') {
        out[key] = typeof v === 'string' || typeof v === 'number' ? redactUin(v) : REDACTED;
      } else if (cls === 'code') {
        out[key] = typeof v === 'string' && isStructuredErrorCode(v) ? v : REDACTED;
      } else out[key] = redactValue(v, state, depth + 1);
    }
    return out;
  } finally {
    state.seen.delete(value);
  }
}

/**
 * 深拷贝并脱敏任意可序列化值。返回新对象，不修改原值；
 * 循环引用变成 '[Circular]'，Error 变成 {name,message,code?,hint?}。
 *
 * @param {*} value
 * @param {{secrets?: string[], uins?: Array<string|number>, includeStack?: boolean}} [options]
 */
export function redact(value, options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const state = {
    secrets: collectSecrets(opts),
    uins: collectUins(opts),
    seen: new WeakMap(),
    includeStack: opts.includeStack === true,
  };
  return redactValue(value, state, 0);
}

/**
 * 有状态的脱敏器：登记当前会话已知的秘密值与 UIN，之后每次 redact / redactString 都生效。
 */
export class Redactor {
  #secrets = new Set();
  #uins = new Set();

  constructor(options = {}) {
    const opts = options && typeof options === 'object' ? options : {};
    if (Array.isArray(opts.secrets)) for (const s of opts.secrets) this.addSecret(s);
    if (Array.isArray(opts.uins)) for (const u of opts.uins) this.addUin(u);
  }

  addSecret(value) {
    if (Array.isArray(value)) {
      for (const v of value) this.addSecret(v);
      return this;
    }
    if (typeof value === 'string' && value.length > 0) this.#secrets.add(value);
    return this;
  }

  removeSecret(value) {
    this.#secrets.delete(value);
    return this;
  }

  addUin(value) {
    if (value === null || value === undefined) return this;
    const s = String(value).trim();
    if (s) this.#uins.add(s);
    return this;
  }

  removeUin(value) {
    this.#uins.delete(String(value).trim());
    return this;
  }

  clear() {
    this.#secrets.clear();
    this.#uins.clear();
    return this;
  }

  listSecrets() {
    return [...this.#secrets];
  }

  listUins() {
    return [...this.#uins];
  }

  get secretCount() {
    return this.#secrets.size;
  }

  get uinCount() {
    return this.#uins.size;
  }

  redactString(text) {
    return redactString(text, { secrets: [...this.#secrets], uins: [...this.#uins] });
  }

  redact(value, options = {}) {
    return redact(value, { ...options, secrets: [...this.#secrets], uins: [...this.#uins] });
  }
}

export function createRedactor(options = {}) {
  return new Redactor(options);
}
