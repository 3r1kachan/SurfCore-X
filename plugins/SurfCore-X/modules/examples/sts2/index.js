/**
 * 模板模块：启动一个外部程序（默认不会真的启动任何东西）。
 *
 * 演示三件事：
 *   1. POST 路由 + 读请求体（ctx 里没有 readBody，用 lib/modules/http.js）
 *   2. 失败一定要给 {ok:false, code, error, hint}——设置页会把 hint 直接显示给用户
 *   3. 危险动作（启动进程）只在显式配置了路径、且用户点了按钮时才做
 */
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { json, readJsonBody, wrap } from '../../../lib/modules/http.js';

/** 记住上一次启动的 pid（只在本进程有效；重启后靠 pidAlive 判断） */
let lastPid = 0;
let lastStartedAt = '';

function pidAlive(pid) {
  const n = Number(pid);
  if (!Number.isFinite(n) || n <= 0) return false;
  try { process.kill(n, 0); return true; } catch { return false; }
}

function fail(res, status, code, error, hint) {
  json(res, status, { ok: false, code, error, hint });
}

export async function setup(ctx) {
  ctx.route('GET', '/status', wrap(async (req, res) => {
    const cfg = ctx.config.get();
    json(res, 200, {
      ok: true,
      module: ctx.id,
      configured: Boolean(cfg.exePath),
      exePath: cfg.exePath || '',
      running: pidAlive(lastPid),
      pid: pidAlive(lastPid) ? lastPid : 0,
      startedAt: lastStartedAt || null,
      note: cfg.exePath ? '可以点「启动」' : '还没配置 exePath（模块不会启动任何东西）',
    });
  }));

  ctx.route('POST', '/launch', wrap(async (req, res) => {
    const cfg = ctx.config.get();
    if (!cfg.exePath) {
      // 失败要可行动：告诉用户去哪配
      fail(res, 409, 'sts2.not-configured', '还没配置可执行文件路径', '设置页 → 模块 → 杀戮尖塔启动器 → 填「可执行文件路径」→ 保存');
      return;
    }
    if (!fs.existsSync(cfg.exePath)) {
      fail(res, 404, 'sts2.exe-missing', `找不到可执行文件：${cfg.exePath}`, '改成真实路径；路径里有空格不用加引号');
      return;
    }
    if (pidAlive(lastPid)) {
      fail(res, 409, 'sts2.already-running', `已经在跑（pid ${lastPid}）`, '先停掉再启动；或直接用游戏窗口');
      return;
    }
    try {
      const child = execFile(cfg.exePath, Array.isArray(cfg.args) ? cfg.args : [], { windowsHide: false });
      lastPid = child.pid ?? 0;
      lastStartedAt = new Date().toISOString();
      child.on('exit', () => { lastPid = 0; });
      json(res, 200, { ok: true, pid: lastPid, startedAt: lastStartedAt });
    } catch (error) {
      fail(res, 500, 'sts2.launch-failed', `启动失败：${String(error?.message ?? error).slice(0, 160)}`, '确认这个程序能被当前用户直接双击启动');
    }
  }));

  ctx.route('POST', '/stop', wrap(async (req, res) => {
    if (!pidAlive(lastPid)) {
      fail(res, 409, 'sts2.not-running', '本模块没有正在运行的游戏进程', '如果是你自己手动开的，模块管不到它');
      return;
    }
    try {
      process.kill(lastPid);
      const pid = lastPid;
      lastPid = 0;
      json(res, 200, { ok: true, killed: pid });
    } catch (error) {
      fail(res, 500, 'sts2.stop-failed', `结束进程失败：${String(error?.message ?? error).slice(0, 160)}`, '用任务管理器关掉，或给模块 shell 权限');
    }
  }));
}

export async function start(ctx) {
  const cfg = ctx.config.get();
  if (cfg.launchOnStart && cfg.exePath) {
    ctx.log('launchOnStart=true，但模板不会在启动时自动开游戏（避免误开）；请手动点「启动」。');
  } else {
    ctx.log('杀戮尖塔启动器模板已启用（exePath=%s）', cfg.exePath || '(未配置)');
  }
}

export async function stop(ctx) {
  ctx.log('杀戮尖塔启动器模板已停止');
}
