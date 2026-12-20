/**
 * 独立模式回归（standalone-audit P0-1 / P1-1 钉死）：
 *   1) POST /config 在「同一份 config.json」下不能自我覆盖——qq 新值不被旧 unified 快照冲掉；
 *      unified 的其它改动也必须同时落盘。
 *   2) GET /config 不回显任何秘密；POST 回传 ******** 时不把真密钥覆盖成掩码。
 *
 * 运行：node scripts/test-standalone-fixes.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-standalone-fix-'));
process.env.DSH_HOME = tmp;
process.env.SURFCORE_DATA_DIR = tmp;
process.env.SURFCORE_ROOT = tmp;
process.env.SURFCORE_SKIP_AUTOSTART = '1';
process.env.SURFCORE_DISABLE_MEMORY_TIMER = '1';
process.env.SURFCORE_DISABLE_CHARACTER_MIGRATION = '1';

const seedPath = path.resolve(import.meta.dirname, '..', 'config.example.json');
const seed = JSON.parse(fs.readFileSync(seedPath, 'utf8'));
const seeded = {
  ...seed,
  ownerQQ: '111111',
  admin: { qq: '111111', bili: { mid: '' } },
  dsh: { ...(seed.dsh ?? {}), authToken: 'tok-live' },
  snowluma: { ...(seed.snowluma ?? {}), accessToken: 'snow-live' },
  consoleToken: 'con-live',
  webSearch: { ...(seed.webSearch ?? {}), apiKey: 'ws-live' },
  agent: { ...(seed.agent ?? {}), enabled: true, apiKey: 'agent-live' },
};
fs.writeFileSync(path.join(tmp, 'config.json'), JSON.stringify(seeded, null, 2), 'utf8');

const { apply } = await import('../plugins/SurfCore-X/lib/index.js');

const routes = [];
const ctx = {
  webServer: { register(route) { routes.push(route); return () => {}; } },
  get(name) {
    if (name === 'connection') return { requestRejection: () => false };
    return null;
  },
  effect() { return () => {}; },
  settings: null,
  logger: { info() {}, warn() {}, error() {}, debug() {} },
};
await apply(ctx);

const prefixRoute = routes.find((r) => r.kind === 'prefix' && String(r.path).includes('/dsh-surfcore/api'));
if (!prefixRoute) throw new Error('没注册 /dsh-surfcore/api 前缀路由');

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
  if (body) process.nextTick(() => { req.emit('data', Buffer.from(JSON.stringify(body))); req.emit('end'); });
  await prefixRoute.handler(req, res);
  let json = null;
  try { json = JSON.parse(res.body); } catch { /* 非 JSON */ }
  return { status: res.statusCode, json, raw: res.body };
}

const failures = [];
const check = (name, ok, detail = '') => {
  if (ok) console.log('  ✓ ' + name);
  else { failures.push(name + (detail ? ': ' + detail : '')); console.log('  ✗ ' + name + (detail ? ' — ' + detail : '')); }
};

const API = prefixRoute.path; // e.g. /dsh-surfcore/api
const g1 = await call('GET', `${API}/config`);
check('GET /config 200', g1.status === 200, `status=${g1.status}`);
const raw1 = String(g1.raw);
for (const secret of ['tok-live', 'snow-live', 'con-live', 'ws-live', 'agent-live']) {
  check(`GET /config 不回显明文 ${secret}`, !raw1.includes(secret));
}
const view = g1.json ?? {};
check('GET /config 里 secret 已掩码', view.qq?.snowluma?.accessToken === '********' && view.unified?.agent?.apiKey === '********', JSON.stringify({
  snow: view.qq?.snowluma?.accessToken, agent: view.unified?.agent?.apiKey,
}));

// 模拟 UI 一次保存：qq 面板把 ownerQQ 改成 222222，而 unified 快照还带着旧的 ownerQQ=111111；
// 同时用 unified 改一个非 QQ 字段（agent.model）。
const body = {
  qq: { ...(view.qq ?? {}), ownerQQ: '222222' },
  unified: {
    ...(view.unified ?? {}),
    ownerQQ: '111111',
    agent: { ...(view.unified?.agent ?? {}), model: 'deepseek-reasoner', apiKey: '********' },
  },
  baseStamp: view.stamps,
};
const p1 = await call('POST', `${API}/config`, body);
check('POST /config 200', p1.status === 200, `status=${p1.status} body=${String(p1.raw).slice(0, 240)}`);
const onDisk = JSON.parse(fs.readFileSync(path.join(tmp, 'config.json'), 'utf8'));
check('qq 新值不被旧 unified 快照覆盖', onDisk.ownerQQ === '222222', `onDisk.ownerQQ=${onDisk.ownerQQ}`);
check('unified 其它改动已落盘', onDisk.agent?.model === 'deepseek-reasoner', `model=${onDisk.agent?.model}`);
check('秘密未被掩码覆盖', onDisk.agent?.apiKey === 'agent-live' && onDisk.dsh?.authToken === 'tok-live' && onDisk.consoleToken === 'con-live', JSON.stringify({
  apiKey: onDisk.agent?.apiKey, auth: onDisk.dsh?.authToken, console: onDisk.consoleToken,
}));
const respRaw = String(p1.raw);
for (const secret of ['tok-live', 'snow-live', 'con-live', 'ws-live', 'agent-live']) {
  check(`POST /config 响应不回显明文 ${secret}`, !respRaw.includes(secret));
}

try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* 忽略 */ }

if (failures.length) {
  console.error('\n❌ 独立模式配置回归失败（' + failures.length + ' 项）:\n  - ' + failures.join('\n  - '));
  process.exit(1);
}
console.log('\n✅ 独立模式配置回归通过');
process.exit(0);
