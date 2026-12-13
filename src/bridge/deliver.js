// Prompt 真正投递（阶段 3-7）：从 src/bridge.js 的 main() 搬出 deliverPromptNow。
//
// 这一段是「她要说话」的最后一公里，顺序极敏感：
//   ①模式/暂停/启用三闸（排队期间可能已经切模式，必须重查）②dshReady 未就绪 → 进 queued 队列
//   ③滚动落地 → 建会话 → 记 activeKeyBySession → 记 sessionBaseTokens 基线
//   ④唤醒类才构建提示词（会话创建之后才构建，避免 token 轮换后用了旧 token）
//   ⑤交接块必须贴在「正文已构建之后」，否则会被重建覆盖 ⑥快照 + 折叠说明 ⑦遥测
//   ⑧自动思考强度（用快照文本判断，不能拿整段 prompt —— 里面有角色卡，长度恒爆表）
//   ⑨媒体解析成功后再标退场 ⑩投递 → 失败回滚退场标记 → 拒绝时脱敏日志
//   ⑪noteModelMessagesV2 只在「会话没被重置 + token 没变」时才记（接受投递不等于已读）
//   ⑫非 silent 且非 reserved2 才真的往 QQ 发。
//
// 所有可变状态都用 getter/setter 注入：装配点在 main() 开头，直接取值会 TDZ。

export function createDeliverer(deps = {}) {
  const {
    getCfg, getSocial, getSocialV2, getCurrentMode, isDshReady, getQueued, getSessionEffort,
    getActiveKeyBySession, getPendingWakeKeys, getTokenLedger, getApi, getContextTelemetry,
    getLastWakePromptMeta, bumpTelemetryWakeSeq,
    isSessionAllowedInCurrentMode, disarmPendingWakeLease, maybeRollSessionV2, ensureSession,
    enqueueForRetry, buildWakePrompt, consumeHandoff, buildWakeSnapshot, wakeFoldedNotice,
    pickAutoEffort, ensureChatModel, resolveMediaList, shouldAuditKey, noteModelMessages,
    withAlignmentContext, withSlangContext, saveSocialV2State, auditAndSend, mdToPlain,
    canonicalKey, log, getSocialV2State, isCurrentSession, groupWakeAllowed,
  } = deps;
  for (const [name, value] of Object.entries({
    getCfg, getSocial, getSocialV2, getCurrentMode, isDshReady, getQueued, getSessionEffort,
    getActiveKeyBySession, getPendingWakeKeys, getTokenLedger, getApi, getContextTelemetry,
    getLastWakePromptMeta, bumpTelemetryWakeSeq, isSessionAllowedInCurrentMode, disarmPendingWakeLease,
    maybeRollSessionV2, ensureSession, enqueueForRetry, buildWakePrompt, consumeHandoff, buildWakeSnapshot,
    wakeFoldedNotice, pickAutoEffort, ensureChatModel, resolveMediaList, shouldAuditKey, noteModelMessages,
    withAlignmentContext, withSlangContext, saveSocialV2State, auditAndSend, mdToPlain, canonicalKey,
    log, getSocialV2State, isCurrentSession, groupWakeAllowed,
  })) {
    if (typeof value === 'undefined') throw new Error(`投递缺少依赖：${name}`);
  }

  async function deliverPromptNow(key, promptText, opts = {}) {
    const cfg = getCfg();
    const social = getSocial();
    const socialV2 = getSocialV2();
    if (!isSessionAllowedInCurrentMode(key)) throw new Error(`当前模式不允许会话 ${key}`);
    // Recheck queued wakes at dispatch time: no model call while paused/disabled
    // and no reserved2 prompt leaking into an ordinary chat after a mode switch.
    const wakeBlocked = () => opts.wakeReason
      && (getCurrentMode() !== 'reserved2' || socialV2.paused || getCfg().socialV2?.enabled === false
        || !groupWakeAllowed(key, getSocialV2State(key), opts.wakeReason));
    const skipWake = () => {
      getPendingWakeKeys().delete(key);
      disarmPendingWakeLease(key);
      return { ok: true, skipped: true };
    };
    if (wakeBlocked()) return skipWake();
    if (!isDshReady()) {
      const queued = getQueued();
      const items = queued.get(key) ?? [];
      if (items.length >= deps.queueMax()) {
        items.shift();
        log(`队列满（${deps.queueMax()}），丢弃最旧消息 (${key})`);
      }
      items.push({ promptText, farewell: !!opts.farewell, silent: !!opts.silent, media: opts.media ?? [], wakeReason: opts.wakeReason });
      queued.set(key, items);
      return { ok: true, queued: true };
    }
    let sessionId;
    try {
      // 上一轮标记的滚动在这里落地：此时提示词还没构建，token 一定是最新的。
      if (getSocialV2State(key)?.rolloverPending === true) maybeRollSessionV2(key);
      sessionId = await ensureSession(key);
      // 新会话的 token 基线：滚动判定看「本会话涨了多少」，不是历史累计。
      const stBase = getSocialV2State(key);
      if (stBase && !Number(stBase.sessionBaseTokens)) {
        stBase.sessionBaseTokens = Number(getTokenLedger().sessionTotal(sessionId)) || 0;
        try { saveSocialV2State(); } catch { /* 状态写失败不影响这一轮 */ }
      }
    } catch (error) {
      if (String(error?.message ?? error).includes('会话创建期间已重置')) {
        enqueueForRetry(key, promptText, opts);
        return { ok: true, retried: true };
      }
      throw error;
    }
    let wakeState;
    let wakeToken;
    let wakeSnapshot;
    if (opts.wakeReason) {
      if (wakeBlocked()) return skipWake();
      // Build only after session creation: retries may rotate the token, and an
      // offline queue may have received more messages since this wake was queued.
      wakeState = getSocialV2State(key);
      wakeToken = wakeState.agentToken;
      promptText = buildWakePrompt(key, opts.wakeReason, { firstWake: !wakeState.bootstrapSent });
      // 换会话留下的交接块贴在这里：必须在「正文已构建」之后，否则会被重建覆盖掉。
      {
        const handoffBlock = consumeHandoff(key);
        if (handoffBlock) promptText += `\n\n${handoffBlock}`;
      }
      wakeSnapshot = buildWakeSnapshot(key);
      if (wakeSnapshot) {
        promptText += `\n\n【本次消息快照】\n${JSON.stringify(wakeSnapshot)}\n以上消息已提供，无需重复查询；partial=true 时用 qq_get_unread_messages(afterSeq=readThroughSeq) 继续读取。先处理当前消息；回复前如需确认后续补充，用 qq_wait_for_messages(purpose="reply") 补足短静默，已安静够久会立即返回，不要先长等。收尾只确认你已处理的 readThroughSeq（本地 seq，非 QQ messageId），传给 qq_mark_read 或 qq_set_wake_config 的 throughSeq；新到消息留待处理。`;
        // 快照只装最近的一窗；更早的未读被折叠了（folded）。必须讲清楚「别回去逐条回」，
        // 否则模型看到 partial 就以为要先补读老消息 —— 那正是「一被叫到先回老远的消息」的来源。
        promptText += wakeFoldedNotice(wakeSnapshot.folded);
        const hasHistory = [...(wakeSnapshot.messages ?? []), ...(wakeSnapshot.recent ?? [])]
          .some((message) => message && message.history === true);
        if (hasHistory) {
          promptText += '\n其中 history=true 的是上线补看的历史消息（离线期间发生），只用于补上下文；不要逐条回复旧消息，也不要当成刚刚发生。';
        }
      }
    }
    if (opts.wakeReason) {
      const seq = bumpTelemetryWakeSeq();
      try {
        getContextTelemetry().wake({
          wakeId: `w_${Date.now()}_${seq}`,
          key,
          sessionId,
          reason: opts.wakeReason,
          promptChars: promptText.length,
          layers: {
            ...(getLastWakePromptMeta() ?? {}),
            prompt: promptText.length,
            snapshot: wakeSnapshot ? JSON.stringify(wakeSnapshot).length : 0,
            media: Array.isArray(opts.media) ? opts.media.length : 0,
          },
        });
      } catch {}
    }
    // 按 QQ 消息/问题强度自动切思考强度：每次投递前重算一次。
    // 用「本次消息快照」的文本判断（不能拿整段 prompt —— 里面有角色卡/记忆卡，长度恒爆表）。
    if (cfg.dsh?.autoEffort !== false) {
      const effortSource = wakeSnapshot
        ? [...(wakeSnapshot.messages ?? []), ...(wakeSnapshot.recent ?? [])].map((m) => m?.text ?? '').join(' ')
        : promptText;
      const picked = pickAutoEffort(effortSource);
      if (getSessionEffort().get(sessionId) !== picked) {
        getSessionEffort().set(sessionId, picked);
        try {
          await ensureChatModel(sessionId);
          log(`自动思考强度 ${key} -> ${picked}`);
        } catch (error) {
          log('自动思考强度切换失败：', error?.message ?? error);
        }
      }
    }
    let content = [{ type: 'text', text: withAlignmentContext(key, withSlangContext(promptText)) }];
    if (Array.isArray(opts.media) && opts.media.length > 0) {
      const imageParts = await resolveMediaList(opts.media);
      content = [{ type: 'text', text: withAlignmentContext(key, withSlangContext(promptText)) }, ...imageParts];
    }
    // 媒体解析成功后再标记退场，避免解析异常时残留退场标记。
    if (!isCurrentSession(key, sessionId)) throw new Error('投递前会话已重置或权限已变化');
    if (wakeBlocked()) return skipWake();
    // 到真正提交才绑定，避免被拦截或仍在准备的候选覆盖正在执行的归属。
    getActiveKeyBySession().set(sessionId, key);
    if (opts.farewell) social.exitingSessions.add(sessionId);
    let accepted;
    try {
      accepted = await getApi().sessions.prompt({ sessionId, mode: 'queue', content });
    } catch (error) {
      if (opts.farewell) social.exitingSessions.delete(sessionId);
      throw error;
    }
    if (!accepted.result.ok) {
      if (opts.farewell) social.exitingSessions.delete(sessionId);
      const errText = `${accepted.result.error.code}: ${accepted.result.error.message}`;
      const safeErrText = shouldAuditKey(key) && deps.sensitiveRe().test(errText) ? '（含敏感信息，已隐藏）' : errText;
      if (!opts.silent) log(`⚠️ 消息未被接受 (${key})：${safeErrText}`);
      return { ok: false, error: safeErrText };
    }
    if (wakeState && isCurrentSession(key, sessionId)
        && socialV2.conversations.get(canonicalKey(key)) === wakeState
        && wakeState.agentToken === wakeToken) {
      // Acceptance grants visibility, never acknowledgement. New arrivals and
      // rejected/stale deliveries must not be cleared by an old cursor.
      if (wakeSnapshot) noteModelMessages(wakeState, [...wakeSnapshot.messages, ...wakeSnapshot.recent]);
      if (!wakeState.bootstrapSent) {
        wakeState.bootstrapSent = true;
        saveSocialV2State();
      }
    }
    if (accepted.result.value.command?.text && !opts.silent && getCurrentMode() !== 'reserved2') {
      if (opts.farewell) social.exitingSessions.delete(sessionId);
      await auditAndSend(key, mdToPlain(accepted.result.value.command.text));
    } else if (accepted.result.value.command?.text && opts.silent && opts.farewell) {
      social.exitingSessions.delete(sessionId);
    }
    // sessionId 给「目的机制」收回合回执用；其它调用方只读 ok，加字段不改变语义。
    return { ok: true, sessionId };
  }

  return { deliverPromptNow };
}
