// W1-02 + W1-03 离线自测：
//   - @snowluma/sdk、@snowluma/mcp 是可选依赖；运行时不顶层 import @snowluma/*
//   - qq.enabled：存量旧配置保旧行为（缺字段＝启用）；只有显式 false 才进禁用闸门
//   - 禁用时 start/request 返回结构化 QQ_RUNTIME_DISABLED + hint，不连任何后端（不碰 SDK/fetch/worker）
//   - 缺 SDK 时给结构化 QQ_RUNTIME_LEGACY_SDK_MISSING + hint，不把模块解析栈抛给 UI
//   - qq.backend:'native' 可解析；native 后端只惰性 import('./native/backend.js')
//   - main()：显式禁用直接返回结构化结果（不启动任何东西）；缺 SDK 同样返回结构化结果
// 全部离线：不访问 QQ/SnowLuma、不读真实 config.json、不写真实 state、不改版本号。
// 运行：node scripts/test-qq-config-gate.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { register } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '..');
const node = process.execPath;

let pass = 0;
const failures = [];

async function check(name, fn) {
  try {
    await fn();
    pass += 1;
    console.log(`  ok   ${name}`);
  } catch (err) {
    failures.push(name);
    console.error(`  FAIL ${name}\n       ${String(err?.stack ?? err).split('\n').slice(0, 8).join('\n       ')}`);
  }
}

const dataModule = (source) => `data:text/javascript,${encodeURIComponent(source)}`;

/* ───────────────────────── A. SDK 缺失（隔离进程 + loader 拦截） ───────────────────────── */

async function sdkIsolated() {
  // 让任何对 @snowluma/sdk 的解析都失败（模拟"没装 SnowLuma SDK"的机器），并记录解析次数。
  const state = new Int32Array(new SharedArrayBuffer(2 * Int32Array.BYTES_PER_ELEMENT));
  register(dataModule(`
    let state;
    export function initialize(data) { state = data; }
    export function resolve(specifier, context, nextResolve) {
      if (specifier === '@snowluma/sdk' || specifier.startsWith('@snowluma/sdk/')) {
        Atomics.add(state, 0, 1);
        throw Object.assign(new Error("Cannot find package '@snowluma/sdk' imported from fixture"), { code: 'ERR_MODULE_NOT_FOUND' });
      }
      return nextResolve(specifier, context);
    }
  `), { data: state });

  const exitHandlers = new Set(process.listeners('exit'));
  const { createQQBot } = await import(pathToFileURL(path.join(repoRoot, 'src/runtime/main.js')).href);
  // 只移除 main.js 模块级新增的 exit 监听（避免结束时去动仓库的 bridge 锁）。
  for (const handler of process.listeners('exit')) {
    if (!exitHandlers.has(handler)) process.removeListener('exit', handler);
  }
  const { createQQEngine } = await import(pathToFileURL(path.join(repoRoot, 'src/qq-runtime/engine.js')).href);
  assert.equal(Atomics.load(state, 0), 0, '导入 runtime/main.js 不得解析 @snowluma/sdk');

  // 1) 显式禁用：legacy + needEvents 也不得碰 SDK / fetch；start/request 都拒绝并带 code+hint。
  let fetchCount = 0;
  let workerSpawned = false;
  const disabledLegacy = createQQEngine({
    cfg: { qq: { enabled: false, backend: 'legacy-snowluma' }, snowluma: { wsUrl: 'ws://127.0.0.1:1', accessToken: 'fixture-token' } },
    needEvents: true,
    fetchImpl: async () => { fetchCount += 1; throw new Error('must not fetch when disabled'); },
    log: () => {},
  });
  assert.equal(disabledLegacy.backend, 'legacy-snowluma');
  assert.equal(disabledLegacy.status().enabled, false);
  await assert.rejects(disabledLegacy.start(), (e) => {
    assert.equal(e?.code, 'QQ_RUNTIME_DISABLED');
    assert.equal(typeof e.hint, 'string'); assert.ok(e.hint.length > 0, 'hint 不得为空');
    assert.equal(typeof (e.error || e.message), 'string'); assert.ok((e.error || e.message).length > 0);
    return true;
  });
  assert.equal(disabledLegacy.status().started, false, '禁用时 start() 后 started 必须仍为 false');
  assert.equal(disabledLegacy.status().lastError?.code, 'QQ_RUNTIME_DISABLED');
  await assert.rejects(disabledLegacy.request('get_login_info', {}, { timeoutMs: 1000 }), (e) => {
    assert.equal(e?.code, 'QQ_RUNTIME_DISABLED');
    assert.equal(typeof e.hint, 'string'); assert.ok(e.hint.length > 0);
    return true;
  });
  const stopped = await disabledLegacy.stop();
  assert.equal(stopped.started, false);
  assert.equal(Atomics.load(state, 0), 0, '禁用时 legacy start() 不得解析 @snowluma/sdk');
  assert.equal(fetchCount, 0, '禁用时不得发起任何 fetch');

  // 2) 显式禁用 + native：必须直接拒绝，不能去 spawn worker / 加载 native 后端。
  const disabledNative = createQQEngine({
    cfg: { qq: { enabled: false, backend: 'native' } },
    log: () => {},
  });
  assert.equal(disabledNative.backend, 'native');
  await assert.rejects(disabledNative.start(), (e) => e?.code === 'QQ_RUNTIME_DISABLED' && Boolean(e.hint));
  const dnStatus = disabledNative.status();
  assert.equal(dnStatus.started, false);
  assert.equal(dnStatus.lastError?.code, 'QQ_RUNTIME_DISABLED');
  assert.equal(dnStatus.pid, undefined, '禁用时不应创建 native worker');
  assert.equal(dnStatus.workerAlive, undefined, '禁用时不应创建 native worker');
  assert.equal(workerSpawned, false);
  for (const [backend, label] of [['legacy-snowluma', 'legacy'], ['native', 'native']]) {
    const eng = createQQEngine({ cfg: { qq: { enabled: false, backend } }, needEvents: true, log: () => {} });
    await assert.rejects(eng.start(), (e) => e?.code === 'QQ_RUNTIME_DISABLED' && e.hint, `${label} 禁用闸门`);
  }
  assert.equal(fetchCount, 0, '禁用路径全程不得 fetch');

  // 3) 启用 + legacy + needEvents：SDK 缺失不崩；start() 仍 resolve（HTTP action 不受影响），
  //    但 lastError 必须是结构化 QQ_RUNTIME_LEGACY_SDK_MISSING + hint，且日志只有一行可读信息。
  const logs = [];
  const legacyEngine = createQQEngine({
    cfg: { qq: { backend: 'legacy-snowluma' }, snowluma: { wsUrl: 'ws://127.0.0.1:1', accessToken: 'fixture-token' } },
    needEvents: true,
    log: (m) => logs.push(String(m)),
  });
  const st = await legacyEngine.start();
  assert.equal(st.started, true, 'legacy start() 不因 SDK 缺失而 reject');
  assert.equal(st.lastError?.code, 'QQ_RUNTIME_LEGACY_SDK_MISSING');
  assert.equal(typeof st.lastError?.hint, 'string'); assert.ok(st.lastError.hint.length > 0);
  assert.ok(st.lastError.error.includes('@snowluma/sdk'));
  assert.ok(logs.some((l) => l.includes('加载 @snowluma/sdk 失败') && !l.includes('    at ')), 'SDK 缺失日志必须是可读提示而不是堆栈');
  await legacyEngine.stop();
  assert.ok(Atomics.load(state, 0) >= 1, '需要事件订阅时才会尝试解析 SDK');

  // 4) createQQBot(legacy) 缺 SDK → 带 code/hint 的结构化错误，栈被压成一行（不把调用栈抛给 UI）。
  const fakeLegacyEngine = { backend: 'legacy-snowluma' };
  await assert.rejects(
    createQQBot({ engine: fakeLegacyEngine, config: { snowluma: { wsUrl: 'ws://127.0.0.1:1', accessToken: 'fixture-token' } }, log: () => {} }),
    (e) => {
      assert.equal(e?.code, 'QQ_RUNTIME_LEGACY_SDK_MISSING');
      assert.equal(typeof e.hint, 'string'); assert.ok(e.hint.length > 0, 'hint 不得为空');
      assert.ok(String(e.error || e.message).includes('@snowluma/sdk'));
      assert.ok(!/\n\s+at\s/.test(String(e.stack || '')), '结构化错误不得携带模块解析堆栈');
      return true;
    },
  );

  // 5) 非 legacy（mock）刻意不触 SDK。
  const resolvesBefore = Atomics.load(state, 0);
  const mockEngine = { backend: 'mock', on: () => () => {}, request: async () => ({ user_id: 1 }) };
  const adapter = await createQQBot({ engine: mockEngine, config: { qq: { backend: 'mock' } } });
  adapter.dispose?.();
  assert.equal(Atomics.load(state, 0), resolvesBefore, '非 legacy 路径不得解析 @snowluma/sdk');

  console.log('✓ SDK 缺失：结构化 QQ_RUNTIME_LEGACY_SDK_MISSING、legacy 不崩、禁用路径不碰 SDK/fetch/worker');
}

/* ───────────────────────── B. main() 集成（临时副本，不碰真实配置/状态） ───────────────────────── */

function makeTempApp() {
  const tempRoot = fs.mkdtempSync(path.join(repoRoot, '.tmp-qq-config-gate-'));
  fs.cpSync(path.join(repoRoot, 'src'), path.join(tempRoot, 'src'), { recursive: true });
  fs.cpSync(path.join(repoRoot, 'plugins', 'SurfCore-X', 'lib'), path.join(tempRoot, 'plugins', 'SurfCore-X', 'lib'), { recursive: true });
  return tempRoot;
}

function runNode(args, cwd, env) {
  const started = Date.now();
  const r = spawnSync(node, args, { cwd, env, encoding: 'utf8', timeout: 30000, maxBuffer: 8 * 1024 * 1024 });
  return { ...r, elapsedMs: Date.now() - started };
}

function gateResult(stdout, stderr) {
  const lines = String(stdout || '').split(/\r?\n/);
  const line = [...lines].reverse().find((l) => l.startsWith('GATE_RESULT='));
  assert.ok(line, `缺少 GATE_RESULT 行；stdout 尾部：\n${String(stdout || '').slice(-800)}\nstderr 尾部：\n${String(stderr || '').slice(-400)}`);
  return JSON.parse(line.slice('GATE_RESULT='.length));
}

async function integrationChecks() {
  const temps = [];
  const homes = [];
  const baseEnv = () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-gate-home-'));
    homes.push(home);
    return { ...process.env, DSH_HOME: home, SURFCORE_DATA_DIR: home };
  };
  try {
    // ── main() + qq.enabled:false → 直接返回结构化结果；没有任何连接/定时器/锁/控制台 ──
    await check('main() 显式 qq.enabled:false：返回 QQ_RUNTIME_DISABLED + hint，只写一条日志就退出', () => {
      const tmp = makeTempApp(); temps.push(tmp);
      fs.writeFileSync(path.join(tmp, 'config.json'), JSON.stringify({ qq: { enabled: false } }), 'utf8');
      fs.writeFileSync(path.join(tmp, '_gate_driver.mjs'), [
        "const { main } = await import('./src/runtime/main.js');",
        'const result = await main();',
        "process.stdout.write('GATE_RESULT=' + JSON.stringify(result) + '\\n');",
      ].join('\n'), 'utf8');
      const r = runNode([path.join(tmp, '_gate_driver.mjs')], tmp, baseEnv());
      assert.equal(r.error, undefined);
      assert.equal(r.status, 0, `main() 禁用路径应干净退出；stderr: ${String(r.stderr || '').slice(-300)}`);
      const out = String(r.stdout || '');
      const err = String(r.stderr || '');
      assert.ok(out.includes('[QQ 闸门] QQ_RUNTIME_DISABLED'), `日志里应有可读的禁用原因；实际：${out.slice(-400)}`);
      assert.ok(!out.includes('桥接已启动'), '禁用时不得走到桥接启动完成的日志');
      assert.ok(!/已连接|连接断开/.test(out), '禁用时不得出现任何连接日志');
      assert.ok(r.elapsedMs < 20000, `禁用时启动应立刻返回，不应等待连接/超时（实际 ${r.elapsedMs}ms）`);
      const result = gateResult(out, err);
      assert.equal(result.ok, false);
      assert.equal(result.code, 'QQ_RUNTIME_DISABLED');
      assert.equal(typeof result.hint, 'string'); assert.ok(result.hint.length > 0);
      assert.equal(typeof result.error, 'string'); assert.ok(result.error.length > 0);
      // 禁用时在 main 里的其他副作用（状态/锁/控制台）不应发生：只允许 log() 写出的 bridge.log。
      const stateDir = path.join(tmp, 'state');
      const entries = fs.existsSync(stateDir) ? fs.readdirSync(stateDir) : [];
      assert.deepEqual(entries, ['bridge.log'], `禁用时不应写 state（除 bridge.log 外）：${entries.join(', ')}`);
    });

    // ── main() + 默认 legacy 但 SDK 缺失 → 结构化 QQ_RUNTIME_LEGACY_SDK_MISSING（不是模块堆栈）──
    await check('main() 缺 @snowluma/sdk：返回结构化 QQ_RUNTIME_LEGACY_SDK_MISSING，日志无堆栈', () => {
      const tmp = makeTempApp(); temps.push(tmp);
      fs.writeFileSync(path.join(tmp, 'config.json'), JSON.stringify({ qq: { backend: 'legacy-snowluma' } }), 'utf8');
      fs.writeFileSync(path.join(tmp, '_sdk_block_hook.mjs'), [
        'export async function resolve(specifier, context, nextResolve) {',
        "  if (specifier === '@snowluma/sdk' || specifier.startsWith('@snowluma/sdk/')) {",
        '    throw Object.assign(new Error("Cannot find package \'@snowluma/sdk\' imported from fixture"), { code: \'ERR_MODULE_NOT_FOUND\' });',
        '  }',
        '  return nextResolve(specifier, context);',
        '}',
      ].join('\n'), 'utf8');
      fs.writeFileSync(path.join(tmp, '_gate_sdk_driver.mjs'), [
        "import { register } from 'node:module';",
        "register(new URL('./_sdk_block_hook.mjs', import.meta.url).href);",
        "const { main } = await import('./src/runtime/main.js');",
        'const result = await main();',
        "process.stdout.write('GATE_RESULT=' + JSON.stringify(result) + '\\n');",
      ].join('\n'), 'utf8');
      const r = runNode([path.join(tmp, '_gate_sdk_driver.mjs')], tmp, baseEnv());
      assert.equal(r.error, undefined);
      assert.equal(r.status, 0, `缺 SDK 时 main() 不应崩溃退出；stderr: ${String(r.stderr || '').slice(-400)}`);
      const out = String(r.stdout || '');
      const err = String(r.stderr || '');
      assert.ok(out.includes('[QQ 闸门] QQ_RUNTIME_LEGACY_SDK_MISSING'), `日志应给出结构化 code；实际：${out.slice(-500)}`);
      assert.ok(!/^\s+at\s/m.test(out + err), '缺 SDK 时不得把模块解析堆栈打到输出/UI');
      const result = gateResult(out, err);
      assert.equal(result.ok, false);
      assert.equal(result.code, 'QQ_RUNTIME_LEGACY_SDK_MISSING');
      assert.equal(typeof result.hint, 'string'); assert.ok(result.hint.length > 0);
      assert.ok(String(result.error || '').includes('@snowluma/sdk'));
      const stateDir = path.join(tmp, 'state');
      const entries = fs.existsSync(stateDir) ? fs.readdirSync(stateDir) : [];
      assert.deepEqual(entries, ['bridge.log'], `缺 SDK 时应在启动副作用前返回（只允许 bridge.log）：${entries.join(', ')}`);
    });
  } finally {
    for (const d of temps) { try { fs.rmSync(d, { recursive: true, force: true }); } catch {} }
    for (const d of homes) { try { fs.rmSync(d, { recursive: true, force: true }); } catch {} }
  }
}

/* ───────────────────────── C. 主测试（当前进程） ───────────────────────── */

async function main() {
  console.log('== A. package.json：SDK 可选、无硬 postinstall ==');
  const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'));
  await check('@snowluma/sdk、@snowluma/mcp 不在 dependencies', () => {
    assert.equal(pkg.dependencies?.['@snowluma/sdk'], undefined);
    assert.equal(pkg.dependencies?.['@snowluma/mcp'], undefined);
  });
  await check('两者仍在 optionalDependencies 且版本不变（^1.14.20）', () => {
    assert.equal(pkg.optionalDependencies?.['@snowluma/sdk'], '^1.14.20');
    assert.equal(pkg.optionalDependencies?.['@snowluma/mcp'], '^1.14.20');
  });
  await check('没有硬 postinstall 去 patch-snowluma-sdk', () => {
    assert.ok(!String(pkg.scripts?.postinstall ?? '').includes('patch-snowluma-sdk'));
    assert.equal(pkg.scripts?.postinstall, undefined);
  });
  await check('version 仍是 3.0.0（未 bump）', () => assert.equal(pkg.version, '3.0.0'));

  console.log('== B. 静态：运行时不顶层 import @snowluma/* ==');
  const mainSrc = fs.readFileSync(path.join(repoRoot, 'src/runtime/main.js'), 'utf8');
  const engineSrc = fs.readFileSync(path.join(repoRoot, 'src/qq-runtime/engine.js'), 'utf8');
  const connSrc = fs.readFileSync(path.join(repoRoot, 'src/snowluma-conn.js'), 'utf8');
  const helpersSrc = fs.readFileSync(path.join(repoRoot, 'src/runtime/helpers.js'), 'utf8');
  await check('main.js 顶部不再静态 import snowluma-conn，改为按需 import()', () => {
    assert.ok(!/^import[^\n]*from\s+['"][^'"]*snowluma-conn\.js['"]/m.test(mainSrc));
    assert.ok(mainSrc.includes("await import('../snowluma-conn.js')"));
  });
  await check('main/helpers/snowluma-conn/engine 都没有顶层 @snowluma/* import', () => {
    for (const [name, src] of [['main.js', mainSrc], ['helpers.js', helpersSrc], ['snowluma-conn.js', connSrc], ['engine.js', engineSrc]]) {
      const hit = src.split(/\r?\n/).find((line) => /^\s*import\s/.test(line) && /@snowluma\//.test(line));
      assert.equal(hit, undefined, `${name} 顶层 import 不得出现 @snowluma/*：${hit}`);
    }
    assert.ok(!connSrc.includes('@snowluma/'), 'snowluma-conn.js 不再静态依赖 @snowluma/*');
  });
  await check('engine.js 动态加载 @snowluma/sdk 与 native/backend.js', () => {
    assert.ok(engineSrc.includes("await import('@snowluma/sdk')"));
    assert.ok(engineSrc.includes("await import('./native/backend.js')"));
  });

  console.log('== C. helpers：默认值 / 存量旧配置保行为 / 显式 false ==');
  const H = await import(pathToFileURL(path.join(repoRoot, 'src/runtime/helpers.js')).href);
  const realReadFileSync = fs.readFileSync;
  const configPath = path.join(H.ROOT, 'config.json');
  const loadFixture = (fixture) => {
    fs.readFileSync = function patched(target, ...args) {
      if (String(target) === configPath) return JSON.stringify(fixture);
      return realReadFileSync.call(fs, target, ...args);
    };
    try { return JSON.parse(JSON.stringify(H.loadConfig())); } finally { fs.readFileSync = realReadFileSync; }
  };

  await check('缺 qq 字段的旧 config：默认 backend=legacy-snowluma、enabled 视为 true', () => {
    const cfg = loadFixture({ ownerQQ: 12345 });
    assert.equal(cfg.qq.backend, 'legacy-snowluma');
    assert.equal(cfg.qq.enabled, true);
    assert.equal(H.isQQEnabled(cfg), true);
  });
  await check('旧 qq 配置（无 enabled、有 legacy 字段）：字段原样保留 + enabled 视为 true', () => {
    const fixture = { qq: { backend: 'legacy-snowluma', selfId: 10001, allowUsers: [1, 2], custom: 'keep-me' } };
    const cfg = loadFixture(fixture);
    assert.equal(cfg.qq.enabled, true);
    assert.equal(cfg.qq.selfId, 10001);
    assert.deepEqual(cfg.qq.allowUsers, [1, 2]);
    assert.equal(cfg.qq.custom, 'keep-me');
    assert.equal(H.isQQEnabled(cfg), true);
  });
  await check('只有 backend:native（缺 enabled）不算禁用', () => {
    const cfg = loadFixture({ qq: { backend: 'native' } });
    assert.equal(cfg.qq.enabled, true);
    assert.equal(H.isQQEnabled(cfg), true);
  });
  await check('显式 qq.enabled:false 被保留并被 isQQEnabled 识别为禁用', () => {
    const cfg = loadFixture({ qq: { enabled: false } });
    assert.equal(cfg.qq.enabled, false);
    assert.equal(cfg.qq.backend, 'legacy-snowluma');
    assert.equal(H.isQQEnabled(cfg), false);
  });
  await check('非对象 qq 段（null/字符串/数组）不炸、按缺省启用处理', () => {
    for (const weird of [null, 'oops', [1, 2], 42]) {
      const cfg = loadFixture({ qq: weird });
      assert.equal(cfg.qq.enabled, true);
      assert.equal(cfg.qq.backend, 'legacy-snowluma');
    }
  });
  await check('isQQEnabled 只认严格 false（"false"/0/undefined/非对象都不误关）', () => {
    assert.equal(H.isQQEnabled(null), true);
    assert.equal(H.isQQEnabled({}), true);
    assert.equal(H.isQQEnabled({ qq: {} }), true);
    assert.equal(H.isQQEnabled({ qq: { enabled: true } }), true);
    assert.equal(H.isQQEnabled({ qq: { enabled: 0 } }), true);
    assert.equal(H.isQQEnabled({ qq: { enabled: 'false' } }), true);
    assert.equal(H.isQQEnabled({ qq: { enabled: false } }), false);
  });
  await check('qqDisabledResult：ok:false + code QQ_RUNTIME_DISABLED + error/hint 非空', () => {
    const r = H.qqDisabledResult({ backend: 'legacy-snowluma', action: 'start' });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'QQ_RUNTIME_DISABLED');
    assert.equal(typeof r.error, 'string'); assert.ok(r.error.length > 0);
    assert.equal(typeof r.hint, 'string'); assert.ok(r.hint.length > 0);
    assert.equal(r.backend, 'legacy-snowluma');
    assert.equal(r.action, 'start');
  });
  await check('qqLegacySdkMissingResult：code QQ_RUNTIME_LEGACY_SDK_MISSING + hint 非空', () => {
    const r = H.qqLegacySdkMissingResult();
    assert.equal(r.ok, false);
    assert.equal(r.code, 'QQ_RUNTIME_LEGACY_SDK_MISSING');
    assert.ok(String(r.error).includes('@snowluma/sdk'));
    assert.ok(r.hint.length > 0);
  });

  console.log('== D. engine：禁用闸门 / 默认解析 / native 解析 ==');
  const E = await import(pathToFileURL(path.join(repoRoot, 'src/qq-runtime/engine.js')).href);
  await check('resolveQQBackend：缺省仍 legacy-snowluma；native 原样识别', () => {
    assert.equal(E.resolveQQBackend({}), 'legacy-snowluma');
    assert.equal(E.resolveQQBackend({ qq: {} }), 'legacy-snowluma');
    assert.equal(E.resolveQQBackend({ qq: { backend: '' } }), 'legacy-snowluma');
    assert.equal(E.resolveQQBackend({ qq: { backend: 'legacy-snowluma' } }), 'legacy-snowluma');
    assert.equal(E.resolveQQBackend({ qq: { backend: 'native' } }), 'native');
    assert.equal(E.resolveQQBackend({ qq: { backend: ' Native ' } }), 'native');
  });
  await check('engine(legacy, enabled:false)：start/request 拒绝 QQ_RUNTIME_DISABLED + hint，不 fetch、不启动', async () => {
    let fetchCount = 0;
    const eng = E.createQQEngine({
      cfg: { qq: { enabled: false, backend: 'legacy-snowluma' }, snowluma: { wsUrl: 'ws://127.0.0.1:1', accessToken: 'fixture-token' } },
      needEvents: true,
      fetchImpl: async () => { fetchCount += 1; throw new Error('must not fetch'); },
      log: () => {},
    });
    assert.equal(eng.backend, 'legacy-snowluma');
    assert.equal(eng.status().enabled, false);
    await assert.rejects(eng.start(), (e) => e?.code === 'QQ_RUNTIME_DISABLED' && typeof e.hint === 'string' && e.hint.length > 0);
    assert.equal(eng.status().started, false);
    assert.equal(eng.status().connected, false);
    assert.equal(eng.status().lastError?.code, 'QQ_RUNTIME_DISABLED');
    await assert.rejects(eng.request('send_private_msg', { user_id: 1, message: [] }), (e) => e?.code === 'QQ_RUNTIME_DISABLED' && Boolean(e.hint));
    const stopped = await eng.stop();
    assert.equal(stopped.started, false);
    assert.equal(fetchCount, 0);
  });
  await check('engine(enabled 缺省)：旧配置仍按 legacy-snowluma 启用，不因迁移被误关', () => {
    const eng = E.createQQEngine({ cfg: { qq: { backend: 'legacy-snowluma' } }, needEvents: false, log: () => {} });
    assert.equal(eng.backend, 'legacy-snowluma');
    assert.equal(eng.status().enabled, true);
  });
  await check("createBackendFromSpec('native')：惰性加载 native 后端并实例化（缺失时给结构化错误）", async () => {
    const nativePath = path.join(repoRoot, 'src/qq-runtime/native/backend.js');
    const exists = fs.existsSync(nativePath);
    const r = await E.createBackendFromSpec('native', {});
    if (!exists) {
      assert.equal(r.ok, false);
      assert.equal(r.code, 'QQ_RUNTIME_NATIVE_BACKEND_MISSING');
      assert.ok(r.hint.length > 0);
      return;
    }
    assert.equal(r.ok, true, `createBackendFromSpec('native') 失败：${r.code} ${r.error}`);
    assert.equal(r.data?.kind, 'native');
    assert.equal(r.data?.constructor?.name, 'NativeQQBackend');
    assert.equal(typeof r.data?.dispose, 'function');
    await r.data.dispose();
  });
  const nativeReady = fs.existsSync(path.join(repoRoot, 'src/qq-runtime/native/backend.js'));
  if (nativeReady) {
    await check('engine(backend:native)：start → get_status 如实离线（connected:false）→ stop', async () => {
      const eng = E.createQQEngine({ cfg: { qq: { enabled: true, backend: 'native' } }, log: () => {} });
      assert.equal(eng.backend, 'native');
      try {
        const st = await eng.start();
        assert.equal(st.backend, 'native');
        assert.equal(st.started, true);
        const status = await eng.request('get_status', {}, { timeoutMs: 5000 });
        assert.equal(status.connected, false, '未登录的 native 后端不得显示已连接');
        assert.equal(status.online, false);
      } finally {
        await eng.stop();
      }
      assert.equal(eng.status().started, false);
    });
  }
  await check('engine(native, enabled:false)：直接 QQ_RUNTIME_DISABLED，不创建 core/worker', async () => {
    const eng = E.createQQEngine({ cfg: { qq: { enabled: false, backend: 'native' } }, log: () => {} });
    assert.equal(eng.backend, 'native');
    await assert.rejects(eng.start(), (e) => e?.code === 'QQ_RUNTIME_DISABLED' && Boolean(e.hint));
    const st = eng.status();
    assert.equal(st.started, false);
    assert.equal(st.lastError?.code, 'QQ_RUNTIME_DISABLED');
    assert.equal(st.pid, undefined);
  });

  console.log('== E. main() 集成（临时副本） ==');
  await integrationChecks();

  console.log(`\n===== QQ 配置闸门 / SDK 可选化自测结果：${pass} 通过 / ${failures.length} 失败 =====`);
  if (failures.length) {
    for (const f of failures) console.error(`  - ${f}`);
    process.exitCode = 1;
    return;
  }
  console.log('全部通过（离线：未访问真实 QQ / SnowLuma；未改真实 config.json / state / 版本号）。');
}

if (process.argv[2] === '--sdk-isolated') {
  await sdkIsolated();
} else {
  await main();
}
