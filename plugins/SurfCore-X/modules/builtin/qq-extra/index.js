/**
 * QQ 拓展模块（内置）：动态 + 群管理 + 资料/好友。
 *
 * 这一层不实现 QQ 协议，也不代理消息：真正的工具在 MCP 侧
 * （`mcp__social__qzone_*` / `mcp__social__qq_*` / `mcp__snowluma__qq_*`）。
 * 模块负责的是「归属与开关」——停用它，工具白名单会把这一组全拒掉；
 * 以及：
 *  - 把「QQ 拓展提示词」（动态自我判断 / 群管理原则 / 待审入群申请）写成
 *    stateDir/qq-extra-prompt-qq.md，桥接每次唤醒读它注入；
 *  - 检测到机器人在某些群有管理权限后，按间隔自动巡检入群申请，
 *    发现待审申请就静默提醒主人私聊会话去处理。
 */
import { json, wrap } from '../../../lib/modules/http.js';
import { createQqExtraFeature } from './feature.js';

const REVIEW_MIN_INTERVAL_MS = 60_000;
const DEFAULT_REVIEW_MINUTES = 10;
const MAX_GROUPS_PER_SCAN = 40;
const ONEBOT_TIMEOUT_MS = 15_000;
const SELF_ID_TTL_MS = 5 * 60_000;

function snowlumaConfig(ctx) {
  try {
    return ctx.core?.qq?.config?.()?.config?.snowluma ?? {};
  } catch {
    return {};
  }
}

async function onebot(ctx, action, params = {}) {
  const sl = snowlumaConfig(ctx);
  const base = String(sl.httpUrl ?? 'http://127.0.0.1:3000').replace(/\/+$/, '');
  const token = String(sl.accessToken ?? '');
  const res = await fetch(`${base}/${action}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(params),
    signal: AbortSignal.timeout(ONEBOT_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`OneBot ${action} HTTP ${res.status}`);
  const body = await res.json().catch(() => null);
  if (!body || body.status !== 'ok' || Number(body.retcode ?? 0) !== 0) {
    throw new Error(`OneBot ${action} 失败：${body?.message ?? body?.wording ?? '未知错误'}`);
  }
  return body.data;
}

export async function setup(ctx) {
  const feature = createQqExtraFeature({
    stateDir: ctx.paths?.stateDir ?? '',
    config: () => ctx.config.get(),
    log: (...args) => ctx.log(...args),
  });

  let scanRunning = false;
  let lastScanAt = 0;
  let selfIdCache = { at: 0, id: '' };
  let lastNotifiedFingerprint = '';

  async function selfId() {
    if (selfIdCache.id && Date.now() - selfIdCache.at < SELF_ID_TTL_MS) return selfIdCache.id;
    const info = await onebot(ctx, 'get_login_info');
    const id = String(info?.user_id ?? '');
    selfIdCache = { at: Date.now(), id };
    return id;
  }

  async function notifyPending(pending) {
    const ownerQQ = String(ctx.core?.qq?.config?.()?.config?.ownerQQ ?? '').trim();
    if (!ownerQQ) return { ok: false, skipped: 'no-owner' };
    const summary = pending
      .slice(0, 6)
      .map((r) => `${r.groupName || r.groupId}：${r.requesterNick || r.requesterId}${r.message ? `（留言：${String(r.message).slice(0, 40)}）` : ''}`)
      .join('；');
    const message = `QQ 拓展巡检：检测到 ${pending.length} 条待审入群申请（${summary}）。请调用 mcp__snowluma__qq_join_requests 核对完整列表，再用 mcp__snowluma__qq_handle_join_request 逐条同意或拒绝；拿不准的拒绝或留给主人决定。处理完简短说明即可。`;
    try {
      const r = await ctx.core?.qq?.call?.('/api/console/notify-ai', {
        method: 'POST',
        body: { key: `private:${ownerQQ}`, message },
        timeoutMs: 8000,
      });
      if (!r?.ok) {
        ctx.log('QQ 拓展：提醒主人巡检失败（%s）', r?.error ?? `HTTP ${r?.status ?? '?'}`);
        return { ok: false };
      }
      return { ok: true };
    } catch (error) {
      ctx.log('QQ 拓展：提醒主人巡检异常：%s', String(error?.message ?? error));
      return { ok: false };
    }
  }

  async function reviewOnce({ force = false } = {}) {
    const cfg = ctx.config.get() ?? {};
    if (cfg.allowGroupAdmin === false || cfg.reviewJoinRequests === false) {
      feature.setJoinReview({ adminGroups: [], pending: [], lastCheckAt: new Date().toISOString(), lastError: null });
      feature.writePromptBlock();
      return { ok: true, skipped: 'disabled' };
    }
    const minutesRaw = Number(cfg.joinReviewIntervalMinutes ?? DEFAULT_REVIEW_MINUTES);
    const minutes = Number.isFinite(minutesRaw) && minutesRaw >= 1 ? minutesRaw : DEFAULT_REVIEW_MINUTES;
    const intervalMs = Math.max(REVIEW_MIN_INTERVAL_MS, minutes * 60_000);
    const nowMs = Date.now();
    if (scanRunning) return { ok: true, skipped: 'busy' };
    if (!force && lastScanAt && nowMs - lastScanAt < intervalMs) return { ok: true, skipped: 'interval' };
    scanRunning = true;
    lastScanAt = nowMs;
    try {
      const me = await selfId();
      const groupsRaw = await onebot(ctx, 'get_group_list');
      const groups = (Array.isArray(groupsRaw) ? groupsRaw : (groupsRaw?.data ?? [])).slice(0, MAX_GROUPS_PER_SCAN);
      const adminGroups = [];
      for (const g of groups) {
        try {
          const info = await onebot(ctx, 'get_group_member_info', {
            group_id: Number(g.group_id),
            user_id: Number(me),
            no_cache: true,
          });
          const role = String(info?.role ?? 'member');
          if (role === 'owner' || role === 'admin') {
            adminGroups.push({ groupId: String(g.group_id), name: String(g.group_name ?? ''), role });
          }
        } catch {
          // 单个群查不到角色就跳过，不影响其它群
        }
      }
      const adminIds = new Set(adminGroups.map((g) => g.groupId));
      let pending = [];
      if (adminIds.size) {
        const raw = await onebot(ctx, 'get_group_system_msg');
        const rows = Array.isArray(raw) ? raw : (raw?.data ?? []);
        pending = rows
          .filter((g) => g && g.checked !== true && adminIds.has(String(g.group_id)))
          .map((g) => ({
            groupId: String(g.group_id),
            groupName: String(g.group_name ?? ''),
            requesterId: String(g.requester_uin ?? ''),
            requesterNick: String(g.requester_nick ?? ''),
            message: String(g.message ?? ''),
            flag: String(g.flag ?? ''),
          }));
      }
      feature.setJoinReview({
        adminGroups,
        pending,
        lastCheckAt: new Date().toISOString(),
        lastError: null,
      });
      feature.writePromptBlock();

      const fingerprint = pending.map((r) => r.flag || `${r.groupId}:${r.requesterId}`).sort().join('|');
      if (pending.length && fingerprint !== lastNotifiedFingerprint) {
        const notification = await notifyPending(pending);
        if (notification.ok) lastNotifiedFingerprint = fingerprint;
      } else if (!pending.length) {
        lastNotifiedFingerprint = '';
      }
      ctx.log('QQ 拓展巡检：管理群 %s 个，待审申请 %s 条', adminGroups.length, pending.length);
      return { ok: true, adminGroups: adminGroups.length, pending: pending.length };
    } catch (error) {
      const message = String(error?.message ?? error);
      feature.setJoinReview({ lastCheckAt: new Date().toISOString(), lastError: message });
      feature.writePromptBlock();
      ctx.log('QQ 拓展巡检入群申请失败：%s', message);
      return { ok: false, error: message };
    } finally {
      scanRunning = false;
    }
  }

  // 内核原来的处理路径已经不存在这一组接口；routeTop 只为本模块自己服务。
  ctx.routeTop('ANY', '/qq-extra', (req, res, url) => {
    const action = url.pathname.replace(/^\/qq-extra\/?/, '');
    if (action === '' || action === 'status') {
      json(res, 200, feature.status());
      return;
    }
    if (action === 'post-log' && req.method === 'POST') {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      json(res, 200, { ok: true, budget: feature.recordPost({ text: body.text }) });
      return;
    }
    if (action === 'join-review') {
      json(res, 200, { ok: true, joinReview: feature.joinReviewNow() });
      return;
    }
    if (action === 'review-now' && req.method === 'POST') {
      void reviewOnce({ force: true }).then((result) => {
        if (!res.writableEnded) json(res, 200, { ok: true, result, joinReview: feature.joinReviewNow() });
      }).catch((error) => {
        if (!res.writableEnded) {
          json(res, 500, {
            ok: false,
            code: 'qq-extra.review-failed',
            error: String(error?.message ?? error),
            hint: '看插件日志里的「QQ 拓展巡检入群申请失败」；多半是 snowluma HTTP 没起来或令牌不对',
          });
        }
      });
      return;
    }
    if (action === 'prompt') {
      json(res, 200, { ok: true, text: feature.buildPrompt(), file: feature.promptFile });
      return;
    }
    json(res, 404, {
      ok: false,
      code: 'qq-extra.route-missing',
      error: `没有这个接口：/${action || '(空)'}`,
      hint: '可用：GET /qq-extra/status、POST /qq-extra/post-log、GET /qq-extra/join-review、POST /qq-extra/review-now、GET /qq-extra/prompt',
    });
  });

  ctx.route('GET', '/tools', wrap(async (req, res) => {
    const list = (ctx.manifest?.tools ?? []).map((t) => ({ name: t.name, ownerOnly: t.ownerOnly === true }));
    json(res, 200, { ok: true, module: 'qq-extra', count: list.length, tools: list });
  }));

  // 每分钟检查一次是否到了巡检间隔；真正发起 OneBot 查询按 joinReviewIntervalMinutes 节流。
  ctx.every(60_000, () => { void reviewOnce(); });

  // 主页面分区：只读快照（配置开关数量 + 今日发动态额度 + 入群申请巡检结果），不触发网络请求。
  try {
    ctx.dashboard?.register({
      id: 'overview',
      title: 'QQ 扩展',
      order: 20,
      icon: 'puzzle',
      kind: 'status',
      collect: async () => {
        const cfg = ctx.config.get() ?? {};
        const snapshot = feature.status();
        const b = snapshot?.budget ?? {};
        const jr = snapshot?.joinReview ?? {};
        return {
          enabled: true,
          running: true,
          configKeys: Object.keys(cfg).length,
          switches: {
            autoPostDynamic: cfg.autoPostDynamic !== false,
            allowGroupAdmin: cfg.allowGroupAdmin !== false,
            reviewJoinRequests: cfg.reviewJoinRequests !== false,
          },
          posts: {
            usedToday: Number(b.usedToday ?? 0),
            dailyPostLimit: b.dailyPostLimit ?? null,
            remainingToday: b.remainingToday ?? null,
            lastPostAt: b.lastPostAt ?? null,
          },
          joinReview: {
            adminGroups: Array.isArray(jr.adminGroups) ? jr.adminGroups.length : 0,
            pending: Array.isArray(jr.pending) ? jr.pending.length : 0,
            lastCheckAt: jr.lastCheckAt ?? null,
            lastError: jr.lastError ?? null,
          },
        };
      },
    });
  } catch (error) {
    ctx.log('QQ 拓展：注册主页面分区失败：%s', String(error?.message ?? error));
  }

  ctx.qqExtra = { reviewOnce, feature };
}

export async function start(ctx) {
  const cfg = ctx.config.get() ?? {};
  ctx.log(
    'QQ 拓展已启动：自主发动态=%s（每天 %s 条 / 间隔 %s 小时）群管理=%s（需主人要求=%s / 自动巡检=%s，每 %s 分钟）',
    cfg.autoPostDynamic === false ? '关' : '开',
    cfg.dailyPostLimit ?? 1,
    cfg.minGapHours ?? 8,
    cfg.allowGroupAdmin === false ? '关' : '开',
    cfg.adminRequiresOwner === false ? '否' : '是',
    cfg.reviewJoinRequests === false ? '关' : '开',
    cfg.joinReviewIntervalMinutes ?? 10,
  );
  const written = ctx.qqExtra?.feature?.writePromptBlock(true);
  if (written && written.ok === false) ctx.log('QQ 拓展：%s（%s）', written.error, written.hint);
  void ctx.qqExtra?.reviewOnce?.({ force: true });
}

export async function onConfigChange(ctx) {
  const written = ctx.qqExtra?.feature?.writePromptBlock(true);
  if (written && written.ok === false) ctx.log('QQ 拓展：%s（%s）', written.error, written.hint);
  void ctx.qqExtra?.reviewOnce?.({ force: true });
}

export async function stop(ctx) {
  // 模块停用时清掉提示词，避免停用后桥接还在注入旧的软约束。
  ctx.qqExtra?.feature?.clearPromptBlock?.();
}
