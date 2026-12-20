// QQ 运行时 —— ExternalOneBotBackend：连接用户自己安装/启动的 OneBot v11 后端。
//
// 两条链路：
//   - HTTP action：POST {httpUrl}/{action}（Bearer accessToken）
//   - WS 事件订阅：连接 {wsUrl}?access_token=<token>（同时尝试 Authorization: Bearer 头），
//     断线自动重连（指数退避）。
//
// 合规：start() 只有在调用方显式允许 (allowLaunch === true) 时才调用 starter 启动
// 用户本机已安装的 launcher；不下载、不复制、不打包 SnowLuma 任何文件。
// 本模块的公开状态（getState()/status）绝不包含 token。

import {
  BackendAdapter, fail, normalizeError, QQ_RUNTIME_CODES as C, DEFAULT_REQUEST_TIMEOUT_MS, PROBE_SAFE_ACTIONS
} from './adapter.js';
import { oneBotRequest, normalizeHttpUrl, normalizeWsUrl } from './transport.js';
import { discoverWithAuth } from './discovery.js';
import { startInstalledBackend, stopInstalledBackend } from './starter.js';

function sleep(ms) {
  return new Promise((resolve) => { setTimeout(resolve, ms); });
}

function buildWsUrl(wsUrl, token) {
  const u = new URL(wsUrl);
  if (token) u.searchParams.set('access_token', token);
  return u.toString();
}

function createWebSocket(Impl, url, token) {
  // Node >= 22 的全局 WebSocket（undici）支持第二参数 { headers }；ws 包也支持。
  // 不支持时退化为只带 query 的 access_token。
  if (token) {
    try { return new Impl(url, { headers: { authorization: `Bearer ${token}` } }); } catch { /* fallthrough */ }
  }
  return new Impl(url);
}

function wsEventCode(ev) {
  return ev && typeof ev.code === 'number' && ev.code > 0 ? `，code=${ev.code}` : '';
}

export class ExternalOneBotBackend extends BackendAdapter {
  /**
   * @param {object} [options]
   * @param {string} [options.httpUrl]      显式 OneBot HTTP 基地址（如 http://127.0.0.1:3000）
   * @param {string} [options.wsUrl]        显式 OneBot WS 地址（如 ws://127.0.0.1:3001）
   * @param {string} [options.accessToken]  HTTP 与 WS 共用的 token（若二者不同，用 httpToken/wsToken）
   * @param {string} [options.httpToken]
   * @param {string} [options.wsToken]
   * @param {string} [options.homeDir]      用户已安装 SnowLuma 的主目录（默认 D:\SnowLuma，见 discovery）
   * @param {string|number} [options.uin]   指定账号（对应 onebot_<uin>.json）
   * @param {string} [options.launcherPath] 显式启动器路径（仍要求 allowLaunch === true 才会启动）
   * @param {boolean} [options.allowLaunch=false] 是否允许拉起用户已安装的启动器（默认关闭）
   * @param {boolean} [options.autoReconnect=true]
   * @param {number} [options.reconnectDelayMs=1000]
   * @param {number} [options.maxReconnectDelayMs=15000]
   * @param {number} [options.wsConnectTimeoutMs=5000]
   * @param {number} [options.timeoutMs=20000]
   * @param {string[]} [options.extraActions]  声明支持的扩展 action（如 SnowLuma 专有 action）
   * @param {boolean} [options.assumeCore=false]   仅显式 true 才声明具备 OneBot v11 核心 action（默认 unknown，靠只读探测建立）
   * @param {boolean} [options.assumeCommon=false] 仅显式 true 才声明具备常见扩展 action（默认不声明）
   * @param {number} [options.heartbeatTimeoutMs=60000] 收到过心跳后超过该时长无心跳 → 判为心跳超时（WS/TCP 仍在不算健康）
   * @param {Function} [options.fetchImpl]     注入 fetch（测试用）
   * @param {Function} [options.WebSocketImpl] 注入 WebSocket 实现（测试用）
   */
  constructor(options = {}) {
    super({
      kind: 'external-onebot',
      version: options.version || '0.0.0',
      extraActions: options.extraActions ?? options.snowlumaExtensions ?? [],
      supportedActions: options.supportedActions,
      disabledActions: options.disabledActions,
      assumeCore: options.assumeCore === true,
      assumeCommon: options.assumeCommon === true,
      passthroughUnknown: options.passthroughUnknown === true
    });
    this.homeDir = options.homeDir ?? null;
    this.uin = options.uin !== undefined && options.uin !== null && options.uin !== '' ? String(options.uin) : null;
    this.launcherPath = options.launcherPath ?? null;
    this.httpUrl = options.httpUrl ? normalizeHttpUrl(options.httpUrl) : null;
    this.wsUrl = options.wsUrl ? normalizeWsUrl(options.wsUrl) : null;
    this.httpToken = String(options.httpToken ?? options.accessToken ?? '');
    this.wsToken = String(options.wsToken ?? options.accessToken ?? '');
    const timeout = Number(options.timeoutMs ?? options.requestTimeoutMs);
    this.timeoutMs = Number.isFinite(timeout) && timeout > 0 ? timeout : DEFAULT_REQUEST_TIMEOUT_MS;
    this.fetchImpl = typeof options.fetchImpl === 'function' ? options.fetchImpl : null;
    this.WebSocketImpl = typeof options.WebSocketImpl === 'function' ? options.WebSocketImpl : null;
    this.autoReconnect = options.autoReconnect !== false;
    this.reconnectDelayMs = Number(options.reconnectDelayMs) > 0 ? Number(options.reconnectDelayMs) : 1000;
    this.maxReconnectDelayMs = Number(options.maxReconnectDelayMs) > 0 ? Number(options.maxReconnectDelayMs) : 15000;
    this.wsConnectTimeoutMs = Number(options.wsConnectTimeoutMs) > 0 ? Number(options.wsConnectTimeoutMs) : 5000;
    this.heartbeatTimeoutMs = Number(options.heartbeatTimeoutMs) > 0 ? Number(options.heartbeatTimeoutMs) : 60000;
    this._lastHeartbeatAt = null;
    this._heartbeatStalled = false;
    this.allowLaunch = options.allowLaunch === true;
    // 上游已经解析好端点与凭据时（如 LLBot 后端由 llbot.js 解析 qq.llbot），
    // 不再走 SnowLuma 的磁盘/HTTP 发现——那会碰另一套后端的目录，也会绕过显式配置优先。
    this.skipDiscovery = options.skipDiscovery === true;
    this.launchWaitMs = Number(options.launchWaitMs) > 0 ? Number(options.launchWaitMs) : 20000;
    this.path = null;
    this._launchHandle = null;
    this._lastDiscovery = null;
    this._state = {
      connected: false,
      wsConnected: false,
      loggedIn: false,
      selfId: null,
      nickname: null,
      online: null,
      receiveHealthy: null,
      lastError: null,
      downReason: null
    };
    this._ws = null;
    this._generation = 0;
    this._stopped = true;
    this._starting = false;
    this._reconnectTimer = null;
    this._reconnectAttempts = 0;
    this._eventCount = 0;
    this._lastEventAt = null;
  }

  /* ---------------- 发现 ---------------- */

  async _discoverInternal(options = {}) {
    if (this.skipDiscovery) {
      return fail(C.BACKEND_NOT_FOUND, '该后端已禁用自动发现（skipDiscovery）', '请显式配置 httpUrl 与 token（LLBot 请通过 qq.llbot 配置）。');
    }
    return discoverWithAuth({
      homeDir: options.homeDir ?? this.homeDir ?? undefined,
      homeDirs: options.homeDirs,
      uin: options.uin ?? this.uin ?? undefined,
      probe: options.probe !== false,
      timeoutMs: options.timeoutMs ?? Math.min(this.timeoutMs, 5000),
      fetchImpl: options.fetchImpl ?? this.fetchImpl ?? undefined,
      env: options.env
    });
  }

  /**
   * 发现本机已装后端（读 SnowLuma 目录里 config/onebot_<uin>.json 的 httpServers[0]/wsServers[0]，
   * 并用配置里的 token 探活 get_login_info）。只读、不启动进程。
   * 返回结果不含 token。
   */
  async discover(options = {}) {
    const { connections: _connections, ...rest } = await this._discoverInternal(options);
    return rest;
  }

  /** 静态版本：不依赖实例配置，直接按 {homeDir, uin, probe} 发现。 */
  static async discover(options = {}) {
    const { connections: _connections, ...rest } = await discoverWithAuth(options);
    return rest;
  }

  _adoptCandidate(candidate, connections) {
    const conn = connections?.get?.(candidate.configPath);
    if (!conn) return false;
    if (conn.httpUrl) { this.httpUrl = conn.httpUrl; this.httpToken = conn.httpToken || ''; }
    if (conn.wsUrl) { this.wsUrl = conn.wsUrl; this.wsToken = conn.wsToken || ''; }
    if (conn.uin) this.uin = String(conn.uin);
    if (!this.homeDir) this.homeDir = candidate.homeDir;
    return Boolean(this.httpUrl);
  }

  /* ---------------- 生命周期 ---------------- */

  _noteError(result) {
    this._state.lastError = { code: result.code, error: result.error, hint: result.hint, at: Date.now() };
    this._state.downReason = result.error;
    this._emitStatus();
  }

  _failStart(result) {
    const f = normalizeError(result, C.BACKEND_START_FAILED);
    this._noteError(f);
    return f;
  }

  _applyLoginInfo(data) {
    const uid = data?.user_id;
    const loggedIn = uid !== undefined && uid !== null && String(uid) !== '' && String(uid) !== '0';
    this._state.loggedIn = loggedIn;
    this._state.selfId = loggedIn ? String(uid) : null;
    this._state.nickname = data?.nickname ?? null;
  }

  async _probeLogin() {
    if (!this.httpUrl) return fail(C.BACKEND_DISCONNECTED, '尚未配置 OneBot HTTP 地址（httpUrl）', '请传入 httpUrl，或先调用 discover() 找到已安装的后端。');
    const r = await oneBotRequest({
      httpUrl: this.httpUrl,
      accessToken: this.httpToken,
      action: 'get_login_info',
      params: {},
      timeoutMs: Math.min(this.timeoutMs, 5000),
      fetchImpl: this.fetchImpl ?? undefined
    });
    // 探活就是一次只读探测：成功 → probe supported；明确不支持 → unsupported；超时/断线/鉴权等 → 不确定。
    this._recordCapabilityOutcome('get_login_info', r, 'probe');
    return r;
  }

  _probePrecondition() {
    if (this._stopped) return fail(C.NOT_STARTED, '外部 OneBot 后端尚未启动，无法探测能力', '请先调用 runtime.start()（或 backend.start()），成功后再调用 refreshCapabilities()。');
    if (!this.httpUrl) return fail(C.INVALID_ARGUMENT, '尚未配置 OneBot HTTP 地址（httpUrl），无法探测能力', '请传入 httpUrl，或先调用 discover()/start() 找到可用的后端后再刷新能力。');
    return null;
  }

  /**
   * 重连后的只读重探测（get_login_info / get_status / get_version_info）。
   * 断线时所有 probe/observed 证据已作废；新连接实例在对外宣告 wsConnected=true 之前先用 HTTP 重新确认只读能力，
   * 避免上层在重连瞬间看到一堆 unknown 的假阴性。只探测只读 action，写操作永不自动探测。
   */
  async _reprobeReadOnly() {
    if (this._stopped || !this.httpUrl) return;
    for (const action of PROBE_SAFE_ACTIONS) {
      if (this._stopped) return;
      try { await this.request(action, {}, { timeoutMs: Math.min(this.timeoutMs, 5000), __probe: true }); } catch { /* 单个探测失败只影响该项三态 */ }
    }
  }

  /**
   * 启动（连接）外部 OneBot 后端。
   * 步骤：解析配置（发现）→ 探活 get_login_info →（允许时）拉起已安装启动器 → 连接 WS。
   * 不会下载/复制任何后端文件；未安装 → QQ_RUNTIME_BACKEND_NOT_FOUND；
   * 已安装但未运行且未允许拉起 → QQ_RUNTIME_BACKEND_DISCONNECTED；
   * 启动器启动后等待超时 → QQ_RUNTIME_BACKEND_START_FAILED。
   */
  async start(options = {}) {
    if (this._starting) return fail(C.BACKEND_START_FAILED, 'QQ 协议后端正在启动中', '请等待上一次启动完成后再试。');
    const allowLaunch = options.allowLaunch === true || (options.allowLaunch === undefined && this.allowLaunch === true);
    const homeDir = options.homeDir ?? this.homeDir;
    const uin = options.uin ?? this.uin;
    this._stopped = false;
    this._starting = true;
    // 新一次启动 = 新连接实例：旧证据作废（声明保留），随后由 _probeLogin / core._probeIdentity 重新探测。
    this.invalidateCapabilities('backend-starting');
    this._lastHeartbeatAt = null;
    this._heartbeatStalled = false;
    try {
      let haveEndpoint = Boolean(this.httpUrl);
      let probe = null;

      if (!haveEndpoint && this.skipDiscovery) {
        return this._failStart(fail(
          C.BACKEND_NOT_FOUND,
          '尚未配置 OneBot HTTP 动作地址（httpUrl）',
          '请显式填写 httpUrl（LLBot 请在 LLBot WebUI 的 OneBot 11 插件里启用 HTTP 服务），然后重试。'
        ));
      }

      if (!haveEndpoint) {
        const d = await this._discoverInternal({ homeDir, uin, probe: true });
        this._lastDiscovery = d;
        if (d.ok) {
          if (d.reachable.length > 0) {
            this._adoptCandidate(d.reachable[0], d.connections);
            haveEndpoint = Boolean(this.httpUrl);
          } else {
            // 已安装但没探到可用的服务：先看是不是鉴权失败（token 不对时拉起后端也没用，必须给可行动的 AUTH_FAILED）
            const first = d.candidates[0];
            const authFail = d.candidates.find((c) => c.probeError === C.AUTH_FAILED);
            if (authFail) {
              return this._failStart(fail(
                C.AUTH_FAILED,
                `发现已安装的 OneBot 后端配置（uin=${authFail.uin}），但探活鉴权失败（${authFail.probeError}）`,
                '请检查后端 onebot_<uin>.json 里的 HTTP accessToken 是否与运行时读到的一致（必要时重新 discover），修正后重试。',
                { uin: authFail.uin }
              ));
            }
            if (!allowLaunch) {
              const pe = d.candidates.find((c) => c.probeError);
              return this._failStart(fail(C.BACKEND_DISCONNECTED, `发现已安装的 OneBot 后端配置（uin=${first.uin}），但服务未就绪（${pe?.probeError ?? 'probe_failed'}）`, '请先手动启动 OneBot 后端（或打开其 OneBot HTTP/WS 服务），或显式开启 allowLaunch 让运行时拉起已安装的启动器。', { uin: first.uin }));
            }
            this._adoptCandidate(first, d.connections);
            haveEndpoint = Boolean(this.httpUrl);
          }
        } else if (!allowLaunch) {
          return this._failStart(d);
        }
      }

      if (haveEndpoint) probe = await this._probeLogin();

      if (!probe || !probe.ok) {
        if (probe && probe.code === C.AUTH_FAILED) return this._failStart(probe);
        if (!allowLaunch) {
          if (!probe || probe.code === C.BACKEND_NOT_FOUND) return this._failStart(probe ?? fail(C.BACKEND_NOT_FOUND));
          return this._failStart(probe);
        }
        // 明确允许后，才尝试启动用户已安装的 launcher（找不到 → BACKEND_NOT_FOUND）
        const launch = await startInstalledBackend({
          homeDir, launcherPath: options.launcherPath ?? this.launcherPath, allowLaunch: true,
          spawnImpl: options.spawnImpl, detached: options.detached, env: options.env
        });
        if (!launch.ok) return this._failStart(launch);
        this._launchHandle = launch;
        this.path = launch.launcherPath;
        const waitMs = Number(options.launchWaitMs ?? this.launchWaitMs) || 20000;
        const deadline = Date.now() + waitMs;
        let last = null;
        let ok = false;
        while (Date.now() < deadline) {
          if (this._stopped) return this._failStart(fail(C.BACKEND_START_FAILED, '启动过程被取消', '请重新调用 start()。'));
          await sleep(150);
          if (!this.httpUrl) {
            const d2 = await this._discoverInternal({ homeDir, uin, probe: true });
            if (d2.ok && d2.reachable.length > 0) this._adoptCandidate(d2.reachable[0], d2.connections);
          }
          if (!this.httpUrl) { last = fail(C.BACKEND_DISCONNECTED); continue; }
          const p2 = await this._probeLogin();
          if (p2.ok) { probe = p2; ok = true; last = null; break; }
          last = p2;
          if (p2.code === C.AUTH_FAILED) break;
        }
        if (!ok) {
          return this._failStart(fail(C.BACKEND_START_FAILED, `已拉起后端启动器，但在 ${Math.round(waitMs / 1000)}s 内服务未就绪${last?.error ? `：${last.error}` : ''}`, '请查看后端日志确认是否已登录、端口是否变化，或稍后重试。', { launcherPath: launch.launcherPath }));
        }
      }

      this._applyLoginInfo(probe.data);
      this._state.connected = true;
      this._state.lastError = null;
      this._state.downReason = null;

      if (this.wsUrl) {
        const wsResult = await this._connectWs();
        if (!wsResult.ok) {
          this._state.lastError = { code: wsResult.code, error: wsResult.error, hint: wsResult.hint, at: Date.now() };
          this._state.downReason = wsResult.error;
          if (this.autoReconnect) this._scheduleReconnect();
        }
      }
      this._emitStatus();
      return { ok: true, data: this.getState() };
    } catch (err) {
      return this._failStart(fail(C.BACKEND_START_FAILED, `启动 QQ 协议后端时出错：${err?.message ?? String(err)}`, '请检查后端配置与日志后重试。'));
    } finally {
      this._starting = false;
    }
  }

  async stop() {
    this._stopped = true;
    this._generation += 1;
    this.invalidateCapabilities('backend-stopped');
    this._lastHeartbeatAt = null;
    this._heartbeatStalled = false;
    if (this._reconnectTimer) { clearTimeout(this._reconnectTimer); this._reconnectTimer = null; }
    this._reconnectAttempts = 0;
    const ws = this._ws;
    this._ws = null;
    if (ws) { try { ws.close(); } catch { /* ignore */ } }
    // 只终止由本适配器拉起的进程（managed）；不触碰用户自己启动的后端。
    if (this._launchHandle) {
      try { stopInstalledBackend(this._launchHandle); } catch { /* ignore */ }
      this._launchHandle = null;
    }
    this._state.connected = false;
    this._state.wsConnected = false;
    this._state.lastError = null;
    this._state.downReason = null;
    this._emitStatus();
    return { ok: true, data: this.getState() };
  }

  async restart(options = {}) {
    await this.stop();
    return this.start(options);
  }

  /* ---------------- WebSocket ---------------- */

  _onWsOpen(ws, gen) {
    this._ws = ws;
    this._state.wsConnected = true;
    this._state.lastError = null;
    this._state.downReason = null;
    this._reconnectAttempts = 0;
    this._emitStatus();
    const onMessage = (ev) => { if (gen !== this._generation) return; this._onWsData(ev && typeof ev === 'object' && 'data' in ev ? ev.data : ev); };
    const onClose = (ev) => { if (gen !== this._generation) return; this._onWsClosed(ws, ev); };
    const onError = () => { /* close 事件随后到达；这里吞掉避免未处理异常 */ };
    try {
      if (typeof ws.addEventListener === 'function') {
        ws.addEventListener('message', onMessage);
        ws.addEventListener('close', onClose);
        ws.addEventListener('error', onError);
      } else if (typeof ws.on === 'function') {
        ws.on('message', (data) => onMessage({ data }));
        ws.on('close', (code, reason) => onClose({ code, reason: String(reason ?? '') }));
        ws.on('error', onError);
      }
    } catch { /* ignore */ }
  }

  async _connectWs() {
    if (!this.wsUrl) return fail(C.INVALID_ARGUMENT, '未配置 OneBot WebSocket 地址（wsUrl）', '请在配置里提供 wsUrl，或让发现流程读取 onebot 配置里的 wsServers[0]。');
    const Impl = this.WebSocketImpl ?? globalThis.WebSocket;
    if (typeof Impl !== 'function') {
      return fail(C.UNSUPPORTED_CAPABILITY, '当前 Node 环境没有可用的 WebSocket 客户端（需要 Node >= 22 的全局 WebSocket）', '请升级到 Node >= 22，或通过 WebSocketImpl 注入 WebSocket 实现。');
    }
    const old = this._ws;
    this._ws = null;
    if (old) { try { old.close(); } catch { /* ignore */ } }
    const myGen = ++this._generation;
    let ws;
    try {
      ws = createWebSocket(Impl, buildWsUrl(this.wsUrl, this.wsToken), this.wsToken);
    } catch (err) {
      return fail(C.BACKEND_DISCONNECTED, `无法创建 OneBot WebSocket 连接（${this.wsUrl}）：${err?.message ?? String(err)}`, '请确认 wsUrl 合法且后端正在运行后重试。');
    }
    this._ws = ws;
    return new Promise((resolve) => {
      let settled = false;
      const finish = (r) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(r);
      };
      const timer = setTimeout(() => {
        try { ws.close(); } catch { /* ignore */ }
        if (this._ws === ws) this._ws = null;
        finish(fail(C.TIMEOUT, `连接 OneBot WebSocket 超时（${this.wsUrl}）`, '请确认后端已启动、wsUrl 端口正确后重试。'));
      }, this.wsConnectTimeoutMs);
      if (typeof timer.unref === 'function') timer.unref();
      const onOpen = () => {
        if (myGen !== this._generation) { try { ws.close(); } catch { /* ignore */ } finish(fail(C.ABORTED, 'WebSocket 连接已被更新的连接取代', undefined)); return; }
        this._onWsOpen(ws, myGen);
        finish({ ok: true, data: { wsUrl: this.wsUrl } });
      };
      const onError = () => {
        if (settled) return;
        if (this._ws === ws) this._ws = null;
        finish(fail(C.BACKEND_DISCONNECTED, `OneBot WebSocket 连接失败（${this.wsUrl}）`, '请确认后端已启动、wsUrl 端口正确且 accessToken 与后端一致；运行时会自动重连。'));
      };
      const onClose = (ev) => {
        if (settled) return;
        if (this._ws === ws) this._ws = null;
        finish(fail(C.BACKEND_DISCONNECTED, `OneBot WebSocket 在连接建立前被关闭（${this.wsUrl}${wsEventCode(ev)}）`, '请确认后端已启动、端口与 accessToken 正确；运行时会自动重连。'));
      };
      try {
        if (typeof ws.addEventListener === 'function') {
          ws.addEventListener('open', onOpen, { once: true });
          ws.addEventListener('error', onError, { once: true });
          ws.addEventListener('close', onClose, { once: true });
        } else if (typeof ws.on === 'function') {
          ws.on('open', onOpen);
          ws.on('error', onError);
          ws.on('close', (code) => onClose({ code }));
        } else {
          finish(fail(C.BACKEND_DISCONNECTED, 'WebSocket 实现不兼容：缺少 addEventListener/on', '请使用 Node >= 22 的全局 WebSocket，或注入兼容的 WebSocketImpl。'));
        }
      } catch (err) {
        finish(fail(C.BACKEND_DISCONNECTED, `注册 WebSocket 事件失败：${err?.message ?? String(err)}`, '请检查注入的 WebSocketImpl 是否兼容标准 WebSocket 接口。'));
      }
    });
  }

  _onWsClosed(ws, ev) {
    if (this._ws === ws) this._ws = null;
    this._state.wsConnected = false;
    if (this._stopped) return;
    // 连接实例失效：所有 probe/observed/negative 证据作废、generation 递增；显式声明保留。
    this.invalidateCapabilities('ws-closed');
    this._lastHeartbeatAt = null;
    this._heartbeatStalled = false;
    const reason = `OneBot WebSocket 连接断开（${this.wsUrl}${wsEventCode(ev)}）`;
    this._state.downReason = reason;
    this._state.lastError = { code: C.BACKEND_DISCONNECTED, error: reason, hint: '运行时会自动重连；请确认后端仍在运行。', at: Date.now() };
    this._emitStatus();
    this.emit('disconnect', { code: C.BACKEND_DISCONNECTED, error: reason, at: Date.now() });
    if (this.autoReconnect) this._scheduleReconnect();
  }

  _scheduleReconnect(delayOverride) {
    if (this._stopped || !this.autoReconnect || this._reconnectTimer) return;
    const delay = delayOverride ?? Math.min(this.reconnectDelayMs * Math.pow(2, Math.min(this._reconnectAttempts, 8)), this.maxReconnectDelayMs);
    this._reconnectAttempts += 1;
    this._reconnectTimer = setTimeout(async () => {
      this._reconnectTimer = null;
      if (this._stopped) return;
      try {
        if (this._ws) return;
        if (this.httpUrl) {
          const p = await this._probeLogin();
          if (p.ok) {
            this._applyLoginInfo(p.data);
            this._state.connected = true;
            this._state.lastError = null;
            this._state.downReason = null;
            this.emit('reconnect', { at: Date.now() });
            // 新连接实例：先重探测只读能力（在 wsConnected 对外可见之前），写操作不探测。
            await this._reprobeReadOnly();
          } else if (p.code === C.AUTH_FAILED) {
            this._state.connected = false;
          } else {
            this._state.connected = false;
          }
        }
        if (this._stopped) return;
        if (this.wsUrl) {
          const r = await this._connectWs();
          if (!r.ok) { this._emitStatus(); this._scheduleReconnect(); return; }
        } else {
          this._emitStatus();
        }
      } catch (err) {
        if (typeof process !== 'undefined' && process.env && process.env.QQ_RUNTIME_DEBUG) console.error('[qq-runtime] reconnect failed:', err && err.stack ? err.stack : err);
        this._scheduleReconnect();
      }
    }, delay);
    if (this._reconnectTimer && typeof this._reconnectTimer.unref === 'function') this._reconnectTimer.unref();
  }

  async _onWsData(data) {
    let text = null;
    if (typeof data === 'string') text = data;
    else if (data && typeof data === 'object' && typeof data.text === 'function') {
      try { text = await data.text(); } catch { return; }
    } else if (typeof Buffer !== 'undefined' && Buffer.isBuffer(data)) text = data.toString('utf8');
    else if (data instanceof ArrayBuffer) text = Buffer.from(data).toString('utf8');
    else if (ArrayBuffer.isView(data)) text = Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString('utf8');
    if (typeof text !== 'string') return;
    let msg;
    try { msg = JSON.parse(text); } catch { return; }
    if (!msg || typeof msg !== 'object') return;
    if (typeof msg.post_type === 'string') this._processEvent(msg);
    else if ('status' in msg || 'echo' in msg) this.emit('json', msg);
  }

  _processEvent(evt) {
    this._eventCount += 1;
    this._lastEventAt = Date.now();
    if (evt.post_type === 'meta_event' && evt.meta_event_type === 'heartbeat') {
      this._lastHeartbeatAt = Date.now();
      this._heartbeatStalled = false;
      if (evt.status && typeof evt.status.online === 'boolean') {
        this._state.online = evt.status.online;
        if (evt.status.online) this._state.connected = true;
      }
      // 只有后端真的给了 status.good 才写；缺失时保持 null/旧值，绝不伪造 true。
      if (evt.status && typeof evt.status.good === 'boolean') this._state.receiveHealthy = evt.status.good;
    } else if (evt.post_type === 'meta_event' && evt.meta_event_type === 'lifecycle') {
      if (evt.sub_type === 'connect') this._state.connected = true;
    } else if (evt.post_type === 'notice' && evt.notice_type === 'bot_status') {
      if (evt.sub_type === 'online') this._state.online = true;
      else if (evt.sub_type === 'offline') this._state.online = false;
    }
    this.emit('event', evt);
    this._emitStatus();
  }

  _emitStatus() {
    this.emit('status', this.getState());
  }

  /* ---------------- 请求 / 状态 ---------------- */

  async request(action, params = {}, opts = {}) {
    if (!this.httpUrl) {
      const f = fail(C.INVALID_ARGUMENT, '尚未配置 OneBot HTTP 地址（httpUrl）', '请传入 httpUrl，或先调用 discover()/start() 找到已安装的后端。');
      this._noteError(f);
      return f;
    }
    const r = await oneBotRequest({
      httpUrl: this.httpUrl,
      accessToken: this.httpToken,
      action, params,
      timeoutMs: opts.timeoutMs ?? this.timeoutMs,
      signal: opts.signal,
      fetchImpl: opts.fetchImpl ?? this.fetchImpl ?? undefined
    });
    // 三态记账：成功 → observed/probe supported；明确不支持 → unsupported；其余（超时/断线/鉴权/限流/畸形回包…）→ 不确定。
    this._recordCapabilityOutcome(action, r, opts && opts.__probe === true ? 'probe' : 'observed');
    if (r.ok) {
      this._state.connected = true;
      if (this._state.lastError) { this._state.lastError = null; this._state.downReason = null; }
      if (action === 'get_login_info') this._applyLoginInfo(r.data);
      else if (action === 'get_status') {
        if (typeof r.data?.online === 'boolean') this._state.online = r.data.online;
        if (typeof r.data?.good === 'boolean') this._state.receiveHealthy = r.data.good;
      }
      this._emitStatus();
    } else {
      this._noteError(r);
    }
    return r;
  }

  async loginInfo() {
    return this.request('get_login_info', {});
  }

  /** 同步状态快照（不含任何 token）。 */
  getState() {
    return {
      kind: this.kind,
      version: this.version,
      installed: Boolean(this.httpUrl || this.homeDir),
      managed: Boolean(this._launchHandle),
      path: this.path,
      connected: this._state.connected === true,
      wsConnected: this._state.wsConnected === true,
      loggedIn: this._state.loggedIn === true,
      selfId: this._state.selfId,
      nickname: this._state.nickname,
      online: this._state.online,
      receiveHealthy: this._state.receiveHealthy,
      lastError: this._state.lastError,
      downReason: this._state.downReason,
      httpUrl: this.httpUrl,
      wsUrl: this.wsUrl,
      eventCount: this._eventCount,
      lastEventAt: this._lastEventAt,
      lastHeartbeatAt: this._lastHeartbeatAt,
      heartbeatStalled: this._heartbeatStalled === true,
      capabilities: this.capabilities.slice()
    };
  }

  /** 心跳超时判定：收到过心跳 + WS 仍连着 + 超过 heartbeatTimeoutMs 没有新心跳。 */
  _isHeartbeatStalled(nowMs = Date.now()) {
    return this.wsUrl && this._state.wsConnected === true && this._lastHeartbeatAt !== null && (nowMs - this._lastHeartbeatAt) > this.heartbeatTimeoutMs;
  }

  async health() {
    let probe = null;
    if (this.httpUrl && !this._stopped) {
      probe = await oneBotRequest({
        httpUrl: this.httpUrl, accessToken: this.httpToken, action: 'get_login_info', params: {},
        timeoutMs: Math.min(this.timeoutMs, 5000), fetchImpl: this.fetchImpl ?? undefined
      });
      // 巡检探活同样是只读探测：记账，但不把超时/断线/鉴权失败当成 unsupported。
      this._recordCapabilityOutcome('get_login_info', probe, 'probe');
      if (probe.ok) { this._applyLoginInfo(probe.data); this._state.connected = true; if (this._state.lastError) { this._state.lastError = null; this._state.downReason = null; } }
    }
    // 心跳停但 TCP/WS 仍在：不能算健康；证据降级为 unknown（心跳超时 = 对端可能卡死，不确定）。
    if (!this._stopped && this._isHeartbeatStalled()) {
      if (!this._heartbeatStalled) {
        this._heartbeatStalled = true;
        this._state.receiveHealthy = false;
        this.invalidateCapabilities('heartbeat-timeout');
        this._emitStatus();
      }
    }
    const stalled = this._heartbeatStalled === true;
    const st = this.getState();
    const healthy = st.connected === true && st.loggedIn === true && st.online !== false && (!this.wsUrl || st.wsConnected === true) && !stalled;
    if (healthy) return { ok: true, healthy: true, ...st, code: null, error: null, hint: null };
    let f;
    if (this._stopped) f = fail(C.NOT_STARTED);
    else if (probe && !probe.ok) f = probe;
    else if (!st.connected) f = fail(C.BACKEND_DISCONNECTED);
    else if (!st.loggedIn) f = fail(C.LOGIN_REQUIRED);
    else if (st.online === false) f = fail(C.BACKEND_DISCONNECTED, 'QQ 账号当前离线', '请检查后端登录状态（可能被顶号或掉线），重新登录后重试。');
    else if (stalled) f = fail(C.BACKEND_DISCONNECTED, 'OneBot 后端心跳已停止（WebSocket/TCP 仍然连接）', '后端进程可能卡死或事件流已中断；请检查后端日志，必要时重启后端。心跳恢复后健康会自动恢复，也可调用 refreshCapabilities() 重新探测只读能力。');
    else f = fail(C.BACKEND_DISCONNECTED, 'OneBot WebSocket 未连接，无法接收事件', '运行时正在自动重连；请确认后端 WebSocket 服务已开启且 wsUrl/token 正确。');
    return { ...st, ...f, healthy: false };
  }
}

export default ExternalOneBotBackend;
