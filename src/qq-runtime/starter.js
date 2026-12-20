// QQ 运行时 —— 仅拉起「用户已安装」的后端启动器（不下载、不复制、不写对方目录）。
//
// 合规边界（与规划文档 §1.10 / §2.4.2、AGENTS.md:107 一致）：
//   - 默认关闭：allowLaunch 必须显式为 true，否则返回 QQ_RUNTIME_LAUNCH_NOT_ALLOWED；
//   - 只接受本机已存在的 launcher（app/launcher.bat、launcher.bat、app/SnowLuma.exe、SnowLuma.exe）；
//   - 本模块绝不下载、不复制、不打包 SnowLuma 的任何文件，也不会修改对方安装目录；
//   - 不放进 mcp-host-server.js（那边有「无进程控制」审计断言），由桌面/主运行时侧显式调用。

import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fail, QQ_RUNTIME_CODES as C } from './adapter.js';
import { snowLumaHomeCandidates } from './discovery.js';

/** 候选启动器相对路径（按优先级）。 */
export const LAUNCHER_CANDIDATES = Object.freeze([
  ['app', 'launcher.bat'],
  ['launcher.bat'],
  ['app', 'SnowLuma.exe'],
  ['SnowLuma.exe']
]);

function isFile(p) {
  try { return fs.statSync(p).isFile(); } catch { return false; }
}

function launcherKind(p) {
  const ext = path.extname(p).toLowerCase();
  if (ext === '.bat' || ext === '.cmd') return 'bat';
  if (ext === '.exe') return 'exe';
  return 'other';
}

function buildLaunchPlan(launcherPath, homeDir) {
  const kind = launcherKind(launcherPath);
  const cwd = path.dirname(launcherPath);
  if (kind === 'bat') {
    const comspec = process.env.ComSpec || process.env.COMSPEC || 'cmd.exe';
    return {
      kind,
      launcherPath,
      homeDir: homeDir ?? null,
      command: comspec,
      // /d 不执行 AutoRun；/s /c "..." 保留带引号的路径
      args: ['/d', '/s', '/c', `"${launcherPath}"`],
      cwd,
      shell: false,
      windowsHide: true
    };
  }
  if (kind === 'exe') {
    return { kind, launcherPath, homeDir: homeDir ?? null, command: launcherPath, args: [], cwd, shell: false, windowsHide: true };
  }
  return { kind, launcherPath, homeDir: homeDir ?? null, command: launcherPath, args: [], cwd, shell: true, windowsHide: true };
}

/**
 * 找到用户已安装的启动器（只查找已存在的文件，不检查 allowLaunch）。
 * 顺序：显式 launcherPath → 候选目录里的 app/launcher.bat、launcher.bat、app/SnowLuma.exe、SnowLuma.exe。
 *
 * @returns {{ok:true, launcherPath:string, kind:'bat'|'exe'|'other', homeDir:string|null, command:string, args:string[], cwd:string, shell:boolean, windowsHide:boolean}
 *          | {ok:false, code:string, error:string, hint:string}}
 */
export function resolveSnowLumaLauncher(options = {}) {
  const { launcherPath, homeDir, env = process.env } = options;
  if (launcherPath) {
    const p = path.resolve(String(launcherPath));
    if (!isFile(p)) {
      return fail(C.BACKEND_NOT_FOUND, `指定的启动器不存在：${p}`, '请确认后端已安装、launcherPath 填写正确；本程序不下载、不复制第三方后端。');
    }
    return { ok: true, ...buildLaunchPlan(p, homeDir ?? null) };
  }
  const homes = snowLumaHomeCandidates({ homeDir, env, includeDefault: true });
  for (const home of homes) {
    for (const rel of LAUNCHER_CANDIDATES) {
      const p = path.join(home, ...rel);
      if (isFile(p)) return { ok: true, ...buildLaunchPlan(p, home) };
    }
  }
  return fail(
    C.BACKEND_NOT_FOUND,
    '未找到已安装的 SnowLuma 启动器（launcher.bat / SnowLuma.exe）',
    '请先自行安装 SnowLuma 或用 homeDir 指定已安装目录；本程序不下载、不复制、不打包第三方后端文件。',
    { searchedHomes: homes }
  );
}

/**
 * 计算启动计划（不真正启动）。allowLaunch 不为 true 时返回 QQ_RUNTIME_LAUNCH_NOT_ALLOWED。
 */
export function planStart(spec = {}) {
  if (spec.allowLaunch !== true) {
    return fail(C.LAUNCH_NOT_ALLOWED, '未允许启动已安装的 QQ 协议后端（allowLaunch !== true）', '自动拉起默认关闭；需用户显式开启 allowLaunch（如 autoStart.enabled=true）后重试。', { launchAllowed: false });
  }
  const resolved = resolveSnowLumaLauncher(spec);
  if (!resolved.ok) return resolved;
  return resolved;
}

/**
 * 启动用户已安装的后端启动器。默认拒绝（allowLaunch 必须 === true）。
 * 可注入 spawnImpl 以便离线测试（不会真的起进程）。
 *
 * @returns {Promise<{ok:true, pid:number|null, launcherPath:string, kind:string, command:string, args:string[], cwd:string, startedAt:number, managed:true, child:any, stop:Function}
 *                  | {ok:false, code:string, error:string, hint:string}>}
 */
export async function startInstalledBackend(spec = {}) {
  const plan = planStart(spec);
  if (!plan.ok) return plan;
  const spawnImpl = typeof spec.spawnImpl === 'function' ? spec.spawnImpl : spawn;
  const env = { ...process.env, ...(spec.env && typeof spec.env === 'object' ? spec.env : {}) };
  if (spec.env && typeof spec.env === 'object') {
    for (const [k, v] of Object.entries(spec.env)) if (v === undefined || v === null) delete env[k];
  }
  const detached = spec.detached !== false;
  let child;
  try {
    child = spawnImpl(plan.command, plan.args, { cwd: plan.cwd, env, detached, stdio: 'ignore', windowsHide: true });
  } catch (err) {
    return fail(C.BACKEND_START_FAILED, `启动后端失败（${plan.launcherPath}）：${err?.message ?? String(err)}`, '请检查启动器路径/权限，或手动启动后端后重试。');
  }
  if (!child || typeof child !== 'object') {
    return fail(C.BACKEND_START_FAILED, `启动后端失败（${plan.launcherPath}）：未返回子进程`, '请检查启动器路径/权限，或手动启动后端后重试。');
  }
  if (!child.pid) {
    // 某些情况下 spawn 失败通过 error 事件异步抛出；等一个短窗口确认。
    const spawnResult = await new Promise((resolve) => {
      let done = false;
      const finish = (r) => { if (!done) { done = true; resolve(r); } };
      try { child.once('error', (err) => finish(fail(C.BACKEND_START_FAILED, `启动后端失败（${plan.launcherPath}）：${err?.message ?? String(err)}`, '请检查启动器路径/权限，或手动启动后端后重试。'))); } catch { /* ignore */ }
      try { child.once('spawn', () => finish({ ok: true })); } catch { /* ignore */ }
      const t = setTimeout(() => finish(fail(C.BACKEND_START_FAILED, `启动后端超时未返回进程（${plan.launcherPath}）`, '请手动启动后端，确认启动器可用后重试。')), 1500);
      if (typeof t.unref === 'function') t.unref();
    });
    if (!spawnResult.ok) return spawnResult;
  }
  if (typeof child.unref === 'function') { try { child.unref(); } catch { /* ignore */ } }
  const handle = {
    ok: true,
    managed: true,
    pid: child.pid ?? null,
    launcherPath: plan.launcherPath,
    kind: plan.kind,
    command: plan.command,
    args: plan.args,
    cwd: plan.cwd,
    startedAt: Date.now(),
    child
  };
  handle.stop = () => stopInstalledBackend(handle);
  return handle;
}

/** 停止由本模块拉起的进程（仅对 handle.child 调用 kill；不触碰用户自己启动的进程）。 */
export function stopInstalledBackend(handle) {
  const child = handle?.child ?? handle;
  if (!child || typeof child.kill !== 'function') {
    return fail(C.INVALID_ARGUMENT, 'stopInstalledBackend 需要 startInstalledBackend 返回的 handle', '请传入 startInstalledBackend 的返回值。');
  }
  try {
    child.kill();
    return { ok: true, data: { pid: handle?.pid ?? child.pid ?? null } };
  } catch (err) {
    return fail(C.BACKEND_START_FAILED, `停止后端进程失败：${err?.message ?? String(err)}`, '请到任务管理器手动结束后端进程，或重启主运行时后重试。');
  }
}

// 语义化别名（规划文档里叫 starter.start / planStart）
export const startLauncher = startInstalledBackend;
export const planLauncherStart = planStart;
