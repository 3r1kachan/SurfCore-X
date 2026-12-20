/**
 * minecraft 模块的接口实现。
 *
 * 原来在 plugins/surfcore/lib/index.js 里的 MC 常量、readJsonFileSafe / pidAlive /
 * fetchGameState / mcAgentPath 和 handleMc，2026-11-29 模块化时整块搬过来。
 * 内核不再知道 mc-agent 在哪、也不再读它的 pid 文件。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';

import { json, readBody } from '../../../lib/http-guard.js';
import { readQqConfig, readUnified } from '../../../lib/store.js';
import { callBridge } from '../../../lib/bridge.js';
import { STATE_DIR, findNodeExe } from '../../../lib/paths.js';

const getConfig = () => readQqConfig().config ?? {};

/** 内核 API 前缀（原本是 lib/index.js 的闭包常量），由模块 setup 注入。 */
let API_PREFIX = '/dsh-surfcore/api';
export function setApiPrefix(value) {
  const next = String(value ?? '').replace(/\/+$/, '');
  if (next) API_PREFIX = next;
}

const MC_PID_FILE = path.join(STATE_DIR, 'mc-agent.pid');
const MC_FOCUS_FILE = path.join(STATE_DIR, 'mc-focus.json');

/** 内核注入的活引用（目前只用到 mcAgentPath，留给以后扩展）。 */
let shared = {};
export function setShared(next) {
  shared = next && typeof next === 'object' ? next : {};
}

function readJsonFileSafe(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

function pidAlive(pid) {
  const n = Number(pid);
  if (!Number.isFinite(n) || n <= 0) return false;
  try { process.kill(n, 0); return true; } catch { return false; }
}

/**
 * mc-agent.mjs 的路径优先级：
 *   ① config.json 的 mc.agentPath（用户显式指定，最权威）
 *   ② 环境变量 MC_AGENT_PATH
 *   ③ 内核注入的 shared.mcAgentPath()（老机器把 mc-mcp 放在仓库外时用）
 *   ④ <当前工作目录>/mc-mcp/mc-agent.mjs（默认布局：和 DSH 工作区同级）
 * 2026-11-29：这里原来硬编码了开发机绝对路径，换机器/分享给别人就不成立。
 */
function mcAgentPath() {
  try {
    const p = String(readUnified()?.config?.mc?.agentPath ?? '').trim();
    if (p) return p;
  } catch { /* ignore */ }
  const fromEnv = String(process.env.MC_AGENT_PATH ?? '').trim();
  if (fromEnv) return fromEnv;
  try {
    const fromCore = String(shared?.mcAgentPath?.() ?? '').trim();
    if (fromCore) return fromCore;
  } catch { /* ignore */ }
  return path.join(process.cwd(), 'mc-mcp', 'mc-agent.mjs');
}

async function fetchGameState() {
  try {
    const r = await fetch('http://127.0.0.1:25580/state', { signal: AbortSignal.timeout(1500) });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}
 export async function handleMc(req, res, url) {
  const p = url.pathname;
  if (p === `${API_PREFIX}/mc/status` && req.method === 'GET') {
    const pid = Number(readJsonFileSafe(MC_PID_FILE)?.pid ?? 0);
    const focus = readJsonFileSafe(MC_FOCUS_FILE);
    const game = await fetchGameState();
    json(res, 200, {
      ok: true,
      agent: { pid: pidAlive(pid) ? pid : 0, alive: pidAlive(pid), path: mcAgentPath() },
      focus: focus && Number(focus.until) > Date.now() ? focus : null,
      game,
    });
    return;
  }
  if (p === `${API_PREFIX}/mc/start` && req.method === 'POST') {
    const body = JSON.parse((await readBody(req)) || '{}');
    const pid = Number(readJsonFileSafe(MC_PID_FILE)?.pid ?? 0);
    if (pidAlive(pid)) { json(res, 200, { ok: true, pid, already: true }); return; }
    const base = String(body.base ?? '').trim() || `http://${req.headers.host ?? '127.0.0.1'}`;
    const node = findNodeExe();
    // 不要 detached：Windows 上 detached 会新建控制台（闪窗）。windowsHide + unref 就够；
    // mc-agent 每次 DSH 重启后本来就要用新 base 重连，DSH 退出时它跟着退出也没关系。
    const child = spawn(node, [mcAgentPath(), `--base=${base}`], { stdio: 'ignore', windowsHide: true });
    child.unref();
    fs.mkdirSync(STATE_DIR, { recursive: true });
    fs.writeFileSync(MC_PID_FILE, JSON.stringify({ pid: child.pid, at: Date.now(), base }, null, 2));
    json(res, 200, { ok: true, pid: child.pid, base });
    return;
  }
  if (p === `${API_PREFIX}/mc/stop` && req.method === 'POST') {
    const pid = Number(readJsonFileSafe(MC_PID_FILE)?.pid ?? 0);
    if (pidAlive(pid)) {
      try { execFile('taskkill', ['/PID', String(pid), '/T', '/F'], () => {}); } catch { /* ignore */ }
    }
    try { fs.rmSync(MC_PID_FILE, { force: true }); } catch { /* ignore */ }
    json(res, 200, { ok: true });
    return;
  }
  json(res, 404, { ok: false, error: '未知 MC 操作' });
}
