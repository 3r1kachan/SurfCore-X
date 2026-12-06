// wake-gate.js — 便宜的「这句话要不要接」预判器
//
// 思路移植自 dsh-qq-bridge 的 gate agent（lib/index.cjs 的 gateAgentFor / gateDecide）：
// 一条群消息先交给一个「低思考等级 + 只输出 YES/NO」的廉价回合判断，
// 判 NO 就直接不唤醒主会话，省掉一整轮人格回合的费用与延迟。
//
// 与上游的三处刻意差异：
//   1. 上游判定器吃默认权限（danger-full-access）—— 这里强制要求「无工具 preset」，
//      拿不到 preset 就整体不启用（见 assertJudgePreset）。
//   2. 上游每条消息都新建会话、判完 rmSync 会话目录 —— 这里用 TTL 缓存 + 预筛 + 限流，
//      只有真正需要的消息才走模型。
//   3. 失败一律 fail-open（返回接）：判定器的错误必须朝「更像人」的方向收敛，
//      否则会出现「她突然不理我」。
//
// 本模块不 import 任何 bridge 内部状态，全部依赖通过参数注入，方便单测。

/** 默认参数。任意一项都可以被 cfg.social.gate 覆盖。 */
// 判定只输出一个词，不需要深想；DeepSeek provider 只有 low/high/max 三档，
// 默认钉在最低档（'off' 虽然 provider 支持，但 surfcore 侧未开放）。
export const GATE_EFFORTS = Object.freeze(['off', 'low', 'high', 'max']);
export const GATE_DEFAULTS = {
  enabled: false,          // 默认关闭：先看 shadow 日志，确认没问题再真正拦截
  mode: 'shadow',          // shadow = 只判定不拦截（写日志）；enforce = 判 NO 时跳过唤醒
  scope: 'plain',          // plain = 只复核没点名的普通消息；all = 群里每一条消息都由判定器决定要不要唤醒
  minChars: 2,             // 去掉引用/表情后少于这个字数直接跳过（"。" "哦" 之类）
  ttlMs: 60 * 1000,        // 同一 (会话, 文本) 的判定缓存时间
  maxEntries: 512,         // 缓存上限
  maxPerMinute: 30,        // 每分钟最多判定多少次，超了直接 fail-open
  timeoutMs: 25 * 1000,    // 单次判定等待上限
  historyChars: 800,       // 塞给判定器的群聊近况长度
  textChars: 400,          // 最新消息截断长度
  bypassOnMention: true,   // 被 @ / 叫名字 → 不判定，直接接
  preset: '',
  effort: 'off',           // 判定会话的思考强度：二分类不需要想；实测 off 1.6 秒出 YES，low 要十几秒
  allowDefaultPreset: false // 未配 preset 时是否允许退回默认会话（默认不允许）
};

const QUESTION_RE = /[?？]/;
const STICKER_ONLY_RE = /^\s*(?:\[[^\]]{1,12}\]|[\p{Emoji_Presentation}\p{Extended_Pictographic}\s])+$/u;

/** 把任意配置收敛成可用参数。 */
export function normalizeGateConfig(raw = {}) {
  const cfg = { ...GATE_DEFAULTS };
  if (!raw || typeof raw !== 'object') return cfg;
  if (typeof raw.enabled === 'boolean') cfg.enabled = raw.enabled;
  if (raw.mode === 'shadow' || raw.mode === 'enforce') cfg.mode = raw.mode;
  if (raw.scope === 'plain' || raw.scope === 'all') cfg.scope = raw.scope;
  for (const k of ['minChars', 'ttlMs', 'maxEntries', 'maxPerMinute', 'timeoutMs', 'historyChars', 'textChars']) {
    const v = Number(raw[k]);
    if (Number.isFinite(v) && v >= 0) cfg[k] = v;
  }
  if (typeof raw.bypassOnMention === 'boolean') cfg.bypassOnMention = raw.bypassOnMention;
  if (typeof raw.preset === 'string') cfg.preset = raw.preset.trim();
  if (typeof raw.effort === 'string') {
    const e = raw.effort.trim().toLowerCase();
    if (GATE_EFFORTS.includes(e)) cfg.effort = e;
  }
  if (typeof raw.allowDefaultPreset === 'boolean') cfg.allowDefaultPreset = raw.allowDefaultPreset;
  return cfg;
}

/**
 * 判定会话必须有「无工具」preset 才允许起。
 * 返回 { ok, reason }。拿不到就整体停用判定器，绝不退化成有工具的会话。
 */
export function assertJudgePreset(cfg, availablePresetIds = []) {
  if (cfg.allowDefaultPreset) return { ok: true, reason: 'allowDefaultPreset' };
  if (!cfg.preset) return { ok: false, reason: '未配置 social.gate.preset（判定会话必须挂无工具 preset）' };
  if (Array.isArray(availablePresetIds) && availablePresetIds.length > 0 && !availablePresetIds.includes(cfg.preset)) {
    return { ok: false, reason: `preset "${cfg.preset}" 不在 DSH 可用清单中（${availablePresetIds.join(', ')}）` };
  }
  return { ok: true, reason: 'ok' };
}

/** 轻量文本统计：去空白后按「字」算，不按字节。 */
export function meaningfulChars(text) {
  return String(text ?? '').replace(/\s+/g, '').length;
}

/**
 * 预筛：不花钱先排掉明显不值得判定的消息。
 * 返回 null 表示「需要判定」，否则返回 { decision, reason }。
 */
export function prefilter({ text, mentioned = false, replyToMe = false, cfg }) {
  const raw = String(text ?? '');
  const chars = meaningfulChars(raw);
  if (cfg.bypassOnMention && (mentioned || replyToMe)) {
    return { decision: 'yes', source: 'prefilter', reason: 'mention' };
  }
  if (chars < cfg.minChars) {
    return { decision: 'skip', source: 'prefilter', reason: 'too-short' };
  }
  if (chars <= 12 && STICKER_ONLY_RE.test(raw)) {
    return { decision: 'skip', source: 'prefilter', reason: 'sticker-only' };
  }
  if (QUESTION_RE.test(raw) || /[为什么怎么啥咋哪谁多少几]/.test(raw)) {
    // 问句默认接，但仍然值得让判定器看一眼「是不是在问别人」——
    // 这里不直接 yes，保持判定即可。
  }
  return null;
}

/** 稳定的缓存键：会话 + 文本指纹（不存原文，避免内存里堆聊天记录）。 */
export function cacheKey(key, text) {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 500);
  let h = 0;
  for (let i = 0; i < t.length; i += 1) {
    h = (h * 31 + t.charCodeAt(i)) | 0;
  }
  return `${key}::${(h >>> 0).toString(36)}::${t.length}`;
}

/** 解析判定器的回答：只认 YES/NO，其它一律当「没判出来」。 */
export function parseGateAnswer(answer) {
  const text = String(answer ?? '').trim();
  if (!text) return null;
  // 先看开头，避免「不是别人之间的对话」这类长句里同时出现 YES/NO 造成误判。
  // 注意：中文分支**不能**加 \b —— \b 是 ASCII 词边界，汉字之间匹配不上。
  const head = text.slice(0, 12);
  if (/^(yes|y)\b/i.test(head) || /^(接|要|是|回)/.test(head)) return 'yes';
  if (/^(no|n)\b/i.test(head) || /^(不接|不要|不回|别接|否)/.test(head)) return 'no';
  if (/\bYES\b/i.test(text)) return 'yes';
  if (/\bNO\b/i.test(text)) return 'no';
  return null;
}

/** 组装判定器的输入。与上游一致：群聊近况 + 最新消息（带发送者），默认 YES。 */
export function buildGatePrompt({ history = '', senderName = '', senderId = '', text = '', mentioned = false, replyToMe = false, cfg }) {
  const recent = String(history ?? '').slice(-Math.max(0, cfg.historyChars));
  const latest = String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, Math.max(0, cfg.textChars));
  const who = senderName + (senderId ? `（QQ ${senderId}）` : '');
  const parts = [];
  if (recent) parts.push(`【群聊近况】\n${recent}`);
  parts.push(`【最新消息】\n${who}：${latest || '[图片/文件]'}`);
  if (mentioned || replyToMe) parts.push('【注意】这条消息在 @ 她或引用她的发言——除非明显是在误触/复读，否则应判 YES。');
  parts.push('判断她要不要接这句话。默认 YES；只有明显是别人之间的私聊、广告、纯复读刷屏、纯表情、跟她完全无关时才 NO。只输出 YES 或 NO，不要解释，不要调用任何工具。');
  return parts.join('\n\n');
}

/**
 * 判定器本体。judge 是注入的异步函数：({prompt, timeoutMs}) => Promise<string>。
 * 所有失败路径都返回接（fail-open），并带上 source 便于日志归因。
 */
export function createWakeGate({ cfg: rawCfg, judge, logger = () => {}, now = () => Date.now() } = {}) {
  const cfg = normalizeGateConfig(rawCfg);
  const cache = new Map(); // key -> { decision, at }
  const minuteWindow = { start: 0, count: 0 };
  const stats = { judged: 0, cached: 0, prefilted: 0, skipped: 0, failOpen: 0, limited: 0, yes: 0, no: 0 };

  function cacheGet(k) {
    const hit = cache.get(k);
    if (!hit) return null;
    if (now() - hit.at > cfg.ttlMs) {
      cache.delete(k);
      return null;
    }
    return hit;
  }

  function cacheSet(k, decision) {
    cache.set(k, { decision, at: now() });
    if (cache.size > cfg.maxEntries) {
      // 丢最旧的一批，避免常驻内存无限涨
      const drop = cache.size - cfg.maxEntries;
      let i = 0;
      for (const key of cache.keys()) {
        cache.delete(key);
        i += 1;
        if (i >= drop) break;
      }
    }
  }

  function underLimit() {
    const t = now();
    if (t - minuteWindow.start >= 60 * 1000) {
      minuteWindow.start = t;
      minuteWindow.count = 0;
    }
    if (minuteWindow.count >= cfg.maxPerMinute) return false;
    minuteWindow.count += 1;
    return true;
  }

  /**
   * @returns {Promise<{decision:'yes'|'no'|'skip', source:string, reason?:string, elapsedMs:number}>}
   */
  async function decide({ key, text, history = '', senderName = '', senderId = '', mentioned = false, replyToMe = false }) {
    const startedAt = now();
    const done = (decision, source, reason) => ({ decision, source, reason, elapsedMs: now() - startedAt });

    if (!cfg.enabled) return done('yes', 'disabled');

    const pre = prefilter({ text, mentioned, replyToMe, cfg });
    if (pre) {
      stats.prefilted += 1;
      if (pre.decision === 'skip') stats.skipped += 1;
      return done(pre.decision, pre.source, pre.reason);
    }

    const ck = cacheKey(key, text);
    const hit = cacheGet(ck);
    if (hit) {
      stats.cached += 1;
      return done(hit.decision, 'cache');
    }

    if (!underLimit()) {
      stats.limited += 1;
      logger('[gate] 每分钟判定次数已满，本次直接接');
      return done('yes', 'rate-limit');
    }

    let answer;
    try {
      answer = await judge({ prompt: buildGatePrompt({ history, senderName, senderId, text, mentioned, replyToMe, cfg }), timeoutMs: cfg.timeoutMs });
    } catch (error) {
      stats.failOpen += 1;
      logger('[gate] 判定失败，按接处理：', String(error?.message ?? error).slice(0, 160));
      return done('yes', 'fail-open');
    }

    stats.judged += 1;
    const parsed = parseGateAnswer(answer);
    if (!parsed) {
      stats.failOpen += 1;
      logger('[gate] 判定器没有给出 YES/NO，按接处理：', String(answer ?? '').slice(0, 60));
      return done('yes', 'unparsed');
    }
    if (parsed === 'yes') stats.yes += 1; else stats.no += 1;
    cacheSet(ck, parsed);
    return done(parsed, 'judge');
  }

  return { cfg, decide, stats: () => ({ ...stats, cacheSize: cache.size }) };
}
