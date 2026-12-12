/**
 * 桥接 · 早间问候域（阶段 3：从 src/bridge.js 的 main() 搬出）
 *
 * 链路：scheduleMorningGreeting 定时 → fireMorningGreeting 读状态/挑主题/拼 prompt
 *      → 发送（经 probeOneBotSendable 先探活）→ writeGreetingsState 记账 → 失败按 GREETING_RETRY_MS 重试。
 * 依赖全部由 main() 注入：活变量（cfg / dshReady）走 getter，热更新不会读到旧快照。
 */
import { parseGreetingTime, planMorningGreeting, buildMorningGreetingPrompt, pickGreetingTheme, localDateKey, GREETING_RETRY_MS } from '../greeting-schedule.js';

export function createGreetingDomain(deps) {
  const {
    log, getCfg, isDshReady, currentMode = () => 'reserved2', getSocialV2State, probeOneBotSendable,
    getBot, withTimeout,
  } = deps;
  const missing = ['log', 'getCfg', 'isDshReady', 'getSocialV2State', 'probeOneBotSendable', 'getBot']
    .filter((k) => typeof deps[k] !== 'function');
  if (missing.length) throw new Error('greeting 缺少依赖：' + missing.join(', '));

function readGreetingsState() {
  const raw = readJsonSafe(GREETINGS_STATE_FILE, null);
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
}

function writeGreetingsState(patch) {
  try {
    atomicWriteJson(GREETINGS_STATE_FILE, { ...readGreetingsState(), ...(patch ?? {}) });
  } catch (error) {
    log(`[早安] 写 state/greetings.json 失败：${error?.message ?? error}`);
  }
}

// 好友列表缓存：QQ 对「非好友」的私聊一律 result=16（请先添加对方为好友）。
// 2026-10-23 实测：问候目标 1000100007 根本不在好友列表 —— 提示词修好了、工具也调了，
// 仍然发不出去，而且只在日志里留一行。所以发之前先查一次，并把原因推给管理员。
let friendListCache = { at: 0, ids: null };
async function greetingFriendCheck(uin) {
  const now = Date.now();
  if (!friendListCache.ids || now - friendListCache.at > 10 * 60 * 1000) {
    try {
      const data = await withTimeout(getBot().raw('get_friend_list', {}), 6000, 'get_friend_list');
      const list = Array.isArray(data) ? data : (data?.data ?? []);
      friendListCache = { at: now, ids: new Set(list.map((x) => String(x?.user_id ?? ''))) };
    } catch (error) {
      // 查不到不拦（可能是老运行时没有这个接口），交给发送失败暴露。
      log(`[早安] 好友列表查询失败（按可发送继续）：${error?.message ?? error}`);
      return { checked: false, ok: true };
    }
  }
  return { checked: true, ok: friendListCache.ids.has(String(uin)) };
}

/**
 * 发一次早安。
 * @param {{manual?:boolean}=} options manual=true（设置页试发）不占用「今天已发」名额
 * @returns {Promise<{ok:boolean, retry?:boolean, reason?:string}>}
 */
/** 发送前先问一次 OneBot 能不能发；不能发就别记"已发"，交给排程重试。 */

async function fireMorningGreeting({ manual = false } = {}) {
  const conf = getCfg().greetings?.morning;
  if (!conf) return { ok: false, reason: '未配置' };
  const uin = String(conf.uin ?? '');
  const key = `private:${uin}`;
  if (!uin || !allowed('private', Number(uin), cfg)) {
    log(`[早安] ${uin} 不在白名单，跳过`);
    return { ok: false, reason: '不在白名单' };
  }
  const today = localDateKey();
  if (!manual && readGreetingsState().lastMorningDate === today) {
    log('[早安] 今天已经发过，跳过');
    return { ok: true, reason: '已发过' };
  }
  // 「不是好友」不会因为重试而变好：当天标记为已处理，避免每 10 分钟重试刷屏；
  // 同时给管理员私聊一条原因（一天最多一次），别让它只留在日志里。
  const reach = await greetingFriendCheck(uin);
  if (reach.checked && !reach.ok) {
    const reason = `目标 QQ ${uin} 不在机器人好友列表：QQ 会拒绝私聊（result=16「请先添加对方为好友」）`;
    log(`[早安] ${reason}`);
    if (!manual) {
      const st = readGreetingsState();
      writeGreetingsState({
        lastMorningDate: today,
        lastMorningAt: new Date().toISOString(),
        lastMorningOk: false,
        lastMorningError: reason,
      });
      if (getCfg().ownerQQ && st.lastTargetWarnDate !== today) {
        writeGreetingsState({ lastTargetWarnDate: today });
        // 2026-11-22 用户要求：报错不再往 QQ 里发（连管理员私聊也不发），只记日志。
        log(`[早安] 问候没发出去：${reason}（去设置页把问候对象换成好友，或先用那个号加机器人好友）`);
      }
    }
    return { ok: false, reason };
  }
  // 只凭 deliverPrompt 成功就记「今天已发」是错的：SnowLuma 掉线时它照样返回成功。
  // 先探一次 OneBot 能不能发，不能发就让排程重试，别把当天的名额白白用掉。
  if (!(await probeOneBotSendable())) {
    log('[早安] QQ 暂不可发送（OneBot /get_status 不通或状态不 ok），本轮不投递');
    return { ok: false, retry: true, reason: 'QQ 暂不可发送' };
  }
  if (!isDshReady()) {
    // 以前这里直接把整天丢掉；现在交给排程重试，DSH 一恢复就能补上。
    log(`[早安] DSH 不在线，${Math.round(GREETING_RETRY_MS / 60000)} 分钟后重试`);
    return { ok: false, retry: true, reason: 'DSH 离线' };
  }
  const timeText = parseGreetingTime(conf.time).text;
  const catchUp = !manual && Date.now() > (() => {
    const t = new Date();
    t.setHours(parseGreetingTime(conf.time).hh, parseGreetingTime(conf.time).mm, 0, 0);
    return t.getTime();
  })();
  const theme = pickGreetingTheme();
  const who = String(conf.name ?? '').trim() || `QQ ${uin}`;
  // reserved2 的发送工具要会话令牌（wake prompt 里本来也会带），这里补上。
  const greetingToken = currentMode === 'reserved2' ? (getSocialV2State(key)?.agentToken ?? '') : '';
  const promptText = buildMorningGreetingPrompt({
    who, uin, time: timeText, theme, mode: currentMode, catchUp, token: greetingToken,
  });
  try {
    await deliverPrompt(key, promptText);
    if (!manual) {
      writeGreetingsState({
        lastMorningDate: today,
        lastMorningAt: new Date().toISOString(),
        lastMorningOk: true,
        lastMorningTheme: theme,
      });
    } else {
      writeGreetingsState({ lastManualAt: new Date().toISOString(), lastManualOk: true });
    }
    log(`[早安] 已投递 ${key}（主题：${theme}${manual ? '，手动试发' : catchUp ? '，补发' : ''}）`);
    return { ok: true };
  } catch (error) {
    const message = String(error?.message ?? error);
    writeGreetingsState({ lastMorningError: message, lastMorningAttemptAt: new Date().toISOString() });
    log(`[早安] 投递失败 ${key}：${message}（${Math.round(GREETING_RETRY_MS / 60000)} 分钟后重试）`);
    return { ok: false, retry: true, reason: message };
  }
}

function scheduleMorningGreeting({ retryDelayMs = 0 } = {}) {
  const conf = getCfg().greetings?.morning;
  if (!conf || getCfg().greetings?.enabled === false) return;
  if (morningGreetingTimer) { clearTimeout(morningGreetingTimer); morningGreetingTimer = null; }
  const { hh, mm, text: hhmm } = parseGreetingTime(conf.time);
  const plan = planMorningGreeting({
    now: Date.now(),
    hh,
    mm,
    sentToday: readGreetingsState().lastMorningDate === localDateKey(),
    retryDelayMs,
  });
  morningGreetingTimer = setTimeout(() => {
    fireMorningGreeting()
      .catch((e) => log(`[早安] 异常：${e?.message ?? e}`))
      .then((result) => scheduleMorningGreeting({ retryDelayMs: result?.retry ? GREETING_RETRY_MS : 0 }));
  }, Math.max(0, plan.fireAt - Date.now()));
  const modeLabel = { scheduled: '准点', catchup: '补发', retry: '重试', tomorrow: '明天' }[plan.mode] ?? plan.mode;
  log(`[早安] 已排定（${modeLabel}）：每天 ${hhmm} → ${conf.uin}（下次 ${new Date(plan.fireAt).toLocaleString()}）`);
}

  return { readGreetingsState, writeGreetingsState, greetingFriendCheck, fireMorningGreeting, scheduleMorningGreeting };
}
