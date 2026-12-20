#!/usr/bin/env node
// QQ 后端 / LLBot 接入向导测试：契约（真实 api.js + 模拟 fetch）、令牌隐私、错误展示、按后端切换渲染分支。
// 不访问网络，不启动 SnowLuma / LLBot，不读写任何真实配置或令牌。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const rendererDir = path.join(root, 'desktop', 'renderer');
const requireFromDesktop = createRequire(path.join(root, 'desktop', 'package.json'));
const esbuild = requireFromDesktop('esbuild');

let passed = 0;
function ok(condition, message) {
  assert.ok(condition, message);
  passed += 1;
}
function eq(actual, expected, message) {
  assert.deepEqual(actual, expected, message);
  passed += 1;
}
function section(name) {
  console.log(`\n── ${name}`);
}

// 用 esbuild 在内存中打包现有 React 组件（含 JSX），仅写入系统临时目录；不产出任何仓库文件。
async function loadUiBundle() {
  const entry = [
    "import React from 'react';",
    "import { renderToStaticMarkup } from 'react-dom/server';",
    "import { QqBridgePage } from './qq-bridge.jsx';",
    "import { BackendView, ExternalBackendNotice, SnowLumaMode } from './qq-bridge/backend.jsx';",
    "import * as BackendModel from './qq-bridge/backend-model.js';",
    "import * as BridgeModel from './qq-bridge/model.js';",
    "import { ErrorBlock } from './qq-bridge/widgets.jsx';",
    "import { API, getJson, postJson, ApiError } from './api.js';",
    "export { React, renderToStaticMarkup, QqBridgePage, BackendView, ExternalBackendNotice, SnowLumaMode, BackendModel, BridgeModel, ErrorBlock, API, getJson, postJson, ApiError };",
  ].join('\n');
  const result = await esbuild.build({
    stdin: { contents: entry, resolveDir: rendererDir, sourcefile: 'llbot-ui-test-entry.jsx' },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node18',
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
    write: false,
    logLevel: 'silent',
  });
  const tempFile = path.join(os.tmpdir(), `surfcore-llbot-ui-${process.pid}-${Date.now()}.cjs`);
  fs.writeFileSync(tempFile, result.outputFiles[0].text, 'utf8');
  try {
    return createRequire(import.meta.url)(tempFile);
  } finally {
    try {
      fs.unlinkSync(tempFile);
    } catch {
      // 临时文件被占用时由系统临时目录回收；测试结果不受影响。
    }
  }
}

let UI;
try {
  UI = await loadUiBundle();
} catch (cause) {
  console.error('无法打包 QQ 桥接 UI 测试入口：', cause);
  process.exit(1);
}

const { React, renderToStaticMarkup, BackendView, ExternalBackendNotice, SnowLumaMode, BackendModel: BM, BridgeModel: M, API } = UI;
const h = React.createElement;
const noop = () => {};
const render = (node) => renderToStaticMarkup(node);
const view = (snapshot, draft, extra = {}) =>
  render(
    h(BackendView, {
      snapshot,
      draft: draft === undefined ? BM.createLlbotDraft(snapshot && snapshot.llbot) : draft,
      onDraftChange: noop,
      onToggleClear: noop,
      onRefresh: noop,
      onTest: noop,
      onSave: noop,
      onSwitch: noop,
      onRetrySwitch: noop,
      ...extra,
    }),
  );
const tagAt = (html, marker) => {
  const index = html.indexOf(marker);
  assert.notEqual(index, -1, `缺少锚点 ${marker}`);
  const start = html.lastIndexOf('<', index);
  const end = html.indexOf('>', index);
  return html.slice(start, end + 1);
};
const buttonBlockAt = (html, marker) => {
  const index = html.indexOf(marker);
  assert.notEqual(index, -1, `缺少按钮锚点 ${marker}`);
  const start = html.lastIndexOf('<button', index);
  assert.ok(start >= 0, `锚点 ${marker} 不在 button 内`);
  const end = html.indexOf('</button>', index);
  assert.ok(end >= 0, `按钮 ${marker} 未闭合`);
  return html.slice(start, end + '</button>'.length);
};
const plain = (block) => block.replace(/<[^>]*>/g, '').trim();
// 文本节点拼接处 React SSR 会插入 <!-- -->；比较整句文案时先去掉注释与标签。
const textOf = (html) => html.replace(/<!-- -->/g, '').replace(/<[^>]*>/g, '').trim();
const isDisabled = (tag) => /\sdisabled(?:="")?(?=[\s>])/.test(tag);
const hasAttr = (tag, name, value) => new RegExp(`\\s${name}="${String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`).test(tag);
async function captureReject(promise) {
  try {
    await promise;
  } catch (cause) {
    return cause;
  }
  assert.fail('预期 Promise 拒绝，但成功完成');
}

function response(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status >= 200 && status < 300 ? 'OK' : 'Error',
    json: async () => payload,
  };
}
async function withFetch(responder, run) {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    const rawBody = options.body;
    let body;
    if (rawBody !== undefined) {
      try {
        body = JSON.parse(rawBody);
      } catch {
        body = rawBody;
      }
    }
    const call = { url: String(url), method: String(options.method || 'GET').toUpperCase(), rawMethod: options.method, headers: options.headers || {}, cache: options.cache || '', body };
    calls.push(call);
    return responder(call, calls);
  };
  try {
    return await run(calls);
  } finally {
    globalThis.fetch = original;
  }
}

const SERVER_SECRETS = {
  accessToken: 'SERVER_ONLY_ACCESS_9217',
  wsToken: 'SERVER_ONLY_WS_9217',
  httpToken: 'SERVER_ONLY_HTTP_9217',
  token: 'SERVER_ONLY_TOKEN_9217',
};
const supportedBackends = [
  { id: 'llbot', label: 'LLBot', available: true, note: '需自行安装并启用 OneBot 11 插件' },
  { id: 'legacy-snowluma', label: 'SnowLuma（旧版兼容）', available: true, note: '旧版兼容：保留完整管理面板' },
  { id: 'external-onebot', label: 'external-onebot', available: true, note: '其他 OneBot v11 后端' },
];
const llbotFixture = {
  installDir: 'C:/LLBot',
  dataDir: 'C:/LLBot/data',
  httpUrl: 'http://127.0.0.1:3000',
  wsUrl: 'ws://127.0.0.1:3001',
  tokenConfigured: true,
  discovered: true,
  discoveredFrom: '默认安装目录探测',
  installed: true,
  webuiUrl: 'http://127.0.0.1:3080',
  notes: ['未找到 LLBot 配置，请手动填写路径后测试连接。', '自动发现仅做只读探测，不会修改任何文件。'],
  ...SERVER_SECRETS,
};
const runtimeFixture = {
  running: true,
  backendEffective: 'llbot',
  connected: true,
  login: { userId: 10001, nickname: '测试小鲸' },
  error: null,
};
function makeSnapshot(over = {}) {
  return {
    ok: true,
    backend: Object.prototype.hasOwnProperty.call(over, 'backend') ? over.backend : 'llbot',
    supportedBackends: over.supportedBackends || supportedBackends.map((item) => ({ ...item })),
    llbot: { ...llbotFixture, ...(over.llbot || {}) },
    runtime: { ...runtimeFixture, ...(over.runtime || {}) },
  };
}

// 内置 LLBot 底座（宿主 /dsh-surfcore/api/desktop/llbot/*）的测试夹具；与并行实现的后端字段一致，全部按可选字段防御式消费。
const builtinFixture = (over = {}) => ({
  ok: true,
  builtin: true,
  state: 'running',
  available: true,
  owned: true,
  pid: 4321,
  webuiUrl: 'http://127.0.0.1:3080/webui',
  version: '9.0.13',
  dataDir: 'C:/Users/demo/AppData/Roaming/SurfCore/llbot',
  plugins: { onebot11: true, ntProtocol: true },
  ...over,
});
const builtinProp = (host, extra = {}) => ({
  host,
  error: null,
  busy: '',
  actionError: null,
  feedback: null,
  onStart: noop,
  onStop: noop,
  onRestart: noop,
  onRefresh: noop,
  onOpenWebui: noop,
  onRetryAction: noop,
  ...extra,
});
// 仅匹配真正带 `open` 属性的 <details> 开标签（React SSR 的 open={true} 会输出 open=""）。
const isOpenDetails = (tag) => /\sopen(?:=""|="true")?(?=[\s/>])/.test(tag);
const buttonTextsOf = (html) => (html.match(/<button\b[\s\S]*?<\/button>/g) || []).map(plain);
const builtinPanelOf = (html) => {
  const marker = html.indexOf('data-qqbr-llbot-builtin="1"');
  if (marker === -1) return '';
  const start = html.lastIndexOf('<', marker);
  const end = html.indexOf('sc-qqbr-backend-choices', marker);
  return html.slice(start, end === -1 ? undefined : end);
};

// ─────────────────────────────────────────────────────────────────────────────
section('纯逻辑：后端模式、草稿与请求体（令牌不预填、不误清空）');
{
  const snap = makeSnapshot();
  const mode = BM.resolveBackendMode(snap);
  ok(mode.known && mode.externalActive && mode.externalConfigured && !mode.restartRequired, '配置与生效均为 llbot → 外部后端分支');
  ok(!BM.resolveBackendMode(makeSnapshot({ backend: 'legacy-snowluma', runtime: { backendEffective: 'legacy-snowluma' } })).externalActive, 'legacy-snowluma 不进入外部后端分支');
  ok(BM.resolveBackendMode(makeSnapshot({ backend: 'llbot', runtime: { backendEffective: 'legacy-snowluma' } })).externalActive, '配置为 llbot 即使运行时仍旧 legacy，也先隐藏 SnowLuma 面板');
  ok(BM.resolveBackendMode(makeSnapshot({ backend: 'legacy-snowluma', runtime: { backendEffective: 'external-onebot' } })).externalActive, '运行时 effective 为 external-onebot 即进入外部后端分支');
  const mismatch = BM.resolveBackendMode(makeSnapshot({ backend: 'legacy-snowluma', runtime: { backendEffective: 'llbot' } }));
  ok(mismatch.restartRequired && mismatch.effective === 'llbot' && mismatch.externalActive, '配置与运行态不一致标记需重启并以 runtime 为准');
  ok(!BM.resolveBackendMode(null).known && !BM.resolveBackendMode(null).externalActive, '尚未读取到快照时保持兼容占位且不判定外部生效');
  ok(BM.resolveBackendMode(makeSnapshot({ backend: 'external-onebot', runtime: { backendEffective: 'external-onebot' } })).externalActive, 'external-onebot 生效时不进入 SnowLuma 分支');
  ok(BM.resolveBackendMode(makeSnapshot({ backend: 'vendor-x', runtime: { backendEffective: 'vendor-x' } })).legacyActive, '服务端新增的其它后端仍可沿用兼容界面');

  const draft = BM.createLlbotDraft(snap.llbot);
  eq(
    { installDir: draft.installDir, dataDir: draft.dataDir, httpUrl: draft.httpUrl, wsUrl: draft.wsUrl },
    { installDir: 'C:/LLBot', dataDir: 'C:/LLBot/data', httpUrl: 'http://127.0.0.1:3000', wsUrl: 'ws://127.0.0.1:3001' },
    '草稿只填充非秘密配置字段',
  );
  ok(draft.accessToken === '' && draft.wsToken === '' && draft.accessTokenClear === false, '令牌字段永远从空开始，清空选项默认关闭');
  const draftJson = JSON.stringify(draft);
  ok(Object.values(SERVER_SECRETS).every((secret) => !draftJson.includes(secret)), '即使快照夹带秘密字段，也不进入表单草稿');

  const keep = BM.buildLlbotPayload(draft, { forSave: true });
  ok(Object.prototype.hasOwnProperty.call(keep, 'installDir') && keep.installDir === 'C:/LLBot', '保存体保留并 Trim 非秘密目录字段');
  ok(!Object.prototype.hasOwnProperty.call(keep, 'accessToken') && !Object.prototype.hasOwnProperty.call(keep, 'wsToken'), '保存时留空令牌：不传键（保留服务端值）');
  const typed = BM.buildLlbotPayload({ ...draft, installDir: '  C:/LLBotTwo  ', accessToken: ' typed-access ', wsToken: ' typed-ws ', accessTokenClear: true }, { forSave: true });
  ok(typed.installDir === 'C:/LLBotTwo' && typed.accessToken === ' typed-access ' && typed.wsToken === ' typed-ws ', '非空令牌替换保留原值，且优先于旧的清空标记');
  const cleared = BM.buildLlbotPayload({ ...draft, accessTokenClear: true }, { forSave: true });
  ok(Object.prototype.hasOwnProperty.call(cleared, 'accessToken') && cleared.accessToken === null, '勾选清空且未输入新值时保存体发送 accessToken: null');
  ok(!Object.prototype.hasOwnProperty.call(cleared, 'wsToken'), '未要求清空 wsToken 时不发送 null');
  const testTyped = BM.buildLlbotPayload({ ...draft, accessToken: 'typed-access', wsToken: 'typed-ws', accessTokenClear: true }, { forSave: false });
  ok(testTyped.accessToken === 'typed-access' && testTyped.wsToken === 'typed-ws', '测试连接发送当前输入的明文令牌');
  const testKeep = BM.buildLlbotPayload({ ...draft, accessTokenClear: true }, { forSave: false });
  ok(!Object.prototype.hasOwnProperty.call(testKeep, 'accessToken'), '只读测试不发送 null，也不会清除服务端已保存令牌');
}

// ─────────────────────────────────────────────────────────────────────────────
section('契约：真实 api.js + 模拟 fetch 的路径、方法、请求体与返回');
{
  const getSnap = makeSnapshot();
  await withFetch(
    () => response(getSnap),
    async (calls) => {
      const got = await BM.fetchBackendConfig();
      eq(got, getSnap, 'fetchBackendConfig 返回快照');
      eq(calls.length, 1, 'GET 只发一次请求');
      eq(calls[0].url, '/dsh-surfcore/api/qq-backend', 'GET 路径相对同源');
      eq(calls[0].method, 'GET', '读取后端配置使用 GET');
      ok(calls[0].rawMethod === undefined && calls[0].body === undefined, 'GET 不带方法覆盖或请求体');
      eq(API, '/dsh-surfcore/api', '接口基址来自统一 api.js');
    },
  );
  await withFetch(
    () => response({ ok: true, data: getSnap }),
    async () => {
      const got = await BM.fetchBackendConfig();
      eq(got.backend, 'llbot', '兼容统一 data 信封包装的 GET 响应');
    },
  );

  const draft = { ...BM.createLlbotDraft(getSnap.llbot), installDir: '  C:/LLBotTwo  ', httpUrl: ' http://127.0.0.1:3000 ', wsUrl: ' ', accessToken: 'typed-access', wsToken: 'typed-ws', accessTokenClear: true };
  const probe = { ok: true, connected: true, login: { userId: 10001, nickname: '测试小鲸' }, status: { online: true, good: true }, version: { core: '1.2.3' } };
  await withFetch(
    () => response(probe),
    async (calls) => {
      const got = await BM.testLlbotBackend(draft);
      eq(got, probe, '测试连接返回契约成功结构');
      eq(calls.length, 1, '测试连接只发一次请求');
      eq(calls[0].url, '/dsh-surfcore/api/qq-backend/test', '测试连接 POST 路径');
      eq(calls[0].method, 'POST', '测试连接使用 POST');
      ok(String(calls[0].headers['content-type'] || '').includes('application/json'), 'POST 发送同源 JSON');
      eq(
        calls[0].body,
        { llbot: { installDir: 'C:/LLBotTwo', dataDir: 'C:/LLBot/data', httpUrl: 'http://127.0.0.1:3000', wsUrl: '', accessToken: 'typed-access', wsToken: 'typed-ws' } },
        '测试连接请求体用当前草稿（不落盘、不带清空选项）',
      );
      ok(!Object.prototype.hasOwnProperty.call(calls[0].body.llbot, 'accessTokenClear'), '测试请求体不泄漏 UI 清空标记');
    },
  );
  await withFetch(
    () => response(probe),
    async (calls) => {
      await BM.testLlbotBackend(BM.createLlbotDraft(getSnap.llbot));
      ok(!Object.prototype.hasOwnProperty.call(calls[0].body.llbot, 'accessToken') && !Object.prototype.hasOwnProperty.call(calls[0].body.llbot, 'wsToken'), '测试连接未输入令牌时不传令牌键');
    },
  );

  const postSnap = makeSnapshot({ backend: 'legacy-snowluma', runtime: { backendEffective: 'legacy-snowluma', login: null, connected: false } });
  await withFetch(
    () => response(postSnap),
    async (calls) => {
      const got = await BM.saveBackendChoice('legacy-snowluma');
      eq(got, postSnap, '切换返回同 GET 形快照');
      eq(calls.length, 1, '切换只调用保存接口，不自动调用重启');
      eq(calls[0].url, '/dsh-surfcore/api/qq-backend', '切换 POST 路径');
      eq(calls[0].method, 'POST', '切换使用 POST');
      eq(calls[0].body, { backend: 'legacy-snowluma' }, '切换请求体只带 backend，不夹带 LLBot 草稿或令牌');
    },
  );
  const invalid = await captureReject(BM.saveBackendChoice(''));
  ok(invalid.code === 'QQ_BACKEND_INVALID_REQUEST' && Boolean(invalid.hint), '非法后端选择在发请求前给出可行动错误');

  await withFetch(
    () => response(getSnap),
    async (calls) => {
      const got = await BM.saveLlbotBackend(draft);
      eq(got.backend, 'llbot', '保存 LLBot 返回同形快照');
      eq(calls.length, 1, '保存 LLBot 不发重启请求');
      eq(calls[0].url, '/dsh-surfcore/api/qq-backend', '保存 LLBot POST 路径');
      eq(calls[0].method, 'POST', '保存 LLBot 使用 POST');
      eq(calls[0].body.backend, 'llbot', '保存 LLBot 同时设置 backend=llbot');
      eq(calls[0].body.llbot.accessToken, 'typed-access', '保存时替换为新输入令牌');
      eq(calls[0].body.llbot.wsToken, 'typed-ws', '保存时发送新 wsToken');
      eq(calls[0].body.llbot.installDir, 'C:/LLBotTwo', '保存时发送 Trim 后的目录');
    },
  );
  await withFetch(
    () => response(getSnap),
    async (calls) => {
      await BM.saveLlbotBackend(BM.createLlbotDraft(getSnap.llbot));
      ok(!Object.prototype.hasOwnProperty.call(calls[0].body.llbot, 'accessToken') && !Object.prototype.hasOwnProperty.call(calls[0].body.llbot, 'wsToken'), '保存时留空令牌：不发送 accessToken / wsToken 键');
    },
  );
  await withFetch(
    () => response(getSnap),
    async (calls) => {
      await BM.saveLlbotBackend({ ...BM.createLlbotDraft(getSnap.llbot), accessTokenClear: true });
      ok(Object.prototype.hasOwnProperty.call(calls[0].body.llbot, 'accessToken') && calls[0].body.llbot.accessToken === null, '保存时显式清空 accessToken → null');
      ok(!Object.prototype.hasOwnProperty.call(calls[0].body.llbot, 'wsToken'), '清空 accessToken 不误清空 wsToken');
    },
  );
}

// ─────────────────────────────────────────────────────────────────────────────
section('失败契约：code / error / hint 全保留，并有下一步与重试');
{
  const snap = makeSnapshot();
  const draft = BM.createLlbotDraft(snap.llbot);
  const titles = {
    LLBOT_CONFIG_NOT_FOUND: '未找到 LLBot 配置',
    LLBOT_HTTP_URL_MISSING: '缺少 LLBot HTTP 地址',
    LLBOT_CONNECT_FAILED: '无法连接 LLBot',
    LLBOT_TIMEOUT: 'LLBot 响应超时',
    LLBOT_AUTH_REQUIRED: 'LLBot 需要访问令牌',
    LLBOT_BAD_RESPONSE: 'LLBot 返回了无法识别的响应',
  };
  for (const [code, title] of Object.entries(titles)) {
    const payload = { ok: false, code, error: `模拟错误 ${code}`, hint: `模拟下一步 ${code}` };
    await withFetch(
      () => response(payload, 400),
      async (calls) => {
        const cause = await captureReject(BM.testLlbotBackend(draft));
        ok(cause instanceof UI.ApiError, `${code} 经统一 ApiError 抛出`);
        eq({ code: cause.code, error: cause.detail, hint: cause.hint, status: cause.status }, { code, error: payload.error, hint: payload.hint, status: 400 }, `${code} 保留服务端结构化字段`);
        const info = M.describeError(cause, '测试失败');
        eq({ code: info.code, error: info.error, hint: info.hint, title: info.title }, { code, error: payload.error, hint: payload.hint, title }, `${code} 展示服务端 hint 且映射可读标题`);
        ok(Boolean(info.next), `${code} 有可行动下一步`);
        eq(calls.length, 1, `${code} 失败后未静默重试/回退其他后端`);
      },
    );
  }
  await withFetch(
    () => response({ ok: true, connected: false }),
    async () => {
      const cause = await captureReject(BM.testLlbotBackend(draft));
      eq(cause.code, 'LLBOT_BAD_RESPONSE', 'connected 不为 true 不得当作测试成功');
      ok(Boolean(cause.hint), '未确认连接成功仍给下一步');
    },
  );
  await withFetch(
    () => response({ ok: true }, 200),
    async () => {
      const cause = await captureReject(BM.fetchBackendConfig());
      eq(cause.code, 'QQ_BACKEND_BAD_RESPONSE', '快照缺少 llbot 对象时报告契约坏响应');
      ok(Boolean(cause.hint) && cause.hint.includes('重试'), '坏响应错误带重试指引');
    },
  );
  await withFetch(
    () => {
      throw new TypeError('offline');
    },
    async (calls) => {
      const cause = await captureReject(BM.testLlbotBackend(draft));
      eq(cause.code, 'client.network', '网络异常不吞，转为统一错误');
      ok(cause.hint.includes('SurfCore'), '网络异常给出可行动提示');
      eq(calls.length, 1, '网络失败只请求一次');
    },
  );
}

// ─────────────────────────────────────────────────────────────────────────────
section('UI：LLBot 向导字段、令牌不回显、说明与按钮');
{
  const snap = makeSnapshot();
  const draft = BM.createLlbotDraft(snap.llbot);
  const html = view(snap, draft);
  ok(html.includes('data-qqbr-backend="1"') && html.includes('id="qqbr-backend-title"'), '顶部后端区有标题与锚点');
  ok(html.includes('QQ 后端 / 接入方式') && html.includes('LLBot 接入向导'), '展示后端与 LLBot 向导');
  eq((html.match(/data-backend-option=/g) || []).length, 3, '恰好三个后端选项');
  ok(html.includes('LLBot') && html.includes('SnowLuma（旧版兼容）') && html.includes('external-onebot'), '三个后端名称可见');
  ok(html.includes('正在读取内置 LLBot 底座状态…') && html.includes('需自行安装 LLBot 并启用 OneBot 11 插件') && html.includes('auth.luckylillia.com') && html.includes('SurfCore 不打包、不自动下载'), '内置底座状态未到达时：保留外部 LLBot / OneBot 11 / Auth Token 说明，并说明正在读取内置状态');
  const llbotOption = tagAt(html, 'data-backend-option="llbot"');
  ok(hasAttr(llbotOption, 'data-active', '1') && llbotOption.includes('sc-qqbr-backend-choice-active'), '当前 LLBot 选项高亮');
  const llbotSwitch = buttonBlockAt(html, 'data-backend-switch="llbot"');
  ok(isDisabled(tagAt(llbotSwitch, 'data-backend-switch="llbot"')) && plain(llbotSwitch).includes('当前配置'), '当前后端切换按钮禁用并标注当前配置');
  const legacySwitch = buttonBlockAt(html, 'data-backend-switch="legacy-snowluma"');
  ok(!isDisabled(tagAt(legacySwitch, 'data-backend-switch="legacy-snowluma"')) && plain(legacySwitch).includes('切换到 SnowLuma（旧版兼容）'), '可切换回 legacy-snowluma');
  const extSwitch = buttonBlockAt(html, 'data-backend-switch="external-onebot"');
  ok(!isDisabled(tagAt(extSwitch, 'data-backend-switch="external-onebot"')) && plain(extSwitch).includes('切换到 external-onebot'), '可切换到 external-onebot');
  ok(html.includes('推荐') && html.includes('旧版兼容'), 'LLBot 推荐与 SnowLuma 旧版兼容徽标可见');

  const fields = [
    ['installDir', 'qqbr-llbot-install-dir', 'text', 'C:/LLBot'],
    ['dataDir', 'qqbr-llbot-data-dir', 'text', 'C:/LLBot/data'],
    ['httpUrl', 'qqbr-llbot-http-url', 'text', 'http://127.0.0.1:3000'],
    ['wsUrl', 'qqbr-llbot-ws-url', 'text', 'ws://127.0.0.1:3001'],
  ];
  for (const [field, id, type, value] of fields) {
    const tag = tagAt(html, `data-llbot-field="${field}"`);
    ok(tag.includes(`id="${id}"`) && tag.includes(`type="${type}"`) && tag.includes(`value="${value}"`), `${field} 输入框显示已保存的非秘密值且类型正确`);
    ok(new RegExp(`<label[^>]*\\bfor="${id}"[^>]*>`).test(html), `${field} 有 label for 关联`);
  }
  const accessTag = tagAt(html, 'data-llbot-field="accessToken"');
  ok(accessTag.includes('type="password"') && accessTag.includes('value=""') && accessTag.includes('placeholder="已配置（留空不覆盖）"'), 'accessToken 是 password，已配置仅显示“已配置（留空不覆盖）”，值始终为空');
  ok(accessTag.includes('autoComplete="new-password"') && accessTag.includes('aria-describedby="qqbr-llbot-token-hint"') && accessTag.includes('id="qqbr-llbot-access-token"'), 'accessToken 有防自动填充、提示关联与可 label 的 id');
  ok(/<label[^>]*\bfor="qqbr-llbot-access-token"[^>]*>/.test(html) && html.includes('id="qqbr-llbot-token-hint"'), 'accessToken 有 label 与说明文本');
  const wsTag = tagAt(html, 'data-llbot-field="wsToken"');
  ok(wsTag.includes('type="password"') && wsTag.includes('value=""'), 'wsToken 可选、password、默认空');
  ok(/<label[^>]*\bfor="qqbr-llbot-ws-token"[^>]*>/.test(html) && wsTag.includes('aria-describedby="qqbr-llbot-ws-token-hint"'), 'wsToken 有 label 与说明文本');
  const clearTag = tagAt(html, 'data-llbot-clear="accessToken"');
  ok(clearTag.includes('type="checkbox"') && !isDisabled(clearTag), '已配置时提供清空 accessToken 复选项');
  ok(/<label[^>]*\bfor="qqbr-llbot-clear-access-token"[^>]*>/.test(html), '清空选项有 label 关联');
  for (const secret of Object.values(SERVER_SECRETS)) {
    ok(!html.includes(secret), '页面不包含任何服务端令牌值');
  }
  ok(!/value="[^"]*token/i.test(html), '没有任何输入框预填令牌');

  const noTokenSnap = makeSnapshot({ llbot: { tokenConfigured: false, accessToken: 'SHOULD_NEVER_APPEAR_9381', wsToken: 'SHOULD_NEVER_APPEAR_9382' } });
  const noTokenHtml = view(noTokenSnap, BM.createLlbotDraft(noTokenSnap.llbot));
  ok(tagAt(noTokenHtml, 'data-llbot-field="accessToken"').includes('placeholder="请输入 OneBot 访问令牌"'), '未配置令牌时密码框显示输入占位');
  ok(!noTokenHtml.includes('data-llbot-clear="accessToken"') && noTokenHtml.includes('当前未保存访问令牌'), '未配置时不显示清空选项并说明现状');
  ok(!noTokenHtml.includes('SHOULD_NEVER_APPEAR'), '无关秘密字段不会被渲染');

  ok(html.includes('data-qqbr-discovery="1"') && html.includes('已自动发现') && html.includes('已检测到 LLBot') && html.includes('发现来源：默认安装目录探测'), '展示自动发现结果与来源');
  ok(html.includes('访问令牌已配置（不回显）') && html.includes('未找到 LLBot 配置，请手动填写路径后测试连接。'), '展示令牌配置态（不回显）与后端 notes');
  ok(html.includes('发现安装目录：C:/LLBot') && html.includes('发现数据目录：C:/LLBot/data'), '发现目录回显在只读结果区');
  const buttons = html.match(/<button\b[\s\S]*?<\/button>/g) || [];
  eq(buttons.length, 11, '基础状态共 5 个内置底座操作 + 3 个后端切换 + 3 个向导操作按钮');
  const buttonTexts = buttons.map(plain);
  for (const label of ['重新发现/刷新', '测试连接', '保存并设为 LLBot']) ok(buttonTexts.includes(label), `存在操作按钮：${label}`);
  ok(buttonTexts.every((text) => !/下载|自动安装|自动启动|安装 LLBot|启动 LLBot/.test(text)), '没有自动下载或自动启动 LLBot 的假按钮');
  for (const marker of ['data-qqbr-llbot-refresh-button="1"', 'data-qqbr-llbot-test-button="1"', 'data-qqbr-llbot-save-button="1"']) {
    ok(!isDisabled(tagAt(html, marker)), `空载时按钮可用：${marker}`);
  }
  ok(html.includes('请到「设置」页重启 QQ 桥接') && html.includes('不会自动重启桥接'), '页面说明切换只保存、需用户到设置页重启 QQ 桥接生效');
}

// ─────────────────────────────────────────────────────────────────────────────
section('UI：运行时、成功反馈、禁用态与空载降级');
{
  const snap = makeSnapshot();
  const draft = BM.createLlbotDraft(snap.llbot);
  const base = view(snap, draft);
  ok(tagAt(base, 'data-qqbr-runtime="1"').includes('aria-label="QQ 桥接运行时状态"'), '运行时区有 aria-label');
  ok(base.includes('data-qqbr-runtime-effective="llbot"') && base.includes('data-qqbr-runtime-login="1"'), '运行时展示生效后端与登录账号锚点');
  ok(base.includes('测试小鲸（QQ 10001）') && base.includes('已连接') && base.includes('运行中'), '运行时展示 connected / login / running');

  const success = { connected: true, login: { userId: 10001, nickname: '小鲸鱼' }, status: { online: true, good: true }, version: { core: '2.0.1' } };
  const successHtml = view(snap, draft, { testResult: success });
  const successTag = tagAt(successHtml, 'data-qqbr-llbot-test="ok"');
  ok(successTag.includes('role="status"') && successTag.includes('aria-live="polite"'), '测试成功使用 aria-live 状态区');
  ok(successHtml.includes('LLBot 连接测试成功') && successHtml.includes('小鲸鱼') && successHtml.includes('QQ 10001'), '测试成功显示账号昵称与 QQ 号');
  ok(successHtml.includes('在线状态：在线') && successHtml.includes('连接质量：良好') && successHtml.includes('版本：core: 2.0.1'), '测试成功显示 online / good / version');

  const runtimeErr = makeSnapshot({ runtime: { backendEffective: 'llbot', running: true, connected: false, login: null, error: { code: 'LLBOT_AUTH_REQUIRED', error: 'access token rejected', hint: '请更新访问令牌后重试测试' } } });
  const runtimeErrHtml = view(runtimeErr, BM.createLlbotDraft(runtimeErr.llbot));
  const rtTag = tagAt(runtimeErrHtml, 'data-qqbr-runtime-error="1"');
  ok(rtTag.includes('role="alert"') && rtTag.includes('sc-qqbr-notice-warn'), '运行时错误用 alert 醒目展示');
  ok(runtimeErrHtml.includes('[LLBOT_AUTH_REQUIRED] access token rejected 提示：请更新访问令牌后重试测试'), '运行时错误保留 code / error / hint');
  ok(runtimeErrHtml.includes('未登录 / 未知') && runtimeErrHtml.includes('未连接'), '运行时未连接 / 未登录可见');

  const feedback = { kind: 'success', text: '已保存并设为 LLBot；需重启 QQ 桥接生效。请到「设置」页重启 QQ 桥接，或重启桌面应用。' };
  const feedbackHtml = view(snap, draft, { feedback });
  const feedbackTag = tagAt(feedbackHtml, 'data-qqbr-backend-feedback="success"');
  ok(feedbackTag.includes('role="status"') && feedbackTag.includes('aria-live="polite"'), '保存反馈通过 aria-live 状态区播报');
  ok(feedbackHtml.includes('已保存并设为 LLBot；需重启 QQ 桥接生效。'), '保存成功明确提示需重启 QQ 桥接生效');

  const busyCases = [
    { busy: 'test', marker: 'data-qqbr-llbot-test-button="1"', busyText: '测试中…', idleText: '测试连接' },
    { busy: 'save', marker: 'data-qqbr-llbot-save-button="1"', busyText: '保存中…', idleText: '保存并设为 LLBot' },
    { busy: 'refresh', marker: 'data-qqbr-llbot-refresh-button="1"', busyText: '重新发现中…', idleText: '重新发现/刷新' },
    { busy: 'switch:legacy-snowluma', marker: 'data-backend-switch="legacy-snowluma"', busyText: '切换中…', idleText: '切换到 SnowLuma（旧版兼容）' },
  ];
  for (const c of busyCases) {
    const busyHtml = view(snap, draft, { busy: c.busy });
    const button = buttonBlockAt(busyHtml, c.marker);
    ok(isDisabled(tagAt(button, c.marker)) && plain(button).includes(c.busyText), `${c.busy} 进行中：目标按钮禁用并显示进行中文案`);
    ok(tagAt(button, c.marker).includes('aria-busy="true"'), `${c.busy} 进行中：按钮 aria-busy=true`);
    ok(!plain(button).includes(c.idleText), `${c.busy} 进行中：不再显示空闲文案`);
    ok(!busyHtml.includes('data-qqbr-llbot-test="ok"'), `${c.busy} 进行中不显示旧成功结果`);
  }
  const busyHtml = view(snap, draft, { busy: 'test', saveError: M.describeError({ code: 'LLBOT_TIMEOUT', error: 'timeout', hint: '重试' }), switchError: M.describeError({ code: 'LLBOT_TIMEOUT', error: 'timeout', hint: '重试' }) });
  for (const marker of ['data-qqbr-llbot-save-button="1"', 'data-qqbr-llbot-refresh-button="1"', 'data-backend-switch="legacy-snowluma"', 'data-backend-switch="external-onebot"']) {
    ok(isDisabled(tagAt(busyHtml, marker)), `任一动作进行中时全组按钮禁用：${marker}`);
  }
  ok(isDisabled(tagAt(busyHtml, 'data-llbot-field="installDir"')) && isDisabled(tagAt(busyHtml, 'data-llbot-field="accessToken"')), '进行中禁用表单输入，防重复提交与竞态');

  const loadingHtml = view(null, BM.createLlbotDraft(null));
  ok(loadingHtml.includes('当前后端：读取中…') && loadingHtml.includes('读取后端配置后显示运行时状态。'), '快照未到达时展示读取中占位');
  ok(isDisabled(tagAt(loadingHtml, 'data-qqbr-llbot-test-button="1"')) && isDisabled(tagAt(loadingHtml, 'data-qqbr-llbot-save-button="1"')) && isDisabled(tagAt(loadingHtml, 'data-backend-switch="llbot"')), '快照未到达时禁止测试/保存/切换');
  ok(!isDisabled(tagAt(loadingHtml, 'data-qqbr-llbot-refresh-button="1"')), '快照未到达时仍允许重新发现/刷新');

  const unavailable = makeSnapshot({ supportedBackends: [{ ...supportedBackends[0], available: false, note: '需要重新安装对应插件' }, supportedBackends[1], supportedBackends[2]] });
  const unavailableHtml = view(unavailable, BM.createLlbotDraft(unavailable.llbot));
  const unavailableButton = buttonBlockAt(unavailableHtml, 'data-backend-switch="llbot"');
  ok(isDisabled(tagAt(unavailableButton, 'data-backend-switch="llbot"')) && plain(unavailableButton).includes('当前不可用'), 'available=false 的后端按钮禁用并显示当前不可用');
  ok(unavailableHtml.includes('需要重新安装对应插件'), '服务端 note 可见');
  ok(!isDisabled(tagAt(unavailableHtml, 'data-backend-switch="legacy-snowluma"')), '一个后端不可用不阻塞其他后端切换');

  const legacySnap = makeSnapshot({ backend: 'legacy-snowluma', runtime: { backendEffective: 'legacy-snowluma', login: { userId: 10002, nickname: '旧版账号' } } });
  const legacyHtml = view(legacySnap, BM.createLlbotDraft(legacySnap.llbot));
  const legacyButton = buttonBlockAt(legacyHtml, 'data-backend-switch="legacy-snowluma"');
  ok(isDisabled(tagAt(legacyButton, 'data-backend-switch="legacy-snowluma"')) && plain(legacyButton).includes('当前配置'), 'legacy-snowluma 生效时其后端卡标记当前配置');
  const llbotToSwitch = buttonBlockAt(legacyHtml, 'data-backend-switch="llbot"');
  ok(!isDisabled(tagAt(llbotToSwitch, 'data-backend-switch="llbot"')) && plain(llbotToSwitch).includes('切换到 LLBot'), 'legacy-snowluma 下仍可一键切回 LLBot');
  ok(legacyHtml.includes('尚未设为当前后端'), '未设为 LLBot 时向导徽标说明现状');
}

// ─────────────────────────────────────────────────────────────────────────────
section('UI：测试/保存/刷新/切换四类错误可见且可重试');
{
  const snap = makeSnapshot();
  const draft = BM.createLlbotDraft(snap.llbot);
  const mk = (code, error, hint) => M.describeError({ code, error, hint }, '后备');
  const errs = {
    testError: mk('LLBOT_CONNECT_FAILED', 'connect ECONNREFUSED 127.0.0.1:3000', '请确认 LLBot 已手动启动且 OneBot 11 HTTP 可访问后重试'),
    saveError: mk('LLBOT_AUTH_REQUIRED', 'LLBot 拒绝保存的访问令牌', '在 auth.luckylillia.com 获取 Auth Token 并重新填写'),
    refreshError: mk('LLBOT_TIMEOUT', '读取自动发现结果超时', '请确认本机探测服务可响应后重试刷新'),
    switchError: mk('LLBOT_HTTP_URL_MISSING', '设置 LLBot 前缺少 HTTP 地址', '填写 HTTP 地址并保存 LLBot 配置后再重试切换'),
  };
  const html = view(snap, draft, errs);
  for (const [key, marker] of Object.entries({ testError: 'data-qqbr-llbot-test="error"', saveError: 'data-qqbr-llbot-save="error"', refreshError: 'data-qqbr-backend-refresh-error="1"', switchError: 'data-qqbr-backend-switch-error="1"' })) {
    ok(html.includes(marker), `错误挂载在正确操作区：${key}`);
    const info = errs[key];
    ok(html.includes(`data-error-code="${info.code}"`) && html.includes(info.error) && html.includes(`提示：${info.hint}`), `${key} 展示 code / error / 服务端 hint`);
    ok(html.includes(info.next), `${key} 还给出映射的下一步`);
  }
  ok((html.match(/role="alert"/g) || []).length === 4, '四类错误都以 alert 呈现');
  const alertTags = html.match(/<div class="sc-error-panel sc-qqbr-error"[^>]*>/g) || [];
  eq(alertTags.length, 4, '四类错误都使用统一 ErrorBlock');
  ok(errs.testError.title === '无法连接 LLBot' && errs.switchError.title === '缺少 LLBot HTTP 地址', '错误标题按 code 映射');
  const texts = (html.match(/<button\b[\s\S]*?<\/button>/g) || []).map(plain);
  for (const retryLabel of ['重试测试', '重试保存', '重试重新发现/刷新', '重试切换']) {
    ok(texts.includes(retryLabel), `错误区提供重试按钮：${retryLabel}`);
  }
  ok(errs.testError.hint !== errs.testError.next, '服务端 hint 与本地 next 各自保留');
  const rawFallback = M.describeError({ code: 'LLBOT_CONNECT_FAILED', error: '失败但服务端没给 hint' }, '测试失败');
  ok(rawFallback.hint === rawFallback.next && rawFallback.hint.length > 0, '错误缺少 hint 时仍以映射下一步兜底，不空白');
}

// ─────────────────────────────────────────────────────────────────────────────
section('分支：legacy-snowluma 恢复完整旧 UI；外部生效时收起 8 个子页签');
{
  const child = h('div', { 'data-test-legacy-management': '1' }, 'SNOWLUMA_LEGACY_MARKER');
  const legacySnap = makeSnapshot({ backend: 'legacy-snowluma', runtime: { backendEffective: 'legacy-snowluma', login: { userId: 10002, nickname: '旧版账号' } } });
  const legacyHtml = render(h(SnowLumaMode, { snapshot: legacySnap }, child));
  ok(legacyHtml.includes('SNOWLUMA_LEGACY_MARKER') && !legacyHtml.includes('data-qqbr-snowluma-folded="1"'), 'legacy-snowluma 生效：保留并渲染完整 SnowLuma 管理内容');
  const unknownHtml = render(h(SnowLumaMode, { snapshot: null }, child));
  ok(unknownHtml.includes('SNOWLUMA_LEGACY_MARKER') && !unknownHtml.includes('data-qqbr-snowluma-folded="1"'), '快照未到达：保留旧版占位等待读取，不误判外部后端');

  const variants = [
    { name: '配置与生效均 llbot', backend: 'llbot', effective: 'llbot' },
    { name: '配置 llbot、运行态仍 legacy', backend: 'llbot', effective: 'legacy-snowluma' },
    { name: '配置 legacy、运行态已切 llbot', backend: 'legacy-snowluma', effective: 'llbot' },
    { name: '配置与生效均 external-onebot', backend: 'external-onebot', effective: 'external-onebot' },
    { name: '配置 legacy、运行态为 external-onebot', backend: 'legacy-snowluma', effective: 'external-onebot' },
  ];
  for (const v of variants) {
    const snap = makeSnapshot({ backend: v.backend, runtime: { backendEffective: v.effective, running: false, connected: false, login: null } });
    const mode = BM.resolveBackendMode(snap);
    const html = render(h(SnowLumaMode, { snapshot: snap, mode }, child));
    ok(!html.includes('SNOWLUMA_LEGACY_MARKER'), `${v.name}：不渲染旧 SnowLuma 面板内容`);
    const root = tagAt(html, 'data-qqbr-snowluma-folded="1"');
    ok(root.includes('aria-label="SnowLuma（旧版兼容）"'), `${v.name}：外部提示折叠区有 aria-label`);
    ok(html.includes('data-qqbr-external="1"'), `${v.name}：展示当前使用 LLBot/外部 OneBot 的横幅`);
    ok(html.includes('当前使用 LLBot/外部 OneBot 后端；SnowLuma 管理面板仅在切回 legacy-snowluma 后可用'), `${v.name}：横幅明确切回 legacy-snowluma 才能恢复`);
    ok(html.includes('data-qqbr-legacy-details="1"'), `${v.name}：旧版 SnowLuma 区域显式折叠`);
    eq((html.match(/sc-qqbr-tab-disabled/g) || []).length, 8, `${v.name}：8 个 SnowLuma 子页签只作禁用占位`);
    for (const item of M.SUBTABS) ok(html.includes(`>${item.label}</span>`), `${v.name}：折叠区保留子页签名称 ${item.label}`);
    ok(html.includes('aria-disabled="true"') && !html.includes('role="tablist"') && !html.includes('sc-qqbr-tab-active'), `${v.name}：折叠占位不可交互，无活动 SnowLuma 子页签`);
    ok(!html.includes('data-band=') && !html.includes('type="password"') && !html.includes('data-qqbr-gate="1"'), `${v.name}：不展示 SnowLuma 状态带、管理员密码/登录框或受保护面板`);
    ok(!/SNOWLUMA_NOT_INSTALLED|SNOWLUMA_NOT_RUNNING|未发现 SnowLuma 安装|未发现 SnowLuma|无法连接 SnowLuma WebUI/.test(html), `${v.name}：不出现 SnowLuma 未安装/未登录错误面板`);
    if (mode.restartRequired) {
      const expected = `已保存的后端配置为 ${BM.formatBackendLabel(v.backend)}，但运行时生效后端仍为 ${BM.formatBackendLabel(v.effective)}。`;
      ok(html.includes(expected), `${v.name}：提示配置与运行时不一致并引导重启`);
    } else {
      ok(!html.includes('已保存的后端配置为'), `${v.name}：一致时不误报配置/运行态不一致`);
    }
    const noticeOnly = render(h(ExternalBackendNotice, { mode }));
    ok(!/<button\b/.test(noticeOnly), `${v.name}：折叠区没有虚假的下载/启动/切回按钮`);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
section('页面装配与源码不变量：外部后端不启用 SnowLuma 轮询，测试锚点保留');
{
  const pageSrc = fs.readFileSync(path.join(rendererDir, 'qq-bridge.jsx'), 'utf8');
  const backendSrc = fs.readFileSync(path.join(rendererDir, 'qq-bridge', 'backend.jsx'), 'utf8');
  const modelSrc = fs.readFileSync(path.join(rendererDir, 'qq-bridge', 'backend-model.js'), 'utf8');
  const widgetsSrc = fs.readFileSync(path.join(rendererDir, 'qq-bridge', 'widgets.jsx'), 'utf8');
  const css = fs.readFileSync(path.join(rendererDir, 'index.html'), 'utf8');

  ok(pageSrc.includes('const backend = useResource(() => callGet(getJson, `${API}/qq-backend`)'), '页面读取 /qq-backend 作为后端判断来源');
  ok(pageSrc.includes('const legacyEnabled = backendMode.known && !backendMode.externalActive;'), '仅已知且非外部后端时启用旧版资源');
  const hookLines = pageSrc.split('\n').filter((line) => line.includes('useResource(') && line.includes('POLL_MS') && !line.includes('qq-backend'));
  eq(hookLines.length, 4, '四个现有 SnowLuma 轮询 hook 都在');
  ok(hookLines.every((line) => line.includes('enabled: legacyEnabled')), '四个 SnowLuma 轮询 hook 全部受 legacyEnabled 门控（包括首次加载）');
  ok(
    /<BackendPanel[\s\S]*?snapshot=\{backendData\}[\s\S]*?onSnapshot=\{backend\.replace\}[\s\S]*?llbotHost=\{llbotHost\}[\s\S]*?llbotHostError=\{llbotHostError\}[\s\S]*?onRefreshLlbotHost=\{refreshLlbotHost\}[\s\S]*?\/>/.test(pageSrc),
    '后端区位于页面顶部，把保存结果写回快照，并把内置 LLBot 状态/错误/刷新回调接入 BackendPanel',
  );
  ok(pageSrc.includes('LLBOT_HOST_POLL_INTERVAL_MS') && pageSrc.includes("document.visibilityState === 'hidden'"), '内置 LLBot 状态每 5s 轮询，页面隐藏时跳过');
  ok(pageSrc.includes('<SnowLumaMode snapshot={backendData} mode={backendMode}>'), '原有 SnowLuma 管理 UI 被 SnowLumaMode 分支包裹');
  ok(pageSrc.includes('{!backendMode.externalActive ? (') && pageSrc.includes('{backendMode.externalActive ? ('), '外部后端隐藏旧版顶栏主按钮并展示外部页脚');
  ok(pageSrc.includes("title: '读取 SnowLuma 状态失败'") && pageSrc.includes('{statusError ? <ErrorBlock error={statusError}'), '旧版状态错误只在 legacy 分支渲染');
  ok(pageSrc.includes('legacyEnabled && svc.error && !hostData') && pageSrc.includes('legacyEnabled && dash.error && !dash.data'), '旧版服务/QQ 状态错误受 legacyEnabled 门控');
  ok(pageSrc.includes('aria-label="QQ 桥接分区"') && pageSrc.includes('renderPanel()'), '原有八个子页签与面板渲染保留');
  ok(pageSrc.includes('data-qqbr-root="1"') && pageSrc.includes('data-qqbr-external-footer="1"'), '页面锚点保留并新增外部后端页脚');
  ok(widgetsSrc.includes('seqRef.current += 1;') && widgetsSrc.includes('retryLabel = \'重试\''), 'useResource 支持作废旧轮询；ErrorBlock 保留重试按钮');
  ok(backendSrc.includes("if (busyRef.current) return false;") && backendSrc.includes("if (!begin('test')) return;") && backendSrc.includes("if (!begin('save')) return;"), '容器层同步防重复提交（测试/保存）');
  ok(backendSrc.includes('if (!id || !begin(`switch:${id}`)) return;'), '容器层同步防重复切换');
  ok(backendSrc.includes('onRetry={onTest}') && backendSrc.includes('onRetry={onSave}') && backendSrc.includes('onRetry={onRefresh}') && backendSrc.includes('onRetry={onRetrySwitch}'), '测试/保存/刷新/切换错误都绑定重试');
  ok(!/console\.(log|warn|error)\(/.test(backendSrc) && !/console\.(log|warn|error)\(/.test(modelSrc), '新增后端 UI/模型不靠 console 输出错误');
  ok(!/\/qq-backend\/(start|stop|restart|install|download)/.test(modelSrc + backendSrc), '没有自动下载或启动 LLBot 的接口调用');
  ok(modelSrc.includes('`${api}/desktop/llbot/status`') && modelSrc.includes('`${api}/desktop/llbot/${action}`'), '内置底座通过宿主 /desktop/llbot/status 与 /desktop/llbot/{start|stop|restart} 接口控制');
  ok(!/desktop\/llbot\/logs/.test(backendSrc), '内置底座面板不直接拉取日志');
  ok(backendSrc.includes('if (llbotBusyRef.current) return;') && backendSrc.includes('llbotHostAction(action)'), '容器层对内置底座动作有同步 busy 锁并调用宿主动作 API');
  ok(backendSrc.includes('onRetry={b.onRefresh}') && backendSrc.includes('onRetry={b.onStart}') && backendSrc.includes('onRetry={b.onRetryAction}'), '内置底座读取失败/状态失败/动作失败都绑定重试');
  ok(modelSrc.includes('export function safeLlbotWebuiUrl') && backendSrc.includes('openLlbotWebui(projected.webuiUrl)'), '打开 WebUI 复用仅允许 http://127.0.0.1 的白名单');
  ok(!/auth\.luckylillia\.com[^\n]*fetch|fetch[^\n]*auth\.luckylillia/.test(modelSrc + backendSrc), '不在客户端直接访问 Auth Token 站点');
  ok(backendSrc.includes('aria-live="polite"') && backendSrc.includes('role="alert"') && backendSrc.includes('aria-busy={anyBusy}'), '向导有无障碍状态、错误与忙碌标记');
  ok(css.includes('.sc-qqbr-backend-choice') && css.includes('.sc-qqbr-backend-form') && css.includes('grid-template-columns: repeat(2, minmax(0, 1fr))'), '后端与向导样式已纳入构建用 index.html');
  ok(css.includes('.sc-qqbr-legacy') && css.includes('.sc-qqbr-tab-disabled'), '外部后端横幅与禁用子页签样式存在');
  const cssStart = css.indexOf('.sc-qqbr-backend {');
  const mediaStart = css.indexOf('@media (max-width: 860px)', cssStart);
  ok(cssStart > 0 && mediaStart > cssStart, '后端样式位于现有响应式媒体查询之前');
  const mediaTail = css.slice(mediaStart, mediaStart + 2600);
  ok(mediaTail.includes('.sc-qqbr-backend-choices') && mediaTail.includes('grid-template-columns: 1fr'), '窄屏断点将后端选择与表单改为单列');

  const pageHtml = render(h(UI.QqBridgePage));
  ok(pageHtml.includes('data-qqbridge-page="1"') && pageHtml.includes('data-qqbr-backend="1"') && pageHtml.includes('data-qqbr-llbot-wizard="1"'), '整页 SSR 包含现有页面锚点、顶部后端区与 LLBot 向导');
  ok((pageHtml.match(/data-band=/g) || []).length === 4, '整页 SSR 在未读取快照时仍保留四段状态带（旧测试锚点）');
  ok(pageHtml.includes('data-qqbr-tabs') || pageHtml.includes('role="tablist"'), '整页 SSR 保留原有子页签导航');
}

// ─────────────────────────────────────────────────────────────────────────────
section('纯逻辑：内置 LLBot 宿主状态投影、WebUI 白名单与宿主动作契约（mock fetch）');
{
  const unknown = BM.projectLlbotHost(undefined);
  eq(
    [unknown.known, unknown.state, unknown.stateLabel, unknown.stateTone, unknown.builtinActive, unknown.canStart, unknown.canStop, unknown.canRestart, unknown.pluginsReady, unknown.error],
    [false, 'unknown', '读取中…', 'muted', false, false, false, false, false, null],
    '未读取到状态：不伪造运行中 / 可启动 / 插件就绪',
  );

  const running = BM.projectLlbotHost(builtinFixture());
  eq(
    [running.stateLabel, running.stateTone, running.running, running.owned, running.ownedKnown, running.pid, running.webuiUrl, running.pluginsReady, running.builtinActive, running.canStart, running.canStop, running.canRestart, running.startLabel],
    ['运行中', 'ok', true, true, true, '4321', 'http://127.0.0.1:3080/webui', true, true, false, true, true, '启动'],
    '运行中投影：徽标 / owned / PID / WebUI / 插件 / 按钮可用性正确',
  );
  eq(BM.projectLlbotHost({ ok: true, data: builtinFixture({ state: 'stopped', owned: false, pid: null }) }).stateLabel, '已停止', '支持 {ok:true,data} 信封解包');
  const noAvail = BM.projectLlbotHost({ ok: true, state: 'running', builtin: true });
  ok(noAvail.available === true && noAvail.builtinActive === true && noAvail.pluginsReady === false, '宿主缺 available 字段时按状态保守兜底（running → 可用）；缺 plugins 不伪造就绪');
  const unknownState = BM.projectLlbotHost({ ok: true, state: 'warming-up', available: false });
  ok(unknownState.stateLabel === '未知状态（warming-up）' && unknownState.stateTone === 'warn', '未知状态原样标出（「未知状态（…）」/ warn），不猜成运行中');

  const failed = BM.projectLlbotHost({
    ok: true,
    state: 'failed',
    available: false,
    code: 'LLBOT_PORT_IN_USE',
    error: 'WebUI 端口 3080 已被占用，内置 LLBot 启动失败。',
    hint: '关闭占用 3080 端口的程序后，点击「重试启动」。',
    owned: false,
    pid: null,
    plugins: { onebot11: false, ntProtocol: false },
  });
  eq(
    [failed.stateLabel, failed.stateTone, failed.error && failed.error.code, failed.error && failed.error.error, failed.error && failed.error.hint, failed.startLabel, failed.canStart, failed.canRestart, failed.builtinActive, failed.pluginsReady, failed.pluginsKnown],
    ['启动失败', 'bad', 'LLBOT_PORT_IN_USE', 'WebUI 端口 3080 已被占用，内置 LLBot 启动失败。', '关闭占用 3080 端口的程序后，点击「重试启动」。', '重试启动', true, false, false, false, true],
    'failed 投影：保留宿主 code / error / hint，启动按钮变「重试启动」，不算内置可用',
  );
  const noDetail = BM.projectLlbotHost({ ok: true, state: 'failed' });
  ok(
    noDetail.error && noDetail.error.code === 'LLBOT_BUILTIN_FAILED' && noDetail.error.error.length > 0 && noDetail.error.hint.length > 0,
    '宿主未给失败详情时仍生成非空兜底 code / error / hint',
  );
  const hostNotOk = BM.projectLlbotHost({ ok: false, code: 'LLBOT_START_FAILED', error: 'LLBot 进程提前退出（exitCode=1）。', hint: '查看日志后重试启动。' });
  eq(
    [hostNotOk.ok, hostNotOk.state, hostNotOk.stateLabel, hostNotOk.stateTone, hostNotOk.error, hostNotOk.canStart, hostNotOk.builtinActive],
    [false, 'failed', '读取状态失败', 'bad', null, false, false],
    '宿主 ok:false：标成读取状态失败且不误报可启动（错误由页面读取错误块展示）',
  );

  const missing = BM.projectLlbotHost(builtinFixture({ state: 'missing', available: false, builtin: true, owned: false, pid: null, plugins: {}, webuiUrl: '', code: '', error: '', hint: '' }));
  eq(
    [missing.stateLabel, missing.stateTone, missing.missing, missing.builtinActive, missing.startLabel, missing.error && missing.error.code, missing.error && missing.error.hint.length > 0],
    ['缺少底座文件', 'warn', true, false, '重试启动', 'LLBOT_BUILTIN_MISSING', true],
    'missing 投影：缺少底座文件 + 兜底错误 + 「重试启动」',
  );
  eq(BM.projectLlbotHost(builtinFixture({ state: 'not-installed', available: false })).stateLabel, '缺少底座文件', 'not-installed 也归为「缺少底座文件」');

  const goodUrl = 'http://127.0.0.1:3080/webui?tab=plugins';
  eq(BM.safeLlbotWebuiUrl(goodUrl), goodUrl, 'WebUI 白名单：允许 http://127.0.0.1 地址并保留 path / query');
  for (const bad of [
    'https://127.0.0.1:3080',
    'http://localhost:3080',
    'http://127.0.0.2:3080',
    'http://user:pw@127.0.0.1:3080',
    'http://127.0.0.1.evil.example:3080',
    'javascript:alert(1)',
    'file:///C:/LLBot/webui',
    '',
    null,
  ]) {
    eq(BM.safeLlbotWebuiUrl(bad), '', `WebUI 白名单拒绝不安全地址：${String(bad)}`);
  }

  const viaDesktop = [];
  const viaWin = [];
  let openResult = BM.openLlbotWebui(goodUrl, { win: { open: (...args) => viaWin.push(args) }, desktop: { openExternal: (url) => viaDesktop.push(url) } });
  eq(
    [openResult.ok, openResult.via, openResult.url, viaDesktop.length, viaDesktop[0], viaWin.length],
    [true, 'desktop.openExternal', goodUrl, 1, goodUrl, 0],
    '打开 WebUI：有桌面桥时优先 openExternal(url)，不调用 window.open',
  );
  openResult = BM.openLlbotWebui(goodUrl, { win: { open: (...args) => viaWin.push(args) }, desktop: null });
  eq(
    [openResult.ok, openResult.via, viaWin.length, viaWin[0][0], viaWin[0][1], viaWin[0][2]],
    [true, 'window.open', 1, goodUrl, '_blank', 'noopener,noreferrer'],
    '打开 WebUI：无桌面桥时退回 window.open(url, _blank, noopener,noreferrer)',
  );
  let openedUnsafe = false;
  openResult = BM.openLlbotWebui('https://example.com/webui', {
    win: { open: () => { openedUnsafe = true; } },
    desktop: { openExternal: () => { openedUnsafe = true; } },
  });
  eq([openResult.ok, openResult.code, openedUnsafe], [false, 'LLBOT_WEBUI_URL_UNSAFE', false], '非本机地址：不调用任何打开方式，返回结构化拒绝错误');
  openResult = BM.openLlbotWebui('', { win: { open: () => { openedUnsafe = true; } } });
  ok(openResult.ok === false && openResult.code === 'LLBOT_WEBUI_URL_UNSAFE' && openResult.hint.length > 0, '没有 WebUI 地址：返回 code / hint');
  openResult = BM.openLlbotWebui(goodUrl, {
    win: { open: () => { throw new Error('blocked'); } },
    desktop: { openExternal: () => { throw new Error('boom'); } },
  });
  eq([openResult.ok, openResult.code, openResult.url], [false, 'LLBOT_WEBUI_OPEN_FAILED', goodUrl], '两种打开方式都失败：返回结构化错误并保留可手动复制的地址');
  ok(openResult.hint.includes(goodUrl), '打开失败 hint 给出可手动复制的地址');
  openResult = BM.openLlbotWebui(goodUrl, { win: {}, desktop: null });
  eq([openResult.ok, openResult.code], [false, 'LLBOT_WEBUI_OPEN_FAILED'], '既无桌面桥也无 window.open：报错不静默');

  let hostFetches = 0;
  await withFetch(
    (call) => {
      hostFetches += 1;
      if (call.method === 'GET') return response({ ok: true, data: builtinFixture({ state: 'running' }) });
      if (call.url.endsWith('/start')) return response({ ok: true, ...builtinFixture({ state: 'starting', owned: true, pid: 5001 }) });
      if (call.url.endsWith('/stop')) return response({ ok: true, ...builtinFixture({ state: 'stopped', owned: false, pid: null }) });
      return response({ ok: true, ...builtinFixture({ state: 'restarting', owned: true, pid: 5002 }) });
    },
    async (calls) => {
      const raw = await BM.fetchLlbotHostStatus();
      eq([calls.length, calls[0].url, calls[0].method, calls[0].cache], [1, `${API}/desktop/llbot/status`, 'GET', 'no-store'], '读取状态：同源 GET /desktop/llbot/status 且 cache=no-store');
      eq(BM.projectLlbotHost(raw).stateLabel, '运行中', '状态响应交给 projectLlbotHost 得到「运行中」');
      const started = await BM.llbotHostAction('start');
      eq([calls[1].url, calls[1].method, calls[1].body], [`${API}/desktop/llbot/start`, 'POST', {}], '启动：POST /desktop/llbot/start（JSON 空对象）');
      eq(BM.projectLlbotHost(started).stateLabel, '启动中', '启动响应投影为「启动中」');
      const stopped = await BM.llbotHostAction('stop');
      eq([calls[2].url, calls[2].method, calls[2].body], [`${API}/desktop/llbot/stop`, 'POST', {}], '停止：POST /desktop/llbot/stop');
      eq(BM.projectLlbotHost(stopped).stateLabel, '已停止', '停止响应投影为「已停止」');
      const restarted = await BM.llbotHostAction('restart');
      eq([calls[3].url, calls[3].method, calls[3].body], [`${API}/desktop/llbot/restart`, 'POST', {}], '重启：POST /desktop/llbot/restart');
      eq(BM.projectLlbotHost(restarted).stateLabel, '重启中', '重启响应投影为「重启中」');
      const badAction = await captureReject(BM.llbotHostAction('delete'));
      eq([badAction.code, calls.length], ['LLBOT_HOST_INVALID_ACTION', 4], '非法动作在发请求前被拒绝（LLBOT_HOST_INVALID_ACTION）');
      eq(hostFetches, 4, '共发生 1 次 GET + 3 次 POST');
    },
  );

  await withFetch(
    () => response({ ok: false, code: 'LLBOT_START_FAILED', error: 'LLBot 进程提前退出（exitCode=1）。', hint: '查看日志后点击「重试启动」。' }),
    async (calls) => {
      const cause = await captureReject(BM.llbotHostAction('start'));
      eq(
        [cause.code, cause.detail, cause.hint, calls[0].url, calls[0].method],
        ['LLBOT_START_FAILED', 'LLBot 进程提前退出（exitCode=1）。', '查看日志后点击「重试启动」。', `${API}/desktop/llbot/start`, 'POST'],
        '动作返回 {ok:false,code,error,hint}：ApiError 完整保留 code / error / hint',
      );
      const viewError = M.describeError(cause, '启动内置 LLBot 失败，请重试');
      ok(
        viewError.code === 'LLBOT_START_FAILED' && viewError.error === 'LLBot 进程提前退出（exitCode=1）。' && viewError.hint === '查看日志后点击「重试启动」。' && viewError.title.length > 0,
        '经 describeError 后错误视图 code / error / hint 不丢，可直接交给 ErrorBlock 显示',
      );
    },
  );
  await withFetch(
    () => response({ ok: false, code: 'LLBOT_HOST_UNREACHABLE', error: '宿主未实现 /desktop/llbot/status', hint: '请升级 SurfCore 桌面版。' }, 404),
    async () => {
      const cause = await captureReject(BM.fetchLlbotHostStatus());
      eq([cause.code, cause.hint, cause.status], ['LLBOT_HOST_UNREACHABLE', '请升级 SurfCore 桌面版。', 404], '状态接口 HTTP 404 + {ok:false,…}：保留 code / hint / status');
    },
  );
  await withFetch(
    () => response('not-an-object'),
    async () => {
      const cause = await captureReject(BM.fetchLlbotHostStatus());
      eq([cause.code, typeof cause.hint], ['LLBOT_HOST_BAD_RESPONSE', 'string'], '状态响应不是对象：抛出 LLBOT_HOST_BAD_RESPONSE 并带 hint');
      ok(cause.hint.length > 0, '格式错误 hint 非空');
    },
  );
  await withFetch(
    () => {
      throw new Error('fetch failed');
    },
    async () => {
      const cause = await captureReject(BM.fetchLlbotHostStatus());
      eq(cause.code, 'client.network', '网络异常转为统一 client.network');
      ok(cause.hint.includes('SurfCore'), '网络异常 hint 可行动（检查 SurfCore 桌面宿主）');
    },
  );
}

// ─────────────────────────────────────────────────────────────────────────────
section('UI：内置 LLBot 底座状态徽标、按钮、失败提示、插件就绪与 WebUI 链接');
{
  const snap = makeSnapshot();
  const draft = BM.createLlbotDraft(snap.llbot);

  // 运行中：状态徽标、owned / PID / WebUI / 数据目录 / 插件 / 按钮可用性
  const html = view(snap, draft, { builtin: builtinProp(builtinFixture()) });
  const panel = builtinPanelOf(html);
  ok(panel.length > 0 && html.includes('data-qqbr-llbot-builtin="1"'), '页面渲染「内置 LLBot 底座」面板');
  ok(html.indexOf('data-qqbr-llbot-builtin="1"') < html.indexOf('sc-qqbr-backend-choices'), '内置底座面板位于后端选项之前（页面靠前、重要位置）');
  const rootTag = tagAt(panel, 'data-qqbr-llbot-builtin="1"');
  ok(
    rootTag.startsWith('<section') && hasAttr(rootTag, 'data-qqbr-llbot-state', 'running') && rootTag.includes('aria-labelledby="qqbr-builtin-llbot-title"') && rootTag.includes('aria-busy="false"'),
    '底座 section 带状态锚点、标题关联与空闲 aria-busy=false',
  );
  const runningText = textOf(panel);
  ok(runningText.includes('内置底座 v9.0.13') && runningText.includes('运行中'), '状态徽标显示「内置底座 v9.0.13」与「运行中」');
  ok(hasAttr(tagAt(panel, 'data-qqbr-llbot-owned="true"'), 'data-qqbr-llbot-owned', 'true') && runningText.includes('owned：是（由 SurfCore 启动并管理）'), '显示 owned=true 及归属说明');
  ok(panel.includes('data-qqbr-llbot-pid="4321"') && panel.includes('>4321</div>'), '显示宿主返回的 PID');
  ok(panel.includes('data-qqbr-llbot-datadir="1"') && runningText.includes('C:/Users/demo/AppData/Roaming/SurfCore/llbot'), '显示数据目录 dataDir');
  const linkTag = tagAt(panel, 'data-qqbr-llbot-webui-link="1"');
  ok(
    linkTag.startsWith('<a') && hasAttr(linkTag, 'href', 'http://127.0.0.1:3080/webui') && hasAttr(linkTag, 'target', '_blank') && hasAttr(linkTag, 'rel', 'noopener noreferrer'),
    'WebUI 链接指向宿主返回的 http://127.0.0.1 地址，新窗口 noopener 打开',
  );
  ok(
    /OneBot11 插件：\s*<span class="sc-badge ok">已就绪<\/span>/.test(panel) && /NT 协议插件：\s*<span class="sc-badge ok">已就绪<\/span>/.test(panel),
    'OneBot11 / NT 协议插件就绪状态可见',
  );
  ok(panel.includes('data-qqbr-llbot-plugin-hint="ready"') && runningText.includes('OneBot11 与 NT 协议插件均已就绪'), '插件均就绪：显示「插件已就绪」引导');
  ok(runningText.includes('请先登录官方 QQ 客户端') && runningText.includes('Auth Token 需与插件配置一致'), '就绪提示如实说明 QQ 登录在官方客户端完成，并提示 Auth Token 对齐');
  ok(!runningText.includes('扫码登录') && !html.includes('扫码登录'), '不编造「扫码登录」按钮或入口');

  const runningButtons = buttonTextsOf(panel);
  for (const label of ['启动', '停止', '重启', '打开 WebUI', '刷新状态']) ok(runningButtons.includes(label), `内置底座存在操作按钮：${label}`);
  ok(isDisabled(tagAt(panel, 'data-qqbr-llbot-start="1"')), '运行中：启动按钮禁用');
  ok(!isDisabled(tagAt(panel, 'data-qqbr-llbot-stop="1"')) && !isDisabled(tagAt(panel, 'data-qqbr-llbot-restart="1"')), '运行中：停止 / 重启按钮可点');
  ok(!isDisabled(tagAt(panel, 'data-qqbr-llbot-open-webui="1"')) && !isDisabled(tagAt(panel, 'data-qqbr-llbot-refresh="1"')), '有安全 WebUI 地址时「打开 WebUI」可点；「刷新状态」可点');
  ok(plain(buttonBlockAt(panel, 'data-qqbr-llbot-start="1"')) === '启动' && tagAt(panel, 'data-qqbr-llbot-start="1"').includes('aria-busy="false"'), '空闲时启动按钮文案「启动」且 aria-busy=false');

  // 已停止 + 插件未就绪
  const stoppedPanel = builtinPanelOf(view(snap, draft, { builtin: builtinProp(builtinFixture({ state: 'stopped', owned: false, pid: null, webuiUrl: '', plugins: { onebot11: false, ntProtocol: false } })) }));
  ok(tagAt(stoppedPanel, 'data-qqbr-llbot-builtin="1"').includes('data-qqbr-llbot-state="stopped"') && textOf(stoppedPanel).includes('已停止'), '已停止：状态徽标为「已停止」');
  ok(
    !isDisabled(tagAt(stoppedPanel, 'data-qqbr-llbot-start="1"')) && isDisabled(tagAt(stoppedPanel, 'data-qqbr-llbot-stop="1"')) && isDisabled(tagAt(stoppedPanel, 'data-qqbr-llbot-restart="1"')),
    '已停止：仅启动可点，停止 / 重启禁用',
  );
  const stoppedText = textOf(stoppedPanel);
  ok(stoppedText.includes('owned：否（非本程序启动）') && stoppedPanel.includes('data-qqbr-llbot-pid="—"'), '已停止且未托管 / 无 PID：如实显示 owned 否与 PID —');
  ok(
    stoppedPanel.includes('data-qqbr-llbot-plugin-hint="not-ready"') && stoppedText.includes('OneBot11 插件、NT 协议插件尚未就绪') && stoppedText.includes('点击「打开 WebUI」→ 进入插件市场安装/启用并完成配置'),
    '插件未就绪：明确列出未就绪插件，并给出「打开 WebUI → 插件市场安装/启用并配置」的可行动提示',
  );
  ok(stoppedText.includes('QQ 登录须在官方 QQ 客户端完成') && stoppedText.includes('Auth Token'), '插件未就绪提示如实说明官方 QQ 客户端登录与 Auth Token');
  ok(isDisabled(tagAt(stoppedPanel, 'data-qqbr-llbot-open-webui="1"')), '没有安全 WebUI 地址时「打开 WebUI」禁用');

  // busy 锁：进行中按钮文案、aria-busy、全部动作被锁
  const busyCases = [
    { busy: 'start', marker: 'data-qqbr-llbot-start="1"', text: '启动中…' },
    { busy: 'stop', marker: 'data-qqbr-llbot-stop="1"', text: '停止中…' },
    { busy: 'restart', marker: 'data-qqbr-llbot-restart="1"', text: '重启中…' },
    { busy: 'refresh', marker: 'data-qqbr-llbot-refresh="1"', text: '刷新中…' },
  ];
  for (const c of busyCases) {
    const busyHtml = view(snap, draft, { builtin: builtinProp(builtinFixture(), { busy: c.busy }) });
    ok(plain(buttonBlockAt(busyHtml, c.marker)) === c.text && tagAt(busyHtml, c.marker).includes('aria-busy="true"'), `内置底座 ${c.busy} 进行中：按钮显示「${c.text}」且 aria-busy=true`);
    for (const other of busyCases) ok(isDisabled(tagAt(busyHtml, other.marker)), `内置底座 ${c.busy} 进行中：busy 锁禁用 ${other.busy} 按钮`);
    ok(tagAt(busyHtml, 'data-qqbr-llbot-builtin="1"').includes('aria-busy="true"'), `内置底座 ${c.busy} 进行中：面板 aria-busy=true`);
  }

  // 启动失败（status ok:true, state:'failed'）：错误必须可见 + 重试启动
  const failHost = builtinFixture({
    state: 'failed',
    available: false,
    owned: false,
    pid: null,
    webuiUrl: '',
    code: 'LLBOT_PORT_IN_USE',
    error: 'WebUI 端口 3080 已被占用，内置 LLBot 启动失败。',
    hint: '关闭占用 3080 端口的程序后，点击「重试启动」。',
    plugins: { onebot11: false, ntProtocol: false },
  });
  const failPanel = builtinPanelOf(view(snap, draft, { builtin: builtinProp(failHost) }));
  const failText = textOf(failPanel);
  ok(tagAt(failPanel, 'data-qqbr-llbot-builtin="1"').includes('data-qqbr-llbot-state="failed"') && failText.includes('启动失败'), '启动失败：状态徽标为「启动失败」');
  ok(failPanel.includes('data-qqbr-llbot-state-error="1"') && failPanel.includes('data-error-code="LLBOT_PORT_IN_USE"'), '启动失败：错误块挂在状态错误锚点，展示机器码');
  ok(failText.includes('WebUI 端口 3080 已被占用，内置 LLBot 启动失败。') && failText.includes('提示：关闭占用 3080 端口的程序后，点击「重试启动」。'), '启动失败：error 与 hint 都可见（不吞）');
  ok(plain(buttonBlockAt(failPanel, 'data-qqbr-llbot-start="1"')) === '重试启动' && !isDisabled(tagAt(failPanel, 'data-qqbr-llbot-start="1"')), '启动失败：启动按钮变为可点的「重试启动」');
  ok(buttonTextsOf(failPanel).includes('重试启动') && isDisabled(tagAt(failPanel, 'data-qqbr-llbot-stop="1"')) && isDisabled(tagAt(failPanel, 'data-qqbr-llbot-restart="1"')), '启动失败：错误块提供「重试启动」，停止 / 重启禁用');

  // 宿主没给失败详情：兜底错误仍可见
  const noDetailPanel = builtinPanelOf(view(snap, draft, { builtin: builtinProp({ ok: true, state: 'failed' }) }));
  ok(
    noDetailPanel.includes('data-error-code="LLBOT_BUILTIN_FAILED"') && noDetailPanel.includes('内置 LLBot 启动失败（宿主未返回错误详情）。') && textOf(noDetailPanel).includes('提示：') && plain(buttonBlockAt(noDetailPanel, 'data-qqbr-llbot-start="1"')) === '重试启动',
    '宿主未给失败详情：兜底 code / error / hint 与「重试启动」仍可见',
  );

  // 缺少底座文件
  const missHost = builtinFixture({
    state: 'missing',
    available: false,
    owned: false,
    pid: null,
    webuiUrl: '',
    plugins: {},
    code: 'LLBOT_BASE_MISSING',
    error: '缺少内置 LLBot 底座文件：desktop/llbot/dist。',
    hint: '请重新安装或修复 SurfCore 桌面版。',
  });
  const missPanel = builtinPanelOf(view(snap, draft, { builtin: builtinProp(missHost) }));
  const missText = textOf(missPanel);
  ok(missPanel.includes('data-qqbr-llbot-state="missing"') && missText.includes('缺少底座文件'), '缺少底座文件：状态徽标为「缺少底座文件」');
  ok(missPanel.includes('data-error-code="LLBOT_BASE_MISSING"') && missText.includes('缺少内置 LLBot 底座文件：desktop/llbot/dist。') && missText.includes('提示：请重新安装或修复 SurfCore 桌面版。'), '缺少底座文件：code / error / hint 可见');
  ok(plain(buttonBlockAt(missPanel, 'data-qqbr-llbot-start="1"')) === '重试启动' && !isDisabled(tagAt(missPanel, 'data-qqbr-llbot-start="1"')), '缺少底座文件：「重试启动」可点');
  ok(missPanel.includes('data-qqbr-llbot-plugin-hint="unknown"') && missText.includes('宿主未返回') && missText.includes('插件市场'), '插件状态未知：明确提示宿主未返回，并引导去 WebUI 插件市场确认');

  // 读取状态失败：读取错误块 + 重试读取状态
  const readErr = M.describeError(
    { code: 'LLBOT_HOST_UNAVAILABLE', error: '无法连接 SurfCore 接口：fetch failed', hint: '确认 SurfCore 桌面宿主正在运行，然后点击「刷新」重试。' },
    '读取内置 LLBot 状态失败',
  );
  const readErrHtml = view(snap, draft, { builtin: builtinProp(null, { error: readErr }) });
  const readErrPanel = builtinPanelOf(readErrHtml);
  const readErrText = textOf(readErrPanel);
  ok(readErrPanel.includes('data-qqbr-llbot-read-error="1"') && readErrPanel.includes('data-error-code="LLBOT_HOST_UNAVAILABLE"'), '读取状态失败：错误块挂载并展示机器码');
  ok(readErrText.includes('读取内置 LLBot 状态失败') && readErrText.includes('无法连接 SurfCore 接口：fetch failed') && readErrText.includes('提示：确认 SurfCore 桌面宿主正在运行，然后点击「刷新」重试。'), '读取状态失败：标题 / error / hint 都可见（不吞）');
  ok(readErrText.includes('状态读取失败') && buttonTextsOf(readErrPanel).includes('重试读取状态'), '读取状态失败：徽标为「状态读取失败」并提供「重试读取状态」');
  ok(isDisabled(tagAt(readErrPanel, 'data-qqbr-llbot-start="1"')) && !isDisabled(tagAt(readErrPanel, 'data-qqbr-llbot-refresh="1"')), '读取状态失败：启动禁用（状态未知），刷新可重试');

  // 动作失败（含重试）与成功反馈
  const actionErr = M.describeError(
    { code: 'LLBOT_STOP_TIMEOUT', error: '停止内置 LLBot 超时（10 秒）。', hint: '稍等几秒后点击「刷新状态」；若仍在运行可再次点击「停止」。' },
    '停止内置 LLBot 失败，请重试',
  );
  const actionErrPanel = builtinPanelOf(view(snap, draft, { builtin: builtinProp(builtinFixture(), { actionError: { ...actionErr, action: 'stop' } }) }));
  const actionErrText = textOf(actionErrPanel);
  ok(actionErrPanel.includes('data-qqbr-llbot-action-error="1"') && actionErrPanel.includes('data-error-code="LLBOT_STOP_TIMEOUT"'), '动作失败：错误块可见并展示机器码');
  ok(actionErrText.includes('停止内置 LLBot 超时（10 秒）。') && actionErrText.includes('提示：稍等几秒后点击「刷新状态」；若仍在运行可再次点击「停止」。'), '动作失败：code / error / hint 可见');
  ok(buttonTextsOf(actionErrPanel).includes('重试'), '动作失败：ErrorBlock 提供「重试」按钮');
  const fbPanel = builtinPanelOf(view(snap, draft, { builtin: builtinProp(builtinFixture(), { feedback: { kind: 'success', text: '已请求启动内置 LLBot；上方状态将自动刷新。' } }) }));
  const fbTag = tagAt(fbPanel, 'data-qqbr-llbot-feedback="success"');
  ok(fbTag.includes('role="status"') && fbTag.includes('aria-live="polite"') && textOf(fbPanel).includes('已请求启动内置 LLBot；上方状态将自动刷新。'), '动作成功反馈：aria-live 状态区显示已请求动作');

  // 不安全 WebUI 地址：拒绝渲染链接、禁用打开、给出可见原因
  for (const bad of ['https://127.0.0.1:3080', 'http://localhost:3080', 'http://127.0.0.2:3080', 'http://user:pw@127.0.0.1:3080', 'javascript:alert(1)']) {
    const badPanel = builtinPanelOf(view(snap, draft, { builtin: builtinProp(builtinFixture({ state: 'running', webuiUrl: bad })) }));
    const badText = textOf(badPanel);
    ok(!badPanel.includes('data-qqbr-llbot-webui-link="1"') && !badPanel.includes(`href="${bad}"`), `拒绝把不安全地址渲染为 WebUI 链接：${bad}`);
    ok(badPanel.includes('data-qqbr-llbot-webui-unsafe="1"') && badText.includes('已拒绝显示 WebUI 链接（仅允许 http://127.0.0.1…）') && badText.includes(bad), `不安全 WebUI 地址显示拒绝原因：${bad}`);
    ok(isDisabled(tagAt(badPanel, 'data-qqbr-llbot-open-webui="1"')), `不安全 WebUI 地址禁用「打开 WebUI」：${bad}`);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
section('UI：内置底座可用时文案改为内置 LLBot；不可用时回到外部连接说明');
{
  const snap = makeSnapshot();
  const draft = BM.createLlbotDraft(snap.llbot);
  const builtinAvailable = view(snap, draft, { builtin: builtinProp(builtinFixture({ state: 'stopped', available: true, owned: false, pid: null })) });
  ok(tagAt(builtinAvailable, 'data-qqbr-llbot-intro="builtin"').startsWith('<p'), '内置底座可用时：向导说明锚点切到 builtin');
  const introMatch = builtinAvailable.match(/<p[^>]*data-qqbr-llbot-intro="builtin"[^>]*>[\s\S]*?<\/p>/);
  const introText = textOf(introMatch ? introMatch[0] : '');
  ok(
    introText.includes('内置 LLBot（已内置，点击启动即可）') && introText.includes('点击「打开 WebUI」') && introText.includes('QQ 登录须在官方 QQ 客户端完成') && introText.includes('Auth Token'),
    '内置可用：向导说明明确「内置 LLBot（已内置，点击启动即可）」并给出插件 / 登录 / Auth Token 提示',
  );
  const llbotOptionMatch = builtinAvailable.match(/<article[^>]*data-backend-option="llbot"[\s\S]*?<\/article>/);
  const llbotOptionText = textOf(llbotOptionMatch ? llbotOptionMatch[0] : '');
  ok(
    llbotOptionText.includes('内置 LLBot（已内置，点击启动即可）') && llbotOptionText.includes('内置 · v9.0.13 · 无需外部安装'),
    '内置可用：LLBot 后端选项说明改为「内置 LLBot（已内置，点击启动即可）」，短注标 v9.0.13',
  );
  ok(!llbotOptionText.includes('需自行安装') && !llbotOptionText.includes('需自行安装并启用 OneBot 11 插件'), '内置可用：LLBot 选项里不再出现「需自行安装 / 启用 OneBot 11 插件」的外部说明');
  const detailsTag = tagAt(builtinAvailable, 'data-qqbr-external-fields="folded"');
  ok(detailsTag.startsWith('<details') && !isOpenDetails(detailsTag), '内置可用：外部 LLBot / OneBot 连接参数 details 默认折叠');
  ok(
    builtinAvailable.includes('data-llbot-field="httpUrl"') && builtinAvailable.includes('data-llbot-field="accessToken"') && builtinAvailable.includes('data-qqbr-llbot-save-button="1"'),
    '内置可用：外部连接字段与保存按钮仍保留在折叠区（切到外部模式时可用）',
  );
  ok(!isDisabled(tagAt(builtinAvailable, 'data-backend-switch="external-onebot"')) && !isDisabled(tagAt(builtinAvailable, 'data-backend-switch="legacy-snowluma"')), '内置可用：仍可切换到 external-onebot / legacy-snowluma');
  ok(textOf(builtinAvailable).includes('外部 LLBot / 其他 OneBot 连接参数与自动发现（可选；使用内置 LLBot 时无需填写）'), '内置可用：折叠区摘要说明「使用内置 LLBot 时无需填写」');

  const unavailableHost = builtinFixture({
    state: 'missing',
    available: false,
    owned: false,
    pid: null,
    webuiUrl: '',
    plugins: {},
    code: 'LLBOT_BASE_MISSING',
    error: '缺少内置 LLBot 底座文件。',
    hint: '请重新安装或修复 SurfCore 桌面版。',
  });
  const unavailable = view(snap, draft, { builtin: builtinProp(unavailableHost) });
  ok(tagAt(unavailable, 'data-qqbr-llbot-intro="external"').startsWith('<p'), '内置不可用：向导说明锚点回到 external');
  const unavailableText = textOf(unavailable);
  ok(
    unavailableText.includes('未检测到可用的内置 LLBot 底座（上方状态：缺少底座文件）') && unavailableText.includes('也可以继续使用外部 LLBot') && unavailableText.includes('需自行安装 LLBot 并启用 OneBot 11 插件') && unavailableText.includes('auth.luckylillia.com'),
    '内置不可用：向导回收外部 LLBot 说明（OneBot 11 / Auth Token），并显示当前内置状态',
  );
  const externalDetails = tagAt(unavailable, 'data-qqbr-external-fields="open"');
  ok(externalDetails.startsWith('<details') && isOpenDetails(externalDetails), '内置不可用：外部连接参数 details 默认展开');
  ok(isDisabled(tagAt(unavailable, 'data-qqbr-llbot-start="1"')) === false, '内置不可用（missing）：「重试启动」仍可点（失败可见）');

  const extSnap = makeSnapshot({ backend: 'external-onebot', runtime: { backendEffective: 'external-onebot' } });
  const extActiveHtml = view(extSnap, BM.createLlbotDraft(extSnap.llbot), { builtin: builtinProp(builtinFixture()) });
  ok(tagAt(extActiveHtml, 'data-qqbr-llbot-intro="builtin"').startsWith('<p') && tagAt(extActiveHtml, 'data-qqbr-external-fields="folded"').startsWith('<details'), '当前配置 external-onebot 且内置可用：仍展示内置引导并折叠外部字段');
  const switchBackHtml = buttonBlockAt(extActiveHtml, 'data-backend-switch="llbot"');
  ok(!isDisabled(tagAt(switchBackHtml, 'data-backend-switch="llbot"')) && textOf(switchBackHtml).includes('切换到 LLBot'), '当前配置 external-onebot 且内置可用：仍可一键切回 LLBot');
}

console.log(`\n✅ test-qqbridge-llbot-ui: ${passed} 项断言全部通过`);
process.exit(0);
