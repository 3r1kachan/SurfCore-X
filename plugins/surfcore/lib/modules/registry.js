/**
 * 模块内核（ModuleHost）—— 让「核心」与「功能」彻底分开。
 *
 * 一句话：以前每个功能都要在 `lib/index.js`（4000 行）里加一段 handler、在
 * `lib/client.js`（6400 行）里加一个 tab、在 `config.json` 里加一串字段；
 * 现在功能是一个自包含目录，内核负责发现、装/卸、依赖、权限、配置、面板、工具白名单与日志。
 *
 * 目录约定（两者 manifest 格式完全一样）：
 *   · `plugins/surfcore/modules/builtin/<id>/` —— 随包发布的模块；
 *   · `<STATE_DIR>/modules.user/<id>/`        —— 使用者自己写的模块（不必改插件目录，升级不丢）；
 *   · 环境变量 `SURFCORE_MODULES_DIR` 可再挂一个目录（用 `;` 分隔）。
 *
 * 生命周期（每个模块最多跑一遍，失败隔离，不影响别的模块）：
 *   import → `setup(ctx)` → `start(ctx)` → （运行中）→ `stop(ctx)` → dispose
 *   `setup` 只该注册贡献点（路由/工具/面板/定时器），`start` 才做真正的 I/O；
 *   两者都可以是 async，抛错会记进 `lastError` 并在设置页红字显示。
 *
 * manifest 字段：
 *   id            小写字母开头，2–32 位，允许 a-z 0-9 _ -
 *   name/version/description/author/homepage
 *   apiVersion    必须是 1（内核版本不符会拒绝加载，而不是崩在半路）
 *   kind          "plugin"（默认，跑在 DSH 插件进程）| "bridge"（预留：需要 QQ 消息流的模块）
 *   deps          必须先启用的模块 id 数组
 *   optionalDeps  有就按需用、没有也能跑
 *   provides      自己提供的能力名（如 "bili.tools"）
 *   requires      需要别人提供的能力名；找不到就拒绝启用
 *   conflicts     与这些模块互斥
 *   permissions   qq | bili | llm | fs | shell | net | state —— 不给就用不到对应能力
 *   tools         [{ name, prefix?, exact?, ownerOnly?, description }]
 *   routes        [{ method, path, description }]（真正注册在模块 index.js 里）
 *   panel         { title, icon?, order?, sections: [{ title, note?, fields: [name] | "*" }] }
 *   app           { title?, icon?, order?, ui?, visible?, toggleLabel?, switches?, sections? }
 *                 给独立应用/通用页面渲染用：ui 是页面类型（voice / mc / bili / form），
 *                 visible:false 表示这个模块不单独出页；缺省=普通表单页。
 *                 switches 是顶部快捷开关声明：{ id, label, kind: 'services'|'mc', services?, title? }；
 *                 桌面端/宿主按它动态渲染开关，点击走 /services 或 /mc/*（模块停用时接口返回 409 + hint）。
 *                 sections 是主页面分区声明：[{ id, title, order?, icon? }]；collectDashboardSections()
 *                 把它输出成 kind:'status' 的分区（停用模块也显示，data.enabled=false）。
 *   dashboard     ctx.dashboard.register({ id, title, order?, icon?, kind?, collect? }) → dispose；
 *                 运行中模块注册的分区会与 manifest app.sections 合并（同 id 时运行时注册的优先）。
 *   config        schema（见 ./schema.js）
 *   defaultEnabled 布尔：没有显式开关时是否默认开（默认 false —— 代码执行权不默认给）
 *   requiresRestart 布尔：切换后是否需要重启 DSH（提示用）
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
// 模块里的 `ctx.log('已启动：%s', x)` 用 console.log 风格的占位符，
// 统一走 util.format 才不会把 `%s` 原样写进日志（2026-11-29 真机日志踩到）。
import { format as utilFormat } from 'node:util';
// 基础白名单（mcp__snowluma__ / mcp__social__ / mcp__fs__ …）在 qq-tool-restrict 里定义，
// 模块只负责「在它之上追加自己声明的工具」并「把停用模块的工具拉进黑名单」。
import { SAFE_TOOL_PREFIXES, SAFE_EXACT_TOOLS } from '../../qq-tool-restrict.mjs';
import { PLUGIN_ROOT, STATE_DIR } from '../paths.js';
import { backupFile, readJson, writeJsonAtomic } from '../store.js';
import {
  defaultsOf, describe as describeSchema, maskSecrets, normalizeSchema, restoreSecrets, validateConfig,
} from './schema.js';

export const API_VERSION = 1;
export const MODULE_KINDS = new Set(['plugin', 'bridge']);
export const PERMISSIONS = new Set(['qq', 'bili', 'llm', 'fs', 'shell', 'net', 'state', 'sharedSafe']);

// 权限分两类，别混：
//   · 能力（capability）= 会给模块注入 ctx.core 上的某一组函数：qq / bili / llm / fs / shell / net
//   · 标记（flag）= 不影响注入，只影响调度决策：state（能读写自己的数据目录）、sharedSafe（能跑在共享会话模式）
// scopedCore() 只负责能力那 6 个；`state`/`sharedSafe` 由 host 的其它逻辑读。
export const CAPABILITIES = Object.freeze(['qq', 'bili', 'llm', 'fs', 'shell', 'net']);
export const FLAG_PERMISSIONS = Object.freeze(['state', 'sharedSafe']);

const STATE_FILE = path.join(STATE_DIR, 'modules', 'state.json');
const TOOLS_FILE = path.join(STATE_DIR, 'modules', 'tools.json');
const LOG_DIR = path.join(STATE_DIR, 'modules', 'logs');
const BUILTIN_DIR = path.join(PLUGIN_ROOT, 'modules', 'builtin');
const USER_DIR = path.join(STATE_DIR, 'modules.user');
const LOG_LIMIT = 200;
const MAX_LOG_BYTES = 512 * 1024;

function nowIso() {
  return new Date().toISOString();
}

function ensureDir(dir) {
  try { fs.mkdirSync(dir, { recursive: true }); } catch {}
}

function safeId(id) {
  return /^[a-z][a-z0-9_-]{0,31}$/.test(String(id ?? ''));
}

/**
 * 模块在「应用程序」里的展示元数据。
 * app 没写时回落到 panel / name，保证任何模块在通用页面里都能被渲染（ui='form'）。
 */
function normalizeAppMeta(raw, id, warnings = []) {
  const app = raw.app && typeof raw.app === 'object' && !Array.isArray(raw.app) ? raw.app : {};
  const panel = raw.panel && typeof raw.panel === 'object' ? raw.panel : {};
  const order = (v, fb) => (Number.isFinite(Number(v)) ? Number(v) : fb);
  return {
    title: String(app.title ?? panel.title ?? raw.name ?? id).slice(0, 60),
    icon: String(app.icon ?? panel.icon ?? '').slice(0, 40),
    order: order(app.order, order(panel.order, 100)),
    ui: String(app.ui ?? 'form').slice(0, 40),
    visible: app.visible !== false,
    toggleLabel: String(app.toggleLabel ?? '').slice(0, 40),
    switches: normalizeSwitches(app),
    sections: normalizeSections(app.sections, warnings),
  };
}

const SWITCH_KINDS = new Set(['services', 'mc']);
const SWITCH_ID_RE = /^[a-z][a-z0-9_-]{0,31}$/;
const MAX_APP_SWITCHES = 6;

const SECTION_ID_RE = /^[a-z][a-z0-9_-]{0,31}$/;
const DEFAULT_SECTION_ORDER = 100;
const MAX_APP_SECTIONS = 12;

function sectionOrder(value) {
  if (value === undefined || value === null || value === '') return DEFAULT_SECTION_ORDER;
  const number = Number(value);
  return Number.isFinite(number) ? number : DEFAULT_SECTION_ORDER;
}

/**
 * 主页面分区声明（manifest app.sections）。
 * 返回规范化的 [{ id, title, order, icon }]；非法条目丢弃并把原因写进 warnings，不抛错。
 */
function normalizeSections(rawSections, warnings = []) {
  if (rawSections === undefined) return [];
  if (!Array.isArray(rawSections)) {
    warnings.push('app.sections 应为数组，已忽略');
    return [];
  }
  const out = [];
  const seen = new Set();
  for (let index = 0; index < rawSections.length; index += 1) {
    const raw = rawSections[index];
    const where = `app.sections[${index}]`;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      warnings.push(`${where} 已忽略：应为对象`);
      continue;
    }
    const id = String(raw.id ?? '').trim();
    if (!SECTION_ID_RE.test(id)) {
      warnings.push(`${where} 已忽略：id 不合法（需小写字母开头，1-32 位 a-z0-9_-）`);
      continue;
    }
    const title = String(raw.title ?? '').trim().slice(0, 60);
    if (!title) {
      warnings.push(`${where} 已忽略：缺少 title`);
      continue;
    }
    if (seen.has(id)) {
      warnings.push(`${where} 已忽略：id 重复（${id}）`);
      continue;
    }
    if (raw.order !== undefined && raw.order !== null && raw.order !== '' && !Number.isFinite(Number(raw.order))) {
      warnings.push(`${where} 的 order 不是数字，已用默认值 ${DEFAULT_SECTION_ORDER}`);
    }
    if (out.length >= MAX_APP_SECTIONS) {
      warnings.push(`${where} 已忽略：最多声明 ${MAX_APP_SECTIONS} 个分区`);
      continue;
    }
    seen.add(id);
    out.push({ id, title, order: sectionOrder(raw.order), icon: String(raw.icon ?? '').trim().slice(0, 40) });
  }
  return out;
}

/**
 * 允许模块在 app.switches 里声明顶部快捷开关，交给宿主/桌面端统一渲染。
 * 非法项静默丢弃（和 schema 对坏字段的处理一致），不让一个坏 manifest 炸整页。
 */
function normalizeSwitches(app) {
  const list = Array.isArray(app.switches) ? app.switches : [];
  const out = [];
  const seen = new Set();
  for (const raw of list) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const id = String(raw.id ?? '').trim();
    if (!SWITCH_ID_RE.test(id) || seen.has(id)) continue;
    const kind = String(raw.kind ?? 'services').trim();
    if (!SWITCH_KINDS.has(kind)) continue;
    const label = String(raw.label ?? app.toggleLabel ?? '').trim().slice(0, 40);
    if (!label) continue;
    const def = { id, label, kind, title: String(raw.title ?? '').slice(0, 200) };
    if (kind === 'services') {
      const services = Array.isArray(raw.services)
        ? raw.services.map((s) => String(s ?? '').trim()).filter((s) => SWITCH_ID_RE.test(s))
        : [];
      if (!services.length) continue;
      def.services = [...new Set(services)].slice(0, 8);
    }
    seen.add(id);
    out.push(def);
    if (out.length >= MAX_APP_SWITCHES) break;
  }
  return out;
}

function readPackageVersion() {
  try {
    return JSON.parse(fs.readFileSync(path.join(PLUGIN_ROOT, 'package.json'), 'utf8')).version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

/** 结构化错误：内核统一用 ok/code/error/hint（AGENTS.md §1.7）。 */
export class ModuleError extends Error {
  constructor(code, message, hint) {
    super(message);
    this.code = code;
    this.hint = hint;
  }
  toJSON() {
    return { ok: false, code: this.code, error: this.message, hint: this.hint };
  }
}

const TOOL_NAME_RE = /^[a-z][a-z0-9_-]{2,47}$/;

/**
 * 校验模块用 ctx.registerTool() 注册的工具定义。
 * 只做「能被 MCP 安全暴露」这一层校验：name 走白名单正则、description 必填（模型靠它选工具）、
 * inputSchema 缺省给空 object schema、handler 必须是函数。
 */
export function normalizeToolDefinition(tool) {
  if (!tool || typeof tool !== 'object') throw new ModuleError('module.tool', 'registerTool 需要一个对象', '至少要给 name / description / handler');
  const name = String(tool.name ?? '').trim();
  if (!TOOL_NAME_RE.test(name)) {
    throw new ModuleError('module.tool-name', `工具名 "${name.slice(0, 60)}" 不合法`, '用小写字母开头，只含小写字母/数字/下划线/短横线，长度 3-48，例如 dice、bili_hot');
  }
  const description = String(tool.description ?? '').trim();
  if (!description) throw new ModuleError('module.tool-description', `工具 ${name} 缺少 description`, '模型靠它决定要不要调用，必须写清「什么时候用、什么时候别用、返回什么」');
  if (typeof tool.handler !== 'function') throw new ModuleError('module.tool-handler', `工具 ${name} 缺少 handler 函数`, 'handler(args, ctx) 返回 { text } 或字符串；抛错会被转成工具错误');
  const inputSchema = tool.inputSchema && typeof tool.inputSchema === 'object'
    ? tool.inputSchema
    : { type: 'object', properties: {}, additionalProperties: false };
  return { name, description: description.slice(0, 2000), inputSchema };
}

/** 生命周期钩子的超时上限：模块写坏了不该把内核一起挂住。 */
const SETUP_TIMEOUT_MS = Math.max(1000, Number(process.env.SURFCORE_MODULE_SETUP_TIMEOUT_MS || 8000));
const STOP_TIMEOUT_MS = Math.max(1000, Number(process.env.SURFCORE_MODULE_STOP_TIMEOUT_MS || 5000));
/**
 * 模块 handler（路由/工具/钩子）的单次超时。模块和内核同进程，
 * 一个卡死的 await 会拖住整个 API —— 超时后内核返回 504 并计一次失败。
 */
const ROUTE_TIMEOUT_MS = Math.max(200, Number(process.env.SURFCORE_MODULE_ROUTE_TIMEOUT_MS || 20000));
/** 主页面分区 collect 的单分区超时（毫秒）；失败/超时只影响该分区，不拖垮整个聚合。 */
const DASHBOARD_COLLECT_TIMEOUT_MS = (() => {
  const raw = Number(process.env.SURFCORE_MODULE_DASHBOARD_TIMEOUT_MS || 3000);
  return Number.isFinite(raw) ? Math.max(50, raw) : 3000;
})();
/** 连续失败多少次后自动停用该模块（保护内核；停用后可在设置页一键重新启用）。 */
const CRASH_LIMIT = Math.max(1, Number(process.env.SURFCORE_MODULE_CRASH_LIMIT || 5));

/**
 * 给模块的 setup/start/stop 加超时。
 * 注意：这挡不住「同步死循环」（JS 单线程，setTimeout 永远排不上），只能挡「await 卡住」。
 * 真隔离要子进程/worker，属于后续版本的事，文档里写清了。
 */
function withTimeout(promise, ms, label) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new ModuleError('module.timeout', `${label} 超时（${Math.round(ms / 1000)} 秒）`, '检查模块里有没有死循环、没有 await 的同步阻塞，或超长的网络请求'));
    }, ms);
    Promise.resolve(promise).then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error) => { clearTimeout(timer); reject(error); },
    );
  });
}

export class ModuleHost {  /**
   * @param {object} options
   * @param {(msg: string, ...rest: any[]) => void} options.log 插件日志函数
   * @param {object} options.core 核心能力（按 permissions 过滤后才会交给模块）
   * @param {() => object} [options.getConfig] 读取 unified config（用于 config.json 里的 modules 段覆盖）
   */
  constructor({ log = () => {}, core = {}, shared = {}, apiPrefix = '/dsh-surfcore/api', getConfig = () => ({}) } = {}) {
    this.log = log;
    this.apiPrefix = String(apiPrefix).replace(/\/+$/, '');
    this.rawCore = core;
    this.shared = shared;
    this.getConfig = getConfig;
    this.packageVersion = readPackageVersion();
    this.records = new Map(); // id -> { manifest, fields, warnings, module, api, disposers, hooks, routes, timers, running, lastError, logs }
    /** 已经记过日志的 manifest.app 告警签名（同一模块同一组告警只记一次，避免每次 discover 刷日志）。 */
    this._metaWarningKeys = new Set();
    this.order = [];
    this.startedAt = null;
    this.state = this.readState();
    ensureDir(path.dirname(STATE_FILE));
    ensureDir(LOG_DIR);
  }

  // ── 状态持久化 ─────────────────────────────────────────────────────────────
  readState() {
    const raw = readJson(STATE_FILE, {}) ?? {};
    const modules = raw.modules && typeof raw.modules === 'object' ? raw.modules : {};
    const normalized = {};
    for (const [id, entry] of Object.entries(modules)) {
      if (!safeId(id) || !entry || typeof entry !== 'object') continue;
      normalized[id] = {
        enabled: entry.enabled === true,
        config: entry.config && typeof entry.config === 'object' ? entry.config : {},
        updatedAt: String(entry.updatedAt ?? ''),
        // 自动停用原因：下次启动时 UI 要能说清"上次为什么被关掉"
        autoDisabled: entry.autoDisabled && typeof entry.autoDisabled === 'object'
          ? { at: String(entry.autoDisabled.at ?? ''), reason: String(entry.autoDisabled.reason ?? '') }
          : null,
      };
    }
    return { version: 1, modules: normalized, updatedAt: String(raw.updatedAt ?? '') };
  }

  writeState() {
    ensureDir(path.dirname(STATE_FILE));
    backupFile(STATE_FILE, 'modules-state');
    this.state.updatedAt = nowIso();
    writeJsonAtomic(STATE_FILE, this.state);
  }

  stateOf(id) {
    return this.state.modules[id] ?? { enabled: undefined, config: {}, updatedAt: '' };
  }

  /** config.json 里的 modules.enabled / modules.config 优先（便于"先把配置写好再启动"）。 */
  configOverride(id) {
    let cfg = {};
    try { cfg = this.getConfig() ?? {}; } catch {}
    const mods = cfg && typeof cfg === 'object' ? cfg.modules ?? {} : {};
    const enabled = mods.enabled && typeof mods.enabled === 'object' ? mods.enabled[id] : undefined;
    const config = mods.config && typeof mods.config === 'object' ? mods.config[id] : undefined;
    return { enabled, config };
  }

  // ── 发现 ───────────────────────────────────────────────────────────────────
  moduleDirs() {
    const dirs = [{ dir: BUILTIN_DIR, origin: 'builtin' }];
    const extra = String(process.env.SURFCORE_MODULES_DIR ?? '').split(';').map((s) => s.trim()).filter(Boolean);
    for (const dir of extra) dirs.push({ dir, origin: 'env' });
    dirs.push({ dir: USER_DIR, origin: 'user' });
    return dirs;
  }

  normalizeManifest(raw, dirName, dir, origin) {
    if (!raw || typeof raw !== 'object') return null;
    const id = String(raw.id ?? dirName).trim();
    if (!safeId(id)) return null;
    const apiVersion = Number(raw.apiVersion ?? API_VERSION);
    const kind = String(raw.kind ?? 'plugin');
    const permissions = Array.isArray(raw.permissions) ? raw.permissions.map(String) : [];
    const appWarnings = [];
    const app = normalizeAppMeta(raw, id, appWarnings);
    if (appWarnings.length) this.warnManifestMeta(id, appWarnings);
    return {
      id,
      name: String(raw.name ?? id).slice(0, 60),
      version: String(raw.version ?? '0.0.0').slice(0, 24),
      apiVersion,
      kind: MODULE_KINDS.has(kind) ? kind : 'plugin',
      description: String(raw.description ?? '').slice(0, 400),
      author: String(raw.author ?? '').slice(0, 60),
      homepage: String(raw.homepage ?? '').slice(0, 300),
      deps: Array.isArray(raw.deps) ? raw.deps.map(String).filter(safeId) : [],
      optionalDeps: Array.isArray(raw.optionalDeps) ? raw.optionalDeps.map(String).filter(safeId) : [],
      provides: Array.isArray(raw.provides) ? raw.provides.map(String).slice(0, 20) : [],
      requires: Array.isArray(raw.requires) ? raw.requires.map(String).slice(0, 20) : [],
      conflicts: Array.isArray(raw.conflicts) ? raw.conflicts.map(String).filter(safeId) : [],
      permissions: permissions.filter((p) => PERMISSIONS.has(p)),
      unknownPermissions: permissions.filter((p) => !PERMISSIONS.has(p)),
      // 共享会话模式下能不能跑：manifest 显式写 sharedSafe:true，或 permissions 里带了 sharedSafe。
      // 没声明的模块默认「只在 per-key 模式下跑」——宁可少跑，也不能把别人的群串味。
      sharedSafe: raw.sharedSafe === true || permissions.includes('sharedSafe'),
      tools: Array.isArray(raw.tools) ? raw.tools.filter((t) => t && typeof t === 'object' && t.name) : [],
      panel: raw.panel && typeof raw.panel === 'object' ? raw.panel : null,
      app,
      /** app 元数据里被丢弃/纠正的条目（如非法 app.sections），供调用方展示；正常为空数组。 */
      appWarnings,
      config: raw.config && typeof raw.config === 'object' ? raw.config : {},
      defaultEnabled: raw.defaultEnabled === true,
      requiresRestart: raw.requiresRestart === true,
      origin,
      dir,
      entry: String(raw.entry ?? 'index.js'),
    };
  }

  /** manifest.app 告警落模块日志；同一签名只记一次。 */
  warnManifestMeta(id, warnings) {
    const key = `${id}\n${warnings.join('\n')}`;
    if (this._metaWarningKeys.has(key)) return;
    if (this._metaWarningKeys.size > 256) this._metaWarningKeys.clear();
    this._metaWarningKeys.add(key);
    this.pushLog(id, `manifest.app 告警：${warnings.join('；')}`);
  }

  discover() {
    const found = new Map();
    for (const { dir, origin } of this.moduleDirs()) {
      let entries = [];
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const moduleDir = path.join(dir, entry.name);
        try {
          const raw = JSON.parse(fs.readFileSync(path.join(moduleDir, 'manifest.json'), 'utf8'));
          const manifest = this.normalizeManifest(raw, entry.name, moduleDir, origin);
          if (!manifest) continue;
          if (found.has(manifest.id) && found.get(manifest.id).origin === 'builtin') continue; // 内置优先
          found.set(manifest.id, manifest);
        } catch {
          // manifest 坏了不该炸整页：留一条记录给 UI
          found.set(`__bad__${entry.name}`, null);
        }
      }
    }
    const manifests = [...found.values()].filter(Boolean);
    manifests.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    return manifests;
  }

  manifestOf(id) {
    return this.discover().find((item) => item.id === id) ?? null;
  }

  // ── 安装 / 卸载 / 重扫描（模块"装得进去"才算可装卸） ───────────────────────
  /** 重新读磁盘上的 manifest，返回和上次相比有没有新模块（UI 上的「重新扫描」）。 */
  rescan() {
    const list = this.discover();
    return {
      ok: true,
      count: list.length,
      modules: list.map((m) => ({ id: m.id, name: m.name, version: m.version, origin: m.origin, dir: m.dir })),
    };
  }

  /**
   * 从本地目录安装一个模块到 <STATE_DIR>/modules.user/<id>/。
   * 只做"复制 + 校验 manifest"，不做远程下载 —— 拿到的应该是解压好的模块目录。
   */
  async installFromDir(sourceDir, { id = '', overwrite = false } = {}) {
    const from = path.resolve(String(sourceDir ?? '').trim());
    if (!from) throw new ModuleError('module.install', '没给模块目录', '把解压后的模块目录路径填进来');
    let stat;
    try { stat = fs.statSync(from); } catch {
      throw new ModuleError('module.install-path', `目录不存在：${from}`, '确认路径；Windows 路径里的反斜杠不用转义（直接粘贴即可）');
    }
    if (!stat.isDirectory()) throw new ModuleError('module.install-path', `不是目录：${from}`, '选的是文件？解压后选模块文件夹');
    const manifestPath = path.join(from, 'manifest.json');
    if (!fs.existsSync(manifestPath)) throw new ModuleError('module.install-manifest', `目录里没有 manifest.json：${from}`, '模块根目录必须有 manifest.json（见 docs/guides/MODULES.md §最小模块）');
    let raw;
    try { raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8')); } catch (error) {
      throw new ModuleError('module.install-manifest', `manifest.json 不是合法 JSON：${error?.message ?? error}`, '检查多余逗号/中文引号；可用 node -e "JSON.parse(require(\'fs\').readFileSync(\'manifest.json\',\'utf8\'))" 验证');
    }
    const manifest = this.normalizeManifest(raw, id || path.basename(from), from, 'user');
    if (!manifest) throw new ModuleError('module.install-manifest', 'manifest.json 缺少合法 id（小写字母开头，2-32 位 a-z0-9_-）', '给 manifest.json 加 "id": "my-module" 再试');
    const target = path.join(USER_DIR, manifest.id);
    if (fs.existsSync(target) && !overwrite) {
      throw new ModuleError('module.exists', `已经装过同名模块：${manifest.id}`, '想覆盖就把「覆盖同名模块」勾上；不想覆盖就改 manifest 的 id');
    }
    ensureDir(USER_DIR);
    if (fs.existsSync(target)) fs.rmSync(target, { recursive: true, force: true });
    fs.cpSync(from, target, {
      recursive: true,
      filter: (src) => !/[\\/](node_modules|\.git|\.cache)$/.test(src),
    });
    this.pushLog(manifest.id, `已从 ${from} 安装到 ${target}`);
    const installed = this.manifestOf(manifest.id);
    return {
      ok: true,
      id: manifest.id,
      dir: target,
      restored: Boolean(installed),
      requiresRestart: installed?.requiresRestart === true,
      hint: '装好后到设置页 → 模块里点「启用」；若 manifest 写了 requiresRestart:true，需要重启 DSH。',
    };
  }

  /** 卸载用户模块（内置模块只能停用，不能删）。 */
  async uninstall(id, { deleteFiles = true } = {}) {
    const manifest = this.manifestOf(id);
    if (!manifest) throw new ModuleError('module.missing', `模块不存在：${id}`, '');
    if (manifest.origin === 'builtin') throw new ModuleError('module.builtin', `内置模块不能卸载：${id}`, '只能在设置页停用它');
    const dependents = this.dependentsOf(id);
    if (dependents.length) throw new ModuleError('module.has-dependents', `${id} 被这些模块依赖：${dependents.join(', ')}`, '先停用/卸载依赖它的模块');
    await this.stop(id, { reason: 'uninstall', disable: true });
    if (deleteFiles) {
      try { fs.rmSync(manifest.dir, { recursive: true, force: true }); } catch (error) {
        throw new ModuleError('module.uninstall', `删目录失败：${error?.message ?? error}`, `手动删掉 ${manifest.dir}`);
      }
    }
    delete this.state.modules[id];
    this.writeState();
    this.writeToolsSnapshot();
    return { ok: true, id, dir: manifest.dir };
  }

  // ── 启用状态 ───────────────────────────────────────────────────────────────
  isEnabled(id) {
    const manifest = this.manifestOf(id);
    if (!manifest) return false;
    if (String(process.env[`SURFCORE_MODULE_${id.toUpperCase().replace(/-/g, '_')}_DISABLED`] ?? '') === '1') return false;
    const override = this.configOverride(id).enabled;
    if (typeof override === 'boolean') return override;
    const state = this.stateOf(id).enabled;
    if (typeof state === 'boolean') return state;
    return manifest.defaultEnabled;
  }

  isRunning(id) {
    return this.records.get(id)?.running === true;
  }

  /**
   * 共享会话模式（一个 DSH 会话服务多个群）下「允许跑」的模块：
   *   · 必须是启用中（isEnabled）
   *   · 必须声明了 sharedSafe（默认 false，见 normalizeManifest）
   * 没声明的模块不是报错，而是**在共享模式下不参与调度**——它仍然可以被显式 start() 起来和调用，
   * 这样 per-key 模式的行为一个字都不变。
   */
  sharedEligible() {
    const all = this.discover().map((m) => m.id);
    const eligible = [];
    const skipped = [];
    for (const id of all) {
      const manifest = this.manifestOf(id);
      if (!manifest) continue;
      if (!this.isEnabled(id)) { skipped.push({ id, reason: 'disabled' }); continue; }
      if (manifest.sharedSafe !== true) { skipped.push({ id, reason: 'not-shared-safe' }); continue; }
      eligible.push(id);
    }
    return { eligible, skipped };
  }

  /** 依赖检查：返回挡住启用的条目（空数组=可以启用）。 */
  blockers(id) {
    const manifest = this.manifestOf(id);
    if (!manifest) return [{ code: 'module.missing', error: `模块不存在：${id}`, hint: '检查目录名与 manifest.json 的 id 是否一致' }];
    const out = [];
    if (manifest.apiVersion !== API_VERSION) {
      out.push({ code: 'module.api-version', error: `${manifest.name} 需要 apiVersion ${manifest.apiVersion}，内核是 ${API_VERSION}`, hint: '升级模块或改用兼容版本' });
    }
    for (const dep of manifest.deps) {
      if (!this.manifestOf(dep)) {
        out.push({ code: 'module.missing-dep', error: `缺少依赖模块：${dep}`, hint: `把 ${dep} 放进 modules/builtin 或 modules.user` });
        continue;
      }
      if (!this.isEnabled(dep)) {
        out.push({ code: 'module.dep-disabled', error: `依赖模块未启用：${dep}`, hint: `先启用 ${dep}` });
      }
    }
    for (const cap of manifest.requires) {
      const provider = this.discover().find((m) => m.provides.includes(cap) && this.isEnabled(m.id));
      if (!provider) {
        out.push({ code: 'module.missing-capability', error: `需要能力 ${cap}，但没有启用的模块提供它`, hint: '启用提供该能力的模块，或把它加进 optionalDeps' });
      }
    }
    for (const other of manifest.conflicts) {
      if (this.isEnabled(other)) {
        out.push({ code: 'module.conflict', error: `与已启用的 ${other} 互斥`, hint: `先停用 ${other}` });
      }
    }
    return out;
  }

  /** 被谁依赖（停用前的检查，避免"停了下游还开着"）。 */
  dependentsOf(id) {
    return this.discover().filter((m) => this.isEnabled(m.id) && m.deps.includes(id)).map((m) => m.id);
  }

  async setEnabled(id, enabled) {
    const manifest = this.manifestOf(id);
    if (!manifest) throw new ModuleError('module.missing', `模块不存在：${id}`, '刷新页面后重试');
    if (enabled) {
      const blockers = this.blockers(id);
      if (blockers.length) {
        const first = blockers[0];
        throw new ModuleError(first.code, first.error, first.hint);
      }
      this.state.modules[id] = { ...this.stateOf(id), enabled: true, updatedAt: nowIso() };
      this.writeState();
      return this.start(id);
    }
    const dependents = this.dependentsOf(id);
    if (dependents.length) {
      throw new ModuleError('module.has-dependents', `还有模块依赖它：${dependents.join('、')}`, '先停用这些模块再停用它');
    }
    this.state.modules[id] = { ...this.stateOf(id), enabled: false, updatedAt: nowIso() };
    this.writeState();
    return this.stop(id);
  }

  // ── 配置 ───────────────────────────────────────────────────────────────────
  configOf(id) {
    const manifest = this.manifestOf(id);
    const { fields } = normalizeSchema(manifest?.config ?? {});
    const merged = { ...defaultsOf(fields) };
    const stored = this.stateOf(id).config ?? {};
    const override = this.configOverride(id).config;
    for (const [key, value] of Object.entries(stored)) {
      if (key in fields) merged[key] = value;
    }
    if (override && typeof override === 'object') {
      for (const [key, value] of Object.entries(override)) {
        if (key in fields) merged[key] = value;
      }
    }
    return merged;
  }

  configMasked(id) {
    const manifest = this.manifestOf(id);
    const { fields } = normalizeSchema(manifest?.config ?? {});
    return maskSecrets(fields, this.configOf(id));
  }

  setConfig(id, patch) {
    const manifest = this.manifestOf(id);
    if (!manifest) throw new ModuleError('module.missing', `模块不存在：${id}`, '刷新页面后重试');
    const { fields, warnings } = normalizeSchema(manifest.config);
    if (warnings.length) this.pushLog(id, `manifest.config 告警：${warnings.join('；')}`);
    const current = this.configOf(id);
    const incoming = restoreSecrets(fields, patch, current);
    const result = validateConfig(fields, { ...current, ...incoming }, { partial: false });
    if (!result.ok) throw new ModuleError(result.code, result.error, result.hint);
    this.state.modules[id] = { ...this.stateOf(id), config: result.value, updatedAt: nowIso() };
    this.writeState();
    this.emit(`module.${id}.config`, result.value);
    const record = this.records.get(id);
    if (record?.module?.onConfigChange) {
      Promise.resolve()
        .then(() => record.module.onConfigChange(record.api, result.value))
        .catch((error) => this.pushLog(id, `onConfigChange 失败：${error?.message ?? error}`));
    }
    return result.value;
  }

  // ── 生命周期 ───────────────────────────────────────────────────────────────
  /** 拓扑排序：依赖在前；循环依赖直接报错（而不是无限递归）。 */
  startOrder(ids) {
    const pending = new Set(ids);
    const done = new Set();
    const order = [];
    let guard = 0;
    while (pending.size) {
      if (guard++ > ids.length * ids.length + 10) throw new ModuleError('module.cycle', '模块依赖成环，无法确定启动顺序', '检查各 manifest 的 deps');
      const ready = [...pending].filter((id) => {
        const manifest = this.manifestOf(id);
        if (!manifest) return true;
        return manifest.deps.filter((dep) => this.isEnabled(dep)).every((dep) => done.has(dep));
      });
      if (!ready.length) throw new ModuleError('module.cycle', `依赖成环：${[...pending].join('、')}`, '检查各 manifest 的 deps');
      for (const id of ready) {
        pending.delete(id);
        done.add(id);
        order.push(id);
      }
    }
    return order;
  }

  async startAll() {
    const ids = this.discover().filter((m) => this.isEnabled(m.id)).map((m) => m.id);
    let order;
    try {
      order = this.startOrder(ids);
    } catch (error) {
      this.log(`[modules] ${error.message}`);
      order = ids;
    }
    const results = [];
    for (const id of order) {
      if (this.isRunning(id)) continue;
      results.push({ id, ...(await this.start(id)) });
    }
    this.order = order;
    this.startedAt = nowIso();
    this.writeToolsSnapshot();
    return results;
  }

  async start(id) {
    const manifest = this.manifestOf(id);
    if (!manifest) return { ok: false, code: 'module.missing', error: `模块不存在：${id}`, hint: '' };
    if (this.isRunning(id)) return { ok: true, already: true, id };
    const blockers = this.blockers(id);
    if (blockers.length) return { ok: false, ...blockers[0], id };
    if (manifest.kind === 'bridge') {
      // 需要 QQ 消息流的模块：本版本只登记状态，真正的加载器在桥接进程（见 docs/guides/MODULES.md §桥接钩子）
      this.ensureRecord(manifest);
      const record = this.records.get(id);
      record.running = true;
      record.bridgePending = true;
      this.pushLog(id, 'kind=bridge：已登记，等待桥接进程加载');
      this.emit('module.started', { id, kind: 'bridge' });
      this.writeToolsSnapshot();
      return { ok: true, id, kind: 'bridge' };
    }
    const entry = path.join(manifest.dir, manifest.entry);
    if (!fs.existsSync(entry)) {
      const error = new ModuleError('module.entry-missing', `找不到入口：${entry}`, '确认 manifest.json 的 entry 指向存在的文件');
      this.ensureRecord(manifest).lastError = { ...error.toJSON(), at: nowIso() };
      return error.toJSON();
    }
    const record = this.ensureRecord(manifest);
    record.failures = 0;
    record.autoDisabled = null;
    let mod;
    try {
      mod = await import(`${pathToFileURL(entry).href}?v=${crypto.randomUUID()}`);
    } catch (error) {
      const wrapped = new ModuleError('module.import', `加载失败：${error?.message ?? error}`, '看 plugins/surfcore/lib/modules/logs 与 DSH 日志；语法错误会在 node --check 时暴露');
      record.lastError = { ...wrapped.toJSON(), at: nowIso() };
      this.pushLog(id, wrapped.message);
      return wrapped.toJSON();
    }
    const ctx = this.createContext(manifest, record);
    try {
      if (typeof mod.setup === 'function') await withTimeout(mod.setup(ctx), SETUP_TIMEOUT_MS, `${id} setup()`);
      if (typeof mod.start === 'function') await withTimeout(mod.start(ctx), SETUP_TIMEOUT_MS, `${id} start()`);
      record.running = true;
      record.lastError = null;
      record.startedAt = nowIso();
      this.pushLog(id, '已启动');
      this.emit('module.started', { id });
      this.writeToolsSnapshot();
      return { ok: true, id };
    } catch (error) {
      for (const dispose of record.disposers.reverse()) { try { await dispose?.(); } catch {} }
      record.disposers = [];
      record.hooks = [];
      record.routes = [];
      record.topRoutes = [];
      record.dashboardSections?.clear?.();
      const wrapped = error instanceof ModuleError
        ? error
        : new ModuleError('module.start-failed', `启动失败：${error?.message ?? error}`, '看该模块日志与 manifest；内核已回滚它注册的东西');
      record.lastError = { ...wrapped.toJSON(), at: nowIso() };
      this.pushLog(id, wrapped.message);
      return wrapped.toJSON();
    }
  }

  async stop(id, { reason = 'manual', disable = false } = {}) {
    const record = this.records.get(id);
    if (!record) {
      this.state.modules[id] = { ...this.stateOf(id), enabled: false, updatedAt: nowIso() };
      this.writeState();
      return { ok: true, already: true, id };
    }
    for (const timer of record.timers ?? []) { try { clearInterval(timer); clearTimeout(timer); } catch {} }
    record.timers = [];
    if (record.running && typeof record.module?.stop === 'function') {
      try { await withTimeout(record.module.stop(record.api), STOP_TIMEOUT_MS, `${id} stop()`); } catch (error) { this.pushLog(id, `stop() 失败：${error?.message ?? error}`); }
    }
    for (const dispose of record.disposers.reverse()) { try { await dispose?.(); } catch {} }
    record.disposers = [];
    record.hooks = [];
    record.routes = [];
    record.topRoutes = [];
    record.dashboardSections?.clear?.();
    record.running = false;
    record.failures = 0;
    if (disable) {
      const prev = this.stateOf(id);
      this.state.modules[id] = {
        ...prev,
        enabled: false,
        autoDisabled: record.autoDisabled ?? { at: nowIso(), reason: reason === 'auto' ? '连续失败自动停用' : `手动停用（${reason}）` },
        updatedAt: nowIso(),
      };
      this.writeState();
    }
    this.pushLog(id, reason === 'auto' ? `已自动停用：${record.autoDisabled?.reason ?? ''}` : '已停止');
    this.emit('module.stopped', { id, reason });
    this.writeToolsSnapshot();
    return { ok: true, id, reason };
  }

  async reload(id) {
    if (!this.isEnabled(id)) throw new ModuleError('module.disabled', `${id} 没启用，先启用再重载`, '在设置页打开开关');
    await this.stop(id);
    return this.start(id);
  }

  async stopAll() {
    for (const id of [...this.records.keys()].reverse()) await this.stop(id);
  }

  ensureRecord(manifest) {
    if (!this.records.has(manifest.id)) {
      const { fields, warnings } = normalizeSchema(manifest.config);
      this.records.set(manifest.id, {
        manifest,
        fields,
        warnings,
        module: null,
        api: null,
        disposers: [],
        hooks: [],
        routes: [],
        topRoutes: [],
        /** 主页面分区：sectionId → 注册项；stop/自动停用、启动失败回滚时清空。 */
        dashboardSections: new Map(),
        /** 模块自己注册的 MCP 类工具：name → { definition, handler }，只在运行时有效。 */
        customTools: new Map(),
        timers: [],
        running: false,
        startedAt: null,
        lastError: null,
        /** 连续失败计数（成功一次清零）；到 CRASH_LIMIT 自动停用。 */
        failures: 0,
        autoDisabled: null,
        logs: [],
      });
    }
    return this.records.get(manifest.id);
  }

  // ── 上下文 / 权限 ──────────────────────────────────────────────────────────
  /** 按 manifest.permissions 过滤核心能力：没申请就用不到，调用时给结构化错误。 */
  scopedCore(manifest) {
    const allow = new Set(manifest.permissions);
    const deny = (capability) => () => {
      throw new ModuleError('module.permission', `模块 ${manifest.id} 没有 ${capability} 权限`, `在它的 manifest.json 的 permissions 里加上 "${capability}"，然后重载模块`);
    };
    const wrap = (group, capability) => {
      const source = this.rawCore[group];
      if (!source) return null;
      if (!allow.has(capability)) {
        const blocked = {};
        for (const key of Object.keys(source)) blocked[key] = deny(capability);
        return blocked;
      }
      return source;
    };
    return {
      qq: wrap('qq', 'qq'),
      bili: wrap('bili', 'bili'),
      llm: wrap('llm', 'llm'),
      fs: wrap('fs', 'fs'),
      shell: wrap('shell', 'shell'),
      net: wrap('net', 'net'),
    };
  }

  /**
   * 给模块交出来的函数套一层：超时 + 连续失败熔断。
   * 目的不是"拦住所有崩溃"（同进程内存越界的拦不住），而是把
   * 「某个模块卡死/一直抛错」限制成「这个模块被停用」，而不是整个内核 500。
   */
  guardHandler(manifest, record, handler, label) {
    const host = this;
    return async (...args) => {
      try {
        const out = await withTimeout(Promise.resolve().then(() => handler(...args)), ROUTE_TIMEOUT_MS, label);
        record.failures = 0;
        return out;
      } catch (error) {
        const failures = (record.failures = (record.failures ?? 0) + 1);
        const isTimeout = error instanceof ModuleError && error.code === 'module.timeout';
        record.lastError = {
          code: isTimeout ? 'module.timeout' : 'module.crash',
          error: `${label} ${isTimeout ? '超时' : '失败'}：${error?.message ?? error}`,
          hint: `连续失败 ${failures}/${CRASH_LIMIT} 次；达到上限会自动停用该模块（设置页 → 模块）`,
          at: nowIso(),
        };
        host.pushLog(manifest.id, `${label} ${isTimeout ? '超时' : '失败'}（第 ${failures}/${CRASH_LIMIT} 次）：${error?.message ?? error}`);
        if (failures >= CRASH_LIMIT && record.running) {
          record.autoDisabled = { at: nowIso(), reason: `${label} 连续失败 ${failures} 次（最近：${error?.message ?? error}）` };
          host.pushLog(manifest.id, `连续失败 ${CRASH_LIMIT} 次，自动停用该模块以保护内核`);
          host.emit('module.auto-disabled', { id: manifest.id, reason: record.autoDisabled.reason });
          Promise.resolve()
            .then(() => host.stop(manifest.id, { reason: 'auto', disable: true }))
            .catch((err) => host.pushLog(manifest.id, `自动停用失败：${err?.message ?? err}`));
        }
        throw error;
      }
    };
  }

  createContext(manifest, record) {
    const dataDir = path.join(STATE_DIR, 'modules', 'data', manifest.id);
    ensureDir(dataDir);
    const host = this;
    const scoped = this.scopedCore(manifest);
    const reg = (dispose) => {
      if (typeof dispose === 'function') record.disposers.push(dispose);
      return dispose;
    };
    const api = {
      id: manifest.id,
      manifest,
      apiVersion: API_VERSION,
      pluginVersion: this.packageVersion,
      dataDir,
      stateDir: STATE_DIR,
      paths: {
        stateDir: STATE_DIR,
        pluginRoot: PLUGIN_ROOT,
        dataDir,
      },
      core: scoped,
      /** 内核 API 根的绝对前缀，内置模块用它把搬过来的旧路径接回去。 */
      apiPrefix: this.apiPrefix,
      /** 内核内部通道：只有内置模块该用（用户模块请走 core + 自己的配置）。 */
      shared: this.shared,
      log: (...args) => host.pushLog(manifest.id, utilFormat(...args)),
      config: {
        get: () => host.configOf(manifest.id),
        set: (patch) => host.setConfig(manifest.id, patch),
        schema: () => describeSchema(record.fields, record.warnings),
      },
      /** 注册 HTTP：路径自动挂在 /dsh-surfcore/api/modules/<id>/ 下。 */
      route: (method, routePath, handler) => {
        if (typeof handler !== 'function') throw new ModuleError('module.route', 'route handler 必须是函数', '');
        const normalizedMethod = String(method ?? 'GET').toUpperCase();
        const normalizedPath = `/${String(routePath ?? '').replace(/^\/+/, '')}`;
        const entry = { method: normalizedMethod, path: normalizedPath, handler: host.guardHandler(manifest, record, handler, `route ${normalizedMethod} ${normalizedPath}`), module: manifest.id };
        record.routes.push(entry);
        return reg(() => {
          const index = record.routes.indexOf(entry);
          if (index >= 0) record.routes.splice(index, 1);
        });
      },
      /**
       * 注册「原路径」路由：模块接管 /dsh-surfcore/api 下的既有接口（如 /api/voice）。
       * 用于把核心功能整块搬进模块——停用模块，这些接口就不存在了。
       * method 传 "ANY" 表示不限方法。
       */
      routeTop: (method, absolutePath, handler) => {
        if (typeof handler !== 'function') throw new ModuleError('module.route', 'routeTop handler 必须是函数', '');
        const suffix = `/${String(absolutePath ?? '').replace(/^\/+/, '')}`;
        const entry = { method: String(method ?? 'GET').toUpperCase(), path: `${this.apiPrefix}${suffix}`, handler: host.guardHandler(manifest, record, handler, `routeTop ${suffix}`), module: manifest.id };
        record.topRoutes.push(entry);
        return reg(() => {
          const index = record.topRoutes.indexOf(entry);
          if (index >= 0) record.topRoutes.splice(index, 1);
        });
      },
      /** 事件总线：模块之间只通过事件说话，不互相 import。 */
      on: (event, handler, { priority = 100 } = {}) => {
        if (typeof handler !== 'function') throw new ModuleError('module.hook', 'on() 需要函数', '');
        const entry = { id: manifest.id, event, handler, priority };
        record.hooks.push(entry);
        return reg(() => {
          const index = record.hooks.indexOf(entry);
          if (index >= 0) record.hooks.splice(index, 1);
        });
      },
      emit: (event, payload) => this.emit(event, payload),
      /** 定时器：stop() 时自动清理，避免"停用了还在跑"。 */
      every: (ms, fn) => {
        const delay = Math.max(1000, Number(ms) || 60000);
        const timer = setInterval(() => {
          Promise.resolve()
            .then(() => fn())
            .catch((error) => host.pushLog(manifest.id, `定时任务失败：${error?.message ?? error}`));
        }, delay);
        if (typeof timer.unref === 'function') timer.unref();
        record.timers.push(timer);
        return reg(() => clearInterval(timer));
      },
      /**
       * 注册一个「模块自己的工具」，真正会出现在 QQ 侧工具表里（由 mcp-modules 暴露）。
       * 和 manifest.tools（声明"要用别的插件的工具"，走白名单）是两回事。
       * 例：ctx.registerTool({ name: 'dice', description: '掷骰子', inputSchema: {...}, handler: async (args) => ({ text }) });
       */
      registerTool: (tool) => {
        const def = normalizeToolDefinition(tool);
        if (record.customTools.has(def.name)) throw new ModuleError('module.tool', `工具名 ${def.name} 已被本模块注册`, '换一个 name，或先调用上次返回的注销函数');
        record.customTools.set(def.name, { definition: def, handler: host.guardHandler(manifest, record, tool.handler, `tool ${def.name}`) });
        host.writeToolsSnapshot();
        return reg(() => {
          record.customTools.delete(def.name);
          host.writeToolsSnapshot();
        });
      },
      /**
       * 主页面分区：模块运行时把自己的数据块挂到主页面。
       * collect 可缺省（缺省时 data={}）；失败/超时只让这一项带 error，不影响其它分区。
       * 返回 dispose，和 route/on 一样进 record.disposers，stop/自动停用时统一回收。
       */
      dashboard: {
        register: (definition) => {
          const def = definition && typeof definition === 'object' && !Array.isArray(definition) ? definition : {};
          const sectionId = String(def.id ?? '').trim();
          if (!SECTION_ID_RE.test(sectionId)) {
            throw new ModuleError('module.dashboard-section', `dashboard.register 的 id 不合法：${sectionId || '(空)'}`, 'id 需以小写字母开头，1-32 位小写字母/数字/-/_（如 overview）');
          }
          const title = String(def.title ?? '').trim().slice(0, 60);
          if (!title) {
            throw new ModuleError('module.dashboard-section', `dashboard.register 缺少 title（id=${sectionId}）`, '给分区一个能在主页面上显示的标题');
          }
          if (def.collect != null && typeof def.collect !== 'function') {
            throw new ModuleError('module.dashboard-section', `dashboard.register 的 collect 必须是函数（id=${sectionId}）`, 'collect 可省略；需要动态数据时传 async () => 数据对象');
          }
          const sections = record.dashboardSections ?? (record.dashboardSections = new Map());
          if (sections.has(sectionId)) {
            throw new ModuleError('module.dashboard-section', `主页面分区 id 已被本模块注册：${sectionId}`, '换一个 id，或先调用上次返回的 dispose 注销');
          }
          const entry = {
            id: sectionId,
            title,
            order: sectionOrder(def.order),
            icon: String(def.icon ?? '').trim().slice(0, 40),
            kind: String(def.kind ?? 'custom').trim().slice(0, 40) || 'custom',
            collect: typeof def.collect === 'function' ? def.collect : null,
          };
          sections.set(sectionId, entry);
          return reg(() => {
            if (sections.get(sectionId) === entry) sections.delete(sectionId);
          });
        },
      },
      crypto: { randomUUID: () => crypto.randomUUID() },
    };
    api.scoped = scoped;
    record.api = api;
    record.module = null;
    return api;
  }

  // ── 事件 ───────────────────────────────────────────────────────────────────
  /** 同步发射：按 priority 升序执行，handler 抛错被隔离；返回 { stopped } 便于"拦截". */
  emit(event, payload = {}) {
    const handlers = [];
    for (const record of this.records.values()) {
      for (const hook of record.hooks ?? []) {
        if (hook.event === event) handlers.push(hook);
      }
    }
    handlers.sort((a, b) => (a.priority ?? 100) - (b.priority ?? 100));
    const result = { event, results: [], stopped: false };
    for (const hook of handlers) {
      try {
        const out = hook.handler(payload);
        if (out && typeof out.then === 'function') {
          out.catch((error) => this.pushLog(hook.id, `事件 ${event} 异步失败：${error?.message ?? error}`));
        }
        result.results.push({ id: hook.id, out });
        if (out && out.stop === true) { result.stopped = true; break; }
      } catch (error) {
        this.pushLog(hook.id, `事件 ${event} 失败：${error?.message ?? error}`);
      }
    }
    return result;
  }

  // ── 工具白名单快照（供 qq-tool-restrict 在别的调用点读取） ─────────────────
  toolsSnapshot() {
    // 起点是核心的白名单：模块不是「重定义白名单」，只是「追加 + 拉黑」。
    const prefixes = [...SAFE_TOOL_PREFIXES];
    const exact = [...SAFE_EXACT_TOOLS];
    const ownerOnly = [];
    const denied = [];
    const byModule = {};
    for (const manifest of this.discover()) {
      const enabled = this.isEnabled(manifest.id);
      const list = [];
      for (const tool of manifest.tools) {
        const name = String(tool.name ?? '');
        if (!name) continue;
        list.push(name);
        if (!enabled) {
          // 停用模块的工具进黑名单：这些名字的前缀（mcp__snowluma__ 等）通常还在白名单里，
          // 光「不加入白名单」是挡不住的，必须由 qq-tool-restrict 主动拒绝。
          denied.push(name);
          continue;
        }
        if (tool.ownerOnly === true) ownerOnly.push(name);
        if (tool.exact === true) exact.push(name);
        else prefixes.push(name);
      }
      byModule[manifest.id] = list;
    }
    // 模块自己注册的工具：真正交给 mcp-modules 暴露给模型的定义（只算运行中的模块）。
    const definitions = [];
    for (const record of this.records.values()) {
      if (!record.running || !record.customTools.size) continue;
      for (const entry of record.customTools.values()) {
        definitions.push({ ...entry.definition, module: record.manifest.id });
      }
    }
    return {
      version: 1,
      updatedAt: nowIso(),
      prefixes: [...new Set(prefixes)],
      exact: [...new Set(exact)],
      ownerOnly: [...new Set(ownerOnly)],
      denied: [...new Set(denied)],
      byModule,
      definitions,
    };
  }

  /**
   * 调一个模块注册的工具。
   * 找不到（模块没启用 / 名字写错 / handler 抛错）都给结构化错误，别让调用方猜。
   */
  async callTool(name, args = {}) {
    const toolName = String(name ?? '');
    for (const record of this.records.values()) {
      if (!record.running) continue;
      const entry = record.customTools.get(toolName);
      if (!entry) continue;
      try {
        const out = await entry.handler(args, record.api);
        if (typeof out === 'string') return { ok: true, text: out, module: record.manifest.id };
        if (out && typeof out === 'object') return { ok: true, ...out, module: record.manifest.id };
        return { ok: true, text: String(out ?? ''), module: record.manifest.id };
      } catch (error) {
        throw new ModuleError('module.tool-failed', `工具 ${toolName} 执行失败：${String(error?.message ?? error).slice(0, 200)}`, '看「设置 → 模块」里该模块的日志尾部');
      }
    }
    const known = [];
    for (const record of this.records.values()) {
      if (!record.running) continue;
      for (const key of record.customTools.keys()) known.push(key);
    }
    throw new ModuleError(
      'module.tool-not-found',
      `没有叫 ${toolName} 的模块工具`,
      known.length ? `当前可用：${known.join('、')}` : '当前没有任何模块注册工具：先启用模块，或让它 start() 里调 ctx.registerTool()',
    );
  }

  writeToolsSnapshot() {
    try {
      ensureDir(path.dirname(TOOLS_FILE));
      writeJsonAtomic(TOOLS_FILE, this.toolsSnapshot());
    } catch (error) {
      this.log(`[modules] 写工具快照失败：${error?.message ?? error}`);
    }
  }

  // ── 日志 ───────────────────────────────────────────────────────────────────
  pushLog(id, message) {
    const record = this.records.get(id);
    const line = `[${nowIso()}] ${message}`;
    if (record) {
      record.logs.push(line);
      if (record.logs.length > LOG_LIMIT) record.logs.splice(0, record.logs.length - LOG_LIMIT);
    }
    this.log(`[mod:${id}] ${message}`);
    try {
      const file = path.join(LOG_DIR, `${id}.log`);
      try {
        if (fs.statSync(file).size > MAX_LOG_BYTES) fs.renameSync(file, `${file}.1`);
      } catch {}
      fs.appendFileSync(file, `${line}\n`, 'utf8');
    } catch {}
  }

  // ── HTTP ───────────────────────────────────────────────────────────────────
  /**
   * 找「原路径」路由：只有精确相等或再往下一层才算命中，避免 /api/pet 抢走 /api/petition。
   * 命中多个时取最长路径（更具体的模块优先）。未命中返回 null，调用方继续走内核逻辑。
   */
  matchTopRoute(method, pathname) {
    const wanted = String(method ?? 'GET').toUpperCase();
    const hits = [];
    for (const record of this.records.values()) {
      if (!record.running) continue;
      for (const entry of record.topRoutes ?? []) {
        if (entry.method !== 'ANY' && entry.method !== wanted) continue;
        if (pathname === entry.path || pathname.startsWith(`${entry.path}/`)) hits.push(entry);
      }
    }
    if (!hits.length) return null;
    hits.sort((a, b) => b.path.length - a.path.length);
    return hits[0];
  }

  /** 分发模块自己的路由；返回 true 表示已处理。 */
  async handleRoute(req, res, urlPath, helpers) {
    const { json } = helpers;
    const match = /^\/?(?<id>[a-z][a-z0-9_-]{1,31})(?:\/(?<rest>.*))?$/.exec(String(urlPath ?? '').replace(/^\/+/, ''));
    if (!match) {
      json(res, 404, { ok: false, code: 'route.not-found', error: `没有这个模块路由：${urlPath}`, hint: '打开设置页 → 模块，看该模块声明的路由' });
      return true;
    }
    const id = match.groups.id;
    const rest = `/${match.groups.rest ?? ''}`;
    const record = this.records.get(id);
    const route = record?.routes?.find((item) => item.method === String(req.method ?? 'GET').toUpperCase() && item.path === rest);
    if (!route) {
      json(res, 404, { ok: false, code: 'route.not-found', error: `模块 ${id} 没有路由 ${req.method} ${rest}`, hint: '模块可能没启用；到设置页确认状态' });
      return true;
    }
    await route.handler(req, res);
    return true;
  }

  // ── 给设置页的数据 ─────────────────────────────────────────────────────────
  describe() {
    const manifests = this.discover();
    const list = manifests.map((manifest) => {
      const record = this.records.get(manifest.id);
      const { fields, warnings } = normalizeSchema(manifest.config);
      const blockers = this.isEnabled(manifest.id) ? [] : this.blockers(manifest.id);
      return {
        id: manifest.id,
        name: manifest.name,
        version: manifest.version,
        apiVersion: manifest.apiVersion,
        kind: manifest.kind,
        origin: manifest.origin,
        description: manifest.description,
        author: manifest.author,
        homepage: manifest.homepage,
        enabled: this.isEnabled(manifest.id),
        running: record?.running === true,
        bridgePending: record?.bridgePending === true,
        deps: manifest.deps,
        optionalDeps: manifest.optionalDeps,
        dependents: this.dependentsOf(manifest.id),
        provides: manifest.provides,
        requires: manifest.requires,
        conflicts: manifest.conflicts,
        permissions: manifest.permissions,
        unknownPermissions: manifest.unknownPermissions,
        sharedSafe: manifest.sharedSafe,
        tools: manifest.tools.map((t) => ({ name: t.name, ownerOnly: t.ownerOnly === true, description: String(t.description ?? '') })),
        routes: (record?.routes ?? []).map((r) => `${r.method} ${r.path}`),
        topRoutes: (record?.topRoutes ?? []).map((r) => `${r.method} ${r.path}`),
        customTools: [...(record?.customTools?.keys() ?? [])],
        panel: manifest.panel,
        app: manifest.app,
        installHint: String(manifest.installHint ?? ''),
        schema: describeSchema(fields, warnings),
        config: maskSecrets(fields, this.configOf(manifest.id)),
        blockers,
        requiresRestart: manifest.requiresRestart,
        startedAt: record?.startedAt ?? null,
        lastError: record?.lastError ?? null,
        failures: record?.failures ?? 0,
        crashLimit: CRASH_LIMIT,
        autoDisabled: record?.autoDisabled ?? this.stateOf(manifest.id).autoDisabled ?? null,
        logs: (record?.logs ?? []).slice(-40),
        dir: manifest.dir,
      };
    });
    return {
      ok: true,
      apiVersion: API_VERSION,
      pluginVersion: this.packageVersion,
      startedAt: this.startedAt,
      kindCounts: list.reduce((acc, item) => { acc[item.kind] = (acc[item.kind] ?? 0) + 1; return acc; }, {}),
      tools: this.toolsSnapshot(),
      modules: list,
    };
  }

  /**
   * 给「应用程序」用的模块视图：只给页面需要的字段，不暴露 dir / logs / tools / 路由。
   * 读写仍走 /api/modules：切开关 POST /api/modules/<id>/toggle、改配置 POST /api/modules/<id>/config。
   */
  appModules() {
    const manifests = this.discover();
    return manifests.map((manifest) => {
      const record = this.records.get(manifest.id);
      const { fields } = normalizeSchema(manifest.config);
      const enabled = this.isEnabled(manifest.id);
      return {
        id: manifest.id,
        name: manifest.name,
        version: manifest.version,
        apiVersion: manifest.apiVersion,
        kind: manifest.kind,
        origin: manifest.origin,
        description: manifest.description,
        installed: true,
        enabled,
        running: record?.running === true,
        bridgePending: record?.bridgePending === true,
        blockers: enabled ? [] : this.blockers(manifest.id),
        app: manifest.app,
        schema: describeSchema(fields),
        config: maskSecrets(fields, this.configOf(manifest.id)),
        requiresRestart: manifest.requiresRestart,
        lastError: record?.lastError ?? null,
        failures: record?.failures ?? 0,
      };
    });
  }

  /**
   * 主页面分区聚合：manifest app.sections（status）+ 运行中模块 ctx.dashboard.register 的分区。
   * 规则：
   *  - 停用的模块也输出 manifest 分区（data.enabled=false），让界面能显示「已停用」；
   *  - 运行中模块注册的同 id 分区覆盖 manifest 的同 id 分区，其它分区合并；
   *  - 每个 collect 单独 try/catch + 超时，失败只写进该项的 error，不拖垮整个数组；
   *  - 排序：moduleOrder → section.order → title。
   */
  async collectDashboardSections() {
    const out = new Map();
    const registered = [];
    for (const manifest of this.discover()) {
      const record = this.records.get(manifest.id);
      const enabled = this.isEnabled(manifest.id);
      const running = record?.running === true;
      const base = {
        moduleId: manifest.id,
        moduleName: manifest.name,
        moduleTitle: manifest.app?.title ?? manifest.name,
        moduleIcon: manifest.app?.icon ?? '',
        moduleOrder: Number.isFinite(Number(manifest.app?.order)) ? Number(manifest.app.order) : 100,
      };
      for (const section of manifest.app?.sections ?? []) {
        out.set(`${manifest.id}\u0000${section.id}`, {
          ...base,
          id: section.id,
          title: section.title,
          order: section.order,
          icon: section.icon,
          kind: 'status',
          data: {
            enabled,
            running,
            version: manifest.version,
            description: manifest.description,
          },
        });
      }
      if (running && record?.dashboardSections?.size) {
        for (const entry of record.dashboardSections.values()) registered.push({ manifest, base, entry });
      }
    }

    const collected = await Promise.all(registered.map(async ({ manifest, base, entry }) => {
      const item = {
        ...base,
        id: entry.id,
        title: entry.title,
        order: entry.order,
        icon: entry.icon,
        kind: entry.kind,
      };
      if (typeof entry.collect !== 'function') {
        item.data = {};
        return item;
      }
      try {
        const data = await withTimeout(
          Promise.resolve().then(() => entry.collect()),
          DASHBOARD_COLLECT_TIMEOUT_MS,
          `dashboard section ${entry.id}`,
        );
        item.data = data === undefined || data === null ? {} : data;
      } catch (error) {
        const message = String(error?.message ?? error);
        item.error = {
          code: 'dashboard.section.failed',
          error: message,
          hint: '打开模块日志查看；或在设置页停用该模块',
        };
        this.pushLog(manifest.id, `主页面分区 ${entry.id} 采集失败：${message}`);
      }
      return item;
    }));
    for (const item of collected) {
      out.set(`${item.moduleId}\u0000${item.id}`, item);
    }

    return [...out.values()].sort((a, b) => {
      if (a.moduleOrder !== b.moduleOrder) return a.moduleOrder - b.moduleOrder;
      if (a.order !== b.order) return a.order - b.order;
      const byTitle = String(a.title).localeCompare(String(b.title), 'zh-CN');
      if (byTitle) return byTitle;
      if (a.moduleId !== b.moduleId) return a.moduleId < b.moduleId ? -1 : 1;
      if (a.id !== b.id) return a.id < b.id ? -1 : 1;
      return 0;
    });
  }

  /** 供总览页一句话展示。 */
  summary() {
    const all = this.discover();
    const enabled = all.filter((m) => this.isEnabled(m.id));
    const running = all.filter((m) => this.isRunning(m.id));
    const failed = [...this.records.values()].filter((r) => r.lastError);
    return {
      total: all.length,
      enabled: enabled.length,
      running: running.length,
      failed: failed.map((r) => ({ id: r.manifest.id, name: r.manifest.name, ...r.lastError })),
      bridge: all.filter((m) => m.kind === 'bridge' && this.isEnabled(m.id)).map((m) => m.id),
    };
  }
}

export function createModuleHost(options) {
  return new ModuleHost(options);
}
