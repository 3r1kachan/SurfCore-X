// 「大群不主动冒泡」门禁自检：判据 + 接线 + 配置字段。
// 跑法：node plugins/surfcore/scripts/test-proactive-group-gate.mjs
// 全程离线，不连 QQ、不写 state。
//
// 背景：2026-12-12 用户反馈「它还是会在大群里主动发言」。根因是
// `scheduleProactiveCheckV2` 只看 passiveOnly / 全局空闲 / 冷却，没看群规模。
// 修法：`allowsProactiveBubble()` 作为唯一判据，排程时和定时器回调里各查一次。

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.resolve(HERE, '..');
const REPO_ROOT = path.resolve(HERE, '..', '..', '..');
const MAIN = path.join(REPO_ROOT, 'src', 'runtime', 'main.js');
const POLICY = path.join(REPO_ROOT, 'src', 'group-policy.js');
const CONSOLE = path.join(REPO_ROOT, 'src', 'bridge', 'console.js');
const CLIENT = path.join(PLUGIN_ROOT, 'lib', 'client.js');

const { allowsProactiveBubble, normalizeGroupPolicy, groupTier, shouldSkipTriggerForTier } = await import(pathToFileURL(POLICY).href);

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

const POLICY_DEFAULT = normalizeGroupPolicy({});

// ── 判据：私聊 ──────────────────────────────────────────────
test('私聊永远允许主动冒泡', () => {
  const r = allowsProactiveBubble({ key: 'private:123456', memberCount: 9999 });
  assert.equal(r.ok, true);
  assert.equal(r.tier, 'private');
});

test('非群 key（空/怪值）按私聊处理，不误伤', () => {
  assert.equal(allowsProactiveBubble({ key: '' }).ok, true);
  assert.equal(allowsProactiveBubble({ key: 'guild:1' }).ok, true);
});

// ── 判据：小群 ──────────────────────────────────────────────
test('小群允许主动冒泡', () => {
  const r = allowsProactiveBubble({ key: 'group:100', memberCount: 8, policy: POLICY_DEFAULT });
  assert.equal(r.ok, true);
  assert.equal(r.tier, 'small');
});

// 2026-12-12 改判：成员数取不到（getGroupInfo 不支持/超时）曾被缓存成 0，
// 再落到 default 小群分支 → 大群照样冒泡（用户实测反馈）。
// 现在未知一律保守当成大群；确实是小编组用 overrides[key]='small' 显式放开。
test('成员数未知（0）保守禁止，并说明原因', () => {
  const r = allowsProactiveBubble({ key: 'group:100', memberCount: 0, policy: POLICY_DEFAULT });
  assert.equal(r.ok, false);
  assert.equal(r.tier, 'unknown');
  assert.equal(r.source, 'memberCountUnknown');
});

test('overrides 显式标 small 的群即使成员数未知也放行', () => {
  const policy = { ...POLICY_DEFAULT, overrides: { 'group:100': 'small' } };
  assert.equal(allowsProactiveBubble({ key: 'group:100', memberCount: 0, policy }).ok, true);
});

// ── 判据：大群 ──────────────────────────────────────────────
test('大群（>=200 人）禁止主动冒泡', () => {
  const r = allowsProactiveBubble({ key: 'group:200', memberCount: 500, policy: POLICY_DEFAULT });
  assert.equal(r.ok, false);
  assert.equal(r.tier, 'large');
  assert.equal(r.source, 'memberCount');
});

test('高活跃群（近 10 分钟 >=60 条）也算大群', () => {
  const r = allowsProactiveBubble({ key: 'group:300', memberCount: 10, activityCount: 80, policy: POLICY_DEFAULT });
  assert.equal(r.ok, false);
  assert.equal(r.tier, 'large');
  assert.equal(r.source, 'activity');
});

test('显式打开 allowLargeGroups 才放行大群', () => {
  const r = allowsProactiveBubble({ key: 'group:200', memberCount: 500, policy: POLICY_DEFAULT, allowLargeGroups: true });
  assert.equal(r.ok, true);
});

test('overrides 把群标成 small 时放行', () => {
  const policy = normalizeGroupPolicy({ overrides: { 'group:200': 'small' } });
  const r = allowsProactiveBubble({ key: 'group:200', memberCount: 500, policy });
  assert.equal(r.ok, true);
  assert.equal(r.source, 'override');
});

test('overrides 把群标成 large 时拦住小群', () => {
  const policy = normalizeGroupPolicy({ overrides: { 'group:400': 'large' } });
  assert.equal(allowsProactiveBubble({ key: 'group:400', memberCount: 5, policy }).ok, false);
});

test('groupPolicy.enabled=false 等于全放行（用户显式关掉分层）', () => {
  const policy = normalizeGroupPolicy({ enabled: false });
  assert.equal(allowsProactiveBubble({ key: 'group:500', memberCount: 5000, policy }).ok, true);
});

test('判据只挡冒泡，不改唤醒分层本身', () => {
  // 大群仍然要能返回 large（唤醒侧靠它丢掉概率/关键词触发）
  assert.equal(groupTier({ key: 'group:600', memberCount: 900, policy: POLICY_DEFAULT }).large, true);
});

// ── 接线：排程器必须真的调用判据 ─────────────────────────────
const mainSrc = fs.readFileSync(MAIN, 'utf8');

test('main.js 从 group-policy 引入 allowsProactiveBubble', () => {
  assert.match(mainSrc, /import \{[^}]*allowsProactiveBubble[^}]*\} from '\.\.\/group-policy\.js'/);
});

test('排程器在 passiveOnly 之后查群门禁', () => {
  const fn = mainSrc.slice(mainSrc.indexOf('function scheduleProactiveCheckV2(key)'));
  assert.ok(fn.length > 0, '找不到 scheduleProactiveCheckV2');
  const body = fn.slice(0, fn.indexOf('\n  function ', 10) > 0 ? fn.indexOf('\n  function ', 10) : 6000);
  const passiveAt = body.indexOf('passiveOnly === true) return');
  const gateAt = body.indexOf('allowsProactiveBubble({');
  assert.ok(passiveAt > 0, '排程器里找不到 passiveOnly 早退');
  assert.ok(gateAt > passiveAt, '群门禁必须在 passiveOnly 之后');
});

test('定时器回调里再查一次（等定时器的几小时里群可能变大）', () => {
  const idx = mainSrc.indexOf('st.proactiveTimer = setTimeout(() => {');
  assert.ok(idx > 0, '找不到主动机会定时器');
  const tail = mainSrc.slice(idx, idx + 3000);
  assert.match(tail, /allowsProactiveBubble\(\{/);
  assert.match(tail, /主动机会跳过/);
});

test('成员数未知时先回源并跳过本轮', () => {
  const idx = mainSrc.indexOf('function scheduleProactiveCheckV2(key)');
  const body = mainSrc.slice(idx, idx + 2500);
  assert.match(body, /groupMetaCache\.has\(gid\)/);
  assert.match(body, /void ensureGroupMeta\(gid\)/);
});

// ── 大群唤醒面：关键词 / 概率 也必须挡住 ─────────────────────
test('大群丢掉 keyword/probability/question/anyMessage 触发', () => {
  for (const reason of ['keyword:Ds', 'probability', 'question', 'anyMessage']) {
    assert.equal(shouldSkipTriggerForTier(reason, 'large'), true, reason);
  }
  for (const reason of ['atMention', 'nameMention', 'poke', 'private', 'speaker:某人']) {
    assert.equal(shouldSkipTriggerForTier(reason, 'large'), false, reason);
  }
});

test('大群下关键词分支带上 !large', () => {
  assert.match(mainSrc, /if \(!passiveOnly && !large && Array\.isArray\(tr\.keywords\)/);
});

test('大群下概率分支带上 !large', () => {
  assert.match(mainSrc, /if \(!passiveOnly && !large && Number\(tr\.probability\) > 0/);
});

// ── 配置与面板 ─────────────────────────────────────────────
test('console.js 允许保存 allowLargeGroups', () => {
  const src = fs.readFileSync(CONSOLE, 'utf8');
  assert.match(src, /merged\.proactive\.allowLargeGroups/);
});

test('设置页有对应的开关字段', () => {
  const src = fs.readFileSync(CLIENT, 'utf8');
  assert.match(src, /socialV2\.proactive\.allowLargeGroups/);
  assert.match(src, /大群也主动搭话/);
});

test('说明文案讲清默认行为', () => {
  const src = fs.readFileSync(CLIENT, 'utf8');
  const line = src.split('\n').find((l) => l.includes('socialV2.proactive.allowLargeGroups')) || '';
  assert.match(line, /默认关/);
  assert.match(line, /被 @/);
});

// ── 结果 ───────────────────────────────────────────────────
if (failures.length) {
  console.error(`✗ 主动冒泡群门禁：${failures.length} 项失败 / ${passed + failures.length} 项`);
  for (const f of failures) console.error(`  ✗ ${f.name}\n    ${f.error?.message ?? f.error}`);
  process.exit(1);
}
console.log(`✓ 主动冒泡群门禁测试通过（${passed} 项）`);
