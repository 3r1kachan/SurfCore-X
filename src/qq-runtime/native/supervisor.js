/**
 * W1-05 Native QQ worker —— 子进程 supervisor（真实子进程 + stdio IPC，仅离线/mock）。
 *
 * 生命周期：
 *   stopped ──start()──▶ starting ──握手成功──▶ ready
 *                            │                   │
 *                            └─失败/超时/崩溃──▶ faulted ◀── 协议违规/意外退出
 *   ready ──stop()──▶ stopping ──shutdown RPC → 等退出 → kill() → SIGKILL──▶ stopped
 *
 * 硬约束：
 *   - 用 process.execPath + 固定绝对 worker 路径 spawn，shell:false，最小 env（不继承 NODE_OPTIONS/凭据）。
 *   - worker 路径经 realpath 校验必须在仓库根目录内（fail closed）。
 *   - 只允许一个子进程（单实例）：重复 start 返回同一个 ready 句柄，不重复 spawn。
 *   - stop 只操作自己持有的 child 句柄（不按名字/通配符杀进程）；逐级 shutdown → kill() → SIGKILL。
 *   - generation 每次启动 +1；帧按 generation 过滤。
 *   - 任何失败都是 {ok:false, code, error, hint}，state 如实反映（不虚绿）。
 *
 * 不做自动重启：W1-05 验收是「offline 真状态 + stop 无孤儿」，崩了要看得见（faulted + lastError），
 * 由调用方显式 stop/start。
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  NATIVE_IPC_VERSION, NATIVE_IPC_METHODS as M, NATIVE_IPC_LIMITS, NATIVE_WORKER_CODES as W,
  NATIVE_WORKER_NAME, NATIVE_WORKER_MODE,
  isPlainObject, shortText, nativeFailure,
} from './action-map.js';
import { NativeIpcClient, JsonLineDecoder } from './ipc-client.js';
import { sanitizeWorkerEvent, sanitizeDiagnosticText } from './events.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..', '..', '..');
/** 默认 worker 入口：src/qq-native/worker/entry.js（与本文件同仓库、相对路径固定）。 */
export const DEFAULT_WORKER_PATH = path.resolve(HERE, '..', '..', 'qq-native', 'worker', 'entry.js');

/** 只传给子进程的最小环境变量白名单（Windows 需要 SystemRoot 等；不含 PATH/NODE_OPTIONS/任何令牌）。 */
const ENV_ALLOWLIST = Object.freeze([
  'SystemRoot', 'windir', 'SystemDrive', 'TEMP', 'TMP', 'TMPDIR', 'LANG', 'LC_ALL', 'NUMBER_OF_PROCESSORS', 'OS',
]);

export function buildMinimalEnv(extra = null) {
  const env = {};
  for (const key of ENV_ALLOWLIST) {
    const value = process.env[key];
    if (typeof value === 'string' && value.length > 0) env[key] = value;
  }
  if (extra && typeof extra === 'object') {
    for (const [key, value] of Object.entries(extra)) {
      if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(key) && typeof value === 'string') env[key] = value;
    }
  }
  return env;
}

/**
 * 校验 worker 入口：绝对路径 → 存在 → 普通文件 → realpath 必须位于 allowedRoot 内。
 * 返回 okResult({path: <realpath>}) 或结构化失败。任何符号链接逃逸都会被 realpath 拦住。
 */
export function validateWorkerPath(workerPath, allowedRoot = REPO_ROOT) {
  if (typeof workerPath !== 'string' || workerPath.trim() === '' || !path.isAbsolute(workerPath)) {
    return nativeFailure(
      W.WORKER_PATH_UNSAFE,
      'native worker 路径必须是绝对路径',
      '请传入 SurfCore-X 安装目录内 src/qq-native/worker/entry.js 的绝对路径。',
    );
  }
  let rootReal;
  try {
    rootReal = fs.realpathSync(allowedRoot);
  } catch (err) {
    return nativeFailure(W.WORKER_PATH_UNSAFE, `native worker 允许根目录不可用：${shortText(err)}`, '请检查 SurfCore-X 安装目录是否完整后重试。');
  }
  let real;
  try {
    real = fs.realpathSync(workerPath);
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      return nativeFailure(W.WORKER_PATH_MISSING, `native worker 文件不存在：${workerPath}`, '请确认安装包包含 src/qq-native/worker/entry.js（或重新安装 SurfCore-X）后重试。');
    }
    return nativeFailure(W.WORKER_PATH_UNSAFE, `native worker 路径无法解析：${shortText(err)}`, '请检查 worker 文件权限后重试。');
  }
  let stat;
  try {
    stat = fs.statSync(real);
  } catch (err) {
    return nativeFailure(W.WORKER_PATH_UNSAFE, `native worker 路径无法访问：${shortText(err)}`, '请检查 worker 文件权限后重试。');
  }
  if (!stat.isFile()) {
    return nativeFailure(W.WORKER_PATH_UNSAFE, 'native worker 路径不是普通文件', '请传入 src/qq-native/worker/entry.js 这个具体文件，而不是目录。');
  }
  const rel = path.relative(rootReal, real);
  const outside = rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel);
  if (outside) {
    return nativeFailure(
      W.WORKER_PATH_UNSAFE,
      `native worker 路径位于允许目录之外：${workerPath}`,
      `只允许启动 SurfCore-X 目录（${rootReal}）内的 worker 入口；请勿指向用户可写的任意脚本。`,
    );
  }
  return { ok: true, data: { path: real } };
}

function isSpawnResultFailure(result) {
  return !result || result.ok !== true || !result.data;
}

export class NativeWorkerSupervisor {
  constructor(options = {}) {
    const opts = options && typeof options === 'object' ? options : {};
    this.workerPath = opts.workerPath || DEFAULT_WORKER_PATH;
    this.allowedRoot = opts.allowedRoot || REPO_ROOT;
    this.execPath = opts.execPath || process.execPath;
    this.cwd = typeof opts.cwd === 'string' && opts.cwd ? opts.cwd : null;
    this.accountId = typeof opts.accountId === 'string' && opts.accountId ? opts.accountId : 'default';
    this.ipcVersion = opts.ipcVersion === undefined ? NATIVE_IPC_VERSION : opts.ipcVersion;
    this.limits = {
      ...NATIVE_IPC_LIMITS,
      ...(isPlainObject(opts.limits) ? opts.limits : {}),
      ...(Number.isFinite(opts.maxMessageBytes) ? { maxMessageBytes: opts.maxMessageBytes } : {}),
      ...(Number.isFinite(opts.maxPending) ? { maxPending: opts.maxPending } : {}),
    };
    this.requestTimeoutMs = Number.isFinite(opts.requestTimeoutMs) ? opts.requestTimeoutMs : this.limits.defaultRequestTimeoutMs;
    this.handshakeTimeoutMs = Number.isFinite(opts.handshakeTimeoutMs) ? opts.handshakeTimeoutMs : this.limits.handshakeTimeoutMs;
    this.stopTimeoutMs = Number.isFinite(opts.stopTimeoutMs) ? opts.stopTimeoutMs : this.limits.defaultStopTimeoutMs;
    this.shutdownRpcTimeoutMs = Number.isFinite(opts.shutdownRpcTimeoutMs) ? opts.shutdownRpcTimeoutMs : 800;
    this.shutdownGraceMs = Number.isFinite(opts.shutdownGraceMs) ? opts.shutdownGraceMs : 1000;
    this.killGraceMs = Number.isFinite(opts.killGraceMs) ? opts.killGraceMs : 1200;
    this.forceKillGraceMs = Number.isFinite(opts.forceKillGraceMs) ? opts.forceKillGraceMs : 800;
    this.env = buildMinimalEnv(isPlainObject(opts.env) ? opts.env : null);

    this._state = 'stopped';
    this._conn = null; // 当前连接（唯一子进程句柄）
    this._child = null;
    this._client = null;
    this._alive = false;
    this._pid = null;
    this._generation = 0;
    this._startedAt = null;
    this._handshakeInfo = null;
    this._lastError = null;
    this._exitInfo = null;
    this._stderr = '';
    this._startPromise = null;
    this._stopPromise = null;
    this._listeners = new Map();
    this._lastWorkerEvent = null;
    this._eventCount = 0;
  }

  // ── 事件（极简 emitter；on 返回取消函数） ───────────────────────────────
  on(event, fn) {
    if (typeof fn !== 'function') throw new TypeError('NativeWorkerSupervisor.on: listener 必须是函数');
    if (!this._listeners.has(event)) this._listeners.set(event, new Set());
    this._listeners.get(event).add(fn);
    return () => this.off(event, fn);
  }

  off(event, fn) {
    this._listeners.get(event)?.delete(fn);
    return this;
  }

  _emit(event, payload) {
    const set = this._listeners.get(event);
    if (!set) return;
    for (const fn of [...set]) {
      try { fn(payload); } catch { /* 监听者异常不影响 supervisor 状态机 */ }
    }
  }

  _setState(next) {
    if (this._state === next) return;
    this._state = next;
    this._emit('state', this.getState());
  }

  get state() { return this._state; }
  get generation() { return this._generation; }
  get alive() { return this._alive; }
  get pid() { return this._alive ? this._pid : null; }
  get handshake() { return this._handshakeInfo; }
  get lastError() { return this._lastError ? { ...this._lastError } : null; }

  isReady() {
    return this._state === 'ready' && this._alive && Boolean(this._conn) && this._conn.handshakeDone === true;
  }

  getState() {
    return {
      state: this._state,
      alive: this._alive,
      pid: this._alive ? this._pid : null,
      generation: this._generation,
      ipcVersion: this.ipcVersion,
      workerPath: this.workerPath,
      startedAt: this._startedAt,
      lastError: this._lastError ? { ...this._lastError } : null,
      exit: this._exitInfo ? { ...this._exitInfo } : null,
      handshake: this._handshakeInfo ? { ...this._handshakeInfo } : null,
      stderrTail: this._stderr ? sanitizeDiagnosticText(this._stderr, 400) : '',
      eventCount: this._eventCount,
    };
  }

  /** 把一个完整请求行写到 worker stdin（仅限当前连接）。 */
  _send(conn, text, callback) {
    try {
      if (this._conn !== conn || conn.exited || !conn.child?.stdin || conn.child.stdin.destroyed || conn.child.stdin.writableEnded) {
        callback?.(new Error('worker stdin 已关闭'));
        return;
      }
      conn.child.stdin.write(text, callback);
    } catch (err) {
      callback?.(err instanceof Error ? err : new Error('stdin-write-failed'));
    }
  }

  _appendStderr(conn, chunk) {
    if (this._conn !== conn) return;
    try {
      this._stderr += String(chunk);
      const max = Math.max(1024, this.limits.stderrTailBytes * 2);
      if (this._stderr.length > max) this._stderr = this._stderr.slice(-max);
    } catch { /* ignore */ }
  }

  _waitForExit(conn, timeoutMs) {
    if (conn.exited) return Promise.resolve(true);
    return new Promise((resolve) => {
      let settled = false;
      const onExit = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(true);
      };
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        conn.exitWaiters.delete(onExit);
        resolve(false);
      }, Math.max(1, timeoutMs));
      conn.exitWaiters.add(onExit);
    });
  }

  /** 逐级终止一个连接：kill()（SIGTERM）→ 等 → SIGKILL → 等；每次只针对该 child 句柄。 */
  _terminateConnection(conn) {
    if (!conn) return Promise.resolve(true);
    if (conn.exited) return Promise.resolve(true);
    if (conn.terminationPromise) return conn.terminationPromise;
    conn.terminationPromise = (async () => {
      try { conn.child.kill(); } catch { /* ESRCH 等由后续 exit/等待处理 */ }
      let exited = await this._waitForExit(conn, this.killGraceMs);
      if (exited) return true;
      try { conn.child.kill('SIGKILL'); } catch { /* ignore */ }
      exited = await this._waitForExit(conn, this.forceKillGraceMs);
      if (!exited) conn.terminationPromise = null;
      return exited;
    })();
    return conn.terminationPromise;
  }

  _handleProtocolViolation(conn, violation) {
    if (this._conn !== conn || conn.exited) return;
    const failure = violation?.failure || nativeFailure(
      W.IPC_PROTOCOL_VIOLATION,
      `native worker IPC 协议错误：${shortText(violation?.reason, 120)} ${shortText(violation?.detail, 200)}`,
      'worker 发出了无法识别的消息；请停止并重试启动 native worker。',
    );
    conn.forcedFailure = conn.forcedFailure || failure;
    this._lastError = conn.forcedFailure;
    try { conn.client?.close(conn.forcedFailure); } catch { /* ignore */ }
    try { conn.decoder?.reset(); } catch { /* ignore */ }
    if (this._state === 'ready' || this._state === 'starting') this._setState('faulted');
    void this._terminateConnection(conn);
  }

  _handleWorkerEvent(conn, raw) {
    if (this._conn !== conn || conn.exited) return;
    const clean = sanitizeWorkerEvent(raw, this.limits);
    if (!clean) return;
    this._eventCount += 1;
    this._lastWorkerEvent = clean;
    this._emit('event', clean);
  }

  _handleExit(conn, code, signal, error = null) {
    if (conn.exited) return;
    conn.exited = true;
    for (const waiter of [...conn.exitWaiters]) {
      try { waiter(); } catch { /* ignore */ }
    }
    conn.exitWaiters.clear();
    if (this._conn !== conn) return;

    this._alive = false;
    this._child = null;
    this._client = null;
    this._pid = null;

    const expected = conn.expectedExit === true;
    const failure = conn.forcedFailure || nativeFailure(
      W.WORKER_EXITED,
      `native worker 进程已退出（code=${code ?? 'null'}, signal=${signal ?? 'null'}）${error ? `：${shortText(error)}` : ''}`,
      '请检查 native 状态后重试启动；若反复崩溃，请附带脱敏后的 worker 诊断日志反馈。',
    );
    try { conn.client?.close(failure); } catch { /* ignore */ }
    try { conn.decoder?.reset(); } catch { /* ignore */ }

    const info = {
      generation: conn.generation,
      pid: conn.pid ?? null,
      code: code ?? null,
      signal: signal ?? null,
      expected,
      at: Date.now(),
    };
    this._exitInfo = info;
    if (expected) {
      this._emit('exit', info);
      return;
    }
    this._lastError = failure;
    if (this._state !== 'stopped') this._setState('faulted');
    this._emit('exit', info);
  }

  _handleChildError(conn, err) {
    if (this._conn !== conn || conn.exited) return;
    if (conn.child?.pid === undefined) {
      // 根本没 spawn 起来：没有 exit 事件也要收尾（否则 start 的握手只能干等超时）。
      this._handleExit(conn, null, null, err);
      return;
    }
    // 已 spawn 成功后的 'error' 通常是 kill 的 ESRCH 等：记入 forcedFailure，等 exit 收尾。
    conn.forcedFailure = conn.forcedFailure || nativeFailure(
      W.WORKER_START_FAILED,
      `native worker 子进程错误：${shortText(err)}`,
      '请检查 Node 可执行文件、worker 文件权限后重试启动。',
    );
    this._lastError = conn.forcedFailure;
    try { conn.client?.close(conn.forcedFailure); } catch { /* ignore */ }
  }

  /**
   * 启动子进程并完成 IPC 握手。幂等：已 ready 返回现有状态（同一 pid/generation）；
   * 启动中再次调用返回同一个 promise；不会重复 spawn。
   * 返回 {ok:true,data:<supervisor state>} 或结构化失败（state 变 faulted + lastError）。
   */
  start() {
    if (this._startPromise) return this._startPromise;
    const promise = (async () => {
      if (this._stopPromise) {
        try { await this._stopPromise; } catch { /* ignore */ }
      }
      if (this.isReady()) return { ok: true, data: this.getState() };
      return this._doStart();
    })().finally(() => {
      if (this._startPromise === promise) this._startPromise = null;
    });
    this._startPromise = promise;
    return promise;
  }

  async _doStart() {
    // 1) 路径/可执行文件校验（在 spawn 之前 fail closed）
    const validated = validateWorkerPath(this.workerPath, this.allowedRoot);
    if (validated.ok !== true) {
      this._lastError = validated;
      this._setState('faulted');
      return { ...validated };
    }
    if (typeof this.execPath !== 'string' || !path.isAbsolute(this.execPath)) {
      const failure = nativeFailure(W.WORKER_START_FAILED, 'native worker 的 Node 可执行文件路径必须是绝对路径', '请使用当前 SurfCore-X 运行的 Node（process.execPath）或重新安装后重试。');
      this._lastError = failure;
      this._setState('faulted');
      return failure;
    }
    // 1.5) 已有存活子进程却不在 ready（例如上次 stop 超时失败、state=faulted）：
    //      绝不能再 spawn 一个新 worker 覆盖句柄（会丢旧句柄→孤儿）。必须先成功 stop。
    if (this._conn && !this._conn.exited) {
      const failure = nativeFailure(
        W.WORKER_UNAVAILABLE,
        `已有 native worker 子进程仍在运行（pid=${this._conn.pid ?? 'unknown'}，state=${this._state}），不能重复启动`,
        '请先执行 stop() 并确认返回 ok；若 stop 失败，请按提示结束残留的该 pid 进程后重试。',
      );
      this._lastError = failure;
      return failure;
    }

    const workerFile = validated.data.path;
    const generation = this._generation + 1;
    this._generation = generation;
    this._lastError = null;
    this._exitInfo = null;
    this._handshakeInfo = null;
    this._stderr = '';
    this._setState('starting');
    this._startedAt = Date.now();

    // 2) 真实 spawn：shell:false，最小 env，固定绝对入口
    let child;
    try {
      child = spawn(this.execPath, [workerFile], {
        cwd: this.cwd || path.dirname(workerFile),
        env: this.env,
        stdio: ['pipe', 'pipe', 'pipe'],
        shell: false,
        windowsHide: true,
      });
    } catch (err) {
      const failure = nativeFailure(W.WORKER_START_FAILED, `无法创建 native worker 子进程：${shortText(err)}`, '请检查 Node 可执行文件与 worker 文件是否可运行后重试。');
      this._lastError = failure;
      this._setState('faulted');
      return failure;
    }

    const conn = {
      child, generation, pid: Number.isFinite(child.pid) ? child.pid : null,
      client: null, decoder: null, expectedExit: false, exited: false, exitWaiters: new Set(),
      forcedFailure: null, handshakeDone: false, terminationPromise: null,
    };
    this._conn = conn;
    this._child = child;
    this._alive = true;
    this._pid = conn.pid;

    child.once('exit', (code, signal) => this._handleExit(conn, code, signal));
    child.once('error', (err) => this._handleChildError(conn, err));
    child.stderr?.on('data', (chunk) => this._appendStderr(conn, chunk));
    // 子进程管道错误不能变成宿主未捕获异常（EPIPE 很常见：worker 刚崩时宿主还在写）
    child.stdin?.on('error', () => {});
    child.stdout?.on('error', () => {});
    child.stderr?.on('error', () => {});

    const client = new NativeIpcClient({
      generation,
      limits: this.limits,
      timeoutMs: this.requestTimeoutMs,
      send: (text, cb) => this._send(conn, text, cb),
      onEvent: (raw) => this._handleWorkerEvent(conn, raw),
      onProtocolViolation: (v) => this._handleProtocolViolation(conn, v),
    });
    conn.client = client;
    this._client = client;

    conn.decoder = new JsonLineDecoder({
      maxBytes: this.limits.maxMessageBytes,
      onFrame: (frame) => { if (this._conn === conn && !conn.exited) conn.client?.handleMessage(frame); },
      onViolation: (v) => {
        this._handleProtocolViolation(conn, {
          reason: v.reason,
          detail: v.detail,
          failure: nativeFailure(
            W.IPC_PROTOCOL_VIOLATION,
            `native worker IPC 协议错误（${v.reason}）：${shortText(v.detail, 240)}`,
            'worker 返回了无法识别的消息；已终止该 worker，请重试启动。',
          ),
        });
      },
    });
    child.stdout?.on('data', (chunk) => { if (this._conn === conn) conn.decoder.push(chunk); });

    // 3) 握手（首个请求必须 worker.handshake，带 ipcVersion 协商）
    const handshakeResult = await client.request(
      M.HANDSHAKE,
      { ipcVersion: this.ipcVersion, accountId: this.accountId },
      { timeoutMs: this.handshakeTimeoutMs },
    );

    const settleFailedStart = async (failure) => {
      const f = failure && typeof failure === 'object' ? failure : nativeFailure(W.WORKER_START_FAILED, 'native worker 启动失败', '请稍后重试启动；若仍失败请附诊断日志反馈。');
      if (!this._lastError) this._lastError = f;
      // 启动失败后是我们主动终止它的：把原始失败钉在 conn 上，避免随后 _handleExit 把
      // lastError 覆盖成笼统的 WORKER_EXITED（例如 ipcVersion 不匹配应保留 IPC_VERSION_MISMATCH）。
      if (!conn.forcedFailure) conn.forcedFailure = f;
      const stopped = await this._terminateConnection(conn);
      if (this._conn === conn || !conn.exited) {
        if (!stopped && !conn.exited) {
          const stopFailure = nativeFailure(
            W.WORKER_STOP_FAILED,
            `native worker 启动失败后仍无法终止子进程（pid=${conn.pid ?? 'unknown'}）`,
            `请在任务管理器中结束 pid=${conn.pid ?? '未知'} 的 node 进程后重试，并反馈该问题。`,
          );
          this._lastError = stopFailure;
          this._setState('faulted');
          return stopFailure;
        }
        if (this._conn === conn) this._setState('faulted');
      }
      if (this._state === 'starting') this._setState('faulted');
      return { ...this._lastError };
    };

    if (this._conn !== conn || conn.exited || client.closed || conn.forcedFailure) {
      return settleFailedStart(conn.forcedFailure || this._lastError || handshakeResult);
    }
    if (handshakeResult.ok !== true) {
      return settleFailedStart(handshakeResult);
    }

    const info = handshakeResult.data;
    const why = !isPlainObject(info) ? '回包不是对象'
      : info.ready !== true ? 'ready 不为 true'
        : info.ipcVersion !== this.ipcVersion ? `ipcVersion=${shortText(info.ipcVersion, 20)} 与请求的 ${this.ipcVersion} 不一致`
          : info.worker !== NATIVE_WORKER_NAME ? `worker=${shortText(info.worker, 40)} 不是 ${NATIVE_WORKER_NAME}`
            : info.mode !== NATIVE_WORKER_MODE ? `mode=${shortText(info.mode, 40)} 不是 ${NATIVE_WORKER_MODE}（W1-05 只接受离线 mock worker）`
              : (conn.pid !== null && info.pid !== conn.pid) ? `回包 pid=${shortText(info.pid, 20)} 与实际子进程 pid=${conn.pid} 不一致`
                : null;
    if (why) {
      const failure = nativeFailure(W.WORKER_START_FAILED, `native worker 握手回包不合法：${why}`, '宿主与 worker 可能不是同一版本；请整体重装 SurfCore-X 后重试启动。');
      return settleFailedStart(failure);
    }

    // 4) 握手成功 → ready（再次确认没有在读响应后的同一 tick 内被退出/违规）
    if (this._conn !== conn || conn.exited || client.closed) {
      return settleFailedStart(conn.forcedFailure || this._lastError || nativeFailure(W.WORKER_START_FAILED, 'native worker 在握手完成时已经退出', '请重试启动；若反复失败请附 worker 诊断日志。'));
    }
    conn.handshakeDone = true;
    this._handshakeInfo = {
      ipcVersion: info.ipcVersion, ready: true, worker: info.worker, mode: info.mode, pid: info.pid,
      protocolVersion: typeof info.protocolVersion === 'string' ? info.protocolVersion : null,
      backendVersion: typeof info.backendVersion === 'string' ? info.backendVersion : null,
      supportedActions: Array.isArray(info.supportedActions) ? info.supportedActions.filter((x) => typeof x === 'string').slice(0, 32) : [],
      maxMessageBytes: Number.isFinite(info.maxMessageBytes) ? info.maxMessageBytes : null,
      handshakeAt: Number.isFinite(info.handshakeAt) ? info.handshakeAt : null,
    };
    this._lastError = null;
    this._setState('ready');
    this._emit('ready', { generation, pid: conn.pid, handshake: { ...this._handshakeInfo } });
    return { ok: true, data: this.getState() };
  }

  /**
   * 发一个 RPC 到已握手的 worker。未就绪直接返回 WORKER_UNAVAILABLE 失败（不 spawn、不排队）。
   */
  request(method, params = {}, options = {}) {
    if (!this.isReady() || !this._client || this._client.closed) {
      return Promise.resolve(nativeFailure(
        W.WORKER_UNAVAILABLE,
        `native worker 未就绪（state=${this._state}），无法执行 ${shortText(method, 60)}`,
        this._state === 'faulted'
          ? 'worker 已异常退出或失败；请查看 native 状态/错误后重试「启动」。'
          : '请先启动 native worker，再重试该操作。',
      ));
    }
    return this._client.request(method, params, { timeoutMs: this.requestTimeoutMs, ...options });
  }

  /**
   * 停止并确认子进程退出（幂等）。只操作自己 spawn 的 child 句柄：
   *   优雅 shutdown RPC → 等 exit → child.kill()（SIGTERM）→ 等 exit → SIGKILL → 等 exit。
   * 全部超时仍存活则如实返回 WORKER_STOP_FAILED（不谎报 stopped）。
   */
  stop() {
    if (this._stopPromise) return this._stopPromise;
    const promise = (async () => {
      const pendingStart = this._startPromise;
      if (pendingStart) {
        try { await pendingStart; } catch { /* ignore */ }
      }
      return this._doStop();
    })().finally(() => {
      if (this._stopPromise === promise) this._stopPromise = null;
    });
    this._stopPromise = promise;
    return promise;
  }

  async _doStop() {
    const conn = this._conn;
    if (!conn || conn.exited) {
      this._conn = null;
      this._alive = false;
      this._handshakeInfo = null;
      this._lastError = null;
      this._setState('stopped');
      return { ok: true, data: { stopped: true, state: 'stopped', generation: this._generation, pid: null, exit: this._exitInfo ? { ...this._exitInfo } : null } };
    }

    this._setState('stopping');
    conn.expectedExit = true;

    // 1) 先走应用层 shutdown RPC（写入成功 → worker 回完响应后自行 exit(0)）
    if (conn.handshakeDone && conn.client && !conn.client.closed) {
      try {
        await conn.client.request(M.SHUTDOWN, {}, { timeoutMs: this.shutdownRpcTimeoutMs });
      } catch { /* 失败也继续走后续终止步骤 */ }
    }
    let exited = await this._waitForExit(conn, this.shutdownGraceMs);

    // 2) 仍未退出：只杀自己持有的 child 句柄（默认 SIGTERM；Windows 上是 TerminateProcess）
    if (!exited) {
      try { conn.child.kill(); } catch { /* ignore */ }
      exited = await this._waitForExit(conn, this.killGraceMs);
    }
    // 3) 最后手段：SIGKILL（仍然只针对该 pid 的 child 句柄，绝不按名字/通配符杀）
    if (!exited) {
      try { conn.child.kill('SIGKILL'); } catch { /* ignore */ }
      exited = await this._waitForExit(conn, this.forceKillGraceMs);
    }

    if (!exited) {
      const failure = nativeFailure(
        W.WORKER_STOP_FAILED,
        `native worker（pid=${conn.pid ?? 'unknown'}）在停止预算内没有退出，仍可能存活`,
        `请稍后重试停止；若仍失败，请在任务管理器中手动结束 pid=${conn.pid ?? '未知'} 的 node 进程后重试，并反馈该问题。`,
      );
      this._lastError = failure;
      conn.expectedExit = false;
      this._setState('faulted');
      return failure;
    }

    this._conn = null;
    this._handshakeInfo = null;
    this._lastError = null;
    this._setState('stopped');
    return {
      ok: true,
      data: {
        stopped: true, state: 'stopped', generation: conn.generation, pid: conn.pid ?? null,
        exit: this._exitInfo ? { ...this._exitInfo } : null,
      },
    };
  }

  /** 停止并清空监听者（dispose 之后这个 supervisor 不再使用）。 */
  async dispose() {
    const r = await this.stop();
    this._listeners.clear();
    return r;
  }
}

export function createNativeWorkerSupervisor(options = {}) {
  return new NativeWorkerSupervisor(options);
}
