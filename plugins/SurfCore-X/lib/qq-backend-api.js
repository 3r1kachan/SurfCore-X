/**
 * QQ 后端 API —— 设置页选择 QQ 后端（legacy-snowluma / external-onebot / llbot），
 * 维护 qq.llbot 配置，并用只读 OneBot 探测测试 LLBot 连接。
 *
 * 路由（plugins/SurfCore-X/lib/index.js 的 API_PREFIX 分支）：
 *   GET  /dsh-surfcore/api/qq-backend       读取保存的后端设置 + LLBot 脱敏视图 + 运行时状态
 *   POST /dsh-surfcore/api/qq-backend       只更新提交的字段（backend? / llbot?），保存到 config.json
 *   POST /dsh-surfcore/api/qq-backend/test  把 llbot 草稿合并到已保存配置上做只读探测，绝不落盘
 *
 * 约束：
 *   - 本接口绝不启动 / 停止 / 重启 QQ 桥接，也不启动 LLBot（保存后由现有桥接生命周期生效）。
 *   - token 永远不进入响应 / 日志 / 错误：对外只给 tokenConfigured。
 *   - 保存复用 store.saveQqConfig（原子写 + 备份 + 深合并），只传 qq 的补丁，其它配置与密钥原样保留。
 *   - 失败一律 {ok:false, code, error, hint}，四个错误码见 QQ_BACKEND_CODES。
 */

import fs from 'node:fs';
import {
  json as defaultJson, readBody as defaultReadBody, sameOrigin as defaultSameOrigin, isLoopbackReq
} from './http-guard.js';
import {
  discoverLLBot, publicLLBotView, testLLBotConnection, redactSecrets, LLBOT_ERROR_CODES
} from '../../../src/qq-runtime/llbot.js';
import { resolveQQBackend } from '../../../src/qq-runtime/engine.js';
import { normalizeHttpUrl, normalizeWsUrl } from '../../../src/qq-runtime/transport.js';

export const QQ_BACKEND_CODES = Object.freeze({
  UNKNOWN: 'QQ_BACKEND_UNKNOWN',
  BAD_REQUEST: 'QQ_BACKEND_BAD_REQUEST',
  SAVE_FAILED: 'QQ_BACKEND_SAVE_FAILED',
  READ_FAILED: 'QQ_BACKEND_READ_FAILED'
});

/** 允许保存到 qq.backend 的三个值。 */
export const QQ_BACKEND_ALLOWED = Object.freeze(['llbot', 'legacy-snowluma', 'external-onebot']);

/** qq.llbot 可写字段（顺序与设置页/示例配置一致）。 */
export const LLBOT_EDITABLE_FIELDS = Object.freeze([
  'installDir', 'dataDir', 'httpUrl', 'wsUrl',
  'accessToken', 'httpToken', 'wsToken',
  'instance', 'uin', 'allowLaunch', 'launcherPath'
]);
const LLBOT_TOKEN_FIELDS = new Set(['accessToken', 'httpToken', 'wsToken']);
/** GET 视图里只读的 llbot 字段：提交时忽略，不算未知字段。 */
const LLBOT_VIEW_ONLY_FIELDS = new Set(['tokenConfigured', 'discovered', 'discoveredFrom', 'installed', 'webuiUrl', 'notes']);

const DEFAULT_HINT = '请刷新设置页后重试；若仍失败，查看插件日志最近一行，或运行 npm run doctor 自检。';
const MISSING = Symbol('missing');
const CLEAR = Symbol('clear');

/** 把后端名归一：lucky-lillia → llbot；其它仅做 trim + 小写。 */
export function canonicalBackendId(value) {
  const s = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (!s) return '';
  return s === 'lucky-lillia' ? 'llbot' : s;
}

/** 对外的三个可选后端（GET/POST 响应里的 supportedBackends）。 */
export function supportedBackends() {
  return [
    {
      id: 'llbot',
      label: 'LLBot（LuckyLilliaBot）',
      available: true,
      note: '用户自行安装并启动的外部 OneBot 11 后端（OneBot 11 插件）；SurfCore-X 不打包、不下载、不自动启动它。'
    },
    {
      id: 'legacy-snowluma',
      label: 'SnowLuma（默认）',
      available: true,
      note: '沿用现有 SnowLuma 直连；qq.backend 缺省时使用。'
    },
    {
      id: 'external-onebot',
      label: '外部 OneBot 11（external-onebot）',
      available: true,
      note: '通用外部 OneBot 11 后端；沿用 qq.httpUrl / qq.wsUrl / qq.accessToken 等原有字段。'
    }
  ];
}

function apiError(status, code, error, hint) {
  const err = new Error(error);
  err.httpStatus = status;
  err.apiCode = code;
  err.apiError = error;
  err.apiHint = hint || DEFAULT_HINT;
  return err;
}

function badRequest(error, hint) {
  return apiError(400, QQ_BACKEND_CODES.BAD_REQUEST, error, hint);
}

const text = (v) => (v === undefined || v === null ? '' : String(v).trim());
const clip = (v, n = 200) => { const s = String(v ?? ''); return s.length > n ? `${s.slice(0, n)}…` : s; };

function withTimeout(promise, ms, message) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error(message));
    }, ms);
    if (timer && typeof timer.unref === 'function') timer.unref();
    Promise.resolve(promise).then((value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    }, (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    });
  });
}

function normalizeLogin(value) {
  if (!value || typeof value !== 'object') return null;
  const userId = value.userId ?? value.user_id ?? value.uin ?? value.account;
  if (userId === undefined || userId === null || String(userId).trim() === '') return null;
  return { userId: String(userId), nickname: String(value.nickname ?? value.nick ?? '') };
}

function collectAllSecrets(cfg) {
  const out = [];
  const qq = cfg && cfg.qq && typeof cfg.qq === 'object' ? cfg.qq : {};
  const llbot = qq.llbot && typeof qq.llbot === 'object' ? qq.llbot : {};
  for (const s of [
    cfg?.snowluma?.accessToken, qq.accessToken, qq.httpToken, qq.wsToken,
    llbot.accessToken, llbot.httpToken, llbot.wsToken
  ]) {
    if (typeof s === 'string' && s.length > 0 && !out.includes(s)) out.push(s);
  }
  return out;
}

/**
 * 校验并归一 qq.llbot 的补丁。
 * 规则：
 *   - token 字段：null → 清空（''）；非空字符串 → 替换（trim 后非空）；'' / 纯空白 / 只有 '*' 的掩码 → 视为未修改（不放进返回对象）；
 *   - 其它字符串字段：null → ''；字符串 → trim（httpUrl/wsUrl 需合法）；
 *   - allowLaunch：布尔或 null（→false）；uin 也接受数字；其它类型或未知字段 → QQ_BACKEND_BAD_REQUEST；
 *   - 只读视图字段（tokenConfigured/notes/...）直接忽略。
 * 返回对象只含「本次要改的字段」。
 */
export function normalizeLLBotPatch(patchOrMissing) {
  if (patchOrMissing === MISSING) return {};
  const patch = patchOrMissing;
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    throw badRequest('llbot 必须是 JSON 对象', '只提交需要修改的 llbot 字段，例如 {"llbot":{"httpUrl":"http://127.0.0.1:3000"}}。');
  }
  const next = {};
  for (const [key, rawValue] of Object.entries(patch)) {
    if (rawValue === undefined) continue;
    if (LLBOT_VIEW_ONLY_FIELDS.has(key)) continue;
    if (!LLBOT_EDITABLE_FIELDS.includes(key)) {
      throw badRequest(
        `llbot 包含未知字段「${clip(key, 40)}」`,
        `可用字段：${LLBOT_EDITABLE_FIELDS.join('、')}；token 只写不改（留空）或传 null 清空。`
      );
    }
    if (LLBOT_TOKEN_FIELDS.has(key)) {
      if (rawValue === null) { next[key] = ''; continue; }
      if (typeof rawValue !== 'string') throw badRequest(`llbot.${key} 必须是字符串或 null`, `传入非空字符串替换，传 null 清空，不传则保留原值。`);
      if (rawValue.trim() === '') continue; // 留空 = 保留已保存的 token
      if (/^\*+$/.test(rawValue.trim())) continue; // 掩码回传（如 ********）不当成新 token
      next[key] = rawValue;
      continue;
    }
    if (key === 'allowLaunch') {
      if (rawValue === null) { next[key] = false; continue; }
      if (typeof rawValue !== 'boolean') throw badRequest('llbot.allowLaunch 必须是布尔值', 'Phase 1 不会自动启动 LLBot，可传 false 或省略。');
      next[key] = rawValue;
      continue;
    }
    if (rawValue === null) { next[key] = ''; continue; }
    if (typeof rawValue === 'number' && key === 'uin') { next[key] = String(rawValue); continue; }
    if (typeof rawValue !== 'string') {
      throw badRequest(`llbot.${key} 必须是字符串或 null`, `请检查 llbot.${key} 的取值。`);
    }
    let s = rawValue.trim();
    if (key === 'httpUrl' && s) {
      const n = normalizeHttpUrl(s);
      if (!n) throw badRequest('llbot.httpUrl 不是合法的 http(s) 地址', '填写形如 http://127.0.0.1:3000 的 LLBot OneBot 11 HTTP 动作地址（不是 WebUI 的 3080 端口）。');
      s = n;
    }
    if (key === 'wsUrl' && s) {
      const n = normalizeWsUrl(s);
      if (!n) throw badRequest('llbot.wsUrl 不是合法的 ws(s) 地址', '填写形如 ws://127.0.0.1:3001 的 LLBot OneBot 11 正向 WS 地址，可留空。');
      s = n;
    }
    next[key] = s;
  }
  return next;
}

export function createQQBackendApiService(deps = {}) {
  const json = deps.json ?? defaultJson;
  const readBody = deps.readBody ?? defaultReadBody;
  const sameOrigin = deps.sameOrigin ?? defaultSameOrigin;
  const readQqConfig = deps.readQqConfig;
  const saveQqConfig = deps.saveQqConfig;
  if (typeof readQqConfig !== 'function' || typeof saveQqConfig !== 'function') {
    throw new Error('createQQBackendApiService 需要 readQqConfig 与 saveQqConfig');
  }
  const env = deps.env && typeof deps.env === 'object' ? deps.env : process.env;
  const platform = deps.platform;
  const homeDir = deps.homeDir;
  const bridgeStatus = typeof deps.bridgeStatus === 'function' ? deps.bridgeStatus : null;
  const bridgeTimeoutMs = Number(deps.bridgeTimeoutMs) > 0 ? Number(deps.bridgeTimeoutMs) : 1500;
  const llbotTestTimeoutMs = Number(deps.llbotTestTimeoutMs) > 0 ? Number(deps.llbotTestTimeoutMs) : 5000;
  const fetchImpl = typeof deps.fetchImpl === 'function' ? deps.fetchImpl : undefined;
  const overviewFile = typeof deps.overviewFile === 'string' && deps.overviewFile ? deps.overviewFile : null;

  /** 读取保存后的 qq 配置节（readQqConfig 的 {config} 形态或直接 config 对象都兼容）。 */
  function readSaved() {
    const raw = readQqConfig();
    const cfg = raw && typeof raw === 'object' && raw.config && typeof raw.config === 'object'
      ? raw.config
      : (raw && typeof raw === 'object' ? raw : {});
    return cfg;
  }

  function savedLLBot(cfg) {
    return cfg && cfg.qq && cfg.qq.llbot && typeof cfg.qq.llbot === 'object' && !Array.isArray(cfg.qq.llbot) ? cfg.qq.llbot : {};
  }

  function savedBackendId(cfg) {
    const fromResolve = resolveQQBackend(cfg);
    return canonicalBackendId(fromResolve) || 'legacy-snowluma';
  }

  function readOverviewLogin() {
    if (!overviewFile) return null;
    try {
      const doc = JSON.parse(fs.readFileSync(overviewFile, 'utf8').replace(/^\uFEFF/, ''));
      return normalizeLogin(doc?.login);
    } catch {
      return null;
    }
  }

  function discoverFor(cfg) {
    return discoverLLBot({ config: savedLLBot(cfg), env, platform, homeDir });
  }

  /** 能力声明摘要：只挑可公开的字段，字符串统一脱敏、超出上限截断。 */
  function capabilityView(raw, secrets) {
    if (!raw || typeof raw !== 'object') return null;
    const str = (v, n) => (typeof v === 'string' && v ? clip(redactSecrets(v, secrets), n) : null);
    const summary = raw.summary && typeof raw.summary === 'object'
      ? {
          supported: Number(raw.summary.supported) || 0,
          unknown: Number(raw.summary.unknown) || 0,
          unsupported: Number(raw.summary.unsupported) || 0,
          total: Number(raw.summary.total) || 0,
        }
      : null;
    const gatedActions = Array.isArray(raw.gatedActions)
      ? raw.gatedActions.slice(0, 80).map((a) => ({
          action: str(a?.action, 120),
          status: str(a?.status, 32),
          source: str(a?.source, 64),
        })).filter((a) => a.action)
      : [];
    const backend = raw.backend && typeof raw.backend === 'object'
      ? { kind: str(raw.backend.kind, 64), version: str(raw.backend.version, 128) }
      : null;
    return {
      backend,
      summary,
      updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : null,
      invalidatedAt: Number.isFinite(Number(raw.invalidatedAt)) ? Number(raw.invalidatedAt) : null,
      invalidationReason: str(raw.invalidationReason, 200),
      gatedActions,
    };
  }

  /** 尽力读取运行时状态：任何失败都退化成 false/null + 简短 error，绝不抛、绝不阻塞。 */
  async function readRuntime(cfg, backend, resolved) {
    const runtime = {
      running: false, backendEffective: backend, connected: false, login: null, error: null,
      // 最近一次 QQ 发送被能力门控拒绝的只读快照（/api/status 的 snowluma 快照同名字段）。
      lastCapabilityFailAt: null,
      lastCapabilityError: null,
      lastCapabilityErrorCode: null,
      lastCapabilityErrorHint: null,
      lastCapabilityErrorAction: null,
      // 当前后端 capabilityReport 的摘要（未知/不支持计数 + 被门控的 action 列表）。
      capability: null,
    };
    let bridge = null;
    let readError = '';
    if (bridgeStatus) {
      try {
        bridge = await withTimeout(Promise.resolve().then(() => bridgeStatus()), bridgeTimeoutMs, '读取 QQ 桥接状态超时');
      } catch (err) {
        readError = clip(err?.message ?? err, 160);
      }
    }
    if (bridge && typeof bridge === 'object') {
      runtime.running = bridge.running === true;
      const be = bridge.backendEffective ?? bridge.backend ?? bridge.qq?.backend;
      if (typeof be === 'string' && be.trim()) runtime.backendEffective = canonicalBackendId(be) || be.trim();
      const conn = bridge.connected === true || bridge.snowluma?.connected === true || bridge.qq?.connected === true;
      runtime.connected = runtime.running && conn;
      let login = normalizeLogin(bridge.login ?? bridge.qq?.login);
      if (!login && runtime.connected) login = readOverviewLogin();
      runtime.login = login;
      const errText = bridge.error ?? (runtime.running ? (bridge.snowluma?.hint ?? bridge.qq?.error) : bridge.hint);
      if (typeof errText === 'string' && errText.trim()) runtime.error = clip(errText.trim(), 300);
    } else if (readError) {
      runtime.error = `读取 QQ 桥接状态失败：${readError}`;
    }
    const secrets = [...collectAllSecrets(cfg), resolved?.httpToken, resolved?.wsToken].filter((s) => typeof s === 'string' && s);
    if (runtime.error) runtime.error = redactSecrets(runtime.error, secrets);
    if (bridge && typeof bridge === 'object') {
      const snap = bridge.snowluma && typeof bridge.snowluma === 'object' ? bridge.snowluma : null;
      if (snap) {
        runtime.lastCapabilityFailAt = Number.isFinite(Number(snap.lastCapabilityFailAt)) && Number(snap.lastCapabilityFailAt) > 0 ? Number(snap.lastCapabilityFailAt) : null;
        runtime.lastCapabilityError = typeof snap.lastCapabilityError === 'string' && snap.lastCapabilityError ? clip(redactSecrets(snap.lastCapabilityError, secrets), 200) : null;
        runtime.lastCapabilityErrorCode = typeof snap.lastCapabilityErrorCode === 'string' && snap.lastCapabilityErrorCode ? clip(redactSecrets(snap.lastCapabilityErrorCode, secrets), 120) : null;
        runtime.lastCapabilityErrorHint = typeof snap.lastCapabilityErrorHint === 'string' && snap.lastCapabilityErrorHint ? clip(redactSecrets(snap.lastCapabilityErrorHint, secrets), 300) : null;
        runtime.lastCapabilityErrorAction = typeof snap.lastCapabilityErrorAction === 'string' && snap.lastCapabilityErrorAction ? clip(redactSecrets(snap.lastCapabilityErrorAction, secrets), 80) : null;
      }
      runtime.capability = capabilityView(bridge.capability, secrets);
      if (!runtime.capability && runtime.lastCapabilityError) {
        runtime.capability = {
          backend: { kind: runtime.backendEffective, version: null },
          summary: null,
          updatedAt: null,
          invalidatedAt: null,
          invalidationReason: null,
          gatedActions: runtime.lastCapabilityErrorAction ? [{ action: runtime.lastCapabilityErrorAction, status: 'unknown', source: null }] : [],
        };
      }
    }
    if (runtime.login) {
      runtime.login = {
        userId: redactSecrets(runtime.login.userId, secrets),
        nickname: redactSecrets(runtime.login.nickname, secrets)
      };
    }
    return runtime;
  }

  async function getState() {
    const cfg = readSaved();
    const backend = savedBackendId(cfg);
    const resolved = discoverFor(cfg);
    const llbot = publicLLBotView(resolved);
    const runtime = await readRuntime(cfg, backend, resolved);
    return { ok: true, backend, supportedBackends: supportedBackends(), llbot, runtime };
  }

  async function readJsonBody(req) {
    let raw;
    try {
      raw = await readBody(req);
    } catch (err) {
      throw badRequest(`读取请求体失败或请求体过大：${clip(err?.message ?? err, 80)}`, '请求体应为不超过 512KB 的 JSON 对象。');
    }
    if (raw === undefined || raw === null || String(raw).trim() === '') return {};
    let parsed;
    try {
      parsed = JSON.parse(String(raw));
    } catch {
      throw badRequest('请求体不是合法 JSON', '发送 JSON 对象，例如 {"backend":"llbot"} 或 {"llbot":{"httpUrl":"http://127.0.0.1:3000"}}。');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw badRequest('请求体必须是 JSON 对象', '发送 JSON 对象，例如 {"backend":"llbot"}。');
    }
    return parsed;
  }

  function requireSameOrigin(req) {
    let ok = true;
    try { ok = sameOrigin(req) === true; } catch { ok = false; }
    if (!ok) {
      throw apiError(403, QQ_BACKEND_CODES.BAD_REQUEST, '拒绝跨源写请求：Origin 与请求 Host 不一致', '请从本机 SurfCore 设置页发起请求（同源）。');
    }
  }

  function rejectUnknownTopLevel(body, allowed) {
    const unknown = Object.keys(body).filter((k) => !allowed.includes(k));
    if (unknown.length > 0) {
      throw badRequest(
        `请求包含未知字段：${unknown.map((k) => clip(k, 40)).join('、')}`,
        `只提交这些字段：${allowed.join('、')}。`
      );
    }
  }

  async function handleSave(req, res) {
    requireSameOrigin(req);
    const body = await readJsonBody(req);
    rejectUnknownTopLevel(body, ['backend', 'llbot']);

    const cfgBefore = readSaved();
    const patchQQ = {};
    let backendToSave;
    if (Object.prototype.hasOwnProperty.call(body, 'backend')) {
      const raw = body.backend;
      if (typeof raw !== 'string' || raw.trim() === '') {
        throw badRequest('backend 必须是非空字符串', `backend 只能是 ${QQ_BACKEND_ALLOWED.join('、')}。`);
      }
      const canon = canonicalBackendId(raw);
      if (!QQ_BACKEND_ALLOWED.includes(canon)) {
        throw apiError(400, QQ_BACKEND_CODES.UNKNOWN, `不支持的 QQ 后端「${clip(raw, 60)}」`, `backend 只能是 ${QQ_BACKEND_ALLOWED.join('、')}（llbot 的别名 lucky-lillia 也可接受）。`);
      }
      backendToSave = canon;
      patchQQ.backend = canon;
    }

    if (Object.prototype.hasOwnProperty.call(body, 'llbot')) {
      const patch = normalizeLLBotPatch(body.llbot);
      if (Object.keys(patch).length > 0) patchQQ.llbot = patch;
    }

    if (Object.keys(patchQQ).length > 0) {
      try {
        saveQqConfig({ qq: patchQQ });
      } catch (err) {
        throw apiError(
          500,
          QQ_BACKEND_CODES.SAVE_FAILED,
          `保存 QQ 后端配置失败：${clip(redactSecrets(err?.message ?? err, collectAllSecrets(cfgBefore)), 200)}`,
          '未保存本次修改。请检查 config.json 是否可写（关闭占用它的程序、确认磁盘空间），或查看插件日志后重试。'
        );
      }
    }

    let state;
    try {
      state = await getState();
    } catch (err) {
      const already = Object.keys(patchQQ).length > 0 ? '配置已保存，但' : '';
      throw apiError(
        500,
        QQ_BACKEND_CODES.READ_FAILED,
        `${already}重新读取 QQ 后端配置失败：${clip(redactSecrets(err?.message ?? err, collectAllSecrets(cfgBefore)), 200)}`,
        Object.keys(patchQQ).length > 0 ? '刷新页面重试；保存本身已成功（可查看 config.json 的 qq.backend / qq.llbot 确认）。' : '请确认 config.json 可读且格式正确，然后刷新设置页重试。'
      );
    }
    json(res, 200, state);
  }

  async function handleTest(req, res) {
    requireSameOrigin(req);
    const body = await readJsonBody(req);
    rejectUnknownTopLevel(body, ['llbot']);

    let cfgBefore = {};
    try { cfgBefore = readSaved(); } catch { cfgBefore = {}; }
    let draftPatch = {};
    if (Object.prototype.hasOwnProperty.call(body, 'llbot')) {
      // 草稿与保存用同一套取值校验：只覆盖 / 清空草稿里写到的字段，其余沿用已保存配置。
      draftPatch = normalizeLLBotPatch(body.llbot);
    }
    const merged = { ...savedLLBot(cfgBefore), ...draftPatch };
    let result;
    try {
      result = await testLLBotConnection({
        llbot: merged,
        env,
        platform,
        homeDir,
        fetchImpl,
        timeoutMs: llbotTestTimeoutMs
      });
    } catch (err) {
      result = {
        ok: false,
        code: LLBOT_ERROR_CODES.CONNECT_FAILED,
        error: `测试 LLBot 连接时出错：${clip(redactSecrets(err?.message ?? err, collectAllSecrets(cfgBefore)), 200)}`,
        hint: '请确认 LLBot 已自行启动、qq.llbot 配置正确后重试；未保存任何配置。'
      };
    }
    if (!result || typeof result !== 'object') {
      result = { ok: false, code: LLBOT_ERROR_CODES.BAD_RESPONSE, error: 'LLBot 探测结果为空', hint: '请确认 LLBot 的 OneBot 11 HTTP 服务可用后重试。' };
    }
    const status = result.ok === true ? 200 : statusForTestCode(result.code);
    json(res, status, result);
  }

  function statusForTestCode(code) {
    switch (code) {
      case LLBOT_ERROR_CODES.CONFIG_NOT_FOUND: return 404;
      case LLBOT_ERROR_CODES.HTTP_URL_MISSING: return 400;
      case LLBOT_ERROR_CODES.AUTH_REQUIRED: return 401;
      case LLBOT_ERROR_CODES.TIMEOUT: return 504;
      case LLBOT_ERROR_CODES.CONNECT_FAILED: return 502;
      case LLBOT_ERROR_CODES.BAD_RESPONSE: return 502;
      default: return 400;
    }
  }

  function pathOf(req, url) {
    if (url && typeof url.pathname === 'string') return url.pathname;
    try { return new URL(req.url ?? '/', 'http://127.0.0.1').pathname; } catch { return ''; }
  }

  async function handle(req, res, url) {
    let cfgForRedact = null;
    try {
      const pathname = pathOf(req, url);
      const isTest = /\/qq-backend\/test\/?$/.test(pathname);
      const isRoot = /\/qq-backend\/?$/.test(pathname);
      if (!isRoot && !isTest) {
        json(res, 404, { ok: false, code: QQ_BACKEND_CODES.BAD_REQUEST, error: `未知的 QQ 后端接口路径：${clip(pathname, 120)}`, hint: '使用 GET/POST /dsh-surfcore/api/qq-backend 或 POST /dsh-surfcore/api/qq-backend/test。' });
        return;
      }
      if (!isLoopbackReq(req)) {
        json(res, 403, { ok: false, code: QQ_BACKEND_CODES.BAD_REQUEST, error: 'QQ 后端接口只接受本机回环访问', hint: '请在本机通过 127.0.0.1 / localhost 打开 SurfCore 设置页后重试。' });
        return;
      }
      const method = String(req.method ?? '').toUpperCase();
      if (isTest) {
        if (method !== 'POST') {
          try { res.setHeader('Allow', 'POST'); } catch { /* 头已发送时由 json 的 try 兜底 */ }
          json(res, 405, { ok: false, code: QQ_BACKEND_CODES.BAD_REQUEST, error: `不支持的方法：${method || '未知'}（该接口只支持 POST）`, hint: '用 POST /dsh-surfcore/api/qq-backend/test，body 可带 {"llbot":{...}} 草稿；本接口不会写配置。' });
          return;
        }
        await handleTest(req, res);
        return;
      }
      if (method === 'GET') {
        let state;
        try {
          state = await getState();
        } catch (err) {
          throw apiError(
            500,
            QQ_BACKEND_CODES.READ_FAILED,
            `读取 QQ 后端配置失败：${clip(redactSecrets(err?.message ?? err, collectAllSecrets(cfgForRedact)), 200)}`,
            '请确认 config.json 可读且格式正确（可运行 npm run doctor 自检），然后刷新页面重试。'
          );
        }
        json(res, 200, state);
        return;
      }
      if (method === 'POST') {
        await handleSave(req, res);
        return;
      }
      try { res.setHeader('Allow', 'GET, POST'); } catch { /* 忽略 */ }
      json(res, 405, { ok: false, code: QQ_BACKEND_CODES.BAD_REQUEST, error: `不支持的方法：${method || '未知'}`, hint: 'GET 读取 QQ 后端配置与运行状态；POST 保存；POST .../test 做只读连接测试。' });
    } catch (err) {
      if (err && typeof err.httpStatus === 'number' && err.apiCode) {
        json(res, err.httpStatus, { ok: false, code: err.apiCode, error: String(err.apiError || err.message || '请求失败'), hint: String(err.apiHint || DEFAULT_HINT) });
        return;
      }
      if (!cfgForRedact) { try { cfgForRedact = readSaved(); } catch { cfgForRedact = null; } }
      const detail = clip(redactSecrets(err?.message ?? err ?? '未知错误', collectAllSecrets(cfgForRedact)), 240);
      json(res, 500, {
        ok: false,
        code: QQ_BACKEND_CODES.READ_FAILED,
        error: `处理 QQ 后端请求失败：${detail}`,
        hint: '请刷新设置页重试；若仍失败，查看插件日志最近一行，或运行 npm run doctor 自检。'
      });
    }
  }

  return { handle, getState, supportedBackends };
}
