// test-shared-session.mjs —— 阶段 6 的契约测试（共享会话单会话适配）
//
// 为什么要有它：`socialV2.sessions.shared` 打开后，所有 QQ 群/私聊**故意**指向同一个 DSH
// 会话。可 `src/runtime/main.js` 的启动审计原本无条件按「一个 sessionId 只能属于一个 key」
// 去重 —— 结果是每次重启都把映射删光、六个群一起失忆，日志里只留一句 session-map-duplicate。
// 这个测试把三件事钉死：
//   6.1 审计必须在 sharedMode() 为真时跳过，且 sharedMode() 必须定义在审计之前；
//   6.2 快照必须带 scope，共享模式下是 'shared' 而不是假装自己有全局视图；
//   6.3 收尾/清空共享会话时，绑在它上面的 key 要一起解绑（clearSharedSessionBinding）。
//
// 跑法：node plugins/SurfCore-X/scripts/test-shared-session.mjs
// 退出码 0 = 通过；失败逐条打印 code + hint。

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..');

const failures = [];
function check(code, ok, detail = '', hint = '') {
  if (!ok) failures.push({ code, detail, hint });
}
function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

// ── 6.1 启动审计跳过共享模式 ────────────────────────────────────────────────
const mainSrc = read('src/runtime/main.js');
const sharedDecl = mainSrc.indexOf('const sharedMode = () =>');
const auditCall = mainSrc.indexOf('dedupeSessionMappings(state.sessions)');
check(
  'shared.decl-missing',
  sharedDecl >= 0,
  'src/runtime/main.js 里找不到 `const sharedMode = () =>`',
  '共享模式判定函数被删了；恢复它（启动审计和快照都要用）',
);
check(
  'shared.decl-order',
  sharedDecl >= 0 && auditCall >= 0 && sharedDecl < auditCall,
  `sharedMode 定义在第 ${sharedDecl < 0 ? '?' : mainSrc.slice(0, sharedDecl).split('\n').length} 行，会话审计在第 ${auditCall < 0 ? '?' : mainSrc.slice(0, auditCall).split('\n').length} 行，顺序不对`,
  '把 `const sharedMode = () => …` 挪到 `const sessionAudit = …` 之前，否则审计先跑、守卫失效',
);
check(
  'shared.decl-duplicated',
  mainSrc.split('const sharedMode = () =>').length - 1 === 1,
  '`sharedMode` 被声明了不止一次',
  '重复声明在 ESM 里会直接 SyntaxError；只留审计之前那一处',
);
check(
  'shared.audit-unguarded',
  /const sessionAudit = sharedMode\(\) \? \{ duplicates: \[\], removed: \[\] \} : dedupeSessionMappings\(state\.sessions\);/.test(mainSrc),
  '启动审计没有按 sharedMode() 分流',
  '改成 `sharedMode() ? { duplicates: [], removed: [] } : dedupeSessionMappings(state.sessions)`',
);

// ── 6.2 快照带 scope ────────────────────────────────────────────────────────
const snapSrc = read('src/context-snapshot.js');
check(
  'snapshot.no-scope-param',
  /export function buildContextSnapshot\(\{[^\n]*scope = 'per-key'/.test(snapSrc),
  'buildContextSnapshot 没有 scope 参数',
  "加 `scope = 'per-key'`，共享模式要能把它标成 shared",
);
check(
  'snapshot.no-scope-out',
  /scope: scope === 'shared' \? 'shared' : 'per-key'/.test(snapSrc),
  '快照返回值里没有 scope 字段',
  '输出 `scope`，否则模型无法判断这份快照属于单个群还是共享会话',
);
const consoleSrc = read('src/bridge/console.js');
check(
  'snapshot.caller-not-shared-aware',
  /scope: sharedMode\(\) \? 'shared' : 'per-key'/.test(consoleSrc),
  '快照调用点没有传 scope',
  '在 `buildContextSnapshot({ … })` 里加 `scope: sharedMode() ? \'shared\' : \'per-key\'`',
);

// ── 6.3 共享会话解绑 ────────────────────────────────────────────────────────
check(
  'shared.no-clear-binding',
  mainSrc.includes('function clearSharedSessionBinding('),
  '找不到 clearSharedSessionBinding',
  '共享会话被重置/清空时要把所有绑在它上面的 key 一起解绑',
);
const clearBlock = mainSrc.slice(mainSrc.indexOf('function clearSharedSessionBinding(')).split('\n').slice(0, 24).join('\n');
check(
  'shared.clear-binding-incomplete',
  /delete state\.sharedSessionId/.test(clearBlock) && /activeKeyBySession\.delete/.test(clearBlock),
  'clearSharedSessionBinding 没有同时清 sharedSessionId 与 activeKeyBySession',
  '两样都要删，否则事件回流会把消息投到已经不存在的会话上',
);

// ── 行为验证：快照真的按 scope 输出 ─────────────────────────────────────────
const { buildContextSnapshot } = await import(
  new URL('../../../src/context-snapshot.js', import.meta.url).href
);
const st = {
  unread: [{ seq: 1, ts: Date.now(), senderId: 10001, senderName: '甲', text: '在吗', isSelf: false }],
  recent: [{ seq: 1, ts: Date.now(), senderId: 10001, senderName: '甲', text: '在吗', isSelf: false }],
  activeMembers: [{ id: 10001, name: '甲', count: 1 }],
};
const sharedSnap = buildContextSnapshot({ key: 'group:1000100006', st, scope: 'shared', groupName: '示例群' });
const plainSnap = buildContextSnapshot({ key: 'group:1000100006', st, groupName: '示例群' });
check('snapshot.shared-scope-wrong', sharedSnap.scope === 'shared', `scope=${sharedSnap.scope}`, '共享模式必须输出 shared');
check('snapshot.shared-note-missing', typeof sharedSnap.scopeNote === 'string' && sharedSnap.scopeNote.length > 0, '共享模式没有 scopeNote', '补一句「这份快照只含当前 key」的说明');
check('snapshot.per-key-scope-wrong', plainSnap.scope === 'per-key', `scope=${plainSnap.scope}`, '普通模式必须是 per-key');
check('snapshot.per-key-note-leaked', plainSnap.scopeNote === undefined, '普通模式也带了 scopeNote', 'scopeNote 只在 shared 模式给');

// ── 6.3 收尾语义：只清本群，不动会话 ───────────────────────────────────────
const closeStart = mainSrc.indexOf('function closeConversationV2(');
const closeBlock = closeStart < 0 ? '' : mainSrc.slice(closeStart, mainSrc.indexOf('\n  /**', closeStart) + 1 || mainSrc.length);
check(
  'close.missing',
  closeStart >= 0,
  '找不到 closeConversationV2',
  '收尾入口被改名/删除了',
);
check(
  'close.touches-session-map',
  closeBlock.length > 0 && !/delete state\.sessions/.test(closeBlock),
  '收尾函数里删了 state.sessions',
  '收尾（qq_close_conversation）只清本群未读与 closedAt；共享模式下删映射会让所有群一起失忆',
);

const { createPromptQueue } = await import(new URL('../../../src/bridge/prompt-queue.js', import.meta.url));
for (const shared of [true, false]) {
  let finish;
  const held = new Promise((resolve) => { finish = resolve; });
  const queue = createPromptQueue({ sharedMode: () => shared, getSharedKey: () => '::shared', deliverPromptNow: () => held });
  const delivery = queue.deliverPrompt('group:1', 'fixture');
  try {
    check('queue.source-idle', queue.getQueueEntry('group:1')?.running === true, '投递未被识别为在途', '检查队列写入和查询使用的 key');
    check('queue.cross-conversation-busy', Boolean(queue.getQueueEntry('group:2')?.running) === shared,
      `shared=${shared} 时另一群的忙碌状态错误`, '共享模式按同一个队列 key 查询，普通模式按各群 key 查询');
  } finally {
    finish();
    await delivery;
  }
}

if (!failures.length) {
  console.log('✅ 共享会话契约通过（6.1 审计守卫 / 6.2 快照 scope / 6.3 解绑）');
  process.exit(0);
}
for (const f of failures) {
  console.error(`❌ ${f.code}${f.detail ? ` —— ${f.detail}` : ''}`);
  if (f.hint) console.error(`   hint: ${f.hint}`);
}
console.error(`\n失败 ${failures.length} 项`);
process.exit(1);
