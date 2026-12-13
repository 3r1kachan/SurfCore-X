// 群分层：小群/大群判定、手动覆盖、阈值、触发跳过。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_GROUP_POLICY, groupTier, normalizeGroupPolicy, shouldSkipTriggerForTier } from '../src/group-policy.js';
import { bridgeSource } from './_bridge-source.mjs';
import { bridgeHarness } from './audit-bridge-harness.mjs';

const p = normalizeGroupPolicy({});
assert.equal(p.largeThreshold, 200);
assert.equal(p.activeMessageThreshold, 60);
assert.equal(groupTier({ key: 'group:1', memberCount: 32, activityCount: 8, policy: p }).tier, 'small');
assert.equal(groupTier({ key: 'group:1', memberCount: 861, activityCount: 0, policy: p }).tier, 'large');
assert.equal(groupTier({ key: 'group:1', memberCount: 10, activityCount: 120, policy: p }).tier, 'large');
// 2026-12-12：成员数未知不再当成小群（否则大群会漏进主动冒泡）
assert.equal(groupTier({ key: 'group:1', memberCount: 0, activityCount: 0, policy: p }).source, 'memberCountUnknown');
assert.equal(groupTier({ key: 'group:1', memberCount: 0, activityCount: 0, policy: p }).large, true);
assert.equal(groupTier({ key: 'group:1', memberCount: 999, activityCount: 999, policy: { ...p, overrides: { 'group:1': 'small' } } }).tier, 'small');
assert.equal(groupTier({ key: 'group:2', memberCount: 2, activityCount: 0, policy: { ...p, overrides: { 'group:2': 'large' } } }).tier, 'large');
assert.equal(groupTier({ key: 'group:2', memberCount: 2, activityCount: 0, policy: { ...p, enabled: false } }).tier, 'small');

assert.equal(shouldSkipTriggerForTier('question', 'large'), true);
assert.equal(shouldSkipTriggerForTier('keyword:大肥鱼', 'large'), true);
assert.equal(shouldSkipTriggerForTier('probability', 'large'), true);
assert.equal(shouldSkipTriggerForTier('atMention', 'large'), false);
assert.equal(shouldSkipTriggerForTier('nameMention', 'large'), false);
assert.equal(shouldSkipTriggerForTier('question', 'small'), false);
assert.equal(shouldSkipTriggerForTier('anyMessage', 'unknown'), true);

// 阶段 3 起桥接被拆成 src/bridge.js + src/bridge/*.js；源码断言要扫全量。
const bridge = bridgeSource();
assert.ok(bridge.includes('groupProfile(key, st)'), 'bridge 必须接群画像');
assert.ok(bridge.includes('if (!large && tr.question'), '大群必须跳过普通 question');
assert.ok(bridge.includes('const m = /^group:(\\d+)$/'), '群 key 正则必须能匹配 group:数字');
assert.ok(fs.readFileSync(path.resolve('plugins/surfcore/lib/client.js'), 'utf8').includes('选择即保存'), '群覆盖必须选择即保存');
assert.ok(bridge.includes('/api/socialV2/group-policy'), 'bridge 必须有群分层 API');
const client = fs.readFileSync(path.resolve('plugins/surfcore/lib/client.js'), 'utf8');
assert.ok(client.includes('GroupPolicyPanel'), '设置页必须有群分层面板');
assert.ok(client.includes('强制小群') && client.includes('强制大群'), '必须允许手动覆盖');
assert.ok(client.includes('将大大加快您的 Token 消耗速度'), '群分层必须有 token 消耗警示');

const h = await bridgeHarness({
  config: {
    allow: { groups: ['456', '457', '458'], private: ['123'] },
    social: { gate: { enabled: true, scope: 'all' } },
    socialV2: { sessions: { shared: true }, wake: { batchWindowMs: 1000 } },
  },
  files: { 'state/group-policy.json': { overrides: { 'group:456': 'large', 'group:457': 'small' } } },
});
try {
  h.setMode('reserved2');
  const smallSession = await h.ensureSession('group:457');
  const small = h.getSocialV2State('group:457');
  h.setReady(false);
  const queued = await h.deliverPrompt('group:457', '', { wakeReason: 'anyMessage' });
  assert.equal(queued.queued, true);
  small.wakeConfig.passiveOnly = true;
  h.setReady(true);
  await h.flushQueue();
  assert.equal(h.calls.prompts.length, 0, '补投必须复核排队期间生效的限制');
  let messageId = 4400;
  const incoming = (id, direct = false) => h.handleIncoming('group', id, {
    self_id: 999, user_id: 234, group_id: Number(id), message_id: ++messageId,
    sender: { nickname: '群友' },
    message: [...(direct ? [{ type: 'at', data: { qq: '999' } }] : []), { type: 'text', data: { text: '今天聊些什么' } }],
  }, h.cfg);
  for (const id of ['456', '458']) {
    const key = `group:${id}`;
    await incoming(id);
    const st = h.getSocialV2State(key);
    assert.equal(st.bootstrapSent, false, `${key} 首条普通消息不得初始化唤醒`);
    assert.equal(st.pendingWakeReason ?? null, null, `${key} 普通消息不得进入判定器`);
    assert.equal(st.unread.length, 1, '被拦消息仍保留未读');
    st.bootstrapSent = true;
    await incoming(id);
    assert.equal(st.pendingWakeReason ?? null, null, `${key} scope=all 不得恢复普通唤醒`);
    await h.sendWakePromptV2(key, 'backlog');
    assert.equal(h.calls.prompts.length, 0, `${key} 补投不得触发模型`);
  }
  const st = h.getSocialV2State('group:456');
  st.bootstrapSent = false;
  st.wakeConfig.triggers.atMention = true;
  h.setInitialPrompt('group:456', '首次接入夹具');
  await incoming('456', true);
  assert.equal(st.pendingWakeReason, 'atMention');
  for (let i = 0; i < 60 && !h.calls.prompts.length; i++) await new Promise((resolve) => setTimeout(resolve, 30));
  assert.equal(h.calls.prompts.length, 1, '直接 @ 应投递一次');
  assert.equal(h.calls.prompts[0].sessionId, smallSession, '两个群共用同一个 DSH 会话');
  const text = h.calls.prompts[0].content[0].text;
  assert.match(text, /首次接入夹具/);
  assert.equal(st.bootstrapSent, true, '接收投递后才完成初始化');
  assert.equal(h.calls.sent.length, 0, '夹具不发送群消息');
} finally {
  await h.close();
}

console.log('✅ 群分层与共享会话唤醒回归通过');
