// 唤醒投递（阶段 3-5 唤醒域收口）：把 sendWakePromptV2 从 src/bridge.js 的 main() 里搬出来。
//
// 这条链路负责「一次唤醒真正落地」：
//   通道闸（发不出去就不建会话，省 token）→ 唤醒暂停闸 → 会话模式闸 → 鱼群保护
//   → Token 防爆破（带延后重试）→ 防重入（繁忙暂存）→ 限频（带延后重试）
//   → 落状态 → 组 prompt → deliverPrompt → 失败回滚（唤醒次数、有限潜水定时器）。
//
// 依赖全部注入；`cfg` / `currentMode` / `socialV2` 用 getter，避免读到旧快照。

export function createWakePrompter(deps = {}) {
  const {
    getCfg,
    getCurrentMode,
    getSocialV2,
    readRoleState,
    getSocialV2State,
    qqSendChannelStatus,
    log,
    logThrottled,
    isSessionAllowedInCurrentMode,
    evaluateConversationFishGuard,
    fishGuardReasonText,
    isDirectFishGuardWake,
    fishGuardDirectUnread,
    fishGuardOwnerUnread,
    tokenGuardWakeBlock,
    tokenGuardCfg,
    isTimerWakeReason,
    isConversationBusyV2,
    busyReasonV2,
    cancelReplyCheckV2,
    resetTokenTurn,
    saveSocialV2State,
    buildWakePromptV2,
    pendingWakeKeys,
    armPendingWakeLease,
    disarmPendingWakeLease,
    deliverPrompt,
    setupSleepTimerV2,
  } = deps;

  const need = {
    getCfg, getCurrentMode, getSocialV2, readRoleState, getSocialV2State, qqSendChannelStatus,
    log, logThrottled, isSessionAllowedInCurrentMode, evaluateConversationFishGuard, fishGuardReasonText,
    isDirectFishGuardWake, fishGuardDirectUnread, fishGuardOwnerUnread, tokenGuardWakeBlock, tokenGuardCfg,
    isTimerWakeReason, isConversationBusyV2, busyReasonV2, cancelReplyCheckV2, resetTokenTurn,
    saveSocialV2State, buildWakePromptV2, pendingWakeKeys, armPendingWakeLease, disarmPendingWakeLease,
    deliverPrompt, setupSleepTimerV2,
  };
  for (const [name, value] of Object.entries(need)) {
    if (typeof value === 'undefined') throw new Error(`唤醒投递缺少依赖：${name}`);
  }

  function buildWakeReminderPromptV2(key) {
    const cfg = getCfg();
    const roleState = readRoleState();
    const roleLine = roleState.role ? `【当前角色】${roleState.role}\n\n` : '';
    const st = getSocialV2State(key);
    const tokenLine = `【令牌】${st.agentToken}（调工具要带上）\n\n`;
    const preSleepMs = Math.max(0, Number(cfg.socialV2?.wake?.preSleepWaitMs) || 300000);
    return `${roleLine}${tokenLine}【提醒·未收尾】这轮还没收：调 qq_set_wake_config 设下一次唤醒条件，或调 qq_mark_read 表示看过但不接（防止忘记收尾后永眠）。设睡前先用 qq_wait_for_messages(timeoutMs=${preSleepMs}) 完成观察；期间有人说话就看 newMessages，不需要你参与即可收。`;
  }

  async function sendWakePromptV2(key, reason) {
    const cfg = getCfg();
    if (cfg.socialV2?.enabled === false) return;
    if (getCurrentMode() !== 'reserved2' || getSocialV2().paused) return;
    const stForGuard = getSocialV2State(key);
    const autoWake = ['proactiveCheck', 'timeout', 'replyCheck', 'history', 'bootstrap'].includes(String(reason));
    const channel = qqSendChannelStatus();
    if (!channel.ok) {
      if (!stForGuard.channelGateLoggedAt || Date.now() - stForGuard.channelGateLoggedAt > 10 * 60 * 1000) {
        stForGuard.channelGateLoggedAt = Date.now();
        log(`[channel-gate] 跳过唤醒 ${key}（${reason}）：${channel.reason}；不创建 DSH 会话，避免空烧 token`);
      }
      return;
    }
    if (autoWake) {
      if (Number(stForGuard.wakeSuspendedUntil) > Date.now()) {
        if (!stForGuard.channelGateLoggedAt || Date.now() - stForGuard.channelGateLoggedAt > 10 * 60 * 1000) {
          stForGuard.channelGateLoggedAt = Date.now();
          log(`[channel-gate] 跳过唤醒 ${key}（${reason}）：发送失败后暂停中，约 ${Math.ceil((stForGuard.wakeSuspendedUntil - Date.now()) / 60000)} 分钟后重试`);
        }
        return;
      }
    }
    if (!isSessionAllowedInCurrentMode(key)) {
      log(`[reserved2] 跳过唤醒 ${key}（${reason}）：会话已不在当前模式允许范围内`);
      return;
    }
    const st = stForGuard;
    // 鱼群保护：定时器/主动机会在保护期内不唤醒；只有人类 @/名字/提问/拍一拍且已记录 bypass 才放行。
    const bypass = st.fishGuardBypass && Number(st.fishGuardBypass.until) > Date.now()
      && Date.now() - Number(st.fishGuardBypass.at || 0) < 10 * 60 * 1000
      && (st.fishGuardBypass.direct || st.fishGuardBypass.owner);
    const fishWake = evaluateConversationFishGuard(key, st, {
      directAddress: Boolean(bypass),
      isOwner: Boolean(st.fishGuardBypass?.owner && bypass),
    });
    if (fishWake.blocked) {
      log(`[鱼群保护] 跳过唤醒 ${key}（${reason}）：${fishGuardReasonText(fishWake) || '保护冷却中'}`);
      return;
    }
    // Token 防爆破：鱼群守则之后、真正投递之前。被拦时消息保留在未读，不烧模型回合。
    const directWake = isDirectFishGuardWake(reason) || fishGuardDirectUnread(st) || fishGuardOwnerUnread(st) || Boolean(bypass);
    const tokenWake = tokenGuardWakeBlock(key, st, { direct: directWake });
    if (tokenWake) {
      logThrottled(`token-guard:${key}`, 10 * 60_000, `[token-guard] 跳过唤醒 ${key}（${reason}）：${tokenWake.error}`);
      if (tokenWake.retryAfterMs > 0 && !st.tokenRetryTimer) {
        const cap = tokenWake.reason === 'day' ? 10 * 60_000 : 60_000;
        const waitMs = Math.min(cap, Math.max(1000, Math.round(tokenWake.retryAfterMs)));
        st.tokenRetryTimer = setTimeout(() => {
          st.tokenRetryTimer = null;
          if (!isTimerWakeReason(reason) && !(Array.isArray(st.unread) && st.unread.length > 0)) return;
          void sendWakePromptV2(key, reason).catch((error) => log(`[token-guard] 重试唤醒异常 ${key}:`, error?.message ?? error));
        }, waitMs);
        st.tokenRetryTimer.unref?.();
      }
      return;
    }
    // 防重入：如果该会话已经有一个 DSH turn 在进行中（AI 正在思考/调用工具），
    // 或已有排队/在途 prompt，则不再投递新的候选唤醒，避免“思维链进行中又塞入一个 question 唤醒”。
    if (isConversationBusyV2(key, st)) {
      if (!Array.isArray(st.pendingWakeReasons)) st.pendingWakeReasons = [];
      const seq = st.lastUnreadSeq || 0;
      if (!st.pendingWakeReasons.some((r) => r && r.reason === reason && r.seq === seq)) {
        st.pendingWakeReasons.push({ reason, seq });
        // 有界队列：最多保留 20 条，防止消息洪峰下无限增长。
        if (st.pendingWakeReasons.length > 20) st.pendingWakeReasons.splice(0, st.pendingWakeReasons.length - 20);
      }
      log(`[reserved2] 会话繁忙，暂存唤醒原因 ${key}（${reason}@seq${seq}，原因=${busyReasonV2(key, st)}）`);
      return;
    }
    // 唤醒频率硬限制：超限则**延后重试**，不能直接丢弃（否则 timeout 唤醒时 sleepTimer 已被清空，
    // 会话会停在「无定时器」的静默态；@/提问被丢则要等下一条消息才可能再唤醒）。
    const now = Date.now();
    const maxPerMinute = Number(cfg.socialV2?.wake?.maxWakePerMinute) || 0;
    const maxPerHour = Number(cfg.socialV2?.wake?.maxWakePerHour) || 0;
    const recentMinute = (st.wakeTimes || []).filter((t) => now - t < 60000).length;
    const recentHour = (st.wakeTimes || []).filter((t) => now - t < 3600000).length;
    // 被直接 @ / 叫到 / 引用 / 拍一拍时，强制实时唤醒：越过 2 分钟间隔和旧的 1 分钟/12 小时限频。
    // 仍然受 Token 的每日次数与近 24h 花费上限约束，不能靠 @ 无限烧。
    const directBypass = directWake && tokenGuardCfg().enabled !== false && tokenGuardCfg().directBypassGap !== false;
    if (!directBypass && ((maxPerMinute > 0 && recentMinute >= maxPerMinute) || (maxPerHour > 0 && recentHour >= maxPerHour))) {
      let retryAfterMs = 0;
      if (maxPerMinute > 0 && recentMinute >= maxPerMinute) {
        const times = (st.wakeTimes || []).filter((t) => now - t < 60000).sort((a, b) => a - b);
        if (times.length) retryAfterMs = Math.max(retryAfterMs, 60000 - (now - times[0]) + 500);
      }
      if (maxPerHour > 0 && recentHour >= maxPerHour) {
        const times = (st.wakeTimes || []).filter((t) => now - t < 3600000).sort((a, b) => a - b);
        if (times.length) retryAfterMs = Math.max(retryAfterMs, 3600000 - (now - times[0]) + 500);
      }
      // 每次只等一小段（最长 60s）：小时级限频不会一次性睡满一小时而错过中途可用的窗口。
      const waitMs = Math.min(60000, Math.max(1000, Math.round(retryAfterMs) || 5000));
      if (!st.rateLimitRetryTimer) {
        st.rateLimitRetryTimer = setTimeout(() => {
          st.rateLimitRetryTimer = null;
          // 消息类原因在重试前再确认一次：等待窗口里消息可能已被别的回合处理掉，
          // 没必要为一条已经处理过的消息再唤醒一次（定时器类原因与未读无关，不检查）。
          if (!isTimerWakeReason(reason) && !(Array.isArray(st.unread) && st.unread.length > 0)) {
            log(`[reserved2] 限频重试前发现未读已清空，跳过 ${key}（${reason}）`);
            return;
          }
          void sendWakePromptV2(key, reason).catch((error) => log(`[reserved2] 限频重试唤醒异常 ${key}:`, error?.message ?? error));
        }, waitMs);
        st.rateLimitRetryTimer.unref?.();
      }
      log(`[reserved2] 唤醒频率超限，${Math.round(waitMs / 1000)}s 后重试 ${key}（${reason}）`);
      return;
    }
    // 判定器不在这里拦：唤醒原因在 evaluateWakeTriggerV2 那里就判过了，
    // 这里只负责投递（含补发/人工唤醒/定时唤醒），重复判只会把补发也压掉。
    // Only a real new wake resets observation; skipped/busy candidates must
    // preserve the current turn's progress through its required wait window.
    st.preSleepWaitSatisfiedAt = 0;
    st.preSleepWaitObservedAt = 0;
    st.preSleepWaitAccumMs = 0;
    cancelReplyCheckV2(key); // 本次唤醒已接管，清理仍在排队的回复检查
    const wakeTime = now;
    st.wakeTimes.push(wakeTime);
    if (st.wakeTimes.length > 200) st.wakeTimes = st.wakeTimes.slice(-200);
    resetTokenTurn(st);   // 新的一轮醒来，重新给最多 N 条额度
    // 无论提前唤醒还是超时唤醒，都清理有限潜水定时器与 sleepUntil，避免状态残留/重复唤醒
    const prevSleepUntil = st.wakeConfig.sleepUntil;
    const hadFiniteSleep = !st.wakeConfig.infinite && !!prevSleepUntil && Number.isFinite(Date.parse(prevSleepUntil));
    if (st.sleepTimer) {
      clearTimeout(st.sleepTimer);
      st.sleepTimer = null;
    }
    st.wakeConfig.sleepUntil = null;
    st.wakeConfig.lastWakeAt = now;
    st.wakeConfig.wakeCount = (st.wakeConfig.wakeCount || 0) + 1;
    st.lastWakeReason = reason;
    saveSocialV2State();
    const promptText = buildWakePromptV2(key, reason);
    log(`[reserved2] 唤醒 ${key}（${reason}）`);
    const rollbackWakeTime = () => {
      const idx = st.wakeTimes.lastIndexOf(wakeTime);
      if (idx >= 0) st.wakeTimes.splice(idx, 1);
      saveSocialV2State();
    };
    try {
      pendingWakeKeys.add(key);
      armPendingWakeLease(key);
      const result = await deliverPrompt(key, promptText, { wakeReason: reason });
      const restoreFiniteSleep = () => {
        if (hadFiniteSleep) {
          st.wakeConfig.sleepUntil = prevSleepUntil;
          st.wakeConfig.infinite = false;
          saveSocialV2State();
          setupSleepTimerV2(key);
        }
      };
      if (result && result.ok === false) {
        pendingWakeKeys.delete(key);
        disarmPendingWakeLease(key);
        rollbackWakeTime();
        restoreFiniteSleep();
        log(`[reserved2] 唤醒投递被拒 ${key}: ${result.error || '未知错误'}`);
      } else if (result && result.queued === true) {
        // 入队而非真正在途：保留 pendingWakeKeys，等 DSH 恢复后真正投递的 turn/end 再触发收尾保护；
        // 不能在这里删除，否则补投的唤醒回合会丢失“未设置唤醒配置”的安全兜底。
        log(`[reserved2] 唤醒已入队 ${key}（${reason}），等待 DSH 恢复后补投`);
      }
    } catch (error) {
      pendingWakeKeys.delete(key);
      disarmPendingWakeLease(key);
      rollbackWakeTime();
      if (hadFiniteSleep) {
        st.wakeConfig.sleepUntil = prevSleepUntil;
        st.wakeConfig.infinite = false;
        saveSocialV2State();
        setupSleepTimerV2(key);
      }
      log(`[reserved2] 唤醒投递失败 ${key}: ${error?.message ?? error}`);
    }
  }

  return { buildWakeReminderPromptV2, sendWakePromptV2 };
}
