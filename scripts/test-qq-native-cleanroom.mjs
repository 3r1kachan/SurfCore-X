#!/usr/bin/env node
/**
 * W1-12 门禁：QQ Native 清洁室台账 + 脱敏合成夹具（离线、只读仓库文件）。
 *
 * 这个脚本只检查三件事：
 *   1. docs/plans/qq-native-cleanroom-ledger.md 里的机读台账字段完整、文件存在、外部研究为 0；
 *   2. scripts/fixtures/qq-native/cleanroom/ 下 2–3 个夹具是合成/脱敏的，未登记第三方制品；
 *   3. 台账、说明、夹具与旅程骨架里没有 token/凭据/本机路径/非合成号段等敏感串。
 *
 * 敏感样例只在内存里拼出来，用来验证 redaction 规则本身；不写入任何文件、不联网、不启动进程。
 * 退出码：0 = 全部门禁通过；1 = 至少一条断言失败。
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');

const LEDGER_REL = 'docs/plans/qq-native-cleanroom-ledger.md';
const README_REL = 'scripts/fixtures/qq-native/README.md';
const CLEANROOM_REL = 'scripts/fixtures/qq-native/cleanroom';
const JOURNEY_REL = 'scripts/test-qq-native-journey.mjs';

export const SYNTHETIC_ID_PREFIX = '9000';

const SOURCE_TYPES = new Set([
  'first-party-plan',
  'first-party-code',
  'synthetic-fixture',
  'external-behavior-research',
  'external-public-spec',
  'approved-blackbox-observation',
]);
const REVIEW_STATUSES = new Set(['draft', 'in-review', 'approved', 'rejected', 'quarantined']);
const REQUIRED_ENTRY_FIELDS = [
  'id',
  'sourceType',
  'contact',
  'date',
  'files',
  'reviewStatus',
  'owner',
  'reviewer',
  'source',
  'permittedUse',
  'sampleGeneration',
];

const THIRD_PARTY_MARKERS = /snowluma|llbot|luckylillia|lagrange|napcat|go-cqhttp|protobuf|\.proto\b|base64|data:image/i;
const BANNED_FIXTURE_KEYS = /^(?:token|access_?token|refresh_?token|id_?token|cookie|password|passwd|secret|authorization|raw_?frame|raw_?bytes|proto|protobuf|base64|data_?url|image_?data_?url|bytes)$/i;

/**
 * 敏感模式清单。redact 属性是替换值（或函数），scanSensitive 只看命中，不输出原文。
 * numeric-id 是兜底：5 位以上连续数字一律视为可能的 QQ 号/手机号/消息号；唯一放行的是
 * 以 9000 开头的合成号段（仍然必须是纯数字）。带 * 的 maskedUin 不会命中。
 */
export const SENSITIVE_RULES = [
  {
    name: 'private-key-block',
    pattern: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
    redact: () => '[REDACTED_PRIVATE_KEY]',
  },
  {
    name: 'image-data-url',
    pattern: /data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+/gi,
    redact: () => '[REDACTED_IMAGE_DATA_URL]',
  },
  {
    name: 'jwt',
    pattern: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
    redact: () => '[REDACTED_JWT]',
  },
  {
    name: 'bearer-token',
    pattern: /\bBearer\s+[A-Za-z0-9._~+/=-]{12,}/gi,
    redact: () => 'Bearer ********',
  },
  {
    name: 'credential-assignment',
    pattern: /\b(?:access[_-]?token|refresh[_-]?token|id[_-]?token|auth[_-]?token|token|secret|password|passwd|pwd|cookie|authorization|api[_-]?key|client[_-]?secret)\b(["']?\s*[:=]\s*["']?)([A-Za-z0-9._~+/@-]{8,})/gi,
    redact: (matched) => matched.replace(/([A-Za-z0-9._~+/@-]{8,})$/, '********'),
  },
  {
    name: 'url-credentials',
    pattern: /\bhttps?:\/\/[^/\s:@]+:[^/\s@]+@[^\s"'<>]+/gi,
    redact: (matched) => matched.replace(/^(https?:\/\/)[^/\s@]+@/i, '$1[REDACTED]@'),
  },
  {
    name: 'windows-absolute-path',
    pattern: /\b[A-Za-z]:[\\/][^\s"'<>|]+/g,
    redact: () => '[REDACTED_LOCAL_PATH]',
  },
  {
    name: 'unix-user-path',
    pattern: /(?<![A-Za-z0-9._-])(?:\/home\/|\/Users\/|~\/)[A-Za-z0-9._-]+\/[^\s"'<>]*/g,
    redact: () => '[REDACTED_LOCAL_PATH]',
  },
  {
    name: 'email-address',
    pattern: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    redact: () => '[REDACTED_EMAIL]',
  },
  {
    name: 'long-hex-blob',
    pattern: /\b[0-9a-fA-F]{40,}\b/g,
    redact: () => '[REDACTED_HEX]',
  },
  {
    name: 'high-entropy-token',
    pattern: /(?<![A-Za-z0-9])[A-Za-z0-9_-]{40,}(?![A-Za-z0-9])/g,
    redact: () => '[REDACTED_HIGH_ENTROPY]',
  },
  {
    name: 'numeric-id',
    pattern: /(?<!\d)\d{5,}(?!\d)/g,
    redact: (matched) => (matched.startsWith(SYNTHETIC_ID_PREFIX) ? matched : '********'),
  },
];

export function scanSensitive(text) {
  assert.equal(typeof text, 'string', 'scanSensitive 只接受字符串');
  const findings = [];
  for (const rule of SENSITIVE_RULES) {
    const regex = new RegExp(rule.pattern.source, rule.pattern.flags);
    let match;
    while ((match = regex.exec(text)) !== null) {
      const value = match[0];
      if (rule.name === 'numeric-id' && value.startsWith(SYNTHETIC_ID_PREFIX)) {
        // 合成号段：只在约定前缀下放行。
      } else {
        findings.push({ rule: rule.name, index: match.index });
      }
      if (match.index === regex.lastIndex) regex.lastIndex += 1;
    }
  }
  return findings;
}

export function redactSensitive(text) {
  assert.equal(typeof text, 'string', 'redactSensitive 只接受字符串');
  let output = text;
  for (const rule of SENSITIVE_RULES) {
    const regex = new RegExp(rule.pattern.source, rule.pattern.flags);
    output = output.replace(regex, (matched) => {
      if (rule.name === 'numeric-id' && matched.startsWith(SYNTHETIC_ID_PREFIX)) return matched;
      return typeof rule.redact === 'function' ? rule.redact(matched) : rule.redact;
    });
  }
  return output;
}

export function walkValues(node, visitor, key = '') {
  visitor(key, node);
  if (Array.isArray(node)) {
    for (const item of node) walkValues(item, visitor, key);
  } else if (node && typeof node === 'object') {
    for (const [childKey, childValue] of Object.entries(node)) {
      walkValues(childValue, visitor, childKey);
    }
  }
}

function repoAbs(rel) {
  assert.ok(!rel.includes('\\'), `仓库相对路径不能含反斜杠：${rel}`);
  assert.ok(!rel.startsWith('/'), `仓库相对路径不能是绝对路径：${rel}`);
  assert.ok(!rel.split('/').includes('..'), `仓库相对路径不能越界：${rel}`);
  const abs = path.resolve(REPO, ...rel.split('/'));
  const back = path.relative(REPO, abs);
  assert.ok(back && !back.startsWith('..') && !path.isAbsolute(back), `路径越出仓库：${rel}`);
  return abs;
}

function readRepoText(rel) {
  return fs.readFileSync(repoAbs(rel), 'utf8').replace(/^\uFEFF/, '');
}

function listCleanroomJsonRels() {
  return fs
    .readdirSync(repoAbs(CLEANROOM_REL), { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.json'))
    .map((entry) => `${CLEANROOM_REL}/${entry.name}`)
    .sort();
}

function ledgerBlockRegex() {
  return /<!--\s*cleanroom-ledger:begin\s*-->[\s\S]*?```json\s*\r?\n([\s\S]*?)\r?\n```[\s\S]*?<!--\s*cleanroom-ledger:end\s*-->/;
}

function loadLedger() {
  const text = readRepoText(LEDGER_REL);
  const match = text.match(ledgerBlockRegex());
  assert.ok(match, '台账缺少 cleanroom-ledger:begin / cleanroom-ledger:end 包裹的 ```json 机读块');
  try {
    return JSON.parse(match[1]);
  } catch (error) {
    assert.fail(`台账机读 JSON 解析失败：${error.message}`);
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

  test('台账存在并写明“研究 ≠ 实现”、R05/R06、禁止第三方制品与隔离动作', () => {
    const text = readRepoText(LEDGER_REL);
    for (const needle of ['研究 ≠ 实现', 'R05', 'R06', 'SnowLuma/LLBot 源码/proto/常量/二进制', 'quarantined']) {
      assert.ok(text.includes(needle), `台账缺少必要表述：${needle}`);
    }
  });

  test('台账机读块可解析，顶层策略字段完整（禁止第三方制品、外部研究初始为 0）', () => {
    const data = loadLedger();
    assert.equal(data.schemaVersion, 1, 'schemaVersion 必须为 1');
    assert.ok(typeof data.ledgerId === 'string' && data.ledgerId.trim().length > 0, 'ledgerId 非空');
    assert.match(data.initializedAt, /^\d{4}-\d{2}-\d{2}$/, 'initializedAt 必须是 YYYY-MM-DD');
    assert.ok(!Number.isNaN(Date.parse(`${data.initializedAt}T00:00:00Z`)), 'initializedAt 不是有效日期');
    assert.ok(typeof data.owner === 'string' && data.owner.trim().length > 0, 'owner 非空');
    assert.ok(data.policy && typeof data.policy === 'object', 'policy 缺失');
    assert.equal(data.policy.researchIsNotImplementation, true, '必须声明 researchIsNotImplementation');
    assert.equal(data.policy.thirdPartyQqArtifactsAllowed, false, '必须禁止第三方 QQ 制品');
    assert.equal(data.policy.externalResearchEntries, 0, 'W1-12 初始化时不得登记外部研究');
    assert.equal(data.policy.contaminationAction, 'quarantine-and-stop', '污染动作必须为 quarantine-and-stop');
  });

  test('台账每条都具备来源类别/接触者/时间/文件/审核状态/owner 等字段且枚举合法、id 唯一', () => {
    const data = loadLedger();
    assert.ok(Array.isArray(data.entries) && data.entries.length >= 4, 'entries 至少应包含 4 类初始条目');
    const ids = new Set();
    for (const entry of data.entries) {
      assert.ok(entry && typeof entry === 'object', '条目必须是对象');
      for (const field of REQUIRED_ENTRY_FIELDS) {
        assert.ok(Object.hasOwn(entry, field), `条目 ${entry.id ?? '?'} 缺少字段 ${field}`);
      }
      assert.match(entry.id, /^CL-\d{3}$/, `条目 id 格式非法：${entry.id}`);
      assert.ok(!ids.has(entry.id), `条目 id 重复：${entry.id}`);
      ids.add(entry.id);
      assert.ok(SOURCE_TYPES.has(entry.sourceType), `${entry.id}.sourceType 非法：${entry.sourceType}`);
      assert.ok(REVIEW_STATUSES.has(entry.reviewStatus), `${entry.id}.reviewStatus 非法：${entry.reviewStatus}`);
      for (const field of ['contact', 'owner', 'source', 'permittedUse', 'sampleGeneration']) {
        assert.ok(typeof entry[field] === 'string' && entry[field].trim().length > 0, `${entry.id}.${field} 必须是非空字符串`);
      }
      assert.match(entry.date, /^\d{4}-\d{2}-\d{2}$/, `${entry.id}.date 必须是 YYYY-MM-DD`);
      assert.ok(!Number.isNaN(Date.parse(`${entry.date}T00:00:00Z`)), `${entry.id}.date 不是有效日期`);
      assert.ok(Array.isArray(entry.files) && entry.files.length > 0, `${entry.id}.files 必须是非空数组`);
      for (const rel of entry.files) {
        assert.ok(typeof rel === 'string' && rel.trim().length > 0, `${entry.id}.files 含空路径`);
        repoAbs(rel);
      }
      if (entry.reviewStatus === 'approved') {
        assert.ok(typeof entry.reviewer === 'string' && entry.reviewer.trim().length > 0, `${entry.id} 已批准但 reviewer 为空`);
      } else if (entry.reviewer !== null) {
        assert.ok(typeof entry.reviewer === 'string' && entry.reviewer.trim().length > 0, `${entry.id}.reviewer 只能是 null 或非空字符串`);
      }
      if (entry.sourceType.startsWith('external-') || entry.sourceType === 'approved-blackbox-observation') {
        assert.equal(entry.reviewStatus, 'approved', `${entry.id} 外部研究条目未经批准不得入台账`);
        assert.ok(typeof entry.reviewer === 'string' && entry.reviewer.trim().length > 0, `${entry.id} 外部研究缺少 reviewer`);
      }
    }
  });

  test('台账登记的所有文件都真实存在于本仓库（相对路径、未越界）', () => {
    const data = loadLedger();
    for (const entry of data.entries) {
      for (const rel of entry.files) {
        const abs = repoAbs(rel);
        assert.ok(fs.existsSync(abs), `${entry.id} 登记的文件不存在：${rel}`);
        assert.ok(fs.statSync(abs).isFile(), `${entry.id} 登记的路径不是文件：${rel}`);
      }
    }
  });

  test('W1-12 初始化未登记任何外部研究/黑盒观察条目，policy 计数一致', () => {
    const data = loadLedger();
    const external = data.entries.filter(
      (entry) => entry.sourceType.startsWith('external-') || entry.sourceType === 'approved-blackbox-observation',
    );
    assert.equal(external.length, 0, `初始化时不应有外部研究：${external.map((entry) => entry.id).join(', ')}`);
    assert.equal(data.policy.externalResearchEntries, external.length, 'policy.externalResearchEntries 与条目不一致');
  });

  test('cleanroom 夹具为 2–3 个 JSON，W1-12 产物（含两份测试脚本）全部登记在台账', () => {
    const data = loadLedger();
    const fixtureRels = listCleanroomJsonRels();
    assert.ok(fixtureRels.length >= 2 && fixtureRels.length <= 3, `cleanroom 夹具数量应为 2–3 个，实际 ${fixtureRels.length}`);
    const registered = new Set(data.entries.flatMap((entry) => entry.files));
    const requiredRegistered = [
      LEDGER_REL,
      README_REL,
      'scripts/test-qq-native-cleanroom.mjs',
      JOURNEY_REL,
      ...fixtureRels,
    ];
    for (const rel of requiredRegistered) {
      assert.ok(registered.has(rel), `未在台账登记：${rel}`);
    }
  });

  test('fixtures README 说明目录归属、合成边界（不是实机验收证据）与运行方式', () => {
    const readme = readRepoText(README_REL);
    for (const needle of [
      'codec/',
      'login/',
      'cleanroom/',
      'W1-06',
      'W1-08',
      'W1-12',
      'node scripts/test-qq-native-cleanroom.mjs',
      'node scripts/test-qq-native-journey.mjs',
      '不是实机验收证据',
      '9000',
      'SnowLuma',
      'LLBot',
    ]) {
      assert.ok(readme.includes(needle), `README 缺少必要说明：${needle}`);
    }
  });

  test('台账、README、夹具 JSON、旅程骨架的文本均未命中敏感串（token/凭据/路径/非合成号段）', () => {
    const targets = [LEDGER_REL, README_REL, JOURNEY_REL, ...listCleanroomJsonRels()];
    for (const rel of targets) {
      const findings = scanSensitive(readRepoText(rel));
      if (findings.length > 0) {
        const rules = [...new Set(findings.map((finding) => finding.rule))].join(', ');
        assert.fail(`${rel} 命中敏感规则：${rules}（命中 ${findings.length} 处；原文不在此处回显）`);
      }
    }
  });

  test('合成敏感样例全部被规则识别并脱敏，脱敏后复扫为零且原文秘密不再出现', () => {
    const samples = [
      {
        label: 'JWT',
        rule: 'jwt',
        text: ['eyJ' + 'hbGciOiJIUzI1NiJ9', 'eyJ' + 'zdWIiOiJzeW50aGV0aWMifQ', 'c3ludGhldGlj' + 'X2p3dF9zaWduYXR1cmU'].join('.'),
        secret: 'c3ludGhldGljX2p3dF9zaWduYXR1cmU',
      },
      {
        label: 'Bearer token',
        rule: 'bearer-token',
        text: 'Bearer ' + 'SyntheticBearerTokenValue' + '0123456789',
        secret: 'SyntheticBearerTokenValue0123456789',
      },
      {
        label: 'JSON/表单式凭据赋值',
        rule: 'credential-assignment',
        text: 'access' + '_token=' + 'SyntheticValue' + '12345678',
        secret: 'SyntheticValue12345678',
      },
      {
        label: '带账号密码的 URL',
        rule: 'url-credentials',
        text: 'https://' + 'synthetic-user' + ':' + 'SyntheticPass' + '@example.invalid/path',
        secret: 'SyntheticPass',
      },
      {
        label: '邮箱地址',
        rule: 'email-address',
        text: 'synthetic' + '@' + 'example.invalid',
        secret: 'synthetic@example.invalid',
      },
      {
        label: 'Windows 本机路径',
        rule: 'windows-absolute-path',
        text: 'C:' + '\\Users\\' + 'synthetic-user' + '\\AppData\\Roaming\\state',
        secret: 'synthetic-user',
      },
      {
        label: '类 Unix 用户目录路径',
        rule: 'unix-user-path',
        text: ['', 'home', 'synthetic-user', '.dsh', 'state'].join('/'),
        secret: 'synthetic-user',
      },
      {
        label: '私钥 PEM 块',
        rule: 'private-key-block',
        text: '-----BEGIN ' + 'PRIVATE KEY-----' + 'c3ludGhldGlj' + '-----END ' + 'PRIVATE KEY-----',
        secret: 'c3ludGhldGlj',
      },
      {
        label: 'base64 图片 data URL',
        rule: 'image-data-url',
        text: 'data:image/png;base64,' + 'QUJDREVGR0hJSktMTU5PUA==',
        secret: 'QUJDREVGR0hJSktMTU5PUA==',
      },
      {
        label: '长十六进制串',
        rule: 'long-hex-blob',
        text: 'a1b2c3d4'.repeat(8),
        secret: 'a1b2c3d4a1b2c3d4',
      },
      {
        label: '高熵长 token',
        rule: 'high-entropy-token',
        text: 'Synthetic' + 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4P5q6',
        secret: 'SyntheticA1b2C3d4E5f6G7h8I9j0K1l2M3n4P5q6',
      },
      {
        label: '类似 QQ 号的 9 位数字',
        rule: 'numeric-id',
        text: '12345' + '6789',
        secret: '123456789',
      },
      {
        label: '类似手机号的 11 位数字',
        rule: 'numeric-id',
        text: '138' + '00138000',
        secret: '13800138000',
      },
    ];
    for (const sample of samples) {
      const findings = scanSensitive(sample.text);
      assert.ok(findings.length > 0, `${sample.label} 未被检测到`);
      assert.ok(
        findings.some((finding) => finding.rule === sample.rule),
        `${sample.label} 期望命中 ${sample.rule}，实际 ${findings.map((finding) => finding.rule).join(', ')}`,
      );
      const redacted = redactSensitive(sample.text);
      assert.ok(!redacted.includes(sample.secret), `${sample.label} 脱敏后仍含原件秘密`);
      assert.deepEqual(scanSensitive(redacted), [], `${sample.label} 脱敏后复扫仍有命中：${redacted}`);
    }
    const benign = '这里只讨论 token 与 Cookie 的概念；合成号段 9000；日期 2026-12-20。';
    assert.deepEqual(scanSensitive(benign), [], '无害说明文本不应误报');
    assert.equal(redactSensitive(benign), benign, '无害说明文本不应被改写');
  });

  test('cleanroom 夹具带合成声明/provenance/pendingImplementation（仅 W1-05..W1-10），J01–J03 各一个', () => {
    const steps = [];
    for (const rel of listCleanroomJsonRels()) {
      const raw = readRepoText(rel);
      let fixture;
      try {
        fixture = JSON.parse(raw);
      } catch (error) {
        assert.fail(`${rel} 不是合法 JSON：${error.message}`);
      }
      assert.equal(fixture.schemaVersion, 1, `${rel} schemaVersion`);
      assert.equal(fixture.synthetic, true, `${rel} 必须 self-declare synthetic`);
      assert.match(fixture.fixtureId, /^cleanroom\.j\d{2}\./, `${rel} fixtureId`);
      assert.match(fixture.journeyStep, /^J\d{2}$/, `${rel} journeyStep`);
      steps.push(fixture.journeyStep);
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
      assert.ok(fixture.expected && typeof fixture.expected === 'object', `${rel} 缺少 expected`);
      assert.ok(!THIRD_PARTY_MARKERS.test(raw), `${rel} 出现第三方制品/源码/proto/二进制编码标记`);
    }
    assert.deepEqual([...steps].sort(), ['J01', 'J02', 'J03'], 'cleanroom 夹具应覆盖 J01–J03 各一个');
  });

  test('夹具只含 9000 合成号段、合成昵称与占位对象；失败样例均带 ok:false+code+error+hint；无禁止字段', () => {
    for (const rel of listCleanroomJsonRels()) {
      const fixture = JSON.parse(readRepoText(rel));
      let uinValues = 0;
      let nicknameValues = 0;
      let placeholders = 0;
      const failureExamples = [];
      walkValues(fixture, (key, value) => {
        if (key && BANNED_FIXTURE_KEYS.test(key)) assert.fail(`${rel} 含禁止字段：${key}`);
        if (typeof value === 'string' && /uin$/i.test(key)) {
          if (key === 'maskedUin') {
            assert.match(value, /^9000\*+\d+$/, `${rel}.maskedUin 必须是 9000 开头且带掩码：${value}`);
          } else {
            assert.match(value, /^9000\d+$/, `${rel}.${key} 必须是 9000 开头的合成数字号：${value}`);
            uinValues += 1;
          }
        }
        if (typeof value === 'string' && /nickname$/i.test(key)) {
          assert.ok(value.includes('合成'), `${rel}.${key} 必须含“合成”标识：${value}`);
          nicknameValues += 1;
        }
        if (value && typeof value === 'object' && !Array.isArray(value) && value.placeholder === true) {
          assert.match(String(value.label ?? ''), /^SYNTHETIC_.*_PLACEHOLDER$/, `${rel} placeholder.label 必须为 SYNTHETIC_*_PLACEHOLDER`);
          placeholders += 1;
        }
        if (value && typeof value === 'object' && !Array.isArray(value) && value.ok === false) {
          failureExamples.push(value);
        }
      });
      assert.ok(uinValues > 0, `${rel} 至少应含一个合成 uin`);
      assert.ok(nicknameValues > 0, `${rel} 至少应含一个合成昵称`);
      assert.ok(placeholders > 0, `${rel} 至少应含一个图标/头像/图片/二维码占位对象`);
      assert.ok(failureExamples.length > 0, `${rel} 至少应含一条失败样例`);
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

  console.log('');
  console.log(`# qq-native cleanroom gate: ${passed.length} passed, ${failed.length} failed`);
  if (failed.length > 0) {
    console.error('# FAIL：以上断言未通过；修复后重跑 node scripts/test-qq-native-cleanroom.mjs');
    process.exitCode = 1;
  } else {
    console.log('# PASS：台账字段完整、夹具已脱敏、敏感样例 redaction 规则生效。');
  }
}

if (isMainModule()) main();
