// unit 层：不碰磁盘、不读别的源文件，只调纯函数。
// 跑法：node plugins/surfcore/tests/unit/migrate-and-schema.test.mjs
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN = path.resolve(HERE, '..', '..');

const migrate = await import(pathToFileURL(path.join(PLUGIN, 'lib', 'config', 'migrate.js')).href);
const schema = await import(pathToFileURL(path.join(PLUGIN, 'lib', 'modules', 'schema.js')).href);

const cases = [];
const test = (name, fn) => {
  try {
    fn();
    cases.push({ name, ok: true });
    console.log(`  ✓ ${name}`);
  } catch (error) {
    cases.push({ name, ok: false, error });
    console.log(`  ✗ ${name}\n    ${String(error?.message ?? error)}`);
  }
};

test('u-1 migrateConfig：补 modules/sessions 默认值，版本推到 2', () => {
  const out = migrate.migrateConfig({});
  assert.equal(out.config.schemaVersion, 2);
  assert.deepEqual(out.config.modules, { enabled: {}, config: {} });
  assert.deepEqual(out.applied, ['config.v2-modules-and-shared']);
});

test('u-2 migrateConfig：shared 的字符串写法被转成布尔并留 warning', () => {
  const out = migrate.migrateConfig({ socialV2: { sessions: { shared: 'true' } } });
  assert.equal(out.config.socialV2.sessions.shared, true);
  assert.ok(out.warnings.some((w) => /shared/.test(w)), '应给出 shared 归一化警告');
});

test('u-3 migrateConfig：入参不被就地修改，且幂等', () => {
  const input = { admin: { qq: '1000100001' } };
  const snapshot = JSON.stringify(input);
  const out = migrate.migrateConfig(input);
  assert.equal(JSON.stringify(input), snapshot, '不许就地改调用方的对象');
  assert.deepEqual(migrate.migrateConfig(out.config).applied, []);
});

test('u-4 migrateState：形状守卫（非对象条目丢弃、数组字段纠正）', () => {
  const out = migrate.migrateState({
    sessions: 'oops',
    socialV2: { 'group:1': 'bad', 'group:2': { unread: 'oops', recent: [] } },
  });
  assert.equal(out.state.version, 2);
  assert.deepEqual(out.state.sessions, {}, 'sessions 不是对象时重置为空对象');
  assert.equal(out.state.socialV2['group:1'], undefined, '不是对象的群条目应被丢弃');
  assert.ok(Array.isArray(out.state.socialV2['group:2'].unread), 'unread 应被纠正成数组');
  assert.ok(out.warnings.length >= 2, '每次纠正都要留 warning');
});

test('u-5 schema.validateConfig：字段级错误带 code / error / hint', () => {
  const { fields } = schema.normalizeSchema({
    engine: { type: 'enum', label: '引擎', options: ['edge', 'breeze'], default: 'edge' },
    maxChars: { type: 'integer', label: '上限', min: 1, max: 600, default: 120 },
  });
  const bad = schema.validateConfig(fields, { engine: 'cosy', maxChars: 9999 });
  assert.equal(bad.ok, false);
  assert.equal(bad.code, 'config.invalid');
  for (const e of bad.errors) {
    assert.ok(e.code, '每个字段错误必须有 code');
    assert.ok(e.error, '每个字段错误必须有 error');
    assert.ok(e.hint, '每个字段错误必须有 hint');
  }
});

test('u-6 schema：secret 字段掩码与回填', () => {
  const { fields } = schema.normalizeSchema({ token: { type: 'secret', label: '令牌' } });
  const masked = schema.maskSecrets(fields, { token: 'abcdef' });
  assert.equal(masked.token, '********');
  const restored = schema.restoreSecrets(fields, { token: '********' }, { token: 'abcdef' });
  assert.equal(restored.token, 'abcdef', '掩码值必须还原成旧值，不能写成 ********');
});

const failed = cases.filter((c) => !c.ok);
console.log('');
if (failed.length === 0) {
  console.log(`✓ unit 通过：${cases.length} 条`);
  process.exit(0);
}
console.log(`✗ unit 失败：${failed.length}/${cases.length} 条`);
process.exit(1);
