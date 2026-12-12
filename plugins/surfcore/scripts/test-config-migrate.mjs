// test-config-migrate.mjs —— 阶段 7：配置与状态迁移
//
// 三层：
//   7.1 纯函数（migrateConfig / migrateState）—— 只做加法、可重入、形状守卫；
//   7.2 集成（真 store.js 的 readUnified）—— 旧文件读一次就被补上 schemaVersion，且值不丢；
//   7.3 反向——已迁移过的文件再读不产生第二次写盘（幂等）。
//
// 跑法：node plugins/SurfCore-X/scripts/test-config-migrate.mjs

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..');
// 插件目录在仓库里叫 SurfCore-X，在发布树里叫 surfcore（发布版按 121 处相对引用保留原名）。
const PLUGIN_DIR = fs.existsSync(path.join(ROOT, 'plugins', 'SurfCore-X'))
  ? path.join('plugins', 'SurfCore-X')
  : path.join('plugins', 'surfcore');

const failures = [];
function check(code, ok, detail = '', hint = '') {
  if (!ok) failures.push({ code, detail, hint });
}

const MIGRATE_URL = pathToFileURL(path.join(ROOT, PLUGIN_DIR, 'lib', 'config', 'migrate.js')).href;
const { migrateConfig, migrateState, CONFIG_SCHEMA_VERSION, STATE_SCHEMA_VERSION } = await import(MIGRATE_URL);

// ── 7.1 纯函数：config ──────────────────────────────────────────────────────
const legacyConfig = {
  admin: { qq: '1000100001', mid: '1000100011' },
  socialV2: { voice: { engine: 'edge', maxChars: 130 }, sessions: { shared: 'true' } },
  dsh: { baseUrl: 'http://127.0.0.1:50338' },
  allow: { groups: ['1000100006'], private: [] },
};
const c1 = migrateConfig(legacyConfig);
check('config.not-versioned', c1.to === CONFIG_SCHEMA_VERSION && c1.config.schemaVersion === CONFIG_SCHEMA_VERSION, `to=${c1.to}`, `迁移后必须写到 schemaVersion=${CONFIG_SCHEMA_VERSION}`);
check('config.no-steps', c1.applied.length === 1, `applied=${c1.applied.join(',')}`, 'v1→v2 只该有一步');
check('config.modules-missing', c1.config.modules && typeof c1.config.modules.enabled === 'object' && typeof c1.config.modules.config === 'object', 'modules 段没补出来', '旧配置没有 modules，迁移必须补 {enabled,config}');
check('config.lost-data', c1.config.admin?.qq === '1000100001' && c1.config.socialV2?.voice?.maxChars === 130 && c1.config.dsh?.baseUrl === 'http://127.0.0.1:50338', '原有字段被改掉了', '迁移只许做加法，不许动用户的值');
check('config.shared-not-boolean', c1.config.socialV2.sessions.shared === true, `shared=${JSON.stringify(c1.config.socialV2.sessions.shared)}`, '字符串 "true" 必须规范成布尔 true');
check('config.no-warning', c1.warnings.some((w) => w.includes('shared')), `warnings=${c1.warnings.join('|')}`, '把字符串改成布尔要留一条 warning');
check('config.input-mutated', legacyConfig.schemaVersion === undefined, '入参被就地改了', 'migrateConfig 必须拷贝后再改');

const c2 = migrateConfig(c1.config);
check('config.not-idempotent', c2.applied.length === 0, `第二次 applied=${c2.applied.join(',')}`, '再跑一次不该再有动作');

// ── 7.1 纯函数：state ──────────────────────────────────────────────────────
const legacyState = {
  sessions: { 'group:1000100006': 'sess-1' },
  sessionPolicies: { 'group:1000100006': '["reserved2","qq-chat-v2",null]' },
  socialV2: {
    'group:1000100006': { wakeTimes: [1, 2], unread: [], recent: [] },
    'group:1000100007': { wakeTimes: 'oops', unread: null },
    'group:1000100008': 'not-an-object',
  },
  keepMe: { a: 1 },
};
const s1 = migrateState(legacyState);
check('state.not-versioned', s1.state.version === STATE_SCHEMA_VERSION, `version=${s1.state.version}`, `迁移后必须写 version=${STATE_SCHEMA_VERSION}`);
check('state.kept-unknown', s1.state.keepMe?.a === 1 && s1.state.sessions['group:1000100006'] === 'sess-1', '既有数据被删了', '迁移不许删未知字段');
check('state.array-fixed', Array.isArray(s1.state.socialV2['group:1000100007'].wakeTimes) && Array.isArray(s1.state.socialV2['group:1000100007'].unread), '数组形状没被修正', 'wakeTimes/unread/recent 不是数组要重置成 []（下游到处 push/filter）');
check('state.garbage-dropped', !('group:1000100008' in s1.state.socialV2), '非对象条目没被丢弃', 'socialV2 里的非对象条目会让下游 TypeError');
check('state.warned', s1.warnings.length >= 2, `warnings=${s1.warnings.length}`, '修正形状要留 warning');
const s2 = migrateState(s1.state);
check('state.not-idempotent', s2.applied.length === 0, `第二次 applied=${s2.applied.join(',')}`, '再跑一次不该再有动作');

// ── 7.2 集成：真 store.readUnified 会补版本号并回写 ────────────────────────
const TMP_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-migrate-'));
process.env.DSH_HOME = TMP_HOME;
const stateDir = path.join(TMP_HOME, 'surfcore');
fs.mkdirSync(stateDir, { recursive: true });
const unifiedFile = path.join(stateDir, 'config.json');
fs.writeFileSync(unifiedFile, JSON.stringify(legacyConfig, null, 2), 'utf8');

const store = await import(pathToFileURL(path.join(ROOT, PLUGIN_DIR, 'lib', 'store.js')).href);
const read = store.readUnified();
check('store.merged-missing-modules', read.config.modules && typeof read.config.modules.enabled === 'object', 'readUnified 的合并结果没有 modules', '迁移结果要参与 deepMerge');
const onDisk = JSON.parse(fs.readFileSync(unifiedFile, 'utf8'));
check('store.not-backported', onDisk.schemaVersion === CONFIG_SCHEMA_VERSION, `磁盘 schemaVersion=${onDisk.schemaVersion}`, '读过一次旧配置后磁盘文件必须被补上 schemaVersion');
check('store.disk-lost-value', onDisk.admin?.qq === '1000100001', '磁盘上的 admin.qq 丢了', '回写必须是迁移结果，不能是 DEFAULT 合并结果（那会把用户值覆盖成默认）');
function countConfigBackups() {
  // BACKUP_DIR = <DSH_HOME>/surfcore/backups（见 lib/paths.js:17）
  for (const dir of [path.join(stateDir, 'backups'), path.join(stateDir, 'backup')]) {
    try {
      // 备份文件名是 `<label>-<stamp>.json`，这里的 label 是 pre-migrate
      if (fs.existsSync(dir)) return fs.readdirSync(dir).filter((f) => f.endsWith('.json')).length;
    } catch { /* 目录读不到就当没有 */ }
  }
  return 0;
}
const backups = countConfigBackups();
check('store.no-backup', backups > 0, `找到 config 备份 ${backups} 个`, '回写前必须备份，用户才能退回');

// ── 7.3 幂等：再读一次不产生新备份 ─────────────────────────────────────────
const before = backups;
store.readUnified();
const after = countConfigBackups();
check('store.rewrote-again', after === before, `备份从 ${before} 变 ${after}`, '已迁移的文件不该每次读取都备份回写');

try { fs.rmSync(TMP_HOME, { recursive: true, force: true }); } catch { /* 清不掉不影响结论 */ }

// ── 7.3 schema 驱动的「全部参数」表单 ─────────────────────────────────────
const partsDir = path.join(ROOT, PLUGIN_DIR, 'lib', 'client', 'parts');
const partFiles = fs.readdirSync(partsDir).filter((f) => f.endsWith('.js')).sort();
const readPart = (name) => {
  const hit = partFiles.find((f) => f === name) ?? partFiles.find((f) => f.startsWith(name));
  return hit ? fs.readFileSync(path.join(partsDir, hit), 'utf8') : '';
};
// schema 段在发布树里可能被重新切片合并（文件名不再叫 02c-*），所以按内容找而不是按文件名。
const schemaPart = partFiles
  .map((f) => fs.readFileSync(path.join(partsDir, f), 'utf8'))
  .find((text) => text.includes('const CONFIG_FIELD_SCHEMA = {')) ?? '';
const schedulePart = readPart('04-ui-schedule');
const alignPart = readPart('14-ui-align');
const clientBundle = fs.readFileSync(path.join(ROOT, PLUGIN_DIR, 'lib', 'client.js'), 'utf8');
const schemaEntries = (schemaPart.match(/^\s{2}"[A-Za-z][\w.]*":\s*\{/gm) ?? []).length;
check('schema.part-missing', schemaPart.includes('const CONFIG_FIELD_SCHEMA = {'), '02c-config-schema.js 里没有 CONFIG_FIELD_SCHEMA', '「全部参数」的字段表要被搬进独立分片');
check('schema.too-few-entries', schemaEntries >= 30, `只登记了 ${schemaEntries} 个字段`, '至少覆盖 dsh/admin/allow/socialV2/limits/modules 这些常用段');
check('schema.not-used', /configFieldSchema\(pathStr\)/.test(schedulePart) && /f\.hint \|\|/.test(alignPart), 'flattenFields/渲染没查 schema', '说明表单还在按值猜；把 flattenFields 改成先查 configFieldSchema');
check('schema.not-bundled', clientBundle.includes('const CONFIG_FIELD_SCHEMA = {'), 'client.js 里没有 schema 段', '改完 parts 要跑 `node scripts/build-client.mjs` 重新拼接');

if (!failures.length) {
  console.log('✅ 配置/状态迁移通过（config v1→v2、state v1→v2、幂等、备份、回写不丢值、表单 schema）');
  process.exit(0);
}
for (const f of failures) {
  console.error(`❌ ${f.code}${f.detail ? ` —— ${f.detail}` : ''}`);
  if (f.hint) console.error(`   hint: ${f.hint}`);
}
console.error(`\n失败 ${failures.length} 项`);
process.exit(1);
