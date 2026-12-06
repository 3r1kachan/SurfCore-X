/**
 * 模块配置 schema —— 一个模块"可配置什么"的唯一定义处。
 *
 * 为什么要有它：以前每个功能都把参数散在 `store.js` 的 DEFAULT_UNIFIED 里，
 * 设置页再手写一遍表单，两边一旦不同步就出现"改了没效果"或"表单写着但代码不读"。
 * 现在模块只写一份声明，三件事由内核统一完成：
 *   1. 读写：默认值合成、类型收敛、边界检查、原子写；
 *   2. 设置页：`describe()` 的输出直接就是表单描述，前端不再认识任何具体字段；
 *   3. 错误：每条错误都带 `code / error / hint`（对应 AGENTS.md §1.7 的刚性要求）。
 *
 * 字段类型：string | text | number | integer | boolean | enum | list | json | path | secret | port | duration
 */

import { MASK } from '../store.js';

const MAX_STRING = 4000;
const TYPES = new Set(['string', 'text', 'number', 'integer', 'boolean', 'enum', 'list', 'json', 'path', 'secret', 'port', 'duration']);

function fail(path, code, error, hint) {
  return { ok: false, code, error, hint, path };
}

function labelOf(def, name) {
  return String(def?.label ?? name);
}

/** 把 manifest 里手写的 schema 收敛成内核内部结构；非法声明直接丢弃（并在 describe 里报 warning）。 */
export function normalizeSchema(schema) {
  const out = {};
  const warnings = [];
  if (!schema || typeof schema !== 'object') return { fields: out, warnings };
  for (const [name, raw] of Object.entries(schema)) {
    if (!/^[A-Za-z][A-Za-z0-9_.-]{0,63}$/.test(name)) {
      warnings.push(`字段名不合法，已忽略：${name}`);
      continue;
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      // 写错类型（例如 "config": { "x": "5" }）不能静默当 string ——
      // 否则设置页会冒出一个没人声明过的字段，且默认值读不出来。
      warnings.push(`${name}：字段声明必须是对象，已忽略`);
      continue;
    }
    const def = raw;
    const type = String(def.type ?? 'string');
    if (!TYPES.has(type)) {
      warnings.push(`${name}：未知类型 ${type}，已按 string 处理`);
    }
    const field = {
      name,
      type: TYPES.has(type) ? type : 'string',
      label: labelOf(def, name),
      hint: String(def.hint ?? ''),
      unit: String(def.unit ?? ''),
      placeholder: String(def.placeholder ?? ''),
      advanced: def.advanced === true,
      secret: def.secret === true || type === 'secret',
      required: def.required === true,
      multiline: type === 'text' || def.multiline === true,
      min: Number.isFinite(def.min) ? Number(def.min) : undefined,
      max: Number.isFinite(def.max) ? Number(def.max) : undefined,
      maxLen: Number.isFinite(def.maxLen) ? Number(def.maxLen) : undefined,
      options: [],
      default: def.default,
    };
    if (field.type === 'enum') {
      const options = Array.isArray(def.options) ? def.options : [];
      field.options = options
        .map((item) => (typeof item === 'object' && item
          ? { value: String(item.value ?? ''), label: String(item.label ?? item.value ?? '') }
          : { value: String(item), label: String(item) }))
        .filter((item) => item.value !== '');
      if (field.options.length === 0) warnings.push(`${name}：enum 没有 options，已忽略该字段`);
      if (field.options.length === 0) continue;
      if (field.default === undefined) field.default = field.options[0].value;
    }
    if (field.type === 'list' && field.default === undefined) field.default = [];
    if (field.type === 'json' && field.default === undefined) field.default = {};
    out[name] = field;
  }
  return { fields: out, warnings };
}

/** 由 schema 生成一份完整默认配置。 */
export function defaultsOf(fields) {
  const out = {};
  for (const field of Object.values(fields)) {
    out[field.name] = field.secret ? '' : cloneDefault(field.default, field.type);
  }
  return out;
}

function cloneDefault(value, type) {
  if (type === 'list') return Array.isArray(value) ? value.slice() : [];
  if (type === 'json') return value && typeof value === 'object' ? JSON.parse(JSON.stringify(value)) : {};
  if (type === 'boolean') return value === true;
  if (type === 'number' || type === 'integer' || type === 'port' || type === 'duration') {
    return Number.isFinite(value) ? Number(value) : 0;
  }
  return value === undefined || value === null ? '' : String(value);
}

/** 单字段校验 + 收敛。返回 { ok, value } 或 { ok:false, code, error, hint }。 */
export function validateValue(field, raw) {
  const p = field.name;
  switch (field.type) {
    case 'boolean': {
      if (typeof raw === 'boolean') return { ok: true, value: raw };
      if (raw === 'true' || raw === 1 || raw === '1') return { ok: true, value: true };
      if (raw === 'false' || raw === 0 || raw === '0') return { ok: true, value: false };
      if (raw === undefined || raw === null || raw === '') return { ok: true, value: field.default === true };
      return fail(p, 'invalid-boolean', `${field.label} 必须是 true / false`, '在设置页用开关切换，或在 config.json 里写 true / false');
    }
    case 'number':
    case 'integer':
    case 'port':
    case 'duration': {
      const num = typeof raw === 'number' ? raw : Number(String(raw ?? '').trim());
      if (!Number.isFinite(num)) {
        return fail(p, 'invalid-number', `${field.label} 必须是数字`, '只填数字，不要带单位（单位已标在输入框右侧）');
      }
      if (field.type === 'integer' && !Number.isInteger(num)) {
        return fail(p, 'invalid-integer', `${field.label} 必须是整数`, '去掉小数点部分');
      }
      if (field.type === 'port' && (num < 1 || num > 65535)) {
        return fail(p, 'invalid-port', `${field.label} 必须在 1–65535 之间`, '换一个没被占用的端口，例如 3100');
      }
      if (field.type === 'duration' && num <= 0) {
        return fail(p, 'invalid-duration', `${field.label} 必须大于 0`, '手填毫秒数，例如 60000 表示 1 分钟');
      }
      if (field.min !== undefined && num < field.min) {
        return fail(p, 'below-min', `${field.label} 不能小于 ${field.min}`, `改成 ≥ ${field.min} 的数字`);
      }
      if (field.max !== undefined && num > field.max) {
        return fail(p, 'above-max', `${field.label} 不能大于 ${field.max}`, `改成 ≤ ${field.max} 的数字`);
      }
      return { ok: true, value: field.type === 'integer' ? Math.round(num) : num };
    }
    case 'enum': {
      const value = String(raw ?? '');
      if (field.options.some((item) => item.value === value)) return { ok: true, value };
      return fail(p, 'invalid-enum', `${field.label} 只能是：${field.options.map((i) => i.value).join(' / ')}`,
        '设置页里是下拉框；手改 config.json 时要写选项里的原值');
    }
    case 'list': {
      let arr;
      if (Array.isArray(raw)) arr = raw;
      else if (typeof raw === 'string') arr = raw.split(/[,，\n]/);
      else if (raw === undefined || raw === null) arr = [];
      else return fail(p, 'invalid-list', `${field.label} 必须是字符串数组`, '用逗号分隔，或写成 ["a","b"]');
      const cleaned = arr.map((item) => String(item ?? '').trim()).filter(Boolean);
      const limit = field.maxLen ?? 200;
      if (cleaned.length > limit) return fail(p, 'too-many-items', `${field.label} 最多 ${limit} 项`, `删掉多余的 ${cleaned.length - limit} 项`);
      return { ok: true, value: [...new Set(cleaned)] };
    }
    case 'json': {
      if (raw && typeof raw === 'object') return { ok: true, value: raw };
      if (typeof raw === 'string') {
        const text = raw.trim();
        if (!text) return { ok: true, value: {} };
        try {
          const parsed = JSON.parse(text);
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            return fail(p, 'invalid-json', `${field.label} 必须是 JSON 对象`, '形如 {"k": 1}');
          }
          return { ok: true, value: parsed };
        } catch (error) {
          return fail(p, 'invalid-json', `${field.label} 不是合法 JSON：${error.message}`, '检查引号与逗号；不确定就点「恢复默认」');
        }
      }
      if (raw === undefined || raw === null) return { ok: true, value: {} };
      return fail(p, 'invalid-json', `${field.label} 必须是 JSON 对象`, '形如 {"k": 1}');
    }
    case 'path':
    case 'secret':
    case 'text':
    case 'string':
    default: {
      if (raw === undefined || raw === null) return { ok: true, value: field.secret ? '' : String(field.default ?? '') };
      if (typeof raw === 'object') return fail(p, 'invalid-string', `${field.label} 必须是文本`, '不要填对象或数组');
      const value = String(raw);
      const max = field.maxLen ?? (field.type === 'text' ? 20000 : MAX_STRING);
      if (value.length > max) {
        return fail(p, 'too-long', `${field.label} 太长（${value.length} > ${max} 字）`, `削到 ${max} 字以内`);
      }
      if (field.required && value.trim() === '') {
        return fail(p, 'required', `${field.label} 不能为空`, '填上内容再保存');
      }
      return { ok: true, value };
    }
  }
}

/**
 * 校验整份模块配置。
 * partial=true 时只校验出现的键（用于设置页局部保存），返回的 value 只含这些键。
 */
export function validateConfig(fields, input, { partial = false } = {}) {
  const errors = [];
  const value = partial ? {} : defaultsOf(fields);
  const source = input && typeof input === 'object' ? input : {};
  for (const key of Object.keys(source)) {
    if (!fields[key]) {
      errors.push({ path: key, code: 'unknown-field', error: `未知配置项：${key}`, hint: '删掉它，或先在 manifest 的 config 里声明' });
    }
  }
  for (const field of Object.values(fields)) {
    if (partial && !(field.name in source)) continue;
    const result = validateValue(field, source[field.name]);
    if (!result.ok) {
      errors.push({ path: result.path, code: result.code, error: result.error, hint: result.hint });
      continue;
    }
    value[field.name] = result.value;
  }
  if (errors.length) {
    return { ok: false, errors, error: errors[0].error, hint: errors[0].hint, code: 'config.invalid' };
  }
  return { ok: true, value, errors: [] };
}

/** 给 UI 用的掩码：secret 字段返回 ********（已配置）或空字符串（没配）。 */
export function maskSecrets(fields, value) {
  const out = { ...value };
  for (const field of Object.values(fields)) {
    if (!field.secret) continue;
    out[field.name] = out[field.name] ? MASK : '';
  }
  return out;
}

/** 保存时把 UI 回传的掩码还原成旧值，避免"没改也被写成 ********"。 */
export function restoreSecrets(fields, incoming, current) {
  const out = { ...(incoming && typeof incoming === 'object' ? incoming : {}) };
  for (const field of Object.values(fields)) {
    if (!field.secret) continue;
    if (out[field.name] === MASK) out[field.name] = current?.[field.name] ?? '';
    if (out[field.name] === MASK && !current) delete out[field.name];
  }
  return out;
}

/** 给设置页的表单描述（不含默认值里的密钥原文）。 */
export function describe(fields, warnings = []) {
  return {
    fields: Object.values(fields).map((field) => ({
      name: field.name,
      type: field.type,
      label: field.label,
      hint: field.hint,
      unit: field.unit,
      placeholder: field.placeholder,
      advanced: field.advanced,
      secret: field.secret,
      required: field.required,
      multiline: field.multiline,
      min: field.min,
      max: field.max,
      options: field.options,
      default: field.secret ? '' : field.default,
    })),
    warnings,
  };
}
