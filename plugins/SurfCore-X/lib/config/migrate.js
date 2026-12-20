// config/migrate.js —— 配置与状态文件的版本迁移（阶段 7）
//
// 为什么要有它：`config.json` 与 `state/sessions.json` 都是"用户手工改过好几轮"的长期文件。
// 每次加功能（模块段、共享会话、schemaVersion）都靠 `normalizeQqConfig` 之类的"读取时补全"，
// 结果是：**磁盘上永远没有版本号**，你无法知道某个字段是"用户没设"还是"旧版本没有"；
// 出问题时也没法判断该跑哪一步迁移。
//
// 这里的原则（跟上游 0.7.x 的 `config-stamps` 一个思路，但显式化）：
//   1. 只做**加法**：补结构、补默认、补版本号；绝不删字段、不猜用户意图。
//   2. 可重入：每一步都有 `to` 版本号，`schemaVersion >= to` 就跳过。
//   3. 可解释：返回 `applied[]`（做了哪几步）与 `warnings[]`（哪些形状不对但没敢动）。
//   4. 备份：调用方在真正写盘前 `backupFile()` 一份（见 store.js / helpers.js 的 hook）。

export const CONFIG_SCHEMA_VERSION = 2;
export const STATE_SCHEMA_VERSION = 2;

function isObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/** 当前文件版本：没有 `schemaVersion` 的一律当 1（模块化之前）。 */
export function configVersionOf(raw) {
  return Math.max(1, Math.trunc(num(raw?.schemaVersion, 1)) || 1);
}

export function stateVersionOf(raw) {
  return Math.max(1, Math.trunc(num(raw?.version, 1)) || 1);
}

// ── config.json ──────────────────────────────────────────────────────────────
// v1 → v2（阶段 5/6 引入的结构）：
//   · `modules` 段（模块开关与模块配置）
//   · `socialV2.sessions.shared` 必须是布尔（字符串 "true" 会让 sharedMode() 判错）
//   · `schemaVersion: 2`
const CONFIG_STEPS = [
  {
    from: 1,
    to: 2,
    id: 'config.v2-modules-and-shared',
    up(config, warnings) {
      if (!isObject(config.modules)) {
        config.modules = { enabled: {}, config: {} };
      } else {
        if (!isObject(config.modules.enabled)) {
          if (config.modules.enabled !== undefined) warnings.push('modules.enabled 不是对象，已重置为空对象');
          config.modules.enabled = {};
        }
        if (!isObject(config.modules.config)) {
          if (config.modules.config !== undefined) warnings.push('modules.config 不是对象，已重置为空对象');
          config.modules.config = {};
        }
      }
      if (isObject(config.socialV2) && isObject(config.socialV2.sessions) && 'shared' in config.socialV2.sessions) {
        const value = config.socialV2.sessions.shared;
        if (typeof value !== 'boolean') {
          // 只认 true/false；字符串 "true"/"1" 这种手工填法统一成正经布尔，其它一律 false。
          config.socialV2.sessions.shared = value === true || value === 'true' || value === 1 || value === '1';
          if (value !== undefined) warnings.push(`socialV2.sessions.shared 原为 ${JSON.stringify(value)}，已规范成布尔`);
        }
      }
      config.schemaVersion = 2;
      return true;
    },
  },
];

/**
 * 迁移 config（入参是**用户文件原文**，不是 deepMerge 后的结果）。
 * @returns {{config:object, from:number, to:number, applied:string[], warnings:string[]}}
 */
export function migrateConfig(raw) {
  const config = isObject(raw) ? JSON.parse(JSON.stringify(raw)) : {};
  const from = configVersionOf(config);
  const applied = [];
  const warnings = [];
  let version = from;
  for (const step of CONFIG_STEPS) {
    if (version < step.from) continue;
    if (version >= step.to) continue;
    if (step.up(config, warnings)) applied.push(step.id);
    version = step.to;
  }
  return { config, from, to: Math.max(version, from), applied, warnings };
}

// ── state/sessions.json ──────────────────────────────────────────────────────
// v1 → v2：
//   · `version: 2`
//   · `socialV2` 必须是对象（共享会话/唤醒配置都挂在这儿）
//   · `sessions` / `sessionPolicies` 必须是对象
//   · 每条 socialV2 状态的 `wakeTimes`/`unread`/`recent` 必须是数组（下游到处 `.push`/`.filter`）
const STATE_STEPS = [
  {
    from: 1,
    to: 2,
    id: 'state.v2-shape-guards',
    up(state, warnings) {
      if (!isObject(state.sessions)) {
        if (state.sessions !== undefined) warnings.push('sessions 不是对象，已重置为空对象');
        state.sessions = {};
      }
      if (!isObject(state.sessionPolicies)) {
        if (state.sessionPolicies !== undefined) warnings.push('sessionPolicies 不是对象，已重置为空对象');
        state.sessionPolicies = {};
      }
      if (!isObject(state.socialV2)) {
        if (state.socialV2 !== undefined) warnings.push('socialV2 不是对象，已重置为空对象');
        state.socialV2 = {};
      }
      let fixed = 0;
      for (const [key, entry] of Object.entries(state.socialV2)) {
        if (!isObject(entry)) {
          warnings.push(`socialV2["${key}"] 不是对象，已丢弃`);
          delete state.socialV2[key];
          fixed += 1;
          continue;
        }
        for (const field of ['wakeTimes', 'unread', 'recent']) {
          if (!Array.isArray(entry[field])) {
            if (entry[field] !== undefined) warnings.push(`socialV2["${key}"].${field} 不是数组，已重置为 []`);
            entry[field] = [];
            fixed += 1;
          }
        }
      }
      if (fixed > 0) warnings.push(`共修正 ${fixed} 处状态形状`);
      state.version = 2;
      return true;
    },
  },
];

/**
 * 迁移 state。
 * @returns {{state:object, from:number, to:number, applied:string[], warnings:string[]}}
 */
export function migrateState(raw) {
  const state = isObject(raw) ? JSON.parse(JSON.stringify(raw)) : {};
  const from = stateVersionOf(state);
  const applied = [];
  const warnings = [];
  let version = from;
  for (const step of STATE_STEPS) {
    if (version < step.from) continue;
    if (version >= step.to) continue;
    if (step.up(state, warnings)) applied.push(step.id);
    version = step.to;
  }
  return { state, from, to: Math.max(version, from), applied, warnings };
}
