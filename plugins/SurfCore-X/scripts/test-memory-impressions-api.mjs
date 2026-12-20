/**
 * 一级记忆真实路由回归：并发读改写不丢条目，损坏文件不会被空文档覆盖。
 * 使用临时 DSH_HOME / SURFCORE_ROOT，不碰用户数据。
 */
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-impressions-root-'));
const tempDsh = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-impressions-dsh-'));
const tempState = path.join(tempDsh, 'surfcore');
fs.mkdirSync(path.join(tempRoot, 'src'), { recursive: true });
fs.mkdirSync(path.join(tempRoot, 'roles'), { recursive: true });
fs.mkdirSync(tempState, { recursive: true });
fs.writeFileSync(path.join(tempRoot, 'src', 'bridge.js'), '// fixture bridge placeholder\n');
fs.writeFileSync(path.join(tempRoot, 'roles', '角色.md'), '# 测试角色\n');
fs.writeFileSync(path.join(tempRoot, 'config.json'), JSON.stringify({
  ownerQQ: '10001',
  allow: { private: ['10001'], groups: [] },
  modules: { enabled: { 'qq-extra': false } },
}));
fs.writeFileSync(path.join(tempState, 'config.json'), JSON.stringify({
  version: 1,
  memoryCard: { enabled: true, notifyOwner: false },
  modules: { enabled: { bili: false, memory: false, voice: false, 'qq-extra': false } },
}));
for (const id of ['BILI', 'MEMORY', 'VOICE', 'QQ_EXTRA']) process.env[`SURFCORE_MODULE_${id}_DISABLED`] = '1';

process.env.SURFCORE_ROOT = tempRoot;
process.env.DSH_HOME = tempDsh;
process.env.USERPROFILE = tempDsh;
process.env.SURFCORE_SKIP_AUTOSTART = '1';
process.env.SURFCORE_DISABLE_CHARACTER_MIGRATION = '1';
process.env.SURFCORE_DISABLE_MEMORY_TIMER = '1';

const { apply } = await import('../lib/index.js');
const { memoryCardPaths } = await import('../lib/memory-card.js');
const memoryPaths = memoryCardPaths();
const impressionsFile = memoryPaths.impressionsJson || path.join(memoryPaths.dir, 'memory-impressions.json');
fs.mkdirSync(path.dirname(impressionsFile), { recursive: true });
fs.writeFileSync(impressionsFile, JSON.stringify({ version: 1, entries: [
  { target: '已有记录', text: '保留这条', level: 'close' },
] }, null, 2));

const routes = [];
const ctx = {
  webServer: { register(route) { routes.push(route); return () => {}; } },
  get(name) { return name === 'connection' ? { requestRejection: () => false } : null; },
  effect() { return () => {}; },
  sessionController: { inspect: async () => ({ events: [] }), create: async () => ({}), prompt: async () => ({ accepted: true }) },
  settings: null,
};
apply(ctx);

function fakeRes() {
  return {
    statusCode: 200,
    body: '',
    writeHead(code) { this.statusCode = code; },
    end(body = '') { this.body += body; },
  };
}
function fakeReq(body) {
  const req = new EventEmitter();
  req.method = 'POST';
  req.url = '/dsh-surfcore/api/memory-impressions';
  req.headers = { host: '127.0.0.1:58750', 'content-type': 'application/json' };
  if (body !== undefined) process.nextTick(() => {
    req.emit('data', Buffer.from(JSON.stringify(body)));
    req.emit('end');
  });
  return req;
}
function start(rawBody) {
  const route = routes.find((item) => item.path === '/dsh-surfcore/api');
  const res = fakeRes();
  const req = fakeReq(undefined);
  const done = route.handler(req, res).then(() => ({ status: res.statusCode, data: JSON.parse(res.body || '{}') }));
  return {
    done,
    send() {
      req.emit('data', Buffer.from(typeof rawBody === 'string' ? rawBody : JSON.stringify(rawBody)));
      req.emit('end');
    },
  };
}

try {
  // 两个请求先同时进入并等待 body，再按序提交；锁内读最新文档后两条都必须保留。
  const first = start({ action: 'upsert', target: '并发甲', text: '甲的记录' });
  const second = start({ action: 'upsert', target: '并发乙', text: '乙的记录' });
  await new Promise((resolve) => setImmediate(resolve));
  first.send();
  second.send();
  const results = await Promise.all([first.done, second.done]);
  assert.deepEqual(results.map((result) => result.status), [200, 200]);
  const concurrentDoc = JSON.parse(fs.readFileSync(impressionsFile, 'utf8'));
  assert.deepEqual(
    concurrentDoc.entries.map((entry) => entry.target).sort(),
    ['已有记录', '并发乙', '并发甲'].sort(),
    '并发 upsert 不得覆盖前一个请求或原有条目',
  );

  // 损坏源文件必须给出可行动错误并原字节保留，不能假装空文档继续写。
  const malformedBytes = Buffer.from('{"entries":[broken');
  fs.writeFileSync(impressionsFile, malformedBytes);
  const invalid = start({ action: 'upsert', target: '新记录', text: '不能覆盖损坏文件' });
  await new Promise((resolve) => setImmediate(resolve));
  invalid.send();
  const invalidResult = await invalid.done;
  assert.equal(invalidResult.status, 500);
  assert.equal(invalidResult.data.ok, false);
  assert.equal(invalidResult.data.code, 'IMPRESSION_DOC_READ_FAILED');
  assert.ok(invalidResult.data.error);
  assert.ok(invalidResult.data.hint);
  assert.deepEqual(fs.readFileSync(impressionsFile), malformedBytes, '失败后原始 JSON 字节必须保留');

  // 手动同步也必须报告损坏文件；维护器不能将解析失败降级为空列表并覆盖原文件。
  const sync = start({ action: 'sync' });
  await new Promise((resolve) => setImmediate(resolve));
  sync.send();
  const syncResult = await sync.done;
  assert.equal(syncResult.status, 500);
  assert.equal(syncResult.data.ok, false);
  assert.equal(syncResult.data.code, 'IMPRESSION_DOC_INVALID', JSON.stringify(syncResult.data));
  assert.ok(syncResult.data.error);
  assert.ok(syncResult.data.hint);
  assert.deepEqual(fs.readFileSync(impressionsFile), malformedBytes, '同步失败后原始 JSON 字节必须保留');

  // 非 JSON 请求体应以 400 返回可读错误，不落入无结构的服务器异常。
  const invalidBody = start('{not-json');
  await new Promise((resolve) => setImmediate(resolve));
  invalidBody.send();
  const invalidBodyResult = await invalidBody.done;
  assert.equal(invalidBodyResult.status, 400);
  assert.equal(invalidBodyResult.data.ok, false);
  assert.equal(invalidBodyResult.data.code, 'IMPRESSION_REQUEST_INVALID');
  assert.ok(invalidBodyResult.data.error);
  assert.ok(invalidBodyResult.data.hint);
  assert.deepEqual(fs.readFileSync(impressionsFile), malformedBytes, '非法请求体不得改动一级记忆文件');

  console.log('memory impressions API tests OK');
} finally {
  try { fs.rmSync(tempRoot, { recursive: true, force: true }); } catch {}
  try { fs.rmSync(tempDsh, { recursive: true, force: true }); } catch {}
}
