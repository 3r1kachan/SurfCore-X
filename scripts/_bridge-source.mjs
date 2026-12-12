// 桥接源码扫描的统一入口：bridge.js（入口）+ runtime/*.js + bridge/*.js
// 阶段 3.5 起桥接被拆成三层，任何「源码里必须有某段代码」的断言都要扫这三层。
import fs from 'node:fs';
import path from 'node:path';

export function bridgePieces(root = process.cwd()) {
  const base = path.join(root, 'src');
  const out = [];
  for (const rel of ['bridge.js', 'runtime/main.js', 'runtime/helpers.js']) {
    const abs = path.join(base, rel.split('/').join(path.sep));
    if (fs.existsSync(abs)) out.push(abs);
  }
  for (const dir of ['runtime', 'bridge']) {
    const abs = path.join(base, dir);
    if (!fs.existsSync(abs)) continue;
    for (const name of fs.readdirSync(abs)) {
      if (!name.endsWith('.js')) continue;
      const p = path.join(abs, name);
      if (!out.includes(p)) out.push(p);
    }
  }
  return out;
}

export function bridgeSource(root = process.cwd()) {
  return bridgePieces(root).map((p) => fs.readFileSync(p, 'utf8')).join('\n');
}

export default bridgeSource;
