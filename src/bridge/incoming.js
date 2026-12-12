/**
 * QQ 消息接收与分发（阶段 3：从 main() 搬出）
 *
 * 这个函数是「一条 QQ 消息进来之后发生的一切」：黑名单、白名单、身份识别、媒体解析、
 * 记忆收件箱、鱼群闸门、唤醒判定、角色与共享会话、投递。
 *
 * 为什么它单独成文件而不是再往下切：它的 12 个阶段共享同一份 `st` 与同一批局部变量，
 * 硬切会把「一条消息的上下文」拆成十几个参数包（上游 0.8.9 的写法），比现在更难读。
 * 所以这里保留单函数，只把「依赖」显式化 —— 这也是 bridge.js 瘦身的最后一大块。
 *
 * 依赖约定：所有依赖**每轮调用时**从 deps 解构一次（bridge.js 用 getter 提供），
 * 因此 `currentMode` / `dshReady` / `sessionEpoch` 这类可变状态永远读到最新值，不会拿到旧快照。
 */

export function createIncomingDomain(deps) {
  async function handleIncoming(kind, id, event, cfg) {
    const {
      ensureGroupMeta,
      modeAllowed,
      currentMode,
      logThrottled,
      resolveGroupMemberName,
      resolveReplyInfo,
      messageMediaStore,
      MAX_MEDIA_STORE_PER_KEY,
      isQuoteTargetSelf,
      isSessionAllowedInCurrentMode,
      voiceLastSpeaker,
      voiceOwnerAt,
      recordMemoryInboxEvent,
      recordFishWindow,
      pending,
      canConsumePending,
      handlePendingAnswer,
      sendToQQ,
      sessionEpoch,
      sharedMode,
      clearSharedSessionBinding,
      modelAppliedSessions,
      reverse,
      collectors,
      sendToolSucceededSessions,
      pendingSendToolCalls,
      v2TurnStartAt,
      turnLeaseNoted,
      toolCallNames,
      social,
      cancelPendingEntry,
      queued,
      queuedHintAt,
      sessionPromises,
      drainPromptQueue,
      slangWindows,
      slangExtractionCooldowns,
      slangSubmitTimes,
      cancelSocialTimers,
      clearSocialV2Timers,
      pendingWakeKeys,
      wakeConfigUpdatedKeys,
      markReadCalledKeys,
      wakeConfigMissCount,
      socialV2,
      seenForwardIds,
      retireSession,
      api,
      path,
      fs,
      isDirectAddress,
      isSpamCommandText,
      ensureFishGroupName,
      extractForwardIds,
      feedSlangWindow,
      bot,
      evaluateConversationFishGuard,
      text,
      evaluateWakeTriggerV2,
      restoreProactiveWake,
      fishChatWindows,
      fishGuardSendBlock,
      currentRoleHint,
      buildRecentChatBlock,
      recordRecentChat,
      presenceState,
      wakePresence,
      biliMemory,
      ownerMessageTag,
      peerAliasTagV2,
      mediaHintFor,
      isSocialEnabled,
      appendRecentMessage,
      socialState,
      appendSummary,
      triggerActiveDurationExit,
      scheduleSocialReply,
      enterActive,
      buildContextBlock,
      dshReady,
      QUEUE_MAX,
      QUEUE_HINT_COOLDOWN_MS,
      ensureSession,
      activeKeyBySession,
      enqueueForRetry,
      withAlignmentContext,
      withSlangContext,
      resolveMediaList,
      isCurrentSession,
      shouldAuditKey,
      SENSITIVE_RE,
      auditAndSend,
      mdToPlain,
      convKey,
      senderBlocked,
      appendActivity,
      log,
      segmentsToText,
      extractMediaFromSegments,
      auditOnce,
      auditOwner,
      auditActor,
      readRoleState,
      state,
      forgetAgentToken,
      saveState,
      withTimeout,
      DSH_CONTROL_TIMEOUT_MS,
      allowed,
      sanitizeRoleName,
      writeRoleState,
      ROOT,
      appendPublicFeed,
      DIRECTION_HINT,
      SPACE_SPLIT_HINT,
      SILENT_MARKER,
      recordWakeRequester,
      isFishName,
      fishGuardReasonText,
      closureSuppressesWake,
      saveSocialV2State,
      appendSocialV2Message,
      getSocialV2State,
      noteClosureReopenV2,
      scheduleWakeV2,
      gateScope,
      gateShouldWake,
      deliverPrompt,
    } = deps;
    const key = convKey(kind, id);
    // 群元信息（人数/群名）异步预热：拿不到就按 0 人算小群，不影响本条消息处理。
    if (kind === 'group') void ensureGroupMeta(id).catch(() => {});
    if (!modeAllowed(key, kind, id, cfg, currentMode)) {
      logThrottled(`unauth:${key}`, 10 * 60_000, `忽略未授权会话 ${key}（当前模式 ${currentMode}，来自 ${event.user_id}；同类日志 10 分钟内只记一次）`);
      return;
    }
    // 人的黑名单（deny.users）：**在一切副作用之前**返回 —— 不入库、不进上下文、
    // 不写记忆卡、不计鱼群、不触发唤醒。放在后面任何一处都等于「他还能叫醒你」。
    if (senderBlocked(event.user_id, cfg.deny?.users)) {
      appendActivity(`${key} [黑名单] 忽略 ${String(event.user_id)} 的消息（deny.users）`);
      log(`[黑名单] 忽略 ${key} 来自 ${event.user_id} 的消息（deny.users）`);
      return;
    }
    const resolveAtName = async (qq) => {
      // 只有群聊才需要把 @QQ号 解析成群名片/昵称；私聊没有群成员概念
      if (kind !== 'group') return null;
      return resolveGroupMemberName(event.group_id, qq);
    };
    const resolveReply = (messageId) => resolveReplyInfo(kind, id, messageId, event.self_id);
    // textContent 带引用对象信息，供 DSH 判断“这句话在对谁说”；
    // plainContent 只保留当前消息自己的文字，用于命令/指向性判断，避免被引用原文干扰。
    const textContent = await segmentsToText(event.message ?? [], { resolveAtName, resolveReply });
    const plainContent = await segmentsToText(event.message ?? [], { resolveAtName, includeReply: false });
    const mediaList = extractMediaFromSegments(event.message ?? []);
    const messageRef = String(event.message_id ?? event.msg_id ?? event.message_seq ?? '');
    const seqRef = event.message_seq != null ? String(event.message_seq) : '';
    const refsToStore = [...new Set([messageRef, seqRef].filter(Boolean))];
    if (refsToStore.length > 0 && mediaList.length > 0) {
      let mediaByRef = messageMediaStore.get(key);
      if (!mediaByRef) {
        mediaByRef = new Map();
        messageMediaStore.set(key, mediaByRef);
      }
      for (const ref of refsToStore) mediaByRef.set(ref, mediaList);
      // 防止无限增长：超过上限时删除最旧一条（Map 保持插入序）
      while (mediaByRef.size > MAX_MEDIA_STORE_PER_KEY) {
        const oldestKey = mediaByRef.keys().next().value;
        if (oldestKey === undefined) break;
        mediaByRef.delete(oldestKey);
      }
    }
    // 引用对象是机器人自己时，视为直接对 AI 说（即使当前文字没有 @/关键词）。
    // 因此必须先解析 quoteTargetIsSelf 再做空文本过滤，避免“只引用不附文”被漏掉。
    const quoteTargetIsSelf = await isQuoteTargetSelf(event.message ?? [], kind, id, event.self_id);
    if (!isSessionAllowedInCurrentMode(key)) {
      // 封闭模式只放行主人私聊；拒绝也要留审计（按会话限频，避免群消息刷屏）。
      if (currentMode === 'closed-agent' && auditOnce('closed-agent-deny', key, 60_000)) {
        auditOwner('closed-agent.access', {
          actor: auditActor(event.user_id, String(event.user_id) === String(cfg.ownerQQ ?? '')),
          rule: 'closed-agent',
          decision: 'deny',
          ok: false,
          errorCode: 'not-owner-private',
          ref: { session: key },
        });
      }
      return;
    }
    // 任何入站消息（含纯图片/表情/引用）都先记「谁在说话」，且必须在下面的空文本过滤之前：
    // 语音触发判定只认这条记录，漏记就等于给"换个人来喊"留了后门。
    {
      const isOwnerMsg = String(event.user_id) === String(cfg.ownerQQ ?? '');
      const now = Date.now();
      voiceLastSpeaker.set(String(key), { userId: String(event.user_id ?? ''), isOwner: isOwnerMsg, at: now });
      if (isOwnerMsg) voiceOwnerAt.set(String(key), now);
    }
    if (!plainContent && !quoteTargetIsSelf) return;
    const isOwner = String(event.user_id) === String(cfg.ownerQQ ?? '');
    const displayName = kind === 'group'
      ? (event.sender?.card || event.sender?.nickname || String(event.user_id))
      : '私聊';
    // 记忆卡原料：在静默/审批/命令等分支之前记录，避免「主人说的话没进记忆」。
    recordMemoryInboxEvent({ key, kind, event, plainContent, textContent, isOwner, quoteTargetIsSelf });
    if (kind === 'group') {
      recordFishWindow(key, displayName, event.user_id, { isOwner });
    }
    const senderIsFish = Boolean(!isOwner && (isFishName(displayName, cfg.fishGuard)
      || cfg.fishGuard?.fishIds?.includes(String(event.user_id))));
    const roleState = readRoleState();

    // 若该会话有挂起的提问/审批，先当作回答处理（用当前消息自己的文字，不含引用原文）。
    // 审批只有管理员消息会被消费；群友消息不能因为“审批挂起”而被吞掉，应继续走正常处理。
    const p = pending.get(key);
    if (canConsumePending(p, isOwner)) {
      await handlePendingAnswer(p, plainContent, key, isOwner, String(event.user_id ?? ''), displayName);
      return;
    }
    // 带 [仅主人] 的提问 + 非主人：不消费、不回传答案、不吞消息，继续走正常群聊。
    if (p && p.kind === 'question' && p.ownerOnly === true && !isOwner && auditOnce('question-deny', key, 60_000)) {
      auditOwner('question.answer', {
        actor: auditActor(event.user_id, false),
        rule: 'ownerOnly',
        decision: 'deny',
        ok: false,
        errorCode: 'not-owner',
        ref: { session: key },
      });
    }

    // 静默模式：群友消息不投递给 agent（只记录）；管理员消息照常
    if (roleState.mode === 'silent' && !isOwner) {
      appendActivity(`${key}（静默模式）群友 ${event.user_id}：${textContent.slice(0, 80)}`);
      log(`静默模式，忽略群友消息 ${key}`);
      return;
    }

    // 控制类话语：仅管理员（ownerQQ）可下达；群友触发直接拦截
    if (!isOwner && /进入角色扮演|退出角色扮演|切换角色|设置角色|改角色|换角色|关闭角色扮演|开启角色扮演/.test(plainContent)) {
      await sendToQQ(key, '角色切换仅管理员可在管理端操作，群内不支持。');
      return;
    }

    // 管理命令：仅管理员（ownerQQ）可用，且由桥接直接执行（硬性，不经过模型）
    if (plainContent.startsWith('/')) {
      if (!isOwner) {
        if (/^\/role\b/.test(plainContent)) {
          auditOwner('role.switch', {
            actor: auditActor(event.user_id, false),
            rule: 'ownerQQ',
            decision: 'deny',
            ok: false,
            errorCode: 'not-owner',
            ref: { session: key },
          });
        }
        await sendToQQ(key, '管理命令仅管理员可用。');
        return;
      }
      if (plainContent === '/reset' || plainContent === '/new') {
        // 2026-11-28 用户要求：删会话功能已移除。这两个命令原本会归档会话并清掉映射，
        // 现在只回一句提示，什么都不删（历史保留）。
        try { await sendToQQ(key, '删会话的功能已经关掉了，我不删记录。想重新开始聊直接说话就行。'); } catch {}
        return;
      }
      if (false && (plainContent === '/reset' || plainContent === '/new')) {
        const old = state.sessions[key];
        if (old) {
          sessionEpoch++;
          if (sharedMode()) clearSharedSessionBinding(old);
          delete state.sessions[key];
          modelAppliedSessions.delete(old);
          delete state.sessionPolicies[key];
          reverse.delete(old);
          collectors.delete(old);
          sendToolSucceededSessions.delete(old);
          pendingSendToolCalls.delete(old);
          v2TurnStartAt.delete(old);
          turnLeaseNoted.delete(old);
          toolCallNames.delete(old);
          social.silentTurns.delete(old);
          social.exitingSessions.delete(old);
          const pe = pending.get(key);
          if (pe) {
            clearTimeout(pe.timer);
            cancelPendingEntry(pe).catch(() => {});
          }
          pending.delete(key);
          queued.delete(key);
          queuedHintAt.delete(key);
          sessionPromises.delete(key);
          drainPromptQueue(key, '会话已重置');
          social.recentMessages.delete(key);
          messageMediaStore.delete(key);
          social.pendingSummaries.delete(key);
          social.states.delete(key);
          social.silentContext.delete(key);
          slangWindows.delete(key);
          slangExtractionCooldowns.delete(key);
          slangSubmitTimes.delete(key);
          cancelSocialTimers(key);
          clearSocialV2Timers(key);
          pendingWakeKeys.delete(key);
          wakeConfigUpdatedKeys.delete(key);
          markReadCalledKeys.delete(key);
          wakeConfigMissCount.delete(key);
          forgetAgentToken(key);
          socialV2.conversations.delete(key);
          seenForwardIds.delete(key);
          saveSocialV2State();
          saveState();
          // 与 retireSession 一致：先终止 DSH 侧排队的工作，再归档（归档只隐藏会话）。
          try { await withTimeout(api.stopSessionWork(old), DSH_CONTROL_TIMEOUT_MS, 'stopSessionWork'); }
          catch (error) { log(`⚠️ 停止旧会话失败 ${key}：${error?.message ?? error}；请在 DSH 检查旧任务`); }
          try { await withTimeout(api.workspace.archiveSession({ sessionId: old }), DSH_CONTROL_TIMEOUT_MS, 'archiveSession'); } catch {}
          await sendToQQ(key, '已重置会话，下次消息将开新上下文');
        }
        return;
      }
      if (plainContent === '/status') {
        const rs = readRoleState();
        await sendToQQ(key, `会话 ${state.sessions[key] ?? '未创建'}；白名单 ${allowed(kind, id, cfg) ? '通过' : '拦截'}；角色 ${rs.role ?? '无'}；模式 ${rs.mode}`);
        return;
      }
      if (plainContent === '/role' || plainContent.startsWith('/role ')) {
        const name = sanitizeRoleName(plainContent.slice(5).trim());
        if (!name || name === 'off' || name === 'clear') {
          writeRoleState(null, roleState.mode);
          auditOwner('role.switch', {
            actor: auditActor(event.user_id, true),
            rule: 'ownerQQ',
            decision: 'allow',
            ref: { session: key, role: '(clear)' },
          });
          await sendToQQ(key, '已清除角色，恢复正常人格。');
        } else {
          const roleFile = path.join(ROOT, 'roles', name + '.md');
          if (!fs.existsSync(roleFile)) {
            await sendToQQ(key, `角色「${name}」不存在。角色文件放 qq-bridge/roles/ 目录。`);
          } else {
            writeRoleState(name, roleState.mode);
            auditOwner('role.switch', {
              actor: auditActor(event.user_id, true),
              rule: 'ownerQQ',
              decision: 'allow',
              ref: { session: key, role: name },
            });
            await sendToQQ(key, `已切换角色：${name}。`);
          }
        }
        return;
      }
      if (plainContent === '/silent' || plainContent === '/quiet') {
        writeRoleState(roleState.role, 'silent');
        await sendToQQ(key, '已进入静默模式：群友消息不再回复，仅管理员可对话。');
        return;
      }
      if (plainContent === '/active' || plainContent === '/speak') {
        writeRoleState(roleState.role, 'active');
        await sendToQQ(key, '已退出静默模式，恢复正常回复。');
        return;
      }
      // 其余 / 开头内容照常发给 DSH（DSH 的斜杠命令原样执行，如 /model）
    }

    // 群里被刷屏的 # 短指令（#sl 等）：非主人、不带明确指代的消息直接忽略，
    // 不入未读、不唤醒。普通话题标签（#B站#）不匹配；owner 与 @/引用 一律放行。
    if (kind === 'group' && !isOwner && cfg.socialV2?.ignoreSpamCommands !== false
        && !quoteTargetIsSelf && !isDirectAddress(plainContent, event, kind)
        && isSpamCommandText(plainContent)) {
      if (logThrottled(`ignore-command:${key}`, 10 * 60_000, `[command-spam] 忽略 ${key} 的短指令：${plainContent.slice(0, 40)}`)) {
        appendActivity(`${key} [忽略指令] ${displayName}：${plainContent.slice(0, 80)}（同类 10 分钟内只记一次）`);
      }
      return;
    }

    // 二代仿真模式（reserved2）：唤醒调度
    if (currentMode === 'reserved2') {
      if (kind === 'group' && cfg.fishGuard?.enabled !== false) {
        await ensureFishGroupName(id);
      }
      const sender = displayName;
      appendSocialV2Message(key, sender, textContent, plainContent, quoteTargetIsSelf, isOwner, event.message_id ?? event.msg_id ?? null, mediaList, event.user_id ?? null, extractForwardIds(event.message ?? []));
      // 二代同样收集群聊黑话学习素材（AI 自主提交之外，桥接仍自动提取高频陌生词）
      if (kind === 'group') feedSlangWindow(key, sender, plainContent);
      if (socialV2.paused) {
        appendActivity(`${key} [reserved2] AI 已暂停，消息仅入库不唤醒：${textContent.slice(0, 80)}`);
        return;
      }
      const st = getSocialV2State(key);
      const directed = !senderIsFish && (quoteTargetIsSelf || isDirectAddress(textContent, event, kind));
      // 鱼群保护：同一批 bot 同群时先闭嘴。只影响“自动参与群聊”，
      // 被直接叫到/管理员说话仍可回一句（规则可关）。
      const fish = evaluateConversationFishGuard(key, st, {
        directAddress: directed,
        isOwner,
      });
      if (fish.blocked) {
        appendActivity(`${key} [鱼群保护] 本轮不参与：${fishGuardReasonText(fish) || '保护冷却中'}`);
        log(`[鱼群保护] 跳过唤醒 ${key}：${fishGuardReasonText(fish) || '保护冷却中'}`);
        return;
      }
      if (fish.rawBlocked && fish.bypass) {
        st.fishGuardBypass = { at: Date.now(), until: fish.until, reason: fish.reason, direct: !isOwner, owner: isOwner };
        try { saveSocialV2State(); } catch {}
        if (isOwner && auditOnce('fish-bypass', key, 60_000)) {
          auditOwner('fish.bypass', {
            actor: auditActor(event.user_id, true),
            rule: 'ownerQQ',
            decision: 'allow',
            ref: { session: key },
          });
        }
      }
      // 对方又开口：上次的收尾记录保留，但标记为「已重开」（下次提示词会说是新的开始）。
      noteClosureReopenV2(key, st, {
        plain: plainContent, text: textContent,
        quoteSelf: quoteTargetIsSelf, directAddress: directed, media: mediaList,
      });
      if (!st.bootstrapSent) {
        st.bootstrapSent = true;
        saveSocialV2State();
        scheduleWakeV2(key, 'bootstrap');
      } else {
        let reason = evaluateWakeTriggerV2(key, st, event, kind, textContent, plainContent, quoteTargetIsSelf);
        // 深潜中被人 @/引用/指定成员叫到：先恢复冒泡前的唤醒配置。
        if (st.proactiveDive && reason && (reason === 'atMention' || reason.startsWith('speaker:'))) {
          restoreProactiveWake(key, st, reason);
        }
        // scope=all（2026-11-21 用户要求）：群里每一条消息都进判定器；
        // 旧触发规则只当作标签，没命中就按 anyMessage 走，不再由它们决定醒不醒。
        if (gateScope() === 'all' && kind === 'group' && (!reason || reason === 'probability')) reason = 'anyMessage';
        if (reason) {
          // 收尾后的软冷却只压普通概率唤醒；all 模式交给判定器决定，不受冷却压制。
          if (gateScope() !== 'all' && closureSuppressesWake(st.closure, reason, Date.now())) {
            appendActivity(`${key} [收尾] 冷却中，跳过 ${reason} 唤醒：${textContent.slice(0, 60)}`);
            log(`[收尾] ${key} 冷却中，跳过 ${reason} 唤醒`);
          } else {
            // 判定器不在这里插队：合并窗口收口、真正要唤醒前再复核（见 scheduleWakeV2 的定时器），
            // 既不阻塞消息入库，也能用到升级后的最终唤醒原因。
            scheduleWakeV2(key, reason);
          }
        }
      }
      appendActivity(`${key} [reserved2] 消息已入未读：${textContent.slice(0, 80)}`);
      return;
    }

    // 黑话学习素材：只从群聊普通消息进入滚动窗口（命令/角色控制语不学；只学当前消息自己的文字，不学引用原文）
    if (kind === 'group') {
      feedSlangWindow(key, event.sender?.card || event.sender?.nickname || String(event.user_id), plainContent);
    }

    // 鱼群保护：chat / reserved 模式也走同一套判定（reserved2 在下面的分支里单独拦）。
    if (kind === 'group' && !isOwner && cfg.fishGuard?.enabled !== false
        && (currentMode === 'chat' || currentMode === 'reserved')) {
      await ensureFishGroupName(id);
      const directed = !senderIsFish && (quoteTargetIsSelf || isDirectAddress(textContent, event, kind));
      const st = getSocialV2State(key);
      const fish = evaluateConversationFishGuard(key, st, {
        messages: fishChatWindows.get(key) ?? [],
        directAddress: directed,
        isOwner: false,
      });
      if (fish.blocked) {
        appendActivity(`${key} [鱼群保护] 本轮不参与：${fishGuardReasonText(fish) || '保护中'}`);
        log(`[鱼群保护] 跳过群聊回复 ${key}：${fishGuardReasonText(fish) || '保护中'}`);
        return;
      }
      // 2026-10-23 修：以前这里只放行“接收”，发送时 fishGuardSendBlock 会重新判一次；
      // chat / reserved 模式的 unread 可能已被读掉，直呼证据消失 → 又被硬拦。
      // 和 reserved2 一样落一个 10 分钟 bypass，发送时才能真的回那一句。
      if (fish.rawBlocked && fish.bypass) {
        st.fishGuardBypass = { at: Date.now(), until: fish.until, reason: fish.reason, direct: directed, owner: false };
        try { saveSocialV2State(); } catch {}
      }
    }

    // 角色扮演提示注入（仅注入给 agent，不影响群友之间的正常对话语义）
    const roleHint = currentRoleHint(key);

    // 最近聊天上下文：先取「当前消息之前」的窗口，再把当前消息记进窗口。
    const recentBlock = currentMode === 'chat' ? buildRecentChatBlock(key) : '';
    recordRecentChat(
      key,
      `${event.sender?.card || event.sender?.nickname || String(event.user_id)}(${String(event.user_id)})`,
      textContent
    );

    // 生物钟（chat 模式）：离线时只回应「明确叫它」的消息，其余只记录不接话。
    // 在线时行为和以前一样，照常回消息。
    if (currentMode === 'chat' && kind === 'group' && !isOwner && cfg.chat?.presence?.enabled !== false) {
      const st = presenceState(key);
      // 只要这条消息 @ 的是别人，就不算「叫醒我」——避免群里 @ 别的机器人时把自己叫起来
      const segs0 = Array.isArray(event?.message) ? event.message : [];
      const selfId0 = String(event?.self_id ?? '');
      const atOther0 = segs0.some((seg) => {
        if (seg?.type !== 'at') return false;
        const qq = String(seg.data?.qq ?? '');
        return qq !== '' && qq !== 'all' && qq !== selfId0;
      });
      const called = !atOther0 && (quoteTargetIsSelf || isDirectAddress(textContent, event, kind));
      if (called) {
        if (!st.online) log(`[生物钟] 被叫醒 ${key}`);
        wakePresence(key);
      } else if (!st.online) {
        appendActivity(`${key} [生物钟] 离线中，未接话：${textContent.slice(0, 50)}`);
        log(`[生物钟] 离线，跳过 ${key}（${plainContent.slice(0, 40)}）`);
        return;
      }
    }

    // 群聊「别人之间的对话」判定（chat 模式）：
    // 只有**明确指向别人**才算——@ 了别人，或者引用回复的是别人的消息。
    // 其余消息（包括普通闲聊、没叫名字的发言）一律正常回复，保持参与度。
    // 判定为「在跟别人说话」时，默认不插话，仅按概率附和；附和时提示它可以只输出 [SILENT]。
    // 关闭方式：config.json → chat.addressFilter.enabled = false
    let chimeInHint = '';
    if (currentMode === 'chat' && kind === 'group' && !isOwner && cfg.chat?.addressFilter?.enabled !== false) {
      const segs = Array.isArray(event?.message) ? event.message : [];
      const selfId = String(event?.self_id ?? '');
      const atOther = segs.some((seg) => {
        if (seg?.type !== 'at') return false;
        const qq = String(seg.data?.qq ?? '');
        return qq !== '' && qq !== 'all' && qq !== selfId;
      });
      const quotesOther = !quoteTargetIsSelf && String(textContent ?? '').includes('[引用');
      if (atOther || quotesOther) {
        const silenceP = Math.max(0, Math.min(1, Number(cfg.chat?.addressFilter?.silenceWhenAddressedToOther ?? 0.4)));
        const senderName = event.sender?.card || event.sender?.nickname || String(event.user_id);
        if (Math.random() < silenceP) {
          appendActivity(`${key} 别人之间在聊（@或引用别人），未接话：${textContent.slice(0, 60)}`);
          log(`群聊在叫别人，跳过 ${key}（${senderName}：${plainContent.slice(0, 40)}）`);
          return;
        }
        chimeInHint = '【注意：这条消息像是在跟另一个人说话（@ 或引用的是别人）。但如果结合上面的记录看，它其实是在说你（比如用「她」指你、或者在议论你），那就当成在跟你说话，正常回应。真没什么想附和的话，就只输出 [SILENT]，别抢话。】\n';
        log(`群聊在叫别人，随机附和 ${key}（${senderName}：${plainContent.slice(0, 40)}）`);
      }
    }

    // 合体插件：只把“真正进入正常处理的群消息”写进公开 feed。
    // 私信、命令、静默模式、审批回答都不会到这里；后续的隐私过滤在插件侧完成。
    if (kind === 'group' && plainContent && !plainContent.startsWith('/')) {
      appendPublicFeed({
        groupId: String(event.group_id ?? id),
        senderId: String(event.user_id ?? ''),
        senderName: String(event.sender?.card || event.sender?.nickname || event.user_id || ''),
        text: plainContent,
        isOwner,
      });
    }

    // 群聊里带发送者信息，私聊不用；角色提示注入到消息开头（agent 可见）；
    // 管理员消息带身份标记（供 agent 识别，但其权限仍受工具面硬限制）
    // 发送者后面必须带 QQ 号：人格卡里的「称呼表」是按 QQ 号映射的，
    // 只给昵称的话模型根本对不上号（曾出现「表里写 omm，实际却叫阿零」）。
    const senderLabel = `${event.sender?.card || event.sender?.nickname || String(event.user_id)}(${String(event.user_id)})`;
    // 群友提到 B 站 / 视频 / 某次看片时，按关键词从完整记忆里捞几条相关细节，
    // 和常驻的「B站记忆简报」互补：简报给身份和最近见闻，检索给具体那次。
    const biliRecall = cfg.biliBridge?.enabled && cfg.biliBridge?.memory?.enabled !== false
      ? biliMemory.recallBlock(textContent)
      : '';
    const promptText = recentBlock + (roleHint ? roleHint + '\n\n' : '') + (biliRecall ? biliRecall + '\n\n' : '') + chimeInHint
      + (isOwner ? ownerMessageTag() : '')
      + peerAliasTagV2(key, isOwner)
      + senderLabel + '：' + textContent
      + mediaHintFor(key, messageRef, mediaList);

    appendActivity(`${key} ${isOwner ? '管理员' : '群友'} ${event.sender?.nickname || event.user_id}：${textContent.slice(0, 80)}`);

    // 仿真群友模式：reserved 走状态机（观望/活跃/试探/退场）
    if (isSocialEnabled()) {
      const sender = kind === 'group' ? (event.sender?.card || event.sender?.nickname || String(event.user_id)) : '私聊';
      appendRecentMessage(key, sender, textContent, plainContent, quoteTargetIsSelf, isOwner, mediaList, messageRef); // AI 始终感知
      const st = socialState(key);

      // 退场中：收尾发言发出前不再接话，新消息进入摘要
      if (st.phase === 'exiting') {
        appendSummary(key, sender, textContent, plainContent, isOwner, mediaList, messageRef);
        log(`社交模式：${key} 退场中，新消息转入摘要`);
        return;
      }

      // 活跃超时：即使群里一直有人说话，到达随机上限后也主动收尾退场
      if (st.phase === 'active' && triggerActiveDurationExit(key, st, Date.now())) {
        appendSummary(key, sender, textContent, plainContent, isOwner, mediaList, messageRef);
        log(`社交模式：${key} 活跃超时退场中，新消息转入摘要`);
        return;
      }

      // 活跃 / 试探中：有新消息 → 保持活跃（或从试探回到活跃）
      if (st.phase === 'active' || st.phase === 'probing') {
        st.phase = 'active';
        st.lastActiveMessageAt = Date.now();
        st.probeDeadline = 0;
        // 私聊：发给你就是叫你，直接即时投递，不等轮询、不参与沉默
        if (kind === 'private') {
          const biliRecall = cfg.biliBridge?.enabled && cfg.biliBridge?.memory?.enabled !== false
            ? biliMemory.recallBlock(textContent)
            : '';
          const promptText = `${roleHint ? roleHint + '\n\n' : ''}${biliRecall ? biliRecall + '\n\n' : ''}${isOwner ? ownerMessageTag() : ''}${peerAliasTagV2(key, isOwner)}${textContent}${mediaHintFor(key, messageRef, mediaList)}`;
          scheduleSocialReply(
            key, promptText,
            Number(cfg.social?.activeReplyDelayMinMs ?? 2000),
            Number(cfg.social?.activeReplyDelayMaxMs ?? 8000),
            '私聊即时回应',
            false,
            mediaList
          );
          log(`社交模式：${key} 私聊活跃中收到消息，即时投递`);
          return;
        }
        log(`社交模式：${key} 活跃中收到消息，等待批量检测`);
        return;
      }

      // 启动阶段（观望）：触发条件 ① 明确对 AI 说（含引用机器人自己） ② 普通消息小概率
      // 指向性判断只基于当前消息自己的文字，不把引用原文算作“在叫 AI”
      const direct = isDirectAddress(plainContent, event, kind) || quoteTargetIsSelf;
      // 普通消息：先按原来的 triggerProbability 掷一次（既有体系不变），
      // 掷中之后再让判定器复核一句——概率高但都是闲聊时，靠它把明显不值得开的那轮省掉。
      let randomTrigger = Math.random() < Number(cfg.social?.triggerProbability ?? 0.15);
      if (!direct && randomTrigger) {
        randomTrigger = (await gateShouldWake(key, st, 'probability', {
          text: plainContent,
          history: textContent,
          senderName: sender,
          senderId: String(event.user_id ?? event.sender?.user_id ?? ''),
          direct,
        })) !== 'no';
        if (!randomTrigger) {
          log(`[gate] 社交模式：${key} 概率触发被判定器否掉（${sender}：${plainContent.slice(0, 40)}）`);
        }
      }
      if (!direct && !randomTrigger) {
        appendSummary(key, sender, textContent, plainContent, isOwner, mediaList, messageRef);
        log(`社交模式：观望中未触发 ${key}（${sender}：${plainContent.slice(0, 40)}）`);
        return;
      }

      // 触发成功：进入活跃，贴最近上下文 + 当前消息 + 人格（仅此一次），让 AI 回复
      enterActive(key);
      const roleHint = currentRoleHint(key);
      const currentLine = (isOwner && kind === 'private') ? `${ownerMessageTag()}${sender}：${textContent}` : `${sender}：${textContent}`;
      const directionHint = textContent.includes('[引用') ? DIRECTION_HINT + '\n' : '';
      const replyInstruction = direct
        ? `请回复消息。\n${directionHint}${SPACE_SPLIT_HINT}`
        : `请根据情况决定是否回复。如果不需要回应、想潜水/不接话，请只输出 ${SILENT_MARKER}；否则正常回复。\n${directionHint}${SPACE_SPLIT_HINT}`;
      const biliRecall = cfg.biliBridge?.enabled && cfg.biliBridge?.memory?.enabled !== false
        ? biliMemory.recallBlock(textContent)
        : '';
      const promptText = `${roleHint ? roleHint + '\n\n' : ''}${biliRecall ? biliRecall + '\n\n' : ''}【群聊上下文】\n${buildContextBlock(key)}\n【当前消息】${currentLine}${mediaHintFor(key, messageRef, mediaList)}\n\n${replyInstruction}`;
      if (isOwner && kind === 'private') {
        log(`社交模式：管理员私聊触发，立即投递 ${key}`);
        await deliverPrompt(key, promptText, { media: mediaList });
      } else {
        scheduleSocialReply(
          key, promptText,
          Number(cfg.social?.activeReplyDelayMinMs ?? 2000),
          Number(cfg.social?.activeReplyDelayMaxMs ?? 8000),
          '触发进入活跃',
          false,
          mediaList
        );
      }
      return;
    }

    // DSH 重启容错：DSH 不可用时消息入队（不丢），恢复后自动补投
    if (!dshReady) {
      const items = queued.get(key) ?? [];
      if (items.length >= QUEUE_MAX) {
        items.shift();
        log(`队列满（${QUEUE_MAX}），丢弃最旧消息 (${key})`);
      }
      items.push({ promptText, media: mediaList });
      queued.set(key, items);
      const now = Date.now();
      if ((queuedHintAt.get(key) ?? 0) + QUEUE_HINT_COOLDOWN_MS < now) {
        queuedHintAt.set(key, now);
        await sendToQQ(key, '⏳ 系统服务重启中，消息已排队，恢复后自动处理。');
      }
      log(`DSH 不可用，消息入队 (${key})`);
      return;
    }

    let sessionId;
    try {
      sessionId = await ensureSession(key);
      // 共享会话：记住这一轮属于哪个 QQ 会话，事件回流时按它归属
      activeKeyBySession.set(sessionId, key);
    } catch (error) {
      if (String(error?.message ?? error).includes('会话创建期间已重置')) {
        enqueueForRetry(key, promptText, { media: mediaList });
        return;
      }
      throw error;
    }
    // 记录「这次是谁在跟她说话」：文件/截图工具是主人专属，guard 在插件进程里
    // 拿不到 QQ 消息，只能靠这个文件把 sessionId → 最近发言人 QQ 对起来。
    try {
      const stx = getSocialV2State(key);
      const candidates = [...(stx.unread ?? []), ...(stx.recentMessages ?? [])]
        .filter((m) => m && m.userId != null)
        .sort((a, b) => (Number(a.seq) || 0) - (Number(b.seq) || 0));
      const last = candidates[candidates.length - 1];
      const qq = String(last?.userId ?? '').replace(/\D/g, '');
      recordWakeRequester(sessionId, key, qq);
    } catch { /* 记录失败不影响投递 */ }
    let content = [{ type: 'text', text: withAlignmentContext(key, withSlangContext(promptText)) }];
    if (Array.isArray(mediaList) && mediaList.length > 0) {
      const imageParts = await resolveMediaList(mediaList);
      content = [{ type: 'text', text: withAlignmentContext(key, withSlangContext(promptText)) }, ...imageParts];
    }
    if (!isCurrentSession(key, sessionId)) throw new Error('投递前会话已重置或权限已变化');
    const accepted = await api.sessions.prompt({
      sessionId,
      mode: 'queue',
      content
    });
    if (!accepted.result.ok) {
      const errText = `${accepted.result.error.code}: ${accepted.result.error.message}`;
      const safeErrText = shouldAuditKey(key) && SENSITIVE_RE.test(errText) ? '（含敏感信息，已隐藏）' : errText;
      log(`⚠️ 消息未被接受 (${key})：${safeErrText}`);
      return;
    }
    if (accepted.result.value.command) {
      // 斜杠命令直接有结果，不走模型
      if (accepted.result.value.command.text) await auditAndSend(key, mdToPlain(accepted.result.value.command.text));
      return;
    }
    if (cfg.ackMessage && currentMode !== 'reserved2') await sendToQQ(key, cfg.ackMessage);
    log(`已投递 ${key}: ${promptText.slice(0, 80)}${promptText.length > 80 ? '…' : ''}`);
  }

  return { handleIncoming };
}
