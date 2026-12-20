// 桌面宿主 UI 状态接口自测（/dsh-surfcore/api/desktop/ui-state）：
//   node scripts/test-desktop-ui-state.mjs
// 不起整个宿主/插件（避免误启动桥接）：只把 server.mjs 导出的 createUiStateHandler 挂到一个临时 http 服务上，
// 文件落在 os.tmpdir() 的临时目录里，不碰仓库与用户数据。
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createUiStateHandler, UI_STATE_MAX_BYTES, UI_STATE_PATH } from '../desktop/host/server.mjs';

let passed = 0;
const failures = [];
async function check(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`✓ ${name}`);
  } catch (error) {
    failures.push({ name, error });
    console.log(`✗ ${name}\n    ${error && error.message ? error.message.split('\n')[0] : error}`);
  }
}

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-ui-state-test-'));
const servers = [];

/** 起一个临时服务：先 listen(0) 拿到随机端口，再按端口构造同源 Origin 白名单（与 startHost 的接线方式一致）。 */
async function startServer(file) {
  let handler = null;
  const server = http.createServer((req, res) => {
    if (!handler) {
      res.writeHead(503, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: false, code: 'test.not-ready', error: 'not ready', hint: 'retry' }));
      return;
    }
    void handler(req, res);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const port = server.address().port;
  handler = createUiStateHandler({
    file,
    origins: [`http://127.0.0.1:${port}`, `http://localhost:${port}`],
  });
  const entry = {
    server,
    port,
    origin: `http://127.0.0.1:${port}`,
    url: `http://127.0.0.1:${port}${UI_STATE_PATH}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
  servers.push(entry);
  return entry;
}

async function reqJson(url, { method = 'GET', headers = {}, body } = {}) {
  const res = await fetch(url, {
    method,
    headers,
    body,
    ...(body !== undefined ? {} : {}),
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { status: res.status, data };
}

function listDir(dir) {
  try {
    return fs.readdirSync(dir).sort();
  } catch {
    return [];
  }
}

/** 不带 content-length 的分块 POST（验证流式读取时的字节上限分支）。 */
function postChunkedOverLimit(port, origin) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const done = (fn, value) => {
      if (settled) return;
      settled = true;
      fn(value);
    };
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        path: UI_STATE_PATH,
        method: 'POST',
        headers: { 'content-type': 'application/json', origin, 'transfer-encoding': 'chunked' },
      },
      (res) => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', (c) => {
          text += c;
        });
        res.on('end', () => {
          let data = null;
          try {
            data = JSON.parse(text);
          } catch {
            data = null;
          }
          done(resolve, { status: res.statusCode, data });
        });
      },
    );
    req.on('error', (error) => {
      // 服务端提前回 413 关闭连接时客户端可能报错；有响应就已经在 response 回调里 resolve 了。
      if (!settled) done(reject, error);
    });
    const chunk = 'x'.repeat(64 * 1024);
    let sent = 0;
    const pump = () => {
      while (sent < 300 * 1024) {
        sent += chunk.length;
        if (!req.write(chunk)) {
          req.once('drain', pump);
          return;
        }
      }
      req.end();
    };
    setTimeout(() => done(reject, new Error('postChunkedOverLimit timeout')), 5000).unref?.();
    pump();
  });
}

async function main() {
  await check('接口路径常量正确', () => {
    assert.equal(UI_STATE_PATH, '/dsh-surfcore/api/desktop/ui-state');
    assert.equal(UI_STATE_MAX_BYTES, 256 * 1024);
  });

  // ── 主数据目录：正常读写 + 安全校验 ─────────────────────────────────────
  const dataDir = path.join(tmpRoot, 'data-main');
  const stateFile = path.join(dataDir, 'state', 'desktop-ui-state.json');
  const stateDir = path.dirname(stateFile);
  const A = await startServer(stateFile);
  const jsonHeaders = { 'content-type': 'application/json', origin: A.origin };

  await check('GET 无文件 → 200 {ok:true, state:null}，不报错也不创建文件', async () => {
    const { status, data } = await reqJson(A.url, { headers: { origin: A.origin } });
    assert.equal(status, 200);
    assert.deepEqual(data, { ok: true, state: null });
    assert.equal(fs.existsSync(stateFile), false);
    assert.equal(fs.existsSync(stateDir), false);
  });

  const savedState = {
    layout: {
      core: { x: 80, y: 160, w: 480, h: 400 },
      'qq-login': { x: 640, y: 0, w: 960, h: 240, hidden: true },
      'section:demo:a': { x: 1600, y: 240, w: 640, h: 320 },
    },
    savedAt: '2026-12-19T00:00:00.000Z',
  };

  await check('POST 合法状态 → 200 {ok:true}，原子写入 state/desktop-ui-state.json 且无残留临时文件', async () => {
    const { status, data } = await reqJson(A.url, {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify(savedState),
    });
    assert.equal(status, 200);
    assert.deepEqual(data, { ok: true });
    assert.equal(fs.readFileSync(stateFile, 'utf8'), JSON.stringify(savedState));
    assert.deepEqual(listDir(stateDir), ['desktop-ui-state.json']);
  });

  await check('GET 回读与保存内容完全一致（坐标/大小/hidden 不丢）', async () => {
    const { status, data } = await reqJson(A.url, { headers: { origin: A.origin } });
    assert.equal(status, 200);
    assert.deepEqual(data, { ok: true, state: savedState });
    assert.equal(data.state.layout.core.x, 80);
    assert.equal(data.state.layout['qq-login'].hidden, true);
  });

  await check('外观与布局并发写入独立顶层键，不会覆盖布局或未知字段', async () => {
    const file = path.join(tmpRoot, 'appearance', 'desktop-ui-state.json');
    const state = await startServer(file);
    const post = (body) => reqJson(state.url, { method: 'POST', headers: { 'content-type': 'application/json', origin: state.origin }, body: JSON.stringify(body) });
    const appearance = { version: 1, mode: 'dark', preset: 'acrylic', gridSize: 96, insetPercent: 20, sectionInsets: { 'section:demo:a': 30 } };
    assert.equal((await post({ extra: { keep: true } })).status, 200);
    const results = await Promise.all([post(savedState), post({ appearance, appearanceSavedAt: savedState.savedAt })]);
    assert.ok(results.every((r) => r.status === 200 && r.data.ok));
    const r = await reqJson(state.url);
    assert.deepEqual(r.data.state, { ...savedState, appearance, appearanceSavedAt: savedState.savedAt, extra: { keep: true } });
    await post({ appearance: { ...appearance, sectionInsets: {} } });
    assert.deepEqual((await reqJson(state.url)).data.state.appearance.sectionInsets, {}, '恢复默认时不能深合并旧的覆盖项');
    assert.deepEqual((await reqJson(state.url)).data.state.layout, savedState.layout);
  });

  await check('损坏文件阻止仅外观写入，带恢复提示且保留原始字节', async () => {
    const file = path.join(tmpRoot, 'appearance-corrupt.json');
    const original = '{"layout":{"core":{';
    fs.writeFileSync(file, original, 'utf8');
    const state = await startServer(file);
    const r = await reqJson(state.url, { method: 'POST', headers: { 'content-type': 'application/json', origin: state.origin }, body: '{"appearance":{"version":1}}' });
    assert.equal(r.status, 500);
    assert.equal(r.data.code, 'UI_STATE_CORRUPT');
    assert.ok(r.data.error && r.data.hint);
    assert.equal(fs.readFileSync(file, 'utf8'), original);
  });

  await check('跨源 Origin → 403 UI_STATE_ORIGIN（带 code/error/hint），文件不被改动', async () => {
    const before = fs.readFileSync(stateFile, 'utf8');
    const evil = { layout: { core: { x: 0, y: 0, w: 280, h: 140 } } };
    const { status, data } = await reqJson(A.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: 'http://127.0.0.1:1' },
      body: JSON.stringify(evil),
    });
    assert.equal(status, 403);
    assert.equal(data.ok, false);
    assert.equal(data.code, 'UI_STATE_ORIGIN');
    assert.ok(data.error && data.hint, 'error/hint 必须非空');
    assert.equal(fs.readFileSync(stateFile, 'utf8'), before);
  });

  await check('Sec-Fetch-Site: cross-site → 403 UI_STATE_CROSS_SITE；same-origin 放行', async () => {
    const bad = await reqJson(A.url, {
      headers: { origin: A.origin, 'sec-fetch-site': 'cross-site' },
    });
    assert.equal(bad.status, 403);
    assert.equal(bad.data.code, 'UI_STATE_CROSS_SITE');
    assert.ok(bad.data.error && bad.data.hint);
    const good = await reqJson(A.url, { headers: { origin: A.origin, 'sec-fetch-site': 'same-origin' } });
    assert.equal(good.status, 200);
    assert.equal(good.data.ok, true);
  });

  await check('POST Content-Type 非 JSON → 415 UI_STATE_CONTENT_TYPE', async () => {
    const { status, data } = await reqJson(A.url, {
      method: 'POST',
      headers: { 'content-type': 'text/plain', origin: A.origin },
      body: JSON.stringify({ layout: {} }),
    });
    assert.equal(status, 415);
    assert.equal(data.code, 'UI_STATE_CONTENT_TYPE');
    assert.ok(data.hint);
  });

  await check('POST 非法 JSON → 400 UI_STATE_BAD_JSON（带 hint）；非对象/数组/null → 400 UI_STATE_BAD_SHAPE', async () => {
    const h = { 'content-type': 'application/json', origin: A.origin };
    let r = await reqJson(A.url, { method: 'POST', headers: h, body: '{"layout": {bad' });
    assert.equal(r.status, 400);
    assert.equal(r.data.code, 'UI_STATE_BAD_JSON');
    assert.ok(r.data.error && r.data.hint);

    for (const body of ['[1,2]', 'null', '"str"', '123']) {
      r = await reqJson(A.url, { method: 'POST', headers: h, body });
      assert.equal(r.status, 400, `body=${body}`);
      assert.equal(r.data.code, 'UI_STATE_BAD_SHAPE', `body=${body}`);
      assert.ok(r.data.hint);
    }
    // 以上失败都没有改写已保存状态
    assert.deepEqual(JSON.parse(fs.readFileSync(stateFile, 'utf8')), savedState);
  });

  await check('POST 超过 256KB（带 Content-Length 的 JSON）→ 413 UI_STATE_TOO_LARGE，文件不被改动', async () => {
    const big = { layout: { core: { x: 0, y: 0, w: 280, h: 140 } }, pad: 'a'.repeat(UI_STATE_MAX_BYTES + 1024) };
    let outcome = null;
    try {
      outcome = await reqJson(A.url, { method: 'POST', headers: jsonHeaders, body: JSON.stringify(big) });
    } catch (error) {
      // 服务端在读完请求体前就回 413；个别 Node 版本 fetch 会在写大 body 时收到 EPIPE —— 用 http 模块再确认一次。
      outcome = null;
    }
    if (outcome) {
      assert.equal(outcome.status, 413);
      assert.equal(outcome.data.code, 'UI_STATE_TOO_LARGE');
      assert.ok(outcome.data.hint);
    }
    assert.equal(fs.readFileSync(stateFile, 'utf8'), JSON.stringify(savedState));
    if (!outcome) {
      // 退路：用 http.request 发（同样带 content-length）确认状态码
      const fallback = await new Promise((resolve, reject) => {
        const body = JSON.stringify(big);
        const r = http.request(
          { host: '127.0.0.1', port: A.port, path: UI_STATE_PATH, method: 'POST', headers: { ...jsonHeaders, 'content-length': Buffer.byteLength(body) } },
          (res) => {
            let text = '';
            res.setEncoding('utf8');
            res.on('data', (c) => (text += c));
            res.on('end', () => resolve({ status: res.statusCode, data: JSON.parse(text || 'null') }));
          },
        );
        r.on('error', () => {});
        r.end(body);
      });
      assert.equal(fallback.status, 413);
      assert.equal(fallback.data.code, 'UI_STATE_TOO_LARGE');
    }
  });

  await check('POST 分块流式超过 256KB（无 Content-Length）→ 413 UI_STATE_TOO_LARGE', async () => {
    const r = await postChunkedOverLimit(A.port, A.origin);
    assert.equal(r.status, 413);
    assert.equal(r.data && r.data.code, 'UI_STATE_TOO_LARGE');
    assert.ok(r.data && r.data.hint);
    assert.equal(fs.readFileSync(stateFile, 'utf8'), JSON.stringify(savedState));
  });

  await check('不支持的 HTTP 方法 → 405 UI_STATE_METHOD', async () => {
    const r = await reqJson(A.url, { method: 'DELETE', headers: { origin: A.origin } });
    assert.equal(r.status, 405);
    assert.equal(r.data.code, 'UI_STATE_METHOD');
    assert.ok(r.data.hint);
  });

  await check('并发 6 个 POST → 文件始终是某个完整合法状态（原子写，不出现半截 JSON），无残留 .tmp', async () => {
    const bodies = Array.from({ length: 6 }, (_, i) => ({
      layout: { core: { x: i * 80, y: 0, w: 480, h: 400 }, marker: { x: i, y: i, w: 280 + i, h: 140 + i } },
      savedAt: `2026-12-19T00:00:0${i}.000Z`,
    }));
    const results = await Promise.all(
      bodies.map((b) => reqJson(A.url, { method: 'POST', headers: jsonHeaders, body: JSON.stringify(b) })),
    );
    for (const r of results) {
      assert.equal(r.status, 200);
      assert.deepEqual(r.data, { ok: true });
    }
    const onDisk = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    assert.ok(
      bodies.some((b) => JSON.stringify(b) === JSON.stringify(onDisk)),
      '磁盘上必须是某一个完整请求体，不能是拼接/半截内容',
    );
    assert.deepEqual(listDir(stateDir), ['desktop-ui-state.json']);

    // 恢复成 savedState 供后续跨端口测试用
    const restore = await reqJson(A.url, { method: 'POST', headers: jsonHeaders, body: JSON.stringify(savedState) });
    assert.equal(restore.status, 200);
  });

  await check('GET 已损坏文件 → 500 UI_STATE_CORRUPT（不返回空 state 假装没保存过），且不覆盖原文件', async () => {
    const corrupt = '{"layout": {"core": {"x": 80,';
    fs.writeFileSync(stateFile, corrupt, 'utf8');
    const { status, data } = await reqJson(A.url, { headers: { origin: A.origin } });
    assert.equal(status, 500);
    assert.equal(data.ok, false);
    assert.equal(data.code, 'UI_STATE_CORRUPT');
    assert.ok(data.error && data.hint);
    assert.equal(fs.readFileSync(stateFile, 'utf8'), corrupt);
  });

  await check('GET 合法 JSON 但不是对象（数组）→ 500 UI_STATE_CORRUPT', async () => {
    fs.writeFileSync(stateFile, '[1,2,3]', 'utf8');
    const { status, data } = await reqJson(A.url, { headers: { origin: A.origin } });
    assert.equal(status, 500);
    assert.equal(data.code, 'UI_STATE_CORRUPT');
    assert.ok(data.hint);
    fs.writeFileSync(stateFile, JSON.stringify(savedState), 'utf8');
  });

  await check('写入失败（目标路径被目录占住）→ 500 UI_STATE_WRITE_FAILED，带 code/error/hint，清理临时文件', async () => {
    const failDir = path.join(tmpRoot, 'data-fail');
    const blockedFile = path.join(failDir, 'state', 'desktop-ui-state.json');
    fs.mkdirSync(blockedFile, { recursive: true }); // 让 rename(tmp → 目标) 失败：目标是个目录
    const F = await startServer(blockedFile);
    const { status, data } = await reqJson(F.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: F.origin },
      body: JSON.stringify({ layout: {} }),
    });
    assert.equal(status, 500);
    assert.equal(data.ok, false);
    assert.equal(data.code, 'UI_STATE_WRITE_FAILED');
    assert.ok(data.error && data.hint);
    assert.deepEqual(listDir(path.dirname(blockedFile)), ['desktop-ui-state.json'], '失败后不能残留 .tmp');
    assert.equal(fs.statSync(blockedFile).isDirectory(), true);

    // 同样的坏路径 GET → 500 UI_STATE_READ_FAILED（不静默当没保存过）
    const read = await reqJson(F.url, { headers: { origin: F.origin } });
    assert.equal(read.status, 500);
    assert.equal(read.data.code, 'UI_STATE_READ_FAILED');
    assert.ok(read.data.error && read.data.hint);
    await F.close();
  });

  // ── 换端口 / 重启模拟：同一个状态文件，新端口的新服务仍能读回上次保存的布局 ──
  await check('重启+换端口：关掉旧端口服务，新端口服务 GET 同一文件仍返回上次保存的布局', async () => {
    const oldPort = A.port;
    await A.close();
    let B = await startServer(stateFile);
    while (B.port === oldPort) B = await startServer(stateFile); // 极小概率 OS 复用刚释放的端口 → 再要一个
    assert.notEqual(B.port, oldPort, '测试需要两个不同端口来模拟随机端口重启');
    const { status, data } = await reqJson(B.url, { headers: { origin: B.origin } });
    assert.equal(status, 200);
    assert.deepEqual(data, { ok: true, state: savedState });
    // 旧 Origin（旧端口）对新服务无效：同源校验按实际端口来
    const stale = await reqJson(B.url, { method: 'POST', headers: { 'content-type': 'application/json', origin: A.origin }, body: JSON.stringify({ layout: {} }) });
    assert.equal(stale.status, 403);
    assert.equal(stale.data.code, 'UI_STATE_ORIGIN');
    await B.close();
  });

  console.log(`\n${failures.length === 0 ? '全部通过' : `${failures.length} 项失败`}：test-desktop-ui-state passed ${passed} checks`);
  if (failures.length) {
    for (const f of failures) console.error(`\n[${f.name}]\n${f.error && f.error.stack ? f.error.stack : f.error}`);
    process.exitCode = 1;
  }
}

try {
  await main();
} finally {
  await Promise.all(
    servers.map((s) => (s.server.listening ? s.close().catch(() => {}) : Promise.resolve())),
  );
  try {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
}
