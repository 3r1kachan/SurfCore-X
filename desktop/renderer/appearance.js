import { DEFAULT_INSET, GRID, GRID_MAX, GRID_MIN, INSET_MAX, INSET_MIN } from './layout-grid.js';

export const MOTION_MIN = 0;
export const MOTION_MAX = 100;
export const MOTION_DEFAULT = 65;
export const MOTION_LEVELS = Object.freeze([
  Object.freeze({ id: 'off', label: '关闭', max: 0 }),
  Object.freeze({ id: 'low', label: '低', max: 30 }),
  Object.freeze({ id: 'medium', label: '中', max: 55 }),
  Object.freeze({ id: 'high', label: '高', max: 80 }),
  Object.freeze({ id: 'extreme', label: '极高', max: 100 }),
]);

const isMotion = (value) => Number.isInteger(value) && value >= MOTION_MIN && value <= MOTION_MAX;

export function motionLevelOf(level) {
  const value = isMotion(level) ? level : MOTION_DEFAULT;
  return MOTION_LEVELS.find((entry) => value <= entry.max)?.id ?? 'extreme';
}

export function motionProfile(level = MOTION_DEFAULT) {
  const value = isMotion(level) ? level : MOTION_DEFAULT;
  const off = value === 0;
  const ratio = value / 100;
  const power = off ? 0 : 0.32 + 1.9 * Math.pow(ratio, 1.15);
  const speed = 0.78 + ratio * 0.62;
  const strength = off ? 0 : 0.35 + 0.65 * Math.pow(ratio, 0.9);
  const id = motionLevelOf(value);
  return Object.freeze({
    value, id, off,
    label: MOTION_LEVELS.find((entry) => entry.id === id)?.label ?? '高',
    power: Number(power.toFixed(3)),
    speed: Number(speed.toFixed(3)),
    strength: Number(strength.toFixed(3)),
    durationMs: off ? 0 : Math.round(560 + value * 11),
    orb: Number((off ? 0 : 0.28 + strength * 0.72).toFixed(3)),
  });
}

export const APPEARANCE_KEY = 'surfcore.desktop.appearance.v1';
export const DEFAULT_APPEARANCE = Object.freeze({
  version: 1, mode: 'system', preset: 'minimal', gridSize: GRID, insetPercent: DEFAULT_INSET,
  sectionInsets: Object.freeze({}), themeColor: null, accentColor: null, motion: MOTION_DEFAULT,
});

export const MODES = [
  { value: 'system', label: '跟随系统' }, { value: 'light', label: '亮色' }, { value: 'dark', label: '暗色' },
];

export const BUILTIN_PRESETS = [
  { id: 'minimal', base: 'minimal', label: '默认简约风格', description: '实色表面，清晰边界，少装饰。' },
  { id: 'acrylic', base: 'acrylic', label: '默认亚克力风格', description: '冷调半透明面板，细颗粒纹理和柔和背景。' },
  { id: 'liquid', base: 'liquid', label: '默认液态毛玻璃风格', description: '圆润曲面、流动光晕和高光描边。' },
];

const ID = /^[a-z][a-z0-9_-]{0,31}$/;
const PRESET_ID = /^[a-z][a-z0-9_-]{0,31}(?::[a-z][a-z0-9_-]{0,31})?$/;
const SECTION_ID = /^(?!__proto__$)[^\u0000-\u001f\u007f]{1,220}$/;
const MAX_SECTIONS = 512;
const MAX_MODULE_PRESETS = 12;
const THEME_KIND = 'appearance';

const object = (v) => v && typeof v === 'object' && !Array.isArray(v);
const int = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
const bounded = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const hex = (v) => typeof v === 'string' && /^#[\da-f]{6}$/i.test(v);

export function readAppearance(raw) {
  if (!object(raw) || raw.version !== 1) throw new Error('不支持的个性化状态版本或格式');
  const { mode, preset, gridSize, insetPercent, sectionInsets, themeColor = null, accentColor = null, motion = MOTION_DEFAULT } = raw;
  if (!MODES.some((entry) => entry.value === mode)) throw new Error('外观模式无效');
  if (typeof preset !== 'string' || !PRESET_ID.test(preset)) throw new Error('风格 ID 无效');
  if (!int(gridSize, GRID_MIN, GRID_MAX)) throw new Error('网格大小超出范围');
  if (!int(insetPercent, INSET_MIN, INSET_MAX)) throw new Error('全局缩进超出范围');
  if (!isMotion(motion)) throw new Error('动画程度超出范围');
  for (const [name, value] of [['主题色', themeColor], ['增强色', accentColor]]) {
    if (value !== null && !hex(value)) throw new Error(`${name}必须是 #RRGGBB 颜色值或 null`);
  }
  if (!object(sectionInsets) || Object.entries(sectionInsets).length > MAX_SECTIONS) throw new Error('分区缩进格式无效或条目过多');
  const entries = Object.entries(sectionInsets);
  if (entries.some(([id, value]) => !SECTION_ID.test(id) || !int(value, INSET_MIN, INSET_MAX))) {
    throw new Error('分区缩进包含无效分区 ID 或数值');
  }
  entries.sort(([a], [b]) => a.localeCompare(b));
  return {
    version: 1, mode, preset, gridSize, insetPercent, sectionInsets: Object.fromEntries(entries),
    themeColor: themeColor === null ? null : themeColor.toLowerCase(),
    accentColor: accentColor === null ? null : accentColor.toLowerCase(),
    motion,
  };
}

export function appearanceIssue(code, error, hint) {
  return Object.assign(new Error(error), { code, detail: error, hint });
}

export function readAppearanceCache(target = globalThis) {
  try {
    const raw = target.localStorage.getItem(APPEARANCE_KEY);
    if (raw === null) return { value: DEFAULT_APPEARANCE, pending: false };
    const cache = JSON.parse(raw);
    if (!object(cache) || typeof cache.pending !== 'boolean') throw new Error('缓存结构无效');
    return { value: readAppearance(cache.appearance), pending: cache.pending };
  } catch (cause) {
    return { value: DEFAULT_APPEARANCE, pending: false, issue: appearanceIssue('appearance.cache-read', `无法读取本机个性化缓存：${cause.message}`, '先使用默认外观；保存个性化会重新建立可用缓存。') };
  }
}

export function writeAppearanceCache(value, pending, target = globalThis) {
  target.localStorage.setItem(APPEARANCE_KEY, JSON.stringify({ appearance: value, pending }));
}

export function resolveMode(mode, prefersDark) {
  return mode === 'system' ? (prefersDark ? 'dark' : 'light') : mode;
}

// Dashboard data channel, available to built-in plugins and user modules alike:
// api.dashboard.register({ id: 'themes', title: '自定义风格', kind: 'appearance',
//   collect: () => ({ version: 1, presets: [{ id: 'jade', label: '青玉', base: 'acrylic',
//     tokens: { accentLight: '#075d56', accentDark: '#77e5d2', tint: '#22af9b', radius: 16 } }] }) })
// No HTML/CSS/JS is evaluated. Colors are hex values; sizing tokens are bounded.
const TOKEN_RULES = { accentLight: hex, accentDark: hex, tint: hex, radius: (v) => bounded(v, 6, 28), blur: (v) => bounded(v, 0, 32) };

export function collectAppearancePresets(dashboard, clients = []) {
  const presets = [...BUILTIN_PRESETS];
  const issues = [];
  const seen = new Set(presets.map(({ id }) => id));
  const counts = new Map();
  const addIssue = (source, text) => issues.push(`${source}：${text}`);

  function add(moduleId, source, payload) {
    if (typeof moduleId !== 'string' || !ID.test(moduleId) || !object(payload) || payload.version !== 1 || !Array.isArray(payload.presets)) {
      addIssue(source, '预期 version: 1 和 presets 数组，声明未加载');
      return;
    }
    if (payload.presets.length > MAX_MODULE_PRESETS) addIssue(source, `每个模块最多 ${MAX_MODULE_PRESETS} 个风格`);
    for (const [i, raw] of payload.presets.slice(0, MAX_MODULE_PRESETS).entries()) {
      const where = `${source} #${i + 1}`;
      if (!object(raw) || typeof raw.id !== 'string' || !ID.test(raw.id) || typeof raw.label !== 'string' || !raw.label.trim() ||
          !BUILTIN_PRESETS.some(({ id }) => id === raw.base) || (raw.tokens !== undefined && !object(raw.tokens))) {
        addIssue(where, '缺少合法 id、label、base 或 tokens，不影响其他风格');
        continue;
      }
      const id = `${moduleId}:${raw.id}`;
      if (seen.has(id)) { addIssue(where, `风格 ID 重复（${id}）`); continue; }
      if ((counts.get(moduleId) ?? 0) >= MAX_MODULE_PRESETS) { addIssue(where, '此模块已达到风格数量上限'); break; }
      const entries = Object.entries(raw.tokens ?? {});
      const invalid = entries.find(([key, val]) => !Object.hasOwn(TOKEN_RULES, key) || !TOKEN_RULES[key](val));
      if (invalid) { addIssue(where, `无效主题 token：${invalid[0]}`); continue; }
      seen.add(id);
      counts.set(moduleId, (counts.get(moduleId) ?? 0) + 1);
      presets.push({ id, moduleId, base: raw.base, label: raw.label.trim().slice(0, 60),
        description: typeof raw.description === 'string' ? raw.description.slice(0, 150) : '模块提供的风格', tokens: Object.fromEntries(entries) });
    }
  }

  for (const mod of Array.isArray(dashboard?.modules) ? dashboard.modules : []) {
    if (!mod || mod.enabled === false || !Array.isArray(mod.sections)) continue;
    for (const section of mod.sections) {
      if (section?.kind !== THEME_KIND) continue;
      const source = `${mod.id}/${section.id}`;
      if (section.error) addIssue(source, `加载失败（${String(section.error.error ?? section.error.message ?? section.error).slice(0, 150)}）`);
      else add(mod.id, source, section.data);
    }
  }
  for (const [moduleId, payload] of clients) add(moduleId, `${moduleId}（客户端）`, payload);
  return { presets, issues };
}

export function themeTokens(preset, mode, appearance = null) {
  const { accentLight, accentDark, tint, radius, blur } = preset?.tokens ?? {};
  const accent = mode === 'dark' ? accentDark : accentLight;
  const userTheme = appearance && typeof appearance === 'object' ? appearance.themeColor : null;
  const userAccent = appearance && typeof appearance === 'object' ? appearance.accentColor : null;
  const accentSource = userTheme || accent;
  const tintSource = userAccent || tint || userTheme || accent;
  return {
    ...(accentSource ? { '--sc-accent-source': accentSource } : {}),
    ...(tintSource ? { '--sc-tint': tintSource } : {}),
    ...(accentSource ? { '--sc-theme-source': accentSource } : {}),
    ...(tintSource ? { '--sc-enhance-source': tintSource } : {}),
    ...(radius !== undefined ? { '--sc-radius': `${radius}px` } : {}),
    ...(blur !== undefined ? { '--sc-blur': `${blur}px` } : {}),
  };
}

const THEME_TOKEN_KEYS = ['--sc-accent-source', '--sc-tint', '--sc-radius', '--sc-blur', '--sc-theme-source', '--sc-enhance-source'];
const themeSignatures = new WeakMap();
const themeTransitionState = new WeakMap();
let themeTransitionRunId = 0;

function prefersReducedMotion(doc) {
  try {
    return Boolean(doc?.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
      ?? globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
  } catch { return false; }
}

function ensureThemeTransitionStyle(doc) {
  if (!doc?.head || typeof doc.createElement !== 'function' || doc.getElementById?.('sc-theme-transition-style')) return;
  const style = doc.createElement('style');
  style.id = 'sc-theme-transition-style';
  style.textContent = `
    @keyframes sc-theme-wash {
      0% { opacity: 0; transform: scale(calc(1 + var(--sc-tr-power, 1.45) * .045)); }
      16% { opacity: calc(.3 + var(--sc-tr-strength, .8) * .68); }
      55% { opacity: calc(.2 + var(--sc-tr-strength, .8) * .36); }
      100% { opacity: 0; transform: scale(1); }
    }
    @keyframes sc-theme-orb {
      0% { opacity: 0; transform: translate3d(10%, -6%, 0) scale(.55) rotate(-18deg); }
      28% { opacity: calc(.25 + var(--sc-tr-strength, .8) * .75); }
      100% { opacity: 0; transform: translate3d(-18%, 16%, 0) scale(calc(1 + var(--sc-tr-power, 1.45) * .18)) rotate(36deg); }
    }
    @keyframes sc-theme-sheen {
      0% { transform: translateX(-135%) skewX(-18deg); opacity: 0; }
      14% { opacity: calc(.45 + var(--sc-tr-strength, .8) * .55); }
      100% { transform: translateX(145%) skewX(-18deg); opacity: 0; }
    }
    @keyframes sc-theme-ring {
      0% { opacity: 0; transform: translate(-50%, -50%) scale(.06); }
      18% { opacity: calc(.3 + var(--sc-tr-strength, .8) * .55); }
      100% { opacity: 0; transform: translate(-50%, -50%) scale(1.05); }
    }
    @keyframes sc-theme-root-breathe {
      0%, 100% { filter: brightness(1) saturate(1); }
      30% { filter: brightness(calc(1 + var(--sc-tr-strength, .8) * .045)) saturate(calc(1 + var(--sc-tr-strength, .8) * .1)); }
    }
    .sc-theme-wash { position: fixed; inset: 0; z-index: 2147483000; pointer-events: none; overflow: hidden;
      background: radial-gradient(circle at 78% 12%, color-mix(in srgb, var(--sc-tr-accent) 46%, transparent), transparent 48%),
        radial-gradient(circle at 12% 88%, color-mix(in srgb, var(--sc-tr-tint) 42%, transparent), transparent 54%),
        linear-gradient(135deg, color-mix(in srgb, var(--sc-tr-tint) 20%, transparent), transparent 45%, color-mix(in srgb, var(--sc-tr-accent) 26%, transparent));
      animation: sc-theme-wash var(--sc-tr-duration, 1100ms) cubic-bezier(.2,.72,.2,1) forwards; }
    .sc-theme-wash::before { content: ''; position: absolute; width: 68vmax; height: 68vmax; right: -18vmax; top: -24vmax; border-radius: 50%;
      background: conic-gradient(from 210deg, transparent, color-mix(in srgb, var(--sc-tr-accent) 58%, transparent), transparent 42%, color-mix(in srgb, var(--sc-tr-tint) 52%, transparent), transparent 82%);
      filter: blur(calc(22px * var(--sc-tr-power, 1.45))); mix-blend-mode: screen;
      animation: sc-theme-orb var(--sc-tr-duration, 1100ms) cubic-bezier(.16,.8,.24,1) forwards; }
    .sc-theme-wash::after { content: ''; position: absolute; top: -30%; bottom: -30%; left: 0; width: 42%;
      background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--sc-tr-accent) 24%, transparent), transparent);
      animation: sc-theme-sheen var(--sc-tr-duration, 1100ms) cubic-bezier(.2,.72,.2,1) forwards; }
    .sc-theme-ring { position: fixed; left: 50%; top: 44%; width: 120vmax; height: 120vmax; border-radius: 50%; pointer-events: none; z-index: 2147482999; box-sizing: border-box;
      border: 2px solid color-mix(in srgb, var(--sc-tr-accent) 52%, transparent);
      box-shadow: 0 0 70px color-mix(in srgb, var(--sc-tr-tint) 30%, transparent), inset 0 0 80px color-mix(in srgb, var(--sc-tr-accent) 22%, transparent);
      animation: sc-theme-ring var(--sc-tr-duration, 1100ms) cubic-bezier(.16,.84,.3,1) forwards; }
    html.sc-theme-changing body, html.sc-theme-changing #root, html.sc-theme-changing .sc-topbar, html.sc-theme-changing .sc-card,
    html.sc-theme-changing .sc-btn, html.sc-theme-changing .sc-tab, html.sc-theme-changing .sc-prefs-panel,
    html.sc-theme-changing input, html.sc-theme-changing select {
      transition: background-color var(--sc-tr-duration, 900ms) cubic-bezier(.2,.72,.2,1), border-color var(--sc-tr-duration, 900ms) cubic-bezier(.2,.72,.2,1),
        color calc(var(--sc-tr-duration, 900ms) * .75) ease, box-shadow var(--sc-tr-duration, 900ms) ease, fill calc(var(--sc-tr-duration, 900ms) * .75) ease; }
    html.sc-theme-changing #root { animation: sc-theme-root-breathe var(--sc-tr-duration, 900ms) cubic-bezier(.2,.72,.2,1) forwards; }
    html.sc-theme-changing .sc-card, html.sc-theme-changing .sc-qqbridge-card, html.sc-theme-changing .sc-prefs-panel {
      box-shadow: 0 0 0 1px color-mix(in srgb, var(--sc-enhance-source, var(--sc-accent-source)) calc(var(--sc-tr-strength, .8) * 42%), transparent),
        0 0 calc(var(--sc-tr-strength, .8) * 30px) color-mix(in srgb, var(--sc-enhance-source, var(--sc-accent-source)) calc(var(--sc-tr-strength, .8) * 32%), transparent),
        var(--sc-shadow); }
    @media (prefers-reduced-motion: reduce) {
      .sc-theme-wash, .sc-theme-wash::before, .sc-theme-wash::after, .sc-theme-ring { animation: none; display: none; }
      html.sc-theme-changing, html.sc-theme-changing * { transition: none !important; animation: none !important; }
    }
  `;
  doc.head.appendChild(style);
}

function clearThemeTransition(root, runId) {
  const state = themeTransitionState.get(root);
  if (!state || (runId !== undefined && state.runId !== runId)) return;
  state.wash?.remove?.();
  state.ring?.remove?.();
  root.classList?.remove('sc-theme-changing');
  for (const key of ['--sc-tr-duration', '--sc-tr-power', '--sc-tr-strength', '--sc-tr-orb']) root.style?.removeProperty?.(key);
  if (state.timer) clearTimeout(state.timer);
  themeTransitionState.delete(root);
}

export function playThemeTransition(root, mode, tokens, motion = MOTION_DEFAULT) {
  const doc = root?.ownerDocument;
  if (!doc?.body || typeof doc.createElement !== 'function' || prefersReducedMotion(doc)) return;
  const profile = motionProfile(motion);
  if (profile.off) return;
  ensureThemeTransitionStyle(doc);
  clearThemeTransition(root);
  for (const stale of doc.querySelectorAll?.('.sc-theme-wash, .sc-theme-ring') ?? []) stale.remove?.();
  const html = doc.documentElement ?? root;
  const wash = doc.createElement('div');
  wash.className = 'sc-theme-wash';
  wash.setAttribute?.('aria-hidden', 'true');
  const ring = doc.createElement('div');
  ring.className = 'sc-theme-ring';
  ring.setAttribute?.('aria-hidden', 'true');
  const fallback = mode === 'dark' ? '#83b7ff' : '#225cb1';
  const accent = tokens['--sc-accent-source'] || fallback;
  const tint = tokens['--sc-tint'] || accent;
  for (const element of [wash, ring]) {
    element.style.setProperty('--sc-tr-accent', accent);
    element.style.setProperty('--sc-tr-tint', tint);
  }
  html.style?.setProperty?.('--sc-tr-duration', `${profile.durationMs}ms`);
  html.style?.setProperty?.('--sc-tr-power', String(profile.power));
  html.style?.setProperty?.('--sc-tr-strength', String(profile.strength));
  html.style?.setProperty?.('--sc-tr-orb', String(profile.orb));
  html?.classList?.add('sc-theme-changing');
  themeTransitionRunId += 1;
  const runId = themeTransitionRunId;
  const cleanup = () => clearThemeTransition(root, runId);
  wash.addEventListener?.('animationend', cleanup, { once: true });
  ring.addEventListener?.('animationend', cleanup, { once: true });
  doc.body.appendChild(wash);
  doc.body.appendChild(ring);
  themeTransitionState.set(root, { runId, timer: setTimeout(cleanup, profile.durationMs + 500), wash, ring });
}

export function previewThemeTransition(root, mode, preset, appearance = null) {
  const tokens = themeTokens(preset, mode, appearance);
  const motion = appearance && typeof appearance === 'object' && isMotion(appearance.motion) ? appearance.motion : MOTION_DEFAULT;
  playThemeTransition(root, mode, tokens, motion);
}

export function applyAppearance(root, mode, preset, appearance = null, options = {}) {
  root.dataset.scMode = mode;
  root.dataset.scStyle = preset.base;
  const motion = appearance && typeof appearance === 'object' && isMotion(appearance.motion) ? appearance.motion : MOTION_DEFAULT;
  const motionInfo = motionProfile(motion);
  root.dataset.scMotion = motionInfo.id;
  root.style.setProperty('--sc-motion-power', String(motionInfo.power));
  root.style.setProperty('--sc-motion-speed', String(motionInfo.speed));
  const tokens = themeTokens(preset, mode, appearance);
  for (const key of THEME_TOKEN_KEYS) {
    if (Object.hasOwn(tokens, key)) root.style.setProperty(key, tokens[key]);
    else root.style.removeProperty(key);
  }
  const signature = [mode, preset?.id ?? preset?.base ?? '', preset?.tokens ? JSON.stringify(preset.tokens) : '',
    tokens['--sc-accent-source'] ?? '', tokens['--sc-tint'] ?? '', tokens['--sc-radius'] ?? '', tokens['--sc-blur'] ?? ''].join('|');
  const previous = themeSignatures.get(root);
  themeSignatures.set(root, signature);
  if (previous && previous !== signature && options.animate !== false) playThemeTransition(root, mode, tokens, motion);
}

// A bundled client can call window.surfcoreAppearance.register(moduleId, payload).
// Re-registering the same module replaces its own snapshot; a stale disposer is harmless.
export function createAppearanceRegistry() {
  const entries = new Map();
  const listeners = new Set();
  let snapshot = [];
  const publish = () => {
    snapshot = [...entries].map(([id, { payload }]) => [id, payload]);
    for (const listener of listeners) listener();
  };
  return {
    register(id, payload) {
      const key = typeof id === 'string' ? id.slice(0, 64) : '';
      let copy = null;
      try { copy = structuredClone(payload); } catch { /* Invalid payload stays visible in the registry diagnostics. */ }
      const record = { payload: copy };
      entries.set(key, record);
      publish();
      return () => { if (entries.get(key) === record) { entries.delete(key); publish(); } };
    },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    snapshot: () => snapshot,
  };
}
