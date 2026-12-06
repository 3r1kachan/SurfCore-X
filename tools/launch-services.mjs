#!/usr/bin/env node
// 隐藏启动三个本地服务：QQ 桥接(3100) + edge 音色(8765) + breeze 音色(8767)
// 为什么要有这个文件：直接用 cmd/wscript 拉 node 会带出一个控制台窗口（默认终端里能看到），
// 而 node 自己 spawn(..., { windowsHide: true, detached: true }) 才不会建窗口。
// 用法：node tools\launch-services.mjs          启动缺的那些
//       node tools\launch-services.mjs --restart 先杀掉再启动
import { spawn } from 'node:child_process';
import { openSync, closeSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { connect } from 'node:net';
import path from 'node:path';
import process from 'node:process';

const ROOT = path.resolve(import.meta.dirname, '..');
const STATE = path.join(ROOT, 'state');
mkdirSync(STATE, { recursive: true });

// SnowLuma 是本机安装的 QQ 网关：用它自带的 node.exe 跑 index.mjs（不经过 cmd/bat，免得弹窗口）。
const SNOW_HOME = 'D:\\SnowLuma';
const snowNode = path.join(SNOW_HOME, 'node.exe');
const snowEntry = path.join(SNOW_HOME, 'index.mjs');
const snowCmd = existsSync(snowNode) && existsSync(snowEntry)
  ? { command: snowNode, args: [snowEntry], cwd: SNOW_HOME }
  : null;

const SERVICES = [
  ...(snowCmd ? [{ id: 'snowluma', port: 3000, command: snowCmd.command, args: snowCmd.args, cwd: snowCmd.cwd, waitMs: 40000 }] : []),
  { id: 'bridge', port: 3100, script: 'src/bridge.js', args: [] },
  { id: 'tts-edge', port: 8765, script: 'src/voxd-edge.mjs', args: ['--port', '8765'] },
  { id: 'tts-breeze', port: 8767, script: 'src/voxd-breeze.mjs', args: ['--port', '8767'] },
];

function portOpen(port, timeoutMs = 400) {
  return new Promise((resolve) => {
    const socket = connect({ host: '127.0.0.1', port });
    const done = (ok) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

function pidFile(id) {
  return path.join(STATE, 'services', `${id}.pid`);
}

function readPid(id) {
  try {
    const n = Number(readFileSync(pidFile(id), 'utf8').trim());
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

function alive(pid) {
  if (!pid) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

const restart = process.argv.includes('--restart');
const results = [];

for (const svc of SERVICES) {
  const up = await portOpen(svc.port);
  if (up && !restart) {
    results.push({ id: svc.id, port: svc.port, skipped: 'already-running' });
    continue;
  }
  if (up && restart) {
    const pid = readPid(svc.id);
    if (alive(pid)) {
      try { process.kill(pid); } catch { /* ignore */ }
      await new Promise((r) => setTimeout(r, 800));
    }
  }
  mkdirSync(path.join(STATE, 'services'), { recursive: true });
  const logPath = path.join(STATE, 'services', `${svc.id}.log`);
  const fd = openSync(logPath, 'a');
  const cmd = svc.command ?? process.execPath;
  const cmdArgs = svc.command ? svc.args : [path.join(ROOT, svc.script), ...svc.args];
  const child = spawn(cmd, cmdArgs, {
    cwd: svc.cwd ?? ROOT,
    detached: true,
    windowsHide: true,
    stdio: ['ignore', fd, fd],
    env: process.env,
  });
  child.unref();
  closeSync(fd);
  writeFileSync(pidFile(svc.id), String(child.pid));
  // 等端口起来（默认最多 8 秒，SnowLuma 给 40 秒）
  let ok = false;
  const tries = Math.ceil((svc.waitMs ?? 8000) / 200);
  for (let i = 0; i < tries; i += 1) {
    await new Promise((r) => setTimeout(r, 200));
    if (await portOpen(svc.port)) { ok = true; break; }
  }
  results.push({ id: svc.id, port: svc.port, pid: child.pid, started: ok });
}

const summary = results.map((r) => `${r.id}:${r.skipped ? 'running' : (r.started ? 'up' : 'FAILED')}(${r.port})`).join(' ');
writeFileSync(path.join(STATE, 'services', 'last-launch.json'), JSON.stringify({ at: new Date().toISOString(), results }, null, 2));
console.log(`[launch-services] ${summary}`);

// SnowLuma 的 node 会自己 AllocConsole，windowsHide 拦不住；等一会儿把它带出来的控制台窗口收掉。
{
  const hideScript = path.join(ROOT, 'tools', 'hide-console.ps1');
  if (existsSync(hideScript)) {
    for (const delay of [0, 8]) {
      const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', hideScript];
      if (delay > 0) args.push('-DelaySeconds', String(delay));
      const ps = spawn('powershell.exe', args, {
        cwd: ROOT,
        // 不要 detached：Windows 上 detached 会给它新建一个控制台（闪窗）。windowsHide 就够。
        windowsHide: true,
        stdio: 'ignore',
      });
      ps.unref();
    }
  }
}

process.exit(results.every((r) => r.started || r.skipped) ? 0 : 1);
