// QQ 运行时 —— 发现本机已安装的 OneBot v11 后端（SnowLuma 目录候选、onebot 配置文件、探活）。
//
// 独立实现，不复用 src/snowluma-conn.js（那边仍保留为 legacy-snowluma 发现器）。
// 只读：本模块不写任何文件、不启动任何进程、不下载/复制任何第三方文件。

import fs from 'node:fs';
import path from 'node:path';
import {
  fail, QQ_RUNTIME_CODES as C, DEFAULT_REQUEST_TIMEOUT_MS
} from './adapter.js';
import { readOneBotConfigs, oneBotRequest } from './transport.js';

export const DEFAULT_SNOWLUMA_HOME = 'D:\\SnowLuma';

/**
 * SnowLuma 主目录候选列表（兼容「根目录」和「app 目录」两种写法）：
 *   - 显式 homeDir / launcherPath（会话配置里可能是完整的 {snowluma:{...}} 或窄对象）
 *   - 环境变量 SNOWLUMA_HOME
 *   - 默认 D:\SnowLuma
 * 每一项都会展开出 <v>、<v>/app、dirname(v)、dirname(v)/app。
 */
export function snowLumaHomeCandidates(options = {}) {
  const { homeDir, launcherPath, env = process.env, includeDefault = true } = options;
  const out = [];
  const push = (p) => { const v = String(p || '').trim(); if (v && !out.includes(v)) out.push(v); };
  const expand = (raw) => {
    const v = String(raw || '').trim();
    if (!v) return;
    push(v);
    push(path.join(v, 'app'));
    const dir = path.dirname(v);
    if (dir && dir !== v && dir !== '.') {
      push(dir);
      push(path.join(dir, 'app'));
    }
  };
  if (homeDir) expand(homeDir);
  if (launcherPath) expand(launcherPath);
  const sl = env?.SNOWLUMA_HOME;
  if (sl) expand(sl);
  if (includeDefault && !homeDir && !launcherPath && !sl) push(DEFAULT_SNOWLUMA_HOME);
  return out;
}

/**
 * 探活一个 OneBot HTTP 端点：POST {httpUrl}/get_login_info。
 * 返回 {ok:true, data, httpUrl} 或结构化失败（含 code/error/hint）。
 */
export async function probeOneBotEndpoint(options = {}) {
  const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : 3000;
  const r = await oneBotRequest({
    httpUrl: options.httpUrl,
    accessToken: options.accessToken ?? options.httpToken ?? '',
    action: 'get_login_info',
    params: {},
    timeoutMs,
    signal: options.signal,
    fetchImpl: options.fetchImpl
  });
  if (r.ok) return { ok: true, data: r.data, httpUrl: options.httpUrl };
  return r;
}

/**
 * 发现本机已安装的 OneBot v11 后端（SnowLuma 默认目录 / 传入 homeDir / homeDirs）。
 *
 * @param {object} [options]
 * @param {string} [options.homeDir]       显式主目录（不传时用候选列表；传了只查这一个/派生的 app 目录）
 * @param {string[]} [options.homeDirs]    多个候选目录
 * @param {string|number} [options.uin]    只关心某个 QQ 号
 * @param {boolean} [options.probe=true]   是否对每个配置探活 get_login_info
 * @param {number} [options.timeoutMs=3000]
 * @param {Function} [options.fetchImpl]
 * @param {string[]} [options.env]         (内部用) 环境变量来源，默认 process.env
 * @returns {Promise<{ok:true, installed:true, homes:string[], candidates:Array, reachable:Array, selected:object|null}
 *                  | {ok:false, code:string, error:string, hint:string, installed:false, homes:string[], candidates:Array}>}
 *
 * candidates 里**不包含 token**（只有 hasHttpToken/hasWsToken 布尔位），避免被发现结果意外写进状态页/日志。
 * 需要 token 时用 getOneBotConfig({homeDir, uin}) 显式取（只给适配器内部用）。
 */
export async function discoverExternalBackends(options = {}) {
  const {
    homeDir, homeDirs, uin, probe = true, timeoutMs = 3000, fetchImpl, env = process.env
  } = options;

  let homes = [];
  if (Array.isArray(homeDirs) && homeDirs.length > 0) {
    homes = snowLumaHomeCandidates({ env, includeDefault: false });
    for (const d of homeDirs) {
      for (const h of snowLumaHomeCandidates({ homeDir: d, env, includeDefault: false })) if (!homes.includes(h)) homes.push(h);
    }
  } else if (homeDir) {
    homes = snowLumaHomeCandidates({ homeDir, env, includeDefault: false });
  } else {
    homes = snowLumaHomeCandidates({ env });
  }

  const candidates = [];
  const seenConfig = new Set();
  const secrets = new Map(); // configPath → { httpUrl, wsUrl, httpToken, wsToken }，只在函数内部用于探活，绝不外泄
  for (const home of homes) {
    let exists = false;
    try { exists = fs.existsSync(path.join(home, 'config')); } catch { exists = false; }
    if (!exists) continue;
    for (const entry of readOneBotConfigs(home)) {
      if (uin !== undefined && uin !== null && String(uin) !== '' && entry.uin !== String(uin)) continue;
      const key = `${entry.file}`;
      if (seenConfig.has(key)) continue;
      seenConfig.add(key);
      if (!entry.http && !entry.ws) continue;
      secrets.set(entry.file, {
        httpUrl: entry.http?.url ?? null,
        wsUrl: entry.ws?.url ?? null,
        httpToken: entry.http?.token ?? '',
        wsToken: entry.ws?.token ?? ''
      });
      candidates.push({
        uin: entry.uin,
        homeDir: home,
        configPath: entry.file,
        httpUrl: entry.http?.url ?? null,
        wsUrl: entry.ws?.url ?? null,
        hasHttpToken: Boolean(entry.http?.token),
        hasWsToken: Boolean(entry.ws?.token),
        reachable: null,
        selfId: null,
        nickname: null,
        probeError: null
      });
    }
  }

  if (candidates.length === 0) {
    const where = homes.length > 0 ? homes.join('、') : '（无候选目录）';
    return fail(
      C.BACKEND_NOT_FOUND,
      `未在本机找到 OneBot v11 后端配置（查找目录：${where}；需要 config/onebot_<uin>.json）`,
      '请先自行安装 OneBot v11 后端（如 SnowLuma）并登录一次，或用 homeDir / httpUrl 显式指定；本程序不下载、不复制第三方后端文件。',
      { installed: false, homes, candidates: [] }
    );
  }

  if (probe) {
    for (const c of candidates) {
      if (!c.httpUrl) {
        c.reachable = false;
        c.probeError = fail(C.BACKEND_NOT_FOUND, '该账号的 onebot 配置里没有 httpServers[0]', '请在后端设置里开启 OneBot HTTP 服务后重试。').code;
        continue;
      }
      const r = await probeOneBotEndpoint({ httpUrl: c.httpUrl, accessToken: secrets.get(c.configPath)?.httpToken ?? '', timeoutMs, fetchImpl });
      c.reachable = r.ok === true;
      if (r.ok) {
        c.selfId = r.data?.user_id !== undefined ? String(r.data.user_id) : null;
        c.nickname = r.data?.nickname ?? null;
      } else {
        c.probeError = r.code;
      }
    }
  }

  const reachable = candidates.filter((c) => c.reachable === true);
  return {
    ok: true,
    installed: true,
    homes,
    candidates,
    reachable,
    selected: reachable[0] ?? null
  };
}

/**
 * 带 token 的完整发现（内部/适配器用）：对每个候选读取配置里的 HTTP token 再探活。
 * 返回的候选视图同样不含 token；`connection` 字段带 {httpUrl, wsUrl, httpToken, wsToken} 只供适配器内部 adopt 使用。
 */
export async function discoverWithAuth(options = {}) {
  const base = await discoverExternalBackends(options);
  if (!base.ok) return base;
  const connections = new Map();
  for (const c of base.candidates) {
    const entry = readOneBotConfigs(c.homeDir).find((e) => e.file === c.configPath);
    if (!entry) continue;
    connections.set(c.configPath, { httpUrl: entry.http?.url ?? null, wsUrl: entry.ws?.url ?? null, httpToken: entry.http?.token ?? '', wsToken: entry.ws?.token ?? '', uin: entry.uin });
  }
  return { ...base, connections };
}

export { DEFAULT_REQUEST_TIMEOUT_MS };
