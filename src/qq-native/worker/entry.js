/**
 * W1-05 Native QQ worker —— 子进程入口。
 *
 * 由 supervisor 用 `process.execPath entry.js`（shell:false）启动。
 * 进程只做三件事：
 *   stdin  —— 读宿主帧 → IpcServer（校验/握手/限流/deadline）
 *   stdout —— 只写协议帧（一行一个 JSON），绝不 console.log
 *   stderr —— 只写简短诊断（不含凭据）
 *
 * 离线约束：本进程只使用 MockNativeProtocolDriver（in-process NativeQQBackend 的默认驱动），
 * 不 import 网络模块，不读 env 里的任何令牌。
 *
 * 作为模块被 import 时不会启动 stdin 监听（方便测试 createWorkerRuntime）。
 */

import process from 'node:process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createWorkerRouter } from './rpc-router.js';
import { IpcServer } from './ipc-server.js';
import { shortText } from '../../qq-runtime/native/action-map.js';

function safeBackendState(backend) {
  let s = {};
  try { s = backend.getState() || {}; } catch { s = {}; }
  return {
    sessionState: typeof s.sessionState === 'string' ? s.sessionState : null,
    online: s.online === true,
    loggedIn: s.loggedIn === true,
    connected: s.connected === true,
    eventCount: Number.isFinite(s.eventCount) ? s.eventCount : 0,
    lastEventAt: Number.isFinite(s.lastEventAt) ? s.lastEventAt : null,
  };
}

/**
 * 组装一个 worker 运行时（不绑定真实 exit）。测试可直接注入 stdin/stdout 或只拿 server。
 * 只会转发脱敏的 status/session 事件；qr/event 等留给后续阶段的 DTO，不在 W1-05 透出。
 */
export function createWorkerRuntime({
  stdin = process.stdin,
  stdout = process.stdout,
  limits = {},
  now = () => Date.now(),
  exit = null,
} = {}) {
  let backend = null;
  let server = null;
  let exited = false;

  const requestExit = (code = 0, reason = 'exit') => {
    if (exited) return;
    exited = true;
    try { server?.close(); } catch { /* ignore */ }
    try { stdin?.pause?.(); } catch { /* ignore */ }
    try { exit?.(code, reason); } catch { /* ignore */ }
  };

  const router = createWorkerRouter({
    limits,
    now,
    onBackend: (b) => {
      backend = b;
      const forward = (type) => {
        try { server?.emitEvent(type, safeBackendState(b)); } catch { /* ignore */ }
      };
      try { b.on('status', () => forward('status')); } catch { /* ignore */ }
      try { b.on('session', () => forward('session')); } catch { /* ignore */ }
    },
  });

  server = new IpcServer({
    router,
    limits,
    now,
    write: (text, callback) => {
      try {
        stdout.write(text, callback);
      } catch (err) {
        callback?.(err instanceof Error ? err : new Error('stdout-write-failed'));
      }
    },
    onViolation: (violation) => {
      try { process.stderr.write(`[qq-native-worker] ipc violation: ${shortText(violation?.reason, 80)}\n`); } catch { /* ignore */ }
    },
    onShutdown: () => requestExit(0, 'shutdown-rpc'),
  });

  const onData = (chunk) => {
    try { server.push(chunk); } catch { requestExit(1, 'decode-error'); }
  };
  const onEnd = () => requestExit(0, 'stdin-end');
  const onClose = () => requestExit(0, 'stdin-close');
  const onError = () => requestExit(1, 'stream-error');

  stdin.on('data', onData);
  stdin.on('end', onEnd);
  stdin.on('close', onClose);
  stdin.on('error', onError);
  stdout.on?.('error', onError);

  const dispose = () => {
    if (exited) return;
    exited = true;
    try { stdin.off?.('data', onData); } catch { /* ignore */ }
    try { stdin.off?.('end', onEnd); } catch { /* ignore */ }
    try { stdin.off?.('close', onClose); } catch { /* ignore */ }
    try { stdin.off?.('error', onError); } catch { /* ignore */ }
    try { stdout.off?.('error', onError); } catch { /* ignore */ }
    try { server.close(); } catch { /* ignore */ }
  };

  return {
    server,
    router,
    get backend() { return backend; },
    get exited() { return exited; },
    requestExit,
    dispose,
  };
}

function isMainModule() {
  try {
    if (!process.argv[1]) return false;
    const a = path.resolve(process.argv[1]).toLowerCase();
    const b = path.resolve(fileURLToPath(import.meta.url)).toLowerCase();
    return a === b;
  } catch {
    return false;
  }
}

function main() {
  const fatal = (err) => {
    try { process.stderr.write(`[qq-native-worker] fatal: ${shortText(err, 300)}\n`); } catch { /* ignore */ }
    process.exit(1);
  };
  process.on('uncaughtException', fatal);
  process.on('unhandledRejection', fatal);

  const runtime = createWorkerRuntime({
    exit: (code) => {
      try { process.stdin.pause(); } catch { /* ignore */ }
      process.exit(code ?? 0);
    },
  });

  const stop = () => {
    runtime.dispose();
    process.exit(0);
  };
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
  process.on('disconnect', stop);
}

if (isMainModule()) main();
