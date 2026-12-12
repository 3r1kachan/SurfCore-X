/**
 * 装配冒烟：用 mock ctx 跑一遍 `apply()`，然后**真的走一遍路由分发**。
 *
 * 为什么必须有它（2026-12-12 事故）：
 *   `createBridgeControlService` 把 `scheduler`（内核里是 `let scheduler = null`）按值注入，
 *   并把 null 当「缺依赖」抛错 → apply 在 2377 行中断，**一条路由都没注册**，
 *   设置页面板全 404（用户看到「正在读取配置… / 读取 token 额度失败：HTTP 404」）。
 *   94 个审计脚本全绿，因为它们都不调 apply；唯一调 apply 的 `test-host-smoke.mjs` 依赖真实
 *   配置（断言管理员身份），在干净环境里本来就会红、也因此被排除在审计之外。
 *
 * 这个测试不读真实配置（DSH_HOME 指到临时目录）、不启停桥接、不发消息。
 * 运行：node plugins/SurfCore-X/scripts/test-apply-wiring.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';

const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-apply-'));
process.env.DSH_HOME = tmpHome;
process.env.SURFCORE_SKIP_AUTOSTART = '1';
process.env.SURFCORE_DISABLE_MEMORY_TIMER = '1';
process.env.SURFCORE_DISABLE_CHARACTER_MIGRATION = '1';

let apply;
try {
  ({ apply } = await import('../lib/index.js'));
} catch (e) {
  // 发布树不带 node_modules：缺三方包时这条测试没法跑，但要和别的测试一样明确「跳过 + 原因」，
  // 而不是伪装成通过，也不要变成噪音失败。
  if (e?.code === 'ERR_MODULE_NOT_FOUND') {
    console.log('⏭  跳过：当前树缺少 node_modules（' + String(e.message).split('\n')[0] + '）');
    process.exit(0);
  }
  throw e;
}

const routes = [];
const ctx = {
  webServer: { register(route) { routes.push(route); return () => {}; } },
  get(name) {
    if (name === 'connection') return { requestRejection: () => false };
    if (name === 'sessionController') return { inspect: async () => ({ events: [] }), prompt: async () => ({}) };
    return null;
  },
  effect(fn) { return () => {}; },
  sessionController: {
    inspect: async () => ({ events: [] }),
    create: async () => ({}),
    prompt: async () => ({ accepted: true }),
  },
  settings: null,
  logger: { info() {}, warn() {}, error() {}, debug() {} },
};

const failures = [];
const check = (name, ok, detail = '') => {
  if (ok) console.log('  ✓ ' + name);
  else { failures.push(name + (detail ? ': ' + detail : '')); console.log('  ✗ ' + name + (detail ? ' — ' + detail : '')); }
};

let threw = null;
try { await apply(ctx); } catch (e) { threw = e; }
check('apply 不抛错', !threw, threw ? `${threw.message}\n${String(threw.stack).split('\n').slice(0, 5).join('\n')}` : '');
check('注册了至少一条路由', routes.length >= 1, `注册数 ${routes.length}`);

// apply 用的是「前缀分发」：一个 /dsh-surfcore/api 处理器 + 若干 exact。
const prefixRoute = routes.find((r) => r.kind === 'prefix' && String(r.path).includes('/dsh-surfcore/api'));
check('注册了 /dsh-surfcore/api 前缀分发器', Boolean(prefixRoute), '路由表：' + routes.map((r) => String(r.path)).join(', '));

function makeRes() {
  return {
    statusCode: 200, headers: {}, body: '',
    writeHead(code, headers) { this.statusCode = code; this.headers = headers ?? {}; },
    end(chunk = '') { this.body += chunk; },
    setHeader(k, v) { this.headers[k] = v; },
  };
}

async function call(method, urlPath, body) {
  const req = new EventEmitter();
  req.method = method;
  req.url = urlPath;
  req.headers = { host: '127.0.0.1:58750', 'content-type': 'application/json' };
  const res = makeRes();
  const route = prefixRoute && urlPath.startsWith(prefixRoute.path)
    ? prefixRoute
    : routes.find((r) => r.kind === 'exact' && r.path === urlPath);
  if (!route) return { status: 0, json: null, raw: '没有路由' };
  if (body) process.nextTick(() => { req.emit('data', Buffer.from(JSON.stringify(body))); req.emit('end'); });
  await route.handler(req, res);
  let json = null;
  try { json = JSON.parse(res.body); } catch { /* 非 JSON */ }
  return { status: res.statusCode, json, raw: res.body };
}

if (prefixRoute) {
  // 这些 GET 必须 200：500 说明 handler 里抛了运行时错（`readAll is not defined` 就是这么暴露的），
  // 面板照样白屏，所以不能只断言「不是 404」。
  for (const p of ['/overview', '/config', '/token-budget', '/modules', '/characters', '/diagnostics']) {
    const r = await call('GET', prefixRoute.path + p);
    check(`GET ${p} 返回 200`, r.status === 200, `status=${r.status} body=${String(r.raw).slice(0, 160)}`);
    check(`GET ${p} 没有 ReferenceError`, !/is not defined/.test(String(r.raw)), String(r.raw).slice(0, 160));
  }
}

const health = routes.find((r) => r.kind === 'exact' && String(r.path).endsWith('/health'));
check('注册了 /dsh-surfcore/health', Boolean(health));

try { fs.rmSync(tmpHome, { recursive: true, force: true }); } catch { /* 忽略 */ }

if (failures.length) {
  console.error('\n❌ 装配冒烟失败（' + failures.length + ' 项）：\n  - ' + failures.join('\n  - '));
  process.exit(1);
}
console.log(`\n✅ 装配冒烟通过：apply 跑完、${routes.length} 条路由、核心接口都没 404`);
process.exit(0);
