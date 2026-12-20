// 仪表盘网格吸附纯函数自测：node scripts/test-renderer-grid-snap.mjs
import assert from 'node:assert/strict';
import { GRID, MIN_H, MIN_W, snapRect } from '../desktop/renderer/layout-grid.js';

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`✓ ${name}`);
}

check('常量：GRID=80、最小尺寸 280x140', () => {
  assert.equal(GRID, 80);
  assert.equal(MIN_W, 280);
  assert.equal(MIN_H, 140);
});

check('x/y/w/h 就近吸附到 80 的倍数', () => {
  const r = snapRect({ x: 3, y: 5, w: 300, h: 150 }, 1200);
  assert.deepEqual(r, { x: 0, y: 0, w: 320, h: 160 });
  const r2 = snapRect({ x: 55, y: 120, w: 470, h: 390 }, 1200);
  assert.equal(r2.x, 80);
  assert.equal(r2.y, 160);
  assert.equal(r2.w, 480);
  assert.equal(r2.h, 400);
});

check('最小尺寸向上取网格：w>=320、h>=160', () => {
  const r = snapRect({ x: 0, y: 0, w: 100, h: 30 }, 1200);
  assert.equal(r.w, 320);
  assert.equal(r.h, 160);
});

check('不越出容器右边缘（x 被 clamp 到网格点）', () => {
  const r = snapRect({ x: 1000, y: 0, w: 480, h: 160 }, 1000);
  assert.equal(r.x, 480);
  assert.ok(r.x + r.w <= 1000);
  assert.equal(snapRect({ x: -50, y: -20, w: 320, h: 160 }, 1000).x, 0);
  assert.equal(snapRect({ x: 0, y: -20, w: 320, h: 160 }, 1000).y, 0);
});

check('超宽的 w 被限制在容器内', () => {
  const r = snapRect({ x: 0, y: 0, w: 5000, h: 160 }, 1300);
  assert.equal(r.w, Math.floor(1300 / GRID) * GRID);
  assert.ok(r.w <= 1300);
});

check('容器很窄（280）时允许不落在网格倍数的 280 宽', () => {
  const r = snapRect({ x: 0, y: 0, w: 500, h: 200 }, 280);
  assert.equal(r.w, 280);
  assert.equal(r.x, 0);
});

check('hidden 标记原样保留', () => {
  const r = snapRect({ x: 1, y: 2, w: 300, h: 200, hidden: true }, 1200);
  assert.equal(r.hidden, true);
});

console.log(`test-renderer-grid-snap passed: ${passed} checks`);
