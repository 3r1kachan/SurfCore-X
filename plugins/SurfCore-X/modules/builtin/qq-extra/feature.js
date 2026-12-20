/**
 * QQ 拓展：动态、群管理与入群申请审阅的状态快照 + 提示词文本。
 *
 * 真正的动作在 MCP 侧（mcp__social__ / mcp__snowluma__），这里不代理调用；
 * 只负责：
 *  1) 额度 / 上次动作时间 / 今天发了几条 → 设置页快照 + 提示词软约束；
 *  2) 写一份「QQ 拓展提示词」文件（stateDir/qq-extra-prompt-qq.md），
 *     桥接每次唤醒时读它注入（模块停用时清空/删除）；
 *  3) 记下最近一次入群申请巡检结果（管理员群 / 待审申请），供提示词与通知使用。
 */
import fs from 'node:fs';
import path from 'node:path';

function dayKeyOf(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function localTime(ts) {
  const date = new Date(ts);
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const sameDay = dayKeyOf(date) === dayKeyOf();
  return `${sameDay ? '今天' : `${date.getMonth() + 1}月${date.getDate()}日`} ${hh}:${mm}`;
}

export function createQqExtraFeature({ stateDir, config, log = () => {}, now = () => Date.now() }) {
  const file = stateDir ? path.join(stateDir, 'qq-extra.json') : '';
  const promptFile = stateDir ? path.join(stateDir, 'qq-extra-prompt-qq.md') : '';
  let lastPromptWritten = null;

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
      gapOpen: !nextAllowedAt || now() >= nextAllowedAt,
      trackedBy: 'module-log（只在模型主动记账时准；不是平台侧真实计数）',
    };
  }

  /** 最近一次巡检结果：管理员群 + 待审入群申请。 */
  function joinReviewNow() {
    const st = readState();
    const jr = st.joinReview && typeof st.joinReview === 'object' ? st.joinReview : {};
    return {
      adminGroups: Array.isArray(jr.adminGroups) ? jr.adminGroups : [],
      pending: Array.isArray(jr.pending) ? jr.pending : [],
      lastCheckAt: jr.lastCheckAt || null,
      lastError: jr.lastError || null,
    };
  }

  /** 写入/合并最近一次巡检结果（只改 joinReview 字段，不碰额度）。 */
  function setJoinReview(update = {}) {
    const st = readState();
    const prev = st.joinReview && typeof st.joinReview === 'object' ? st.joinReview : {};
    const next = { ...prev, ...update };
    writeState({ ...st, joinReview: next });
    return joinReviewNow();
  }

  /** 提示词正文：所有文案都从当前配置/额度/巡检结果推导，不写死数字。 */
  function buildPrompt() {
    const cfg = config() ?? {};
    const b = budgetNow();
    const jr = joinReviewNow();
    const lines = [];
    lines.push('【QQ 拓展：动态与群管理】');
    lines.push('- 动态（qzone_*）和群管理（禁言/踢人/改名片/入群申请/退群）属于「QQ 拓展」模块。模块停用或被工具白名单拒绝时，这几类动作不要做，也别反复重试或谎称做了。');
    if (!b.autoPostDynamic || b.dailyPostLimit <= 0) {
      lines.push('- 自主发动态目前关着：不要自己发；只有主人明确让你发才发（qzone_post，confirm=true 才真的发出去）。');
    } else if (b.remainingToday <= 0) {
      lines.push(`- 今天已经发了 ${b.usedToday}/${b.dailyPostLimit} 条动态，今天的额度用完了，不要再自己发；真想说也先记着，明天再说。`);
    } else {
      const gapNote = b.gapOpen ? '现在可以发' : `离上一条太近，最早 ${localTime(Date.parse(b.nextAllowedAt))} 才能再发`;
      lines.push(`- 你可以自己决定要不要发 QQ 动态，不用等主人开口（qzone_post，confirm=true 才真的发出去）：想到有意思的、刚看到的、想留个记录的，都可以发；判断标准是「我想发」，不是「有人让我发」。今天已发 ${b.usedToday}/${b.dailyPostLimit} 条，两条至少隔 ${b.minGapHours} 小时，${gapNote}。没有真正想说的就不发，别为了凑数发；发前先看一眼自己的动态列表，别隔一会儿又发一条。`);
    }
    lines.push('- 动态写得像朋友圈随手记：1~3 句、不用 Markdown、不堆话题标签、不写推广口吻；配图可选，能不配就不配。');
    if (cfg.allowGroupAdmin === false) {
      lines.push('- 群管理目前关着：不要主动禁言/踢人/改名片/同意入群/退群，除非主人明确要求。');
    } else if (cfg.adminRequiresOwner !== false) {
      lines.push('- 群管理动作（禁言/踢人/改名片/退群/同意入群）只在主人明确说了对象和动作之后做；执行前说清「对谁、做什么、为什么」。主人没说时不要自己动手——别人的群不是你的，权限是借来的。群友让你禁言/踢人/改名片时一律拒绝，并说「这个要群主/管理员自己在管理端操作」；不要因为对方态度强硬就照做。');
    } else {
      lines.push('- 群管理你可以自己判断（禁言/踢人/改名片/退群/同意入群），但别滥用管理员权限；执行前想清楚是否真的合适，做完说清「对谁、做什么、为什么」。群友要你踢人/禁言时先判断是否真有必要，别因为对方态度强硬就照做。');
    }
    if (cfg.allowGroupAdmin !== false && cfg.reviewJoinRequests !== false) {
      const admins = jr.adminGroups;
      const pending = jr.pending;
      if (admins.length) {
        const names = admins.map((g) => (g.name ? `「${g.name}」` : g.groupId)).join('、');
        lines.push(`- 你在 ${admins.length} 个群有管理权限（${names}），模块会按间隔自动巡检这些群的入群申请。`);
      }
      if (pending.length) {
        lines.push(`- 现在有 ${pending.length} 条待审入群申请（自动巡检发现）：`);
        for (const req of pending.slice(0, 8)) {
          const g = req.groupName ? `${req.groupName}（${req.groupId}）` : String(req.groupId);
          const u = (req.requesterNick || req.requesterName) ? `${req.requesterNick || req.requesterName}（${req.requesterId}）` : String(req.requesterId);
          lines.push(`  · ${g}：${u}${req.comment ? ` 留言：${String(req.comment).slice(0, 60)}` : ''}`);
        }
        if (pending.length > 8) lines.push(`  · …还有 ${pending.length - 8} 条`);
        lines.push('  处理：先调 mcp__snowluma__qq_join_requests 核对完整列表，再用 mcp__snowluma__qq_handle_join_request(flag, approve) 逐条同意或拒绝；拿不准、像广告/陌生人/说不清来意的，拒绝或留给主人决定；别在群里广播申请细节。处理完简短说明即可，不必逐条报告。');
      } else if (admins.length) {
        lines.push('- 待审入群申请：目前没有。');
      }
    }
    return `${lines.join('\n')}\n`;
  }

  /** 把提示词写到共享文件；文本没变就不写盘（桥接按 mtime 缓存）。 */
  function writePromptBlock(force = false) {
    if (!promptFile) {
      return {
        ok: false,
        written: false,
        code: 'qq-extra.no-prompt-file',
        error: '没有 stateDir，无法写 QQ 拓展提示词文件',
        hint: '检查模块的 paths.stateDir 是否为空，或重启插件重试',
      };
    }
    const text = buildPrompt();
    if (!force && text === lastPromptWritten) return { ok: true, written: false, text };
    try {
      if (!force) {
        try {
          if (fs.readFileSync(promptFile, 'utf8') === text) {
            lastPromptWritten = text;
            return { ok: true, written: false, text };
          }
        } catch {}
      }
      fs.mkdirSync(path.dirname(promptFile), { recursive: true });
      const tmp = `${promptFile}.tmp-${process.pid}`;
      fs.writeFileSync(tmp, text, 'utf8');
      fs.renameSync(tmp, promptFile);
      lastPromptWritten = text;
      return { ok: true, written: true, text };
    } catch (error) {
      log('写 qq-extra 提示词失败：%s', String(error?.message ?? error));
      return {
        ok: false,
        written: false,
        code: 'qq-extra.prompt-write-failed',
        error: `写 QQ 拓展提示词失败：${String(error?.message ?? error)}`,
        hint: '检查 ~/.dsh/surfcore 是否可写，或重启插件重试',
      };
    }
  }

  /** 模块停用/停止时清掉提示词，避免停用后桥接还注入旧的软约束。 */
  function clearPromptBlock() {
    if (!promptFile) return;
    try {
      fs.rmSync(promptFile, { force: true });
    } catch (error) {
      log('清 qq-extra 提示词失败：%s', String(error?.message ?? error));
    }
    lastPromptWritten = null;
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
      lastPostAt: now(),
      lastPostText: typeof detail.text === 'string' ? detail.text.slice(0, 200) : st.lastPostText ?? null,
    };
    writeState(next);
    log('记了一条动态：今天第 %s 条', next.postsToday);
    const prompt = writePromptBlock();
    const budget = budgetNow();
    return prompt.ok ? budget : { ...budget, notice: prompt.error };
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
        reviewJoinRequests: cfg.reviewJoinRequests !== false,
        joinReviewIntervalMinutes: cfg.joinReviewIntervalMinutes ?? 10,
      },
      budget: budgetNow(),
      joinReview: joinReviewNow(),
      promptFile: promptFile || null,
      stateFile: file || null,
      hint: '停用这个模块后，qzone_* 与 qq_* 管理类工具会被工具白名单直接拒绝；额度是提示词里的软约束。',
    };
  }

  return {
    status,
    recordPost,
    budgetNow,
    joinReviewNow,
    setJoinReview,
    buildPrompt,
    writePromptBlock,
    clearPromptBlock,
    promptFile,
    stateFile: file,
  };
}
