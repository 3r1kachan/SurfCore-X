// Run the real runtime import graph with the SDK unavailable, without starting the bridge.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { register } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dataModule = (source) => `data:text/javascript,${encodeURIComponent(source)}`;

async function checkRuntime() {
  // The async Node loader also runs on the project's minimum Node (22.13).
  // Record even attempted imports caught by production code; initially every attempt fails.
  const state = new Int32Array(new SharedArrayBuffer(2 * Int32Array.BYTES_PER_ELEMENT));
  const sdkStub = dataModule(`
    export class SnowLumaWebSocketClient {
      constructor(options) { this.options = options; this.isFixture = true; }
    }
  `);
  register(dataModule(`
    let state;
    export function initialize(data) { state = data; }
    export function resolve(specifier, context, nextResolve) {
      if (specifier === '@snowluma/sdk' || specifier.startsWith('@snowluma/sdk/')) {
        Atomics.add(state, 0, 1);
        if (Atomics.load(state, 1) === 1) {
          return { url: ${JSON.stringify(sdkStub)}, shortCircuit: true };
        }
        throw Object.assign(new Error('SDK intentionally unavailable'), { code: 'ERR_MODULE_NOT_FOUND' });
      }
      return nextResolve(specifier, context);
    }
  `), { data: state });

  const exitHandlers = new Set(process.listeners('exit'));
  const { createQQBot } = await import('../src/runtime/main.js');
  // main() is never called. Disable the runtime's exit hook so it won't inspect
  // the repository's bridge lock when this isolated child exits.
  for (const handler of process.listeners('exit')) {
    if (!exitHandlers.has(handler)) process.removeListener('exit', handler);
  }
  const { createQQEngine } = await import('../src/qq-runtime/engine.js');
  const { text } = await import('../src/runtime/snowluma-compat.js');
  assert.equal(Atomics.load(state, 0), 0, 'importing the bridge must not resolve the SDK');

  const config = { qq: { backend: 'mock', selfId: 10086 } };
  const engine = createQQEngine({ cfg: config, needEvents: false });
  const bot = await createQQBot({ engine, config });
  try {
    await bot.connect();
    assert.equal(String((await bot.getLoginInfo()).user_id), '10086');
    const value = ' 你好 &amp; &#91;CQ:at,qq=42&#93; ';
    const message = [{ type: 'text', data: { text: value } }];
    assert.deepEqual(text(value), message);
    assert.deepEqual(text(''), [{ type: 'text', data: { text: '' } }]);
    const { message_id } = await bot.sendGroupMessage(42, text(value));
    assert.deepEqual((await bot.getMessage(message_id)).message, message);
  } finally {
    await engine.stop();
    bot.dispose();
  }

  for (const backend of ['external-onebot', 'native']) {
    // Test startup's adapter selection, not external/native connection handling.
    const adapterEngine = { backend, on: () => () => {}, request: async () => ({ user_id: 42 }) };
    const adapter = await createQQBot({ engine: adapterEngine, config: { qq: { backend } } });
    assert.equal((await adapter.getLoginInfo()).user_id, 42);
    adapter.dispose();
  }
  assert.equal(Atomics.load(state, 0), 0, 'non-legacy bot paths must not resolve the SDK');
  console.log('✓ Runtime import, mock round trip, and non-legacy bot selection work without the SDK');

  const legacyConfig = { snowluma: { wsUrl: 'ws://qq-fixture.invalid', accessToken: 'fixture-only' } };
  const legacyEngine = createQQEngine({ cfg: legacyConfig, needEvents: false });
  assert.equal(legacyEngine.backend, 'legacy-snowluma');
  assert.equal(Atomics.load(state, 0), 0, 'legacy HTTP engine construction must not resolve the SDK');
  Atomics.store(state, 1, 1);
  const legacyBot = await createQQBot({ engine: legacyEngine, config: legacyConfig });
  assert.ok(legacyBot.isFixture);
  assert.deepEqual(legacyBot.options, {
    url: legacyConfig.snowluma.wsUrl,
    accessToken: legacyConfig.snowluma.accessToken,
    reconnect: true,
  });
  assert.equal(Atomics.load(state, 0), 1, 'creating the legacy event transport must resolve the SDK');
  console.log('✓ Default legacy backend resolves the SDK only when creating the event client');
}

if (process.argv[2] === '--isolated') {
  await checkRuntime();
} else {
  const fixtureHome = mkdtempSync(path.join(tmpdir(), 'surfcore-sdk-decouple-'));
  try {
    const result = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--isolated'], {
      env: { ...process.env, DSH_HOME: fixtureHome, SURFCORE_DATA_DIR: fixtureHome },
      stdio: 'inherit',
      timeout: 20000,
    });
    if (result.error) throw result.error;
    assert.equal(result.status, 0, `isolated runtime check failed${result.signal ? ` (${result.signal})` : ''}`);
  } finally {
    rmSync(fixtureHome, { recursive: true, force: true });
  }
}
