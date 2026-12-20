/**
 * 主页面仪表盘服务回归：plugins/SurfCore-X/lib/services/dashboard.js
 * 以及 src/bridge/console.js 的 QQ 概览纯函数（buildQqOverview / makeConsoleQqRpc）。
 *
 * 全部用临时目录 + 假 deps（不读不写真实的 ~/.dsh/surfcore、D:\才不是大肥鱼 或用户 config）。
 * 钉住：
 *  1) /api/dashboard 聚合形状（core / modules / qq / notices）；
 *  2) QQ 降级路径（桥接未运行 / 接口失败 → 读 state 缓存，带结构化 error）；
 *  3) notices 的 24h 窗口 + ack 过滤（ids / all / until）；
 *  4) apiKey 只输出蒙版（原文绝不能出现在响应 JSON 里）；
 *  5) 失败响应带 { ok:false, code, error, hint }；
 *  6) console 的 QQ 概览纯函数可导出、可测（角色映射 / 裁剪敏感字段 / RPC 适配）。
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN = path.resolve(HERE, '..');
const ROOT = path.resolve(PLUGIN, '..', '..');

const { createDashboardService, maskApiKey, mapQqMessage } = await import(pathToFileURL(path.join(PLUGIN, 'lib', 'services', 'dashboard.js')).href);
const consoleModule = await import(pathToFileURL(path.join(ROOT, 'src', 'bridge', 'console.js')).href);

const NOW = 1_800_000_000_000;
const AGENT_KEY = 'sk-test-1234567890abcdef';
const tempDirs = [];

function mktemp() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-dashboard-'));
  tempDirs.push(dir);
  return dir;
}

function writeJsonFile(dir, name, value) {
  fs.writeFileSync(path.join(dir, name), JSON.stringify(value), 'utf8');
}

function readJsonFile(dir, name) {
  return JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
}

function baseConfig(overrides = {}) {
  return {
    agent: {
      enabled: true,
      provider: 'deepseek',
      model: 'deepseek-chat',
      reasoningEffort: 'high',
      baseUrl: 'https://api.example.test/v1',
      chatUrl: '',
      apiKey: AGENT_KEY,
    },
    dsh: { baseUrl: 'http://127.0.0.1:3080', provider: 'deepseek-official', model: 'deepseek-flash', reasoningEffort: 'max' },
    snowluma: { httpUrl: 'http://127.0.0.1:3000', wsUrl: 'ws://127.0.0.1:3001' },
    admin: { qq: '10001' },
    consolePort: 3100,
    ...overrides,
  };
}

/** 造一个隔离的 stateDir + 假 deps。strings 选项把写入记录收集起来，便于断言没碰别的文件。 */
function makeHarness(opts = {}) {
  const stateDir = mktemp();
  const calls = { bridgeStatus: 0, callBridge: [], reads: [], writes: [], acked: [] };
  writeJsonFile(stateDir, 'self-identity.json', opts.selfIdentity ?? { userId: 20002, nickname: '小鱼', updatedAt: '2026-12-19T00:00:00.000Z' });
  writeJsonFile(stateDir, 'snowluma-desktop.json', opts.snowlumaDesktop ?? { state: 'running', owned: true, pid: 4321, homeDir: 'C:/tmp/snowluma', webuiUrl: 'http://127.0.0.1:5100' });
  if (opts.socialV2 !== undefined) writeJsonFile(stateDir, 'social-v2.json', opts.socialV2);
  if (opts.overviewCache !== undefined) writeJsonFile(stateDir, 'qq-overview.json', opts.overviewCache);
  if (opts.notices !== undefined) writeJsonFile(stateDir, 'dashboard-notices.json', { items: opts.notices, updatedAt: NOW });
  if (opts.ack !== undefined) writeJsonFile(stateDir, 'dashboard-notices-ack.json', opts.ack);

  const config = baseConfig(opts.configOverrides);
  const moduleHost = opts.moduleHost === undefined
    ? { appModules: () => [], collectDashboardSections: async () => [] }
    : opts.moduleHost;

  const deps = {
    readUnified: () => ({ config, hasUserFile: true, hasAdmin: true }),
    readQqConfig: () => ({ config: { ownerQQ: opts.ownerQQ ?? 10001 } }),
    bridgeStatus: async () => { calls.bridgeStatus += 1; return opts.bridgeStatus ?? { ok: true, running: true, port: 3100, pid: 1, root: 'C:/surfcore', dshReady: true, snowluma: { connected: true, accountOnline: true } }; },
    callBridge: async (pathname, options) => { calls.callBridge.push([pathname, options]); if (opts.callBridge) return opts.callBridge(pathname, options); return { ok: true, status: 200, data: opts.overview ?? { ok: true, degraded: false, login: { userId: '20002', nickname: '小鱼' }, groups: [], friends: [], privates: [], roles: {} } }; },
    currentDshUrl: () => opts.hostUrl ?? 'http://127.0.0.1:50676',
    stateDir,
    readJson: (file, fallback = null) => { calls.reads.push(file); try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; } },
    writeJsonAtomic: (file, value) => { calls.writes.push([file, JSON.parse(JSON.stringify(value))]); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n', 'utf8'); },
    json: (res, status, obj) => { res.status = status; res.body = obj; },
    readBody: async (req) => (typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {})),
    VERSION: '9.9.9-test',
    moduleHost,
    env: opts.env ?? {},
    now: () => NOW,
  };
  const service = createDashboardService(deps);
  return { stateDir, calls, service, config };
}

const sampleSocial = {
  paused: false,
  conversations: {
    'group:1001': {
      agentToken: 'secret-agent-token-abc',
      lastIncomingAt: 1700000005000,
      recentMessages: [
        { seq: 11, messageId: -100, sender: '群友A', userId: '90003', text: '普通消息', plain: '普通消息', time: 1700000001000, isOwner: false, isSelf: false, agentToken: 'leak-me', media: [{ url: 'file://x' }] },
        { seq: 12, messageId: -101, sender: '群主大大', userId: '90001', text: '我批准了', plain: '我批准了', time: 1700000002000, isOwner: false, isSelf: false },
        { seq: 13, messageId: -102, sender: '小管理', userId: '90002', text: '@全体', plain: '@全体', time: 1700000003000, isOwner: false, isSelf: false },
        { seq: 14, messageId: -103, sender: '主人', userId: '10001', text: '主人说话', plain: '主人说话', time: 1700000004000, isOwner: true, ownerLabel: '管理员（ownerQQ 10001）' },
        { seq: 15, messageId: -104, sender: '我', userId: '20002', text: '机器人发言', plain: '机器人发言', time: 1700000005000, isSelf: true },
      ],
    },
    'group:1004': {
      recentMessages: [{ seq: 1, messageId: 1, sender: '路人', userId: '40001', text: '缓存群消息', plain: '缓存群消息', time: 1700000010000 }],
    },
    'private:30003': {
      agentToken: 'private-agent-token-should-not-leak',
      lastIncomingAt: 1700000020000,
      recentMessages: [{ seq: 21, messageId: 21, sender: '阿钉', userId: '30003', text: '在吗', plain: '在吗', time: 1700000020000, isSelf: false }],
    },
    'private:30004': {
      recentMessages: [{ seq: 22, messageId: 22, sender: '陌生人', userId: '30004', text: '你好', plain: '你好', time: 1700000015000, isSelf: false }],
    },
  },
};

const sampleOverview = {
  ok: true,
  degraded: false,
  fetchedAt: 1799999999000,
  login: { userId: '20002', nickname: '小鱼' },
  groups: [
    {
      id: '1001', name: '测试群', memberCount: 42, botRole: 'admin', botIsAdmin: true,
      admins: [{ userId: '90001', role: 'owner', name: '群主大大' }, { userId: '90002', role: 'admin', name: '小管理' }],
      roles: { '90001': 'owner', '90002': 'admin' }, recentMessages: [],
    },
    { id: '1002', name: '无角色群', memberCount: 7, botRole: 'member', botIsAdmin: false, admins: [], roles: {}, recentMessages: [] },
  ],
  friends: [{ userId: '30003', nickname: '阿钉', remark: '钉钉好友' }],
  privates: [],
  roles: { '1001': { '90001': 'owner', '90002': 'admin' } },
};

// ── 0) apiKey 蒙版 ──────────────────────────────────────────────────────────────
assert.equal(maskApiKey(''), '');
assert.equal(maskApiKey('   '), '');
assert.equal(maskApiKey('abc'), '********', '太短的 key 连尾号都不给');
assert.equal(maskApiKey('sk-1234567890abcd'), '****abcd');
assert.equal(maskApiKey('sk-1234567890abcd').includes('1234567890'), false, '蒙版里不能出现 key 主体');

// ── 1) 聚合形状 ─────────────────────────────────────────────────────────────────
{
  const modules = {
    appModules: () => ([
      { id: 'voice', name: '语音', version: '1.2.3', description: '语音条', enabled: true, running: true, app: { title: '语音', icon: 'mic', order: 2 } },
      { id: 'memo', name: '备忘', version: '0.1.0', description: '没有分区', enabled: false, running: false },
    ]),
    collectDashboardSections: async () => ([
      { moduleId: 'voice', moduleName: '语音', moduleTitle: '语音', moduleIcon: 'mic', moduleOrder: 2, id: 'voice-stats', title: '语音设置', order: 10, icon: 'mic', kind: 'stats', data: { packs: 3 } },
      { moduleId: 'voice', id: 'voice-broken', title: '故障分区', order: 20, icon: '', kind: 'status', error: { code: 'dashboard.section.failed', error: '模块没加载', hint: '打开模块日志查看' } },
      { moduleId: 'ghost', id: 'ghost-1', title: '无主分区', order: 1, icon: '', kind: 'status', data: {} },
    ]),
  };
  const notices = [
    { id: 'n-old', type: 'mute', groupId: '1001', groupName: '测试群', userId: '1', name: '老通知', operatorId: '2', operatorName: '管理员甲', durationSec: 600, time: NOW - 25 * 3600 * 1000, text: '过期通知' },
    { id: 'n-b', type: 'kick', groupId: '1001', groupName: '测试群', userId: '90003', name: '群友A', operatorId: '90002', operatorName: '小管理', time: NOW - 1000, text: '踢人B' },
    { id: 'n-a', type: 'mute', groupId: '1001', groupName: '测试群', userId: '90003', name: '群友A', operatorId: '90002', operatorName: '小管理', durationSec: 600, time: NOW - 5000, text: '禁言A' },
    { id: 'n-acked', type: 'unmute', groupId: '1001', groupName: '测试群', userId: '90003', name: '群友A', operatorId: '90002', operatorName: '小管理', time: NOW - 2000, text: '已确认' },
  ];
  const h = makeHarness({ socialV2: sampleSocial, overview: sampleOverview, moduleHost: modules, notices, ack: { ids: ['n-acked'], until: 0, updatedAt: NOW - 3000 } });
  const d = await h.service.buildDashboard();

  assert.equal(d.ok, true);
  assert.equal(typeof d.time, 'number');
  assert.equal(h.calls.callBridge[0][0], '/api/dashboard/qq');

  // core
  assert.equal(d.core.version, '9.9.9-test');
  assert.equal(d.core.mode, 'dsh');
  assert.equal(d.core.localMode, true, 'agent.enabled=true 时是 localMode');
  assert.equal(d.core.hostUrl, 'http://127.0.0.1:50676');
  assert.equal(d.core.dshBaseUrl, 'http://127.0.0.1:50676');
  assert.equal(d.core.agent.enabled, true);
  assert.equal(d.core.agent.provider, 'deepseek');
  assert.equal(d.core.agent.model, 'deepseek-chat');
  assert.equal(d.core.agent.reasoningEffort, 'high');
  assert.equal(d.core.agent.baseUrl, 'https://api.example.test/v1');
  assert.equal(d.core.agent.chatUrl, 'https://api.example.test/v1/chat/completions');
  assert.equal(d.core.agent.apiKeyMasked, '****cdef');
  assert.equal(d.core.agent.apiKeySet, true);
  assert.equal(d.core.agent.apiKey, undefined, '不能把 apiKey 原文放进响应');
  assert.equal(d.core.dsh.provider, 'deepseek-official');
  assert.equal(d.core.dsh.model, 'deepseek-flash');
  assert.equal(d.core.dsh.reasoningEffort, 'max');
  assert.equal(d.core.dsh.baseUrl, 'http://127.0.0.1:3080');
  assert.deepEqual(d.core.ports, { host: 50676, bridgeConsole: 3100, snowlumaHttp: 3000, snowlumaWs: 3001, snowlumaWebui: 5100 });
  assert.equal(d.core.mcp.count, 5);
  assert.deepEqual(d.core.mcp.servers.map((s) => s.name), ['snowluma', 'social', 'fs', 'web-search-safe', 'modules']);
  assert.equal(d.core.mcp.servers[0].script, 'src/mcp-snowluma-safe.js');
  assert.deepEqual(d.core.snowlumaDesktop, { state: 'running', owned: true, pid: 4321, homeDir: 'C:/tmp/snowluma', webuiUrl: 'http://127.0.0.1:5100' });

  // modules：保留基础状态 + 分区（含失败分区，原样带 error；无主分区不冒泡成假模块）
  assert.equal(d.modules.length, 2);
  const voice = d.modules.find((m) => m.id === 'voice');
  assert.equal(voice.name, '语音');
  assert.equal(voice.enabled, true);
  assert.equal(voice.running, true);
  assert.equal(voice.version, '1.2.3');
  assert.equal(voice.description, '语音条');
  assert.equal(voice.icon, 'mic');
  assert.equal(voice.order, 2);
  assert.equal(voice.appTitle, '语音');
  assert.equal(voice.sections.length, 2);
  assert.deepEqual(voice.sections[0], { id: 'voice-stats', title: '语音设置', order: 10, icon: 'mic', kind: 'stats', data: { packs: 3 } });
  assert.equal(voice.sections[1].error.code, 'dashboard.section.failed');
  assert.ok(voice.sections[1].error.hint);
  assert.equal(voice.sections[1].data, undefined);
  const memo = d.modules.find((m) => m.id === 'memo');
  assert.equal(memo.enabled, false);
  assert.equal(memo.order, 0);
  assert.equal(memo.appTitle, '备忘');
  assert.deepEqual(memo.sections, []);

  // qq
  assert.equal(d.qq.available, true);
  assert.equal(d.qq.degraded, false);
  assert.equal(d.qq.error, undefined);
  assert.equal(d.qq.login.connected, true);
  assert.equal(d.qq.login.online, true);
  assert.equal(d.qq.login.userId, '20002');
  assert.equal(d.qq.login.nickname, '小鱼');
  assert.equal(d.qq.login.snowlumaUrl, 'http://127.0.0.1:3000');
  assert.equal(d.qq.login.webuiUrl, 'http://127.0.0.1:5100');
  assert.equal(d.qq.login.owned, true);
  assert.deepEqual(d.qq.bridge, { running: true, port: 3100, dshReady: true, root: 'C:/surfcore', snowluma: { connected: true, accountOnline: true } });
  assert.equal(d.qq.account.userId, '20002');
  assert.equal(d.qq.account.nickname, '小鱼');
  assert.equal(d.qq.account.updatedAt, '2026-12-19T00:00:00.000Z');

  const g1001 = d.qq.groups.find((g) => g.id === '1001');
  assert.equal(g1001.name, '测试群');
  assert.equal(g1001.memberCount, 42);
  assert.equal(g1001.botRole, 'admin');
  assert.equal(g1001.botIsAdmin, true);
  assert.equal(g1001.lastMessageAt, 1700000005000);
  assert.equal(g1001.recentMessages.length, 5);
  const byUid = Object.fromEntries(g1001.recentMessages.map((m) => [m.userId, m]));
  assert.deepEqual(Object.keys(byUid['90003']).sort(), ['isAdmin', 'isOwner', 'isSelf', 'messageId', 'ownerLabel', 'plain', 'role', 'sender', 'seq', 'text', 'time', 'userId'].sort());
  assert.equal(byUid['90003'].role, 'member');
  assert.equal(byUid['90003'].isAdmin, false);
  assert.equal(byUid['90001'].role, 'owner');
  assert.equal(byUid['90001'].isAdmin, true);
  assert.equal(byUid['90002'].role, 'admin');
  assert.equal(byUid['90002'].isAdmin, true);
  assert.equal(byUid['10001'].role, 'owner', 'ownerQQ 即便不在角色表也标管理员');
  assert.equal(byUid['10001'].isAdmin, true);
  assert.equal(byUid['10001'].isOwner, true);
  assert.equal(byUid['20002'].isSelf, true);
  assert.equal(byUid['20002'].isAdmin, false, '机器人自己不是管理员');

  const g1002 = d.qq.groups.find((g) => g.id === '1002');
  assert.equal(g1002.botRole, 'member');
  assert.equal(g1002.botIsAdmin, false);
  const g1004 = d.qq.groups.find((g) => g.id === '1004');
  assert.ok(g1004, 'social-v2 里有、overview 没列出的群也要出现');
  assert.equal(g1004.memberCount, 0);
  assert.equal(g1004.botRole, null);
  assert.equal(g1004.botIsAdmin, false);
  assert.equal(g1004.recentMessages.length, 1);
  assert.equal(g1004.recentMessages[0].role, 'member');

  assert.equal(d.qq.privates.length, 2);
  assert.deepEqual(d.qq.privates.map((p) => p.id), ['30003', '30004'], '私聊按最近活跃降序');
  const p30003 = d.qq.privates[0];
  assert.equal(p30003.userId, '30003');
  assert.equal(p30003.name, '钉钉好友', '好友备注优先回填私聊名');
  assert.equal(p30003.lastMessageAt, 1700000020000);
  assert.equal(p30003.recentMessages.length, 1);
  assert.equal(p30003.recentMessages[0].role, null);
  const p30004 = d.qq.privates[1];
  assert.equal(p30004.name, '陌生人', '没有好友资料时退回最近一条对方发言的 sender');

  // notices：24h 窗口 + 已确认过滤 + 按 time 升序
  assert.deepEqual(d.notices.map((n) => n.id), ['n-a', 'n-b']);
  assert.equal(d.notices[0].durationSec, 600);
  assert.equal(d.notices[0].groupName, '测试群');
  assert.equal(d.notices[0].text, '禁言A');
  assert.equal(d.notices[1].durationSec, undefined);
  for (const n of d.notices) {
    for (const key of ['id', 'type', 'groupId', 'groupName', 'userId', 'name', 'operatorId', 'operatorName', 'time', 'text']) {
      assert.ok(key in n, `notice 缺字段 ${key}`);
    }
  }

  // 密钥 / 敏感字段不能进响应
  const text = JSON.stringify(d);
  assert.equal(text.includes(AGENT_KEY), false, 'apiKey 原文泄露到 dashboard 响应');
  assert.equal(text.includes('sk-test-1234567890'), false, 'apiKey 主体泄露到 dashboard 响应');
  assert.equal(text.includes('secret-agent-token-abc'), false, 'social-v2 的 agentToken 泄露');
  assert.equal(text.includes('leak-me'), false, '消息里的 agentToken 泄露');
  assert.equal(text.includes('agentToken'), false, '响应里不该出现 agentToken 键');
  assert.equal(text.includes('file://x'), false, '消息媒体地址不进仪表盘');
  assert.equal('apiKey' in d.core.agent, false);

  // 聚合读取不改任何用户 state（只有 ack 才写）
  assert.equal(h.calls.writes.length, 0, 'GET 聚合不应写盘');

  // ── 2) ack：ids 模式 ─────────────────────────────────────────────────────────
  {
    const res = {};
    await h.service.handleNoticesAck({ method: 'POST', body: JSON.stringify({ ids: ['n-a'] }) }, res);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { ok: true, acked: 1 });
    const ack = readJsonFile(h.stateDir, 'dashboard-notices-ack.json');
    assert.ok(ack.ids.includes('n-a'));
    assert.ok(ack.ids.includes('n-acked'), '原有 ack id 保留');
    assert.equal(ack.until, 0);
    assert.equal(typeof ack.updatedAt, 'number');
    assert.equal(h.calls.writes.length, 1);
    assert.equal(h.calls.writes[0][0], path.join(h.stateDir, 'dashboard-notices-ack.json'));
    const d2 = await h.service.buildDashboard();
    assert.deepEqual(d2.notices.map((n) => n.id), ['n-b']);
  }
  // ── 3) ack：all 模式（until=now）─────────────────────────────────────────────
  {
    const res = {};
    await h.service.handleNoticesAck({ method: 'POST', body: JSON.stringify({ all: true }) }, res);
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { ok: true, acked: 1 });
    const ack = readJsonFile(h.stateDir, 'dashboard-notices-ack.json');
    assert.equal(ack.until, NOW);
    assert.ok(ack.ids.includes('n-b'));
    const d3 = await h.service.buildDashboard();
    assert.deepEqual(d3.notices, []);
  }
  // ── 4) ack 失败路径：结构化 { ok:false, code, error, hint } ─────────────────
  {
    const r1 = {};
    await h.service.handleNoticesAck({ method: 'POST', body: '{}' }, r1);
    assert.equal(r1.status, 400);
    assert.equal(r1.body.ok, false);
    assert.equal(r1.body.code, 'dashboard.ack.empty');
    assert.ok(r1.body.error && r1.body.hint);

    const r2 = {};
    await h.service.handleNoticesAck({ method: 'POST', body: '{not json' }, r2);
    assert.equal(r2.status, 400);
    assert.equal(r2.body.ok, false);
    assert.equal(r2.body.code, 'dashboard.ack.invalid_json');
    assert.ok(r2.body.error && r2.body.hint);

    const r3 = {};
    await h.service.handleNoticesAck({ method: 'GET' }, r3);
    assert.equal(r3.status, 405);
    assert.equal(r3.body.ok, false);
    assert.equal(r3.body.code, 'dashboard.ack.method');
    assert.ok(r3.body.error && r3.body.hint);

    const r4 = {};
    await h.service.handleDashboard({ method: 'POST' }, r4);
    assert.equal(r4.status, 405);
    assert.equal(r4.body.ok, false);
    assert.equal(r4.body.code, 'dashboard.method');
    assert.ok(r4.body.error && r4.body.hint);

    const r5 = {};
    await h.service.handleDashboard({ method: 'GET' }, r5);
    assert.equal(r5.status, 200);
    assert.equal(r5.body.ok, true);
  }
}

// ── 5) 降级路径：桥接未运行 → 读 state 缓存 ────────────────────────────────────
{
  const cache = {
    fetchedAt: 1799999000000,
    login: { userId: '20002', nickname: '缓存里的昵称' },
    groups: [{ id: '1001', name: '缓存群名', memberCount: 12, botRole: 'owner', botIsAdmin: true, admins: [], roles: { '90003': 'admin' }, recentMessages: [] }],
    friends: [{ userId: '30003', nickname: '阿钉', remark: '钉钉好友' }],
    privates: [],
    roles: { '1001': { '90003': 'admin' } },
  };
  const h = makeHarness({ bridgeStatus: { ok: false, running: false, port: 3100, pid: null, hint: '桥接没在跑' }, overviewCache: cache, socialV2: sampleSocial });
  const d = await h.service.buildDashboard();
  assert.equal(d.ok, true);
  assert.equal(h.calls.callBridge.length, 0, '桥接没跑就不该去请求 /api/dashboard/qq');
  assert.equal(d.qq.available, true);
  assert.equal(d.qq.degraded, true);
  assert.equal(d.qq.error.code, 'qq.bridge.not-running');
  assert.ok(d.qq.error.error && d.qq.error.hint);
  assert.equal(d.qq.login.connected, false);
  assert.equal(d.qq.login.online, false);
  assert.equal(d.qq.login.nickname, '小鱼', '账号昵称来自 self-identity.json');
  assert.equal(d.qq.bridge.running, false);
  assert.equal(d.qq.bridge.dshReady, false);
  const g = d.qq.groups.find((x) => x.id === '1001');
  assert.equal(g.name, '缓存群名');
  assert.equal(g.memberCount, 12);
  assert.equal(g.botRole, 'owner');
  assert.equal(g.botIsAdmin, true);
  const admin = g.recentMessages.find((m) => m.userId === '90003');
  assert.equal(admin.role, 'admin');
  assert.equal(admin.isAdmin, true, '缓存里 admins 的角色映射要生效（群管理员标 isAdmin）');
  const priv = d.qq.privates.find((p) => p.id === '30003');
  assert.equal(priv.name, '钉钉好友', '私聊名用好友列表 remark 回填');
  assert.equal(priv.recentMessages[0].isAdmin, false);

  // 没有缓存：available=false，但仍然 ok:true（页面能画降级卡片）
  const h2 = makeHarness({ bridgeStatus: { ok: false, running: false, port: 3100 } });
  const d2 = await h2.service.buildDashboard();
  assert.equal(d2.ok, true);
  assert.equal(d2.qq.available, false);
  assert.equal(d2.qq.degraded, true);
  assert.equal(d2.qq.error.code, 'qq.bridge.not-running');
  assert.deepEqual(d2.qq.groups, []);
  assert.deepEqual(d2.qq.privates, []);
}

// ── 6) 降级路径：桥接在跑但接口失败 / 返回 degraded ─────────────────────────────
{
  const cache = { fetchedAt: 1799999000000, login: { userId: '20002', nickname: '小鱼' }, groups: [{ id: '1001', name: '缓存群', memberCount: 1, botRole: null, botIsAdmin: false, admins: [], roles: {}, recentMessages: [] }], friends: [], privates: [], roles: {} };
  const h1 = makeHarness({ overviewCache: cache, callBridge: () => ({ ok: false, status: 0, error: 'fetch failed' }) });
  const d1 = await h1.service.buildDashboard();
  assert.equal(d1.qq.degraded, true);
  assert.equal(d1.qq.available, true, '接口失败时退回缓存');
  assert.equal(d1.qq.error.code, 'qq.overview.unavailable');
  assert.match(d1.qq.error.error, /fetch failed/);
  assert.ok(d1.qq.error.hint);
  assert.equal(d1.qq.groups[0].name, '缓存群');

  const h2 = makeHarness({ overviewCache: cache, callBridge: () => ({ ok: true, status: 200, data: { ok: true, degraded: true, fetchedAt: 1799999000000, cached: cache, error: { code: 'qq.overview_failed', error: 'SnowLuma 没连上', hint: '重启 SnowLuma 后重试' } } }) });
  const d2 = await h2.service.buildDashboard();
  assert.equal(d2.qq.degraded, true);
  assert.equal(d2.qq.error.code, 'qq.overview_failed');
  assert.equal(d2.qq.error.hint, '重启 SnowLuma 后重试');
  assert.equal(d2.qq.groups[0].name, '缓存群');

  // callBridge 抛错也要变成结构化 error，而不是 500
  const h3 = makeHarness({ overviewCache: cache, callBridge: () => { throw new Error('boom'); } });
  const d3 = await h3.service.buildDashboard();
  assert.equal(d3.ok, true);
  assert.equal(d3.qq.degraded, true);
  assert.equal(d3.qq.error.code, 'qq.overview.unavailable');
  assert.match(d3.qq.error.error, /boom/);
}

// ── 7) 缺模块宿主 / 分区抛错 / 无 agent key / standalone 模式 ────────────────
{
  const h = makeHarness({
    moduleHost: { appModules: () => [{ id: 'x', name: 'X', enabled: true, running: false, version: '1', description: '', app: {} }], collectDashboardSections: async () => { throw new Error('sections boom'); } },
    configOverrides: { agent: { enabled: false, apiKey: '' }, admin: { qq: '' }, consolePort: 3999 },
    ownerQQ: null,
    env: { SURFCORE_AGENT_LOCAL: '1' },
  });
  const d = await h.service.buildDashboard();
  assert.equal(d.modules.length, 1);
  assert.deepEqual(d.modules[0].sections, [], 'collectDashboardSections 抛错不拖垮整个仪表盘');
  assert.equal(d.core.agent.enabled, false);
  assert.equal(d.core.agent.apiKeySet, false);
  assert.equal(d.core.agent.apiKeyMasked, '');
  assert.equal(d.core.mode, 'standalone');
  assert.equal(d.core.localMode, true);
  assert.equal(d.core.ports.bridgeConsole, 3100, 'bridgeStatus.port 优先');
  assert.equal(d.core.ports.host, 50676);

  const h2 = makeHarness({ moduleHost: null, configOverrides: { agent: { enabled: false, apiKey: '' } } });
  const d2 = await h2.service.buildDashboard();
  assert.deepEqual(d2.modules, [], 'moduleHost 缺失时返回 []，不报错');
  const h3 = makeHarness({ configOverrides: { agent: { enabled: false, apiKey: '' }, admin: { qq: '' } }, ownerQQ: null });
  const d3 = await h3.service.buildDashboard();
  assert.equal(d3.core.mode, 'dsh');
  assert.equal(d3.core.localMode, false);
  assert.equal(d3.core.agent.apiKeySet, false);
}

// ── 8) mapQqMessage 直测（ownerQQ / 群主 / 管理员 / 普通成员 / 私聊）──────────
{
  const roles = { '1': 'owner', '2': 'admin', '3': 'member' };
  const ownerMsg = mapQqMessage({ seq: 1, sender: '主人', userId: '99', text: 'hi', plain: 'hi', time: 5, isOwner: true, ownerLabel: '管理员' }, { roles, ownerQQ: '99', group: true });
  assert.equal(ownerMsg.isOwner, true);
  assert.equal(ownerMsg.role, 'owner');
  assert.equal(ownerMsg.isAdmin, true);
  assert.equal(ownerMsg.ownerLabel, '管理员');
  assert.equal(mapQqMessage({ sender: '成员', userId: '3', text: 't', time: 1 }, { roles, ownerQQ: '99', group: true }).role, 'member');
  assert.equal(mapQqMessage({ sender: '成员', userId: '3', text: 't', time: 1 }, { roles, ownerQQ: '99', group: true }).isAdmin, false);
  assert.equal(mapQqMessage({ sender: '管理', userId: '2', text: 't', time: 1 }, { roles, ownerQQ: '99', group: true }).isAdmin, true);
  assert.equal(mapQqMessage({ sender: '陌生人', userId: '555', text: 't', time: 1 }, { roles, ownerQQ: '99', group: false }).role, null);
  assert.equal(mapQqMessage(null, {}), null);
  const noSeq = mapQqMessage({ sender: 's', userId: '9', text: 'x', time: 0 }, { group: true });
  assert.equal(noSeq.seq, null);
  assert.equal(noSeq.messageId, null);
}

// ── 9) console 的 QQ 概览纯函数（角色映射 / 裁剪敏感字段 / RPC 适配）───────────
{
  assert.equal(typeof consoleModule.createConsoleServer, 'function');
  assert.equal(typeof consoleModule.buildQqOverview, 'function', 'console.js 要导出 buildQqOverview 供单测');
  assert.equal(typeof consoleModule.makeConsoleQqRpc, 'function');

  const conv = new Map([
    ['group:1001', { agentToken: 'TOKEN-X', recentMessages: [
      { seq: 1, messageId: 1, sender: '群主甲', userId: '90001', text: 'hello', plain: 'hello', time: 1000, extraSecret: 'SECRET-X', media: [{ url: 'file://secret.png' }], fish: { secret: true } },
      { seq: 2, messageId: 2, sender: '成员乙', userId: '90003', text: 'hi', plain: 'hi', time: 1100 },
    ], lastIncomingAt: 1100 }],
    ['group:1002', { recentMessages: [] }],
    ['private:30003', { recentMessages: [{ seq: 3, messageId: 3, sender: '阿钉', userId: '30003', text: '在吗', plain: '在吗', time: 2000 }], lastIncomingAt: 2000 }],
  ]);
  const rpcCalls = [];
  const rpc = async (action, params) => {
    rpcCalls.push([action, params]);
    switch (action) {
      case 'get_login_info': return { user_id: 20002, nickname: '小鱼' };
      case 'get_group_list': return [{ group_id: 1001, group_name: '', member_count: 42 }, { group_id: 1002, group_name: '二群', member_count: 7 }];
      case 'get_friend_list': return [{ user_id: 30003, nickname: '阿钉', remark: '钉钉' }];
      case 'get_group_member_list':
        if (Number(params.group_id) === 1001) {
          return [
            { user_id: 90001, role: 'owner', nickname: '群主' },
            { user_id: 90002, role: 'admin', nickname: '管理', card: '管理名片' },
            { user_id: 90003, role: 'member', nickname: '群友' },
            { user_id: 20002, role: 'admin', nickname: '小鱼' },
          ];
        }
        throw new Error('member list unavailable');
      case 'get_group_member_info': return { user_id: 20002, role: 'member' };
      default: throw new Error(`unexpected action ${action}`);
    }
  };
  const ov = await consoleModule.buildQqOverview(rpc, {
    socialV2: { conversations: conv },
    groupProfile: (key) => (key === 'group:1001' ? { name: '测试群', memberCount: 50 } : null),
    ownerQQ: 10001,
    now: () => NOW,
  });
  assert.equal(ov.fetchedAt, NOW);
  assert.deepEqual(ov.login, { userId: '20002', nickname: '小鱼' });
  assert.equal(ov.groups.length, 2);
  const g1 = ov.groups.find((g) => g.id === '1001');
  assert.equal(g1.name, '测试群', 'group_name 为空时回退 groupProfile');
  assert.equal(g1.memberCount, 42);
  assert.equal(g1.botRole, 'admin');
  assert.equal(g1.botIsAdmin, true);
  assert.deepEqual(g1.roles, { '90001': 'owner', '90002': 'admin', '20002': 'admin' });
  assert.deepEqual(g1.admins, [
    { userId: '90001', role: 'owner', name: '群主' },
    { userId: '90002', role: 'admin', name: '管理名片' },
    { userId: '20002', role: 'admin', name: '小鱼' },
  ]);
  assert.equal(g1.recentMessages.length, 2);
  assert.equal(g1.recentMessages[0].role, 'owner', '消息按群成员角色映射 role');
  assert.equal(g1.recentMessages[1].role, null);
  assert.equal(g1.lastMessageAt, 1100);
  assert.equal(g1.recentMessages[0].extraSecret, undefined);
  assert.equal(g1.recentMessages[0].media, undefined);
  assert.equal(g1.recentMessages[0].fish, undefined);

  const g2 = ov.groups.find((g) => g.id === '1002');
  assert.equal(g2.name, '二群');
  assert.equal(g2.botRole, 'member', '成员列表失败时用 get_group_member_info 取自己角色');
  assert.equal(g2.botIsAdmin, false);
  assert.deepEqual(g2.admins, []);

  assert.deepEqual(ov.friends, [{ userId: '30003', nickname: '阿钉', remark: '钉钉' }]);
  assert.equal(ov.privates.length, 1);
  assert.equal(ov.privates[0].name, '钉钉', '私聊名用好友 remark 回填');
  assert.equal(ov.privates[0].userId, '30003');
  assert.equal(ov.privates[0].lastMessageAt, 2000);
  assert.deepEqual(ov.privates[0].recentMessages[0].sender, '阿钉');
  assert.deepEqual(ov.roles['1001'], g1.roles);

  const ovText = JSON.stringify(ov);
  assert.equal(ovText.includes('TOKEN-X'), false, 'overview 缓存不能含会话 agentToken');
  assert.equal(ovText.includes('SECRET-X'), false, 'overview 缓存不能含消息里的敏感/媒体字段');
  assert.equal(ovText.includes('file://secret.png'), false);

  // RPC 适配
  {
    let seen = null;
    const engineRpc = consoleModule.makeConsoleQqRpc({ qqEngine: { request: async (action, params, options) => { seen = { action, params, options }; return { user_id: 1 }; } }, bot: { request: async () => { throw new Error('不该走 bot'); } } });
    const out = await engineRpc('get_login_info', {});
    assert.deepEqual(out, { user_id: 1 });
    assert.equal(seen.action, 'get_login_info');
    assert.equal(seen.options.timeoutMs, 8000);
  }
  {
    const botRpc = consoleModule.makeConsoleQqRpc({ qqEngine: null, bot: { request: async () => ({ status: 'ok', retcode: 0, data: { user_id: 2 } }) } });
    assert.deepEqual(await botRpc('get_login_info', {}), { user_id: 2 });
    const failed = consoleModule.makeConsoleQqRpc({ qqEngine: null, bot: { request: async () => ({ status: 'failed', retcode: 100, wording: 'SnowLuma 未连接' }) } });
    await assert.rejects(() => failed('get_group_list', {}), /SnowLuma 未连接/);
    assert.equal(consoleModule.makeConsoleQqRpc({ qqEngine: null, bot: null }), null);
  }

  // RPC 失败 → buildQqOverview 抛错（console 路由捕获后返回 degraded + 缓存）
  await assert.rejects(() => consoleModule.buildQqOverview(async (action) => {
    if (action === 'get_login_info') return { user_id: 20002, nickname: '小鱼' };
    throw new Error('gateway down');
  }, { socialV2: { conversations: new Map() } }), /get_group_list 失败.*gateway down/);
}

// ── 10) 接线静态检查（index.js / main.js 的关键钩子存在）────────────────────────
{
  const indexSrc = fs.readFileSync(path.join(PLUGIN, 'lib', 'index.js'), 'utf8');
  assert.match(indexSrc, /import \{ createDashboardService \} from '\.\/services\/dashboard\.js'/, 'index.js 要 import createDashboardService');
  assert.match(indexSrc, /createDashboardService\(\{/);
  assert.match(indexSrc, /\/dashboard\/notices\/ack/);
  assert.match(indexSrc, /\/dashboard`/);
  const mainSrc = fs.readFileSync(path.join(ROOT, 'src', 'runtime', 'main.js'), 'utf8');
  assert.match(mainSrc, /bot\.onNotice\('group_ban'/);
  assert.match(mainSrc, /bot\.onNotice\('group_decrease'/);
  assert.match(mainSrc, /bot\.onNotice\('group_admin'/);
  assert.match(mainSrc, /dashboard-notices\.json/);
  const consoleSrc = fs.readFileSync(path.join(ROOT, 'src', 'bridge', 'console.js'), 'utf8');
  assert.match(consoleSrc, /url\.pathname === '\/api\/dashboard\/qq'/);
  assert.match(consoleSrc, /qq-overview\.json/);
}

// 清理：只删自己 mktemp 出来的目录
for (const dir of tempDirs) {
  try {
    if (dir.startsWith(os.tmpdir())) fs.rmSync(dir, { recursive: true, force: true });
  } catch { /* ignore */ }
}

console.log('dashboard tests OK');
