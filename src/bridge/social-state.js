// 会话状态读取（阶段 3-7）：从 src/bridge.js 的 main() 搬出 getSocialV2State。
//
// 职责单一：把「外部传进来的 key」规范成 group:<数字> / private:<数字>，取出或**就地创建**一份会话状态。
// 新建时同时做四件事，缺一件就会出现「状态在、定时器不在」或「token 不可回收」的鬼：
//   ①生成 agentToken 并登记（rememberAgentToken）
//   ②放进 socialV2.conversations
//   ③排主动检查定时器
//   ④排有限潜水定时器
//
// conversations 用 getter 传（Map 实例会变），其余依赖按名注入，缺一个启动即抛。

export function createSocialState(deps = {}) {
  const {
    getConversations,
    canonicalKey,
    defaultWakeConfig,
    randomHex,
    rememberAgentToken,
    scheduleProactiveCheck,
    setupSleepTimer,
  } = deps;
  for (const [name, value] of Object.entries({
    getConversations, canonicalKey, defaultWakeConfig, randomHex,
    rememberAgentToken, scheduleProactiveCheck, setupSleepTimer,
  })) {
    if (typeof value === 'undefined') throw new Error(`会话状态缺少依赖：${name}`);
  }

  function getSocialV2State(key) {
    // 只允许内部约定的会话 key 格式，并统一成无前导零的正整数形式，防止同一会话分裂成多个状态。
    const canonical = canonicalKey(key);
    if (!canonical) {
      const err = new Error(`无效的会话 key：${String(key ?? '')}`);
      err.statusCode = 400;
      throw err;
    }
    const conversations = getConversations();
    let st = conversations.get(canonical);
    if (!st) {
      st = {
        wakeConfig: defaultWakeConfig(),
        recentMessages: [],
        unread: [],
        lastWakeReason: '',
        lastAiReplyAt: 0,
        lastActionAt: 0,
        agentToken: randomHex(16),
        bootstrapSent: false,
        wakeTimes: [],
        sendTimes: [],
        stickerCollectTimes: [],
        pendingWakeTimer: null,
        sleepTimer: null,
        replyCheckTimer: null,
        proactiveTimer: null,
        rateLimitRetryTimer: null,
        lastIncomingAt: 0,
        lastHistoryMessageTime: 0,
        lastHistoryCheckedAt: 0,
        lastHistoryCatchup: null,
        preSleepWaitSatisfiedAt: 0,
        preSleepWaitObservedAt: 0,
        sendFailureStreak: 0,
        wakeSuspendedUntil: 0,
        lastSendFailureAt: 0,
        channelGateLoggedAt: 0,
        preSleepWaitAccumMs: 0,
        lastUnreadSeq: 0,
        lastReadThroughSeq: 0,
        modelSeenSeqs: new Set(),
        activeTopics: [],
        pendingThoughts: [],
        memberImpressions: {},
        // 上一次自然收尾记录（对话结束点 + 下次接法）；没有收过尾时为 null。
        closure: null,
      };
      rememberAgentToken(canonical, st.agentToken);
      conversations.set(canonical, st);
      scheduleProactiveCheck(canonical);
      setupSleepTimer(canonical);
    }
    return st;
  }

  return { getSocialV2State };
}
