#!/usr/bin/env node
/**
 * W1-07 测试：Windows DPAPI SecretStore + 仅内存回退 + 假凭据脱敏。
 *
 * 运行：node scripts/test-qq-native-credentials.mjs
 *
 * 所有凭据均为假值（fake_* / FAKE_*），只写入系统临时目录下的独立 mkdtemp 目录；
 * 脚本结束（包括断言失败）都会删除临时目录，并先扫描整棵临时树确认没有任何假明文落盘。
 * 不打印任何假凭据原文；断言失败输出也先过 redactString。
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

import {
  createSecretStore,
  openSecretStore,
  SecretStore,
  MemorySecretStore,
  createDpapiProtector,
  DpapiError,
  SecretStoreError,
  CREDENTIAL_CODES,
  REDACTED,
  redact,
  redactString,
  redactUin,
  createRedactor,
  classifySensitiveKey,
  isStructuredErrorCode,
  resolveCredentialFile,
  default as storeDefault,
} from '../src/qq-native/store/index.js';

// ---------------------------------------------------------------------------
// 假凭据（全部是合成的；不是任何真实令牌）
// ---------------------------------------------------------------------------
const FAKE_TOKEN = 'fake_token_qn07_AAAA1111BBBB2222_not_a_real_token';
const FAKE_TOKEN_2 = 'fake_token_qn07_CCCC3333DDDD4444_rotated_not_a_real_token';
const FAKE_TOKEN_3 = 'fake_token_qn07_EEEE5555FFFF6666_third_generation_not_real';
const FAKE_REFRESH = 'fake_refresh_qn07_GGGG7777HHHH8888_not_real';
const FAKE_COOKIE = 'skey=@FAKE_COOKIE_qqnative_9999; uin=o0999888777';
const FAKE_PASSWORD = 'fake-password-qn07-ZZZZ0000';
const FAKE_UIN = '123456789';
const SECRET_NEEDLES = [FAKE_TOKEN, FAKE_TOKEN_2, FAKE_TOKEN_3, FAKE_REFRESH, FAKE_COOKIE, FAKE_PASSWORD, FAKE_UIN];

const payloadA = {
  token: FAKE_TOKEN,
  refreshToken: FAKE_REFRESH,
  cookie: FAKE_COOKIE,
  password: FAKE_PASSWORD,
  uin: FAKE_UIN,
  extra: 'ordinary-value',
};
const payloadB = { token: FAKE_TOKEN_2, note: 'rotated-value' };
const payloadC = { token: FAKE_TOKEN_3 };

// ---------------------------------------------------------------------------
// 测试运行器
// ---------------------------------------------------------------------------
const results = { passed: 0, failed: 0, skipped: 0 };

function safeError(err) {
  const raw = err && err.stack ? err.stack : String(err);
  return redactString(raw, { secrets: SECRET_NEEDLES, uins: [FAKE_UIN] })
    .split('\n')
    .slice(0, 8)
    .map((line) => `       ${line}`)
    .join('\n');
}

async function test(name, fn) {
  try {
    await fn();
    results.passed += 1;
    console.log(`  ok   ${name}`);
  } catch (err) {
    results.failed += 1;
    console.log(`  FAIL ${name}\n${safeError(err)}`);
  }
}

function skip(name, why) {
  results.skipped += 1;
  console.log(`  skip ${name} (${why})`);
}

function assertNoSecret(value, label) {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  for (const needle of SECRET_NEEDLES) {
    assert.equal(text.includes(needle), false, `${label}: plaintext/secret leaked`);
  }
}

async function expectUnavailable(promiseOrFn, expectedReason, label) {
  try {
    const p = typeof promiseOrFn === 'function' ? promiseOrFn() : promiseOrFn;
    await p;
  } catch (err) {
    assert.ok(err instanceof SecretStoreError, `${label}: error is SecretStoreError`);
    assert.equal(err.ok, false, `${label}: ok=false`);
    assert.equal(err.code, CREDENTIAL_CODES.UNAVAILABLE, `${label}: code`);
    assert.equal(typeof err.message, 'string', `${label}: message`);
    assert.ok(err.message.length > 0, `${label}: message non-empty`);
    assert.equal(typeof err.hint, 'string', `${label}: hint`);
    assert.ok(err.hint.length > 0, `${label}: hint non-empty`);
    if (expectedReason) assert.equal(err.reason, expectedReason, `${label}: reason`);
    assertNoSecret(JSON.stringify(err), `${label}: error serialization`);
    assertNoSecret(err.message, `${label}: error message`);
    assertNoSecret(err.hint, `${label}: error hint`);
    return err;
  }
  throw new Error(`${label}: expected CREDENTIAL_UNAVAILABLE but operation resolved`);
}

// ---------------------------------------------------------------------------
// 临时目录
// ---------------------------------------------------------------------------
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-qq-native-credentials-'));
const stateDirFor = (name) => path.join(tempRoot, name);
const credFileIn = (stateDir) => path.join(stateDir, 'qq', 'credentials.dpapi.json');

function tmpLeftovers(stateDir) {
  try {
    return fs.readdirSync(path.dirname(credFileIn(stateDir))).filter((n) => n.endsWith('.tmp'));
  } catch {
    return [];
  }
}

function readDoc(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function writeDocFile(stateDir, doc) {
  const file = credFileIn(stateDir);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(doc, null, 2)}\n`, 'utf8');
  return stateDir;
}

function copyDoc(doc) {
  return JSON.parse(JSON.stringify(doc));
}

function flipBase64(text, index = 6) {
  const i = index;
  const c = text[i] === 'A' ? 'B' : 'A';
  return `${text.slice(0, i)}${c}${text.slice(i + 1)}`;
}

function scanForNeedles(root) {
  const hits = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(p);
      else {
        const buf = fs.readFileSync(p);
        for (const needle of SECRET_NEEDLES) {
          if (buf.includes(Buffer.from(needle, 'utf8'))) hits.push(path.relative(root, p));
        }
      }
    }
  };
  walk(root);
  return [...new Set(hits)];
}

// ---------------------------------------------------------------------------
// 假 protector：用 Node AES-256-GCM 模拟"本机/本用户才能解开"
//   - 另一个 protector 实例（另一把随机 key）模拟换了 Windows 用户 → 解不开；
//   - fail.* 模拟运行中 DPAPI / PowerShell 失败 → 必须失败关闭。
// ---------------------------------------------------------------------------
function createFakeProtector() {
  const key = randomBytes(32);
  const fail = { probe: null, protect: null, unprotect: null };
  const calls = { probe: 0, protect: 0, unprotect: 0 };
  const protector = {
    mechanism: 'dpapi',
    async probe() {
      calls.probe += 1;
      if (fail.probe) return { ok: false, reason: fail.probe };
      return { ok: true };
    },
    async protect(plaintext, entropy) {
      calls.protect += 1;
      if (fail.protect) throw new DpapiError(fail.protect, `fake protect failed (${fail.protect})`);
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
      cipher.setAAD(Buffer.isBuffer(entropy) ? entropy : Buffer.from(String(entropy)));
      const ct = Buffer.concat([cipher.update(plaintext), cipher.final()]);
      return Buffer.concat([iv, cipher.getAuthTag(), ct]);
    },
    async unprotect(wrapped, entropy) {
      calls.unprotect += 1;
      if (fail.unprotect) throw new DpapiError(fail.unprotect, `fake unprotect failed (${fail.unprotect})`);
      const iv = wrapped.subarray(0, 12);
      const tag = wrapped.subarray(12, 28);
      const ct = wrapped.subarray(28);
      try {
        const decipher = createDecipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
        decipher.setAAD(Buffer.isBuffer(entropy) ? entropy : Buffer.from(String(entropy)));
        decipher.setAuthTag(tag);
        return Buffer.concat([decipher.update(ct), decipher.final()]);
      } catch {
        throw new DpapiError('fake-unwrap-failed', 'fake unwrap failed (wrong key or tampered wrapped key)');
      }
    },
  };
  return { protector, fail, calls, key };
}

// ---------------------------------------------------------------------------
// 真实 DPAPI 探测（只读探测；失败则明确跳过真实 DPAPI 组）
// ---------------------------------------------------------------------------
const realProtector = createDpapiProtector();
let realDpapiOk = false;
let realProbeReason = 'platform-not-win32';
if (process.platform === 'win32') {
  try {
    const probe = await realProtector.probe();
    realDpapiOk = probe && probe.ok === true;
    realProbeReason = probe && probe.reason ? probe.reason : 'unknown';
  } catch (err) {
    realProbeReason = err && err.reason ? err.reason : 'probe-threw';
  }
}
if (!realDpapiOk) {
  console.log(`  WARN real Windows DPAPI unavailable (${realProbeReason}); real-DPAPI tests will be skipped`);
}

async function realTest(name, fn) {
  if (!realDpapiOk) {
    skip(name, `DPAPI unavailable: ${realProbeReason}`);
    return;
  }
  await test(name, fn);
}

let cleanupOk = false;

try {
  // =========================================================================
  // A. 真实 Windows DPAPI
  // =========================================================================
  console.log('\n[real DPAPI]');

  await realTest('probe ok; protect/unprotect roundtrip; ciphertext has no plaintext; tamper/wrong-entropy fail', async () => {
    const probe = await realProtector.probe();
    assert.equal(probe.ok, true, 'real DPAPI probe');
    const plaintext = Buffer.from(JSON.stringify({ token: FAKE_TOKEN, uin: FAKE_UIN }), 'utf8');
    const cipher = await realProtector.protect(plaintext);
    assert.ok(Buffer.isBuffer(cipher) && cipher.length > 80, 'DPAPI blob produced');
    assert.equal(cipher.includes(Buffer.from(FAKE_TOKEN, 'utf8')), false, 'ciphertext contains token plaintext');
    assert.equal(cipher.includes(Buffer.from(FAKE_UIN, 'utf8')), false, 'ciphertext contains uin plaintext');
    const round = await realProtector.unprotect(cipher);
    assert.ok(round.equals(plaintext), 'roundtrip plaintext equals original');

    const tampered = Buffer.from(cipher);
    tampered[tampered.length - 1] ^= 0x01;
    await assert.rejects(
      () => realProtector.unprotect(tampered),
      (err) => err instanceof DpapiError && err.code === 'DPAPI_UNAVAILABLE' && !err.message.includes(FAKE_TOKEN),
      'tampered DPAPI blob must be rejected',
    );

    const entA = Buffer.from('qn07-fake-entropy-A');
    const entB = Buffer.from('qn07-fake-entropy-B');
    const withEnt = await realProtector.protect(plaintext, entA);
    const okEnt = await realProtector.unprotect(withEnt, entA);
    assert.ok(okEnt.equals(plaintext), 'entropy-bound roundtrip');
    await assert.rejects(
      () => realProtector.unprotect(withEnt, entB),
      (err) => err instanceof DpapiError && err.code === 'DPAPI_UNAVAILABLE' && !err.message.includes(FAKE_TOKEN),
      'wrong entropy must be rejected',
    );
  });

  await realTest('SecretStore roundtrip (DPAPI file store): encrypted at rest, ACL hardened, reload works, no plaintext leaked', async () => {
    const stateDir = stateDirFor('real-roundtrip');
    const file = credFileIn(stateDir);
    const events = [];
    const store = await createSecretStore({ stateDir, protector: realProtector, onEvent: (e) => events.push(e) });
    assert.equal(openSecretStore, createSecretStore);
    assert.equal(storeDefault.createSecretStore, createSecretStore);
    const initial = store.status();
    assert.equal(initial.mechanism, 'dpapi');
    assert.equal(initial.degraded, false);
    assert.equal(initial.persistent, true);
    assert.equal(initial.available, true);
    assert.equal(initial.entries, 0);
    assert.equal(initial.file, file);
    assert.equal(initial.schemaVersion, 1);
    assert.equal(initial.aclHardened, null);
    assert.equal(fs.existsSync(stateDir), false, 'empty init must not create files');

    const put = await store.put('acct-a', payloadA);
    assert.equal(put.ok, true);
    assert.equal(put.version, 1);
    assert.equal(put.hasPrevious, false);
    assert.equal(put.mechanism, 'dpapi');
    assert.equal(put.keyId.length, 16);

    // get 深拷贝：改返回值不影响仓内
    const got = await store.get('acct-a');
    assert.deepEqual(got, payloadA);
    got.token = 'mutated-by-caller';
    assert.deepEqual(await store.get('acct-a'), payloadA);

    // 同步兼容接口
    assert.equal(store.has('acct-a'), true);
    assert.equal(store.has('missing'), false);
    assert.deepEqual(store.listAccountIds(), ['acct-a']);
    const desc = store.describe('acct-a');
    assert.equal(desc.present, true);
    assert.equal(desc.kind, 'dpapi');
    assert.equal(desc.store, 'dpapi');
    assert.equal(desc.accountId, 'acct-a');
    assert.equal(desc.active, true);
    assert.equal(desc.version, 1);
    assert.equal(desc.hasPrevious, false);
    assert.equal(desc.degraded, false);
    assert.equal(desc.persistent, true);
    assert.equal(desc.aclHardened, true);
    assert.equal(desc.keyHint, redactUin('acct-a'));
    assert.equal('ciphertext' in desc, false);
    assert.equal('wrappedKey' in desc, false);
    assert.equal('value' in desc, false);
    assert.equal(store.describe('missing').present, false);
    const list = store.list();
    assert.equal(list.length, 1);
    assert.equal(list[0].key, 'acct-a');

    // 落盘检查：只有密文/包裹密钥/元数据，没有明文
    const raw = fs.readFileSync(file, 'utf8');
    assertNoSecret(raw, 'credential file at rest');
    assert.equal(raw.includes('ordinary-value'), false, 'payload body leaked to disk');
    assert.equal(raw.includes('mutated-by-caller'), false, 'caller mutation leaked to disk');
    const doc = JSON.parse(raw);
    assert.equal(doc.format, 'surfcore.qq-native.credentials');
    assert.equal(doc.schemaVersion, 1);
    assert.equal(doc.mechanism, 'dpapi');
    assert.equal(doc.entries.length, 1);
    assert.equal(doc.entries[0].key, 'acct-a');
    const rec = doc.entries[0].current;
    assert.equal(rec.active, true);
    assert.equal(rec.version, 1);
    assert.equal(typeof rec.ciphertext, 'string');
    assert.equal(typeof rec.wrappedKey, 'string');
    assert.equal(typeof rec.iv, 'string');
    assert.equal(typeof rec.tag, 'string');
    assert.equal('value' in rec, false);
    assert.equal('token' in rec, false);
    assert.deepEqual(fs.readdirSync(path.dirname(file)), ['credentials.dpapi.json']);
    assert.deepEqual(tmpLeftovers(stateDir), []);

    // ACL 与状态
    const st = store.status();
    assert.equal(st.aclHardened, true, 'credential file ACL hardened');
    assert.equal(st.aclWarning, null);
    assert.equal(st.warnings.length, 0);
    assert.equal(st.entries, 1);
    assertNoSecret([events, list, st, desc], 'events/list/status');

    // 重新从磁盘加载
    const store2 = await createSecretStore({ stateDir, protector: realProtector });
    assert.deepEqual(await store2.get('acct-a'), payloadA);
    assert.equal(store2.describe('acct-a').kind, 'dpapi');
    assert.equal(store2.status().storeId, store.status().storeId);
    await store.close();
    await store2.close();
  });

  await realTest('real DPAPI rotation keeps exactly one inactive previous; delete removes both; set alias works', async () => {
    const stateDir = stateDirFor('real-rotate');
    const file = credFileIn(stateDir);
    const store = await createSecretStore({ stateDir, protector: realProtector });
    const r1 = await store.put('acct-a', payloadA);
    assert.equal(await store.get('acct-a', { generation: 'previous' }), null);

    const r2 = await store.rotate('acct-a', payloadB);
    assert.equal(r2.version, 2);
    assert.equal(r2.hasPrevious, true);
    assert.notEqual(r2.keyId, r1.keyId, 'rotation uses a fresh DEK/keyId');
    assert.deepEqual(await store.get('acct-a'), payloadB);
    assert.deepEqual(await store.get('acct-a', { generation: 'previous' }), payloadA);
    const d2 = store.describe('acct-a');
    assert.equal(d2.version, 2);
    assert.equal(d2.hasPrevious, true);
    assert.equal(d2.previous.active, false);
    assert.equal(d2.previous.version, 1);
    assert.equal(d2.keyId, r2.keyId);

    // set 别名
    const setRes = await store.set('acct-set', { token: FAKE_TOKEN_2 });
    assert.equal(setRes.version, 1);
    assert.deepEqual(await store.get('acct-set'), { token: FAKE_TOKEN_2 });

    const r3 = await store.rotate('acct-a', payloadC);
    assert.equal(r3.version, 3);
    assert.deepEqual(await store.get('acct-a'), payloadC);
    assert.deepEqual(await store.get('acct-a', { generation: 'previous' }), payloadB);
    const doc3 = readDoc(file);
    const entry3 = doc3.entries.find((e) => e.key === 'acct-a');
    assert.equal(entry3.current.version, 3);
    assert.equal(entry3.previous.version, 2);
    assert.equal(entry3.previous.active, false);
    assert.equal('previous' in entry3.previous, false, 'only one previous generation retained');
    assert.equal('value' in entry3.current, false);
    assertNoSecret(doc3, 'rotated store on disk');

    assert.equal(await store.delete('acct-a'), true);
    assert.equal(await store.get('acct-a'), null);
    assert.equal(await store.get('acct-a', { generation: 'previous' }), null);
    assert.equal(store.has('acct-a'), false);
    assert.equal(await store.delete('acct-a'), false);
    assert.deepEqual(store.listAccountIds(), ['acct-set']);
    assertNoSecret(fs.readFileSync(file, 'utf8'), 'after delete');
    assert.equal(readDoc(file).entries.length, 1);

    const reopened = await createSecretStore({ stateDir, protector: realProtector });
    assert.equal(await reopened.get('acct-a'), null);
    assert.deepEqual(await reopened.get('acct-set'), { token: FAKE_TOKEN_2 });
    assert.deepEqual(tmpLeftovers(stateDir), []);
    await store.close();
    await reopened.close();
  });

  await realTest('real DPAPI tamper detection: ciphertext, wrappedKey, version/AAD and cross-account swap all fail closed', async () => {
    const baseDir = stateDirFor('real-tamper-base');
    const setup = await createSecretStore({ stateDir: baseDir, protector: realProtector });
    await setup.put('acct-a', payloadA);
    await setup.put('acct-b', payloadB);
    await setup.close();
    const baseDoc = readDoc(credFileIn(baseDir));
    assert.equal(baseDoc.entries.length, 2);

    async function openTampered(name, mutate) {
      const doc = copyDoc(baseDoc);
      mutate(doc);
      const stateDir = stateDirFor(name);
      writeDocFile(stateDir, doc);
      return await createSecretStore({ stateDir, protector: realProtector });
    }

    // 1) 篡改密文：GCM 校验失败；另一个账号的独立 DEK 不受影响
    const s1 = await openTampered('real-tamper-ciphertext', (doc) => {
      doc.entries[0].current.ciphertext = flipBase64(doc.entries[0].current.ciphertext);
    });
    const e1 = await expectUnavailable(() => s1.get('acct-a'), 'integrity-check-failed', 'tampered ciphertext');
    assert.ok(e1.hint.includes('重新登录'), 'hint tells user to re-login');
    assert.deepEqual(await s1.get('acct-b'), payloadB, 'per-entry DEK isolation: other account still decrypts');
    await s1.close();

    // 2) 篡改包裹后的 DEK：DPAPI 解不开
    //    只改 DPAPI blob 的头部字段（前 ~20 字节的 provider/master-key 元数据）可能仍能解开，
    //    因此改在靠近尾部、被 MAC/加密覆盖的字节上。
    const s2 = await openTampered('real-tamper-wrappedkey', (doc) => {
      const wrapped = doc.entries[0].current.wrappedKey;
      doc.entries[0].current.wrappedKey = flipBase64(wrapped, wrapped.length - 16);
    });
    await expectUnavailable(() => s2.get('acct-a'), 'dpapi-unprotect-failed', 'tampered wrappedKey');
    await s2.close();

    // 3) 改 version（AAD 绑定）→ GCM 拒绝
    const s3 = await openTampered('real-tamper-version', (doc) => {
      doc.entries[0].current.version = 2;
    });
    await expectUnavailable(() => s3.get('acct-a'), 'integrity-check-failed', 'tampered version/AAD');
    await s3.close();

    // 4) 跨账号调包 current 记录（密文本身合法，但 AAD 账号 key 不同）
    const s4 = await openTampered('real-tamper-swap', (doc) => {
      const tmp = doc.entries[0].current;
      doc.entries[0].current = doc.entries[1].current;
      doc.entries[1].current = tmp;
    });
    await expectUnavailable(() => s4.get('acct-a'), 'integrity-check-failed', 'cross-account record swap');
    await expectUnavailable(() => s4.get('acct-b'), 'integrity-check-failed', 'cross-account record swap (b)');
    await s4.close();

    for (const name of ['real-tamper-ciphertext', 'real-tamper-wrappedkey', 'real-tamper-version', 'real-tamper-swap']) {
      assert.deepEqual(tmpLeftovers(stateDirFor(name)), []);
    }
  });

  await realTest('corrupt store fails closed: CREDENTIAL_UNAVAILABLE with hint, no silent fallback, file not overwritten', async () => {
    const stateDir = stateDirFor('real-corrupt-json');
    fs.mkdirSync(path.join(stateDir, 'qq'), { recursive: true });
    const before = '{ this is not valid JSON and must stay untouched';
    fs.writeFileSync(credFileIn(stateDir), before, 'utf8');
    const fake = createFakeProtector();
    const err = await expectUnavailable(
      createSecretStore({ stateDir, protector: fake.protector }),
      null,
      'corrupt JSON store',
    );
    assert.ok(err.reason.startsWith('store-corrupt:'), `corrupt reason (got ${err.reason})`);
    assert.equal(fs.readFileSync(credFileIn(stateDir), 'utf8'), before, 'corrupt file must not be overwritten');
    assert.deepEqual(tmpLeftovers(stateDir), []);
    assert.equal(fs.readFileSync(credFileIn(stateDir), 'utf8').includes('acct-a'), false);

    // 机制不匹配
    const stateDir2 = stateDirFor('real-corrupt-mechanism');
    writeDocFile(stateDir2, {
      format: 'surfcore.qq-native.credentials',
      schemaVersion: 1,
      mechanism: 'memory',
      storeId: 'abc',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      entries: [],
    });
    const before2 = fs.readFileSync(credFileIn(stateDir2), 'utf8');
    const err2 = await expectUnavailable(
      createSecretStore({ stateDir: stateDir2, protector: fake.protector }),
      null,
      'mechanism mismatch',
    );
    assert.equal(err2.reason, 'store-corrupt:mechanism-mismatch');
    assert.equal(fs.readFileSync(credFileIn(stateDir2), 'utf8'), before2);
    assert.deepEqual(tmpLeftovers(stateDir2), []);
  });

  // =========================================================================
  // B. 假 protector：错误用户 / 运行时失败 / 并发
  // =========================================================================
  console.log('\n[unit: fail-closed / concurrency]');

  await test('wrong protector (simulated different Windows user) cannot unlock; other entries stay usable', async () => {
    const userA = createFakeProtector();
    const userB = createFakeProtector();
    const stateDir = stateDirFor('unit-wrong-user');
    const sA = await createSecretStore({ stateDir, protector: userA.protector });
    await sA.put('acct-a', payloadA);
    const before = fs.readFileSync(credFileIn(stateDir));

    const sB = await createSecretStore({ stateDir, protector: userB.protector });
    assert.equal(sB.status().degraded, false);
    await expectUnavailable(() => sB.get('acct-a'), 'dpapi-unprotect-failed', 'wrong user get');
    assert.ok(before.equals(fs.readFileSync(credFileIn(stateDir))), 'failed read must not rewrite store');
    assert.equal(sB.status().degraded, false, 'runtime unprotect failure is not a degradation fallback');

    await sB.put('acct-other', payloadB);
    const sA2 = await createSecretStore({ stateDir, protector: userA.protector });
    assert.deepEqual(await sA2.get('acct-a'), payloadA);
    await expectUnavailable(() => sA2.get('acct-other'), 'dpapi-unprotect-failed', 'entry written by other user');
    await sA.close();
    await sB.close();
    await sA2.close();
  });

  await test('runtime protector failures: CREDENTIAL_UNAVAILABLE, state/file unchanged, never degrades to memory', async () => {
    const fake = createFakeProtector();
    const stateDir = stateDirFor('unit-runtime-failure');
    const store = await createSecretStore({ stateDir, protector: fake.protector });
    await store.put('acct-a', payloadA);
    const before = fs.readFileSync(credFileIn(stateDir));
    const beforeList = JSON.stringify(store.list());

    fake.fail.protect = 'dpapi-exit-1';
    await expectUnavailable(store.put('acct-a', payloadB), 'dpapi-protect-failed', 'put protect failure');
    await expectUnavailable(store.rotate('acct-a', payloadC), 'dpapi-protect-failed', 'rotate protect failure');
    assert.ok(before.equals(fs.readFileSync(credFileIn(stateDir))), 'failed write must not change file');
    assert.deepEqual(await store.get('acct-a'), payloadA);
    assert.equal(JSON.stringify(store.list()), beforeList, 'failed write must not change in-memory metadata');
    assert.equal(store.status().degraded, false);
    assert.equal(store.status().entries, 1);
    fake.fail.protect = null;

    fake.fail.unprotect = 'dpapi-exit-5';
    await expectUnavailable(() => store.get('acct-a'), 'dpapi-unprotect-failed', 'get unprotect failure');
    await expectUnavailable(
      () => store.withCredential('acct-a', async () => { throw new Error('callback must not run on failed unlock'); }),
      'dpapi-unprotect-failed',
      'withCredential unprotect failure',
    );
    assert.equal(store.status().degraded, false, 'failed unlock does not silently switch to memory');
    fake.fail.unprotect = null;

    assert.deepEqual(await store.get('acct-a'), payloadA);
    const r2 = await store.put('acct-a', payloadB);
    assert.equal(r2.version, 2);
    assert.equal(r2.hasPrevious, true);
    assert.deepEqual(await store.get('acct-a', { generation: 'previous' }), payloadA);
    assert.deepEqual(tmpLeftovers(stateDir), []);
    await store.close();
  });

  await test('concurrent puts are serialized (versions 1,2,3); withCredential only returns {used}; input validation', async () => {
    const store = await createSecretStore({ stateDir: stateDirFor('unit-concurrent'), protector: createFakeProtector().protector });
    const rs = await Promise.all([
      store.put('acct-c', { n: 1 }),
      store.put('acct-c', { n: 2 }),
      store.put('acct-c', { n: 3 }),
    ]);
    assert.deepEqual(rs.map((r) => r.version), [1, 2, 3]);
    assert.equal(rs.reduce((sum, r) => sum + r.version, 0), 6);
    assert.deepEqual(await store.get('acct-c'), { n: 3 });
    assert.deepEqual(await store.get('acct-c', { generation: 'previous' }), { n: 2 });

    const seen = [];
    const used = await store.withCredential('acct-c', async (value) => { seen.push(value.n); });
    assert.deepEqual(used, { used: true });
    assert.deepEqual(seen, [3]);
    assert.deepEqual(await store.withCredential('missing', async () => { throw new Error('must not run'); }), { used: false });
    await assert.rejects(
      store.withCredential('acct-c', async () => { throw new Error('callback boom'); }),
      /callback boom/,
    );

    await assert.rejects(store.rotate('acct-missing', { x: 1 }), (e) => e instanceof SecretStoreError && e.code === CREDENTIAL_CODES.NOT_FOUND && e.hint.length > 0);
    await assert.rejects(store.put('', { x: 1 }), (e) => e.code === CREDENTIAL_CODES.INVALID_ARGUMENT);
    await assert.rejects(store.put('k', undefined), (e) => e.code === CREDENTIAL_CODES.INVALID_ARGUMENT);
    await assert.rejects(store.get('acct-c', { generation: 'bogus' }), (e) => e.code === CREDENTIAL_CODES.INVALID_ARGUMENT);
    await assert.rejects(store.put('k', { big: 'x'.repeat(300000) }), (e) => e.code === CREDENTIAL_CODES.TOO_LARGE);
    assert.equal(await store.get('missing'), null);

    await store.close();
    assert.equal(store.status().closed, true);
    assert.equal(store.status().available, false);
    await expectUnavailable(() => store.get('acct-c'), 'store-closed', 'get after close');
    await expectUnavailable(store.put('acct-c', { n: 4 }), 'store-closed', 'put after close');
  });

  // =========================================================================
  // C. 仅内存回退
  // =========================================================================
  console.log('\n[unit: memory fallback]');

  await test('non-Windows platform falls back to memory, visibly degraded/non-persistent, writes nothing', async () => {
    const stateDir = stateDirFor('memory-platform-fallback');
    const events = [];
    const mem = await createSecretStore({ platform: 'linux', stateDir, onEvent: (e) => events.push(e) });
    assert.ok(mem instanceof MemorySecretStore);
    const st = mem.status();
    assert.equal(st.ok, true);
    assert.equal(st.available, true);
    assert.equal(st.mechanism, 'memory');
    assert.equal(st.store, 'memory');
    assert.equal(st.degraded, true);
    assert.equal(st.persistent, false);
    assert.equal(st.degradedReason, 'platform-unsupported');
    assert.equal(st.degradedDetail, 'linux');
    assert.equal(st.file, null);
    assert.equal(st.aclHardened, null);
    assert.ok(Array.isArray(st.warnings) && st.warnings.length >= 2);
    assert.ok(st.warnings.some((w) => w.includes('仅内存') || w.includes('重启')), 'warning says memory-only/restart');

    await mem.put('acct-a', payloadA);
    assert.deepEqual(await mem.get('acct-a'), payloadA);
    assert.equal(mem.has('acct-a'), true);
    const desc = mem.describe('acct-a');
    assert.equal(desc.present, true);
    assert.equal(desc.kind, 'memory');
    assert.equal(desc.degraded, true);
    assert.equal(desc.persistent, false);
    assert.equal(mem.describe('missing').present, false);
    assert.deepEqual(mem.listAccountIds(), ['acct-a']);
    assertNoSecret([mem.list(), mem.status(), mem.describe('acct-a'), events], 'memory metadata');

    let observed = null;
    assert.deepEqual(await mem.withCredential('acct-a', async (v) => { observed = v.token; }), { used: true });
    assert.equal(observed, FAKE_TOKEN);
    assert.equal(fs.existsSync(stateDir), false, 'memory fallback must not write files or directories');

    const restarted = await createSecretStore({ platform: 'linux', stateDir });
    assert.equal(await restarted.get('acct-a'), null, 'memory-only data is gone after restart');
    assert.equal(restarted.status().degraded, true);

    await expectUnavailable(
      createSecretStore({ platform: 'linux', allowMemoryFallback: false, stateDir }),
      'platform-unsupported',
      'platform fallback disallowed',
    );
    assert.equal(fs.existsSync(stateDir), false);

    await mem.rotate('acct-a', payloadB);
    assert.deepEqual(await mem.get('acct-a'), payloadB);
    assert.deepEqual(await mem.get('acct-a', { generation: 'previous' }), payloadA);
    assert.equal(await mem.delete('acct-a'), true);
    assert.equal(await mem.delete('acct-a'), false);
    assert.equal(await mem.get('acct-a'), null);
  });

  await test('DPAPI probe failure falls back to memory with explicit reason; allowMemoryFallback:false throws; existing file untouched', async () => {
    const stateDir = stateDirFor('memory-dpapi-fallback');
    const failing = createFakeProtector();
    failing.fail.probe = 'dpapi-exit-9';
    const events = [];
    const mem = await createSecretStore({ stateDir, protector: failing.protector, onEvent: (e) => events.push(e) });
    assert.ok(mem instanceof MemorySecretStore);
    const st = mem.status();
    assert.equal(st.mechanism, 'memory');
    assert.equal(st.degraded, true);
    assert.equal(st.persistent, false);
    assert.equal(st.degradedReason, 'dpapi-unavailable');
    assert.equal(st.degradedDetail, 'dpapi-exit-9');
    assert.equal(st.file, null);
    assert.ok(st.warnings.some((w) => w.includes('DPAPI 不可用')), 'warning names DPAPI unavailability');
    assert.equal(failing.calls.probe, 1);
    assert.equal(failing.calls.protect, 0);

    await mem.put('acct-a', payloadA);
    assert.deepEqual(await mem.get('acct-a'), payloadA);
    assert.equal(failing.calls.protect, 0, 'memory fallback must not call protector');
    assert.equal(fs.existsSync(stateDir), false, 'memory fallback writes nothing');
    assertNoSecret([events, mem.list(), mem.status()], 'fallback diagnostics');

    const again = await createSecretStore({ stateDir, protector: failing.protector });
    assert.equal(failing.calls.probe, 2);
    assert.equal(await again.get('acct-a'), null, 'fallback memory does not survive restart');

    const strict = createFakeProtector();
    strict.fail.probe = 'dpapi-exit-7';
    const err = await expectUnavailable(
      createSecretStore({ stateDir, protector: strict.protector, allowMemoryFallback: false }),
      null,
      'DPAPI unavailable + fallback disallowed',
    );
    assert.ok(err.reason.startsWith('dpapi-unavailable:'), 'reason carries dpapi-unavailable');
    assert.equal(fs.existsSync(stateDir), false);

    // 已有旧凭据库时回退到内存：必须警告、且不读取/不覆盖旧文件
    const existingDir = stateDirFor('memory-existing-file');
    fs.mkdirSync(path.join(existingDir, 'qq'), { recursive: true });
    const sentinel = '{"sentinel":"existing-store-must-not-be-touched"}';
    fs.writeFileSync(credFileIn(existingDir), sentinel, 'utf8');
    const third = createFakeProtector();
    third.fail.probe = 'dpapi-exit-3';
    const mem3 = await createSecretStore({ stateDir: existingDir, protector: third.protector });
    assert.equal(mem3.status().degraded, true);
    assert.ok(mem3.status().warnings.some((w) => w.includes('已有 DPAPI 凭据库')), 'warning about existing locked store');
    await mem3.put('acct-a', payloadA);
    assert.equal(fs.readFileSync(credFileIn(existingDir), 'utf8'), sentinel, 'fallback must not overwrite existing store');
    assert.equal(await mem3.get('acct-a') !== null, true);
  });

  await test('explicit memory mode: memory-only-requested, no probe, no files', async () => {
    const fake = createFakeProtector();
    fake.fail.probe = 'must-not-be-called';
    const stateDir = stateDirFor('memory-explicit');
    const mem = await createSecretStore({ mode: 'memory', stateDir, protector: fake.protector });
    assert.ok(mem instanceof MemorySecretStore);
    assert.equal(fake.calls.probe, 0, 'explicit memory mode must not spawn DPAPI probe');
    const st = mem.status();
    assert.equal(st.degraded, true);
    assert.equal(st.persistent, false);
    assert.equal(st.degradedReason, 'memory-only-requested');
    assert.equal(st.file, null);
    assert.equal(st.mechanism, 'memory');
    assert.equal(st.ok, true);
    assert.ok(st.warnings.some((w) => w.includes('仅内存')));
    await mem.put('acct-a', payloadA);
    assert.deepEqual(await mem.get('acct-a'), payloadA);
    assert.equal(fs.existsSync(stateDir), false);
    const mem2 = await createSecretStore({ memoryOnly: true });
    assert.equal(mem2.status().degradedReason, 'memory-only-requested');
    assert.equal(mem2.status().persistent, false);
  });

  // =========================================================================
  // D. redact 辅助
  // =========================================================================
  console.log('\n[unit: redaction]');

  await test('redact(): object keys, uin, verification code vs structured error code, qr metadata; input not mutated', async () => {
    const input = {
      token: FAKE_TOKEN,
      accessToken: 'access-zzz',
      refresh_token: FAKE_REFRESH,
      cookie: FAKE_COOKIE,
      password: FAKE_PASSWORD,
      authorization: 'Bearer auth-zzz',
      qrCode: 'qr-zzz',
      qr: 'qr-raw-zzz',
      qrDataUrl: 'data:image/png;base64,zzz',
      qrId: 'qr-id-ok',
      qrStatus: 'pending',
      uin: FAKE_UIN,
      userId: '987654321',
      groupId: 12345678,
      code: '123456',
      otpCode: '654321',
      errorCode: 'QQ_NATIVE_TIMEOUT',
      credentials: { inner: 'cred-zzz' },
      nested: { token: 'nested-zzz', keep: 'visible' },
      note: 'hello world',
      normalNumber: 42,
      normalBool: true,
      nil: null,
    };
    const out = redact(input);
    for (const key of ['token', 'accessToken', 'refresh_token', 'cookie', 'password', 'authorization', 'qrCode', 'qr', 'qrDataUrl', 'credentials']) {
      assert.equal(out[key], REDACTED, `${key} must be redacted`);
    }
    assert.equal(out.qrId, 'qr-id-ok');
    assert.equal(out.qrStatus, 'pending');
    assert.equal(out.uin, '12*****89');
    assert.equal(out.userId, '98*****21');
    assert.equal(out.groupId, '12****78');
    assert.equal(out.code, REDACTED);
    assert.equal(out.otpCode, REDACTED);
    assert.equal(out.errorCode, 'QQ_NATIVE_TIMEOUT');
    assert.equal(out.nested.token, REDACTED);
    assert.equal(out.nested.keep, 'visible');
    assert.equal(out.note, 'hello world');
    assert.equal(out.normalNumber, 42);
    assert.equal(out.normalBool, true);
    assert.equal(out.nil, null);
    assert.equal(input.token, FAKE_TOKEN, 'redact must not mutate input');
    const json = JSON.stringify(out);
    assertNoSecret(json, 'redacted object JSON');
    for (const raw of ['access-zzz', 'auth-zzz', 'qr-zzz', 'qr-raw-zzz', 'zzz', '654321', 'cred-zzz', 'nested-zzz']) {
      assert.equal(json.includes(raw), false, `raw sensitive fragment leaked: ${raw}`);
    }
    assert.ok(json.includes('hello world'));
    assert.ok(json.includes('QQ_NATIVE_TIMEOUT'));
    assert.equal(classifySensitiveKey('qrId'), null);
    assert.equal(classifySensitiveKey('uin'), 'identifier');
    assert.equal(classifySensitiveKey('token'), 'secret');
    assert.equal(classifySensitiveKey('qrCode'), 'secret');
    assert.equal(classifySensitiveKey('errorCode'), null);
    assert.equal(isStructuredErrorCode('QQ_NATIVE_TIMEOUT'), true);
    assert.equal(isStructuredErrorCode('123456'), false);

    assert.deepEqual(redact(['x', { token: 's' }]), ['x', { token: REDACTED }]);

    // Error 与循环引用
    const err = new Error(`request failed token=${FAKE_TOKEN} uin=${FAKE_UIN}`);
    err.code = 'QQ_NATIVE_TIMEOUT';
    err.hint = `relogin ${FAKE_UIN}`;
    const redErr = redact(err, { secrets: [FAKE_TOKEN], uins: [FAKE_UIN] });
    assert.equal(redErr.code, 'QQ_NATIVE_TIMEOUT');
    assert.equal(redErr.hint.includes('relogin'), true);
    assert.equal('stack' in redErr, false, 'stack omitted by default');
    assertNoSecret(JSON.stringify(redErr), 'redacted Error serialization');
    const circ = { a: 1 };
    circ.self = circ;
    assert.equal(redact(circ).self, '[Circular]');
  });

  await test('redactString(): headers, cookies, query params, key=value, known secrets and uin boundaries; redactUin edges', async () => {
    const text = [
      'Authorization: Bearer abcdef123456',
      'Cookie: uin=o0123456789; skey=@secretcookie',
      'https://example.invalid/cb?access_token=abc123&code=123456&x=1',
      '{"refresh_token":"zzzsecret","token":"yyysecret","qrId":"qr-id-ok","errorCode":"QQ_NATIVE_TIMEOUT"}',
      `password=${FAKE_PASSWORD}`,
    ].join('\n');
    const out = redactString(text, { secrets: [FAKE_PASSWORD], uins: [FAKE_UIN] });
    for (const raw of ['abcdef123456', '@secretcookie', 'o0123456789', 'abc123', 'zzzsecret', 'yyysecret', FAKE_PASSWORD, '123456']) {
      assert.equal(out.includes(raw), false, `redacted text still contains a raw secret fragment`);
    }
    assert.ok(out.includes('Authorization:'));
    assert.ok(out.includes('Cookie:'));
    assert.ok(out.includes('x=1'));
    assert.ok(out.includes('qr-id-ok'));
    assert.ok(out.includes('QQ_NATIVE_TIMEOUT'));
    assert.ok(out.includes(REDACTED));

    assert.equal(redactString(`plain ${FAKE_TOKEN} tail`, { secrets: [FAKE_TOKEN] }), 'plain [REDACTED] tail');
    const s = redactString(`self=${FAKE_UIN}; order=11234567890; prefix=1123456789`, { uins: [FAKE_UIN] });
    assert.equal(s.includes(`self=${FAKE_UIN}`), false);
    assert.ok(s.includes('self=12*****89'));
    assert.ok(s.includes('11234567890'), 'uin replacement respects digit boundaries');
    assert.ok(s.includes('prefix=1123456789'), 'longer number containing uin digits is not partially rewritten');

    assert.equal(redactUin('123456789'), '12*****89');
    assert.equal(redactUin(123456789), '12*****89');
    assert.equal(redactUin(''), '');
    assert.equal(redactUin(null), '');
    assert.equal(redactUin(undefined), '');
    assert.equal(redactUin('1234'), '1**4');
    assert.equal(redactUin('12'), '**');
    assert.equal(redactUin('1'), '*');
  });

  await test('stateful Redactor: add/remove/clear known secrets and uins', async () => {
    const redactor = createRedactor({ secrets: [FAKE_TOKEN], uins: [FAKE_UIN] });
    assert.equal(redactor.redactString(`x=${FAKE_TOKEN}`), 'x=[REDACTED]');
    assert.equal(redactor.redactString(`uin ${FAKE_UIN}`).includes(FAKE_UIN), false);
    redactor.addSecret(FAKE_PASSWORD).addUin('987654321');
    const o = redactor.redact({ password: FAKE_PASSWORD, userId: '987654321', token: FAKE_TOKEN });
    assert.equal(o.password, REDACTED);
    assert.equal(o.userId, '98*****21');
    assert.equal(o.token, REDACTED);
    assert.equal(redactor.secretCount, 2);
    assert.equal(redactor.uinCount, 2);
    assert.equal(redactor.listSecrets().length, 2);
    redactor.removeSecret(FAKE_PASSWORD);
    assert.equal(redactor.secretCount, 1);
    assert.equal(redactor.redactString(FAKE_PASSWORD).includes(FAKE_PASSWORD), true, 'unknown raw string is not magically redacted');
    redactor.clear();
    assert.equal(redactor.secretCount, 0);
    assert.equal(redactor.uinCount, 0);
  });

  // =========================================================================
  // E. 诊断输出不泄漏 + 同步 API 约束 + 路径解析
  // =========================================================================
  console.log('\n[unit: diagnostics / sync API]');

  await test('events/descriptors/status/errors never contain plaintext; sync API requires init; path resolver', async () => {
    const fake = createFakeProtector();
    const events = [];
    const stateDir = stateDirFor('unit-leak-check');
    const store = await createSecretStore({ stateDir, protector: fake.protector, onEvent: (e) => events.push(e) });
    await store.put('acct-a', payloadA);
    await store.rotate('acct-a', payloadB);
    assert.deepEqual(await store.get('acct-a'), payloadB);
    assert.deepEqual(await store.get('acct-a', { generation: 'previous' }), payloadA);
    let observed = null;
    assert.deepEqual(await store.withCredential('acct-a', async (v) => { observed = v.token; }), { used: true });
    assert.equal(observed, FAKE_TOKEN_2);

    const diagnostics = {
      events,
      list: store.list(),
      status: store.status(),
      describe: store.describe('acct-a'),
      missing: store.describe('acct-nope'),
      withResult: { used: true },
    };
    assertNoSecret(diagnostics, 'diagnostics/events/list/status');
    assertNoSecret(JSON.stringify(events), 'events JSON');
    assert.equal(events.every((e) => !('value' in e) && !('token' in e) && !('cookie' in e)), true);
    const types = new Set(events.map((e) => e.type));
    for (const t of ['put', 'rotate', 'get']) assert.ok(types.has(t), `event type ${t} emitted`);

    fake.fail.unprotect = 'dpapi-exit-1';
    const err = await expectUnavailable(() => store.get('acct-a'), 'dpapi-unprotect-failed', 'serialized error');
    assertNoSecret(err.toJSON(), 'error toResult');
    assertNoSecret(JSON.stringify(err), 'error JSON');
    assertNoSecret(err.message, 'error message');
    assert.deepEqual(Object.keys(err.toJSON()).sort(), ['code', 'error', 'hint', 'ok']);
    fake.fail.unprotect = null;

    // 同步接口在 init 前必须明确报 CREDENTIAL_STORE_NOT_READY，而不是静默空结果
    const notReadyDir = stateDirFor('unit-not-ready');
    const fresh = new SecretStore({ file: path.join(notReadyDir, 'qq', 'credentials.dpapi.json'), protector: fake.protector });
    assert.equal(fresh.status().initialized, false);
    assert.equal(fresh.status().available, false);
    assert.throws(
      () => fresh.describe('acct-a'),
      (e) => e instanceof SecretStoreError && e.code === CREDENTIAL_CODES.NOT_READY && e.hint.length > 0,
    );
    assert.equal(fs.existsSync(notReadyDir), false, 'constructing a store must not create directories');

    // 路径解析
    const r1 = resolveCredentialFile({ stateDir: path.join(tempRoot, 'resolve-state') });
    assert.equal(r1, path.join(path.resolve(tempRoot, 'resolve-state'), 'qq', 'credentials.dpapi.json'));
    const r2 = resolveCredentialFile({ file: path.join(tempRoot, 'explicit.json') });
    assert.equal(r2, path.resolve(tempRoot, 'explicit.json'));
    const r3 = resolveCredentialFile({});
    assert.ok(r3.endsWith(path.join('state', 'qq', 'credentials.dpapi.json')));
    await store.close();
  });

  // =========================================================================
  // F. 结束前扫描整棵临时树：任何假明文都不得落盘
  // =========================================================================
  await test('temp tree final scan: no fake credential plaintext anywhere on disk', () => {
    const hits = scanForNeedles(tempRoot);
    assert.deepEqual(hits, [], `plaintext found in files under temp dir: ${JSON.stringify(hits)}`);
  });
} finally {
  fs.rmSync(tempRoot, { recursive: true, force: true });
  cleanupOk = !fs.existsSync(tempRoot);
  console.log(`\ncleanup: temp dir ${cleanupOk ? 'removed' : `STILL EXISTS: ${tempRoot}`}`);
}

if (!cleanupOk) {
  console.error('FAIL cleanup: temp directory still exists');
  process.exitCode = 1;
}
console.log(
  `${results.passed} passed, ${results.failed} failed, ${results.skipped} skipped` +
  ` (real Windows DPAPI: ${realDpapiOk ? 'enabled' : `unavailable: ${realProbeReason}`})`,
);
if (results.failed > 0) process.exitCode = 1;
