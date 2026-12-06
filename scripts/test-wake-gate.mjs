#!/usr/bin/env node
// test-wake-gate.mjs — src/wake-gate.js 的自测（不起 DSH、不联网）。
//
// 守住三件事：
//   1. 判定器在**任何**异常路径上都必须 fail-open（返回接），否则女生会突然不理人；
//   2. 没有无工具 preset 时整体停用（判定器吃的是群友原文，不能让它可以调工具）；
//   3. 缓存 / 预筛 / 限流别把本该接的消息吃掉。
//
// 用法：node scripts/test-wake-gate.mjs
import assert from 'node:assert/strict';
import {
  GATE_DEFAULTS, assertJudgePreset, buildGatePrompt, cacheKey, createWakeGate,
  meaningfulChars, normalizeGateConfig, parseGateAnswer, prefilter,
} from '../src/wake-gate.js';

let passed = 0;
function check(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`✅ ${name}`);
  } catch (error) {
    console.error(`❌ ${name}: ${error.message}`);
    process.exitCode = 1;
  }
}
async function checkAsync(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`✅ ${name}`);
  } catch (error) {
    console.error(`❌ ${name}: ${error.message}`);
    process.exitCode = 1;
  }
}

console.log('— 配置 —');
check('默认关闭、shadow 模式', () => {
  const cfg = normalizeGateConfig();
  assert.equal(cfg.enabled, false);
  assert.equal(cfg.mode, 'shadow');
  assert.equal(cfg.preset, '');
  assert.equal(cfg.maxPerMinute, GATE_DEFAULTS.maxPerMinute);
});
check('非法 mode 被忽略，合法字段覆盖', () => {
  const cfg = normalizeGateConfig({ mode: 'nonsense', enabled: true, minChars: 5, preset: ' qq-gate ' });
  assert.equal(cfg.mode, 'shadow');
  assert.equal(cfg.enabled, true);
  assert.equal(cfg.minChars, 5);
  assert.equal(cfg.preset, 'qq-gate');
});
check('负数/非数字被丢弃', () => {
  const cfg = normalizeGateConfig({ ttlMs: -1, maxEntries: 'abc' });
  assert.equal(cfg.ttlMs, GATE_DEFAULTS.ttlMs);
  assert.equal(cfg.maxEntries, GATE_DEFAULTS.maxEntries);
});

console.log('— preset 守卫 —');
check('没配 preset 直接不启用', () => {
  const r = assertJudgePreset(normalizeGateConfig({}), ['qq-chat']);
  assert.equal(r.ok, false);
});
check('preset 不在可用清单 → 不启用', () => {
  const r = assertJudgePreset(normalizeGateConfig({ preset: 'qq-gate' }), ['qq-chat', 'qq-chat-v2']);
  assert.equal(r.ok, false);
  assert.match(r.reason, /不在 DSH 可用清单/);
});
check('preset 存在 → 启用', () => {
  const r = assertJudgePreset(normalizeGateConfig({ preset: 'qq-gate' }), ['qq-chat', 'qq-gate']);
  assert.equal(r.ok, true);
});
check('allowDefaultPreset 可以越过（显式危险开关）', () => {
  const r = assertJudgePreset(normalizeGateConfig({ allowDefaultPreset: true }), []);
  assert.equal(r.ok, true);
});

console.log('— 预筛 —');
const baseCfg = normalizeGateConfig({ enabled: true, preset: 'qq-gate' });
check('被 @ → 直接接，不花钱', () => {
  const r = prefilter({ text: '在吗', mentioned: true, cfg: baseCfg });
  assert.equal(r.decision, 'yes');
  assert.equal(r.reason, 'mention');
});
check('太短 → skip', () => {
  assert.equal(prefilter({ text: '。', cfg: baseCfg }).decision, 'skip');
  assert.equal(prefilter({ text: '  ', cfg: baseCfg }).decision, 'skip');
});
check('纯表情 → skip', () => {
  assert.equal(prefilter({ text: '[图片]', cfg: baseCfg }).decision, 'skip');
  assert.equal(prefilter({ text: '😀😀', cfg: baseCfg }).decision, 'skip');
});
check('一句话正文 → 进判定', () => {
  assert.equal(prefilter({ text: '今天好热啊', cfg: baseCfg }), null);
});
check('meaningfulChars 去空白计数', () => {
  assert.equal(meaningfulChars(' 你 好 '), 2);
});

console.log('— 解析 —');
check('YES/NO 各种写法', () => {
  assert.equal(parseGateAnswer('YES'), 'yes');
  assert.equal(parseGateAnswer('yes.'), 'yes');
  assert.equal(parseGateAnswer('NO'), 'no');
  assert.equal(parseGateAnswer('不接'), 'no');
  assert.equal(parseGateAnswer('要'), 'yes');
});
check('废话 → null（按没判出来处理）', () => {
  assert.equal(parseGateAnswer('我不知道'), null);
  assert.equal(parseGateAnswer(''), null);
});

console.log('— 缓存键 —');
check('同文本同键，不同文本不同键', () => {
  assert.equal(cacheKey('qq:group:1', '哈哈哈'), cacheKey('qq:group:1', '哈哈哈'));
  assert.notEqual(cacheKey('qq:group:1', '哈哈哈'), cacheKey('qq:group:1', '哈哈啊'));
  assert.notEqual(cacheKey('qq:group:1', '哈哈哈'), cacheKey('qq:group:2', '哈哈哈'));
});

console.log('— 判定器 —');
await checkAsync('关闭时永远接', async () => {
  const gate = createWakeGate({ cfg: {}, judge: async () => 'NO' });
  const r = await gate.decide({ key: 'k', text: '随便说说' });
  assert.equal(r.decision, 'yes');
  assert.equal(r.source, 'disabled');
});

await checkAsync('判定 NO 时返回 no', async () => {
  const gate = createWakeGate({
    cfg: { enabled: true, preset: 'qq-gate' },
    judge: async () => 'NO',
  });
  const r = await gate.decide({ key: 'k', text: 'A：你们俩自己聊' });
  assert.equal(r.decision, 'no');
  assert.equal(r.source, 'judge');
});

await checkAsync('判定器抛错 → fail-open 接', async () => {
  const gate = createWakeGate({
    cfg: { enabled: true, preset: 'qq-gate' },
    judge: async () => { throw new Error('boom'); },
  });
  const r = await gate.decide({ key: 'k', text: '今天好热啊' });
  assert.equal(r.decision, 'yes');
  assert.equal(r.source, 'fail-open');
});

await checkAsync('超时 → fail-open 接', async () => {
  const gate = createWakeGate({
    cfg: { enabled: true, preset: 'qq-gate', timeoutMs: 5 },
    judge: ({ timeoutMs }) => new Promise((_, reject) => setTimeout(() => reject(new Error(`timeout ${timeoutMs}`)), timeoutMs)),
  });
  const r = await gate.decide({ key: 'k', text: '今天好热啊' });
  assert.equal(r.decision, 'yes');
  assert.equal(r.source, 'fail-open');
});

await checkAsync('乱七八糟的回答 → fail-open 接', async () => {
  const gate = createWakeGate({
    cfg: { enabled: true, preset: 'qq-gate' },
    judge: async () => '我觉得这个问题很复杂',
  });
  const r = await gate.decide({ key: 'k', text: '今天好热啊' });
  assert.equal(r.decision, 'yes');
  assert.equal(r.source, 'unparsed');
});

await checkAsync('第二次同文本走缓存，不再调模型', async () => {
  let calls = 0;
  const gate = createWakeGate({
    cfg: { enabled: true, preset: 'qq-gate' },
    judge: async () => { calls += 1; return 'NO'; },
  });
  const first = await gate.decide({ key: 'k', text: '你们俩自己聊' });
  const second = await gate.decide({ key: 'k', text: '你们俩自己聊' });
  assert.equal(first.source, 'judge');
  assert.equal(second.source, 'cache');
  assert.equal(second.decision, 'no');
  assert.equal(calls, 1);
});

await checkAsync('缓存过期后重新判定', async () => {
  let calls = 0;
  let clock = 0;
  const gate = createWakeGate({
    cfg: { enabled: true, preset: 'qq-gate', ttlMs: 100 },
    judge: async () => { calls += 1; return 'NO'; },
    now: () => clock,
  });
  await gate.decide({ key: 'k', text: '你们俩自己聊' });
  clock = 500;
  const again = await gate.decide({ key: 'k', text: '你们俩自己聊' });
  assert.equal(again.source, 'judge');
  assert.equal(calls, 2);
});

await checkAsync('分钟限流后按接处理', async () => {
  let calls = 0;
  const gate = createWakeGate({
    cfg: { enabled: true, preset: 'qq-gate', maxPerMinute: 2 },
    judge: async () => { calls += 1; return 'NO'; },
  });
  const a = await gate.decide({ key: 'k', text: '第一句话' });
  const b = await gate.decide({ key: 'k', text: '第二句话' });
  const c = await gate.decide({ key: 'k', text: '第三句话' });
  assert.equal(a.decision, 'no');
  assert.equal(b.decision, 'no');
  assert.equal(c.decision, 'yes');
  assert.equal(c.source, 'rate-limit');
  assert.equal(calls, 2);
});

await checkAsync('stats 记账', async () => {
  const gate = createWakeGate({
    cfg: { enabled: true, preset: 'qq-gate' },
    judge: async () => 'NO',
  });
  await gate.decide({ key: 'k', text: '你们俩自己聊' });
  await gate.decide({ key: 'k', text: '在吗', mentioned: true });
  const s = gate.stats();
  assert.equal(s.judged, 1);
  assert.equal(s.no, 1);
  assert.equal(s.prefilted, 1);
  assert.equal(s.cacheSize, 1);
});

console.log('— 提示词 —');
check('包含近况、最新消息、默认 YES 的判据', () => {
  const prompt = buildGatePrompt({
    history: '张三：今天考试如何', senderName: '李四', senderId: '10086',
    text: '我觉得还行', cfg: normalizeGateConfig({}),
  });
  assert.match(prompt, /【群聊近况】/);
  assert.match(prompt, /李四（QQ 10086）：我觉得还行/);
  assert.match(prompt, /只输出 YES 或 NO/);
});
check('超长文本被截断', () => {
  const cfg = normalizeGateConfig({ textChars: 10 });
  const prompt = buildGatePrompt({ text: 'x'.repeat(100), cfg, senderName: 'A' });
  assert.ok(!prompt.includes('x'.repeat(20)), '应当截断到 10 字');
});

console.log(`\n${passed} 项通过${process.exitCode ? '，有失败' : '，全部通过'}`);
