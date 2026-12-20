// QQ 运行时 —— OneBot v11 HTTP action 传输层 + 配置解析（独立实现，不依赖 snowluma-conn.js）。
//
// 统一约定（与规划文档 §1.3 一致）：
//   POST {httpUrl}/{action}   content-type: application/json
//   Authorization: Bearer <accessToken>（可选）
//   响应 {status:'ok', retcode:0, data} / {status:'failed', retcode, wording, data}
//
// 所有失败都映射为结构化结果：{ok:false, code, error, hint, ...}。永不 throw。

import fs from 'node:fs';
import path from 'node:path';
import {
  fail, okResult, QQ_RUNTIME_CODES as C, DEFAULT_REQUEST_TIMEOUT_MS
} from './adapter.js';

const ONE_BOT_CONFIG_RE = /^onebot_(\d+)\.json$/i;

function stripBom(text) {
  return typeof text === 'string' && text.charCodeAt(0) === 0xFEFF ? text.slice(1) : text;
}

/** 把 `0.0.0.0` / `::` 这类监听地址规整成可连接的地址。 */
export function normalizeConnectHost(host) {
  let h = String(host ?? '').trim() || '127.0.0.1';
  if (h === '0.0.0.0') h = '127.0.0.1';
  else if (h === '::' || h === '[::]') h = '::1';
  if (h.includes(':') && !h.startsWith('[')) h = `[${h}]`;
  return h;
}

function normalizePath(p) {
  let s = String(p ?? '/').trim() || '/';
  if (!s.startsWith('/')) s = `/${s}`;
  s = s.replace(/\/+$/, '');
  return s || '/';
}

/** 规整 HTTP 基地址（去掉尾部斜杠；缺 scheme 时补 http://）。非法返回 ''。 */
export function normalizeHttpUrl(raw) {
  let s = String(raw ?? '').trim();
  if (!s) return '';
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(s)) s = `http://${s}`;
  try {
    const u = new URL(s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    const p = u.pathname.replace(/\/+$/, '');
    return `${u.protocol}//${u.host}${p}`;
  } catch {
    return '';
  }
}

/** 规整 WebSocket 基地址（缺 scheme 时补 ws://）。非法返回 ''。 */
export function normalizeWsUrl(raw) {
  let s = String(raw ?? '').trim();
  if (!s) return '';
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(s)) s = `ws://${s}`;
  try {
    const u = new URL(s);
    if (u.protocol !== 'ws:' && u.protocol !== 'wss:') return '';
    const p = u.pathname.replace(/\/+$/, '');
    return `${u.protocol}//${u.host}${p}`;
  } catch {
    return '';
  }
}

function serverToEndpoint(server, protocol, defaultPort) {
  if (!server || typeof server !== 'object') return null;
  const host = normalizeConnectHost(server.host);
  const port = Number(server.port) || defaultPort;
  const p = normalizePath(server.path);
  return {
    host,
    port,
    path: p,
    token: String(server.accessToken ?? ''),
    url: `${protocol}://${host}:${port}${p === '/' ? '' : p}`
  };
}

function parseConfigObject(json, file, uin) {
  const nets = json?.networks ?? {};
  const httpRaw = Array.isArray(nets.httpServers) ? nets.httpServers[0] : null;
  const wsRaw = Array.isArray(nets.wsServers) ? nets.wsServers[0] : null;
  const http = serverToEndpoint(httpRaw, 'http', 3000);
  const ws = serverToEndpoint(wsRaw, 'ws', 3001);
  return { uin: uin ?? null, file, http, ws };
}

/** 读取单个 onebot_<uin>.json；失败返回 null。 */
export function readOneBotConfigFile(file, uin = null) {
  try {
    const json = JSON.parse(stripBom(fs.readFileSync(file, 'utf8')));
    const m = ONE_BOT_CONFIG_RE.exec(path.basename(file));
    return parseConfigObject(json, file, uin ?? (m ? m[1] : null));
  } catch {
    return null;
  }
}

/**
 * 读取 <homeDir>/config/onebot_<uin>.json 列表（按 uin 数字序）。
 * 返回 [{ uin, file, http:{host,port,path,token,url}|null, ws:{...}|null }]
 * 注意：http 与 ws 的 token 通常不同，必须分开使用。
 */
export function readOneBotConfigs(homeDir) {
  const dir = path.join(String(homeDir ?? ''), 'config');
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
  const out = [];
  for (const e of entries) {
    if (!e.isFile()) continue;
    const m = ONE_BOT_CONFIG_RE.exec(e.name);
    if (!m) continue;
    const entry = readOneBotConfigFile(path.join(dir, e.name), m[1]);
    if (entry) out.push(entry);
  }
  out.sort((a, b) => (a.uin.length - b.uin.length) || a.uin.localeCompare(b.uin));
  return out;
}

/** 兼容命名：与 snowluma-conn.readOneBotTokens 同义的独立实现。 */
export function readOneBotTokens(homeDir) {
  return readOneBotConfigs(homeDir);
}

/**
 * 解析一个可用的 OneBot 连接配置。
 *   getOneBotConfig({ homeDir, uin })     → 读 <homeDir>/config/onebot_<uin>.json
 *   getOneBotConfig({ configPath })       → 直接读指定 onebot 配置文件
 *   getOneBotConfig({ httpUrl, accessToken, wsUrl?, wsToken? })
 * 返回 {ok:true, source, uin, homeDir, file, httpUrl, wsUrl, httpToken, wsToken, accessToken} 或结构化失败。
 */
export function getOneBotConfig(options = {}) {
  const hasExplicit = typeof options.httpUrl === 'string' && options.httpUrl.trim().length > 0;
  if (hasExplicit) {
    const httpUrl = normalizeHttpUrl(options.httpUrl);
    if (!httpUrl) {
      return fail(C.INVALID_ARGUMENT, `httpUrl 不合法：${String(options.httpUrl)}`, '请使用形如 http://127.0.0.1:3000 的 OneBot HTTP 地址。');
    }
    const httpToken = String(options.httpToken ?? options.accessToken ?? '');
    const wsToken = String(options.wsToken ?? options.accessToken ?? '');
    const wsUrl = options.wsUrl ? normalizeWsUrl(options.wsUrl) : '';
    return {
      ok: true,
      source: 'explicit',
      uin: options.uin ? String(options.uin) : null,
      homeDir: options.homeDir ?? null,
      file: null,
      httpUrl,
      wsUrl: wsUrl || null,
      httpToken,
      wsToken,
      accessToken: httpToken
    };
  }

  if (options.configPath) {
    const file = String(options.configPath);
    const entry = readOneBotConfigFile(file, options.uin ? String(options.uin) : null);
    if (!entry || !entry.http) {
      return fail(C.BACKEND_NOT_FOUND, `未能在配置文件里解析出 OneBot HTTP 服务：${file}`, '请确认该文件是 SnowLuma 的 config/onebot_<uin>.json（含 networks.httpServers）后重试。');
    }
    return {
      ok: true, source: 'config', uin: entry.uin, homeDir: options.homeDir ?? null, file,
      httpUrl: entry.http.url, wsUrl: entry.ws?.url ?? null,
      httpToken: entry.http.token, wsToken: entry.ws?.token ?? '', accessToken: entry.http.token
    };
  }

  if (options.homeDir) {
    const homeDir = String(options.homeDir);
    const list = readOneBotConfigs(homeDir);
    if (list.length === 0) {
      return fail(C.BACKEND_NOT_FOUND, `未在 ${path.join(homeDir, 'config')} 找到 onebot_<uin>.json 配置`, '请确认已安装后端（如 SnowLuma）并至少登录过一个账号，或改用显式 httpUrl/accessToken 配置。', { homeDir });
    }
    const entry = options.uin ? list.find((e) => e.uin === String(options.uin)) : list[0];
    if (!entry) {
      return fail(C.BACKEND_NOT_FOUND, `未在 ${homeDir} 找到 uin=${options.uin} 的 onebot 配置`, `现有账号配置：${list.map((e) => e.uin).join(', ')}。请确认 uin 后重试。`, { homeDir });
    }
    if (!entry.http) {
      return fail(C.INVALID_ARGUMENT, `uin=${entry.uin} 的 onebot 配置里没有 httpServers[0]`, '请在后端设置里开启 OneBot HTTP 服务后重试。', { homeDir, uin: entry.uin });
    }
    return {
      ok: true, source: 'config', uin: entry.uin, homeDir, file: entry.file,
      httpUrl: entry.http.url, wsUrl: entry.ws?.url ?? null,
      httpToken: entry.http.token, wsToken: entry.ws?.token ?? '', accessToken: entry.http.token
    };
  }

  return fail(C.INVALID_ARGUMENT, 'getOneBotConfig 需要 {homeDir, uin}、{configPath} 或 {httpUrl, accessToken} 之一', '请传入已安装后端目录或显式 OneBot HTTP 地址后重试。');
}

/**
 * 把 OneBot 的 status/retcode 失败映射为结构化错误。
 */
function mapOneBotRejection(retcode, wording, action, extra = {}) {
  const r = Number(retcode);
  const w = typeof wording === 'string' && wording.trim() ? wording.trim() : '';
  const suffix = w ? `：${w}` : '';
  if ([1401, 1403, 401, 403].includes(r)) {
    return fail(C.AUTH_FAILED, `OneBot 后端拒绝了 action「${action}」：鉴权失败（retcode=${retcode}）${suffix}`, undefined, { action, retcode: r, ...extra });
  }
  if ([1404, 103, 404, 405].includes(r)) {
    return fail(C.UNSUPPORTED_CAPABILITY, `OneBot 后端不支持 action「${action}」（retcode=${retcode}）${suffix}`, undefined, { action, retcode: r, ...extra });
  }
  return fail(C.REQUEST_FAILED, `OneBot 后端拒绝了 action「${action}」（retcode=${retcode}）${suffix}`, undefined, { action, retcode: r, wording: w || null, ...extra });
}

/**
 * 统一封装的 OneBot HTTP action 调用。
 *
 * @param {object} opts
 * @param {string} opts.httpUrl
 * @param {string} [opts.accessToken]
 * @param {string} [opts.token]             accessToken 的别名
 * @param {string} opts.action
 * @param {object} [opts.params]
 * @param {number} [opts.timeoutMs=20000]
 * @param {AbortSignal} [opts.signal]
 * @param {Function} [opts.fetchImpl]
 * @returns {Promise<{ok:true,data:any,retcode?:number}|{ok:false,code:string,error:string,hint:string}>}
 */
export async function oneBotRequest(opts = {}) {
  const action = typeof opts.action === 'string' ? opts.action.trim() : '';
  if (!action) {
    return fail(C.INVALID_ARGUMENT, 'oneBotRequest 缺少 action', '请传入形如 get_login_info 的 OneBot action 名称。');
  }
  const base = normalizeHttpUrl(opts.httpUrl);
  if (!base) {
    return fail(C.INVALID_ARGUMENT, `OneBot HTTP 地址不合法或未配置：${String(opts.httpUrl ?? '')}`, '请传入形如 http://127.0.0.1:3000 的 httpUrl（或先用 getOneBotConfig/discover 发现）。', { action });
  }
  const token = String(opts.accessToken ?? opts.token ?? '');
  const rawTimeout = Number(opts.timeoutMs);
  const timeoutMs = Number.isFinite(rawTimeout) && rawTimeout > 0 ? rawTimeout : DEFAULT_REQUEST_TIMEOUT_MS;
  const fetchImpl = opts.fetchImpl ?? globalThis.fetch;
  if (typeof fetchImpl !== 'function') {
    return fail(C.UNSUPPORTED_CAPABILITY, '当前 Node 环境没有可用的 fetch 实现', '请使用 Node >= 20（内置 fetch）或通过 fetchImpl 注入 fetch 实现。', { action });
  }
  const callerSignal = opts.signal;
  if (callerSignal && callerSignal.aborted) {
    return fail(C.ABORTED, `调用 OneBot action「${action}」已取消`, undefined, { action });
  }

  const controller = new AbortController();
  let timedOut = false;
  let callerAborted = false;
  const timer = setTimeout(() => { timedOut = true; try { controller.abort(); } catch { /* ignore */ } }, timeoutMs);
  if (typeof timer.unref === 'function') timer.unref();
  const onCallerAbort = () => { callerAborted = true; try { controller.abort(); } catch { /* ignore */ } };
  if (callerSignal && typeof callerSignal.addEventListener === 'function') callerSignal.addEventListener('abort', onCallerAbort, { once: true });

  const url = `${base}/${encodeURIComponent(action)}`;
  const headers = { 'content-type': 'application/json', accept: 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;

  let res;
  let text;
  try {
    try {
      res = await fetchImpl(url, { method: 'POST', headers, body: JSON.stringify(opts.params ?? {}), signal: controller.signal });
      text = await res.text();
    } catch (err) {
      if (timedOut) {
        return fail(C.TIMEOUT, `调用 OneBot action「${action}」超时（${timeoutMs}ms，${url}）`, undefined, { action, timeoutMs, httpUrl: base });
      }
      if (callerAborted) {
        return fail(C.ABORTED, `调用 OneBot action「${action}」已取消`, undefined, { action });
      }
      const cause = err?.cause?.code || err?.cause?.message || err?.code || err?.message || String(err);
      return fail(C.BACKEND_DISCONNECTED, `连不上 OneBot HTTP 后端（${base}）：${cause}`, `请确认后端已启动、httpUrl 的 host/port 正确，然后重试（请求：${action}）。`, { action, httpUrl: base });
    }

    let body = null;
    let parsed = true;
    if (text && text.trim()) {
      try { body = JSON.parse(text); } catch { parsed = false; }
    }
    const obj = body && typeof body === 'object' && !Array.isArray(body) ? body : null;
    const extra = { action, httpStatus: res.status, retcode: obj?.retcode };
    const wording = obj?.wording ?? obj?.message ?? obj?.msg ?? '';

    if (res.status === 401 || res.status === 403) {
      return fail(C.AUTH_FAILED, `OneBot 后端鉴权失败（HTTP ${res.status}）${wording ? `：${wording}` : ''}`, '请核对 accessToken（HTTP 与 WebSocket 的 token 可能不同），或重新生成并写回后端配置后重试。', extra);
    }
    if (res.status === 426) {
      return fail(C.WRONG_ENDPOINT, `HTTP 端点返回 426（${url}）`, undefined, extra);
    }
    if (obj && obj.status === 'ok' && (obj.retcode === undefined || obj.retcode === null || Number(obj.retcode) === 0)) {
      return okResult(obj.data ?? null, { action, retcode: 0, echo: obj.echo, httpStatus: res.status });
    }
    if (obj && (obj.status === 'failed' || (obj.retcode !== undefined && Number(obj.retcode) !== 0 && obj.status !== 'ok'))) {
      return mapOneBotRejection(obj.retcode ?? 1400, wording, action, { httpStatus: res.status });
    }
    if (res.status === 404 || res.status === 405) {
      return fail(C.UNSUPPORTED_CAPABILITY, `OneBot 后端没有 action「${action}」（HTTP ${res.status}）`, undefined, extra);
    }
    if (parsed && obj && obj.status === undefined && obj.retcode === undefined && Object.prototype.hasOwnProperty.call(obj, 'data')) {
      // 兼容极简实现：直接返回 {data: ...}
      return okResult(obj.data, { action, httpStatus: res.status });
    }
    if (!res.ok) {
      return fail(C.REQUEST_FAILED, `OneBot 后端返回 HTTP ${res.status}${wording ? `：${wording}` : ''}`, '请检查后端日志与 action 参数后重试。', extra);
    }
    if (!parsed) {
      return fail(C.INVALID_RESPONSE, `OneBot 后端返回了非 JSON 响应（${url}）`, '请确认 httpUrl 指向的是 OneBot v11 HTTP action 服务，而不是 WebUI 或其它 HTTP 服务。', extra);
    }
    return fail(C.INVALID_RESPONSE, `OneBot 后端返回了无法识别的响应结构（${url}）`, '请确认 httpUrl 指向的是 OneBot v11 HTTP action 服务，并检查后端版本兼容性。', extra);
  } finally {
    clearTimeout(timer);
    if (callerSignal && typeof callerSignal.removeEventListener === 'function') callerSignal.removeEventListener('abort', onCallerAbort);
  }
}

/**
 * 生成一个绑定了固定配置的 requester：request(action, params, {timeoutMs, signal})。
 * 配置也可来自 {homeDir, uin}。配置非法时 request() 返回结构化失败。
 */
export function createOneBotRequester(options = {}) {
  const cfg = options.configPath || options.homeDir || options.httpUrl ? getOneBotConfig(options) : fail(C.INVALID_ARGUMENT, 'createOneBotRequester 需要 homeDir/configPath/httpUrl', undefined);
  const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : DEFAULT_REQUEST_TIMEOUT_MS;
  return {
    get config() { return cfg.ok ? { httpUrl: cfg.httpUrl, wsUrl: cfg.wsUrl, uin: cfg.uin, source: cfg.source } : null; },
    get httpUrl() { return cfg.ok ? cfg.httpUrl : null; },
    get wsUrl() { return cfg.ok ? cfg.wsUrl : null; },
    get httpToken() { return cfg.ok ? cfg.httpToken : ''; },
    get wsToken() { return cfg.ok ? cfg.wsToken : ''; },
    get uin() { return cfg.ok ? cfg.uin : null; },
    request(action, params = {}, reqOpts = {}) {
      if (!cfg.ok) return Promise.resolve(cfg);
      return oneBotRequest({
        httpUrl: cfg.httpUrl,
        accessToken: cfg.httpToken,
        action, params,
        timeoutMs: reqOpts.timeoutMs ?? timeoutMs,
        signal: reqOpts.signal,
        fetchImpl: reqOpts.fetchImpl ?? options.fetchImpl
      });
    }
  };
}
