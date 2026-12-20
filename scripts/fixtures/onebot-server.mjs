// scripts/fixtures/onebot-server.mjs
// 本地 OneBot v11 HTTP + WebSocket 测试夹具：只监听 127.0.0.1:0（系统分配端口），不访问外网、不需要真实 QQ 账号。
// 用途：为 QQ 运行时能力契约测试注入 401 / 未知 action / 限流 / 超时 / 畸形与超大回包 /
//       心跳停止（TCP 仍在）/ 重复与乱序事件 / 断线重连 等故障。
//
// 用法（库）：
//   import { createOneBotFixture } from './fixtures/onebot-server.mjs';
//   const fx = await createOneBotFixture({ token: 'fixture-token', heartbeatTimeoutMsForTest: ... });
//   fx.httpUrl / fx.wsUrl；fx.injectFault('get_status', { type: 'timeout' })；
//   fx.stopHeartbeats(); fx.emitEvent(evt); fx.emitDuplicate(evt); fx.emitOutOfOrder([...]);
//   fx.terminateAllClients(); await fx.close();
//
// 直接运行（手动调试）：node scripts/fixtures/onebot-server.mjs → 打印 {httpUrl, wsUrl, token}，Ctrl+C 关闭。

import http from 'node:http';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const FIXTURE_VERSION = '0.0.0-fixture';

function wsAccept(key) {
  return crypto.createHash('sha1').update(String(key) + WS_GUID).digest('base64');
}

function encodeFrame(opcode, payload) {
  const data = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload), 'utf8');
  const len = data.length;
  let header;
  if (len < 126) {
    header = Buffer.from([0x80 | opcode, len]);
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode; header[1] = 126; header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode; header[1] = 127; header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, data]);
}

function decodeFrames(buffer) {
  const frames = [];
  let offset = 0;
  while (buffer.length - offset >= 2) {
    const b0 = buffer[offset];
    const b1 = buffer[offset + 1];
    const opcode = b0 & 0x0f;
    const masked = (b1 & 0x80) !== 0;
    let len = b1 & 0x7f;
    let pos = offset + 2;
    if (len === 126) {
      if (buffer.length - pos < 2) break;
      len = buffer.readUInt16BE(pos); pos += 2;
    } else if (len === 127) {
      if (buffer.length - pos < 8) break;
      const big = buffer.readBigUInt64BE(pos); pos += 8;
      if (big > BigInt(16 * 1024 * 1024)) { frames.push({ opcode: 8, payload: Buffer.alloc(0), broken: true }); return { frames, rest: Buffer.alloc(0) }; }
      len = Number(big);
    }
    let maskKey = null;
    if (masked) {
      if (buffer.length - pos < 4) break;
      maskKey = buffer.subarray(pos, pos + 4); pos += 4;
    }
    if (buffer.length - pos < len) break;
    const payload = Buffer.from(buffer.subarray(pos, pos + len));
    if (maskKey) for (let i = 0; i < payload.length; i++) payload[i] ^= maskKey[i & 3];
    frames.push({ opcode, payload });
    offset = pos + len;
  }
  return { frames, rest: buffer.subarray(offset) };
}

const DEFAULTS = {
  get_login_info: () => ({ user_id: 10001, nickname: '夹具后端' }),
  get_status: () => ({ online: true, good: true }),
  get_version_info: () => ({ app_name: 'onebot-fixture', app_version: FIXTURE_VERSION, protocol_version: 'v11' }),
  can_send_image: () => ({ yes: true }),
  can_send_record: () => ({ yes: true })
};

/**
 * @param {object} [options]
 * @param {string} [options.token] accessToken（空串表示不校验）
 * @param {string[]} [options.supportedActions] 夹具声明的 action 白名单；缺省为 OneBot v11 基础 CORE+COMMON+4 个补齐项
 * @param {number} [options.autoHeartbeatMs] >0 时每隔该毫秒向所有 WS 客户端发一次心跳
 * @param {boolean} [options.lifecycleOnConnect] 新 WS 连接时是否发 lifecycle connect（默认 true）
 * @param {number} [options.oversizedBytes] 默认超大回包体量（字节）
 */
export async function createOneBotFixture(options = {}) {
  const token = options.token ?? '';
  const defaultActions = [
    'get_login_info', 'get_status', 'get_version_info', 'get_msg', 'send_msg', 'send_group_msg', 'send_private_msg',
    'delete_msg', 'can_send_image', 'can_send_record', 'set_friend_remark', 'get_friend_list', 'get_group_list',
    'get_group_info', 'get_group_member_info', 'set_group_card', 'set_group_ban', 'set_group_kick', 'set_group_leave',
    'set_group_name', 'send_like', 'send_group_poke'
  ];
  const supported = new Set(Array.isArray(options.supportedActions) ? options.supportedActions : defaultActions);
  const handlers = new Map(Object.entries(DEFAULTS));
  const faultQueues = new Map(); // action | '*' → [fault]
  const heldResponses = new Set();
  const wsClients = new Set();
  const requests = [];
  let messageSeq = 5000;
  let heartbeatTimer = null;
  let heartbeatTick = 0;
  let connections = 0;
  let closed = false;
  let force401 = false;
  let rejectUpgrades = false;
  let unknownAsRetcode = options.unknownRetcode ?? 1404;

  const fixture = {
    token,
    requests,
    get port() { return server.address()?.port ?? null; },
    get httpUrl() { return fixture.port ? `http://127.0.0.1:${fixture.port}` : null; },
    get wsUrl() { return fixture.port ? `ws://127.0.0.1:${fixture.port}/ws` : null; },
    get connections() { return connections; },
    get activeWsClients() { return wsClients.size; },
    get heartbeatTick() { return heartbeatTick; },

    /** 强制所有 HTTP 请求返回 401（模拟 token 旋转/鉴权失效）。 */
    setUnauthorized(flag) { force401 = flag === true; },
    /** 是否拒绝新的 WS 升级（模拟后端重启中）。 */
    setRejectUpgrades(flag) { rejectUpgrades = flag === true; },
    /** 注册/覆盖某个 action 的正常响应。 */
    onAction(action, handler) { handlers.set(action, handler); },
    /** 临时把某 action 标记为不支持（retcode 1404）。 */
    setActionSupported(action, supportedFlag) { if (supportedFlag === false) supported.delete(action); else supported.add(action); },
    /** 注入一次性或持久的故障：{ type, count? }；count 缺省 1。type: http401|unknown|rateLimit|timeout|malformed|oversized|http500 */
    injectFault(action, fault = {}) {
      const q = faultQueues.get(action) ?? [];
      q.push({ count: fault.count ?? 1, ...fault });
      faultQueues.set(action, q);
    },
    clearFaults(action) { if (action === undefined) faultQueues.clear(); else faultQueues.delete(action); },
    /** 释放所有被 timeout 故障挂起的响应（测试收尾时调用）。 */
    releaseHeldResponses() { for (const res of heldResponses) { try { res.destroy(); } catch { /* ignore */ } } heldResponses.clear(); },

    /* ---------- 心跳与事件 ---------- */
    startHeartbeats(intervalMs = options.autoHeartbeatMs ?? 200) {
      fixture.stopHeartbeats();
      heartbeatTick = 0;
      heartbeatTimer = setInterval(() => { heartbeatTick += 1; fixture.sendHeartbeat(); }, intervalMs);
      if (heartbeatTimer.unref) heartbeatTimer.unref();
    },
    /** 心跳停下但 TCP/WS 连接保持 —— 验证「心跳停但 TCP 在」不算健康。 */
    stopHeartbeats() { if (heartbeatTimer) clearInterval(heartbeatTimer); heartbeatTimer = null; },
    heartbeatEvent() {
      return { time: Math.floor(Date.now() / 1000), self_id: 10001, post_type: 'meta_event', meta_event_type: 'heartbeat', status: { online: true, good: true }, interval: 1000 };
    },
    sendHeartbeat() { return fixture.emitEvent(fixture.heartbeatEvent()); },
    /** 向所有已连接 WS 客户端广播一个事件；返回送达的客户端数。 */
    emitEvent(evt) {
      const frame = encodeFrame(0x1, JSON.stringify(evt));
      let sent = 0;
      for (const sock of wsClients) { if (!sock.destroyed) { try { sock.write(frame); sent += 1; } catch { /* ignore */ } } }
      return sent;
    },
    /** 重复事件：同一事件连发 times 次（缺省 2）。 */
    emitDuplicate(evt, times = 2) { let total = 0; for (let i = 0; i < times; i++) total += fixture.emitEvent(evt); return total; },
    /** 乱序事件：按「倒序」送达（例如先发 seq 3 再发 seq 2 再发 seq 1）。 */
    emitOutOfOrder(evts) { let total = 0; for (const evt of [...evts].reverse()) total += fixture.emitEvent(evt); return total; },
    /** 强制断开全部 WS 客户端（TCP 断开）；服务器继续接受新连接，供客户端自动重连。 */
    terminateAllClients() { for (const sock of [...wsClients]) { try { sock.destroy(); } catch { /* ignore */ } } wsClients.clear(); },
    /** 优雅地发送 WS close 帧并结束连接。 */
    closeAllClients(code = 1001) {
      for (const sock of [...wsClients]) {
        try { sock.write(encodeFrame(0x8, Buffer.from([(code >> 8) & 0xff, code & 0xff]))); sock.end(); } catch { /* ignore */ }
      }
      wsClients.clear();
    },

    /** 关闭夹具：清理定时器、挂起响应、WS 客户端并关闭服务器。测试 finally 必须调用。 */
    async close() {
      if (closed) return; closed = true;
      fixture.stopHeartbeats();
      fixture.releaseHeldResponses();
      fixture.terminateAllClients();
      await new Promise((resolve) => { try { server.close(() => resolve()); } catch { resolve(); } });
      try { server.closeAllConnections?.(); } catch { /* ignore */ }
    }
  };

  function pickFault(action) {
    for (const key of [action, '*']) {
      const q = faultQueues.get(key);
      if (q && q.length) {
        const f = q[0];
        f.count -= 1;
        if (f.count <= 0) q.shift();
        return f;
      }
    }
    return null;
  }

  function authorized(req, url) {
    if (force401) return false;
    if (!token) return true;
    const auth = String(req.headers.authorization || '');
    const bearer = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    const q = url.searchParams.get('access_token') || '';
    return bearer === token || q === token;
  }

  function sendJson(res, status, obj) {
    if (res.writableEnded || res.destroyed) return;
    const body = JSON.stringify(obj);
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(body) });
    res.end(body);
  }

  const server = http.createServer((req, res) => {
    let url;
    try { url = new URL(req.url, 'http://127.0.0.1'); } catch { res.writeHead(400); res.end(); return; }
    if (req.method !== 'POST') { res.writeHead(405, { 'content-type': 'text/plain' }); res.end('method not allowed'); return; }
    if (!authorized(req, url)) {
      sendJson(res, 401, { status: 'failed', retcode: 1403, wording: 'fixture: unauthorized', data: null });
      return;
    }
    const rawAction = decodeURIComponent(url.pathname.replace(/^\/+/, ''));
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (c) => { body += c; if (body.length > 4 * 1024 * 1024) req.destroy(); });
    req.on('end', () => {
      let params = {};
      try { params = body ? JSON.parse(body) : {}; } catch { params = { __raw: body }; }
      const action = rawAction;
      requests.push({ action, params, at: Date.now() });
      const fault = pickFault(action);
      if (fault) {
        switch (fault.type) {
          case 'http401': sendJson(res, 401, { status: 'failed', retcode: 1403, wording: 'fixture: injected 401' }); return;
          case 'rateLimit': {
            const st = fault.status ?? 429;
            const payload = JSON.stringify({ status: 'failed', retcode: 1200, wording: 'fixture: rate limited' });
            res.writeHead(st, { 'content-type': 'application/json', 'retry-after': String(fault.retryAfter ?? 1), 'content-length': Buffer.byteLength(payload) });
            res.end(payload); return;
          }
          case 'timeout': { heldResponses.add(res); res.on('close', () => heldResponses.delete(res)); return; }
          case 'malformed': {
            const text = fault.body ?? '{"status":"ok","retcode":0,"data":';
            res.writeHead(200, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(text) }); res.end(text); return;
          }
          case 'oversized': {
            const bytes = Number(fault.bytes ?? options.oversizedBytes ?? 3 * 1024 * 1024);
            const payload = JSON.stringify({ status: 'ok', retcode: 0, data: { pad: 'x'.repeat(bytes) } });
            res.writeHead(200, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) }); res.end(payload); return;
          }
          case 'http500': sendJson(res, 500, { status: 'failed', retcode: 1500, wording: 'fixture: injected 500' }); return;
          case 'unknown': unknownAsRetcode = 1404; break; // 落到下面的「不支持」分支
          default: break;
        }
      }
      if (unknownAsRetcode === 1404 && (!supported.has(action) || fault?.type === 'unknown')) {
        sendJson(res, 200, { status: 'failed', retcode: 1404, wording: `fixture: unsupported action ${action}`, data: null }); return;
      }
      const handler = handlers.get(action);
      let data = null;
      try { data = handler ? handler(params) : null; } catch (err) { sendJson(res, 500, { status: 'failed', retcode: 1500, wording: String(err?.message ?? err) }); return; }
      if (action === 'send_group_msg' || action === 'send_private_msg' || action === 'send_msg') data = { message_id: ++messageSeq, ...(data && typeof data === 'object' ? data : {}) };
      sendJson(res, 200, { status: 'ok', retcode: 0, data, echo: action });
    });
  });

  server.on('upgrade', (req, socket) => {
    let url;
    try { url = new URL(req.url, 'http://127.0.0.1'); } catch { socket.destroy(); return; }
    if (rejectUpgrades || !authorized(req, url) || !req.headers['sec-websocket-key']) {
      try { socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\nContent-Length: 0\r\n\r\n'); } catch { /* ignore */ }
      socket.destroy(); return;
    }
    const key = req.headers['sec-websocket-key'];
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + wsAccept(key) + '\r\n\r\n');
    wsClients.add(socket);
    connections += 1;
    const selfId = handlers.get('get_login_info')?.({})?.user_id ?? 10001;
    if (options.lifecycleOnConnect !== false) {
      try { socket.write(encodeFrame(0x1, JSON.stringify({ time: Math.floor(Date.now() / 1000), self_id: selfId, post_type: 'meta_event', meta_event_type: 'lifecycle', sub_type: 'connect' }))); } catch { /* ignore */ }
    }
    let pending = Buffer.alloc(0);
    socket.on('data', (chunk) => {
      pending = Buffer.concat([pending, chunk]);
      const { frames, rest } = decodeFrames(pending);
      pending = rest;
      for (const f of frames) {
        if (f.broken || f.opcode === 8) { try { socket.end(encodeFrame(0x8, Buffer.alloc(0))); } catch { /* ignore */ } try { socket.destroy(); } catch { /* ignore */ } continue; }
        if (f.opcode === 9) { try { socket.write(encodeFrame(0xa, f.payload)); } catch { /* ignore */ } continue; }
        if (f.opcode === 1) {
          // 简易 WS action 支持：{"action","params","echo"} → 回显 ok 信封（测试夹具不默认开启任何写入副作用）。
          try {
            const m = JSON.parse(f.payload.toString('utf8'));
            if (m && typeof m.action === 'string') {
              const act = m.action;
              requests.push({ action: act, params: m.params ?? {}, at: Date.now(), via: 'ws' });
              const okData = supported.has(act) ? (handlers.get(act) ? handlers.get(act)(m.params ?? {}) : null) : undefined;
              const env = supported.has(act) ? { status: 'ok', retcode: 0, data: okData, echo: m.echo } : { status: 'failed', retcode: 1404, wording: `fixture: unsupported action ${act}`, data: null, echo: m.echo };
              socket.write(encodeFrame(0x1, JSON.stringify(env)));
            }
          } catch { /* 忽略非 JSON 客户端帧 */ }
        }
      }
    });
    socket.on('close', () => { wsClients.delete(socket); });
    socket.on('error', () => { wsClients.delete(socket); try { socket.destroy(); } catch { /* ignore */ } });
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => { server.removeListener('error', reject); resolve(); });
  });
  if (options.autoHeartbeatMs) fixture.startHeartbeats(options.autoHeartbeatMs);
  return fixture;
}

export default createOneBotFixture;

// 直接运行：打印地址与 token 等待 Ctrl+C。
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const fx = await createOneBotFixture({ token: process.env.ONEBOT_FIXTURE_TOKEN || 'fixture-token', autoHeartbeatMs: 1000 });
  console.log(JSON.stringify({ httpUrl: fx.httpUrl, wsUrl: fx.wsUrl, token: fx.token }, null, 2));
  const shutdown = async () => { await fx.close(); process.exit(0); };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
