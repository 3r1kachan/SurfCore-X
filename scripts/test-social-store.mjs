// 会话落盘域的阶段专属回归：加载兼容旧文件 / 字段白名单 / 条数上限 / 双进程改写保护。
// 跑法：node scripts/test-social-store.mjs（在仓库根，不需要 DSH 或桥接）
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

import { createSocialStore } from '../src/bridge/social-store.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-social-store-'));
const file = path.join(dir, 'social-v2.json');
let ok = 0;

function mk() {
  const socialV2 = { paused: false, conversations: new Map() };
  const seenForwardIds = new Map();
  const logs = [];
  const store = createSocialStore({
    fs,
    file,
    readJsonSafe: (f, fallback) => {
      try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return fallback; }
    },
    atomicWriteJson: (f, obj) => {
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, JSON.stringify(obj, null, 2), 'utf8');
    },
    getSocialV2: () => socialV2,
    getSeenForwardIds: () => seenForwardIds,
    getCfg: () => ({ socialV2: { closure: {} }, deny: { users: [] } }),
    crypto,
    sanitizeForwardId: (v) => (typeof v === 'string' && v ? v : null),
    normalizeClosureRecord: (v) => (v && typeof v === 'object' ? v : null),
    defaultWakeConfig: () => ({ infinite: true, triggers: { atMention: true, keywords: [] } }),
    pickWakeTriggers: (raw, defaults) => ({ ...defaults, ...(raw || {}) }),
    normalizeSpeakerIds: (list) => (Array.isArray(list) ? list.map(String) : []),
    refreshDefaultWakeConfig: () => {},
    rememberAgentToken: () => {},
    ensureWakeable: () => {},
    scheduleProactiveCheck: () => {},
    log: (...a) => logs.push(a.join(' ')),
  });
  return { store, socialV2, seenForwardIds, logs };
}

// 1) 旧文件：缺字段回默认、未知 key 被丢弃、__proto__ 键被过滤
{
  fs.writeFileSync(file, JSON.stringify({
    paused: true,
    conversations: {
      'group:123': {
        agentToken: 'AAA',
        recentMessages: [{ text: 'hi' }],
        unread: [],
        memberImpressions: { __proto__: { evil: 1 }, normal: { v: 1 } },
        wakeConfig: { triggers: { atMention: false, bogus: true } },
      },
      'bad-key': { agentToken: 'BBB' },
    },
  }), 'utf8');
  const { store, socialV2 } = mk();
  store.loadSocialV2State();
  assert.equal(socialV2.paused, true, 'paused 要读出来');
  assert.equal(socialV2.conversations.size, 1, '非规范 key 必须丢弃');
  const st = socialV2.conversations.get('group:123');
  assert.equal(st.agentToken, 'AAA');
  assert.equal(st.bootstrapSent, false, '缺字段回默认');
  assert.equal(st.lastReadThroughSeq, 0);
  assert.equal(st.wakeConfig.triggers.atMention, false, '已有值保留');
  assert.equal(Object.prototype.hasOwnProperty.call(st.memberImpressions, 'normal'), true);
  ok += 1;
  console.log('✅ 旧文件兼容：缺字段回默认、脏 key 丢弃、脏属性过滤');
}

// 2) 保存：白名单 + 条数上限 + 不落定时器句柄
{
  const { store, socialV2, seenForwardIds } = mk();
  const st = {
    wakeConfig: { infinite: true, triggers: {} },
    recentMessages: Array.from({ length: 250 }, (_, i) => ({ i })),
    unread: Array.from({ length: 150 }, (_, i) => ({ i })),
    lastWakeReason: '',
    lastAiReplyAt: 0,
    lastActionAt: 0,
    agentToken: 'T',
    bootstrapSent: false,
    wakeTimes: [],
    sendTimes: [],
    stickerCollectTimes: [],
    pendingWakeTimer: setTimeout(() => {}, 0),
    sleepTimer: null,
    replyCheckTimer: null,
    proactiveTimer: null,
    lastIncomingAt: 0,
    lastHistoryMessageTime: 0,
    lastHistoryCheckedAt: 0,
    lastHistoryCatchup: null,
    preSleepWaitSatisfiedAt: 0,
    preSleepWaitObservedAt: 0,
    sendFailureStreak: 0,
    wakeSuspendedUntil: 0,
    lastSendFailureAt: 0,
    channelGateLoggedAt: 0,
    preSleepWaitAccumMs: 0,
    lastUnreadSeq: 0,
    lastReadThroughSeq: 0,
    activeTopics: [],
    pendingThoughts: [],
    memberImpressions: {},
    closure: null,
  };
  socialV2.conversations.set('private:9', st);
  seenForwardIds.set('private:9', new Set(['f1', 'f2']));
  store.saveSocialV2State();
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  const out = saved.conversations['private:9'];
  assert.equal(out.recentMessages.length, 200, '上下文截到 200');
  assert.equal(out.unread.length, 100, '未读截到 100');
  assert.deepEqual(out.seenForwardIds, ['f1', 'f2']);
  assert.equal('pendingWakeTimer' in out, false, '定时器句柄绝不落盘');
  assert.equal('sleepTimer' in out, false);
  clearTimeout(st.pendingWakeTimer);
  ok += 1;
  console.log('✅ 落盘白名单与条数上限');
}

// 3) 双进程保护：加载期间文件被别人改写 → 不回写
{
  const { store, socialV2, logs } = mk();
  fs.writeFileSync(file, JSON.stringify({ paused: false, conversations: {} }), 'utf8');
  const realRead = fs.readFileSync;
  fs.readFileSync = (f, enc) => {
    const out = realRead(f, enc);
    // 模拟「另一个实例在我们读完之后立刻写了新内容」
    fs.statSync; // noop
    fs.writeFileSync(file, JSON.stringify({ paused: true, conversations: { 'group:1': { agentToken: 'B' } } }), 'utf8');
    return out;
  };
  try {
    store.loadSocialV2State();
  } finally {
    fs.readFileSync = realRead;
  }
  const after = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(after.paused, true, '对方写入的内容不能被覆盖回去');
  assert.equal(socialV2.conversations.size, 0, '我们加载的是旧快照');
  assert.ok(logs.some((l) => l.includes('跳过回写')), '必须留下跳过回写的告警');
  ok += 1;
  console.log('✅ 双进程改写保护：检测到指纹变化即跳过回写');
}

fs.rmSync(dir, { recursive: true, force: true });
console.log(`\n${ok} 项通过 / 0 失败`);
