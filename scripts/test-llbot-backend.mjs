#!/usr/bin/env node
// scripts/test-llbot-backend.mjs
// LLBot（LuckyLilliaBot）外部 OneBot 11 后端 Phase 1 的离线测试。
//
// 只用本机 127.0.0.1 的假 OneBot 夹具（scripts/fixtures/onebot-server.mjs，端口由系统分配为 0）
// 与临时目录里的假 LLBot 数据目录；绝不访问真实 LLBot / SnowLuma / QQ 端口，不读写真实 config.json。
//
// 覆盖：
//   1. 配置发现（显式 > 环境变量 > LLBot plugins.json）、实例选择、notes、token 脱敏
//   2. 插件 API：GET/POST 保存、字段保留、错误码、405、跨源、保存/读取失败
//   3. POST /test：成功 / 401 / 超时 / 非法响应 / 连接失败 / 无配置 / 缺 httpUrl / 不落盘
//   4. 引擎：llbot 显式能力白名单（send_group_msg 通过、QZone 拒绝且不发请求）、Bearer token、WS 事件
//   5. engine-bot 的 options 透传（timeoutMs/allowUnknown/signal 等不会被吃掉）
//   6. main.js 失败账本：能力门控拒绝不算通道故障、不触发唤醒暂停
//   7. P1：能力拒绝在 sendMessagesV2 包装 / 发送 API / /api/status 快照中保持可见（code/hint）
//
// 运行：node scripts/test-llbot-backend.mjs

import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { createOneBotFixture } from './fixtures/onebot-server.mjs';
import {
  discoverLLBot, publicLLBotView, testLLBotConnection, redactSecrets,
  LLBOT_SUPPORTED_ACTIONS, LLBOT_DISABLED_ACTIONS, LLBOT_ERROR_CODES
} from '../src/qq-runtime/llbot.js';
import {
  createQQEngine, buildQQBackendOptions, resolveQQBackend
} from '../src/qq-runtime/engine.js';
import { createEngineBotAdapter } from '../src/qq-runtime/engine-bot.js';
import {
  createQQBackendApiService, QQ_BACKEND_CODES, QQ_BACKEND_ALLOWED, normalizeLLBotPatch
} from '../plugins/SurfCore-X/lib/qq-backend-api.js';
import { normalizeQqConfig, deepMerge } from '../plugins/SurfCore-X/lib/store.js';

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), '..');

/* ------------------------------------------------------------------ 断言工具 */

let passed = 0;
const failures = [];
const sectionFailures = new Map();
let currentSection = '(setup)';

function section(name) {
  currentSection = name;
  console.log(`\n== ${name}`);
}
function recordFailure(name, err) {
  const text = `${name}: ${err?.message ?? err}`;
  failures.push(text);
  if (!sectionFailures.has(currentSection)) sectionFailures.set(currentSection, []);
  sectionFailures.get(currentSection).push(text);
  console.error(`  ✗ ${name}\n      ${String(err?.stack ?? err).split('\n').slice(0, 4).join('\n      ')}`);
}
function check(name, fn) {
  try { fn(); passed += 1; console.log(`  ✓ ${name}`); }
  catch (err) { recordFailure(name, err); }
}
async function checkAsync(name, fn) {
  try { await fn(); passed += 1; console.log(`  ✓ ${name}`); }
  catch (err) { recordFailure(name, err); }
}
function ok(cond, msg) { if (!cond) throw new Error(msg || '断言失败'); }
function eq(actual, expected, msg) { assert.deepStrictEqual(actual, expected, msg); }
function includes(haystack, needle, msg) {
  if (!String(haystack ?? '').includes(needle)) throw new Error(`${msg || '应包含子串'}：「${needle}」不在 ${JSON.stringify(haystack)} 中`);
}
function notIncludes(haystack, needle, msg) {
  if (String(haystack ?? '').includes(needle)) throw new Error(`${msg || '不应包含'}：「${needle}」出现在 ${JSON.stringify(String(haystack).slice(0, 300))}`);
}
function isErrorEnvelope(json, code, label = '') {
  ok(json && typeof json === 'object', `${label} 响应不是 JSON 对象`);
  ok(json.ok === false, `${label} 期望 ok:false，实际 ${JSON.stringify(json).slice(0, 200)}`);
  ok(typeof json.error === 'string' && json.error.trim() !== '', `${label} error 为空`);
  ok(typeof json.hint === 'string' && json.hint.trim() !== '', `${label} hint 为空`);
  if (code) ok(json.code === code, `${label} code 期望 ${code}，实际 ${json.code}（${json.error}）`);
}

/* ------------------------------------------------------------------ 路径与 token */

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-llbot-test-'));
const HOME_EMPTY = path.join(TMP, 'empty-home');
fs.mkdirSync(HOME_EMPTY, { recursive: true });
const LLB_ROOT = path.join(TMP, 'llb-data');
const INST_ROOT = path.join(LLB_ROOT, 'data', 'instances');
const MAIN_DIR = path.join(INST_ROOT, 'main');
const ALT_DIR = path.join(INST_ROOT, 'alt');
const LLB_INSTALL = path.join(TMP, 'llb-install');
const EMPTY_LLB = path.join(TMP, 'empty-llb');

const HTTP_TOKEN = 'llbot-fixture-token-7f3a';
const NEW_HTTP_TOKEN = 'api-new-http-token-91c2';
const NEW_WS_TOKEN = 'api-new-ws-token-44e0';
const ALT_HTTP_TOKEN = 'alt-http-secret-token-6b1d';
const ALT_WS_TOKEN = 'alt-ws-secret-token-2c9e';
const SNOWLUMA_TOKEN = 'snowluma-secret-token-0a1b';
const QQ_SHARED_TOKEN = 'qq-shared-secret-token-3d4e';
const ROOT_SECRET = 'root-secret-value-5f6a';

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2), 'utf8');
}

/* ------------------------------------------------------------------ 假 OneBot 请求层 */

function makeRecordingFetch() {
  const calls = [];
  const fn = async (url, init = {}) => {
    const headers = init.headers || {};
    calls.push({
      url: String(url),
      method: init.method || 'GET',
      auth: headers.authorization || headers.Authorization || '',
      body: typeof init.body === 'string' ? init.body : '',
      at: Date.now()
    });
    return fetch(url, init);
  };
  fn.calls = calls;
  return fn;
}

/**
 * 直接调用 createQQBackendApiService().handle()，用内存里的 req/res 模拟 Node http。
 * return {status, headers, text, json}
 */
function callApi(service, { method = 'GET', path: p = '/dsh-surfcore/api/qq-backend', body, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    let payload = body;
    if (payload !== undefined && typeof payload !== 'string') payload = JSON.stringify(payload);
    const req = Readable.from(payload === undefined || payload === null ? [] : [Buffer.from(payload, 'utf8')]);
    req.method = method;
    req.url = p;
    req.headers = { host: '127.0.0.1:3100', ...headers };
    const outHeaders = {};
    const chunks = [];
    let statusCode = 0;
    const res = {
      statusCode: 200,
      headersSent: false,
      setHeader(k, v) { outHeaders[String(k).toLowerCase()] = v; },
      writeHead(code, hdrs) {
        statusCode = code;
        this.statusCode = code;
        this.headersSent = true;
        if (hdrs && typeof hdrs === 'object') {
          for (const [k, v] of Object.entries(hdrs)) outHeaders[String(k).toLowerCase()] = v;
        }
        return this;
      },
      end(data) {
        if (data !== undefined && data !== null) chunks.push(Buffer.isBuffer(data) ? data : Buffer.from(String(data), 'utf8'));
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = JSON.parse(text); } catch { /* 非 JSON */ }
        resolve({ status: statusCode || this.statusCode, headers: outHeaders, text, json });
      }
    };
    Promise.resolve(service.handle(req, res, new URL(p, 'http://127.0.0.1:3100'))).catch(reject);
  });
}

function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

async function getClosedPort() {
  return await new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
  });
}

const baseConfig = () => ({
  version: 1,
  snowluma: { accessToken: SNOWLUMA_TOKEN, wsUrl: 'ws://127.0.0.1:1/never' },
  qq: {
    backend: 'legacy-snowluma',
    accessToken: QQ_SHARED_TOKEN,
    custom: { keep: 'yes' },
    llbot: {
      dataDir: LLB_ROOT,
      installDir: LLB_INSTALL,
      httpUrl: '', wsUrl: '', accessToken: '', httpToken: '', wsToken: '',
      instance: '', uin: '', allowLaunch: false, launcherPath: ''
    }
  },
  otherRoot: { keep: true },
  rootSecret: ROOT_SECRET
});

function makeService({ config, bridgeStatus, env = {}, platform = 'win32', homeDir = HOME_EMPTY,
  bridgeTimeoutMs, llbotTestTimeoutMs, fetchImpl, saveImpl, readImpl } = {}) {
  const store = { config: structuredClone(config), saveCalls: [], readCount: 0 };
  const readQqConfig = readImpl ?? (() => { store.readCount += 1; return store.config; });
  const saveQqConfig = saveImpl ?? ((patch) => {
    store.saveCalls.push(structuredClone(patch));
    store.config = normalizeQqConfig(deepMerge(structuredClone(store.config), patch));
  });
  const service = createQQBackendApiService({
    readQqConfig, saveQqConfig, env, platform, homeDir, bridgeStatus, bridgeTimeoutMs, llbotTestTimeoutMs, fetchImpl
  });
  return { store, service, readQqConfig, saveQqConfig };
}

/* ------------------------------------------------------------------ 主流程 */

const fx = await createOneBotFixture({ token: HTTP_TOKEN, autoHeartbeatMs: 150 });
let exitCode = 0;

// 夹具清理由 finally 兜底；watchdog 防止断言外的挂起拖死 CI。
const watchdog = setTimeout(() => {
  console.error('\n[test-llbot-backend] 超时（90s），强制结束');
  process.exit(1);
}, 90_000);
watchdog.unref?.();

try {
  /* ---------- 假 LLBot 数据目录 ---------- */
  fs.mkdirSync(MAIN_DIR, { recursive: true });
  fs.mkdirSync(ALT_DIR, { recursive: true });
  fs.mkdirSync(LLB_INSTALL, { recursive: true });
  fs.mkdirSync(path.join(EMPTY_LLB, 'data', 'instances'), { recursive: true });

  writeJson(path.join(MAIN_DIR, 'plugins.json'), {
    version: 1,
    entries: [
      { id: 'other', name: '@fixture/not-onebot', config: {} },
      {
        id: 'onebot-main',
        name: '@luckylillia-dev/plugin-onebot11',
        config: {
          connect: [
            { type: 'http', host: '127.0.0.1', enable: true, port: fx.port, token: HTTP_TOKEN },
            { type: 'ws', host: '0.0.0.0', enable: true, port: fx.port, token: HTTP_TOKEN },
            { type: 'ws-reverse', enable: true, url: 'ws://127.0.0.1:9/reverse', token: 'reverse-should-not-leak' },
            { type: 'http', host: '127.0.0.1', enable: false, port: 39999, token: 'disabled-http-token' }
          ]
        }
      }
    ],
    trusted: []
  });
  writeJson(path.join(MAIN_DIR, 'settings.json'), {
    log: true,
    webui: { enable: true, host: '0.0.0.0', port: 3080 },
    account: { uin: '222222' }
  });
  writeJson(path.join(ALT_DIR, 'plugins.json'), {
    version: 1,
    entries: [{
      id: 'onebot-alt',
      name: '@luckylillia-dev/plugin-onebot11',
      config: {
        connect: [
          { type: 'http', host: '127.0.0.1', enable: true, port: 38124, token: ALT_HTTP_TOKEN },
          { type: 'ws', host: '127.0.0.1', enable: true, port: 38125, token: ALT_WS_TOKEN }
        ]
      }
    }]
  });
  writeJson(path.join(ALT_DIR, 'settings.json'), {
    webui: { enable: true, host: '127.0.0.1', port: 3081 },
    account: { uin: '333333' }
  });
  // 明确保证 main 的 mtime 比 alt 新（不依赖写入顺序）。
  const nowSec = Date.now() / 1000;
  for (const [dir, t] of [[MAIN_DIR, nowSec], [ALT_DIR, nowSec - 300]]) {
    for (const f of ['plugins.json', 'settings.json']) fs.utimesSync(path.join(dir, f), t, t);
    fs.utimesSync(dir, t, t);
  }
  // 注意：instRoot 目录自身的 mtime 由子目录创建决定，这里不影响排序（排序看的是实例目录的 mtime）。

  /* ================================================================ 1. 配置发现 */
  section('1. discoverLLBot：显式 > 环境变量 > LLBot 插件配置');

  await checkAsync('dataDir 自动发现 main 实例：HTTP/WS/token/webui/uin', async () => {
    const r = discoverLLBot({ config: { dataDir: LLB_ROOT, installDir: LLB_INSTALL }, env: {}, platform: 'win32', homeDir: HOME_EMPTY });
    eq(r.httpUrl, `http://127.0.0.1:${fx.port}`);
    eq(r.wsUrl, `ws://127.0.0.1:${fx.port}`);
    eq(r.httpToken, HTTP_TOKEN);
    eq(r.wsToken, HTTP_TOKEN);
    eq(r.instance, 'main');
    eq(r.instanceName, 'main');
    eq(r.uin, '222222');
    eq(r.webuiUrl, 'http://127.0.0.1:3080');
    eq(r.discovered, true);
    eq(r.discoveredFrom, 'llbot-config');
    eq(r.tokenConfigured, true);
    eq(r.installed, true);
    eq(r.located, true);
    eq(r.allowLaunch, false);
    eq(r.sources.httpUrl, 'llbot-config');
    eq(r.sources.wsUrl, 'llbot-config');
    eq(r.sources.httpToken, 'llbot-config');
    ok(r.notes.some((n) => n.includes('发现 2 个 LLBot 实例')), '多实例时应有提示');
    ok(r.notes.some((n) => n.includes('ws-reverse')), 'ws-reverse 未被使用应有提示');
    ok(r.notes.some((n) => n.includes('按最近修改')), '多实例按最近修改选择的提示缺失');
    notIncludes(r.notes.join('\n'), HTTP_TOKEN);
    notIncludes(r.notes.join('\n'), ALT_HTTP_TOKEN);
    notIncludes(r.notes.join('\n'), 'reverse-should-not-leak');
    notIncludes(r.notes.join('\n'), 'disabled-http-token');
  });

  await checkAsync('publicLLBotView 只有约定字段、不含 token', async () => {
    const r = discoverLLBot({ config: { dataDir: LLB_ROOT, installDir: LLB_INSTALL }, env: {}, platform: 'win32', homeDir: HOME_EMPTY });
    const v = publicLLBotView(r);
    eq(Object.keys(v).sort(), ['dataDir', 'discovered', 'discoveredFrom', 'httpUrl', 'installDir', 'installed', 'notes', 'tokenConfigured', 'webuiUrl', 'wsUrl']);
    eq(v.tokenConfigured, true);
    eq(v.discovered, true);
    eq(v.discoveredFrom, 'llbot-config');
    eq(v.installed, true);
    eq(v.installDir, LLB_INSTALL);
    ok(Array.isArray(v.notes) && v.notes.length > 0);
    for (const s of [HTTP_TOKEN, ALT_HTTP_TOKEN, 'reverse-should-not-leak']) notIncludes(JSON.stringify(v), s);
  });

  await checkAsync('显式配置优先于环境变量与发现结果；allowLaunch 只提示不启动', async () => {
    const env = {
      LLBOT_HTTP_URL: 'http://127.0.0.1:42000', LLBOT_WS_URL: 'ws://127.0.0.1:42001',
      LLBOT_HTTP_TOKEN: 'env-http-token', LLBOT_WS_TOKEN: 'env-ws-token', LLBOT_ACCESS_TOKEN: 'env-shared-token'
    };
    const r = discoverLLBot({
      config: {
        dataDir: LLB_ROOT, httpUrl: 'http://127.0.0.1:41000/', wsUrl: 'ws://127.0.0.1:41001/',
        httpToken: 'explicit-http-token', accessToken: 'explicit-shared-token', allowLaunch: true
      },
      env, platform: 'win32', homeDir: HOME_EMPTY
    });
    eq(r.httpUrl, 'http://127.0.0.1:41000');
    eq(r.wsUrl, 'ws://127.0.0.1:41001');
    eq(r.httpToken, 'explicit-http-token');
    eq(r.wsToken, 'explicit-shared-token');
    eq(r.sources.httpUrl, 'explicit');
    eq(r.sources.wsUrl, 'explicit');
    eq(r.sources.httpToken, 'explicit');
    eq(r.sources.wsToken, 'explicit');
    eq(r.discovered, false);
    eq(r.discoveredFrom, 'none');
    eq(r.allowLaunch, false);
    ok(r.notes.some((n) => n.includes('Phase 1 不会自动启动 LLBot')), 'allowLaunch 应给出不自动启动的提示');
    eq(r.webuiUrl, 'http://127.0.0.1:3080');
  });

  await checkAsync('环境变量优先于 LLBot 插件配置（全部来自 env 时 discoveredFrom=env）', async () => {
    const env = {
      LLBOT_DATA_DIR: LLB_ROOT, LLBOT_HTTP_URL: 'http://127.0.0.1:43000', LLBOT_WS_URL: 'ws://127.0.0.1:43001',
      LLBOT_HTTP_TOKEN: 'env-http-token', LLBOT_WS_TOKEN: 'env-ws-token'
    };
    const r = discoverLLBot({ config: {}, env, platform: 'win32', homeDir: HOME_EMPTY });
    eq(r.dataDir, LLB_ROOT);
    eq(r.sources.dataDir, 'env');
    eq(r.httpUrl, 'http://127.0.0.1:43000');
    eq(r.wsUrl, 'ws://127.0.0.1:43001');
    eq(r.httpToken, 'env-http-token');
    eq(r.wsToken, 'env-ws-token');
    eq(r.discovered, true);
    eq(r.discoveredFrom, 'env');
    eq(r.instance, 'main');
  });

  await checkAsync('LLBOT_HOME 可作数据目录；显式 dataDir 仍优先', async () => {
    const r = discoverLLBot({ config: {}, env: { LLBOT_HOME: LLB_ROOT }, platform: 'win32', homeDir: HOME_EMPTY });
    eq(r.dataDir, LLB_ROOT);
    eq(r.sources.dataDir, 'env');
    const r2 = discoverLLBot({ config: { dataDir: EMPTY_LLB }, env: { LLBOT_HOME: LLB_ROOT }, platform: 'win32', homeDir: HOME_EMPTY });
    eq(r2.dataDir, EMPTY_LLB);
    eq(r2.httpUrl, '');
  });

  await checkAsync('instance 选择 alt 实例（静态端口 38124/38125）', async () => {
    const r = discoverLLBot({ config: { dataDir: LLB_ROOT, instance: 'alt' }, env: {}, platform: 'win32', homeDir: HOME_EMPTY });
    eq(r.instance, 'alt');
    eq(r.uin, '333333');
    eq(r.httpUrl, 'http://127.0.0.1:38124');
    eq(r.wsUrl, 'ws://127.0.0.1:38125');
    eq(r.httpToken, ALT_HTTP_TOKEN);
    eq(r.wsToken, ALT_WS_TOKEN);
    eq(r.webuiUrl, 'http://127.0.0.1:3081');
    ok(r.notes.some((n) => n.includes('按 qq.llbot.instance')), '应按指定实例选择的提示');
  });

  await checkAsync('uin 选择 alt 实例', async () => {
    const r = discoverLLBot({ config: { dataDir: LLB_ROOT, uin: '333333' }, env: {}, platform: 'win32', homeDir: HOME_EMPTY });
    eq(r.instance, 'alt');
    eq(r.uin, '333333');
    eq(r.httpUrl, 'http://127.0.0.1:38124');
  });

  await checkAsync('未命中的 instance / uin 回退自动选择并给出 notes', async () => {
    const r = discoverLLBot({ config: { dataDir: LLB_ROOT, instance: 'nope' }, env: {}, platform: 'win32', homeDir: HOME_EMPTY });
    eq(r.httpUrl, `http://127.0.0.1:${fx.port}`, '未命中的 instance 应回退到最近修改的 main 实例端点');
    eq(r.uin, '222222');
    ok(r.notes.some((n) => n.includes('未找到指定实例「nope」')), 'instance 未命中应有提示');
    const r2 = discoverLLBot({ config: { dataDir: LLB_ROOT, uin: '999999' }, env: {}, platform: 'win32', homeDir: HOME_EMPTY });
    eq(r2.instance, 'main');
    eq(r2.httpUrl, `http://127.0.0.1:${fx.port}`);
    ok(r2.notes.some((n) => n.includes('指定的 uin「999999」')), 'uin 未命中应有提示');
  });

  await checkAsync('dataDir 不存在 / 未找到数据目录的 notes', async () => {
    const missing = path.join(TMP, 'no-such-llb');
    const r = discoverLLBot({ config: { dataDir: missing }, env: {}, platform: 'win32', homeDir: HOME_EMPTY });
    eq(r.httpUrl, '');
    eq(r.located, false);
    eq(r.discovered, false);
    ok(r.notes.some((n) => n.includes('不存在')), 'dataDir 不存在应有提示');
    const r2 = discoverLLBot({ config: {}, env: {}, platform: 'linux', homeDir: HOME_EMPTY });
    eq(r2.dataDir, '');
    ok(r2.notes.some((n) => n.includes('未找到 LLBot 数据目录')), '无数据目录应有提示');
    ok(r2.notes.some((n) => n.includes('dataDir') || n.includes('httpUrl')), '无数据目录时 notes 应给出下一步（dataDir/httpUrl）');
  });

  await checkAsync('坏实例 plugins.json 被跳过并给出提示', async () => {
    const brokenDir = path.join(INST_ROOT, 'broken');
    fs.mkdirSync(brokenDir, { recursive: true });
    fs.writeFileSync(path.join(brokenDir, 'plugins.json'), '{ definitely-not-json', 'utf8');
    try {
      const r = discoverLLBot({ config: { dataDir: LLB_ROOT }, env: {}, platform: 'win32', homeDir: HOME_EMPTY });
      ok(r.notes.some((n) => n.includes('实例「broken」的 plugins.json 无法解析')), '坏实例提示缺失');
      eq(r.instance, 'main');
    } finally {
      fs.rmSync(brokenDir, { recursive: true, force: true });
    }
  });

  await checkAsync('installDir 不存在：installed=false 且不污染端点', async () => {
    const r = discoverLLBot({ config: { dataDir: LLB_ROOT, installDir: path.join(TMP, 'no-install') }, env: {}, platform: 'win32', homeDir: HOME_EMPTY });
    eq(r.installed, false);
    ok(r.notes.some((n) => n.includes('installDir 指向的目录不存在')), 'installDir 不存在的提示缺失');
    eq(r.httpUrl, `http://127.0.0.1:${fx.port}`);
  });

  await checkAsync('非法显式 httpUrl：记 invalidHttpUrl、加 note、回退发现值', async () => {
    const r = discoverLLBot({ config: { dataDir: LLB_ROOT, httpUrl: 'ftp://not-http.example' }, env: {}, platform: 'win32', homeDir: HOME_EMPTY });
    eq(r.invalidHttpUrl, true);
    ok(r.notes.some((n) => n.includes('不是合法的 http(s) 地址')), '非法 URL 的提示缺失');
    eq(r.httpUrl, `http://127.0.0.1:${fx.port}`);
  });

  await checkAsync('未启用的 HTTP 连接被忽略（仍取第一个启用的 http）', async () => {
    const r = discoverLLBot({ config: { dataDir: LLB_ROOT }, env: {}, platform: 'win32', homeDir: HOME_EMPTY });
    eq(r.httpUrl, `http://127.0.0.1:${fx.port}`, '必须取到启用的 http 连接，而不是回退到 WS 或未启用项');
    ok(r.notes.every((n) => !n.includes('39999')), '未启用的 HTTP 连接不应出现在提示里');
  });

  await checkAsync('redactSecrets 抹掉显式 token 与 token=... 形态', async () => {
    const out = redactSecrets(`oops ${HTTP_TOKEN} token=${ALT_HTTP_TOKEN} access_token=abc123`, [HTTP_TOKEN]);
    notIncludes(out, HTTP_TOKEN);
    notIncludes(out, 'abc123');
    ok(out.includes('***'));
  });

  /* ================================================================ 2. 插件 API：GET / POST 保存 */
  section('2. 插件 API GET/POST：字段保留、校验、错误码');

  const apiFetch = makeRecordingFetch();
  const svcA = makeService({
    config: baseConfig(),
    fetchImpl: apiFetch,
    bridgeStatus: () => ({
      running: true,
      backendEffective: svcA.store.config.qq.backend,
      connected: true,
      login: { userId: '222222', nickname: '小号' },
      error: null
    })
  });
  let getStateA;

  await checkAsync('GET /qq-backend：形状、字段、runtime、脱敏', async () => {
    const res = await callApi(svcA.service, { method: 'GET' });
    eq(res.status, 200);
    eq(res.json.ok, true);
    getStateA = res.json;
    eq(res.json.backend, 'legacy-snowluma');
    eq(res.json.supportedBackends.map((b) => b.id), ['llbot', 'legacy-snowluma', 'external-onebot']);
    for (const b of res.json.supportedBackends) {
      ok(typeof b.label === 'string' && b.label.length > 0);
      ok(typeof b.available === 'boolean');
      ok(typeof b.note === 'string' && b.note.length > 0);
    }
    eq(Object.keys(res.json.llbot).sort(), ['dataDir', 'discovered', 'discoveredFrom', 'httpUrl', 'installDir', 'installed', 'notes', 'tokenConfigured', 'webuiUrl', 'wsUrl']);
    eq(res.json.llbot.dataDir, LLB_ROOT);
    eq(res.json.llbot.installDir, LLB_INSTALL);
    eq(res.json.llbot.httpUrl, `http://127.0.0.1:${fx.port}`);
    eq(res.json.llbot.wsUrl, `ws://127.0.0.1:${fx.port}`);
    eq(res.json.llbot.tokenConfigured, true);
    eq(res.json.llbot.discovered, true);
    eq(res.json.llbot.discoveredFrom, 'llbot-config');
    eq(res.json.llbot.installed, true);
    eq(res.json.llbot.webuiUrl, 'http://127.0.0.1:3080');
    ok(Array.isArray(res.json.llbot.notes) && res.json.llbot.notes.length > 0);
    eq(res.json.runtime, {
      running: true, backendEffective: 'legacy-snowluma', connected: true,
      login: { userId: '222222', nickname: '小号' }, error: null,
      lastCapabilityError: null, lastCapabilityErrorHint: null, lastCapabilityErrorAction: null,
      lastCapabilityErrorCode: null, lastCapabilityFailAt: null, capability: null
    });
    for (const s of [HTTP_TOKEN, ALT_HTTP_TOKEN, ALT_WS_TOKEN, SNOWLUMA_TOKEN, QQ_SHARED_TOKEN, ROOT_SECRET]) {
      notIncludes(res.text, s, 'GET 响应不得包含 token');
    }
    eq(svcA.store.saveCalls.length, 0);
  });

  await checkAsync('POST /qq-backend：部分更新 backend + llbot，保留其它字段与密钥', async () => {
    const res = await callApi(svcA.service, {
      method: 'POST',
      body: {
        backend: 'llbot',
        llbot: {
          httpUrl: 'http://127.0.0.1:41000/', uin: 222222,
          httpToken: NEW_HTTP_TOKEN, wsToken: NEW_WS_TOKEN
        }
      }
    });
    eq(res.status, 200);
    eq(res.json.ok, true);
    eq(res.json.backend, 'llbot');
    eq(svcA.store.saveCalls.length, 1);
    eq(svcA.store.saveCalls[0], {
      qq: {
        backend: 'llbot',
        llbot: { httpUrl: 'http://127.0.0.1:41000', uin: '222222', httpToken: NEW_HTTP_TOKEN, wsToken: NEW_WS_TOKEN }
      }
    });
    const cfg = svcA.store.config;
    eq(cfg.qq.backend, 'llbot');
    eq(cfg.qq.llbot.httpUrl, 'http://127.0.0.1:41000');
    eq(cfg.qq.llbot.uin, '222222');
    eq(cfg.qq.llbot.httpToken, NEW_HTTP_TOKEN);
    eq(cfg.qq.llbot.wsToken, NEW_WS_TOKEN);
    // 未提交的 llbot 字段保留
    eq(cfg.qq.llbot.dataDir, LLB_ROOT);
    eq(cfg.qq.llbot.installDir, LLB_INSTALL);
    eq(cfg.qq.llbot.wsUrl, '');
    eq(cfg.qq.llbot.instance, '');
    eq(cfg.qq.llbot.allowLaunch, false);
    // 其它配置节与密钥保留
    eq(cfg.snowluma.accessToken, SNOWLUMA_TOKEN);
    eq(cfg.qq.accessToken, QQ_SHARED_TOKEN);
    eq(cfg.qq.custom, { keep: 'yes' });
    eq(cfg.otherRoot, { keep: true });
    eq(cfg.rootSecret, ROOT_SECRET);
    // 响应与保存补丁都不得含 token
    for (const s of [HTTP_TOKEN, NEW_HTTP_TOKEN, NEW_WS_TOKEN, SNOWLUMA_TOKEN, QQ_SHARED_TOKEN]) {
      notIncludes(res.text, s, 'POST 响应不得包含 token');
    }
    // 保存补丁只带 qq.backend 与本次提供的 llbot 字段（token 必须原样交给 store 落盘）
    eq(Object.keys(svcA.store.saveCalls[0]), ['qq']);
    eq(Object.keys(svcA.store.saveCalls[0].qq).sort(), ['backend', 'llbot']);
    eq(Object.keys(svcA.store.saveCalls[0].qq.llbot).sort(), ['httpToken', 'httpUrl', 'uin', 'wsToken']);
  });

  await checkAsync('保存后响应里的 llbot 视图反映新值且仍脱敏', async () => {
    const res = await callApi(svcA.service, { method: 'GET' });
    eq(res.status, 200);
    eq(res.json.backend, 'llbot');
    eq(res.json.llbot.httpUrl, 'http://127.0.0.1:41000'); // 显式值优先
    eq(res.json.llbot.dataDir, LLB_ROOT);
    eq(res.json.llbot.tokenConfigured, true);
    for (const s of [HTTP_TOKEN, NEW_HTTP_TOKEN, NEW_WS_TOKEN, SNOWLUMA_TOKEN, QQ_SHARED_TOKEN]) notIncludes(res.text, s);
  });

  await checkAsync('token 留空 / 掩码回传 = 保留已保存值，不触发保存', async () => {
    const before = svcA.store.saveCalls.length;
    const res = await callApi(svcA.service, { method: 'POST', body: { llbot: { httpToken: '', wsToken: '********', accessToken: '' } } });
    eq(res.status, 200);
    eq(res.json.ok, true);
    eq(svcA.store.saveCalls.length, before, '只有空 token 时不应调用 saveQqConfig');
    eq(svcA.store.config.qq.llbot.httpToken, NEW_HTTP_TOKEN);
    eq(svcA.store.config.qq.llbot.wsToken, NEW_WS_TOKEN);
  });

  await checkAsync('token 传 null = 清空；其它 token 不受影响', async () => {
    const res = await callApi(svcA.service, { method: 'POST', body: { llbot: { httpToken: null } } });
    eq(res.status, 200);
    eq(svcA.store.config.qq.llbot.httpToken, '');
    eq(svcA.store.config.qq.llbot.wsToken, NEW_WS_TOKEN);
    eq(svcA.store.saveCalls.at(-1), { qq: { llbot: { httpToken: '' } } });
    eq(res.json.llbot.tokenConfigured, true, 'wsToken 仍在 → tokenConfigured 应为 true');
  });

  await checkAsync('backend 别名 lucky-lillia 归一保存为 llbot', async () => {
    const res = await callApi(svcA.service, { method: 'POST', body: { backend: 'lucky-lillia' } });
    eq(res.status, 200);
    eq(res.json.backend, 'llbot');
    eq(svcA.store.config.qq.backend, 'llbot');
  });

  await checkAsync('未知 backend → 400 QQ_BACKEND_UNKNOWN，不保存', async () => {
    const snapshot = structuredClone(svcA.store.config);
    const calls = svcA.store.saveCalls.length;
    const res = await callApi(svcA.service, { method: 'POST', body: { backend: 'snowluma' } });
    eq(res.status, 400);
    isErrorEnvelope(res.json, QQ_BACKEND_CODES.UNKNOWN, 'unknown backend');
    eq(svcA.store.saveCalls.length, calls);
    eq(svcA.store.config, snapshot);
  });

  await checkAsync('非法请求体 / 字段类型 / 未知字段 → 400 QQ_BACKEND_BAD_REQUEST', async () => {
    const cases = [
      { label: 'bad json', req: { body: '{bad json' } },
      { label: 'array body', req: { body: '[]' } },
      { label: 'backend number', req: { body: { backend: 123 } } },
      { label: 'unknown top field', req: { body: { nope: true } } },
      { label: 'llbot not object', req: { body: { llbot: 'x' } } },
      { label: 'unknown llbot field', req: { body: { llbot: { bogus: 1 } } } },
      { label: 'token wrong type', req: { body: { llbot: { httpToken: 5 } } } },
      { label: 'bad httpUrl', req: { body: { llbot: { httpUrl: 'ftp://x' } } } },
      { label: 'bad wsUrl', req: { body: { llbot: { wsUrl: 'http://x' } } } },
      { label: 'allowLaunch wrong type', req: { body: { llbot: { allowLaunch: 'yes' } } } }
    ];
    const calls = svcA.store.saveCalls.length;
    const snapshot = structuredClone(svcA.store.config);
    for (const c of cases) {
      const res = await callApi(svcA.service, { method: 'POST', ...c.req });
      eq(res.status, 400, c.label);
      isErrorEnvelope(res.json, QQ_BACKEND_CODES.BAD_REQUEST, c.label);
    }
    eq(svcA.store.saveCalls.length, calls);
    eq(svcA.store.config, snapshot);
  });

  await checkAsync('normalizeLLBotPatch：null 清空 / 空白保留 / 只读视图字段忽略 / uin 数字', async () => {
    eq(normalizeLLBotPatch({ httpToken: null, wsToken: '', accessToken: '   ', uin: 123456, notes: ['x'], tokenConfigured: true }),
      { httpToken: '', uin: '123456' });
    eq(normalizeLLBotPatch({ allowLaunch: null }), { allowLaunch: false });
    eq(normalizeLLBotPatch({ httpUrl: '127.0.0.1:3000/' }), { httpUrl: 'http://127.0.0.1:3000' });
  });

  await checkAsync('405 方法不对：GET /test → 405+Allow:POST；DELETE 根 → 405+Allow:GET, POST；错误含 hint', async () => {
    const r1 = await callApi(svcA.service, { method: 'GET', path: '/dsh-surfcore/api/qq-backend/test' });
    eq(r1.status, 405);
    isErrorEnvelope(r1.json, QQ_BACKEND_CODES.BAD_REQUEST, 'GET /test');
    eq(String(r1.headers.allow), 'POST');
    const r2 = await callApi(svcA.service, { method: 'DELETE' });
    eq(r2.status, 405);
    isErrorEnvelope(r2.json, QQ_BACKEND_CODES.BAD_REQUEST, 'DELETE root');
    eq(String(r2.headers.allow), 'GET, POST');
  });

  await checkAsync('未知路径 404；跨源 403；非回环 Host 403', async () => {
    const r1 = await callApi(svcA.service, { method: 'GET', path: '/dsh-surfcore/api/qq-backend/nope' });
    eq(r1.status, 404);
    isErrorEnvelope(r1.json, QQ_BACKEND_CODES.BAD_REQUEST, 'unknown path');
    const calls = svcA.store.saveCalls.length;
    const snapshot = structuredClone(svcA.store.config);
    const r2 = await callApi(svcA.service, { method: 'POST', body: { backend: 'legacy-snowluma' }, headers: { origin: 'http://evil.example' } });
    eq(r2.status, 403);
    isErrorEnvelope(r2.json, QQ_BACKEND_CODES.BAD_REQUEST, 'cross origin');
    eq(svcA.store.saveCalls.length, calls);
    eq(svcA.store.config, snapshot);
    const r3 = await callApi(svcA.service, { method: 'GET', headers: { host: 'evil.example:3100' } });
    eq(r3.status, 403);
    isErrorEnvelope(r3.json, QQ_BACKEND_CODES.BAD_REQUEST, 'non-loopback host');
    // 同源 Origin 可通过
    const r4 = await callApi(svcA.service, { method: 'GET', headers: { origin: 'http://127.0.0.1:3100' } });
    eq(r4.status, 200);
  });

  await checkAsync('保存失败 → 500 QQ_BACKEND_SAVE_FAILED，错误信息脱敏、配置不变', async () => {
    const cfgFail = baseConfig();
    cfgFail.qq.llbot.httpToken = NEW_HTTP_TOKEN;
    cfgFail.qq.llbot.wsToken = NEW_WS_TOKEN;
    const storeFail = { config: structuredClone(cfgFail), saveCalls: 0 };
    const svcFail = createQQBackendApiService({
      readQqConfig: () => storeFail.config,
      saveQqConfig: () => {
        storeFail.saveCalls += 1;
        throw new Error(`disk full token=${NEW_HTTP_TOKEN} and ${NEW_WS_TOKEN} and ${QQ_SHARED_TOKEN}`);
      },
      env: {}, platform: 'win32', homeDir: HOME_EMPTY,
      bridgeStatus: () => ({ running: false })
    });
    const res = await callApi(svcFail, { method: 'POST', body: { llbot: { httpToken: 'replacement-token-should-not-leak' } } });
    eq(res.status, 500);
    isErrorEnvelope(res.json, QQ_BACKEND_CODES.SAVE_FAILED, 'save failed');
    includes(res.json.error, '保存 QQ 后端配置失败');
    ok(res.json.error.includes('***'), '错误信息里的 token 应被替换为 ***');
    for (const s of [NEW_HTTP_TOKEN, NEW_WS_TOKEN, QQ_SHARED_TOKEN, 'replacement-token-should-not-leak']) notIncludes(res.text, s);
    eq(storeFail.saveCalls, 1);
    eq(storeFail.config, cfgFail, '保存失败时内存配置不应变');
  });

  await checkAsync('读取失败 → 500 QQ_BACKEND_READ_FAILED（GET），错误脱敏', async () => {
    const svcBad = createQQBackendApiService({
      readQqConfig: () => { throw new Error(`config broken token=${QQ_SHARED_TOKEN}`); },
      saveQqConfig: () => { throw new Error('should not be called'); },
      env: {}, platform: 'win32', homeDir: HOME_EMPTY
    });
    const res = await callApi(svcBad, { method: 'GET' });
    eq(res.status, 500);
    isErrorEnvelope(res.json, QQ_BACKEND_CODES.READ_FAILED, 'read failed');
    includes(res.json.error, '读取 QQ 后端配置失败');
    notIncludes(res.text, QQ_SHARED_TOKEN);
    ok(res.json.error.includes('***'), '错误信息里的 token 应被替换为 ***');
  });

  await checkAsync('保存已成功但重读失败 → 500 QQ_BACKEND_READ_FAILED，error 说明“配置已保存”', async () => {
    const store = { config: baseConfig(), saveCalls: 0, reads: 0 };
    const svc = createQQBackendApiService({
      readQqConfig: () => {
        store.reads += 1;
        if (store.reads >= 2) throw new Error(`post-save read failure token=${QQ_SHARED_TOKEN}`);
        return store.config;
      },
      saveQqConfig: (patch) => {
        store.saveCalls += 1;
        store.config = normalizeQqConfig(deepMerge(structuredClone(store.config), patch));
      },
      env: {}, platform: 'win32', homeDir: HOME_EMPTY
    });
    const res = await callApi(svc, { method: 'POST', body: { backend: 'llbot' } });
    eq(res.status, 500);
    isErrorEnvelope(res.json, QQ_BACKEND_CODES.READ_FAILED, 'save then read failed');
    includes(res.json.error, '配置已保存');
    includes(res.json.hint, '保存');
    notIncludes(res.text, QQ_SHARED_TOKEN);
    eq(store.saveCalls, 1);
    eq(store.config.qq.backend, 'llbot');
  });

  await checkAsync('GET 时 bridgeStatus 抛错 / 超时 / 含 token：退化为 false 或 null，不报慢错', async () => {
    const cfg = baseConfig();
    cfg.qq.llbot.httpToken = NEW_HTTP_TOKEN;
    const svcErr = createQQBackendApiService({
      readQqConfig: () => cfg, saveQqConfig: () => {},
      env: {}, platform: 'win32', homeDir: HOME_EMPTY,
      bridgeStatus: () => Promise.reject(new Error(`bridge exploded while using ${NEW_HTTP_TOKEN}`))
    });
    const e = await callApi(svcErr, { method: 'GET' });
    eq(e.status, 200);
    eq(e.json.ok, true);
    eq(e.json.runtime.running, false);
    eq(e.json.runtime.connected, false);
    eq(e.json.runtime.login, null);
    includes(e.json.runtime.error, '读取 QQ 桥接状态失败');
    notIncludes(e.text, NEW_HTTP_TOKEN);
    ok(e.json.runtime.error.includes('***'), 'runtime.error 中的 token 应脱敏');

    const svcSlow = createQQBackendApiService({
      readQqConfig: () => baseConfig(), saveQqConfig: () => {},
      env: {}, platform: 'win32', homeDir: HOME_EMPTY,
      bridgeTimeoutMs: 60, bridgeStatus: () => new Promise(() => {})
    });
    const t0 = Date.now();
    const s = await callApi(svcSlow, { method: 'GET' });
    const elapsed = Date.now() - t0;
    eq(s.status, 200);
    eq(s.json.runtime.running, false);
    includes(s.json.runtime.error, '超时');
    ok(elapsed < 2000, `runtime 超时应快速返回，实际 ${elapsed}ms`);

    const cfgTok = baseConfig();
    cfgTok.qq.llbot.httpToken = NEW_HTTP_TOKEN;
    const svcTok = createQQBackendApiService({
      readQqConfig: () => cfgTok, saveQqConfig: () => {},
      env: {}, platform: 'win32', homeDir: HOME_EMPTY,
      bridgeStatus: () => ({
        running: true, backendEffective: 'llbot', connected: true,
        login: { userId: '222222', nickname: `nick ${NEW_HTTP_TOKEN}` },
        error: `bridge error ${NEW_HTTP_TOKEN}`
      })
    });
    const t = await callApi(svcTok, { method: 'GET' });
    eq(t.status, 200);
    eq(t.json.runtime.running, true);
    eq(t.json.runtime.error, 'bridge error ***');
    eq(t.json.runtime.login, { userId: '222222', nickname: 'nick ***' });
    notIncludes(t.text, NEW_HTTP_TOKEN);
  });

  /* ================================================================ 3. POST /test 只读探测 */
  section('3. POST /qq-backend/test：只读探测成功 / 失败码 / 不落盘');

  const testFetch = makeRecordingFetch();
  const cfgB = {
    qq: {
      backend: 'llbot',
      llbot: { dataDir: EMPTY_LLB, httpUrl: fx.httpUrl, httpToken: 'stale-wrong-token', wsToken: '', accessToken: '' }
    },
    snowluma: { accessToken: SNOWLUMA_TOKEN }
  };
  const svcB = makeService({ config: cfgB, fetchImpl: testFetch, llbotTestTimeoutMs: 3000 });
  const cfgBSnapshot = structuredClone(svcB.store.config);
  const reqBase = fx.requests.length;
  const fetchBase = testFetch.calls.length;
  const draft = { llbot: { httpToken: HTTP_TOKEN } };

  await checkAsync('成功：get_login_info / get_status / get_version_info，三次只读请求', async () => {
    const res = await callApi(svcB.service, { method: 'POST', path: '/dsh-surfcore/api/qq-backend/test', body: draft });
    eq(res.status, 200);
    eq(res.json.ok, true);
    eq(res.json.connected, true);
    eq(res.json.login, { userId: '10001', nickname: '夹具后端' });
    eq(res.json.status, { online: true, good: true });
    eq(res.json.version, { app_name: 'onebot-fixture', app_version: '0.0.0-fixture', protocol_version: 'v11' });
    const seen = fx.requests.slice(reqBase).map((r) => ({ action: r.action, params: r.params }));
    eq(seen, [
      { action: 'get_login_info', params: {} },
      { action: 'get_status', params: {} },
      { action: 'get_version_info', params: {} }
    ]);
    const calls = testFetch.calls.slice(fetchBase);
    eq(calls.length, 3);
    for (const [i, action] of ['get_login_info', 'get_status', 'get_version_info'].entries()) {
      ok(calls[i].url.endsWith(`/${action}`), `第 ${i} 个请求应指向 ${action}，实际 ${calls[i].url}`);
      eq(calls[i].method, 'POST');
      eq(calls[i].auth, `Bearer ${HTTP_TOKEN}`, '应使用草稿里的 httpToken');
    }
    for (const s of [HTTP_TOKEN, 'stale-wrong-token', SNOWLUMA_TOKEN]) notIncludes(res.text, s, '测试连接响应不得回显 token');
  });

  await checkAsync('成功响应不会回显 version 里的密钥字段；只保留标量且脱敏', async () => {
    fx.onAction('get_version_info', () => ({
      app_name: 'LLOneBot', app_version: '9.9.9-fixture', protocol_version: 'v11',
      secret: HTTP_TOKEN, nested: { x: 1 }, list: [1], flag: true, count: 3
    }));
    try {
      const res = await callApi(svcB.service, { method: 'POST', path: '/dsh-surfcore/api/qq-backend/test', body: draft });
      eq(res.status, 200);
      eq(res.json.version.secret, '***');
      eq(res.json.version.flag, true);
      eq(res.json.version.count, 3);
      ok(!('nested' in res.json.version), 'version 不应包含嵌套对象');
      ok(!('list' in res.json.version), 'version 不应包含数组');
      notIncludes(res.text, HTTP_TOKEN);
    } finally {
      fx.onAction('get_version_info', () => ({ app_name: 'onebot-fixture', app_version: '0.0.0-fixture', protocol_version: 'v11' }));
    }
  });

  await checkAsync('401 → 401 LLBOT_AUTH_REQUIRED（hint 可行动）', async () => {
    fx.setUnauthorized(true);
    try {
      const res = await callApi(svcB.service, { method: 'POST', path: '/dsh-surfcore/api/qq-backend/test', body: draft });
      eq(res.status, 401);
      isErrorEnvelope(res.json, LLBOT_ERROR_CODES.AUTH_REQUIRED, 'auth required');
      includes(res.json.error, '鉴权');
      includes(res.json.hint, 'token');
      for (const s of [HTTP_TOKEN, 'stale-wrong-token']) notIncludes(res.text, s);
    } finally { fx.setUnauthorized(false); }
  });

  await checkAsync('超时 → 504 LLBOT_TIMEOUT', async () => {
    fx.injectFault('get_login_info', { type: 'timeout', count: 1 });
    const svcTimeout = makeService({ config: cfgB, fetchImpl: testFetch, llbotTestTimeoutMs: 250 });
    try {
      const t0 = Date.now();
      const res = await callApi(svcTimeout.service, { method: 'POST', path: '/dsh-surfcore/api/qq-backend/test', body: draft });
      const elapsed = Date.now() - t0;
      eq(res.status, 504);
      isErrorEnvelope(res.json, LLBOT_ERROR_CODES.TIMEOUT, 'timeout');
      includes(res.json.error, '超时');
      ok(res.json.hint.length > 0);
      ok(elapsed >= 150, `应等满探测超时（实际 ${elapsed}ms）`);
      ok(elapsed < 3000, `超时后应尽快返回（实际 ${elapsed}ms）`);
      notIncludes(res.text, HTTP_TOKEN);
    } finally {
      fx.releaseHeldResponses();
      fx.clearFaults('get_login_info');
    }
  });

  await checkAsync('HTML 非 OneBot 响应 → 502 LLBOT_BAD_RESPONSE', async () => {
    fx.injectFault('get_login_info', { type: 'malformed', count: 1, body: '<html><body>not onebot</body></html>' });
    try {
      const res = await callApi(svcB.service, { method: 'POST', path: '/dsh-surfcore/api/qq-backend/test', body: draft });
      eq(res.status, 502);
      isErrorEnvelope(res.json, LLBOT_ERROR_CODES.BAD_RESPONSE, 'malformed');
      includes(res.json.hint, 'httpUrl');
      notIncludes(res.text, HTTP_TOKEN);
    } finally { fx.clearFaults('get_login_info'); }
  });

  await checkAsync('get_status 成功但缺 online/good → 502 LLBOT_BAD_RESPONSE', async () => {
    fx.injectFault('get_status', { type: 'malformed', count: 1, body: JSON.stringify({ status: 'ok', retcode: 0, data: {} }) });
    try {
      const res = await callApi(svcB.service, { method: 'POST', path: '/dsh-surfcore/api/qq-backend/test', body: draft });
      eq(res.status, 502);
      isErrorEnvelope(res.json, LLBOT_ERROR_CODES.BAD_RESPONSE, 'bad status shape');
      includes(res.json.error, 'get_status');
    } finally { fx.clearFaults('get_status'); }
  });

  await checkAsync('连接被拒（已关闭端口）→ 502 LLBOT_CONNECT_FAILED', async () => {
    const closedPort = await getClosedPort();
    const res = await callApi(svcB.service, {
      method: 'POST', path: '/dsh-surfcore/api/qq-backend/test',
      body: { llbot: { httpUrl: `http://127.0.0.1:${closedPort}`, httpToken: 'x' } }
    });
    eq(res.status, 502);
    isErrorEnvelope(res.json, LLBOT_ERROR_CODES.CONNECT_FAILED, 'connect failed');
    ok(res.json.hint.length > 0);
    notIncludes(res.text, HTTP_TOKEN);
  });

  await checkAsync('无配置 → 404 LLBOT_CONFIG_NOT_FOUND；只给 wsUrl → 400 LLBOT_HTTP_URL_MISSING', async () => {
    const svcC = makeService({ config: { qq: { backend: 'llbot', llbot: {} } }, env: {}, platform: 'linux', homeDir: HOME_EMPTY });
    const r1 = await callApi(svcC.service, { method: 'POST', path: '/dsh-surfcore/api/qq-backend/test', body: {} });
    eq(r1.status, 404);
    isErrorEnvelope(r1.json, LLBOT_ERROR_CODES.CONFIG_NOT_FOUND, 'no config');
    includes(r1.json.hint, 'LLBot');

    const svcD = makeService({ config: { qq: { backend: 'llbot', llbot: { wsUrl: 'ws://127.0.0.1:9/' } } }, env: {}, platform: 'linux', homeDir: HOME_EMPTY });
    const r2 = await callApi(svcD.service, { method: 'POST', path: '/dsh-surfcore/api/qq-backend/test', body: {} });
    eq(r2.status, 400);
    isErrorEnvelope(r2.json, LLBOT_ERROR_CODES.HTTP_URL_MISSING, 'ws only');
    includes(r2.json.hint, 'HTTP');
    eq(svcC.store.saveCalls.length, 0);
    eq(svcD.store.saveCalls.length, 0);
  });

  await checkAsync('直接调用 testLLBotConnection：非法 httpUrl → HTTP_URL_MISSING；空配置 → CONFIG_NOT_FOUND', async () => {
    const r1 = await testLLBotConnection({ llbot: { httpUrl: 'ftp://bad' }, env: {}, platform: 'linux', homeDir: HOME_EMPTY });
    eq(r1.ok, false);
    eq(r1.code, LLBOT_ERROR_CODES.HTTP_URL_MISSING);
    ok(r1.error && r1.hint);
    const r2 = await testLLBotConnection({ llbot: {}, env: {}, platform: 'linux', homeDir: HOME_EMPTY });
    eq(r2.ok, false);
    eq(r2.code, LLBOT_ERROR_CODES.CONFIG_NOT_FOUND);
    ok(r2.error && r2.hint);
  });

  await checkAsync('/test 的草稿校验（顶层 backend、非法 token 类型）→ 400 BAD_REQUEST，不发网络请求', async () => {
    const before = fx.requests.length;
    const r1 = await callApi(svcB.service, { method: 'POST', path: '/dsh-surfcore/api/qq-backend/test', body: { backend: 'llbot' } });
    eq(r1.status, 400);
    isErrorEnvelope(r1.json, QQ_BACKEND_CODES.BAD_REQUEST, 'test with backend');
    const r2 = await callApi(svcB.service, { method: 'POST', path: '/dsh-surfcore/api/qq-backend/test', body: { llbot: { httpToken: 12 } } });
    eq(r2.status, 400);
    isErrorEnvelope(r2.json, QQ_BACKEND_CODES.BAD_REQUEST, 'test with bad token type');
    const r3 = await callApi(svcB.service, { method: 'POST', path: '/dsh-surfcore/api/qq-backend/test', body: '{bad json' });
    eq(r3.status, 400);
    isErrorEnvelope(r3.json, QQ_BACKEND_CODES.BAD_REQUEST, 'test with bad json');
    eq(fx.requests.length, before);
  });

  await checkAsync('/test 跨源 → 403；草稿和已保存配置都没有被修改（绝不落盘）', async () => {
    const before = fx.requests.length;
    const r = await callApi(svcB.service, {
      method: 'POST', path: '/dsh-surfcore/api/qq-backend/test', body: draft,
      headers: { origin: 'http://evil.example' }
    });
    eq(r.status, 403);
    isErrorEnvelope(r.json, QQ_BACKEND_CODES.BAD_REQUEST, 'cross-origin test');
    eq(fx.requests.length, before);
    eq(svcB.store.saveCalls.length, 0, '测试连接绝不能调用 saveQqConfig');
    eq(svcB.store.config, cfgBSnapshot, '测试连接后已保存配置应一字不变');
  });

  /* ================================================================ 4. 引擎：能力白名单与协议复用 */
  section('4. QQEngine(backend=llbot)：显式能力白名单、发送、QZone 拒绝、WS 事件');

  await checkAsync('buildQQBackendOptions / resolveQQBackend：只给显式 supportedActions，不恢复 assumeCore/assumeCommon', async () => {
    eq(resolveQQBackend({ qq: { backend: 'llbot' } }), 'llbot');
    eq(resolveQQBackend({ qq: { backend: 'lucky-lillia' } }), 'llbot');
    eq(resolveQQBackend({ qq: {} }), 'legacy-snowluma');
    const opts = buildQQBackendOptions({ qq: { backend: 'llbot', assumeCore: true, assumeCommon: true, extraActions: ['send_msg'], llbot: { dataDir: LLB_ROOT } } }, 'llbot', { env: {} });
    eq(opts.httpUrl, `http://127.0.0.1:${fx.port}`);
    eq(opts.wsUrl, `ws://127.0.0.1:${fx.port}`);
    eq(opts.httpToken, HTTP_TOKEN);
    eq(opts.wsToken, HTTP_TOKEN);
    eq(opts.supportedActions, [...LLBOT_SUPPORTED_ACTIONS]);
    eq(opts.disabledActions, [...LLBOT_DISABLED_ACTIONS]);
    eq(opts.allowLaunch, false);
    eq(opts.skipDiscovery, true);
    for (const forbidden of ['assumeCore', 'assumeCommon', 'extraActions', 'passthroughUnknown']) {
      ok(!(forbidden in opts), `options 不应带 ${forbidden}`);
    }
    eq(LLBOT_SUPPORTED_ACTIONS.includes('send_group_msg'), true, 'send_group_msg 必须在支持清单');
    eq(LLBOT_SUPPORTED_ACTIONS.includes('send_msg'), false, 'send_msg 未证实，不应声明');
    for (const q of ['get_qzone_msg_list', 'get_qzone_msg_detail', 'send_qzone_msg', 'delete_qzone_msg', 'like_qzone', 'comment_qzone', 'add_custom_face', 'modify_custom_face']) {
      eq(LLBOT_SUPPORTED_ACTIONS.includes(q), false, `${q} 不应在支持清单`);
      eq(LLBOT_DISABLED_ACTIONS.includes(q), true, `${q} 应在 disabled 清单`);
    }
  });

  const engineFetch = makeRecordingFetch();
  const engineLogs = [];
  const engineEvents = [];
  const qqEngine = createQQEngine({
    cfg: { qq: { backend: 'llbot', llbot: { dataDir: LLB_ROOT, installDir: LLB_INSTALL } } },
    log: (...args) => engineLogs.push(args.map((a) => (a instanceof Error ? a.message : typeof a === 'string' ? a : JSON.stringify(a))).join(' ')),
    needEvents: true,
    fetchImpl: engineFetch,
    env: {}
  });

  await checkAsync('engine.start() 走夹具 HTTP+WS（只读探针）', async () => {
    qqEngine.on('event', (evt) => engineEvents.push(evt));
    await qqEngine.start();
    const deadline = Date.now() + 4000;
    let st = qqEngine.status();
    while (Date.now() < deadline && !(st.wsConnected === true || st.connected === true)) {
      await sleep(40);
      st = qqEngine.status();
    }
    eq(st.backend, 'llbot');
    eq(st.started, true);
    eq(st.started && st.running, true);
    eq(st.wsConnected, true, `WS 应已连接，status=${JSON.stringify({ connected: st.connected, wsConnected: st.wsConnected, lastError: st.lastError })}`);
    ok(fx.connections >= 1, '夹具应收到 WS 升级');
    const evDeadline = Date.now() + 2500;
    while (Date.now() < evDeadline && engineEvents.length === 0) await sleep(40);
    ok(engineEvents.length > 0, '应至少收到一个 WS 事件（lifecycle / heartbeat）');
    ok(engineEvents.some((e) => e && e.post_type === 'meta_event'), '应收到 meta_event');
  });

  await checkAsync('send_group_msg：通过能力门控 → 后端实际收到 HTTP 动作（Bearer + token 正确）', async () => {
    const before = fx.requests.length;
    const callBefore = engineFetch.calls.length;
    const data = await qqEngine.request('send_group_msg', { group_id: 20001, message: 'llbot-hello-fixture' });
    ok(data && typeof data.message_id === 'number', `send_group_msg 应返回 message_id，实际 ${JSON.stringify(data)}`);
    const reached = fx.requests.slice(before).filter((r) => r.action === 'send_group_msg');
    eq(reached.length, 1, '后端应恰好收到一次 send_group_msg');
    eq(reached[0].params, { group_id: 20001, message: 'llbot-hello-fixture' });
    const httpCall = engineFetch.calls.slice(callBefore).find((c) => c.url.endsWith('/send_group_msg'));
    ok(httpCall, '应发出 POST /send_group_msg');
    eq(httpCall.method, 'POST');
    eq(httpCall.auth, `Bearer ${HTTP_TOKEN}`);
    eq(JSON.parse(httpCall.body), { group_id: 20001, message: 'llbot-hello-fixture' });
  });

  await checkAsync('QZone 动作被能力门控拒绝（即使 allowUnknown），不发任何网络请求', async () => {
    const before = fx.requests.length;
    const callBefore = engineFetch.calls.length;
    for (const action of ['get_qzone_msg_list', 'send_qzone_msg', 'like_qzone', 'comment_qzone']) {
      let err = null;
      try { await qqEngine.request(action, {}, { allowUnknown: true }); } catch (e) { err = e; }
      ok(err, `${action} 应被拒绝`);
      eq(err.code, 'QQ_RUNTIME_UNSUPPORTED_CAPABILITY', `${action} 的错误码`);
      ok(typeof err.message === 'string' && err.message.length > 0);
      ok(typeof err.hint === 'string' && err.hint.length > 0, `${action} 的 hint 为空`);
    }
    eq(fx.requests.length, before, '被门控拒绝的动作不得发到后端');
    eq(engineFetch.calls.length, callBefore, '被门控拒绝的动作不得发 HTTP');
  });

  await checkAsync('未声明的 send_msg 默认被拒（unknown → 不发请求）', async () => {
    const before = fx.requests.length;
    const callBefore = engineFetch.calls.length;
    let err = null;
    try { await qqEngine.request('send_msg', { message_type: 'group', group_id: 20001, message: 'x' }); } catch (e) { err = e; }
    ok(err, 'send_msg 应被拒绝（未声明）');
    eq(err.code, 'QQ_RUNTIME_UNSUPPORTED_CAPABILITY');
    ok(err.hint && err.hint.length > 0);
    eq(fx.requests.length, before);
    eq(engineFetch.calls.length, callBefore);
  });

  await checkAsync('engine-bot 适配 llbot：sendGroupMessage 走 request 且不丢 options；未声明动作返回结构化失败', async () => {
    const bot = createEngineBotAdapter({ engine: qqEngine, config: {}, log: null });
    const before = fx.requests.length;
    const ret = await bot.sendGroupMessage(20002, 'via-engine-bot', { timeoutMs: 4321 });
    ok(ret && typeof ret.message_id === 'number', `sendGroupMessage 应返回后端 data（含 message_id），实际 ${JSON.stringify(ret)?.slice(0, 200)}`);
    const reached = fx.requests.slice(before).filter((r) => r.action === 'send_group_msg');
    eq(reached.length, 1);
    eq(reached[0].params, { group_id: 20002, message: 'via-engine-bot' });
    // 未声明的动作经 rawResponse 入口返回结构化失败信封（status:'failed'/code/hint），不抛异常、不发请求
    const beforeQ = fx.requests.length;
    const qz = await bot.request('send_qzone_msg', { group_id: 20002, message: 'x' }, { allowUnknown: true });
    eq(qz.status, 'failed');
    eq(qz.retcode, 1);
    eq(qz.code, 'QQ_RUNTIME_UNSUPPORTED_CAPABILITY');
    ok(typeof qz.wording === 'string' && qz.wording.length > 0);
    ok(typeof qz.hint === 'string' && qz.hint.length > 0, '失败信封应有可行动的 hint');
    eq(fx.requests.length, beforeQ, '未声明动作不得发到后端');
    eq(engineFetch.calls.filter((c) => /qzone/i.test(c.url)).length, 0, '未声明动作不得发 HTTP');
    const okEnv = await bot.request('send_group_msg', { group_id: 20002, message: 'raw-envelope' });
    eq(okEnv.status, 'ok');
    eq(okEnv.retcode, 0);
    ok(okEnv.data && typeof okEnv.data.message_id === 'number');
    bot.dispose();
  });

  await checkAsync('engine.stop() 后状态归位，日志中不含 token', async () => {
    const st = await qqEngine.stop();
    eq(st.started, false);
    eq(st.backend, 'llbot');
    const joined = engineLogs.join('\n');
    for (const s of [HTTP_TOKEN, ALT_HTTP_TOKEN, ALT_WS_TOKEN]) notIncludes(joined, s, 'engine 日志不得含 token');
  });

  await checkAsync('纯 options 透传：engine-bot timeoutOpts 保留 timeoutMs/allowUnknown/probe/signal/__probe', async () => {
    const calls = [];
    const fakeEngine = {
      backend: 'llbot',
      on: () => () => {},
      status: () => ({ backend: 'llbot', started: true, connected: true, wsConnected: true, running: true }),
      request: async (action, params, opts) => { calls.push({ action, params, opts }); return { ok: true, message_id: 1 }; }
    };
    const bot = createEngineBotAdapter({ engine: fakeEngine, config: {}, log: null });
    const ac = new AbortController();
    await bot.getStatus({ timeoutMs: 1234, allowUnknown: true, probe: true, __probe: true, signal: ac.signal, junk: 'drop-me' });
    eq(calls.at(-1).action, 'get_status');
    eq(calls.at(-1).opts, { timeoutMs: 1234, allowUnknown: true, probe: true, __probe: true, signal: ac.signal });
    await bot.sendGroupMessage(20003, 'opts-pass', { allowUnknown: true, timeoutMs: 777 });
    const c = calls.at(-1);
    eq(c.action, 'send_group_msg');
    eq(c.params, { group_id: 20003, message: 'opts-pass' });
    eq(c.opts, { allowUnknown: true, timeoutMs: 777 });
    await bot.getStatus();
    eq(calls.at(-1).opts, {}, '默认 getStatus 不应带任何非标准选项');
  });

  /* ================================================================ 5. main.js 失败账本 */
  section('5. main.js 失败账本：能力拒绝不算通道故障（动态 import）');

  let mainMod = null;
  await checkAsync('动态 import main.js 导出 classifySendFailure / applySendFailureLedger', async () => {
    mainMod = await import('../src/runtime/main.js');
    eq(typeof mainMod.classifySendFailure, 'function');
    eq(typeof mainMod.applySendFailureLedger, 'function');
  });
  if (mainMod) {
    await checkAsync('classifySendFailure：ignore / capability / channel 分类', async () => {
      eq(mainMod.classifySendFailure({ code: 'QQ_RUNTIME_UNSUPPORTED_CAPABILITY', message: 'unsupported', hint: 'h' }), 'capability');
      eq(mainMod.classifySendFailure({ capabilityStatus: 'unknown', message: 'x' }), 'capability');
      eq(mainMod.classifySendFailure({ message: '目标不在允许列表里' }), 'ignore');
      eq(mainMod.classifySendFailure({ message: 'replyToMessageId 无效' }), 'ignore');
      eq(mainMod.classifySendFailure({ code: 'QQ_RUNTIME_TIMEOUT', message: 'timeout' }), 'channel');
      eq(mainMod.classifySendFailure(new Error('socket closed')), 'channel');
    });

    await checkAsync('能力拒绝：只写 lastCapabilityError*，不累计 sendFailureStreak、不暂停唤醒', async () => {
      const health = { good: true };
      const state = { sendFailureStreak: 0, wakeSuspendedUntil: 0 };
      const err = { code: 'QQ_RUNTIME_UNSUPPORTED_CAPABILITY', message: 'QZone 不支持', hint: '换动作', action: 'send_qzone_msg' };
      const now = 1700000000000;
      const out = mainMod.applySendFailureLedger({ health, state, error: err, now });
      eq(out.kind, 'capability');
      eq(out.counted, false);
      eq(out.suspend, false);
      eq(state.sendFailureStreak, 0);
      eq(state.wakeSuspendedUntil, 0);
      ok(!('lastSendFailAt' in health), '能力拒绝不应写 lastSendFailAt');
      eq(health.lastCapabilityError, 'QZone 不支持');
      eq(health.lastCapabilityErrorCode, 'QQ_RUNTIME_UNSUPPORTED_CAPABILITY');
      eq(health.lastCapabilityErrorHint, '换动作');
      eq(health.lastCapabilityErrorAction, 'send_qzone_msg');
      eq(health.lastCapabilityFailAt, now);
    });

    await checkAsync('通道故障：连续 3 次 suspend=true；第 2 次 suspend=false；ignore 不变', async () => {
      const health = {};
      const state = { sendFailureStreak: 0, wakeSuspendedUntil: 0 };
      const now = 1700000000000;
      const err = { code: 'QQ_RUNTIME_TIMEOUT', message: 'send timeout', hint: 'check bridge' };
      const a = mainMod.applySendFailureLedger({ health, state, error: err, now });
      eq(a.kind, 'channel'); eq(a.counted, true); eq(a.suspend, false); eq(a.streak, 1);
      eq(health.lastSendFailAt, now);
      const b = mainMod.applySendFailureLedger({ health, state, error: err, now: now + 1 });
      eq(b.suspend, false); eq(b.streak, 2);
      const c = mainMod.applySendFailureLedger({ health, state, error: err, now: now + 2 });
      eq(c.suspend, true); eq(c.streak, 3);
      const before = { ...state };
      const ign = mainMod.applySendFailureLedger({ health, state, error: { message: '不在允许列表里' }, now: now + 3 });
      eq(ign.kind, 'ignore'); eq(ign.counted, false);
      eq(state, before, 'ignore 不应改 state');
      eq(mainMod.applySendFailureLedger({ health: null, state, error: err, now }).counted, false);
    });
  }

  /* ================================================================ 6. P1：能力拒绝可读性 */
  section('6. 能力拒绝在发送包装 / 状态快照 / 控制台 API 中保持可见');
  let consoleMod = null;
  let telemetryMod = null;
  await checkAsync('动态 import console.js / telemetry.js 的纯函数导出', async () => {
    consoleMod = await import('../src/bridge/console.js');
    telemetryMod = await import('../src/bridge/telemetry.js');
    for (const fn of ['consoleSendFailure', 'wrapQqError', 'qqCapabilitySummary', 'makeConsoleQqRpc', 'buildQqOverview']) {
      eq(typeof consoleMod[fn], 'function', `console.${fn}`);
    }
    eq(typeof telemetryMod.createTelemetryDomain, 'function');
  });
  if (!mainMod || !consoleMod || !telemetryMod) {
    recordFailure('P1 能力拒绝可见性测试无法执行', new Error('main.js / console.js / telemetry.js 动态 import 失败'));
  } else {
    await checkAsync('buildSendFailureError 保留 code/hint/nextStep/reason/action/capabilityStatus/cause/extra', async () => {
      const cause = new Error('root-cause');
      const original = Object.assign(new Error('当前 QQ 后端（llbot）尚未确认支持 action「send_group_msg」（能力状态：unknown）'), {
        code: 'QQ_RUNTIME_UNSUPPORTED_CAPABILITY',
        hint: '该动作未获当前 QQ 后端的能力声明（写操作永不自动探测）；请改用当前后端已声明的动作。',
        nextStep: '查看 runtime.capabilitiesReport() 的能力清单',
        reason: 'capability_unknown',
        action: 'send_group_msg',
        capabilityStatus: 'unknown',
        retcode: 1403,
        extra: { capabilitySource: 'default', httpStatus: 200, action: 'send_group_msg', retcode: 1403 },
        cause,
      });
      const wrapped = mainMod.buildSendFailureError([original], ['已发出的一条']);
      ok(wrapped instanceof Error);
      ok(wrapped.message.includes('1/2'), 'message 同时包含失败数与总数');
      ok(wrapped.message.includes('尚未确认支持'), 'message 保留根因文本');
      eq(wrapped.code, 'QQ_RUNTIME_UNSUPPORTED_CAPABILITY');
      eq(wrapped.hint, original.hint);
      eq(wrapped.nextStep, original.nextStep);
      eq(wrapped.reason, 'capability_unknown');
      eq(wrapped.action, 'send_group_msg');
      eq(wrapped.capabilityStatus, 'unknown');
      eq(wrapped.retcode, 1403);
      eq(wrapped.capabilitySource, 'default', 'extra 里未重复的字段提升到顶层');
      eq(wrapped.httpStatus, 200);
      eq(wrapped.cause, cause);
      eq(wrapped.sent, ['已发出的一条']);
      eq(wrapped.extra, original.extra);
      eq(mainMod.classifySendFailure(wrapped), 'capability');
      const plain = mainMod.buildSendFailureError([new Error('plain boom')], []);
      eq(plain.message, 'QQ 发送失败 1/1 条：plain boom');
      eq(plain.code, undefined);
      eq(plain.sent, []);
    });

    await checkAsync('telemetry snowlumaHealthSnapshot() 透出 lastCapability* 字段', async () => {
      const health = { good: true, connected: true };
      const domain = telemetryMod.createTelemetryDomain({
        cfg: {}, log: () => {}, health, readJsonSafe: () => null,
        noteReceiveHealth: () => {}, setAccountOnline: () => {},
        silenceWarnMs: 30000, statusPollMs: 30000,
      });
      const before = domain.snowlumaHealthSnapshot();
      eq(before.lastCapabilityError, null);
      eq(before.lastCapabilityErrorCode, null);
      eq(before.lastCapabilityErrorHint, null);
      eq(before.lastCapabilityErrorAction, null);
      eq(before.lastCapabilityFailAt, null);
      const now = 1700000000123;
      mainMod.applySendFailureLedger({
        health, state: { sendFailureStreak: 0, wakeSuspendedUntil: 0 },
        error: { code: 'QQ_RUNTIME_UNSUPPORTED_CAPABILITY', message: '当前 QQ 后端（llbot）尚未确认支持 action「send_group_msg」', hint: '该动作未获当前 QQ 后端的能力声明', action: 'send_group_msg' },
        now,
      });
      const snap = domain.snowlumaHealthSnapshot();
      eq(snap.lastCapabilityError, '当前 QQ 后端（llbot）尚未确认支持 action「send_group_msg」');
      eq(snap.lastCapabilityErrorCode, 'QQ_RUNTIME_UNSUPPORTED_CAPABILITY');
      eq(snap.lastCapabilityErrorHint, '该动作未获当前 QQ 后端的能力声明');
      eq(snap.lastCapabilityErrorAction, 'send_group_msg');
      eq(snap.lastCapabilityFailAt, now);
      ok(!('lastSendFailAt' in health), '能力拒绝不写 lastSendFailAt');
      ok(!('lastSendFailError' in health), '能力拒绝不写 lastSendFailError');
      ok(snap.connected === true && snap.good === true, '原有健康字段保持不变');
    });

    await checkAsync('consoleSendFailure：能力拒绝 → 409 + {ok:false,code,error,hint,action,capabilityStatus}', async () => {
      const capErr = Object.assign(new Error('当前 QQ 后端（llbot）尚未确认支持 action「send_group_msg」（能力状态：unknown）'), {
        code: 'QQ_RUNTIME_UNSUPPORTED_CAPABILITY', hint: '该动作未获当前 QQ 后端的能力声明（写操作永不自动探测）', action: 'send_group_msg', capabilityStatus: 'unknown',
      });
      const cap = consoleMod.consoleSendFailure(capErr, { status: 500, code: 'QQ_SEND_FAILED', hint: 'fallback' });
      eq(cap.status, 409);
      eq(cap.body.ok, false);
      eq(cap.body.code, 'QQ_RUNTIME_UNSUPPORTED_CAPABILITY');
      eq(cap.body.error, capErr.message);
      eq(cap.body.hint, capErr.hint);
      eq(cap.body.action, 'send_group_msg');
      eq(cap.body.capabilityStatus, 'unknown');
      const chan = consoleMod.consoleSendFailure(Object.assign(new Error('timeout'), { code: 'QQ_RUNTIME_TIMEOUT', statusCode: 504 }), { status: 500, code: 'QQ_SEND_FAILED', hint: 'check bridge' });
      eq(chan.status, 504);
      eq(chan.body.code, 'QQ_RUNTIME_TIMEOUT');
      eq(chan.body.error, 'timeout');
      ok(chan.body.hint.length > 0);
      const plain = consoleMod.consoleSendFailure(new Error('boom'), { status: 500, code: 'QQ_SEND_FAILED', hint: '检查通道后重试' });
      eq(plain.status, 500);
      eq(plain.body.code, 'QQ_SEND_FAILED');
      eq(plain.body.hint, '检查通道后重试');
      const bare = consoleMod.consoleSendFailure({}, {});
      eq(bare.body.ok, false);
      ok(bare.body.code && bare.body.error && bare.body.hint, '裸错误也保证 code/error/hint 非空');
    });

    await checkAsync('makeConsoleQqRpc / buildQqOverview 传播底层 code/hint', async () => {
      const rpcOld = consoleMod.makeConsoleQqRpc({ bot: { request: async (action) => ({ status: 'failed', retcode: 1403, wording: `OneBot 调用失败：${action}`, data: null, code: 'QQ_RUNTIME_UNSUPPORTED_CAPABILITY', hint: '换一个当前后端支持的动作' }) } });
      let got = null;
      try { await rpcOld('send_group_msg', {}); } catch (e) { got = e; }
      ok(got, 'failed 信封应 throw');
      eq(got.code, 'QQ_RUNTIME_UNSUPPORTED_CAPABILITY');
      eq(got.hint, '换一个当前后端支持的动作');
      eq(got.retcode, 1403);
      let wrapped = null;
      try {
        await consoleMod.buildQqOverview(async (action) => {
          if (action === 'get_login_info') return { user_id: 12345, nickname: 'fixture' };
          if (action === 'get_group_list') {
            const e = new Error('当前 QQ 后端（llbot）尚未确认支持 action「get_group_list」');
            e.code = 'QQ_RUNTIME_UNSUPPORTED_CAPABILITY';
            e.hint = '请改用当前后端已声明的动作';
            throw e;
          }
          return [];
        });
      } catch (e) { wrapped = e; }
      ok(wrapped, 'get_group_list 失败应让 buildQqOverview reject');
      eq(wrapped.code, 'QQ_RUNTIME_UNSUPPORTED_CAPABILITY');
      eq(wrapped.hint, '请改用当前后端已声明的动作');
      includes(wrapped.message, 'get_group_list 失败：');
    });

    await checkAsync('qqCapabilitySummary 只暴露摘要 + 未 supported 的 gatedActions', async () => {
      const fakeEngine = { status: () => ({ capabilityReport: { backend: { kind: 'llbot', version: '0.1.0' }, summary: { supported: 1, unknown: 1, unsupported: 1, total: 3 }, updatedAt: 111, invalidatedAt: null, invalidationReason: null, actions: [{ action: 'get_login_info', status: 'supported', source: 'probe' }, { action: 'send_group_msg', status: 'unknown', source: 'default' }, { action: 'send_qzone_msg', status: 'unsupported', source: 'default' }] } }) };
      const s = consoleMod.qqCapabilitySummary(fakeEngine);
      ok(s && s.backend && s.backend.kind === 'llbot');
      eq(s.summary.unknown, 1);
      eq(s.updatedAt, 111);
      eq(s.gatedActions.map((a) => a.action), ['send_group_msg', 'send_qzone_msg']);
      eq(s.gatedActions[0].status, 'unknown');
      eq(consoleMod.qqCapabilitySummary(null), null);
      eq(consoleMod.qqCapabilitySummary({ status: () => { throw new Error('boom'); } }), null);
    });

    section('7. 端到端（本地 harness）：发送被能力门控 → 409，/api/status 带 capability + lastCapability*');
    await checkAsync('external-onebot 未声明写能力：/api/send/private 409 且不发写动作；/api/status 可见能力拒绝', async () => {
      // 该 harness 的 fakeFetch 没有 .text()，启动期只读探测会失败；这里注入一个带 .text() 的
      // 最小 OneBot 桩（永不访问网络），让引擎能完成 start() 与只读探针，从而走到写动作门控。
      const calls = [];
      const stubFetch = async (url) => {
        const u = String(url);
        calls.push(u);
        const action = u.split('/').pop();
        let data = { message_id: 9001 };
        if (action === 'get_login_info') data = { user_id: 12345, nickname: 'fixture-bot' };
        else if (action === 'get_status') data = { online: true, good: true };
        else if (action === 'get_version_info') data = { app_name: 'LLBot', app_version: '0.1.0-fixture' };
        const ret = { status: 'ok', retcode: 0, data };
        const text = JSON.stringify(ret);
        return { ok: true, status: 200, headers: { get: () => null }, text: async () => text, json: async () => ret, arrayBuffer: async () => new ArrayBuffer(0) };
      };
      let harness = null;
      let server = null;
      try {
        const { bridgeHarness } = await import('./audit-bridge-harness.mjs');
        harness = await bridgeHarness({
          config: { qq: { backend: 'external-onebot', httpUrl: 'http://127.0.0.1:9' } },
          globals: { createEngineBotAdapter, fetch: stubFetch },
        });
        harness.setMode('closed-agent');
        server = harness.startConsoleServer();
        if (!server.listening) await new Promise((resolve) => server.once('listening', resolve));
        const port = server.address().port;
        const call = (pathname, opts = {}) => new Promise((resolve, reject) => {
          const req = http.request({
            host: '127.0.0.1', port, path: pathname, method: opts.method || 'GET',
            headers: { 'content-type': 'application/json', 'x-console-token': 'fixture-console-token', ...(opts.headers || {}) },
          }, (res) => {
            let body = '';
            res.on('data', (c) => { body += c; });
            res.on('end', () => { let json = null; try { json = JSON.parse(body); } catch { /* 保留原文 */ } resolve({ status: res.statusCode, json, body }); });
          });
          req.on('error', reject);
          req.end(opts.body === undefined ? undefined : JSON.stringify(opts.body));
        });
        const before = await call('/api/status');
        eq(before.status, 200);
        ok(before.json && before.json.capability && before.json.capability.summary, '/api/status 带 capability 摘要');
        eq(before.json.snowluma.lastCapabilityError, null);
        ok(before.json.capability.gatedActions.some((a) => a.action === 'send_private_msg' && a.status === 'unknown'));
        calls.length = 0;
        const res = await call('/api/send/private', { method: 'POST', headers: { 'x-agent-call': '1' }, body: { userId: '123', message: 'hi' } });
        eq(res.status, 409, `/api/send/private 能力拒绝应返回 409，实际 ${res.status}: ${String(res.body).slice(0, 200)}`);
        isErrorEnvelope(res.json, 'QQ_RUNTIME_UNSUPPORTED_CAPABILITY', '/api/send/private 能力拒绝');
        includes(res.json.error, '尚未确认支持');
        eq(res.json.action, 'send_private_msg');
        eq(res.json.capabilityStatus, 'unknown');
        ok(!/allowUnknown/.test(res.json.hint), '能力拒绝 hint 不应暴露内部 allowUnknown 开关');
        ok(!calls.some((u) => /send_private_msg|send_group_msg|send_msg|send_like|send_qzone_msg/.test(u)), '能力拒绝后没有任何写动作发到后端');
        ok(calls.includes('http://127.0.0.1:9/get_login_info'), '仅启动期的只读探测访问过后端');
        const after = await call('/api/status');
        eq(after.status, 200);
        const snow = after.json.snowluma;
        eq(snow.lastCapabilityErrorCode, 'QQ_RUNTIME_UNSUPPORTED_CAPABILITY');
        eq(snow.lastCapabilityErrorAction, 'send_private_msg');
        includes(snow.lastCapabilityError, '尚未确认支持');
        eq(snow.lastCapabilityErrorHint, res.json.hint);
        ok(Number(snow.lastCapabilityFailAt) > 0, 'lastCapabilityFailAt 已记录');
        ok(after.json.capability.summary.supported >= 3, '只读探测后 supported 计数增加');
        ok(after.json.capability.gatedActions.some((a) => a.action === 'send_private_msg' && a.status === 'unknown'));
      } finally {
        if (server && server.listening) await new Promise((resolve) => server.close(resolve));
        if (harness) await harness.close();
      }
    });
  }

  await checkAsync('测试夹具的 token 未泄露到任何引擎日志 / 响应样例', async () => {
    const all = JSON.stringify({ engineLogs, state: getStateA });
    for (const s of [HTTP_TOKEN, ALT_HTTP_TOKEN, ALT_WS_TOKEN, SNOWLUMA_TOKEN, QQ_SHARED_TOKEN]) notIncludes(all, s);
  });
} catch (err) {
  recordFailure('未预期的顶层异常', err);
} finally {
  clearTimeout(watchdog);
  try { await fx.close(); } catch (e) { console.error(`夹具关闭失败：${e?.message ?? e}`); }
  // 只清理本脚本 mkdtemp 出来的临时目录。
  if (TMP.startsWith(os.tmpdir() + path.sep) || TMP.startsWith(os.tmpdir() + '/')) {
    try { fs.rmSync(TMP, { recursive: true, force: true }); } catch (e) { console.error(`临时目录清理失败：${e?.message ?? e}`); }
  }
}

console.log('\n──────────────────────────────────────────────');
console.log(`test-llbot-backend: 通过 ${passed} 项，失败 ${failures.length} 项`);
if (failures.length > 0) {
  console.error('\n失败项：');
  for (const f of failures) console.error(` - ${f}`);
  exitCode = 1;
}
process.exitCode = exitCode;
