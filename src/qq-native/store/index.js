/**
 * qq-native 凭据仓公共出口（W1-07）。
 *
 * 典型用法：
 *   import { createSecretStore, redact } from './store/index.js';
 *   const store = await createSecretStore({ stateDir });          // Windows: DPAPI 文件库
 *   await store.put('acct-a', { token: '...', uin: '...' });     // 也支持 set 别名
 *   const value = await store.get('acct-a');                     // 缺失返回 null
 *   await store.rotate('acct-a', nextValue);                     // 旧值保留一代 previous
 *   store.list(); store.describe('acct-a'); store.status();      // 元数据（无明文/密文）
 *   await store.delete('acct-a'); await store.clear(); await store.close();
 *
 * `store.status()`：degraded/persistent/degradedReason/warnings 明确区分「DPAPI 文件库」
 * 与「仅内存回退（重启需重新登录）」。失败抛 SecretStoreError（code/hint/reason，可 toResult()）。
 *
 * 注意：本文件不接入会话运行时（session.js 仍可用自己的 MemoryCredentialStore）；
 * 接入时应按 session describe(key) 的同步形状调用（SecretStore.describe 在 init 后同步返回）。
 */

export {
  CREDENTIAL_CODES,
  CREDENTIAL_UNAVAILABLE_HINT,
  MAX_CREDENTIAL_VALUE_BYTES,
  SecretStoreError,
  CredentialStoreError,
  normalizeCredentialKey,
  serializeCredentialValue,
  parseCredentialValue,
  cloneCredentialValue,
  normalizeCredentialGeneration,
  isoNow,
} from './common.js';

export {
  DEFAULT_DPAPI_ENTROPY,
  DPAPI_MECHANISM,
  DpapiError,
  DpapiProtector,
  createDpapiProtector,
} from './dpapi.js';

export {
  MEMORY_DEGRADED_WARNING,
  MEMORY_FALLBACK_DEFAULT_HINT,
  MemorySecretStore,
  createMemorySecretStore,
} from './memory.js';

export {
  REDACTED,
  normalizeSensitiveKeyName,
  classifySensitiveKey,
  isStructuredErrorCode,
  redactUin,
  redactIdentifier,
  redactString,
  redact,
  Redactor,
  createRedactor,
} from './redact.js';

export {
  CREDENTIALS_FORMAT,
  CREDENTIALS_SCHEMA_VERSION,
  resolveCredentialFile,
  SecretStore,
  createSecretStore,
  openSecretStore,
} from './secret-store.js';

import {
  createSecretStore,
  openSecretStore,
  SecretStore,
  resolveCredentialFile,
} from './secret-store.js';
import { createMemorySecretStore, MemorySecretStore } from './memory.js';
import { createDpapiProtector, DpapiProtector } from './dpapi.js';
import { redact, redactString, redactUin, createRedactor, Redactor } from './redact.js';

export default {
  createSecretStore,
  openSecretStore,
  createMemorySecretStore,
  createDpapiProtector,
  SecretStore,
  MemorySecretStore,
  DpapiProtector,
  resolveCredentialFile,
  redact,
  redactString,
  redactUin,
  createRedactor,
  Redactor,
};
