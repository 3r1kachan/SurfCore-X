import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..');
const runtimeDir = path.join(ROOT, 'src', 'runtime');
const mainUrl = pathToFileURL(path.join(runtimeDir, 'main.js')).href;
const helpersUrl = pathToFileURL(path.join(runtimeDir, 'helpers.js')).href;

const main = await import(mainUrl);
const helpers = await import(helpersUrl);
assert.equal(typeof main.main, 'function');
assert.equal(helpers.ROOT, ROOT);
assert.equal(helpers.STATE_DIR, path.join(ROOT, 'state'));
// 插件目录在开发树叫 SurfCore-X、在发布树叫 surfcore：两种布局都要能跑
const pluginDir = fs.readdirSync(path.join(ROOT, 'plugins'), { withFileTypes: true })
  .filter((e) => e.isDirectory())
  .map((e) => e.name)
  .find((n) => fs.existsSync(path.join(ROOT, 'plugins', n, 'lib', 'config', 'migrate.js')));
assert.ok(pluginDir, '找不到任何含 lib/config/migrate.js 的插件目录');
assert.equal(fs.existsSync(path.join(ROOT, 'plugins', pluginDir, 'lib', 'config', 'migrate.js')), true);

console.log('runtime entry import ok');
