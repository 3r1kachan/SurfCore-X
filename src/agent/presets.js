// 本地 agent preset 层：列 preset、拼系统提示词、按安全白名单筛工具。
//
// 白名单是安全边界。权威实现是 plugins/surfcore/qq-tool-restrict.mjs 里的
// SAFE_PREFIXES / SAFE_EXACT / OWNER_ONLY_PREFIXES / OWNER_ONLY_EXACT
// （执行期 guard 与主人专属判断都看它）。那个文件依赖 DSH 插件环境，不能直接
// import，所以这里逐项复制同一份常量；改权威名单时必须同步改这里，并跑
// `node scripts/test-agent-presets.mjs`（会从权威文件源码里提取常量逐项对账）。
// 本层只做纯过滤，不放行任何白名单外的工具；主人专属工具是否生效由上层按会话决定。
import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';

const PRESETS_REL_DIR = path.join('dsh', 'agent-presets');
const AGENT_FILE = 'agent.cordis.yml';
const META_FILE = 'preset.yml';
const PROMPT_ENTRY_ID = 'persona';
const DEFAULT_PRESET_ID = 'qq-chat';
// 只回答 YES/NO 的判定器 preset：一个工具都不能给（历史实现靠哨兵前缀匹配不到真实工具）。
const NO_TOOLS_PRESETS = new Set(['qq-gate']);

// 与 plugins/surfcore/qq-tool-restrict.mjs 的 SAFE_PREFIXES 逐项、同序一致。
export const SAFE_PREFIXES = Object.freeze([
  'mcp__snowluma__',
  'mcp__snowluma-host__',
  'mcp__web-search-safe__',
  'mcp__minecraft__',
  'mcp__social__',
  'mcp__fs__',
  'computer_',
  'mcp__windows__',
  'mcp__modules__',
]);

// 与权威文件的 SAFE_EXACT 逐项、同序一致。
export const SAFE_EXACT = new Set([
  'ask_user_question',
  'todo_write',
  'see_now',
  'compress',
  'decompress',
  'search_context',
  'acp_status',
  'acp_cache',
  'generate_image',
  'generate_images',
  'edit_image',
  'find_inspiration',
  'canvas_state',
  'view_canvas',
  'windows_desktop',
  'windows_mcp_doctor',
  'search_meme_wiki',
  'feedback_meme_wiki',
]);

// 权威文件里的 qq-gate 哨兵前缀：匹配不到任何真实工具，表示「工具面全空」。
export const GATE_SENTINEL_PREFIX = 'mcp__gate-disabled__';

// 主人私聊专属工具；与权威文件的 OWNER_ONLY_PREFIXES / OWNER_ONLY_EXACT 一致。
export const OWNER_ONLY_PREFIXES = ['mcp__fs__'];
export const OWNER_ONLY_EXACT = new Set(['see_now']);

function presetsDirOf(root) {
  if (typeof root !== 'string' || root.trim() === '') {
    throw new Error('需要非空的 root（SurfCore 仓库根目录）才能定位 dsh/agent-presets');
  }
  return path.resolve(root, PRESETS_REL_DIR);
}

function compareIds(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** 解析 preset.yml；缺失、不可读、YAML 损坏都退回兜底值（名称=目录名，无 order）。 */
function readPresetMeta(presetDir, id) {
  const fallback = { name: id, description: '', order: null };
  let loaded;
  try {
    loaded = yaml.load(fs.readFileSync(path.join(presetDir, META_FILE), 'utf8'));
  } catch {
    return fallback;
  }
  if (!loaded || typeof loaded !== 'object' || Array.isArray(loaded)) return fallback;
  const rawOrder = loaded.order;
  const numericOrder = typeof rawOrder === 'string' && rawOrder.trim() !== '' ? Number(rawOrder) : NaN;
  const order = typeof rawOrder === 'number' && Number.isFinite(rawOrder)
    ? rawOrder
    : (Number.isFinite(numericOrder) ? numericOrder : null);
  return {
    name: typeof loaded.name === 'string' && loaded.name.trim() !== '' ? loaded.name : id,
    description: typeof loaded.description === 'string' ? loaded.description : '',
    order,
  };
}

/**
 * 列出本地 preset（同步）。
 * 只认 <root>/dsh/agent-presets/<id>/agent.cordis.yml 存在的目录；preset.yml 容错。
 * 排序：order 升序，无 order 排最后，order 相同按 id 字典序稳定排列。
 * @returns {{id:string,name:string,description:string,order:number|null,isDefault:boolean}[]}
 */
export function listLocalPresets({ root } = {}) {
  const dir = presetsDirOf(root);
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (error) {
    throw new Error(`无法读取本地 preset 目录 ${dir}：${error?.message ?? error}`, { cause: error });
  }
  const presets = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const id = entry.name;
    const presetDir = path.join(dir, id);
    const agentPath = path.join(presetDir, AGENT_FILE);
    try {
      fs.readFileSync(agentPath);
    } catch (error) {
      // 没有 agent.cordis.yml 的目录不算 preset；其它读取失败要显式报错，不能悄悄漏掉。
      if (error?.code === 'ENOENT') continue;
      throw new Error(`读取 preset 目录 ${dir} 下的 ${agentPath} 失败：${error?.message ?? error}`, { cause: error });
    }
    const meta = readPresetMeta(presetDir, id);
    presets.push({
      id,
      name: meta.name,
      description: meta.description,
      order: meta.order,
      isDefault: id === DEFAULT_PRESET_ID,
    });
  }
  presets.sort((a, b) => {
    if (a.order === null && b.order === null) return compareIds(a.id, b.id);
    if (a.order === null) return 1;
    if (b.order === null) return -1;
    if (a.order !== b.order) return a.order - b.order;
    return compareIds(a.id, b.id);
  });
  return presets;
}

/**
 * 读 preset 的 persona 提示词并替换 {{model}}。
 * prefix 必须非空，否则抛 code === 'PRESET_PROMPT_MISSING' 的错误；
 * 文件不存在抛 code === 'PRESET_FILE_NOT_FOUND' 的错误（message 带路径与排查提示）。
 */
export function buildSystemPrompt({ root, presetId, model } = {}) {
  if (typeof presetId !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(presetId)) {
    throw new Error(`无效的 presetId：${JSON.stringify(presetId)}（只允许字母、数字、点、下划线和连字符）`);
  }
  const dir = presetsDirOf(root);
  const file = path.join(dir, presetId, AGENT_FILE);
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') {
      const missing = new Error(`找不到 preset "${presetId}" 的配置文件：${file}。请确认 presetId 正确，并检查 ${dir} 下是否已安装该 preset。`, { cause: error });
      missing.code = 'PRESET_FILE_NOT_FOUND';
      missing.path = file;
      throw missing;
    }
    throw new Error(`无法读取 preset "${presetId}" 的配置文件 ${file}：${error?.message ?? error}`, { cause: error });
  }
  let doc;
  try {
    doc = yaml.load(text);
  } catch (error) {
    throw new Error(`无法解析 preset "${presetId}" 的配置文件 ${file}：${error?.message ?? error}`, { cause: error });
  }
  const entry = Array.isArray(doc) ? doc.find((item) => item && item.id === PROMPT_ENTRY_ID) : null;
  const rawPrefix = entry?.config?.prefix;
  if (typeof rawPrefix !== 'string' || rawPrefix.trim() === '') {
    const missing = new Error(`PRESET_PROMPT_MISSING: preset "${presetId}" 缺少非空的 persona.config.prefix（${file}）`);
    missing.code = 'PRESET_PROMPT_MISSING';
    missing.presetId = presetId;
    missing.path = file;
    throw missing;
  }
  const rawSuffix = entry?.config?.suffix;
  const suffix = typeof rawSuffix === 'string' ? rawSuffix : '';
  const modelName = String(model ?? '');
  const prefix = rawPrefix.replaceAll('{{model}}', modelName);
  const resolvedSuffix = suffix.replaceAll('{{model}}', modelName);
  return [prefix, resolvedSuffix].filter(Boolean).join('\n\n');
}

/** 工具名是否主人私聊专属（文件 / 看屏幕）。 */
export function isOwnerOnlyTool(name) {
  if (typeof name !== 'string' || name === '') return false;
  return OWNER_ONLY_PREFIXES.some((prefix) => name.startsWith(prefix)) || OWNER_ONLY_EXACT.has(name);
}

/**
 * 该 preset 允许的工具名规则：前缀规则原样列出 + 精确名；qq-gate 一律为空。
 * 注意：前缀条目是前缀规则（如 'mcp__snowluma__'），不是完整工具名；实际匹配用 isAllowedTool。
 * @returns {string[]}
 */
export function allowedToolNamesForPreset(presetId) {
  if (NO_TOOLS_PRESETS.has(presetId)) return [];
  return [...SAFE_PREFIXES, ...SAFE_EXACT];
}

/** 按白名单判断工具名是否被该 preset 允许（只管白名单，主人专属锁由调用方另判）。 */
export function isAllowedTool(presetId, name) {
  if (NO_TOOLS_PRESETS.has(presetId)) return false;
  if (typeof name !== 'string' || name === '') return false;
  return SAFE_EXACT.has(name) || SAFE_PREFIXES.some((prefix) => name.startsWith(prefix));
}

/**
 * 过滤工具项（形状 {name, ...}），保留原对象。
 * options.ownerOnly 默认 true：调用方已按会话决定放行主人专属工具（mcp__fs__* / see_now）；
 * 只有显式传 ownerOnly === false 时才剔除主人专属工具。
 */
export function filterToolsForPreset(presetId, tools, { ownerOnly = true } = {}) {
  if (!Array.isArray(tools)) return [];
  return tools.filter((tool) => {
    const name = tool?.name;
    if (!isAllowedTool(presetId, name)) return false;
    if (ownerOnly === false && isOwnerOnlyTool(name)) return false;
    return true;
  });
}
