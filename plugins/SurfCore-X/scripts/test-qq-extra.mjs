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
const { setup: setupQqExtra } = await import(pathToFileURL(path.join(MODULE_DIR, 'index.js')).href);

let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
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

await test('清单基本字段', () => {
  assert.equal(raw.id, 'qq-extra');
  assert.equal(raw.name, 'QQ 拓展');
  assert.equal(raw.apiVersion, 1);
  assert.equal(raw.kind, 'plugin');
  assert.equal(raw.defaultEnabled, true);
  assert.ok(String(raw.description).includes('动态'));
});

await test('权限都在白名单里', () => {
  assert.ok(Array.isArray(raw.permissions));
  for (const p of raw.permissions) assert.ok(PERMISSIONS.has(p), `未知权限：${p}`);
  assert.ok(raw.permissions.includes('qq'), 'QQ 工具必须声明 qq 权限');
});

await test('工具名合法且不混入收发消息', () => {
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

await test('危险动作标了 ownerOnly', () => {
  const danger = ['qzone_post', 'qzone_delete', 'qq_kick_member', 'qq_mute_member', 'qq_leave_group', 'qq_set_card'];
  for (const name of danger) {
    const tool = raw.tools.find((t) => t.name.endsWith(`__${name}`));
    assert.ok(tool, `缺工具：${name}`);
    assert.equal(tool.ownerOnly, true, `${name} 必须 ownerOnly`);
  }
});

await test('配置能被 schema 校验，且默认值合法', () => {
  const normalized = schema.normalizeSchema(raw.config);
  assert.equal(normalized.warnings.length, 0, `schema 有告警：${normalized.warnings.join('；')}`);
  const { fields } = normalized;
  const defaults = schema.defaultsOf(fields);
  schema.validateConfig(fields, defaults);
  assert.equal(defaults.dailyPostLimit, 1);
  assert.equal(defaults.minGapHours, 8);
  assert.equal(defaults.autoPostDynamic, true);
});

await test('面板字段与配置一一对应', () => {
  const configKeys = new Set(Object.keys(raw.config));
  const panelFields = [];
  for (const section of raw.panel?.sections ?? []) {
    for (const f of section.fields ?? []) panelFields.push(f);
  }
  assert.ok(panelFields.length > 0, '面板没有字段');
  for (const f of panelFields) assert.ok(configKeys.has(f), `面板字段没有对应配置：${f}`);
  for (const k of configKeys) assert.ok(panelFields.includes(k), `配置项没出现在面板里：${k}`);
});

await test('额度记账与跨天重置', () => {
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

await test('提示词注入：动态自我判断 / 群管理原则 / 待审入群申请 / 停用清理', () => {
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qq-extra-prompt-'));
  const cfg = {
    autoPostDynamic: true,
    dailyPostLimit: 1,
    minGapHours: 8,
    allowGroupAdmin: true,
    adminRequiresOwner: true,
    reviewJoinRequests: true,
    joinReviewIntervalMinutes: 10,
  };
  const feature = createQqExtraFeature({ stateDir, config: () => cfg, log: () => {} });

  const base = feature.buildPrompt();
  assert.match(base, /【QQ 拓展：动态与群管理】/);
  assert.match(base, /你可以自己决定要不要发 QQ 动态/);
  assert.match(base, /只在主人明确说了对象和动作之后做/);

  // 发完一条后额度用完，提示词改成「额度用完了」
  feature.writePromptBlock(true);
  feature.recordPost({ text: '第一条' });
  const promptFile = path.join(stateDir, 'qq-extra-prompt-qq.md');
  const afterPost = fs.readFileSync(promptFile, 'utf8');
  assert.match(afterPost, /今天已经发了 1\/1 条动态/);
  assert.ok(!afterPost.includes('你可以自己决定要不要发 QQ 动态'));

  // 巡检发现管理权限 + 待审申请：提示词带管理员群与申请列表
  feature.setJoinReview({
    adminGroups: [{ groupId: '123456', name: '测试群', role: 'admin' }],
    pending: [{ groupId: '123456', groupName: '测试群', requesterId: '777', requesterNick: '小明', message: '想进群', flag: 'a:b:add:123456' }],
    lastCheckAt: new Date().toISOString(),
    lastError: null,
  });
  const withJoin = feature.buildPrompt();
  assert.match(withJoin, /你在 1 个群有管理权限（「测试群」）/);
  assert.match(withJoin, /现在有 1 条待审入群申请/);
  assert.match(withJoin, /小明（777）/);
  assert.match(withJoin, /mcp__snowluma__qq_handle_join_request/);

  // 已读结果应写回文件并清空待审
  feature.setJoinReview({ adminGroups: [], pending: [], lastCheckAt: new Date().toISOString(), lastError: null });
  const cleared = feature.buildPrompt();
  assert.ok(!cleared.includes('待审入群申请'));

  // 停用清理提示词文件
  feature.clearPromptBlock();
  assert.equal(fs.existsSync(promptFile), false);

  fs.rmSync(stateDir, { recursive: true, force: true });
});

await test('提醒失败后同一待审申请会重试，成功后去重', async () => {
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qq-extra-review-retry-'));
  const cfg = {
    allowGroupAdmin: true,
    reviewJoinRequests: true,
    joinReviewIntervalMinutes: 10,
  };
  const notificationResults = [{ ok: false, error: 'fake notify failure' }, { ok: true }];
  let notificationCalls = 0;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const action = new URL(url).pathname.slice(1);
    const payloads = {
      get_login_info: { user_id: 1 },
      get_group_list: [{ group_id: 123456, group_name: '测试群' }],
      get_group_member_info: { role: 'admin' },
      get_group_system_msg: [{
        group_id: 123456,
        group_name: '测试群',
        requester_uin: 777,
        requester_nick: '小明',
        flag: 'stable-pending-request',
        checked: false,
      }],
    };
    assert.ok(Object.hasOwn(payloads, action), `意外的 fake OneBot action：${action}`);
    return { ok: true, json: async () => ({ status: 'ok', retcode: 0, data: payloads[action] }) };
  };
  try {
    const ctx = {
      paths: { stateDir },
      config: { get: () => cfg },
      core: {
        qq: {
          config: () => ({ config: { ownerQQ: '999', snowluma: { httpUrl: 'http://fake-onebot.test' } } }),
          call: async () => {
            notificationCalls += 1;
            return notificationResults.shift();
          },
        },
      },
      log: () => {},
      routeTop: () => {},
      route: () => {},
      every: () => {},
    };
    await setupQqExtra(ctx);

    await ctx.qqExtra.reviewOnce({ force: true });
    assert.equal(notificationCalls, 1, '首次扫描应尝试提醒');

    await ctx.qqExtra.reviewOnce({ force: true });
    assert.equal(notificationCalls, 2, '提醒失败后，同一申请的下一轮扫描应再次提醒');

    await ctx.qqExtra.reviewOnce({ force: true });
    assert.equal(notificationCalls, 2, '提醒成功后，同一申请不应重复提醒');
  } finally {
    globalThis.fetch = realFetch;
    fs.rmSync(stateDir, { recursive: true, force: true });
  }
});

console.log(`\nQQ 拓展模块：${passed} 通过 / ${failures.length} 失败`);
for (const f of failures) {
  console.error(`\n✗ ${f.name}\n  ${f.error?.message ?? f.error}`);
}
process.exit(failures.length ? 1 : 0);
