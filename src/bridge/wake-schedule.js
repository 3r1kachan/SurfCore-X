// 唤醒调度（阶段 3-5）：把 scheduleWakeV2 从 src/bridge.js 的 main() 里搬出来。
//
// 这是一条「合并窗口 → 熔断复核 → 真正唤醒」的流水线：
//   1. 开关/暂停/MC 专注/会话模式四道前置闸
//   2. 已有待发送定时器 → 只升级原因；会话繁忙 → 暂存原因
//   3. 取消普通回复检查，按场景窗口 setTimeout，到点先过判定器（gate）再发
//
// 依赖全部注入；`cfg` / `socialV2` / `selfNickname` 这类活状态用 getter，避免旧快照。

export function createWakeScheduler(deps = {}) {
  const {
    getCfg,
    getSocialV2,
    getSelfNickname,
    log,
    mcFocusActive,
    isSessionAllowedInCurrentMode,
    getSocialV2State,
    wakePriorityV2,
    isConversationBusyV2,
    busyReasonV2,
    cancelReplyCheckV2,
    batchWindowFor,
    groupProfile,
    groupWakeAllowed,
    isHardDirectWakeReason,
    isSmallGroupDirectWake,
    fishGuardDirectUnread,
    fishGuardOwnerUnread,
    hasStrictDirectUnread,
    gateShouldWake,
    sendWakePromptV2,
  } = deps;

  const need = {
    getCfg, getSocialV2, getSelfNickname, log, mcFocusActive, isSessionAllowedInCurrentMode,
    getSocialV2State, wakePriorityV2, isConversationBusyV2, busyReasonV2, cancelReplyCheckV2,
    batchWindowFor, groupProfile, groupWakeAllowed, isHardDirectWakeReason, isSmallGroupDirectWake,
    fishGuardDirectUnread, fishGuardOwnerUnread, hasStrictDirectUnread, gateShouldWake, sendWakePromptV2,
  };
  for (const [name, value] of Object.entries(need)) {
    if (typeof value === 'undefined') throw new Error(`唤醒调度缺少依赖：${name}`);
  }

  function scheduleWakeV2(key, reason) {
    const cfg = getCfg();
    const socialV2 = getSocialV2();
    if (cfg.socialV2?.enabled === false) return;
    if (socialV2.paused) return;
    if (mcFocusActive() && reason !== 'atMention' && key !== `private:${cfg.ownerQQ}`) {
      log(`[reserved2] MC 专注中，先不唤醒 ${key}（${reason}）`);
      return;
    }
    if (!isSessionAllowedInCurrentMode(key)) {
      log(`[reserved2] 跳过计划唤醒 ${key}（${reason}）：会话已不在当前模式允许范围内`);
      return;
    }
    const st = getSocialV2State(key);
    if (!groupWakeAllowed(key, st, reason)) return;
    if (st.pendingWakeTimer) {
      // 合并窗口内已有待发送唤醒：按优先级升级最终原因，避免先概率后 @ 却仍按概率唤醒。
      const cur = st.pendingWakeReason || reason;
      if (wakePriorityV2(reason) > wakePriorityV2(cur)) {
        st.pendingWakeReason = reason;
        log(`[reserved2] 合并窗口内升级唤醒原因 ${key}: ${cur} -> ${reason}`);
      }
      return;
    }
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
    cancelReplyCheckV2(key); // 真实唤醒已接管，取消普通回复检查，避免 30s 后再补一刀
    if (st.sleepTimer) {
      clearTimeout(st.sleepTimer);
      st.sleepTimer = null;
    }
    st.pendingWakeReason = reason;
    const batchFixed = Math.max(1000, Number(st.wakeConfig?.batchWindowMs) || 8000);
    // 按场景分窗（wake-batch.js）：只有显式打开 batch.enabled 才生效，默认行为一字不变。
    let batchMs = batchFixed;
    if (st.wakeConfig?.batch?.enabled) {
      try {
        batchMs = Math.max(1000, Number(batchWindowFor(key, reason, st.wakeConfig)) || batchFixed);
      } catch (error) {
        log(`[batch] 窗口计算失败，回落 ${batchFixed}ms：${error?.message ?? error}`);
        batchMs = batchFixed;
      }
    }
    st.pendingWakeTimer = setTimeout(() => {
      st.pendingWakeTimer = null;
      const finalReason = st.pendingWakeReason || reason;
      st.pendingWakeReason = null;
      if (!groupWakeAllowed(key, st, finalReason)) return;
      // 唤醒原因已由 evaluateWakeTriggerV2 / 优先级合并定妥，这里只做最后一道复核：
      // 仅 anyMessage / 概率这类「没点名的普通消息」交判定器；点名、关键词、私聊、
      // 定时器（timeout/replyCheck/proactiveCheck/bootstrap/history/backlog）一律放行。
      // 判成 NO 时不开这一轮，但消息仍在 unread 里，下次真正唤醒会一起带上。
      void (async () => {
        try {
          const groupProfileNow = groupProfile(key, st);
          const directWake = groupProfileNow.large
            ? (isHardDirectWakeReason(finalReason) || finalReason === 'private'
              || String(finalReason ?? '').startsWith('speaker:')
              || hasStrictDirectUnread(st.unread, { selfNickname: getSelfNickname() }))
            : (isSmallGroupDirectWake(finalReason) || finalReason === 'private'
              || String(finalReason ?? '').startsWith('speaker:')
              || fishGuardDirectUnread(st) || fishGuardOwnerUnread(st));
          if (await gateShouldWake(key, st, finalReason, { direct: directWake }) === 'no') {
            log(`[gate] ${key} 判定不接（${finalReason}），本轮不唤醒；未读保留`);
            return;
          }
        } catch (error) {
          log(`[gate] 判定异常，按接处理 ${key}：`, error?.message ?? error);
        }
        await sendWakePromptV2(key, finalReason);
      })().catch((error) => log(`[reserved2] 计划唤醒异常 ${key}:`, error?.message ?? error));
    }, batchMs);
    // 与其它 per-conversation 定时器保持一致：别让一个待唤醒定时器把进程钉住不退出。
    st.pendingWakeTimer.unref?.();
    log(`[reserved2] 计划唤醒 ${key}（${reason}），${Math.round(batchMs / 1000)}s 后发送`);
  }

  return { scheduleWakeV2 };
}
