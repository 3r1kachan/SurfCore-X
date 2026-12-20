#!/usr/bin/env node
/**
 * W1-12 旅程测试【骨架】——不是 E2E 实现。
 *
 * 重要边界：
 *   - 本脚本只验证：cleanroom 合成夹具可读/已脱敏、J01–J12 已登记为 pending、每条 pending
 *     都指向后续实现工作包（W1-05..W1-10）并写明待断言内容。
 *   - 真正启动 SurfCore native 后端、登录、收发消息、重启恢复等端到端步骤【均未实现】。
 *     它们以 PENDING(...) 注释 + PENDING_JOURNEYS 数组登记；等 W1-05..W1-10 落地后逐条替换。
 *   - 本脚本 exit 0 只代表“骨架自检通过”，绝不代表 journey/E2E 通过；输出明确打印 E2E NOT IMPLEMENTED。
 *   - 离线、不读写用户数据、不联网、不启动任何进程。
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SYNTHETIC_ID_PREFIX, scanSensitive } from './test-qq-native-cleanroom.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');
const CLEANROOM_DIR = path.join(REPO, 'scripts', 'fixtures', 'qq-native', 'cleanroom');

/**
 * 后续阶段（W1-05..W1-10）需要补上的关键断言。status 永远是 'pending'，只有实现后才能改。
 * 每个条目上方的 PENDING(...) 注释就是给实现者的占位说明；这里没有隐藏的真实 E2E 断言。
 */
const PENDING_JOURNEYS = [
  // PENDING(W1-05/W1-08) J01 新机首次启动：
  //   断言：只装 SurfCore（无 SDK、无第三方运行时）时页面可达、backend=native、lifecycle=stopped、
  //   loginState=idle、transport=offline；health 不绿/“待扫码”，不得伪造在线（对应夹具 j01）。
  {
    step: 'J01',
    title: '新机首次启动',
    status: 'pending',
    blockedBy: ['W1-05', 'W1-08'],
    fixture: 'cleanroom/j01-first-boot.json',
    assertion:
      '只装 SurfCore、无 SDK/第三方运行时：页面可达、backend=native、lifecycle=stopped、loginState=idle、transport=offline，健康态不绿；NOT_STARTED/BACKEND_UNAVAILABLE/CONFIG_INVALID 失败样例结构化可见。',
  },
  // PENDING(W1-05/W1-08) J02 扫码登录：
  //   断言：loginState 只能 qr-ready → scanned → confirmed → logged-in 推进；expired→QR_EXPIRED、
  //   cancelled→QR_CANCELLED、confirm 失败→LOGIN_FAILED、需要验证→VERIFICATION_REQUIRED；
  //   登录后 health.selfUinMatches 为真，仍不得暴露完整 UIN/token（对应夹具 j02）。
  {
    step: 'J02',
    title: '扫码登录',
    status: 'pending',
    blockedBy: ['W1-05', 'W1-08'],
    fixture: 'cleanroom/j02-qr-login.json',
    assertion:
      'loginState 按 qr-ready→scanned→confirmed→logged-in 推进；过期/取消/确认失败/需验证分别落到 QR_EXPIRED/QR_CANCELLED/LOGIN_FAILED/VERIFICATION_REQUIRED 且带 hint；登录后 health.selfUinMatches 为真。',
  },
  // PENDING(W1-05/W1-06/W1-09) J03 私聊收发：
  //   断言：send_private_msg 成功返回合成 messageId；入站/出站/引用回复/图片占位可见；
  //   离线→OFFLINE；已派发后超时→RESULT_UNKNOWN 且进入不确定态、不得自动重发（对应夹具 j03）。
  {
    step: 'J03',
    title: '私聊收发',
    status: 'pending',
    blockedBy: ['W1-05', 'W1-06', 'W1-09'],
    fixture: 'cleanroom/j03-private-chat.json',
    assertion:
      'send_private_msg 成功返回 messageId；入站/出站/引用回复/图片占位可见；离线 OFFLINE；已派发后超时 RESULT_UNKNOWN 进入不确定态，不得自动重发。',
  },
  // PENDING(W1-05/W1-06) J04 群消息与媒体：
  //   断言：群消息收发、@ 提及、引用、图片/表情/文件占位与失败回执；权限不足映射 PERMISSION_DENIED。
  {
    step: 'J04',
    title: '群消息与媒体',
    status: 'pending',
    blockedBy: ['W1-05', 'W1-06'],
    assertion: '群消息收发、@ 提及、引用、图片/表情/文件占位与失败回执；权限不足映射 PERMISSION_DENIED，不把未执行标成功。',
  },
  // PENDING(W1-09) J05 群管理：
  //   断言：群管理动作（禁言/踢人/审批等）先过角色/权限校验；缺管理员身份→PERMISSION_DENIED/ROLE_REQUIRED；
  //   缺 native 后端→BACKEND_UNAVAILABLE；没有真实后端时绝不发请求、不写成功回执。
  {
    step: 'J05',
    title: '群管理',
    status: 'pending',
    blockedBy: ['W1-09'],
    assertion: '群管理动作（禁言/踢人/审批等）先过角色/权限校验；无权限 PERMISSION_DENIED/ROLE_REQUIRED，缺后端 BACKEND_UNAVAILABLE；不得伪造成功。',
  },
  // PENDING(W1-09) J06 请求/互动/收藏：
  //   断言：请求/互动/收藏类动作的结构化 ok/code/error/hint；重复 messageId/seq 去重，不重复触发副作用。
  {
    step: 'J06',
    title: '请求/互动/收藏',
    status: 'pending',
    blockedBy: ['W1-09'],
    assertion: '请求/互动/收藏类动作返回结构化 ok/code/error/hint；重复 messageId/seq 去重，不重复触发副作用。',
  },
  // PENDING(W1-05) J07 QZone 与扩展：
  //   断言：QZone/扩展能力未启用时明确 NOT_STARTED/BACKEND_UNAVAILABLE，不伪造成功；启用后按其契约验收。
  //   （完整 QZone 能力属于 W2+，W1 只钉“未启用时失败可见”。）
  {
    step: 'J07',
    title: 'QZone 与扩展',
    status: 'pending',
    blockedBy: ['W1-05'],
    assertion: 'QZone/扩展未启用时明确 NOT_STARTED/BACKEND_UNAVAILABLE，不伪造成功；启用后按各自契约验收（完整能力属 W2+）。',
  },
  // PENDING(W1-07/W1-08) J08 重启恢复：
  //   断言：强杀/重启后不丢配置、不误报在线；reconnecting/stalled 等 transitional 状态可见，恢复后 health 再变绿。
  {
    step: 'J08',
    title: '重启恢复',
    status: 'pending',
    blockedBy: ['W1-07', 'W1-08'],
    assertion: '强杀/重启后不丢配置、不误报在线；reconnecting/stalled 等中间态可见，恢复后 /health 再变绿。',
  },
  // PENDING(W1-07/W1-08) J09 多账号/切换：
  //   断言：多账号切换/登出后状态隔离，旧账号头像/昵称/未读不串号；SESSION_EXPIRED 要求重新登录。
  {
    step: 'J09',
    title: '多账号/切换',
    status: 'pending',
    blockedBy: ['W1-07', 'W1-08'],
    assertion: '多账号切换/登出后状态隔离，旧账号头像/昵称/未读不串号；SESSION_EXPIRED 要求重新登录。',
  },
  // PENDING(W1-07/W1-10) J10 日志/诊断/调试：
  //   断言：日志/诊断默认脱敏（无完整 UIN/token/cookie/本机凭据）；doctor 结论与 /health 一致，失败给下一步。
  {
    step: 'J10',
    title: '日志/诊断/调试',
    status: 'pending',
    blockedBy: ['W1-07', 'W1-10'],
    assertion: '日志/诊断默认脱敏（无完整 UIN/token/cookie/本机凭据）；doctor 结论与 /health 一致，失败给 code/error/hint。',
  },
  // PENDING(W1-07) J11 备份与恢复：
  //   断言：备份默认排除凭据/会话秘密并可按契约恢复；导入旧备份失败时明确报错，不静默损坏现状。
  {
    step: 'J11',
    title: '备份与恢复',
    status: 'pending',
    blockedBy: ['W1-07'],
    assertion: '备份默认排除凭据/会话秘密并可按契约恢复；导入旧备份失败时明确报错，不静默损坏现状。',
  },
  // PENDING(W1-10) J12 更新、回滚与失败路径：
  //   断言：W1 阶段先钉 /health 门禁与失败文案（ok:false+code+error+hint）；更新/回滚链路由 W9+ 实现并另行验收。
  {
    step: 'J12',
    title: '更新、回滚与失败路径',
    status: 'pending',
    blockedBy: ['W1-10'],
    assertion: 'W1 阶段先钉 /health 门禁与失败文案（ok:false+code+error+hint）；更新/回滚链路由 W9+ 实现并另行验收。',
  },
];

function listCleanroomFixtures() {
  const names = fs
    .readdirSync(CLEANROOM_DIR, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.json'))
    .map((entry) => entry.name)
    .sort();
  return names.map((name) => ({
    name,
    rel: `cleanroom/${name}`,
    raw: fs.readFileSync(path.join(CLEANROOM_DIR, name), 'utf8').replace(/^\uFEFF/, ''),
  }));
}

function walkValues(node, visitor, key = '') {
  visitor(key, node);
  if (Array.isArray(node)) {
    for (const item of node) walkValues(item, visitor, key);
  } else if (node && typeof node === 'object') {
    for (const [childKey, childValue] of Object.entries(node)) {
      walkValues(childValue, visitor, childKey);
    }
  }
}

function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    const invoked = fs.realpathSync(process.argv[1]);
    const self = fs.realpathSync(fileURLToPath(import.meta.url));
    return process.platform === 'win32' ? invoked.toLowerCase() === self.toLowerCase() : invoked === self;
  } catch {
    return false;
  }
}

function main() {
  const passed = [];
  const failed = [];

  function test(name, fn) {
    try {
      fn();
      passed.push(name);
      console.log(`ok ${passed.length} - ${name}`);
    } catch (error) {
      failed.push({ name, error });
      console.error(`not ok ${passed.length + failed.length} - ${name}`);
      const detail = error && error.stack ? error.stack : String(error);
      console.error(detail.split('\n').map((line) => `  ${line}`).join('\n'));
    }
  }

  const loaded = listCleanroomFixtures();
  const fixtures = loaded.map((item) => ({ ...item, fixture: JSON.parse(item.raw) }));

  test('cleanroom 合成夹具为 2–3 个、可解析，并与 pending 旅程 J01–J03 对应', () => {
    assert.ok(fixtures.length >= 2 && fixtures.length <= 3, `cleanroom 夹具数量应为 2–3 个，实际 ${fixtures.length}`);
    const pendingByStep = new Map(PENDING_JOURNEYS.map((journey) => [journey.step, journey]));
    const steps = fixtures.map((item) => item.fixture.journeyStep);
    assert.deepEqual([...steps].sort(), ['J01', 'J02', 'J03'], '初始合成夹具应覆盖 J01–J03 各一个');
    for (const item of fixtures) {
      assert.ok(pendingByStep.has(item.fixture.journeyStep), `${item.rel} 对应了未登记的旅程`);
      assert.equal(pendingByStep.get(item.fixture.journeyStep).fixture, item.rel, `${item.rel} 与 PENDING_JOURNEYS.fixture 不一致`);
      assert.ok(fs.existsSync(path.join(CLEANROOM_DIR, item.name)), `${item.rel} 不存在`);
    }
    for (const journey of PENDING_JOURNEYS) {
      if (!journey.fixture) continue;
      const exists = fixtures.some((item) => item.rel === journey.fixture);
      assert.ok(exists, `PENDING ${journey.step} 引用的夹具不存在：${journey.fixture}`);
    }
  });

  test('夹具带 synthetic/provenance/pendingImplementation，且 pendingImplementation 与对应旅程 blockedBy 一致', () => {
    const pendingByStep = new Map(PENDING_JOURNEYS.map((journey) => [journey.step, journey]));
    for (const { rel, fixture } of fixtures) {
      assert.equal(fixture.schemaVersion, 1, `${rel} schemaVersion`);
      assert.equal(fixture.synthetic, true, `${rel} synthetic`);
      assert.match(fixture.fixtureId, /^cleanroom\.j\d{2}\./, `${rel} fixtureId`);
      assert.ok(fixture.provenance && typeof fixture.provenance === 'object', `${rel} 缺少 provenance`);
      assert.equal(fixture.provenance.sourceType, 'synthetic-fixture', `${rel} provenance.sourceType`);
      assert.equal(fixture.provenance.containsRealAccountData, false, `${rel} 必须声明无真实账号数据`);
      assert.equal(fixture.provenance.containsThirdPartyArtifact, false, `${rel} 必须声明无第三方制品`);
      assert.ok(
        typeof fixture.provenance.sampleGeneration === 'string' && fixture.provenance.sampleGeneration.trim().length > 0,
        `${rel} 缺少 sampleGeneration`,
      );
      assert.ok(Array.isArray(fixture.pendingImplementation) && fixture.pendingImplementation.length > 0, `${rel} 缺少 pendingImplementation`);
      for (const workPackage of fixture.pendingImplementation) {
        assert.match(workPackage, /^W1-(?:05|06|07|08|09|10)$/, `${rel} pendingImplementation 只能引用 W1-05..W1-10：${workPackage}`);
      }
      assert.ok(Array.isArray(fixture.pendingAssertions) && fixture.pendingAssertions.length > 0, `${rel} 缺少 pendingAssertions`);
      const journey = pendingByStep.get(fixture.journeyStep);
      assert.ok(journey, `${rel} 的 journeyStep 未登记`);
      assert.deepEqual(
        [...fixture.pendingImplementation].sort(),
        [...journey.blockedBy].sort(),
        `${rel} pendingImplementation 与 PENDING ${journey.step}.blockedBy 不一致`,
      );
    }
  });

  test('夹具脱敏：无敏感串，仅 9000 合成号段、含“合成”的昵称、以 [合成] 开头的文本与 *_PLACEHOLDER 占位', () => {
    for (const { rel, raw, fixture } of fixtures) {
      const findings = scanSensitive(raw);
      if (findings.length > 0) {
        const rules = [...new Set(findings.map((finding) => finding.rule))].join(', ');
        assert.fail(`${rel} 命中敏感规则：${rules}（命中 ${findings.length} 处；原文不回显）`);
      }
      let uinValues = 0;
      let nicknameValues = 0;
      let placeholderValues = 0;
      walkValues(fixture, (key, value) => {
        if (typeof value === 'string' && /uin$/i.test(key) && key !== 'maskedUin') {
          assert.ok(value.startsWith(SYNTHETIC_ID_PREFIX), `${rel}.${key} 必须是 9000 开头的合成号：${value}`);
          assert.match(value, /^\d+$/, `${rel}.${key} 必须是数字串`);
          uinValues += 1;
        }
        if (typeof value === 'string' && key === 'maskedUin') {
          assert.match(value, /^9000\*+\d+$/, `${rel}.maskedUin 必须带掩码：${value}`);
        }
        if (typeof value === 'string' && /nickname$/i.test(key)) {
          assert.ok(value.includes('合成'), `${rel}.${key} 必须含“合成”：${value}`);
          nicknameValues += 1;
        }
        if (typeof value === 'string' && key === 'text') {
          assert.ok(value.startsWith('[合成]'), `${rel}.text 必须以 [合成] 开头：${value}`);
        }
        if (value && typeof value === 'object' && !Array.isArray(value) && value.placeholder === true) {
          assert.match(String(value.label ?? ''), /^SYNTHETIC_.*_PLACEHOLDER$/, `${rel} placeholder.label 必须是 SYNTHETIC_*_PLACEHOLDER`);
          placeholderValues += 1;
        }
      });
      assert.ok(uinValues > 0, `${rel} 至少应含一个合成 uin`);
      assert.ok(nicknameValues > 0, `${rel} 至少应含一个合成昵称`);
      assert.ok(placeholderValues > 0, `${rel} 至少应含一个头像/图片/二维码占位对象`);
    }
  });

  test('夹具里的失败样例（ok:false）都写齐 code/error/hint，供后续 E2E 断言对照', () => {
    for (const { rel, fixture } of fixtures) {
      const failureExamples = [];
      walkValues(fixture, (key, value) => {
        if (value && typeof value === 'object' && !Array.isArray(value) && value.ok === false) failureExamples.push(value);
      });
      assert.ok(failureExamples.length > 0, `${rel} 至少应含一条 ok:false 失败样例`);
      for (const example of failureExamples) {
        for (const field of ['code', 'error', 'hint']) {
          assert.ok(
            typeof example[field] === 'string' && example[field].trim().length > 0,
            `${rel} 失败样例 ${example.code ?? '?'} 缺少 ${field}`,
          );
        }
      }
    }
  });

  test('J01–J12 全部登记为 pending，blockedBy 仅引用 W1-05..W1-10 且非空，待断言文本非空', () => {
    assert.equal(PENDING_JOURNEYS.length, 12, 'pending 旅程必须恰好 J01–J12');
    assert.deepEqual(
      PENDING_JOURNEYS.map((journey) => journey.step),
      Array.from({ length: 12 }, (_, index) => `J${String(index + 1).padStart(2, '0')}`),
      'pending 旅程编号必须按 J01..J12 排列',
    );
    for (const journey of PENDING_JOURNEYS) {
      assert.equal(journey.status, 'pending', `${journey.step} 当前只能是 pending`);
      assert.ok(typeof journey.title === 'string' && journey.title.trim().length > 0, `${journey.step} 缺少 title`);
      assert.ok(Array.isArray(journey.blockedBy) && journey.blockedBy.length > 0, `${journey.step} 缺少 blockedBy`);
      for (const workPackage of journey.blockedBy) {
        assert.match(workPackage, /^W1-(?:05|06|07|08|09|10)$/, `${journey.step} blockedBy 只能引用 W1-05..W1-10：${workPackage}`);
      }
      assert.ok(typeof journey.assertion === 'string' && journey.assertion.trim().length >= 20, `${journey.step} 待实现断言说明过短`);
    }
  });

  test('骨架自证：每个 pending 都有 PENDING(...) 源码注释，且输出/源码明确 E2E NOT IMPLEMENTED', () => {
    const source = fs.readFileSync(fileURLToPath(import.meta.url), 'utf8');
    for (const journey of PENDING_JOURNEYS) {
      const marker = `PENDING(${journey.blockedBy.join('/')}) ${journey.step}`;
      assert.ok(source.includes(marker), `源码缺少 pending 注释标记：${marker}`);
    }
    assert.ok(source.includes('PENDING_JOURNEYS'), '缺少 pending 登记数组');
    assert.ok(source.includes('E2E NOT IMPLEMENTED'), '源码必须明确 E2E NOT IMPLEMENTED');
    assert.ok(!/from\s+['"](?:\.\.\/)+src\//.test(source), '骨架不得导入产品运行时代码');
    assert.ok(!/\b(?:fetch|XMLHttpRequest|WebSocket)\s*\(/.test(source), '骨架不得发起网络请求');
  });

  console.log('');
  console.log('# PENDING — 以下旅程的真实 E2E 断言均未实现，由 W1-05..W1-10 后续工作落地：');
  for (const journey of PENDING_JOURNEYS) {
    console.log(`PENDING ${journey.step} [${journey.blockedBy.join(', ')}] ${journey.title} — ${journey.assertion}`);
  }
  console.log('');
  console.log(`# qq-native journey skeleton: ${passed.length} passed, ${failed.length} failed, ${PENDING_JOURNEYS.length} pending`);
  console.log('# E2E NOT IMPLEMENTED — exit 0 仅表示“夹具脱敏 + 骨架自检通过”，不表示 journey/E2E 已通过。');
  if (failed.length > 0) {
    console.error('# FAIL：骨架自检未通过；修复后重跑 node scripts/test-qq-native-journey.mjs');
    process.exitCode = 1;
  }
}

if (isMainModule()) main();
