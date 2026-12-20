// QQ 运行时统一入口 —— QQEngine。
//
// 桥接（src/runtime、src/bridge）与 MCP 只通过本模块发 OneBot action：
//   - qq.backend 缺省 / 'legacy-snowluma'：保持原来的 SnowLuma HTTP 直连语义
//     （POST ${snowluma.httpUrl}/${action}，Authorization: Bearer ...），事件在 needEvents
//     时用 @snowluma/sdk 的 SnowLumaWebSocketClient 旁路转发；
//   - 'external-onebot' / 'llbot' / 'mock'：使用 QqRuntimeCore + createBackendFromSpec，
//     把 qq.homeDir / httpUrl / wsUrl / accessToken / uin / launcherPath 等透传给后端，
//     qq.autoStart=true 映射为 allowLaunch。
//   - 'llbot'（别名 lucky-lillia）：外部 LuckyLilliaBot（LLBot）的 OneBot 11 后端，
//     协议复用 ExternalOneBotBackend；配置由 llbot.js 解析（显式 qq.llbot > 环境变量 >
//     LLBot 插件配置），能力只声明 LLBOT_SUPPORTED_ACTIONS，永不自动启动 LLBot。
//   - 'native'（W1-03）：直接走 QqRuntimeCore；NativeQQBackend 只能在真正 start/request 时
//     通过动态 import('./native/backend.js') 取到（该文件缺失不影响其他后端）。
//   - qq.enabled === false（W1-03）：显式禁用闸门。start()/request() 一律返回结构化
//     QQ_RUNTIME_DISABLED（含 hint），不构造后端、不发起任何连接；缺字段仍按旧行为启用。
//
// 公开契约：request() 成功 resolve OneBot data；失败一律 throw QQEngineError，
// 带非空 code / error / hint（error 与 message 相同），并尽量保留 retcode / wording / httpStatus。
// 本文件只依赖 Node 内置（fetch/AbortController）与现有依赖，不新增 npm 包。

import {
  QqRuntimeCore,
  QQ_RUNTIME_CODES as C,
  QQEngineError,
  createBackendFromSpec as createCoreBackendFromSpec
} from './index.js';
import { discoverLLBot, LLBOT_SUPPORTED_ACTIONS, LLBOT_DISABLED_ACTIONS } from './llbot.js';
import { isQQEnabled, qqDisabledResult } from './contract.js';

const LEGACY_KIND = 'legacy-snowluma';
const DEFAULT_LEGACY_HTTP_URL = 'http://127.0.0.1:3000';
const LEGACY_DEFAULT_TIMEOUT_MS = 15000;
const LEGACY_HINT = '请确认 SnowLuma 已启动，且 config.json 的 snowluma.httpUrl 指向正确的 OneBot HTTP 地址（默认 http://127.0.0.1:3000）。';

function nonEmpty(v) {
  return typeof v === 'string' ? v.trim().length > 0 : v !== undefined && v !== null && String(v).trim().length > 0;
}

function positiveNumber(v, fallback) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/**
 * qq.backend 解析；缺省 / 空白走 legacy-snowluma（保持现状）；lucky-lillia 是 llbot 的别名；
 * 'native' 原样返回（只表示用户的选择，缺省仍是 legacy-snowluma）。
 */
export function resolveQQBackend(cfg) {
  const raw = cfg && cfg.qq && typeof cfg.qq === 'object' ? cfg.qq.backend : undefined;
  if (!nonEmpty(raw)) return LEGACY_KIND;
  const kind = String(raw).trim().toLowerCase();
  return kind === 'lucky-lillia' ? 'llbot' : kind;
}

/**
 * 把 config.json 的 qq.* 映射为 QqRuntimeCore 的后端选项。
 * external-onebot / mock 都从 qq 读 homeDir/httpUrl/wsUrl/accessToken/uin/launcherPath；
 * qq.autoStart（布尔）映射为 ExternalOneBotBackend 的 allowLaunch，默认 false。
 * llbot 只读 qq.llbot（经 discoverLLBot 解析），不继承 qq.* 的 assumeCore/assumeCommon/
 * passthroughUnknown/extraActions/autoStart 等开关——能力必须走显式白名单。
 */
export function buildQQBackendOptions(cfg, backendKind = resolveQQBackend(cfg), extraOptions = {}) {
  const qq = cfg && cfg.qq && typeof cfg.qq === 'object' ? cfg.qq : {};
  const extra = extraOptions && typeof extraOptions === 'object' ? extraOptions : {};
  if (backendKind === 'llbot') {
    const env = extra.env && typeof extra.env === 'object' ? extra.env : process.env;
    const resolved = discoverLLBot({
      config: qq.llbot,
      env,
      ...(extra.platform ? { platform: extra.platform } : {}),
      ...(extra.homeDir ? { homeDir: extra.homeDir } : {})
    });
    return {
      httpUrl: resolved.httpUrl || null,
      wsUrl: resolved.wsUrl || null,
      httpToken: resolved.httpToken || '',
      wsToken: resolved.wsToken || '',
      ...(resolved.uin ? { uin: String(resolved.uin) } : {}),
      supportedActions: [...LLBOT_SUPPORTED_ACTIONS],
      disabledActions: [...LLBOT_DISABLED_ACTIONS],
      allowLaunch: false,
      // 端点/凭据已由 llbot.js 解析；禁止 ExternalOneBotBackend 再走 SnowLuma 的磁盘/HTTP 发现。
      skipDiscovery: true,
      discoveryNotes: [...resolved.notes],
      timeoutMs: positiveNumber(qq.timeoutMs ?? qq.requestTimeoutMs, 20000)
    };
  }
  const options = { ...qq };
  if (backendKind === 'external-onebot') {
    options.allowLaunch = qq.autoStart === true || qq.allowLaunch === true;
  }
  return options;
}

/**
 * 引擎级异步后端工厂（W1-03）：
 *   - 'native' → 惰性 import('./native/backend.js') 并 new NativeQQBackend(...)；
 *   - 其他规格原样委托给 core 的同步 createBackendFromSpec（返回同样的 {ok,data} / {ok:false,...}）。
 * 从不 throw：文件缺失 / 导出不符 / 构造失败都转成结构化失败（带 code/error/hint）。
 * 注意：core.js 的同名函数是同步的且不认识 native；这里只在 engine 对外暴露异步版本，
 * 其他后端的创建语义仍由 core.js 决定。
 */
export async function createBackendFromSpec(spec, options = {}) {
  const kind = typeof spec === 'string' ? spec.trim().toLowerCase() : '';
  if (kind !== 'native') return createCoreBackendFromSpec(spec, options);
  let mod;
  try {
    mod = await import('./native/backend.js');
  } catch (err) {
    return { ok: false, code: C.NATIVE_BACKEND_MISSING, error: `加载 Native QQ 后端失败：${err?.message ?? String(err)}`, hint: '请确认安装包完整（src/qq-runtime/native/backend.js 存在）后重启 SurfCore；如仍失败请导出脱敏诊断。' };
  }
  const NativeQQBackend = mod?.NativeQQBackend ?? mod?.default;
  if (typeof NativeQQBackend !== 'function') {
    return { ok: false, code: C.NATIVE_BACKEND_MISSING, error: 'Native QQ 后端模块没有导出 NativeQQBackend 构造器', hint: '请确认安装包完整（src/qq-runtime/native/backend.js）后重启 SurfCore，或改用其他后端。' };
  }
  try {
    return { ok: true, data: new NativeQQBackend(options && typeof options === 'object' ? options : {}) };
  } catch (err) {
    return { ok: false, code: C.INVALID_ARGUMENT, error: `创建 Native QQ 后端失败：${err?.message ?? String(err)}`, hint: '请检查 config.json 的 qq 配置后重试，或改用其他后端。' };
  }
}

export function createQQEngine({ cfg = {}, log = null, needEvents = true, fetchImpl = null, env = null } = {}) {
  const config = cfg && typeof cfg === 'object' ? cfg : {};
  const backendKind = resolveQQBackend(config);
  // W1-03：只有显式 qq.enabled === false 才进入禁用闸门；旧配置（缺字段）保持启用旧行为。
  const qqEnabled = isQQEnabled(config);
  const logger = typeof log === 'function' ? log : null;
  // 允许调用方（含测试/VM harness）注入 fetch；生产入口传 globalThis.fetch 的包装即可。
  const doFetch = typeof fetchImpl === 'function' ? fetchImpl : fetch;

  const secrets = [];
  for (const s of [config?.snowluma?.accessToken, config?.qq?.accessToken, config?.qq?.httpToken, config?.qq?.wsToken]) {
    if (typeof s === 'string' && s.length > 0) secrets.push(s);
  }
  if (backendKind === 'llbot') {
    const llbot = config?.qq?.llbot && typeof config.qq.llbot === 'object' ? config.qq.llbot : {};
    for (const s of [llbot.accessToken, llbot.httpToken, llbot.wsToken]) {
      if (typeof s === 'string' && s.length > 0 && !secrets.includes(s)) secrets.push(s);
    }
  }

  function redact(text) {
    let out = String(text ?? '');
    for (const secret of secrets) out = out.split(secret).join('***');
    out = out.replace(/(access_token|accessToken|token)=([^&\s"']+)/gi, '$1=***');
    return out;
  }

  function writeLog(message, detail) {
    if (!logger) return;
    try {
      const tail = detail === undefined ? '' : `：${detail instanceof Error ? (detail.message || String(detail)) : String(detail)}`;
      logger(redact(`[qq-engine:${backendKind}] ${message}${tail}`));
    } catch {
      /* 日志函数自身出错不能影响 QQ 主链路 */
    }
  }

  function makeError(code, message, hint, extra = {}) {
    const safeMessage = redact(message || 'QQ 引擎调用失败');
    const safeHint = redact(hint || '请检查 config.json 的 qq / snowluma 配置，并确认 QQ 后端正在运行后重试。');
    const err = new QQEngineError(code || C.REQUEST_FAILED, safeMessage, safeHint, { ...extra, error: safeMessage });
    // normalizeError 只保留 err.extra；放一份以便调用方统一转结构化结果时不丢字段。
    err.extra = { ...extra };
    if (err.error === undefined || !nonEmpty(err.error)) err.error = safeMessage;
    return err;
  }

  function fromFailure(result, fallbackCode = C.REQUEST_FAILED) {
    const code = nonEmpty(result?.code) ? result.code : fallbackCode;
    const { ok: _ok, code: _code, error, hint, ...rest } = result || {};
    return makeError(code, error, hint, rest);
  }

  function toEngineError(err, fallbackCode = C.REQUEST_FAILED) {
    if (err instanceof QQEngineError) {
      if (!nonEmpty(err.error)) err.error = err.message;
      return err;
    }
    if (err && err.ok === false) return fromFailure(err, fallbackCode);
    if (err && typeof err.code === 'string' && err.code.startsWith('QQ_RUNTIME_')) {
      return makeError(err.code, err.error || err.message, err.hint, err.extra || {});
    }
    return makeError(fallbackCode, err && err.message ? err.message : String(err), undefined, {});
  }

  /* ----------------------------- 事件分发（小型 emitter） ----------------------------- */

  const listeners = new Map();

  function on(event, handler) {
    if (typeof event !== 'string' || !event || typeof handler !== 'function') {
      throw makeError(C.INVALID_ARGUMENT, 'engine.on(event, handler) 参数不合法', 'event 需为非空字符串，handler 需为函数。');
    }
    let set = listeners.get(event);
    if (!set) { set = new Set(); listeners.set(event, set); }
    set.add(handler);
    return () => off(event, handler);
  }

  function off(event, handler) {
    const set = listeners.get(event);
    if (!set) return false;
    const removed = set.delete(handler);
    if (set.size === 0) listeners.delete(event);
    return removed;
  }

  function once(event, handler) {
    if (typeof handler !== 'function') {
      throw makeError(C.INVALID_ARGUMENT, 'engine.once(event, handler) 参数不合法', 'handler 需为函数。');
    }
    const wrapper = (...args) => { off(event, wrapper); handler(...args); };
    on(event, wrapper);
    return () => off(event, wrapper);
  }

  function emit(event, ...args) {
    const set = listeners.get(event);
    if (!set || set.size === 0) return;
    for (const handler of [...set]) {
      try {
        const ret = handler(...args);
        if (ret && typeof ret.then === 'function') {
          ret.then(undefined, (err) => reportListenerError(event, err));
        }
      } catch (err) {
        reportListenerError(event, err);
      }
    }
  }

  function reportListenerError(event, err) {
    const detail = err && err.stack ? err.stack : (err && err.message ? err.message : String(err));
    writeLog(`监听 ${event} 事件的回调出错`, detail);
    // 只在确实有监听器时通知，避免无意义的递归；监听器自身再抛错时不再扩散。
    if (event !== 'listener_error' && listeners.get('listener_error')?.size) {
      const errorEvent = {
        event,
        error: err && err.message ? redact(err.message) : redact(String(err)),
        stack: err && err.stack ? redact(err.stack) : undefined
      };
      for (const handler of [...listeners.get('listener_error')]) {
        try { handler(errorEvent); } catch { /* ignore */ }
      }
    }
  }

  /* ------------------------------------ 共用状态 ------------------------------------ */

  let stopped = true;      // 尚未 start 或已经 stop
  let startedFlag = false; // start() 成功完成
  let startPromise = null;
  let lastError = null;
  let lastEventAt = null;
  let eventCount = 0;
  let starting = false;

  function markEvent() {
    eventCount += 1;
    lastEventAt = Date.now();
  }

  function emitStatus() {
    emit('status', status());
  }

  /* ------------------------------------ legacy ------------------------------------ */

  let legacyClient = null;
  let legacyConnected = false;
  let legacyUnsubs = [];

  function disposeLegacyClient() {
    for (const unsub of legacyUnsubs) {
      try { if (typeof unsub === 'function') unsub(); } catch { /* ignore */ }
    }
    legacyUnsubs = [];
    if (legacyClient) {
      try { legacyClient.close(); } catch { /* ignore */ }
      legacyClient = null;
    }
    legacyConnected = false;
  }

  async function startLegacyEvents() {
    if (!needEvents || legacyClient) return;
    let mod;
    try {
      mod = await import('@snowluma/sdk');
    } catch (err) {
      // W1-02：SDK 是可选依赖（不随包分发）。缺失时给结构化错误，不把栈抛给 UI。
      const e = makeError(C.LEGACY_SDK_MISSING, '未找到可选的 SnowLuma 旧后端 SDK（@snowluma/sdk）', '旧后端（legacy-snowluma）需要用户自行安装的 SnowLuma SDK，本程序不随包分发；请改用 Native 后端（qq.backend="native"），或在已安装 SnowLuma 的机器上重试。', { backend: backendKind, causeCode: err?.code });
      lastError = { code: e.code, error: e.message, hint: e.hint };
      writeLog('加载 @snowluma/sdk 失败（事件订阅不可用，不影响 HTTP action）', err?.message ?? err);
      return;
    }
    // 期间可能已被 stop()：不要创建一个无人关闭的连接。
    if (!startedFlag || !needEvents) return;
    const SnowLumaWebSocketClient = mod?.SnowLumaWebSocketClient;
    if (typeof SnowLumaWebSocketClient !== 'function') {
      lastError = { code: C.BACKEND_DISCONNECTED, error: '当前 @snowluma/sdk 不提供 SnowLumaWebSocketClient', hint: '请升级 @snowluma/sdk 或关闭事件订阅。' };
      writeLog('事件订阅不可用：SDK 缺少 SnowLumaWebSocketClient');
      return;
    }
    try {
      const snow = config.snowluma || {};
      const client = new SnowLumaWebSocketClient({
        url: snow.wsUrl,
        accessToken: snow.accessToken || undefined,
        reconnect: true
      });
      legacyClient = client;
      const handler = (event) => {
        markEvent();
        emit('event', event);
      };
      if (typeof client.onEvent === 'function') {
        const unsub = client.onEvent(handler);
        if (typeof unsub === 'function') legacyUnsubs.push(unsub);
      } else if (typeof client.on === 'function') {
        const unsub = client.on('event', handler);
        if (typeof unsub === 'function') legacyUnsubs.push(unsub);
      } else {
        writeLog('当前 SDK 客户端不支持事件订阅，已跳过');
      }
      if (typeof client.on === 'function') {
        try {
          const u1 = client.on('open', () => {
            legacyConnected = true;
            lastError = null;
            writeLog('SnowLuma 事件连接已建立');
            emitStatus();
          });
          if (typeof u1 === 'function') legacyUnsubs.push(u1);
          const u2 = client.on('close', () => {
            legacyConnected = false;
            writeLog('SnowLuma 事件连接已关闭（将在后台重连）');
            emitStatus();
          });
          if (typeof u2 === 'function') legacyUnsubs.push(u2);
          const u3 = client.on('error', (err) => {
            lastError = { code: C.BACKEND_DISCONNECTED, error: redact(`SnowLuma 事件连接出错：${err?.message ?? err}`), hint: '请确认 SnowLuma 正在运行且 snowluma.wsUrl / accessToken 正确。' };
            writeLog('SnowLuma 事件连接出错（不阻断 HTTP action）', err);
            emitStatus();
          });
          if (typeof u3 === 'function') legacyUnsubs.push(u3);
        } catch (err) {
          writeLog('订阅 SDK 连接生命周期事件失败（不影响事件转发）', err);
        }
      }
      // 不 await：连接失败只记日志，不阻断 start()/HTTP action。SDK 自己会重连。
      Promise.resolve()
        .then(() => client.connect())
        .then(() => {
          if (legacyClient === client) legacyConnected = true;
        })
        .catch((err) => {
          if (legacyClient !== client) return;
          legacyConnected = false;
          lastError = { code: C.BACKEND_DISCONNECTED, error: redact(`连接 SnowLuma 事件 WebSocket 失败：${err?.message ?? err}`), hint: '请确认 SnowLuma 正在运行且 snowluma.wsUrl / accessToken 正确；HTTP action 不受影响。' };
          writeLog('连接 SnowLuma 事件 WebSocket 失败（不阻断 HTTP action）', err);
          emitStatus();
        });
    } catch (err) {
      lastError = { code: C.BACKEND_DISCONNECTED, error: redact(`创建 SnowLuma 事件客户端失败：${err?.message ?? err}`), hint: '请检查 snowluma.wsUrl 与 snowluma.accessToken。' };
      writeLog('创建 SnowLuma 事件客户端失败（不影响 HTTP action）', err);
    }
  }

  async function legacyRequest(action, params = {}, opts = {}) {
    if (!nonEmpty(action)) {
      throw makeError(C.INVALID_ARGUMENT, 'OneBot action 不能为空', '请传入有效的 OneBot action 名称（例如 get_login_info）。');
    }
    if (params !== undefined && params !== null && (typeof params !== 'object' || Array.isArray(params))) {
      throw makeError(C.INVALID_ARGUMENT, `OneBot ${action} 的 params 必须是对象`, '请传入对象形式的 OneBot 参数（可为空对象 {}）。', { action });
    }
    const base = String(config?.snowluma?.httpUrl || DEFAULT_LEGACY_HTTP_URL).replace(/\/+$/, '');
    const token = config?.snowluma?.accessToken;
    const timeoutMs = positiveNumber(opts && opts.timeoutMs, LEGACY_DEFAULT_TIMEOUT_MS);
    const controller = new AbortController();
    let didTimeout = false;
    const timer = setTimeout(() => { didTimeout = true; controller.abort(); }, timeoutMs);
    if (typeof timer.unref === 'function') timer.unref();
    const externalSignal = opts && opts.signal;
    let onAbort = null;
    if (externalSignal && typeof externalSignal.addEventListener === 'function') {
      if (externalSignal.aborted) controller.abort(externalSignal.reason);
      else {
        onAbort = () => controller.abort(externalSignal.reason);
        externalSignal.addEventListener('abort', onAbort, { once: true });
      }
    }
    try {
      let res;
      try {
        res = await doFetch(`${base}/${encodeURIComponent(action)}`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            ...(token ? { authorization: `Bearer ${token}` } : {})
          },
          body: JSON.stringify(params ?? {}),
          signal: controller.signal
        });
      } catch (err) {
        if (didTimeout) {
          throw makeError(C.TIMEOUT, `OneBot ${action} 请求超时（${timeoutMs}ms）`, '请确认 SnowLuma 仍在运行且未卡死；稍后重试，或检查 snowluma.httpUrl 是否正确。', { action, timeoutMs });
        }
        if (externalSignal?.aborted) {
          throw makeError(C.ABORTED, `OneBot ${action} 请求已取消`, '请求已被调用方中止；如需结果请重新发起。', { action });
        }
        const detail = err?.cause?.message || err?.message || String(err);
        throw makeError(C.BACKEND_DISCONNECTED, `OneBot ${action} 请求失败：${detail}`, LEGACY_HINT, { action, causeCode: err?.cause?.code });
      }

      let rawText = '';
      try {
        if (typeof res.text === 'function') rawText = await res.text();
        else if (typeof res.json === 'function') rawText = JSON.stringify(await res.json());
      } catch (err) {
        throw makeError(C.BACKEND_DISCONNECTED, `OneBot ${action} 读取响应失败：${err?.message ?? err}`, LEGACY_HINT, { action, httpStatus: res.status });
      }
      let body;
      let jsonOk = true;
      try { body = rawText ? JSON.parse(rawText) : null; } catch { jsonOk = false; }
      const isObject = body !== null && typeof body === 'object' && !Array.isArray(body);
      const wording = isObject && nonEmpty(body.wording) ? String(body.wording) : null;
      const retcode = isObject && body.retcode !== undefined && body.retcode !== null ? body.retcode : null;

      if (!res.ok) {
        if (res.status === 426) {
          throw makeError(C.WRONG_ENDPOINT, `OneBot ${action} 失败: HTTP 426（snowluma.httpUrl 可能是 WebSocket 端口）`, '请把 snowluma.httpUrl 改成 OneBot HTTP 端口（如 3000 系列），不要填 WS 端口（如 3001 系列）。', { action, httpStatus: res.status, wording, retcode });
        }
        const reason = wording || (retcode !== null ? retcode : null) || res.status;
        const code = (res.status === 401 || res.status === 403) ? C.AUTH_FAILED : C.REQUEST_FAILED;
        const msg = `OneBot ${action} 失败: ${reason}（HTTP ${res.status}）`;
        const hint = res.status === 401 || res.status === 403
          ? '请核对 config.json 的 snowluma.accessToken 是否与 SnowLuma 的 OneBot HTTP API token 一致。'
          : LEGACY_HINT;
        throw makeError(code, msg, hint, { action, httpStatus: res.status, wording, retcode });
      }

      if (!jsonOk || !isObject) {
        throw makeError(C.INVALID_RESPONSE, `OneBot ${action} 返回非 JSON（HTTP ${res.status}）`, '请确认 snowluma.httpUrl 指向 SnowLuma 的 OneBot HTTP API（通常为 3000 端口），且后端返回标准 OneBot 响应。', { action, httpStatus: res.status });
      }

      if (body.status === 'ok' && body.retcode === 0) {
        return body.data;
      }

      const reason = wording || (retcode !== null && retcode !== 0 ? retcode : null) || (body.status && body.status !== 'ok' ? body.status : null) || res.status;
      const msg = `OneBot ${action} 失败: ${reason}${body.status && body.status !== 'ok' ? `（status=${body.status}）` : ''}`;
      throw makeError(C.REQUEST_FAILED, msg, '请查看错误中的 wording / retcode，检查 action 参数与 SnowLuma 运行状态后重试。', { action, httpStatus: res.status, wording, retcode, status: body.status });
    } finally {
      clearTimeout(timer);
      if (onAbort && externalSignal) {
        try { externalSignal.removeEventListener('abort', onAbort); } catch { /* ignore */ }
      }
    }
  }

  /* --------------------------- external-onebot / mock --------------------------- */

  let core = null;
  let coreUnsubs = [];

  function buildCore() {
    const spec = backendKind === 'mock' ? 'mock' : 'external-onebot';
    const qq = config.qq && typeof config.qq === 'object' ? config.qq : {};
    const backendOptions = buildQQBackendOptions(config, backendKind, env ? { env } : {});
    if (backendKind === 'llbot') {
      // 发现到的 token（环境变量 / LLBot 插件配置）也要进入脱敏表。
      for (const s of [backendOptions.httpToken, backendOptions.wsToken]) {
        if (typeof s === 'string' && s.length > 0 && !secrets.includes(s)) secrets.push(s);
      }
    }
    if (typeof fetchImpl === 'function') backendOptions.fetchImpl = fetchImpl;
    const timeoutMs = positiveNumber(qq.timeoutMs ?? qq.requestTimeoutMs, 20000);
    const instance = new QqRuntimeCore({ kind: spec, backendOptions, timeoutMs });
    return wireCore(instance);
  }

  /** 把 QqRuntimeCore 的事件接到 engine 上（external/mock/native 共用，语义与原先一致）。 */
  function wireCore(instance) {
    const wire = (event, forward) => {
      const unsub = instance.on(event, (...args) => forward(...args));
      if (typeof unsub === 'function') coreUnsubs.push(unsub);
    };
    wire('event', (evt) => { markEvent(); emit('event', evt); });
    wire('status', () => { if (!stopped) emitStatus(); });
    wire('disconnect', (info) => emit('disconnect', info));
    wire('reconnect', (info) => emit('reconnect', info));
    wire('listener_error', (info) => {
      writeLog('QQ 后端事件监听器出错', info?.error || info);
      emit('listener_error', info);
    });
    return instance;
  }

  /**
   * native 后端真正要 start/request 时才加载并实例化（buildCore 的 native 分支）。
   * 只透传 accountId（白名单字符），绝不把 qq.native.* 的未知/敏感字段原样交给后端。
   */
  let nativeCorePromise = null;
  async function ensureNativeCore() {
    if (core) return core;
    if (nativeCorePromise) return nativeCorePromise;
    nativeCorePromise = (async () => {
      const qq = config.qq && typeof config.qq === 'object' ? config.qq : {};
      const rawAccount = typeof qq.accountId === 'string' && qq.accountId.trim() ? qq.accountId : qq.defaultAccountId;
      const accountId = typeof rawAccount === 'string' && /^[A-Za-z0-9_.-]{1,64}$/.test(rawAccount.trim()) ? rawAccount.trim() : null;
      const nativeOptions = accountId ? { accountId } : {};
      const built = await createBackendFromSpec('native', nativeOptions);
      if (!built || built.ok !== true) {
        const e = makeError(built?.code || C.NATIVE_BACKEND_MISSING, built?.error || 'Native QQ 后端不可用', built?.hint || '请确认安装包完整后重启 SurfCore。', { backend: backendKind });
        lastError = { code: e.code, error: e.message, hint: e.hint };
        throw e;
      }
      try {
        const timeoutMs = positiveNumber(qq.timeoutMs ?? qq.requestTimeoutMs, 20000);
        const instance = new QqRuntimeCore({ backend: built.data, timeoutMs });
        core = wireCore(instance);
        return core;
      } catch (err) {
        const e = makeError(C.BACKEND_START_FAILED, `创建 QQ 运行时核心失败：${redact(err?.message ?? String(err))}`, '请检查 config.json 的 qq 配置后重试。', { backend: backendKind });
        lastError = { code: e.code, error: e.message, hint: e.hint };
        throw e;
      }
    })();
    try {
      return await nativeCorePromise;
    } finally {
      nativeCorePromise = null;
    }
  }

  if (qqEnabled && (backendKind === 'external-onebot' || backendKind === 'llbot' || backendKind === 'mock')) {
    try {
      core = buildCore();
    } catch (err) {
      lastError = { code: C.BACKEND_START_FAILED, error: redact(err?.message ?? String(err)), hint: '请检查 config.json 的 qq 配置（homeDir/httpUrl/wsUrl/accessToken/uin 等）。' };
      writeLog('创建 QQ 运行时核心失败', err);
    }
  }

  async function ensureCoreStarted() {
    if (!core) {
      throw makeError(lastError?.code || C.BACKEND_START_FAILED, lastError?.error || 'QQ 运行时核心不可用', lastError?.hint || '请检查 config.json 的 qq 配置。', { action: 'start' });
    }
    if (startedFlag) return;
    await start();
  }

  async function nonLegacyRequest(action, params = {}, opts = {}) {
    if (!nonEmpty(action)) {
      throw makeError(C.INVALID_ARGUMENT, 'OneBot action 不能为空', '请传入有效的 OneBot action 名称（例如 get_login_info）。');
    }
    await ensureCoreStarted();
    let result;
    try {
      result = await core.request(action, params ?? {}, opts || {});
    } catch (err) {
      throw toEngineError(err, C.REQUEST_FAILED);
    }
    if (result && result.ok === true) return result.data;
    throw fromFailure(result, C.REQUEST_FAILED);
  }

  /* ------------------------------------ 公共 API ------------------------------------ */

  function status() {
    if (backendKind === 'legacy-snowluma') {
      return {
        backend: backendKind,
        kind: backendKind,
        enabled: qqEnabled,
        started: startedFlag,
        starting: false,
        running: startedFlag,
        needEvents: Boolean(needEvents),
        connected: Boolean(legacyConnected || legacyClient?.isConnected),
        wsConnected: Boolean(legacyConnected || legacyClient?.isConnected),
        eventCount,
        lastEventAt,
        lastError,
        timeoutMs: LEGACY_DEFAULT_TIMEOUT_MS,
        timestamp: Date.now()
      };
    }
    const base = core && typeof core.status === 'function' ? core.status() : {};
    return {
      ...base,
      backend: backendKind,
      enabled: qqEnabled,
      started: startedFlag,
      running: startedFlag,
      starting,
      needEvents: Boolean(needEvents),
      lastError: base.lastError ?? lastError,
      timestamp: Date.now()
    };
  }

  async function start() {
    if (startedFlag) return status();
    if (startPromise) return startPromise;
    startPromise = (async () => {
      starting = true;
      try {
        if (!qqEnabled) {
          const e = fromFailure(qqDisabledResult({ backend: backendKind, action: 'start' }), C.DISABLED);
          lastError = { code: e.code, error: e.message, hint: e.hint };
          throw e;
        }
        if (backendKind === 'legacy-snowluma') {
          startedFlag = true;
          stopped = false;
          starting = false;
          emitStatus();
          if (needEvents) await startLegacyEvents();
          return status();
        }
        // native：后端文件只在真正要启动时惰性加载（缺失时抛结构化错误，不影响其他后端）。
        if (backendKind === 'native' && !core) await ensureNativeCore();
        if (!core) {
          const e = makeError(lastError?.code || C.BACKEND_START_FAILED, lastError?.error || 'QQ 运行时核心不可用', lastError?.hint || '请检查 config.json 的 qq 配置。', { action: 'start' });
          lastError = { code: e.code, error: e.message, hint: e.hint };
          throw e;
        }
        let r;
        try {
          r = await core.start();
        } catch (err) {
          throw toEngineError(err, C.BACKEND_START_FAILED);
        }
        if (!r || r.ok !== true) {
          const e = fromFailure(r, C.BACKEND_START_FAILED);
          lastError = { code: e.code, error: e.message, hint: e.hint };
          writeLog('QQ 运行时启动失败', `${e.code}: ${e.message}｜${e.hint}`);
          throw e;
        }
        startedFlag = true;
        stopped = false;
        lastError = null;
        writeLog(`QQ 运行时已启动（backend=${backendKind}）`);
        emitStatus();
        return status();
      } finally {
        starting = false;
        startPromise = null;
      }
    })();
    return startPromise;
  }

  async function stop() {
    const wasStarted = startedFlag;
    startedFlag = false;
    stopped = true;
    starting = false;
    startPromise = null;
    if (backendKind === 'legacy-snowluma') {
      disposeLegacyClient();
    } else if (core) {
      try {
        const r = await core.stop();
        if (r && r.ok === false) writeLog('停止 QQ 运行时返回失败', `${r.code}: ${r.error}`);
      } catch (err) {
        writeLog('停止 QQ 运行时出错', err);
      }
    }
    if (wasStarted) emitStatus();
    return status();
  }

  async function request(action, params = {}, opts = {}) {
    try {
      if (!qqEnabled) {
        throw fromFailure(qqDisabledResult({ backend: backendKind, action: String(action ?? '') }), C.DISABLED);
      }
      if (backendKind === 'legacy-snowluma') return await legacyRequest(action, params, opts || {});
      if (backendKind === 'external-onebot' || backendKind === 'llbot' || backendKind === 'mock' || backendKind === 'native') return await nonLegacyRequest(action, params, opts || {});
      throw makeError(C.INVALID_ARGUMENT, `不支持的 qq.backend「${config?.qq?.backend}」`, 'qq.backend 只能是 legacy-snowluma（默认）、native、external-onebot、llbot（别名 lucky-lillia）或 mock；请修改 config.json 的 qq.backend。', { action: String(action ?? '') });
    } catch (err) {
      const e = toEngineError(err, C.REQUEST_FAILED);
      if (!e.extra) e.extra = {};
      throw e;
    }
  }

  async function loginInfo() {
    return request('get_login_info', {}, {});
  }

  return {
    backend: backendKind,
    start,
    stop,
    request,
    on,
    off,
    once,
    status,
    loginInfo
  };
}

export default createQQEngine;
