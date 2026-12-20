/**
 * Native QQ 凭据仓共享基元：错误类型、错误码、凭据键/秘密值规范化。
 *
 * 这一层不做任何平台 I/O，也不含任何日志输出；dpapi.js / memory.js / secret-store.js
 * 共用同一套输入校验与错误形状，避免两个实现漂移。
 *
 * 失败形状遵循契约：`{ok:false, code, error, hint}`；SecretStoreError 抛出时带
 * `code / hint / reason`，`toResult()` 只给四字段（不夹带明文、密文或底层错误）。
 */

/** 凭据仓错误码。契约 §1.11 明确要求解锁类失败使用 CREDENTIAL_UNAVAILABLE。 */
export const CREDENTIAL_CODES = Object.freeze({
  /** 凭据不可用：DPAPI/PowerShell 失败、解密/完整性校验失败、库文件损坏、禁止回退时。 */
  UNAVAILABLE: 'CREDENTIAL_UNAVAILABLE',
  /** 要轮换的凭据不存在。 */
  NOT_FOUND: 'CREDENTIAL_NOT_FOUND',
  /** 调用参数不合法（键/值/generation）。 */
  INVALID_ARGUMENT: 'CREDENTIAL_INVALID_ARGUMENT',
  /** 凭据值超过上限（256 KiB UTF-8 JSON）。 */
  TOO_LARGE: 'CREDENTIAL_TOO_LARGE',
  /** 读写凭据库文件的 I/O 失败。 */
  STORE_READ_FAILED: 'CREDENTIAL_STORE_READ_FAILED',
  STORE_WRITE_FAILED: 'CREDENTIAL_STORE_WRITE_FAILED',
  /** 在 await init()/createSecretStore() 之前调用了同步读取接口。 */
  NOT_READY: 'CREDENTIAL_STORE_NOT_READY',
});

/** 契约 §1.11 指定的解锁失败 hint。 */
export const CREDENTIAL_UNAVAILABLE_HINT = '重新登录该账号，或确认当前 Windows 用户未变。';

/** 单个凭据值 JSON 化后的字节上限（避免把大对象/媒体塞进凭据仓）。 */
export const MAX_CREDENTIAL_VALUE_BYTES = 256 * 1024;

/**
 * 凭据仓的结构化错误。
 * - `message`：给人看的说明（不含秘密、不含密文、不含底层 stderr）。
 * - `code`：机器可读（CREDENTIAL_*）。
 * - `hint`：下一步该做什么（非空）。
 * - `reason`：内部细分原因（不含秘密），用于测试与诊断。
 */
export class SecretStoreError extends Error {
  constructor(code, message, hint, options = {}) {
    super(typeof message === 'string' && message.trim() ? message : '凭据仓操作失败');
    this.name = 'SecretStoreError';
    this.ok = false;
    this.code = typeof code === 'string' && code ? code : CREDENTIAL_CODES.UNAVAILABLE;
    this.hint = typeof hint === 'string' && hint.trim() ? hint : '请重试；若仍失败请重新登录该账号。';
    if (options && typeof options.reason === 'string' && options.reason) this.reason = options.reason;
  }

  /** 严格四字段失败对象（ok/code/error/hint），可直接交给 UI 或 Result 通道。 */
  toResult() {
    return { ok: false, code: this.code, error: this.message, hint: this.hint };
  }

  /** JSON.stringify(err) 只会得到四字段，不会带 stack/密文/底层错误。 */
  toJSON() {
    return this.toResult();
  }
}

/** 兼容别名。 */
export const CredentialStoreError = SecretStoreError;

/**
 * 规范化凭据键（accountRef / accountId）。允许数字（转成字符串）与任意非控制字符，
 * 1~256 字符；不允许空串、首尾空白差异导致的歧义。
 */
export function normalizeCredentialKey(key) {
  let raw = key;
  if (typeof raw === 'number' && Number.isFinite(raw)) raw = String(raw);
  if (typeof raw !== 'string') {
    throw new SecretStoreError(
      CREDENTIAL_CODES.INVALID_ARGUMENT,
      '凭据键必须是字符串（accountRef 或账号 id）。',
      '传入非空字符串作为凭据键（1~256 字符）。',
    );
  }
  const id = raw.trim();
  if (!id) {
    throw new SecretStoreError(
      CREDENTIAL_CODES.INVALID_ARGUMENT,
      '凭据键不能为空。',
      '传入非空字符串作为凭据键（例如 "acct-a" 或 credentialRef）。',
    );
  }
  if (id.length > 256) {
    throw new SecretStoreError(
      CREDENTIAL_CODES.INVALID_ARGUMENT,
      '凭据键过长（最多 256 字符）。',
      '改用较短的 accountRef 作为凭据键。',
    );
  }
  if (/[\u0000-\u001f\u007f]/.test(id)) {
    throw new SecretStoreError(
      CREDENTIAL_CODES.INVALID_ARGUMENT,
      '凭据键不能包含控制字符（换行/制表符等）。',
      '使用账号 id 或 credentialRef 作为凭据键，不要拼接日志文本。',
    );
  }
  return id;
}

/**
 * 把一个可 JSON 序列化的秘密值序列化成字符串（复制的唯一真源）。
 * 拒绝 undefined/null（删除请用 delete），拒绝不可序列化值（BigInt/循环引用/函数顶层值），
 * 超过 MAX_CREDENTIAL_VALUE_BYTES 直接拒绝。
 */
export function serializeCredentialValue(value) {
  if (value === undefined || value === null) {
    throw new SecretStoreError(
      CREDENTIAL_CODES.INVALID_ARGUMENT,
      '凭据值不能为空（undefined/null）。',
      '传入可 JSON 序列化的对象或字符串；删除凭据请调用 delete(key)。',
    );
  }
  let text;
  try {
    text = JSON.stringify(value);
  } catch {
    throw new SecretStoreError(
      CREDENTIAL_CODES.INVALID_ARGUMENT,
      '凭据值不可 JSON 序列化（例如含循环引用或 BigInt）。',
      '只把可序列化的纯数据（token/cookie 等字符串或普通对象）放入凭据仓。',
    );
  }
  if (typeof text !== 'string') {
    throw new SecretStoreError(
      CREDENTIAL_CODES.INVALID_ARGUMENT,
      '凭据值不可 JSON 序列化。',
      '传入对象/字符串/数字/布尔值；不要传函数或 Symbol。',
    );
  }
  if (Buffer.byteLength(text, 'utf8') > MAX_CREDENTIAL_VALUE_BYTES) {
    throw new SecretStoreError(
      CREDENTIAL_CODES.TOO_LARGE,
      `凭据值超过上限（${MAX_CREDENTIAL_VALUE_BYTES} 字节 JSON）。`,
      '只保存登录凭据；媒体、二维码原图、聊天记录等不要写进凭据仓。',
    );
  }
  return text;
}

/** 反序列化凭据值（调用方保证 text 来自本仓）。 */
export function parseCredentialValue(text) {
  return JSON.parse(text);
}

/** 校验并深拷贝一个凭据值（保持与写入时相同的 JSON 语义）。 */
export function cloneCredentialValue(value) {
  return JSON.parse(serializeCredentialValue(value));
}

/** generation 选项归一：当前代（默认）或上一代（轮换后回滚用）。 */
export function normalizeCredentialGeneration(options) {
  const g = options && typeof options === 'object' ? options.generation : undefined;
  if (g === undefined || g === null || g === 'current' || g === 'active') return 'current';
  if (g === 'previous' || g === 'inactive') return 'previous';
  throw new SecretStoreError(
    CREDENTIAL_CODES.INVALID_ARGUMENT,
    'generation 只支持 "current" 或 "previous"。',
    '不传 generation 或传 current 读取当前凭据；previous 只在轮换后回滚时使用。',
  );
}

/** 把 now() 的返回值（毫秒数 / Date / 可解析字符串）转成 ISO 字符串。 */
export function isoNow(nowFn = () => Date.now()) {
  let value;
  try {
    value = typeof nowFn === 'function' ? nowFn() : nowFn;
  } catch {
    value = Date.now();
  }
  let date;
  if (value instanceof Date) date = value;
  else if (typeof value === 'number') date = new Date(value);
  else if (typeof value === 'string') date = new Date(value);
  else date = new Date();
  if (Number.isNaN(date.getTime())) date = new Date();
  return date.toISOString();
}
