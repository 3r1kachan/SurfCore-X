// QQ 拓展模块自检：清单合法 / 工具归属 / 配置与面板一致 / 额度记账。
// 跑法：node plugins/surfcore/scripts/test-qq-extra.mjs
// 全程离线，只在临时目录里写状态文件。

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MODULE_DIR = path.resolve(HERE, '..', 'modules', 'builtin', 'qq-extra');
const raw = JSON.parse(fs.readFileSync(path.join(MODULE_DIR, 'manifest.json'), 'utf8'));
const schema = await import('../lib/modules/schema.js');
const { PERMISSIONS } = await import('../lib/modules/registry.js');
const { createQqExtraFeature } = await import(pathToFileURL(path.join(MODULE_DIR, 'feature.js')).href);

let passed = 0;
const failures = [];
function test(name, fn) {
  try {
    fn();
    passed += 1;
  } catch (error) {
    failures.push({ name, error });
  }
}

// 「收发消息」那一组不许出现在这个模块里：它们属于主插件。
const MESSAGING = [
  'qq_send_message', 'qq_reply', 'qq_send_group_message', 'qq_send_private_message',
  'qq_send_burst', 'qq_send_file', 'qq_send_voice', 'qq_send_sticker', 'qq_mark_read',
  'qq_get_unread_messages', 'qq_get_recent_messages', 'qq_wait_for_messages',
];

test('清单基本字段', () => {
  assert.equal(raw.id, 'qq-extra');
  assert.equal(raw.name, 'QQ 拓展');
  assert.equal(raw.apiVersion, 1);
  assert.equal(raw.kind, 'plugin');
  assert.equal(raw.defaultEnabled, true);
  assert.ok(String(raw.description).includes('动态'));
});

test('权限都在白名单里', () => {
  assert.ok(Array.isArray(raw.permissions));
  for (const p of raw.permissions) assert.ok(PERMISSIONS.has(p), `未知权限：${p}`);
  assert.ok(raw.permissions.includes('qq'), 'QQ 工具必须声明 qq 权限');
});

test('工具名合法且不混入收发消息', () => {
  assert.ok(Array.isArray(raw.tools) && raw.tools.length >= 15, '工具太少');
  const seen = new Set();
  for (const tool of raw.tools) {
    assert.ok(typeof tool.name === 'string' && tool.name, '工具缺 name');
    assert.match(tool.name, /^mcp__(snowluma|social)__(qq_|qzone_)/, `工具名前缀不对：${tool.name}`);
    assert.ok(!seen.has(tool.name), `工具重复：${tool.name}`);
    seen.add(tool.name);
    const short = tool.name.split('__').pop();
    assert.ok(!MESSAGING.includes(short), `不该把收发消息工具放进 QQ 拓展：${tool.name}`);
  }
});

test('危险动作标了 ownerOnly', () => {
  const danger = ['qzone_post', 'qzone_delete', 'qq_kick_member', 'qq_mute_member', 'qq_leave_group', 'qq_set_card'];
  for (const name of danger) {
    const tool = raw.tools.find((t) => t.name.endsWith(`__${name}`));
    assert.ok(tool, `缺工具：${name}`);
    assert.equal(tool.ownerOnly, true, `${name} 必须 ownerOnly`);
  }
});

test('配置能被 schema 校验，且默认值合法', () => {
  const normalized = schema.normalizeSchema(raw.config);
  assert.equal(normalized.warnings.length, 0, `schema 有告警：${normalized.warnings.join('；')}`);
  const { fields } = normalized;
  const defaults = schema.defaultsOf(fields);
  schema.validateConfig(fields, defaults);
  assert.equal(defaults.dailyPostLimit, 1);
  assert.equal(defaults.minGapHours, 8);
  assert.equal(defaults.autoPostDynamic, true);
});

test('面板字段与配置一一对应', () => {
  const configKeys = new Set(Object.keys(raw.config));
  const panelFields = [];
  for (const section of raw.panel?.sections ?? []) {
    for (const f of section.fields ?? []) panelFields.push(f);
  }
  assert.ok(panelFields.length > 0, '面板没有字段');
  for (const f of panelFields) assert.ok(configKeys.has(f), `面板字段没有对应配置：${f}`);
  for (const k of configKeys) assert.ok(panelFields.includes(k), `配置项没出现在面板里：${k}`);
});

test('额度记账与跨天重置', () => {
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qq-extra-'));
  let cfg = { autoPostDynamic: true, dailyPostLimit: 2, minGapHours: 8, allowGroupAdmin: true, adminRequiresOwner: true };
  const feature = createQqExtraFeature({ stateDir, config: () => cfg, log: () => {} });

  const first = feature.status();
  assert.equal(first.ok, true);
  assert.equal(first.budget.usedToday, 0);
  assert.equal(first.budget.remainingToday, 2);

  feature.recordPost({ text: '今天的第一条' });
  const second = feature.status();
  assert.equal(second.budget.usedToday, 1);
  assert.equal(second.budget.remainingToday, 1);
  assert.ok(second.budget.lastPostAt);

  // 模拟跨天：直接改状态文件里的 dayKey
  const file = path.join(stateDir, 'qq-extra.json');
  const st = JSON.parse(fs.readFileSync(file, 'utf8'));
  st.dayKey = '2000-01-01';
  fs.writeFileSync(file, JSON.stringify(st), 'utf8');
  const third = feature.status();
  assert.equal(third.budget.usedToday, 0, '跨天后应清零');

  // 关掉自主发动态
  cfg = { ...cfg, autoPostDynamic: false, dailyPostLimit: 0 };
  const off = feature.status();
  assert.equal(off.budget.autoPostDynamic, false);
  assert.equal(off.budget.dailyPostLimit, 0);

  fs.rmSync(stateDir, { recursive: true, force: true });
});

console.log(`\nQQ 拓展模块：${passed} 通过 / ${failures.length} 失败`);
for (const f of failures) {
  console.error(`\n✗ ${f.name}\n  ${f.error?.message ?? f.error}`);
}
process.exit(failures.length ? 1 : 0);
