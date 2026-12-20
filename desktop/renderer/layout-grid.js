// 仪表盘布局网格吸附纯函数（renderer 与 node 自测共用；不依赖 DOM/React）。
// 保留旧布局的 80px 默认步长；背景网格使用同一个运行时步长。
export const GRID = 80;
export const MIN_W = 280;
export const MIN_H = 140;
export const GRID_MIN = 24;
export const GRID_MAX = 240;
export const INSET_MIN = 1;
export const INSET_MAX = 300;
export const DEFAULT_INSET = 10;

/**
 * 把卡片矩形吸附到最近的网格：
 * - x / y / w / h 都取最近的步长倍数（默认 80px）；
 * - w / h 至少向上取到一个不低于最小尺寸的格点；容器比最小宽度窄时，宽度退回容器宽；
 * - 吸附后仍不越出容器右边缘，y 不为负；hidden 标记原样保留。
 */
export function snapRect(rec, containerW, step = GRID) {
  const src = rec && typeof rec === 'object' ? rec : {};
  const rawW = Math.max(1, Number(containerW) || MIN_W);
  const grid = Number.isInteger(step) && step >= GRID_MIN && step <= GRID_MAX ? step : GRID;
  const num = (v, fallback) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
  const x = num(src.x, 0);
  const y = num(src.y, 0);
  const w = num(src.w, MIN_W);
  const h = num(src.h, 260);

  const minGridW = Math.ceil(MIN_W / grid) * grid;
  const minGridH = Math.ceil(MIN_H / grid) * grid;
  const gridMaxW = Math.floor(rawW / grid) * grid;
  const maxW = gridMaxW >= minGridW ? gridMaxW : rawW;

  let snappedW = Math.max(minGridW, Math.round(w / grid) * grid);
  snappedW = Math.min(snappedW, maxW);
  const snappedH = Math.max(minGridH, Math.round(h / grid) * grid);

  const maxX = Math.max(0, Math.floor((rawW - snappedW) / grid) * grid);
  let snappedX = Math.round(x / grid) * grid;
  snappedX = Math.max(0, Math.min(snappedX, maxX));
  const snappedY = Math.max(0, Math.round(y / grid) * grid);

  return {
    x: snappedX,
    y: snappedY,
    w: snappedW,
    h: snappedH,
    ...(src.hidden === true ? { hidden: true } : {}),
  };
}

export function insetPixels(step, percent) {
  return step * percent / 100;
}

/** The inner card is inset on every snapped edge. Cap only where content would
 * become too small; saved rectangles and pointer deltas stay in outer space. */
export function insetRect(rect, step, percent) {
  const inset = insetPixels(step, percent);
  const dx = Math.min(inset, Math.min(Math.max(0, rect.w - 240) / 2 + Math.max(0, 240 - rect.w) / 20, rect.w / 4));
  const dy = Math.min(inset, Math.max(0, rect.h - 116) / 2);
  return { x: rect.x + dx, y: rect.y + dy, w: rect.w - 2 * dx, h: rect.h - 2 * dy };
}
