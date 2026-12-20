/**
 * W1-05 测试夹具：一个最小的 native worker 假实现（只给 scripts/test-qq-native-worker.mjs 用）。
 *
 * 用途：宿主 supervisor 的失败路径（协议违规/握手失败/崩溃/忽略 shutdown/超大响应）很难靠
 * 真实 worker 稳定复现，需要固定行为的子进程。supervisor 只 spawn `[workerFile]`，所以模式
 * 通过环境变量 QQ_TEST_WORKER_MODE 选择（测试显式传 env；supervisor 只合并白名单外的显式键）。
 *
 * 模式（QQ_TEST_WORKER_MODE）：
 *   normal                正常握手、ping、backend.*、shutdown
 *   wrong-frame-version   握手回包 v=2（宿主应按协议违规拒绝并杀进程）
 *   oversize-handshake    握手回包塞 5000 字节（宿主 decoder 应报 frame-too-large）
 *   ignore-shutdown       不回应 worker.shutdown（宿主应走 kill() 兜底）
 *   crash-after-handshake 握手后 120ms exit(42)
 *   event-sanitize        60ms 发一条旧 generation 事件，120ms 发一条含敏感键的当前 generation 事件
 *   no-ping-reply         不回应 worker.ping（宿主应按请求 deadline 超时）
 *   oversize-ping-reply   ping 回包含 5000 字节 blob（宿主 decoder 应按协议违规拒绝）
 *
 * 只写 stdout 协议帧；不联网、不读任何凭据。
 */

import process from 'node:process';

const MODE = process.env.QQ_TEST_WORKER_MODE || 'normal';
const V = 1;
let handshaked = false;
let generation = null;
let buffer = '';

function writeRaw(text) {
  try { process.stdout.write(text); } catch { /* host gone */ }
}

function send(frame) {
  writeRaw(`${JSON.stringify(frame)}\n`);
}

function reply(frame, data) {
  send({ v: V, t: 'res', id: frame.id, gen: frame.gen, ok: true, data });
}

function fail(frame, code, error, hint) {
  send({ v: V, t: 'res', id: frame.id, gen: frame.gen, ok: false, code, error, hint });
}

function handle(frame) {
  if (frame.method === 'worker.handshake') {
    if (MODE === 'wrong-frame-version') {
      send({ v: 2, t: 'res', id: frame.id, gen: frame.gen, ok: true, data: { ipcVersion: 1 } });
      return;
    }
    if (MODE === 'oversize-handshake') {
      const big = 'x'.repeat(5000);
      writeRaw(`${JSON.stringify({ v: V, t: 'res', id: frame.id, gen: frame.gen, ok: true, data: { pad: big } })}\n`);
      return;
    }
    handshaked = true;
    generation = frame.gen;
    const body = {
      ipcVersion: 1, ready: true, worker: 'qq-native-worker', mode: 'mock-offline', pid: process.pid,
      protocolVersion: 'native-p0', backendVersion: '0.1.0-p0',
      supportedActions: ['get_status', 'get_version_info'], maxMessageBytes: 131072, handshakeAt: Date.now(),
    };
    if (MODE === 'crash-after-handshake') {
      reply(frame, body);
      setTimeout(() => process.exit(42), 120);
      return;
    }
    reply(frame, body);
    if (MODE === 'event-sanitize') {
      setTimeout(() => {
        send({ v: V, t: 'evt', gen: generation + 5, event: { type: 'status', payload: { sessionState: 'stale-gen' } } });
      }, 60);
      setTimeout(() => {
        send({
          v: V, t: 'evt', gen: generation,
          event: {
            type: 'status',
            payload: {
              sessionState: 'qr', token: 'fixture-fake-token', password: 'fixture-fake-password',
              nested: { apiKey: 'fixture-fake-key', safe: 'kept' }, big: 'z'.repeat(400),
            },
          },
        });
      }, 120);
    }
    return;
  }

  if (!handshaked) {
    fail(frame, 'QQ_NATIVE_IPC_PROTOCOL_VIOLATION', '尚未完成握手', '请先发送 worker.handshake。');
    return;
  }
  if (frame.gen !== generation) return; // 旧 generation 的请求不执行

  switch (frame.method) {
    case 'worker.ping':
      if (MODE === 'no-ping-reply') return;
      if (MODE === 'oversize-ping-reply') {
        const big = 'x'.repeat(5000);
        writeRaw(`${JSON.stringify({ v: V, t: 'res', id: frame.id, gen: frame.gen, ok: true, data: { blob: big } })}\n`);
        return;
      }
      reply(frame, { pong: true, pid: process.pid, generation, handshaked: true, now: Date.now() });
      return;
    case 'worker.shutdown':
      if (MODE === 'ignore-shutdown') return;
      reply(frame, { shuttingDown: true, pid: process.pid });
      setTimeout(() => process.exit(0), 10);
      return;
    case 'backend.start':
      reply(frame, { started: true, state: { sessionState: 'idle' } });
      return;
    case 'backend.stop':
      reply(frame, { stopped: true, state: { sessionState: null } });
      return;
    case 'backend.state':
      reply(frame, { sessionState: 'idle', online: false, loggedIn: false, connected: false, accountId: 'fixture', eventCount: 0, lastEventAt: null });
      return;
    case 'backend.getStatus':
      reply(frame, { online: false, good: false, state: 'idle' });
      return;
    case 'backend.getVersionInfo':
      reply(frame, { app_name: 'fixture', app_version: '0.0.0', backend: 'native' });
      return;
    default:
      fail(frame, 'QQ_NATIVE_IPC_UNKNOWN_METHOD', `fixture 不认识方法 ${String(frame.method).slice(0, 60)}`, '请检查方法名后重试。');
  }
}

process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buffer += chunk;
  for (;;) {
    const nl = buffer.indexOf('\n');
    if (nl === -1) break;
    const raw = buffer.slice(0, nl);
    buffer = buffer.slice(nl + 1);
    if (!raw) continue;
    let frame;
    try { frame = JSON.parse(raw); } catch { continue; }
    try { handle(frame); } catch { /* ignore malformed */ }
  }
});
process.stdin.on('end', () => process.exit(0));
process.stdin.on('error', () => process.exit(0));
