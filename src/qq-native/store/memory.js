/**
 * 纯内存凭据仓（不落盘）。
 *
 * 两种用途：
 *  1. 明确选择仅内存（`mode: 'memory'`）——进程退出即丢失；
 *  2. DPAPI 不可用 / 非 Windows 平台时的自动回退——`degraded: true`、`persistent: false`，
 *     `status().warnings` 明确告诉调用方「重启后需重新登录」。回退永远不会写文件，
 *     即使磁盘上已有旧凭据库也不会读取或覆盖。
 *
 * 与 SecretStore（DPAPI 文件实现）共享同一套 put/get/rotate/delete/list/describe 语义：
 * 每个 key 保留 current + 至多一个 inactive 的 previous（轮换后回滚用）。
 * 这里保存的是值的深拷贝；不会输出任何明文/秘密到状态、描述符或事件里。
 */

import { randomBytes } from 'node:crypto';
import {
  CREDENTIAL_CODES,
  SecretStoreError,
  normalizeCredentialKey,
  normalizeCredentialGeneration,
  serializeCredentialValue,
  isoNow,
} from './common.js';
import { redactUin } from './redact.js';

const MEMORY_MECHANISM = 'memory';
const SCHEMA_VERSION = 1;

export const MEMORY_DEGRADED_WARNING = '仅内存模式：凭据不持久化，进程退出/重启后需重新登录该账号。';
export const MEMORY_FALLBACK_DEFAULT_HINT = 'DPAPI 不可用，已回退到仅内存；重启后需重新登录该账号。';

function normalizeWarnings(input) {
  const out = [];
  if (Array.isArray(input)) {
    for (const w of input) if (typeof w === 'string' && w.trim()) out.push(w);
  }
  return out;
}

function toClone(value) {
  return JSON.parse(JSON.stringify(value));
}

export class MemorySecretStore {
  constructor(options = {}) {
    const opts = options && typeof options === 'object' ? options : {};
    this.mechanism = MEMORY_MECHANISM;
    this.storeName = opts.storeName || 'memory';
    this.platform = opts.platform || process.platform;
    this.now = typeof opts.now === 'function' ? opts.now : () => Date.now();
    this.degradedReason = typeof opts.degradedReason === 'string' && opts.degradedReason
      ? opts.degradedReason
      : 'memory-only-requested';
    this.degradedDetail = typeof opts.degradedDetail === 'string' && opts.degradedDetail ? opts.degradedDetail : undefined;
    const warn = normalizeWarnings(opts.warnings);
    if (!warn.includes(MEMORY_DEGRADED_WARNING)) warn.push(MEMORY_DEGRADED_WARNING);
    this.warnings = warn;
    this.onEvent = typeof opts.onEvent === 'function' ? opts.onEvent : null;
    this.initialized = true;
    this.closed = false;
    /** @type {Map<string, {current: any, previous: any|null}>} */
    this.entries = new Map();
    this.updatedAt = null;
  }

  #emit(event) {
    if (!this.onEvent) return;
    try {
      this.onEvent(event);
    } catch {
      // 事件观察者失败不影响凭据仓；事件本身只有元数据。
    }
  }

  #assertOpen() {
    if (this.closed) {
      throw new SecretStoreError(
        CREDENTIAL_CODES.UNAVAILABLE,
        '仅内存凭据仓已关闭。',
        '重新创建凭据仓并重新登录该账号；内存模式重启后不可恢复。',
        { reason: 'store-closed' },
      );
    }
  }

  async init() {
    this.#assertOpen();
    return this;
  }

  status() {
    const entries = this.entries.size;
    return {
      ok: true,
      initialized: this.initialized,
      closed: this.closed,
      mechanism: this.mechanism,
      store: this.storeName,
      degraded: true,
      persistent: false,
      available: this.initialized && !this.closed,
      platform: this.platform,
      schemaVersion: SCHEMA_VERSION,
      entries,
      file: null,
      aclHardened: null,
      degradedReason: this.degradedReason,
      degradedDetail: this.degradedDetail,
      warnings: [...this.warnings],
      updatedAt: this.updatedAt,
    };
  }

  #newRecord(key, version, text) {
    const ts = isoNow(this.now);
    return {
      version,
      keyId: randomBytes(8).toString('hex'),
      createdAt: ts,
      updatedAt: ts,
      active: true,
      valueText: text,
    };
  }

  #writeInternal(rawKey, value, mode) {
    this.#assertOpen();
    const key = normalizeCredentialKey(rawKey);
    const text = serializeCredentialValue(value);
    const existing = this.entries.get(key);
    if (mode === 'rotate' && !existing) {
      throw new SecretStoreError(
        CREDENTIAL_CODES.NOT_FOUND,
        '要轮换的凭据不存在。',
        '先为该账号 put 一份凭据，再调用 rotate。',
        { reason: 'credential-not-found' },
      );
    }
    const oldCurrent = existing ? existing.current : null;
    const version = oldCurrent ? oldCurrent.version + 1 : 1;
    const record = this.#newRecord(key, version, text);
    let previous = null;
    if (oldCurrent) {
      previous = { ...oldCurrent, active: false, supersededAt: isoNow(this.now) };
    }
    this.entries.set(key, { current: record, previous });
    this.updatedAt = isoNow(this.now);
    this.#emit({
      type: mode === 'rotate' ? 'rotate' : 'put',
      keyHint: redactUin(key),
      version,
      hasPrevious: Boolean(previous),
      at: this.updatedAt,
    });
    return {
      ok: true,
      key,
      accountId: key,
      version,
      keyId: record.keyId,
      updatedAt: record.updatedAt,
      hasPrevious: Boolean(previous),
    };
  }

  async put(rawKey, value) {
    return this.#writeInternal(rawKey, value, 'put');
  }

  /** 兼容 `SecretStore.set(key, value)` 别名。 */
  async set(rawKey, value) {
    return this.put(rawKey, value);
  }

  async rotate(rawKey, value) {
    return this.#writeInternal(rawKey, value, 'rotate');
  }

  async get(rawKey, options = {}) {
    this.#assertOpen();
    const key = normalizeCredentialKey(rawKey);
    const generation = normalizeCredentialGeneration(options);
    const entry = this.entries.get(key);
    const record = entry ? (generation === 'previous' ? entry.previous : entry.current) : null;
    if (!record) return null;
    this.#emit({ type: 'get', keyHint: redactUin(key), generation, version: record.version, found: true });
    // 每次返回全新深拷贝，调用方修改不会影响仓内副本。
    return JSON.parse(record.valueText);
  }

  /** 同步判断是否存在（与 SecretStore.has 以及 session 的同步 describe 接口一致）。 */
  has(rawKey) {
    this.#assertOpen();
    const key = normalizeCredentialKey(rawKey);
    return Boolean(this.entries.get(key)?.current);
  }

  async delete(rawKey) {
    this.#assertOpen();
    const key = normalizeCredentialKey(rawKey);
    const existed = this.entries.delete(key);
    if (existed) {
      this.updatedAt = isoNow(this.now);
      this.#emit({ type: 'delete', keyHint: redactUin(key), at: this.updatedAt });
    }
    return existed;
  }

  #descriptor(key, entry) {
    const cur = entry.current;
    const prev = entry.previous;
    return {
      key,
      keyHint: redactUin(key),
      accountId: key,
      present: true,
      kind: MEMORY_MECHANISM,
      store: this.storeName,
      mechanism: this.mechanism,
      active: true,
      version: cur.version,
      keyId: cur.keyId,
      createdAt: cur.createdAt,
      updatedAt: cur.updatedAt,
      hasPrevious: Boolean(prev),
      previous: prev
        ? {
          active: false,
          version: prev.version,
          keyId: prev.keyId,
          createdAt: prev.createdAt,
          updatedAt: prev.updatedAt,
          supersededAt: prev.supersededAt,
        }
        : null,
      degraded: true,
      persistent: false,
    };
  }

  /** 同步描述（供 session.getState 在 init 之后使用）。不含任何凭据值。 */
  describe(rawKey) {
    const key = normalizeCredentialKey(rawKey);
    const entry = this.entries.get(key);
    if (!entry) {
      return { key, keyHint: redactUin(key), accountId: key, present: false, kind: 'none', store: this.storeName, mechanism: this.mechanism, degraded: true, persistent: false };
    }
    return this.#descriptor(key, entry);
  }

  describeAll() {
    return [...this.entries.entries()].map(([key, entry]) => this.#descriptor(key, entry));
  }

  /** 列出凭据描述符（无密文/无明文）。 */
  list() {
    return this.describeAll();
  }

  listAccountIds() {
    return [...this.entries.keys()];
  }

  get size() {
    return this.entries.size;
  }

  async withCredential(rawKey, fn) {
    if (typeof fn !== 'function') {
      throw new SecretStoreError(
        CREDENTIAL_CODES.INVALID_ARGUMENT,
        'withCredential 需要一个回调函数。',
        '调用 withCredential(key, async (value) => { ... })。',
      );
    }
    const value = await this.get(rawKey);
    if (value === null) return { used: false };
    await fn(value);
    return { used: true };
  }

  async clear() {
    this.#assertOpen();
    const count = this.entries.size;
    this.entries.clear();
    this.updatedAt = isoNow(this.now);
    this.#emit({ type: 'clear', count, at: this.updatedAt });
    return count;
  }

  async close() {
    this.closed = true;
    this.entries.clear();
  }
}

export function createMemorySecretStore(options = {}) {
  return new MemorySecretStore(options);
}
