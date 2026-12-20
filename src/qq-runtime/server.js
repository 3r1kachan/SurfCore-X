// QQ 运行时 —— 可选的本地 OneBot v11 兼容「服务端壳」。
//
// 给外部 OneBot v11 客户端 / 框架使用：外部工具把本服务当成一个 OneBot v11 实现来调用，
// 本服务再转发给 runtime（runtime 背后是 mock 或用户自装的 SnowLuma 等 OneBot 后端）。
//
//   HTTP:
//     GET  /health                     免鉴权最小存活探针：只回 ok/service/status/healthy/connected/loggedIn/time
//                                      （不含账号、昵称、错误详情、计数、token）
//     GET  /api/qq-runtime/status      管理面鉴权；返回 runtime.status()（传 adminToken 时只认 adminToken）
//     POST /                           body { action, params?, echo? }
//     POST /:action                    body 即 params（也兼容 { action, params, echo }）
//     POST|GET /action/:action         两个路径都接受；GET 用 query 作 params
//     GET  /:action                    query 作 params（access_token/echo 除外）
//     GET/HEAD 动作只允许 GET_READONLY_ACTIONS 内的只读 action；写操作 / 未知 action → HTTP 405 +
//     结构化 { status:'failed', retcode:1403, code:'QQ_RUNTIME_METHOD_NOT_ALLOWED', error, hint }，
//     不会触达 runtime。写操作必须走 POST（或 WS）。
//     → 成功: HTTP 200 { status:'ok', retcode:0, data, echo? }
//     → 失败: HTTP 200 { status:'failed', retcode, wording, message, data:null, code, error, hint, echo? }
//       （失败也用 HTTP 200，是为了对齐 OneBot v11 HTTP 服务端的惯例：上层看 retcode/status，
//         不被通用 fetch 的 HTTP 错误分支吞掉结构化 code/hint。GET 写拒绝 / 鉴权失败等网关级拒绝除外，用 405 / 401。）
//   WebSocket /ws（Node 内置实现的极简 RFC6455，不依赖 ws 包）：
//     - 鉴权：?access_token= / Authorization: Bearer / access_token 头（只认动作面 token）
//     - 连接后推送 lifecycle connect 事件；之后实时推送 runtime 的 'event'
//     - 客户端发 {action, params, echo?} → 回 {status, retcode, data|wording, code?, error?, hint?, echo?}
//
//   Token 分离：options.token 是动作面 token（HTTP action + WS）；传 options.adminToken（必须与 token 不同）
//   后管理面 /api/qq-runtime/status 只认 adminToken、拒绝动作面 token。不传 adminToken 时沿用单 token
//   兼容模式（tokenSeparated=false），调用方应显式传 adminToken 启用分离。
//
// 只允许监听回环地址（默认 127.0.0.1）；端口占用时自动改找空闲端口（port=0 时直接由系统分配）。

import http from 'node:http';
import crypto from 'node:crypto';
import { QQ_RUNTIME_CODES as C, fail, DEFAULT_REQUEST_TIMEOUT_MS } from './adapter.js';

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

/**
 * GET/HEAD 可调用的只读 action 白名单（fail-closed）。
 * 来源：./capabilities.js 的 CORE / COMMON / SNOWLUMA 列表里无副作用、不返回凭据的项。
 * - 不在白名单里的 action（包括未知 action 和所有写操作）一律拒绝经 GET/HEAD 调用；
 * - 刻意不包含 get_cookies / get_csrf_token / get_credentials 等会返回凭据的 action；
 * - 以后新增只读能力要在这里登记后，GET 才放行（写操作永远只能 POST / WS）。
 */
export const GET_READONLY_ACTIONS = Object.freeze([
  'get_login_info', 'get_status', 'get_version_info',
  'get_friend_list', 'get_group_list', 'get_group_info', 'get_group_member_info',
  'get_group_member_list', 'get_stranger_info', 'get_msg', 'get_forward_msg', 'get_image',
  'can_send_image', 'can_send_record',
  'get_group_msg_history', 'get_friend_msg_history', 'get_group_system_msg',
  'get_profile_like', 'get_record',
  'fetch_ptt_text', 'fetch_face_entity', 'fetch_custom_face_detail', 'get_mini_app_ark',
  'get_qzone_msg_list', 'get_qzone_msg_detail'
]);
const GET_READONLY_SET = new Set(GET_READONLY_ACTIONS);
export function isGetReadonlyAction(action) {
  return typeof action === 'string' && GET_READONLY_SET.has(action);
}

/** server.js 自己的网关级错误码（不改 adapter.js 的 QQ_RUNTIME_CODES 导出）。 */
export const QQ_SERVER_CODES = Object.freeze({
  METHOD_NOT_ALLOWED: 'QQ_RUNTIME_METHOD_NOT_ALLOWED'
});

/** 只允许回环 host（本服务面向本机外部 OneBot 客户端；不暴露到局域网）。 */
export function isLoopbackHost(host) {
  const h = String(host ?? '').trim().toLowerCase();
  return h === '127.0.0.1' || h === 'localhost' || h === '::1' || h === '[::1]';
}

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ha = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hb = crypto.createHash('sha256').update(b, 'utf8').digest();
  try { return crypto.timingSafeEqual(ha, hb); } catch { return false; }
}

function rejectUpgrade(socket, status, message) {
  const text = `${message || 'Error'}`;
  try {
    socket.write(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: ${Buffer.byteLength(text)}\r\n\r\n${text}`);
  } catch { /* ignore */ }
  try { socket.destroy(); } catch { /* ignore */ }
}

/* ------------------------------ 极简 WebSocket 连接 ------------------------------ */

class WsClient {
  constructor(socket, options = {}) {
    this.socket = socket;
    this.maxPayload = Number.isFinite(options.maxPayload) ? options.maxPayload : 4 * 1024 * 1024;
    this._buffer = Buffer.alloc(0);
    this._closed = false;
    this._notified = false;
    this._fragments = null;
    this._fragmentOpcode = 0;
    this._fragmentBytes = 0;
    this.onText = null;
    this.onClose = null;
    this.onBinary = null;
    socket.on('data', (d) => this._onData(d));
    socket.on('close', () => this._notifyClose());
    socket.on('end', () => this._notifyClose());
    socket.on('error', () => { /* 'close' 随后到达 */ });
    socket.setTimeout?.(0);
  }

  get open() { return !this._closed && !this.socket.destroyed; }

  _notifyClose() {
    if (this._notified) return;
    this._notified = true;
    this._closed = true;
    try { this.onClose?.(); } catch { /* ignore */ }
  }

  sendText(text) { return this._sendFrame(0x1, Buffer.from(String(text), 'utf8')); }
  ping(payload = Buffer.alloc(0)) { return this._sendFrame(0x9, payload); }
  pong(payload = Buffer.alloc(0)) { return this._sendFrame(0xA, payload); }

  close(code = 1000, reason = '') {
    if (this._closed) return;
    this._closed = true;
    const reasonBuf = Buffer.from(String(reason ?? '').slice(0, 120), 'utf8');
    const payload = Buffer.alloc(2 + reasonBuf.length);
    payload.writeUInt16BE(code, 0);
    reasonBuf.copy(payload, 2);
    try { this._sendFrame(0x8, payload); } catch { /* ignore */ }
    try { this.socket.end(); } catch { /* ignore */ }
    const t = setTimeout(() => { try { this.socket.destroy(); } catch { /* ignore */ } }, 300);
    if (typeof t.unref === 'function') t.unref();
    // 不在这里调用 onClose：等 socket close/end 事件或由 terminate 触发。
  }

  /** 立即断开（模拟网络断开 / 释放资源用，不发 close 帧）。 */
  terminate() {
    this._closed = true;
    try { this.socket.destroy(); } catch { /* ignore */ }
    this._notifyClose();
  }

  _sendFrame(opcode, payload) {
    if (!this.socket || this.socket.destroyed || !this.socket.writable) return false;
    const len = payload.length;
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
    try { this.socket.write(Buffer.concat([header, payload])); return true; } catch { return false; }
  }

  _fail(code, reason) {
    try { this.close(code, reason); } catch { /* ignore */ }
    this._buffer = Buffer.alloc(0);
    this._fragments = null;
  }

  _onData(chunk) {
    if (!chunk || !chunk.length) return;
    this._buffer = this._buffer.length ? Buffer.concat([this._buffer, chunk]) : Buffer.from(chunk);
    this._parse();
  }

  _parse() {
    while (this._buffer.length >= 2) {
      const buf = this._buffer;
      const b0 = buf[0];
      const b1 = buf[1];
      const fin = (b0 & 0x80) !== 0;
      const rsv = b0 & 0x70;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let offset = 2;
      if (rsv !== 0) { this._fail(1002, 'RSV bits not supported'); return; }
      if (len === 126) {
        if (buf.length < 4) return;
        len = buf.readUInt16BE(2); offset = 4;
      } else if (len === 127) {
        if (buf.length < 10) return;
        const big = buf.readBigUInt64BE(2);
        if (big > BigInt(this.maxPayload)) { this._fail(1009, 'message too large'); return; }
        len = Number(big); offset = 10;
      }
      if (len > this.maxPayload) { this._fail(1009, 'message too large'); return; }
      if (!masked) { this._fail(1002, 'client frames must be masked'); return; }
      if (buf.length < offset + 4) return;
      const mask = buf.subarray(offset, offset + 4);
      offset += 4;
      if (buf.length < offset + len) return;
      const payload = Buffer.allocUnsafe(len);
      for (let i = 0; i < len; i += 1) payload[i] = buf[offset + i] ^ mask[i % 4];
      this._buffer = buf.subarray(offset + len);
      this._handleFrame(fin, opcode, payload);
      if (this._closed) return;
    }
  }

  _handleFrame(fin, opcode, payload) {
    if (opcode === 0x8) { // close
      const code = payload.length >= 2 ? payload.readUInt16BE(0) : 1000;
      if (!this._closed) {
        this._closed = true;
        try { this._sendFrame(0x8, payload.length >= 2 ? payload.subarray(0, 2) : Buffer.alloc(0)); } catch { /* ignore */ }
        try { this.socket.end(); } catch { /* ignore */ }
        const t = setTimeout(() => { try { this.socket.destroy(); } catch { /* ignore */ } }, 200);
        if (typeof t.unref === 'function') t.unref();
      }
      this._fragments = null;
      void code;
      return;
    }
    if (opcode === 0x9) { this._sendFrame(0xA, payload); return; }
    if (opcode === 0xA) return;
    if (opcode === 0x1 || opcode === 0x2) {
      if (this._fragments) { this._fail(1002, 'unexpected new message during fragmentation'); return; }
      if (fin) this._deliver(opcode, payload);
      else { this._fragments = [payload]; this._fragmentOpcode = opcode; this._fragmentBytes = payload.length; }
      return;
    }
    if (opcode === 0x0) {
      if (!this._fragments) { this._fail(1002, 'unexpected continuation frame'); return; }
      this._fragmentBytes += payload.length;
      if (this._fragmentBytes > this.maxPayload) { this._fail(1009, 'message too large'); return; }
      this._fragments.push(payload);
      if (fin) {
        const full = Buffer.concat(this._fragments);
        const op = this._fragmentOpcode;
        this._fragments = null; this._fragmentBytes = 0; this._fragmentOpcode = 0;
        this._deliver(op, full);
      }
      return;
    }
    this._fail(1002, 'unsupported opcode');
  }

  _deliver(opcode, payload) {
    if (opcode === 0x1) {
      const text = payload.toString('utf8');
      try { this.onText?.(text); } catch { /* ignore */ }
    } else {
      try { this.onBinary?.(payload); } catch { /* ignore */ }
    }
  }
}

/**
 * 把极简 WebSocket 服务端挂到已有 http.Server 上。
 * @param {import('node:http').Server} httpServer
 * @param {{path?:string, maxPayload?:number, authorize?:(req:any,url:URL)=>(boolean|{ok:boolean}), onConnection?:(client:WsClient, info:any)=>void, onMessage?:(client:WsClient,text:string)=>void, onBinary?:(client:WsClient,buf:Buffer)=>void, onClose?:(client:WsClient)=>void}} [options]
 */
export function attachWebSocketServer(httpServer, options = {}) {
  const o = options || {};
  const wsPath = typeof o.path === 'string' && o.path.startsWith('/') ? o.path : '/ws';
  const authorize = typeof o.authorize === 'function' ? o.authorize : () => true;
  const clients = new Set();

  const hub = {
    path: wsPath,
    clients,
    get size() { return clients.size; },
    broadcast(objOrString) {
      const text = typeof objOrString === 'string' ? objOrString : JSON.stringify(objOrString);
      let n = 0;
      for (const c of [...clients]) { if (c.sendText(text)) n += 1; }
      return n;
    },
    closeAll(code = 1001, reason = 'server closing') {
      for (const c of [...clients]) { try { c.close(code, reason); } catch { /* ignore */ } }
    },
    /** 强制断开所有连接（测试里模拟后端掉线 / 释放资源）。 */
    terminateAll() {
      for (const c of [...clients]) { try { c.terminate(); } catch { /* ignore */ } }
      clients.clear();
    }
  };

  httpServer.on('upgrade', (req, socket, head) => {
    let url;
    try { url = new URL(req.url || '/', 'http://localhost'); } catch { rejectUpgrade(socket, 400, 'Bad Request'); return; }
    if (url.pathname !== wsPath) { rejectUpgrade(socket, 404, 'Not Found'); return; }
    const upgrade = String(req.headers.upgrade || '').toLowerCase();
    const key = req.headers['sec-websocket-key'];
    if (upgrade !== 'websocket' || typeof key !== 'string' || !key) { rejectUpgrade(socket, 400, 'Bad Request'); return; }
    let auth;
    try { auth = authorize(req, url); } catch { auth = false; }
    if (auth === false || (auth && typeof auth === 'object' && auth.ok === false)) { rejectUpgrade(socket, 401, 'Unauthorized'); return; }
    const accept = crypto.createHash('sha1').update(`${key}${WS_GUID}`).digest('base64');
    try {
      socket.write([
        'HTTP/1.1 101 Switching Protocols',
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Accept: ${accept}`,
        '', ''
      ].join('\r\n'));
    } catch { try { socket.destroy(); } catch { /* ignore */ } return; }
    try { socket.setNoDelay?.(true); } catch { /* ignore */ }
    const client = new WsClient(socket, { maxPayload: o.maxPayload });
    clients.add(client);
    client.onClose = () => {
      clients.delete(client);
      try { o.onClose?.(client); } catch { /* ignore */ }
    };
    client.onText = (text) => { try { o.onMessage?.(client, text); } catch { /* ignore */ } };
    client.onBinary = (buf) => { try { o.onBinary?.(client, buf); } catch { /* ignore */ } };
    if (head && head.length) client._onData(head);
    try { o.onConnection?.(client, { req, url, auth }); } catch { /* ignore */ }
  });

  return hub;
}

/* ------------------------------ 请求体读取 / 响应 ------------------------------ */

function readRequestBody(req, limitBytes = 2 * 1024 * 1024) {
  return new Promise((resolve) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    const finish = (r) => { if (!settled) { settled = true; resolve(r); } };
    req.on('data', (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > limitBytes) { finish({ ok: false, tooLarge: true }); try { req.destroy(); } catch { /* ignore */ } return; }
      chunks.push(chunk);
    });
    req.on('end', () => { if (!settled) finish({ ok: true, text: Buffer.concat(chunks).toString('utf8') }); });
    req.on('error', () => finish({ ok: false, error: true }));
    req.on('aborted', () => finish({ ok: false, aborted: true }));
  });
}

function writeJson(res, statusCode, obj) {
  if (!res || res.writableEnded || res.destroyed) return;
  let body;
  try { body = Buffer.from(JSON.stringify(obj), 'utf8'); } catch { body = Buffer.from('{"status":"failed","retcode":1500,"wording":"响应序列化失败"}', 'utf8'); }
  try {
    res.writeHead(statusCode, {
      'content-type': 'application/json; charset=utf-8',
      'content-length': body.length,
      'cache-control': 'no-store'
    });
    res.end(body);
  } catch { /* 连接可能已断开 */ }
}

function retcodeFor(result) {
  if (result && Number.isFinite(result.retcode)) return result.retcode;
  switch (result?.code) {
    case C.AUTH_FAILED: return 1401;
    case QQ_SERVER_CODES.METHOD_NOT_ALLOWED: return 1403;
    case C.UNSUPPORTED_CAPABILITY: return 1404;
    case C.INVALID_ARGUMENT: return 1400;
    case C.NOT_STARTED: return 1403;
    case C.LOGIN_REQUIRED: return 1403;
    default: return 1500;
  }
}

function failedPayload(result, echo) {
  const error = result?.error || 'QQ 运行时请求失败';
  const payload = {
    status: 'failed',
    retcode: retcodeFor(result),
    wording: error,
    message: error,
    data: null,
    code: result?.code || C.REQUEST_FAILED,
    error,
    hint: result?.hint || '请检查 OneBot action 与参数；如果后端不支持该能力，请降级到已支持的 action。'
  };
  if (echo !== undefined) payload.echo = echo;
  return payload;
}

function okPayload(data, echo) {
  const payload = { status: 'ok', retcode: 0, data: data === undefined ? null : data };
  if (echo !== undefined) payload.echo = echo;
  return payload;
}

/**
 * 启动本地 OneBot v11 兼容服务端壳。
 * @param {object} options
 * @param {number} [options.port=0] 0=由系统分配空闲端口；指定端口被占用时会自动退回 0（fallbackPort=true）
 * @param {string} [options.host='127.0.0.1'] 只允许回环地址
 * @param {import('./core.js').QqRuntimeCore} options.runtime
 * @param {string} [options.token] 动作面（HTTP action + WS）鉴权 token；省略则自动生成（base64url），返回在结果里
 * @param {string} [options.adminToken] 管理面（/api/qq-runtime/status）专用 token；必须与 token 不同；省略则沿用 token（单 token 兼容模式）
 * @param {string} [options.wsPath='/ws']
 * @param {number} [options.timeoutMs] 透传给 runtime.request 的超时
 * @returns {Promise<{ok:true, server:any, port:number, requestedPort:number, host:string, httpUrl:string, wsUrl:string, token:string, tokenGenerated:boolean, adminToken:string, tokenSeparated:boolean, fallbackPort:boolean, hub:any, disconnectClients:()=>void, close:()=>Promise<{ok:true}>}|{ok:false, code:string, error:string, hint:string}>}
 */
export async function createQqRuntimeServer(options = {}) {
  const o = options && typeof options === 'object' ? options : {};
  const runtime = o.runtime;
  if (!runtime || typeof runtime.request !== 'function' || typeof runtime.status !== 'function') {
    return fail(C.INVALID_ARGUMENT, 'createQqRuntimeServer 需要传入 runtime（至少实现 request() 与 status()）', '请传入 runtime: new QqRuntimeCore({ backend: "mock" })。');
  }
  const host = o.host === undefined ? '127.0.0.1' : String(o.host);
  if (!isLoopbackHost(host)) {
    return fail(C.INVALID_ARGUMENT, `QQ 运行时服务只允许监听回环地址（127.0.0.1 / ::1 / localhost），拒绝监听：${host}`, '请把 host 设为 127.0.0.1；不要把这个不需/仅需简单 token 的服务暴露到局域网或公网。');
  }
  const requestedPort = o.port === undefined ? 0 : Number(o.port);
  if (!Number.isInteger(requestedPort) || requestedPort < 0 || requestedPort > 65535) {
    return fail(C.INVALID_ARGUMENT, `port 不合法：${String(o.port)}`, '请传入 0–65535 的整数端口（0 表示随机空闲端口）。');
  }
  let token = o.token;
  let tokenGenerated = false;
  if (token === undefined || token === null || token === '') {
    token = crypto.randomBytes(24).toString('base64url');
    tokenGenerated = true;
  } else if (typeof token !== 'string') {
    return fail(C.INVALID_ARGUMENT, 'token 必须是字符串或省略（自动生成）', '请传入字符串 token，或省略让运行时自动生成。');
  }
  // 管理面 token（/api/qq-runtime/status）与动作面 token（HTTP action + WS）分离：
  //   - 传了非空 adminToken：必须与 token 不同；管理面只认 adminToken，动作面只认 token。
  //   - 省略 adminToken：向后兼容的单 token 模式（两个面都认 token，tokenSeparated=false）。
  let adminToken = o.adminToken;
  let tokenSeparated = false;
  if (adminToken === undefined || adminToken === null || adminToken === '') {
    adminToken = token;
  } else if (typeof adminToken !== 'string') {
    return fail(C.INVALID_ARGUMENT, 'adminToken 必须是字符串或省略（单 token 兼容模式）', '请传入与 token 不同的字符串作为管理面 token；或省略 adminToken 沿用单 token 模式。');
  } else if (safeEqual(adminToken, token)) {
    return fail(C.INVALID_ARGUMENT, 'adminToken 不能与 token 相同：管理面与动作面必须使用不同的 token 才能分离', '请生成一个独立的随机 token 作为 adminToken（例如 crypto.randomBytes(24).toString("base64url")），或省略 adminToken 使用单 token 兼容模式。');
  } else {
    tokenSeparated = true;
  }
  const wsPath = typeof o.wsPath === 'string' && o.wsPath.startsWith('/') ? o.wsPath : '/ws';
  const requestTimeoutMs = Number(o.timeoutMs) > 0 ? Number(o.timeoutMs) : undefined;
  const listenHost = host === '[::1]' ? '::1' : host;

  const givenToken = (req, url) => {
    let given = '';
    const auth = req.headers.authorization;
    if (typeof auth === 'string' && /^Bearer\s+/i.test(auth)) given = auth.replace(/^Bearer\s+/i, '').trim();
    if (!given && typeof req.headers['x-access-token'] === 'string') given = req.headers['x-access-token'].trim();
    if (!given && typeof req.headers.access_token === 'string') given = req.headers.access_token.trim();
    if (!given && url) given = String(url.searchParams.get('access_token') ?? '').trim();
    return given;
  };
  const checkTokenAgainst = (req, url, expected) => {
    const given = givenToken(req, url);
    return given !== '' && safeEqual(given, expected);
  };
  const checkActionToken = (req, url) => checkTokenAgainst(req, url, token);
  const checkAdminToken = (req, url) => checkTokenAgainst(req, url, adminToken);
  const unauthorized = (surface = 'action') => failedPayload(fail(
    C.AUTH_FAILED,
    surface === 'admin' ? 'QQ 运行时管理面访问令牌缺失或不匹配' : 'QQ 运行时动作面访问令牌缺失或不匹配',
    surface === 'admin'
      ? (tokenSeparated
        ? '管理面（/api/qq-runtime/status）只接受 adminToken；请在 Authorization: Bearer <adminToken> 或 access_token 查询参数中提供管理面 token，动作面 token 不能访问管理面。'
        : '请在 Authorization: Bearer <token> 或 access_token 查询参数中提供正确的 token。')
      : (tokenSeparated
        ? '动作面（HTTP action 与 WS）只接受 token；请在 Authorization: Bearer <token>、X-Access-Token / access_token 头或 WS access_token 中提供动作面 token，管理面 token 不能调用动作。'
        : '请在 Authorization: Bearer <token>、X-Access-Token / access_token 头或 WS access_token 中提供正确的 token。')
  ));

  const stateSnapshot = () => {
    let st;
    try { st = runtime.status(); } catch { st = {}; }
    return st && typeof st === 'object' ? st : {};
  };
  const callRuntime = async (action, params, signal) => {
    const opts = {};
    if (requestTimeoutMs !== undefined) opts.timeoutMs = requestTimeoutMs;
    if (signal) opts.signal = signal;
    try { return await runtime.request(action, params, opts); } catch (err) {
      return fail(C.REQUEST_FAILED, `QQ 运行时 request() 抛错：${err?.message ?? String(err)}`, '请检查 runtime 实现；这是运行时内部错误。');
    }
  };

  const server = http.createServer((req, res) => { handleHttp(req, res).catch((err) => {
    writeJson(res, 500, failedPayload(fail(C.REQUEST_FAILED, `QQ 运行时服务内部错误：${err?.message ?? String(err)}`, '请查看运行时日志后重试。')));
  }); });

  let hub = null;

  async function handleHttp(req, res) {
    let url;
    try { url = new URL(req.url || '/', `http://${host === '::1' || host === '[::1]' ? '[::1]' : host}`); } catch { writeJson(res, 400, failedPayload(fail(C.INVALID_ARGUMENT, '请求 URL 不合法', '请检查请求路径与查询参数。'))); return; }
    const method = String(req.method || 'GET').toUpperCase();
    let pathname = url.pathname;
    try { pathname = decodeURIComponent(pathname); } catch { writeJson(res, 400, failedPayload(fail(C.INVALID_ARGUMENT, '请求路径编码不合法', '请对 action 名做 URL 编码。'))); return; }

    if (pathname === '/health' && (method === 'GET' || method === 'HEAD')) {
      const st = stateSnapshot();
      const healthy = st.running === true && st.connected === true && st.loggedIn === true && st.online !== false;
      // 最小健康响应：只给服务标识 + 布尔健康位 + 时间。
      // 不返回 selfId / nickname / 账号、lastError / downReason / state / kind / 计数 / token 等任何内部信息。
      writeJson(res, 200, {
        ok: true,
        service: 'surfcore-qq-runtime',
        status: healthy ? 'ok' : 'degraded',
        healthy,
        connected: st.connected === true,
        loggedIn: st.loggedIn === true,
        time: new Date().toISOString()
      });
      return;
    }

    // 管理面：/api/qq-runtime/status。传了 adminToken 时只认管理面 token，动作面 token 一律 401。
    if (pathname === '/api/qq-runtime/status') {
      if (!checkAdminToken(req, url)) {
        writeJson(res, 401, unauthorized('admin'));
        return;
      }
      if (method === 'GET' || method === 'HEAD') {
        const st = stateSnapshot();
        writeJson(res, 200, { ...st, ok: true, wsClients: hub ? hub.size : 0, time: new Date().toISOString() });
        return;
      }
      if (method === 'OPTIONS') {
        res.writeHead(204, { allow: 'GET, HEAD, OPTIONS' });
        res.end();
        return;
      }
      res.setHeader('allow', 'GET, HEAD, OPTIONS');
      writeJson(res, 405, failedPayload(fail(C.INVALID_ARGUMENT, `不支持的 HTTP 方法：${method}`, '管理面 /api/qq-runtime/status 只支持 GET/HEAD；动作请走 POST / 或 POST /:action。')));
      return;
    }

    // 其余路由都是动作面（HTTP action / WS）：只认动作面 token。
    if (!checkActionToken(req, url)) {
      writeJson(res, 401, unauthorized('action'));
      return;
    }

    if (method === 'OPTIONS') {
      res.writeHead(204, { 'allow': 'GET, POST, OPTIONS' });
      res.end();
      return;
    }

    let action = null;
    let params = {};
    let echo;
    let mode = null; // 'root' | 'action'

    if (method === 'POST') {
      const body = await readRequestBody(req, Number(o.maxBodyBytes) > 0 ? Number(o.maxBodyBytes) : 2 * 1024 * 1024);
      if (body.tooLarge) { writeJson(res, 413, failedPayload(fail(C.INVALID_ARGUMENT, '请求体过大', 'OneBot action 请求体需要小于 2MB；请改用文件上传接口或缩小 payload。'))); return; }
      if (!body.ok) return; // 连接已断
      const text = (body.text || '').trim();
      let parsed = {};
      if (text) {
        try { parsed = JSON.parse(text); } catch {
          writeJson(res, 400, failedPayload(fail(C.INVALID_ARGUMENT, '请求体不是合法 JSON', '请用 Content-Type: application/json 并以 {action, params} 或 params 对象作为请求体。')));
          return;
        }
      }
      if (parsed === null) parsed = {};
      if (typeof parsed !== 'object' || Array.isArray(parsed)) {
        writeJson(res, 400, failedPayload(fail(C.INVALID_ARGUMENT, '请求体 JSON 必须是对象', 'POST / 用 {action, params}；POST /:action 直接用 params 对象。')));
        return;
      }
      if (pathname === '/') {
        mode = 'root';
        if (typeof parsed.action !== 'string' || !parsed.action.trim()) {
          writeJson(res, 200, failedPayload(fail(C.INVALID_ARGUMENT, '缺少 action：POST / 需要 JSON {action, params}', '例如 {"action":"get_login_info","params":{}}；或改用 POST /get_login_info。'), parsed.echo));
          return;
        }
        action = parsed.action.trim();
        echo = parsed.echo;
        if (parsed.params !== undefined) {
          if (parsed.params === null) params = {};
          else if (typeof parsed.params !== 'object' || Array.isArray(parsed.params)) {
            writeJson(res, 200, failedPayload(fail(C.INVALID_ARGUMENT, 'params 必须是对象', '请把 OneBot action 参数包装成对象。'), echo));
            return;
          } else params = parsed.params;
        } else {
          params = {};
          for (const [k, v] of Object.entries(parsed)) if (k !== 'action' && k !== 'echo') params[k] = v;
        }
      } else if (pathname.startsWith('/action/') || /^\/[^/]+$/.test(pathname)) {
        mode = 'action';
        action = pathname.startsWith('/action/') ? pathname.slice('/action/'.length) : pathname.slice(1);
        if (!action) { writeJson(res, 404, failedPayload(fail(C.INVALID_ARGUMENT, '缺少 action', '请使用 POST /:action 或 POST /action/:action。'))); return; }
        if (parsed.params !== undefined && typeof parsed.params === 'object' && parsed.params !== null && !Array.isArray(parsed.params) && (parsed.action === undefined || parsed.action === action)) {
          params = parsed.params;
          echo = parsed.echo;
        } else {
          params = {};
          for (const [k, v] of Object.entries(parsed)) {
            if (k === 'echo') { echo = v; continue; }
            if (k === 'action') continue;
            params[k] = v;
          }
        }
      } else {
        writeJson(res, 404, failedPayload(fail(C.INVALID_ARGUMENT, `未知路由：${pathname}`, '可用：GET /health、GET /api/qq-runtime/status、POST /、POST /:action、POST /action/:action、WS /ws。')));
        return;
      }
    } else if (method === 'GET' || method === 'HEAD') {
      if (pathname.startsWith('/action/') || /^\/[^/]+$/.test(pathname)) {
        mode = 'action';
        action = pathname.startsWith('/action/') ? pathname.slice('/action/'.length) : pathname.slice(1);
        for (const [k, v] of url.searchParams.entries()) {
          if (k === 'access_token') continue;
          if (k === 'echo') { echo = v; continue; }
          params[k] = v;
        }
      }
      if (!mode) {
        writeJson(res, 404, failedPayload(fail(C.INVALID_ARGUMENT, `未知路由：${pathname}`, '可用：GET /health、GET /api/qq-runtime/status、POST /、POST /:action、POST /action/:action、WS /ws。')));
        return;
      }
      if (!isGetReadonlyAction(action)) {
        const shown = String(action ?? '').slice(0, 120);
        res.setHeader('allow', 'POST, OPTIONS');
        writeJson(res, 405, failedPayload(fail(
          QQ_SERVER_CODES.METHOD_NOT_ALLOWED,
          `action「${shown}」不允许经 ${method} 调用：GET/HEAD 只接受只读 action 白名单（写操作与未知 action 一律拒绝）`,
          `请改用 POST /action/${shown}（JSON body 传参数、token 放 Authorization: Bearer 头）或 WS；只读查询请使用白名单 action（如 get_login_info / get_friend_list / get_group_list）。`
        ), echo));
        return;
      }
    } else {
      res.setHeader('allow', 'GET, POST, OPTIONS');
      writeJson(res, 405, failedPayload(fail(C.INVALID_ARGUMENT, `不支持的 HTTP 方法：${method}`, '请使用 POST / 或 POST /:action。')));
      return;
    }

    // params 里混进 query 的 access_token 时剔除（避免泄漏给后端 / 误当业务参数）
    if (params && typeof params === 'object' && Object.prototype.hasOwnProperty.call(params, 'access_token')) delete params.access_token;

    const controller = new AbortController();
    res.on('close', () => { if (!res.writableEnded) { try { controller.abort(); } catch { /* ignore */ } } });
    const result = await callRuntime(action, params, controller.signal);
    if (res.writableEnded || res.destroyed) return;
    if (result && result.ok === true) writeJson(res, 200, okPayload(result.data, echo));
    else writeJson(res, 200, failedPayload(result || fail(C.REQUEST_FAILED), echo));
  }

  hub = attachWebSocketServer(server, {
    path: wsPath,
    maxPayload: Number(o.maxPayload) > 0 ? Number(o.maxPayload) : 4 * 1024 * 1024,
    authorize: (req, url) => checkActionToken(req, url),
    onConnection: (client) => {
      const st = stateSnapshot();
      const time = Math.floor(Date.now() / 1000);
      const selfId = st.selfId !== null && st.selfId !== undefined && Number.isFinite(Number(st.selfId)) ? Number(st.selfId) : 0;
      try { client.sendText(JSON.stringify({ time, self_id: selfId, post_type: 'meta_event', meta_event_type: 'lifecycle', sub_type: 'connect' })); } catch { /* ignore */ }
    },
    onMessage: (client, text) => { handleWsMessage(client, text); }
  });

  async function handleWsMessage(client, text) {
    let msg;
    try { msg = JSON.parse(text); } catch {
      try { client.sendText(JSON.stringify(failedPayload(fail(C.INVALID_ARGUMENT, 'WS 消息不是合法 JSON', '请发送 {"action":"get_login_info","params":{},"echo":"可选"}。')))); } catch { /* ignore */ }
      return;
    }
    if (!msg || typeof msg !== 'object' || Array.isArray(msg) || typeof msg.action !== 'string' || !msg.action.trim()) {
      try { client.sendText(JSON.stringify(failedPayload(fail(C.INVALID_ARGUMENT, 'WS 请求缺少 action 字符串', '请发送 {"action":"get_login_info","params":{},"echo":"可选"}。'), msg && typeof msg === 'object' ? msg.echo : undefined))); } catch { /* ignore */ }
      return;
    }
    const action = msg.action.trim();
    let params = msg.params;
    if (params === undefined || params === null) params = {};
    if (typeof params !== 'object' || Array.isArray(params)) {
      try { client.sendText(JSON.stringify(failedPayload(fail(C.INVALID_ARGUMENT, 'WS 请求的 params 必须是对象', '请把 OneBot action 参数包装成对象。'), msg.echo))); } catch { /* ignore */ }
      return;
    }
    const result = await callRuntime(action, params);
    if (!client.open) return;
    try {
      const payload = result && result.ok === true ? okPayload(result.data, msg.echo) : failedPayload(result || fail(C.REQUEST_FAILED), msg.echo);
      client.sendText(JSON.stringify(payload));
    } catch { /* ignore */ }
  }

  let unsubscribe = null;
  if (typeof runtime.on === 'function') {
    unsubscribe = runtime.on('event', (evt) => {
      try { hub.broadcast(evt); } catch { /* ignore */ }
    });
  }

  const listenOn = (port) => new Promise((resolve, reject) => {
    const onError = (err) => { server.removeListener('listening', onListening); reject(err); };
    const onListening = () => { server.removeListener('error', onError); resolve(); };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, listenHost);
  });

  let fallbackPort = false;
  try {
    try {
      await listenOn(requestedPort);
    } catch (err) {
      if (err && err.code === 'EADDRINUSE' && requestedPort !== 0) {
        fallbackPort = true;
        await listenOn(0);
      } else {
        throw err;
      }
    }
  } catch (err) {
    try { unsubscribe?.(); } catch { /* ignore */ }
    try { server.close(); } catch { /* ignore */ }
    return fail(C.SERVER_START_FAILED, `QQ 运行时本地服务监听 ${host}:${requestedPort} 失败：${err?.message ?? String(err)}`, '请检查 host/port 是否可用（默认 127.0.0.1 随机空闲端口）；指定端口被占用时会自动换空闲端口。');
  }

  const address = server.address();
  const port = address && typeof address === 'object' ? address.port : requestedPort;
  const urlHost = listenHost === '::1' ? '[::1]' : listenHost;
  const httpUrl = `http://${urlHost}:${port}`;
  const wsUrl = `ws://${urlHost}:${port}${wsPath}`;

  let closed = false;
  const close = () => new Promise((resolve) => {
    if (closed) { resolve({ ok: true }); return; }
    closed = true;
    try { unsubscribe?.(); } catch { /* ignore */ }
    unsubscribe = null;
    try { hub.terminateAll(); } catch { /* ignore */ }
    let done = false;
    const finish = () => { if (done) return; done = true; resolve({ ok: true }); };
    try {
      server.close(() => finish());
      server.closeAllConnections?.();
    } catch { finish(); }
    const t = setTimeout(finish, 1500);
    if (typeof t.unref === 'function') t.unref();
  });

  return {
    ok: true,
    server,
    hub,
    port,
    requestedPort,
    host,
    httpUrl,
    wsUrl,
    token,
    tokenGenerated,
    adminToken,
    tokenSeparated,
    fallbackPort,
    disconnectClients: () => { try { hub.terminateAll(); } catch { /* ignore */ } },
    close
  };
}

export default createQqRuntimeServer;
