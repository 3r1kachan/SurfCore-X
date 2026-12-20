/**
 * Windows DPAPI SecretStore（落盘实现）+ 创建入口（含仅内存回退）。
 *
 * 存储模型（解决「整库用同一把 DPAPI 密钥、任一条被改就全库失效」的问题）：
 *  - 每条凭据一个独立随机 DEK（AES-256-GCM），DEK 由 DPAPI CurrentUser 包裹（wrappedKey），
 *    并混入本应用固定熵；密文与 DEK 的包裹值都只存在文件里，明文只出现在调用栈内存；
 *  - AAD 绑定 { format, schemaVersion, mechanism, key(accountRef), version, keyId }：
 *    把某条记录搬到另一个账号 / 改成另一版本，GCM 都会拒绝；
 *  - 轮换：写入新的 current（version+1、新 keyId、新 DEK），旧的 current 只保留一代作为
 *    `previous`（active:false），再下一次轮换丢弃更老的 previous；
 *  - 文件 `state/qq/credentials.dpapi.json`（或 options.file），只含密文/包裹后的密钥/元数据；
 *    以 `wx` 临时文件 + fsync + 收紧 ACL + rename 原子替换；ACL 失败只做可见 warning，
 *    加密保护不依赖 ACL 作为唯一防线；
 *  - 读取/解密/校验/解析任一失败都抛 CREDENTIAL_UNAVAILABLE（失败关闭，绝不回退明文、
 *    也不静默切回内存）；缺文件视为空库（首次 put 才创建文件）。
 *
 * createSecretStore 是集成入口：DPAPI 探测失败或非 Windows 平台时，默认回退到
 * MemorySecretStore 并在 status() 中明确 degraded:true / persistent:false + warnings；
 * `allowMemoryFallback:false` 时直接抛 CREDENTIAL_UNAVAILABLE。库文件损坏不会触发回退。
 */

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import {
  CREDENTIAL_CODES,
  CREDENTIAL_UNAVAILABLE_HINT,
  SecretStoreError,
  normalizeCredentialKey,
  normalizeCredentialGeneration,
  serializeCredentialValue,
  isoNow,
  MAX_CREDENTIAL_VALUE_BYTES,
} from './common.js';
import {
  DEFAULT_DPAPI_ENTROPY,
  DpapiError,
  createDpapiProtector,
} from './dpapi.js';
import {
  MemorySecretStore,
  createMemorySecretStore,
  MEMORY_FALLBACK_DEFAULT_HINT,
} from './memory.js';
import { redactUin } from './redact.js';
import { hardenFile, isHardened } from '../../state-acl.mjs';

export const CREDENTIALS_FORMAT = 'surfcore.qq-native.credentials';
export const CREDENTIALS_SCHEMA_VERSION = 1;
const DPAPI_MECHANISM = 'dpapi';
const CREDENTIALS_FILENAME = 'credentials.dpapi.json';
const AAD_VERSION = 1;
const DEK_BYTES = 32;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function base64Length(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length % 4 !== 0) return -1;
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) return -1;
  return Buffer.from(value, 'base64').length;
}

function corruptError(reason) {
  return new SecretStoreError(
    CREDENTIAL_CODES.UNAVAILABLE,
    `凭据库无法读取或已损坏（${reason}），已失败关闭。`,
    CREDENTIAL_UNAVAILABLE_HINT,
    { reason: `store-corrupt:${reason}` },
  );
}

function unavailableError(reason, message) {
  return new SecretStoreError(
    CREDENTIAL_CODES.UNAVAILABLE,
    message || `凭据不可用（${reason}）。`,
    CREDENTIAL_UNAVAILABLE_HINT,
    { reason },
  );
}

function safeReason(err) {
  if (err instanceof SecretStoreError && typeof err.reason === 'string') return err.reason;
  if (err instanceof DpapiError && typeof err.reason === 'string') return err.reason;
  return 'unexpected';
}

/** 默认凭据库路径：state 根（仓库 state/ 或 options.stateDir）下 qq/credentials.dpapi.json。 */
export function resolveCredentialFile(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const mechanism = typeof opts.mechanism === 'string' && /^[a-z0-9_-]{1,32}$/.test(opts.mechanism) ? opts.mechanism : DPAPI_MECHANISM;
  if (typeof opts.file === 'string' && opts.file.trim()) return path.resolve(opts.file);
  const filename = `credentials.${mechanism}.json`;
  if (typeof opts.stateDir === 'string' && opts.stateDir.trim()) {
    return path.join(path.resolve(opts.stateDir), 'qq', filename);
  }
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
  return path.join(repoRoot, 'state', 'qq', filename);
}

function buildAad(key, record) {
  return Buffer.from(JSON.stringify({
    v: AAD_VERSION,
    format: CREDENTIALS_FORMAT,
    schemaVersion: CREDENTIALS_SCHEMA_VERSION,
    mechanism: DPAPI_MECHANISM,
    key,
    version: record.version,
    keyId: record.keyId,
  }), 'utf8');
}

function validateRecord(record, activeExpected) {
  if (!isPlainObject(record)) return 'record-not-object';
  if (!Number.isInteger(record.version) || record.version < 1) return 'record-version';
  if (record.mechanism !== DPAPI_MECHANISM) return 'record-mechanism';
  if (typeof record.keyId !== 'string' || !/^[a-f0-9]{16}$/.test(record.keyId)) return 'record-key-id';
  if (typeof record.createdAt !== 'string' || typeof record.updatedAt !== 'string') return 'record-time';
  if (record.active !== activeExpected) return 'record-active';
  if (base64Length(record.ciphertext) < 1) return 'record-ciphertext';
  if (base64Length(record.iv) !== 12) return 'record-iv';
  if (base64Length(record.tag) !== 16) return 'record-tag';
  if (base64Length(record.wrappedKey) < 8) return 'record-wrapped-key';
  if (activeExpected === false && typeof record.supersededAt !== 'string') return 'record-superseded-at';
  return null;
}

export class SecretStore {
  #queue = Promise.resolve();
  #initPromise = null;
  #closed = false;

  constructor(options = {}) {
    const opts = options && typeof options === 'object' ? options : {};
    this.mechanism = DPAPI_MECHANISM;
    this.storeName = typeof opts.storeName === 'string' && opts.storeName ? opts.storeName : 'dpapi';
    this.platform = opts.platform || process.platform;
    this.file = resolveCredentialFile(opts);
    this.dir = path.dirname(this.file);
    this.basename = path.basename(this.file);
    this.protector = opts.protector;
    if (!this.protector || typeof this.protector.protect !== 'function' || typeof this.protector.unprotect !== 'function') {
      throw new SecretStoreError(
        CREDENTIAL_CODES.INVALID_ARGUMENT,
        'SecretStore 需要一个 DPAPI 保护器（protect/unprotect）。',
        '通过 createSecretStore() 创建凭据仓；测试可注入假 protector。',
      );
    }
    this.entropy = Buffer.isBuffer(opts.entropy) ? opts.entropy : DEFAULT_DPAPI_ENTROPY;
    this.now = typeof opts.now === 'function' ? opts.now : () => Date.now();
    this.hardenAcl = opts.hardenAcl !== false;
    this.onEvent = typeof opts.onEvent === 'function' ? opts.onEvent : null;
    this.warnings = Array.isArray(opts.warnings) ? opts.warnings.filter((w) => typeof w === 'string' && w.trim()) : [];
    this.initialized = false;
    this.doc = null;
    this.aclHardened = null;
    this.aclWarning = null;
    this.lastAclDetail = null;
    this.generation = 0;
  }

  get closed() {
    return this.#closed;
  }

  get degraded() {
    return false;
  }

  get persistent() {
    return true;
  }

  get available() {
    return this.initialized && !this.#closed;
  }

  get size() {
    return this.doc ? this.doc.entries.length : 0;
  }

  #assertReady() {
    if (this.#closed) {
      throw unavailableError('store-closed', '凭据仓已关闭。');
    }
    if (!this.initialized || !this.doc) {
      throw new SecretStoreError(
        CREDENTIAL_CODES.NOT_READY,
        '凭据仓尚未初始化（请先 await store.init() 或使用 await createSecretStore()）。',
        '在调用同步接口（describe/has/list/listAccountIds）前先 await init()。',
        { reason: 'store-not-ready' },
      );
    }
  }

  #emit(event) {
    if (!this.onEvent) return;
    try {
      this.onEvent(event);
    } catch {
      // 观察者失败不影响凭据仓；事件只包含元数据。
    }
  }

  #newDocument() {
    const ts = isoNow(this.now);
    return {
      format: CREDENTIALS_FORMAT,
      schemaVersion: CREDENTIALS_SCHEMA_VERSION,
      mechanism: DPAPI_MECHANISM,
      storeId: randomBytes(16).toString('hex'),
      createdAt: ts,
      updatedAt: ts,
      entries: [],
    };
  }

  #validateDocument(doc) {
    if (!isPlainObject(doc)) throw corruptError('document-not-object');
    if (doc.format !== CREDENTIALS_FORMAT) throw corruptError('format-mismatch');
    if (doc.schemaVersion !== CREDENTIALS_SCHEMA_VERSION) throw corruptError('schema-version-unsupported');
    if (doc.mechanism !== DPAPI_MECHANISM) throw corruptError('mechanism-mismatch');
    if (typeof doc.storeId !== 'string' || !doc.storeId) throw corruptError('store-id');
    if (typeof doc.createdAt !== 'string' || typeof doc.updatedAt !== 'string') throw corruptError('document-time');
    if (!Array.isArray(doc.entries)) throw corruptError('entries-not-array');
    const seen = new Set();
    for (const entry of doc.entries) {
      if (!isPlainObject(entry)) throw corruptError('entry-not-object');
      let key;
      try {
        key = normalizeCredentialKey(entry.key);
      } catch {
        throw corruptError('entry-key');
      }
      if (key !== entry.key) throw corruptError('entry-key');
      if (seen.has(key)) throw corruptError('duplicate-key');
      seen.add(key);
      if (!isPlainObject(entry.current)) throw corruptError('entry-current');
      const curErr = validateRecord(entry.current, true);
      if (curErr) throw corruptError(curErr);
      if (entry.previous !== null && entry.previous !== undefined) {
        const prevErr = validateRecord(entry.previous, false);
        if (prevErr) throw corruptError(prevErr);
      }
    }
  }

  async #load() {
    let raw;
    try {
      raw = await fsp.readFile(this.file, 'utf8');
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        this.doc = this.#newDocument();
        this.initialized = true;
        return this;
      }
      throw new SecretStoreError(
        CREDENTIAL_CODES.STORE_READ_FAILED,
        `读取凭据库失败（${err && typeof err.code === 'string' ? err.code : 'io'}）。`,
        '检查 state/qq 目录的读取权限；凭据仓不会回退到明文或内存。',
        { reason: 'store-read-failed' },
      );
    }
    let doc;
    try {
      doc = JSON.parse(raw);
    } catch {
      throw corruptError('invalid-json');
    }
    this.#validateDocument(doc);
    this.doc = doc;
    this.initialized = true;
    return this;
  }

  /** 幂等初始化：读取并校验库文件；缺文件视为空库。损坏 → CREDENTIAL_UNAVAILABLE。 */
  init() {
    if (!this.#initPromise) this.#initPromise = this.#load();
    return this.#initPromise;
  }

  #enqueue(task) {
    const run = this.#queue.then(task, task);
    this.#queue = run.then(() => undefined, () => undefined);
    return run;
  }

  async #seal(text, key, version, keyId, now) {
    const dek = randomBytes(DEK_BYTES);
    try {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', dek, iv, { authTagLength: 16 });
      cipher.setAAD(buildAad(key, { version, keyId }));
      const ciphertext = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
      const tag = cipher.getAuthTag();
      let wrappedKey;
      try {
        wrappedKey = await this.protector.protect(Buffer.from(dek), this.entropy);
      } catch (err) {
        throw unavailableError('dpapi-protect-failed', `DPAPI 保护凭据密钥失败（${safeReason(err)}）。`);
      }
      if (!Buffer.isBuffer(wrappedKey) || wrappedKey.length === 0) {
        throw unavailableError('dpapi-protect-failed', 'DPAPI 保护凭据密钥失败（空输出）。');
      }
      return {
        version,
        mechanism: DPAPI_MECHANISM,
        keyId,
        ciphertext: ciphertext.toString('base64'),
        iv: iv.toString('base64'),
        tag: tag.toString('base64'),
        wrappedKey: wrappedKey.toString('base64'),
        createdAt: now,
        updatedAt: now,
        active: true,
      };
    } finally {
      dek.fill(0);
    }
  }

  async #open(key, record, generation) {
    let dek = null;
    let plain = null;
    try {
      try {
        dek = await this.protector.unprotect(Buffer.from(record.wrappedKey, 'base64'), this.entropy);
      } catch (err) {
        throw unavailableError('dpapi-unprotect-failed', `DPAPI 解锁凭据失败（${safeReason(err)}）。`);
      }
      if (!Buffer.isBuffer(dek) || dek.length !== DEK_BYTES) {
        throw unavailableError('dpapi-bad-key-length', 'DPAPI 解锁得到的凭据密钥长度不正确，已失败关闭。');
      }
      let text;
      try {
        const decipher = createDecipheriv('aes-256-gcm', dek, Buffer.from(record.iv, 'base64'), { authTagLength: 16 });
        decipher.setAAD(buildAad(key, record));
        decipher.setAuthTag(Buffer.from(record.tag, 'base64'));
        plain = Buffer.concat([decipher.update(Buffer.from(record.ciphertext, 'base64')), decipher.final()]);
        text = plain.toString('utf8');
      } catch {
        throw unavailableError('integrity-check-failed', '凭据密文完整性校验失败（可能被篡改、损坏或不属于该账号）。');
      }
      let value;
      try {
        value = JSON.parse(text);
      } catch {
        throw unavailableError('value-parse-failed', '凭据内容解析失败，已失败关闭。');
      }
      return { value, version: record.version, keyId: record.keyId, createdAt: record.createdAt, updatedAt: record.updatedAt, generation };
    } finally {
      if (dek && Buffer.isBuffer(dek)) dek.fill(0);
      if (plain && Buffer.isBuffer(plain)) plain.fill(0);
    }
  }

  async #writeDocument(doc) {
    const text = JSON.stringify(doc, null, 2) + '\n';
    try {
      await fsp.mkdir(this.dir, { recursive: true, mode: 0o700 });
    } catch (err) {
      throw new SecretStoreError(
        CREDENTIAL_CODES.STORE_WRITE_FAILED,
        `创建凭据库目录失败（${err && typeof err.code === 'string' ? err.code : 'io'}）。`,
        '检查 state/qq 目录的写权限；本次修改未生效。',
        { reason: 'store-write-failed:mkdir' },
      );
    }
    const tmp = path.join(this.dir, `.${this.basename}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`);
    let handle = null;
    let renamed = false;
    try {
      handle = await fsp.open(tmp, 'wx', 0o600);
      await handle.writeFile(text, 'utf8');
      await handle.sync();
      await handle.close();
      handle = null;
      if (this.hardenAcl) {
        let hardened = { ok: false, detail: 'unknown' };
        try {
          hardened = hardenFile(tmp);
        } catch {
          hardened = { ok: false, detail: 'hardenFile threw' };
        }
        if (hardened && hardened.ok) {
          this.aclWarning = null;
        } else {
          this.lastAclDetail = hardened && hardened.detail ? String(hardened.detail) : 'unknown';
          this.aclWarning = `ACL 收紧失败（${this.lastAclDetail}），凭据文件仍由 DPAPI 加密保护。`;
        }
      }
      await fsp.rename(tmp, this.file);
      renamed = true;
      if (this.hardenAcl) {
        try {
          const ok = isHardened(this.file);
          this.aclHardened = Boolean(ok);
          if (!ok) this.aclWarning = this.aclWarning || '凭据文件 ACL 自检未通过，文件仍由 DPAPI 加密保护。';
        } catch {
          this.aclHardened = false;
          this.aclWarning = this.aclWarning || '凭据文件 ACL 自检异常，文件仍由 DPAPI 加密保护。';
        }
      } else {
        this.aclHardened = null;
      }
    } catch (err) {
      if (err instanceof SecretStoreError) throw err;
      throw new SecretStoreError(
        CREDENTIAL_CODES.STORE_WRITE_FAILED,
        `凭据库写入失败（${err && typeof err.code === 'string' ? err.code : 'io'}）。`,
        '检查 state/qq 目录的写权限与磁盘空间；本次修改未生效，内存中的旧凭据保持不变。',
        { reason: `store-write-failed:${err && typeof err.code === 'string' ? err.code : 'io'}` },
      );
    } finally {
      if (handle) {
        try { await handle.close(); } catch { /* ignore */ }
      }
      if (!renamed) {
        try { await fsp.unlink(tmp); } catch { /* ignore */ }
      }
    }
  }

  #findEntry(doc, key) {
    const idx = doc.entries.findIndex((e) => e.key === key);
    return { idx, entry: idx >= 0 ? doc.entries[idx] : null };
  }

  async #mutate(mode, rawKey, value) {
    const key = normalizeCredentialKey(rawKey);
    const text = serializeCredentialValue(value);
    return this.#enqueue(async () => {
      await this.init();
      if (this.#closed) throw unavailableError('store-closed', '凭据仓已关闭。');
      const next = structuredClone(this.doc);
      const { idx, entry } = this.#findEntry(next, key);
      if (mode === 'rotate' && !entry) {
        throw new SecretStoreError(
          CREDENTIAL_CODES.NOT_FOUND,
          '要轮换的凭据不存在。',
          '先为该账号 put 一份凭据，再调用 rotate。',
          { reason: 'credential-not-found' },
        );
      }
      const now = isoNow(this.now);
      const version = entry ? entry.current.version + 1 : 1;
      const keyId = randomBytes(8).toString('hex');
      const record = await this.#seal(text, key, version, keyId, now);
      const previous = entry
        ? { ...entry.current, active: false, supersededAt: now }
        : null;
      if (previous) {
        const prevCheck = validateRecord(previous, false);
        if (prevCheck) throw corruptError(prevCheck);
      }
      if (entry) next.entries[idx] = { key, current: record, previous };
      else next.entries.push({ key, current: record, previous: null });
      next.updatedAt = now;
      await this.#writeDocument(next);
      this.doc = next;
      this.generation += 1;
      this.#emit({
        type: mode === 'rotate' ? 'rotate' : 'put',
        keyHint: redactUin(key),
        version,
        hasPrevious: Boolean(previous),
        at: now,
      });
      return { ok: true, key, accountId: key, version, keyId, updatedAt: record.updatedAt, hasPrevious: Boolean(previous), mechanism: DPAPI_MECHANISM };
    });
  }

  /** 写入/替换凭据；旧 current 保留为唯一的 previous（inactive）。 */
  async put(rawKey, value) {
    return this.#mutate('put', rawKey, value);
  }

  /** `set` 为 `put` 的兼容别名。 */
  async set(rawKey, value) {
    return this.put(rawKey, value);
  }

  /** 轮换：要求已有凭据；新值成为 current，旧值降为 previous。 */
  async rotate(rawKey, value) {
    return this.#mutate('rotate', rawKey, value);
  }

  /** 读取凭据（默认 current；generation:'previous' 读轮换后的上一代）。缺失返回 null。 */
  async get(rawKey, options = {}) {
    const key = normalizeCredentialKey(rawKey);
    const generation = normalizeCredentialGeneration(options);
    await this.init();
    await this.#queue.catch(() => {});
    if (this.#closed) throw unavailableError('store-closed', '凭据仓已关闭。');
    const entry = this.#findEntry(this.doc, key).entry;
    const record = entry ? (generation === 'previous' ? entry.previous : entry.current) : null;
    if (!record) return null;
    const opened = await this.#open(key, record, generation);
    this.#emit({ type: 'get', keyHint: redactUin(key), generation, version: record.version, found: true });
    return opened.value;
  }

  async #remove(rawKey) {
    const key = normalizeCredentialKey(rawKey);
    return this.#enqueue(async () => {
      await this.init();
      if (this.#closed) throw unavailableError('store-closed', '凭据仓已关闭。');
      const next = structuredClone(this.doc);
      const { idx } = this.#findEntry(next, key);
      if (idx < 0) return false;
      next.entries.splice(idx, 1);
      next.updatedAt = isoNow(this.now);
      await this.#writeDocument(next);
      this.doc = next;
      this.generation += 1;
      this.#emit({ type: 'delete', keyHint: redactUin(key), at: next.updatedAt });
      return true;
    });
  }

  /** 删除 current 与 previous；返回是否原本存在（幂等）。 */
  async delete(rawKey) {
    return this.#remove(rawKey);
  }

  /** 清空全部条目；返回删除的条目数。 */
  async clear() {
    return this.#enqueue(async () => {
      await this.init();
      if (this.#closed) throw unavailableError('store-closed', '凭据仓已关闭。');
      const count = this.doc.entries.length;
      if (count === 0) return 0;
      const next = structuredClone(this.doc);
      next.entries = [];
      next.updatedAt = isoNow(this.now);
      await this.#writeDocument(next);
      this.doc = next;
      this.generation += 1;
      this.#emit({ type: 'clear', count, at: next.updatedAt });
      return count;
    });
  }

  #descriptor(entry) {
    const cur = entry.current;
    const prev = entry.previous || null;
    return {
      key: entry.key,
      keyHint: redactUin(entry.key),
      accountId: entry.key,
      present: true,
      kind: DPAPI_MECHANISM,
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
      degraded: false,
      persistent: true,
      aclHardened: this.aclHardened,
    };
  }

  /** 同步描述（需已 init）；不含任何密文/明文。 */
  describe(rawKey) {
    const key = normalizeCredentialKey(rawKey);
    this.#assertReady();
    const entry = this.#findEntry(this.doc, key).entry;
    if (!entry) {
      return {
        key,
        keyHint: redactUin(key),
        accountId: key,
        present: false,
        kind: 'none',
        store: this.storeName,
        mechanism: this.mechanism,
        degraded: false,
        persistent: true,
      };
    }
    return this.#descriptor(entry);
  }

  describeAll() {
    this.#assertReady();
    return this.doc.entries.map((entry) => this.#descriptor(entry));
  }

  /** 列出凭据描述符（无密文/无明文）。 */
  list() {
    return this.describeAll();
  }

  listAccountIds() {
    this.#assertReady();
    return this.doc.entries.map((entry) => entry.key);
  }

  has(rawKey) {
    const key = normalizeCredentialKey(rawKey);
    this.#assertReady();
    const { entry } = this.#findEntry(this.doc, key);
    return Boolean(entry && entry.current);
  }

  /** 用凭据执行回调：只把值交给回调，返回值只有 {used}，不会把值带出去。 */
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

  /** 状态快照：只含元数据，可直接进日志/诊断。 */
  status() {
    const warnings = [...this.warnings];
    if (this.aclWarning) warnings.push(this.aclWarning);
    return {
      ok: this.available,
      initialized: this.initialized,
      closed: this.#closed,
      mechanism: this.mechanism,
      store: this.storeName,
      degraded: false,
      persistent: true,
      available: this.available,
      platform: this.platform,
      schemaVersion: CREDENTIALS_SCHEMA_VERSION,
      format: CREDENTIALS_FORMAT,
      storeId: this.doc ? this.doc.storeId : null,
      entries: this.doc ? this.doc.entries.length : 0,
      file: this.file,
      aclHardened: this.aclHardened,
      aclWarning: this.aclWarning,
      degradedReason: null,
      degradedDetail: null,
      warnings,
      updatedAt: this.doc ? this.doc.updatedAt : null,
    };
  }

  async close() {
    await this.#queue.catch(() => {});
    this.#closed = true;
    this.doc = null;
    this.initialized = false;
  }
}

/**
 * 创建凭据仓（集成入口）。
 *
 * @param {object} [options]
 * @param {'dpapi'|'memory'} [options.mode] 'memory' 明确仅内存（不探测 DPAPI）
 * @param {boolean} [options.memoryOnly]
 * @param {boolean} [options.allowMemoryFallback=true] DPAPI 不可用/非 Windows 时是否允许自动回退
 * @param {string} [options.stateDir] state 根目录（文件位于 <stateDir>/qq/credentials.dpapi.json）
 * @param {string} [options.file] 直接指定库文件路径
 * @param {object} [options.protector] 注入保护器（测试用）
 * @param {string} [options.powershellPath] 指定 PowerShell 可执行文件
 * @param {number} [options.timeoutMs]
 * @param {boolean} [options.hardenAcl=true]
 * @param {Function} [options.onEvent] 元数据事件回调（绝不含秘密值）
 * @returns {Promise<SecretStore|MemorySecretStore>}
 */
export async function createSecretStore(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const platform = opts.platform || process.platform;
  const now = typeof opts.now === 'function' ? opts.now : undefined;
  const onEvent = typeof opts.onEvent === 'function' ? opts.onEvent : undefined;
  const extraWarnings = Array.isArray(opts.warnings) ? opts.warnings.filter((w) => typeof w === 'string' && w.trim()) : [];

  if (opts.mode === 'memory' || opts.memoryOnly === true) {
    return createMemorySecretStore({
      platform,
      now,
      onEvent,
      warnings: extraWarnings,
      degradedReason: 'memory-only-requested',
    });
  }

  if (platform !== 'win32') {
    if (opts.allowMemoryFallback === false) {
      throw new SecretStoreError(
        CREDENTIAL_CODES.UNAVAILABLE,
        `当前平台（${platform}）不支持 Windows DPAPI，且已禁止内存回退。`,
        '在 Windows 上使用 DPAPI 凭据仓；或允许仅内存回退（重启后需重新登录该账号）。',
        { reason: 'platform-unsupported' },
      );
    }
    return createMemorySecretStore({
      platform,
      now,
      onEvent,
      warnings: [...extraWarnings, `当前平台（${platform}）不是 Windows，DPAPI 不可用。`, MEMORY_FALLBACK_DEFAULT_HINT],
      degradedReason: 'platform-unsupported',
      degradedDetail: platform,
    });
  }

  const protector = opts.protector || createDpapiProtector({
    powershellPath: opts.powershellPath,
    timeoutMs: opts.timeoutMs,
    platform,
  });

  let probe = { ok: true, reason: null };
  if (typeof protector.probe === 'function') {
    try {
      probe = await protector.probe();
    } catch (err) {
      probe = { ok: false, reason: safeReason(err) };
    }
  }
  if (!probe || probe.ok !== true) {
    const detail = probe && probe.reason ? String(probe.reason) : 'unknown';
    if (opts.allowMemoryFallback === false) {
      throw new SecretStoreError(
        CREDENTIAL_CODES.UNAVAILABLE,
        `DPAPI 不可用（${detail}），且已禁止内存回退。`,
        '确认当前 Windows 用户下 PowerShell/.NET ProtectedData 可用后重试；或允许仅内存回退（重启后需重新登录该账号）。',
        { reason: `dpapi-unavailable:${detail}` },
      );
    }
    const file = resolveCredentialFile(opts);
    let existing = false;
    try { existing = fs.existsSync(file); } catch { existing = false; }
    const warnings = [...extraWarnings, `DPAPI 不可用（${detail}），已回退到仅内存；重启后需重新登录该账号。`];
    if (existing) warnings.push('磁盘上已有 DPAPI 凭据库，但当前无法解锁；仅内存回退不会读取或覆盖它。');
    return createMemorySecretStore({
      platform,
      now,
      onEvent,
      warnings,
      degradedReason: 'dpapi-unavailable',
      degradedDetail: detail,
    });
  }

  const store = new SecretStore({
    file: opts.file,
    stateDir: opts.stateDir,
    platform,
    now,
    onEvent,
    protector,
    entropy: opts.entropy,
    hardenAcl: opts.hardenAcl,
    storeName: opts.storeName,
    warnings: extraWarnings,
  });
  await store.init();
  return store;
}

export const openSecretStore = createSecretStore;

export { MemorySecretStore, createMemorySecretStore } from './memory.js';
