/**
 * QQ 拓展：动态与群管理的状态快照。
 *
 * 真正的动作在 MCP 侧（mcp__social__ / mcp__snowluma__），这里不代理调用，
 * 只负责：把「额度 / 上次动作时间 / 今天发了几条」整理成设置页能看懂的一屏，
 * 以及在模型主动发动态后留一条本地记账（供你和它对账用）。
 */
import fs from 'node:fs';
import path from 'node:path';

function dayKeyOf(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createQqExtraFeature({ stateDir, config, log = () => {} }) {
  const file = stateDir ? path.join(stateDir, 'qq-extra.json') : '';

  function readState() {
    if (!file) return {};
    try {
      const raw = fs.readFileSync(file, 'utf8');
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  function writeState(next) {
    if (!file) return;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const tmp = `${file}.tmp-${process.pid}`;
      fs.writeFileSync(tmp, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
      fs.renameSync(tmp, file);
    } catch (error) {
      log('写 qq-extra 状态失败：%s', String(error?.message ?? error));
    }
  }

  function budgetNow() {
    const cfg = config() ?? {};
    const st = readState();
    const today = dayKeyOf();
    const usedToday = st.dayKey === today ? Number(st.postsToday ?? 0) : 0;
    const limit = Number(cfg.dailyPostLimit ?? 1);
    const gapHours = Number(cfg.minGapHours ?? 8);
    const lastPostAt = Number(st.lastPostAt ?? 0);
    const nextAllowedAt = lastPostAt ? lastPostAt + gapHours * 3600_000 : 0;
    return {
      autoPostDynamic: cfg.autoPostDynamic !== false,
      dailyPostLimit: Number.isFinite(limit) ? limit : 1,
      minGapHours: Number.isFinite(gapHours) ? gapHours : 8,
      usedToday,
      remainingToday: Number.isFinite(limit) ? Math.max(0, limit - usedToday) : 0,
      lastPostAt: lastPostAt ? new Date(lastPostAt).toISOString() : null,
      nextAllowedAt: nextAllowedAt ? new Date(nextAllowedAt).toISOString() : null,
      gapOpen: !nextAllowedAt || Date.now() >= nextAllowedAt,
      trackedBy: 'module-log（只在模型主动记账时准；不是平台侧真实计数）',
    };
  }

  /** 模型发完动态后可以调一次，用来对账；不调也不影响功能。 */
  function recordPost(detail = {}) {
    const st = readState();
    const today = dayKeyOf();
    const postsToday = st.dayKey === today ? Number(st.postsToday ?? 0) : 0;
    const next = {
      ...st,
      dayKey: today,
      postsToday: postsToday + 1,
      lastPostAt: Date.now(),
      lastPostText: typeof detail.text === 'string' ? detail.text.slice(0, 200) : st.lastPostText ?? null,
    };
    writeState(next);
    log('记了一条动态：今天第 %s 条', next.postsToday);
    return budgetNow();
  }

  function status() {
    const cfg = config() ?? {};
    return {
      ok: true,
      module: 'qq-extra',
      config: {
        autoPostDynamic: cfg.autoPostDynamic !== false,
        dailyPostLimit: cfg.dailyPostLimit,
        minGapHours: cfg.minGapHours,
        allowGroupAdmin: cfg.allowGroupAdmin !== false,
        adminRequiresOwner: cfg.adminRequiresOwner !== false,
      },
      budget: budgetNow(),
      stateFile: file || null,
      hint: '停用这个模块后，qzone_* 与 qq_* 管理类工具会被工具白名单直接拒绝；额度是提示词里的软约束。',
    };
  }

  return { status, recordPost, budgetNow };
}
