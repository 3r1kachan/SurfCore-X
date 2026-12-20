// 桥接 · 桌宠专注 + SnowLuma 健康探测（阶段 3：从 bridge.js 的 main() 搬出）
//
// 为什么单独一层：这两组函数只依赖「只读配置 + 一个可变健康快照 + 两条日志回调」，
// 与消息收发、会话、唤醒都无关。搬出来后 main() 不再被这些轮询细节占位置。
//
// 装配方式：main() 里 createTelemetryDomain({ ... }) 注依赖；缺依赖立刻抛错（不要静默）。

import path from 'node:path';
import os from 'node:os';

const DEPS = [
  'cfg', 'log', 'health', 'readJsonSafe', 'noteReceiveHealth', 'setAccountOnline',
  'silenceWarnMs', 'statusPollMs',
];

export function createTelemetryDomain(deps = {}) {
  const missing = DEPS.filter((k) => deps[k] === undefined);
  if (missing.length) throw new Error('telemetry 域缺少依赖：' + missing.join(', '));
  const { cfg, log, health, readJsonSafe, noteReceiveHealth, setAccountOnline, silenceWarnMs, statusPollMs, fetchImpl = globalThis.fetch, qqEngine = null } = deps;

  let snowlumaWatchStarted = false;
  const SNOWLUMA_SILENCE_WARN_MS = silenceWarnMs;
  const SNOWLUMA_STATUS_POLL_MS = statusPollMs;

const PET_FOCUS_FILE = path.join(
  String(process.env.DSH_HOME || '').trim() || path.join(os.homedir(), '.dsh'),
  'surfcore', 'pet', 'focus.json',
);
let petFocusCache = { at: 0, enabled: false };
let petFocusLogAt = 0;
function petFocusEnabled() {
  if (Date.now() - petFocusCache.at < 10_000) return petFocusCache.enabled;
  let enabled = false;
  try {
    const raw = readJsonSafe(PET_FOCUS_FILE, null);
    enabled = raw?.enabled === true;
  } catch {}
  petFocusCache = { at: Date.now(), enabled };
  return enabled;
}
function logPetFocusSkip() {
  if (Date.now() - petFocusLogAt < 30 * 60_000) return;
  petFocusLogAt = Date.now();
  log('[目的] 专注模式开着：暂停自动主动搭话（QQ / 桌宠都不会发；手动试一次仍可用）');
}


/** 供 /api/status 与控制台使用的只读快照。 */
function snowlumaHealthSnapshot() {
  const now = Date.now();
  const agoMs = health.lastPacketAt ? now - health.lastPacketAt : null;
  const silent = health.lastPacketAt > 0 && agoMs > SNOWLUMA_SILENCE_WARN_MS;
  // 只有 SnowLuma **明确自报** good=false 才算"确认坏了"（接收链路）。
  // 「静默」只能说明连它的进程/WS 都没动静了 —— 那是**另一个**故障面，措辞必须分开。
  const confirmed = health.good === false;
  let hint = null;
  if (confirmed) {
    hint = 'SnowLuma 自报接收链路异常（good=false）：它的 [Hook] 收不到 QQ 客户端的数据，'
      + '消息进不来。这不是桥接的问题。请查看 SnowLuma 的 logs/snowluma-*.log 里的 [Hook] 行'
      + '（receive path stale / process enumeration timed out），并考虑升级 SnowLuma。';
  } else if (silent) {
    hint = `已连接但 ${Math.round(agoMs / 60000)} 分钟没有收到任何事件包（连 30 秒一次的心跳都没有）。`
      + '这说明 SnowLuma 的 OneBot 服务/进程本身可能已经卡住或不在了，而不只是收不到 QQ 数据；'
      + '请直接查看 SnowLuma 的 logs/snowluma-*.log。';
  }
  return {
    // 只读 health.connected（由 bot 的 open/close 维护），**不要**在这里引用
    // `bot`：它在本闭包里声明得晚得多（`const`，TDZ），一旦有人把本函数提前调用就会
    // 抛 "Cannot access 'bot' before initialization"。
    connected: health.connected,
    accountOnline: health.accountOnline,
    good: health.good,
    goodSource: health.goodSource || null,
    goodError: health.goodError || null,
    lastPacketAgoMs: agoMs,
    lastPacketKind: health.lastPacketKind || null,
    silent,
    degraded: confirmed || silent,
    hint,
    // 最近一次被能力门控拒绝的 QQ 发送（由 main.js 的 applySendFailureLedger 写入 health）。
    // 只读：只读取 health 字段，不触发任何副作用；正常发送不会覆盖这些字段。
    lastCapabilityFailAt: health.lastCapabilityFailAt || null,
    lastCapabilityError: health.lastCapabilityError || null,
    lastCapabilityErrorCode: health.lastCapabilityErrorCode || null,
    lastCapabilityErrorHint: health.lastCapabilityErrorHint || null,
    lastCapabilityErrorAction: health.lastCapabilityErrorAction || null,
  };
}

/** 边沿触发地告警/恢复，避免每轮探测都刷一行日志。 */
function reportSnowlumaHealth() {
  const snap = snowlumaHealthSnapshot();
  if (snap.degraded && !health.degraded) {
    health.degraded = true;
    health.reason = snap.hint ?? '';
    log(`⚠️ SnowLuma 上游不健康：${snap.hint}`);
    log('   这不是桥接的问题：桥接没有任何原生/注入面，也不控制 SnowLuma 或 QQ。');
    log('   排查：SnowLuma 的 logs/snowluma-*.log 里搜 [Hook]（看是否有 "receive path stale" 或 "process enumeration timed out"）。');
  } else if (!snap.degraded && health.degraded) {
    health.degraded = false;
    health.reason = '';
    log('✅ SnowLuma 上游已恢复正常（good≠false 且事件包在流动）');
  }
}

/**
 * 问一次 SnowLuma 的 `get_status`：账号在不在线、它自评的接收链路是否健康。
 *
 * ⚠️ 必须用 `get_status` —— `get_login_info` 只返回 `{ user_id, nickname }`，
 *    从它身上取 good 会永远拿到 undefined（而且不会报错，见上方长注释）。
 *    这里只是**兜底轮询**：主路径是每 30 秒一次的心跳（免费，见 onEvent）。
 */
async function pollSnowlumaStatus() {
  try {
    let data;
    if (qqEngine && typeof qqEngine.request === 'function') {
      // 统一入口：qq.backend 缺省 legacy-snowluma 时等价于原来的 POST /get_status。
      data = await qqEngine.request('get_status', {}, { timeoutMs: 8000 });
    } else {
      // 兼容独立调用（单测）未注入 qqEngine 的情况：保留原直连实现。
      const httpUrl = String(cfg.snowluma?.httpUrl || 'http://127.0.0.1:3000').replace(/\/+$/, '');
      const res = await fetchImpl(`${httpUrl}/get_status`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(cfg.snowluma?.accessToken ? { authorization: `Bearer ${cfg.snowluma.accessToken}` } : {}),
        },
        body: '{}',
        signal: AbortSignal.timeout(8000),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || body.status !== 'ok') {
        health.goodError = `HTTP ${res.status}${body?.wording ? ` ${body.wording}` : ''}`;
      } else {
        data = body.data;
      }
    }
    if (data !== undefined) {
      noteReceiveHealth(data?.good, 'get_status');
      if (typeof data?.online === 'boolean') setAccountOnline(data.online, 'get_status');
    }
  } catch (error) {
    health.goodError = error?.message ?? String(error);
  }
  health.goodCheckedAt = Date.now();
  reportSnowlumaHealth();
}

function startSnowlumaWatch() {
  if (snowlumaWatchStarted) return;
  snowlumaWatchStarted = true;
  // 首次延后一点，避免与启动时的连接/自愈抢时序
  setTimeout(() => { void pollSnowlumaStatus(); }, 5000);
  setInterval(() => { void pollSnowlumaStatus(); }, SNOWLUMA_STATUS_POLL_MS);
  // 边沿告警的兜底心跳：主信号（心跳 status.good）到达时会立刻评估，这里只防"心跳也没了"
  setInterval(reportSnowlumaHealth, 30_000);
}

  return {
    petFocusEnabled,
    logPetFocusSkip,
    snowlumaHealthSnapshot,
    reportSnowlumaHealth,
    pollSnowlumaStatus,
    startSnowlumaWatch,
  };
}
