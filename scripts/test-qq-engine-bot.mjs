// QQEngine 适配器自测：非 legacy 后端下把 QQEngine 的事件/动作接成 bot 子集。
// 纯 Node，无外网、无真实 QQ / SnowLuma。
import assert from 'node:assert/strict';
import { createEngineBotAdapter } from '../src/qq-runtime/engine-bot.js';

let passed = 0;
function check(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then(() => { passed += 1; console.log(`✓ ${name}`); })
    .catch((err) => { console.error(`✗ ${name}`); throw err; });
}

function fakeEngine() {
  const listeners = new Map();
  const calls = [];
  let started = 0;
  let stopped = 0;
  const state = { connected: false };
  const engine = {
    backend: 'mock',
    calls,
    on(event, fn) {
      let set = listeners.get(event);
      if (!set) { set = new Set(); listeners.set(event, set); }
      set.add(fn);
      return () => set.delete(fn);
    },
    emit(event, ...args) { for (const fn of [...(listeners.get(event) || [])]) fn(...args); },
    async start() { started += 1; state.connected = true; engine.emit('status', engine.status()); return engine.status(); },
    async stop() { stopped += 1; state.connected = false; engine.emit('status', engine.status()); return engine.status(); },
    status() { return { backend: 'mock', connected: state.connected, started: started > 0 }; },
    get started() { return started; },
    get stoppedCount() { return stopped; },
    async request(action, params, opts) {
      calls.push({ action, params, opts });
      if (action === 'fail_action') {
        const err = new Error('模拟失败');
        err.code = 'QQ_RUNTIME_REQUEST_FAILED';
        err.hint = '检查后端';
        err.extra = { retcode: 1404 };
        throw err;
      }
      if (action === 'get_login_info') return { user_id: 10001, nickname: '小鲸鱼' };
      return { ok: true, action, params };
    },
  };
  return engine;
}

await check('事件分发：private/group/notice/bot_status/onEvent 各归各的', () => {
  const engine = fakeEngine();
  const bot = createEngineBotAdapter({ engine, config: { qq: { wsUrl: 'ws://127.0.0.1:3001' } } });
  const got = { all: 0, priv: [], group: [], notify: [], status: [] };
  bot.onEvent(() => { got.all += 1; });
  bot.onPrivateMessage((e) => got.priv.push(e.user_id));
  bot.onGroupMessage((e) => got.group.push(e.group_id));
  bot.onNotice('notify', (e) => got.notify.push(e.notice_type));
  bot.onBotStatus((e) => got.status.push(e.sub_type));
  engine.emit('event', { post_type: 'message', message_type: 'private', user_id: 1 });
  engine.emit('event', { post_type: 'message', message_type: 'group', group_id: 2 });
  engine.emit('event', { post_type: 'notice', notice_type: 'notify', sub_type: 'poke' });
  engine.emit('event', { post_type: 'notice', notice_type: 'bot_status', sub_type: 'online' });
  assert.equal(got.all, 4);
  assert.deepEqual(got.priv, [1]);
  assert.deepEqual(got.group, [2]);
  assert.deepEqual(got.notify, ['notify']);
  assert.deepEqual(got.status, ['online']);
});

await check('open/close 边沿：connect 后触发 open，断开触发 close', async () => {
  const engine = fakeEngine();
  const bot = createEngineBotAdapter({ engine, config: {} });
  let opens = 0;
  let closes = 0;
  bot.on('open', () => { opens += 1; });
  bot.on('close', () => { closes += 1; });
  await bot.connect();
  assert.equal(opens, 1);
  assert.equal(closes, 0);
  engine.emit('status', { connected: false });
  assert.equal(closes, 1);
  engine.emit('status', { connected: true });
  assert.equal(opens, 2);
});

await check('request 返回 OneBot 信封；失败不抛异常且带 code/hint', async () => {
  const engine = fakeEngine();
  const bot = createEngineBotAdapter({ engine, config: {} });
  const ok = await bot.request('get_login_info', {});
  assert.equal(ok.status, 'ok');
  assert.equal(ok.retcode, 0);
  assert.equal(ok.data.nickname, '小鲸鱼');
  const bad = await bot.request('fail_action', {});
  assert.equal(bad.status, 'failed');
  assert.equal(bad.retcode, 1404);
  assert.equal(bad.wording, '模拟失败');
  assert.match(bad.code, /QQ/);
  assert.ok(bad.hint);
});

await check('raw 失败抛错；sendGroupMessage 把 MessageChain 归一成 segments', async () => {
  const engine = fakeEngine();
  const bot = createEngineBotAdapter({ engine, config: {} });
  await assert.rejects(() => bot.raw('fail_action', {}), /模拟失败/);
  const chain = { toSegments: () => [{ type: 'text', data: { text: '你好' } }] };
  await bot.sendGroupMessage(123, chain);
  const sent = engine.calls.find((c) => c.action === 'send_group_msg');
  assert.equal(sent.params.group_id, 123);
  assert.deepEqual(sent.params.message, [{ type: 'text', data: { text: '你好' } }]);
  await bot.getImage({ file: 'a.png' });
  assert.ok(engine.calls.some((c) => c.action === 'get_image' && c.params.file === 'a.png'));
  await bot.getLoginInfo();
  assert.ok(engine.calls.some((c) => c.action === 'get_login_info'));
});

await check('dispose 后不再分发事件', async () => {
  const engine = fakeEngine();
  const bot = createEngineBotAdapter({ engine, config: {} });
  let all = 0;
  bot.onEvent(() => { all += 1; });
  engine.emit('event', { post_type: 'meta_event', meta_event_type: 'heartbeat' });
  assert.equal(all, 1);
  bot.dispose();
  engine.emit('event', { post_type: 'meta_event', meta_event_type: 'heartbeat' });
  assert.equal(all, 1);
});

console.log(`\nQQEngine bot 适配器：${passed} 项通过`);
process.exit(0);
