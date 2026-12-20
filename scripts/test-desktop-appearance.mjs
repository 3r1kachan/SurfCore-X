// Pure model, React SSR, and shipped renderer contracts; no running desktop/QQ.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import * as esbuild from '../desktop/node_modules/esbuild/lib/main.js';
import {
  APPEARANCE_KEY, BUILTIN_PRESETS, DEFAULT_APPEARANCE, applyAppearance, collectAppearancePresets,
  createAppearanceRegistry, MOTION_DEFAULT, MOTION_MAX, MOTION_MIN, motionLevelOf, motionProfile,
  readAppearance, readAppearanceCache, resolveMode, themeTokens, writeAppearanceCache,
} from '../desktop/renderer/appearance.js';
import { GRID_MIN, GRID_MAX, insetPixels, insetRect, snapRect } from '../desktop/renderer/layout-grid.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const src = path.join(root, 'desktop', 'renderer');
const read = (name) => fs.readFileSync(path.join(src, name), 'utf8');
const defaults = DEFAULT_APPEARANCE;

assert.deepEqual(['system', 'light', 'dark'].map((m) => [resolveMode(m, false), resolveMode(m, true)]), [['light', 'dark'], ['light', 'light'], ['dark', 'dark']]);
assert.deepEqual(readAppearance(defaults), defaults);
assert.deepEqual(readAppearance({ ...defaults, gridSize: GRID_MIN, insetPercent: 300, sectionInsets: { 'section:模块:a': 1 } }).sectionInsets, { 'section:模块:a': 1 });
for (const patch of [{ version: 2 }, { mode: 'auto' }, { preset: 'module:bad?css' }, { gridSize: GRID_MAX + 1 }, { insetPercent: 0 }, { motion: MOTION_MIN - 1 }, { motion: MOTION_MAX + 1 }, { motion: 1.5 }, { sectionInsets: { core: 301 } }, { sectionInsets: [] }]) {
  assert.throws(() => readAppearance({ ...defaults, ...patch }));
}
assert.equal(DEFAULT_APPEARANCE.motion, MOTION_DEFAULT);
assert.equal(readAppearance({ ...defaults, motion: 0 }).motion, 0);
assert.equal(readAppearance({ ...defaults, motion: 100 }).motion, 100);
const { motion: legacyMotion, ...legacyAppearance } = defaults;
assert.ok(legacyMotion > 0);
assert.equal(readAppearance(legacyAppearance).motion, MOTION_DEFAULT, '旧版已保存外观缺少 animation 字段时补默认值');
assert.deepEqual([0, 1, 30, 31, 55, 56, 80, 81, 100].map(motionLevelOf), ['off', 'low', 'low', 'medium', 'medium', 'high', 'high', 'extreme', 'extreme']);
const lowMotion = motionProfile(10), defaultMotion = motionProfile(), highMotion = motionProfile(100);
assert.equal(motionProfile(0).off, true);
assert.equal(motionProfile(0).power, 0);
assert.ok(lowMotion.power < defaultMotion.power && defaultMotion.power < highMotion.power);
assert.ok(lowMotion.durationMs < defaultMotion.durationMs && defaultMotion.durationMs < highMotion.durationMs);
assert.ok(lowMotion.strength < defaultMotion.strength && defaultMotion.strength < highMotion.strength);
assert.deepEqual(readAppearance({ ...defaults, themeColor: '#AA00CC', accentColor: '#123456' }), { ...defaults, themeColor: '#aa00cc', accentColor: '#123456' });
for (const patch of [{ themeColor: '#12345' }, { themeColor: 'red' }, { accentColor: 'url(x)' }, { accentColor: 123 }]) {
  assert.throws(() => readAppearance({ ...defaults, ...patch }));
}

const storage = new Map();
const target = { localStorage: { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) } };
assert.deepEqual(readAppearanceCache(target), { value: defaults, pending: false });
const choice = { ...defaults, mode: 'dark', preset: 'demo:jade', gridSize: 95 };
writeAppearanceCache(choice, true, target);
assert.deepEqual(readAppearanceCache(target), { value: choice, pending: true });
storage.set(APPEARANCE_KEY, '{broken');
const corrupt = readAppearanceCache(target);
assert.equal(corrupt.value, defaults);
assert.equal(corrupt.issue.code, 'appearance.cache-read');
assert.ok(corrupt.issue.hint);

const registry = createAppearanceRegistry();
let changes = 0;
const stop = registry.subscribe(() => { changes += 1; });
const jade = { id: 'jade', label: '青玉', base: 'acrylic', tokens: { accentDark: '#71e4cd', tint: '#227788', radius: 18 } };
const unregisterOld = registry.register('demo', { version: 1, presets: [jade] });
const before = registry.snapshot();
assert.equal(before, registry.snapshot(), 'React snapshots must be stable between subscriptions');
const unregisterLatest = registry.register('demo', { version: 1, presets: [jade, { id: 'bad', label: '坏数据', base: 'liquid', tokens: { tint: 'url(a)' } }] });
unregisterOld();
assert.equal(changes, 2);
const dashboard = { modules: [
  { id: 'community', enabled: true, sections: [
    { id: 'looks', kind: 'appearance', data: { version: 1, presets: [{ id: 'reef', label: '珊瑚', base: 'liquid', tokens: { blur: 22 } }] } },
    { id: 'oops', kind: 'appearance', error: { error: 'collector failed' } },
  ] },
  { id: 'disabled', enabled: false, sections: [{ id: 'looks', kind: 'appearance', data: { version: 1, presets: [jade] } }] },
] };
const themes = collectAppearancePresets(dashboard, registry.snapshot());
assert.deepEqual(themes.presets.map((p) => p.id), ['minimal', 'acrylic', 'liquid', 'community:reef', 'demo:jade']);
assert.match(themes.issues.join(' '), /collector failed/);
assert.match(themes.issues.join(' '), /无效主题 token：tint/);
const inline = new Map();
const doc = { dataset: {}, style: { setProperty: (k, v) => inline.set(k, v), removeProperty: (k) => inline.delete(k) } };
applyAppearance(doc, 'dark', themes.presets.at(-1));
assert.deepEqual(doc.dataset, { scMode: 'dark', scStyle: 'acrylic', scMotion: 'high' });
assert.equal(inline.get('--sc-accent-source'), '#71e4cd');
assert.equal(inline.get('--sc-radius'), '18px');
assert.ok(Number(inline.get('--sc-motion-power')) > 1, '默认动画强度应强于旧版低/中档');
assert.ok(Number(inline.get('--sc-motion-speed')) > 1);
applyAppearance(doc, 'dark', themes.presets.at(-1), { ...defaults, motion: 100 });
assert.equal(doc.dataset.scMotion, 'extreme');
assert.equal(inline.get('--sc-motion-power'), String(highMotion.power));
applyAppearance(doc, 'dark', themes.presets.at(-1), { ...defaults, motion: 0 });
assert.equal(doc.dataset.scMotion, 'off');
assert.equal(inline.get('--sc-motion-power'), '0');
const customTokens = themeTokens(themes.presets.at(-1), 'dark', { themeColor: '#aa00cc', accentColor: '#123456' });
assert.equal(customTokens['--sc-accent-source'], '#aa00cc');
assert.equal(customTokens['--sc-theme-source'], '#aa00cc');
assert.equal(customTokens['--sc-tint'], '#123456');
assert.equal(customTokens['--sc-enhance-source'], '#123456');
applyAppearance(doc, 'dark', themes.presets.at(-1), { themeColor: '#aa00cc', accentColor: '#123456' });
assert.equal(inline.get('--sc-accent-source'), '#aa00cc');
assert.equal(inline.get('--sc-tint'), '#123456');
assert.equal(inline.get('--sc-theme-source'), '#aa00cc');
assert.equal(inline.get('--sc-enhance-source'), '#123456');
applyAppearance(doc, 'dark', themes.presets.at(-1), { themeColor: null, accentColor: null });
assert.equal(inline.get('--sc-accent-source'), '#71e4cd');
assert.equal(inline.get('--sc-tint'), '#227788');
applyAppearance(doc, 'light', BUILTIN_PRESETS[0]);
assert.deepEqual(doc.dataset, { scMode: 'light', scStyle: 'minimal', scMotion: 'high' });
for (const key of ['--sc-accent-source', '--sc-tint', '--sc-radius', '--sc-blur', '--sc-theme-source', '--sc-enhance-source']) {
  assert.equal(inline.has(key), false, `switching back clears module override ${key}`);
}
unregisterLatest();
assert.equal(registry.snapshot().length, 0);
stop();

for (const grid of [GRID_MIN, 80, 96, GRID_MAX]) {
  const raw = { x: 120, y: 140, w: 480, h: 470, hidden: true };
  const snapped = snapRect(raw, 1600, grid);
  assert.ok([snapped.x, snapped.y, snapped.w, snapped.h].every((v) => v % grid === 0));
  assert.equal(snapped.hidden, true);
  const base = { x: 0, y: 0, w: 380, h: 230 };
  const low = insetRect(base, grid, 1);
  const high = insetRect(base, grid, 300);
  const neighbor = insetRect({ ...base, x: base.w }, grid, 1);
  assert.equal(low.x, insetPixels(grid, 1));
  assert.ok(low.x + low.w < neighbor.x && high.x + high.w < neighbor.x);
  assert.ok(high.w >= 240 && high.h >= 116 && high.x >= low.x && high.y >= low.y);
  assert.deepEqual(base, { x: 0, y: 0, w: 380, h: 230 });
}

const bundle = await esbuild.build({
  stdin: { contents: [
    "import React from 'react';",
    "import { renderToStaticMarkup } from 'react-dom/server';",
    "import { Personalization } from './personalization.jsx';",
    "import { buildCardDefs } from './dashboard.jsx';",
    'export const sections = buildCardDefs;',
    'export const render = (props) => renderToStaticMarkup(React.createElement(Personalization, props));',
  ].join('\n'), resolveDir: src },
  bundle: true, platform: 'node', format: 'cjs', jsx: 'automatic', write: false,
});
const cjs = { exports: {} };
new Function('module', 'exports', 'require', bundle.outputFiles[0].text)(cjs, cjs.exports, createRequire(import.meta.url));
const ui = cjs.exports;
const sections = ui.sections(dashboard);
assert.ok(!sections.some((s) => s.id.endsWith(':looks')), 'a theme declaration does not create a dashboard card');
const html = ui.render({ prefs: { draft: { ...choice, sectionInsets: { core: 300 } }, preset: themes.presets.at(-1), mode: 'dark', pending: true,
  cacheIssue: corrupt.issue, selectedPreset: themes.presets.at(-1), update() {} }, presets: themes.presets, issues: themes.issues, sections, sectionId: 'core' });
for (const marker of ['data-personalization-page', '颜色模式', '恢复默认预览', '恢复继承', '重试保存', '部分模块风格未加载', 'appearance.cache-read', 'data-sc-style="liquid"', '此分区使用自定义缩进', '285 px', '主题配色', '主题色', '增强色', 'type="color"', 'aria-label="增强色"', '动画效果', '动画程度', '预览主题过渡', 'data-motion-field', 'data-motion-level']) assert.ok(html.includes(marker), marker);

const shell = read('index.html');
for (const marker of ['[data-sc-mode="dark"]', '[data-sc-style="acrylic"]', '[data-sc-style="liquid"]', 'var(--sc-grid-step, 80px)', 'html[data-sc-motion="off"]', '--sc-motion-power', '--sc-motion-speed', '.sc-prefs-motion']) assert.ok(shell.includes(marker), marker);
const renderedBundle = read('bundle.js');
for (const marker of ['data-personalization-page', 'surfcoreAppearance', APPEARANCE_KEY, 'sc-theme-wash', 'sc-theme-changing', 'sc-theme-ring', 'sc-theme-orb', '--sc-tr-duration', 'data-motion-field', 'data-motion-level']) assert.ok(renderedBundle.includes(marker), marker);
for (const name of ['appearance.js', 'personalization.jsx', 'main.jsx', 'dashboard.jsx']) {
  assert.ok(fs.statSync(path.join(src, 'bundle.js')).mtimeMs >= fs.statSync(path.join(src, name)).mtimeMs, `bundle.js is older than ${name}`);
}
console.log('test-desktop-appearance passed: mode, schema, cache, module registry, geometry, SSR and bundle contracts');
