// 会话状态落盘/加载（阶段 3-7）：从 src/bridge.js 的 main() 搬出 loadSocialV2State / saveSocialV2State。
//
// 两条不变式（都是血泪）：
//   1. 加载期间**别的进程**可能改写过文件 → 回写前比对 (size:mtimeMs) 指纹，指纹变了就跳过回写，
//      否则会静默吞掉另一个桥接实例刚更新的读水位/唤醒时间/转发 id。
//   2. 黑名单（deny.users）在加载时就要清掉入站缓存（unread + recentMessages），
//      否则「拉黑前堆积的消息」会在下一次唤醒时被当成新消息回应，看起来像黑名单没生效。
//
// 落盘侧按字段白名单 + 条数上限写（未读 100 / 上下文 200 / 唤醒时间 200 / 发送时间 500 / 转发 id 1000），
// 内存态里的定时器句柄（pendingWakeTimer 等）绝不落盘。

export function createSocialStore(deps = {}) {
  const {
    fs,
    file,
    readJsonSafe,
    atomicWriteJson,
    getSocialV2,
    getSeenForwardIds,
    getCfg,
    crypto,
    sanitizeForwardId,
    normalizeClosureRecord,
    defaultWakeConfig,
    pickWakeTriggers,
    normalizeSpeakerIds,
    refreshDefaultWakeConfig,
    rememberAgentToken,
    ensureWakeable,
    scheduleProactiveCheck,
  } = deps;
  for (const [name, value] of Object.entries({
    fs, file, readJsonSafe, atomicWriteJson, getSocialV2, getSeenForwardIds, getCfg, crypto,
    sanitizeForwardId, normalizeClosureRecord, defaultWakeConfig, pickWakeTriggers, normalizeSpeakerIds,
    refreshDefaultWakeConfig, rememberAgentToken, ensureWakeable, scheduleProactiveCheck,
  })) {
    if (typeof value === 'undefined') throw new Error(`会话落盘缺少依赖：${name}`);
  }

  function fileStampOf() {
    try {
      const s = fs.statSync(file);
      return `${s.size}:${s.mtimeMs}`;
    } catch {
      return null;
    }
  }

  function loadSocialV2State() {
    const cfg = getCfg();
    const socialV2 = getSocialV2();
    try {
      // 记下读取时刻的文件指纹。加载末尾会统一落盘一次（为了让 ensureWakeable 中途的改动不丢），
      // 但如果这期间别的进程已经写过这个文件，我们手上的内存态就是旧的 —— 再写回去等于覆盖对方。
      const fileStamp = fileStampOf();
      const raw = readJsonSafe(file, null);
      socialV2.paused = raw?.paused === true;
      if (raw && typeof raw.conversations === 'object') {
        const seenTokens = new Set();
        for (const [key, val] of Object.entries(raw.conversations)) {
          if (!val || typeof val !== 'object') continue;
          if (!/^(group|private):\d+$/.test(key)) continue;
          const defaultWc = defaultWakeConfig();
          let agentToken = String(val.agentToken || crypto.randomBytes(16).toString('hex'));
          if (!agentToken || seenTokens.has(agentToken)) {
            agentToken = crypto.randomBytes(16).toString('hex');
          }
          seenTokens.add(agentToken);
          const st = {
            wakeConfig: {
              ...defaultWc,
              ...(val.wakeConfig ?? {}),
              // 加载时也按已知字段过滤：旧状态文件里可能残留任意键（见 WAKE_TRIGGER_KEYS）。
              triggers: pickWakeTriggers((val.wakeConfig?.triggers) ?? {}, defaultWc.triggers),
            },
            recentMessages: Array.isArray(val.recentMessages) ? val.recentMessages : [],
            unread: Array.isArray(val.unread) ? val.unread : [],
            lastWakeReason: String(val.lastWakeReason ?? ''),
            lastAiReplyAt: Number(val.lastAiReplyAt) || 0,
            lastActionAt: Number(val.lastActionAt) || 0,
            agentToken,
            bootstrapSent: !!val.bootstrapSent,
            wakeTimes: Array.isArray(val.wakeTimes) ? val.wakeTimes : [],
            sendTimes: Array.isArray(val.sendTimes) ? val.sendTimes : [],
            stickerCollectTimes: Array.isArray(val.stickerCollectTimes) ? val.stickerCollectTimes : [],
            pendingWakeTimer: null,
            sleepTimer: null,
            replyCheckTimer: null,
            proactiveTimer: null,
            lastIncomingAt: Number(val.lastIncomingAt) || 0,
            // 上线补历史的水位：上次补历史见到的最新远端时间 + 上次检查时间。
            lastHistoryMessageTime: Number(val.lastHistoryMessageTime) || 0,
            lastHistoryCheckedAt: Number(val.lastHistoryCheckedAt) || 0,
            lastHistoryCatchup: (val.lastHistoryCatchup && typeof val.lastHistoryCatchup === 'object')
              ? val.lastHistoryCatchup : null,
            preSleepWaitSatisfiedAt: Number(val.preSleepWaitSatisfiedAt) || 0,
            preSleepWaitObservedAt: Number(val.preSleepWaitObservedAt) || 0,
            preSleepWaitAccumMs: Number(val.preSleepWaitAccumMs) || 0,
            lastUnreadSeq: Number(val.lastUnreadSeq) || 0,
            lastReadThroughSeq: Number.isSafeInteger(val.lastReadThroughSeq) && val.lastReadThroughSeq >= 0
              ? Math.min(val.lastReadThroughSeq, Number(val.lastUnreadSeq) || 0) : 0,
            modelSeenSeqs: new Set(),
            activeTopics: Array.isArray(val.activeTopics) ? val.activeTopics : [],
            pendingThoughts: Array.isArray(val.pendingThoughts) ? val.pendingThoughts : [],
            memberImpressions: (() => {
              const rawImp = (val.memberImpressions && typeof val.memberImpressions === 'object') ? val.memberImpressions : {};
              const clean = {};
              for (const [k, v] of Object.entries(rawImp)) {
                if (['__proto__', 'constructor', 'prototype'].includes(k)) continue;
                clean[k] = v;
              }
              return clean;
            })(),
            // 上次自然收尾：跨重启保留，才是「结束是下次更好的开始」。
            closure: normalizeClosureRecord(val.closure, cfg.socialV2?.closure),
            // 鱼群保护的冷却/直呼放行/触发记录要跨桥接重启保留，否则每次重启都失忆。
            fishGuard: (val.fishGuard && typeof val.fishGuard === 'object') ? val.fishGuard : undefined,
            fishGuardBypass: (val.fishGuardBypass && typeof val.fishGuardBypass === 'object') ? val.fishGuardBypass : undefined,
            lastFishGuard: (val.lastFishGuard && typeof val.lastFishGuard === 'object') ? val.lastFishGuard : undefined,
            fishGuardLog: (Array.isArray(val.fishGuardLog) ? val.fishGuardLog : [])
              .filter((x) => x && typeof x === 'object')
              .slice(-30),
          };
          // 拉黑之后，他拉黑前堆在未读/最近上下文里的消息也不能再喂给模型。
          {
            const blocked = new Set((cfg.deny?.users ?? []).map(String));
            if (blocked.size) {
              const before = st.unread.length + st.recentMessages.length;
              st.unread = st.unread.filter((m) => !blocked.has(String(m?.userId ?? '')));
              st.recentMessages = st.recentMessages.filter((m) => !blocked.has(String(m?.userId ?? '')));
              const removed = before - st.unread.length - st.recentMessages.length;
              if (removed > 0) {
                // eslint-disable-next-line no-console
                (deps.log ?? console.log)(`[黑名单] ${key} 启动时清掉 ${removed} 条来自 deny.users 的未读/上下文（积压不再喂给模型）`);
              }
            }
          }
          // 旧状态/异常状态里的指定成员名单也统一归一化，防止 "null"/非法值污染。
          if (st.wakeConfig?.triggers && typeof st.wakeConfig.triggers === 'object') {
            st.wakeConfig.triggers.speakerIds = normalizeSpeakerIds(st.wakeConfig.triggers.speakerIds);
            if (key.startsWith('private:')) st.wakeConfig.triggers.speakerIds = [];
          }
          // 仍使用默认唤醒配置的会话，在重启加载时同步到当前推荐/默认参数。
          refreshDefaultWakeConfig(st);
          rememberAgentToken(key, st.agentToken);
          socialV2.conversations.set(key, st);
          // 重启后从已持久化的消息与 seenForwardIds 字段重建「本会话见过的 forward id」。
          {
            const rebuilt = new Set();
            if (Array.isArray(val.seenForwardIds)) {
              for (const fid of val.seenForwardIds) {
                const safe = sanitizeForwardId(fid);
                if (safe) rebuilt.add(safe);
              }
            }
            for (const m of [...(st.recentMessages || []), ...(st.unread || [])]) {
              if (Array.isArray(m?.forwardIds)) {
                for (const fid of m.forwardIds) {
                  const safe = sanitizeForwardId(fid);
                  if (safe) rebuilt.add(safe);
                }
              }
            }
            if (rebuilt.size) getSeenForwardIds().set(key, rebuilt);
          }
          ensureWakeable(st, { skipSave: true, key });
          scheduleProactiveCheck(key);
        }
        // 加载阶段统一落盘一次，避免 ensureWakeable 中途写盘覆盖未加载会话。
        // 但只有在文件仍是「我们读到的那一份」时才写。
        const nowStamp = fileStampOf();
        if (fileStamp !== null && nowStamp !== null && fileStamp !== nowStamp) {
          (deps.log ?? console.log)('⚠️ state/social-v2.json 在本次加载期间被其它进程改写，跳过回写以免覆盖更新的状态（是否误开了第二个桥接实例？）');
        } else {
          saveSocialV2State();
        }
      }
    } catch (error) {
      (deps.log ?? console.log)('读取 socialV2 状态失败:', error?.message ?? error);
    }
  }

  function saveSocialV2State() {
    const socialV2 = getSocialV2();
    const seenForwardIds = getSeenForwardIds();
    try {
      const obj = { paused: socialV2.paused, conversations: Object.create(null) };
      for (const [key, st] of socialV2.conversations) {
        obj.conversations[key] = {
          wakeConfig: st.wakeConfig,
          recentMessages: st.recentMessages.slice(-200),
          unread: st.unread.slice(-100),
          lastWakeReason: st.lastWakeReason,
          lastAiReplyAt: st.lastAiReplyAt,
          lastActionAt: st.lastActionAt,
          agentToken: st.agentToken,
          bootstrapSent: st.bootstrapSent,
          wakeTimes: st.wakeTimes.slice(-200),
          sendTimes: st.sendTimes.slice(-500),
          stickerCollectTimes: Array.isArray(st.stickerCollectTimes) ? st.stickerCollectTimes.slice(-500) : [],
          lastIncomingAt: st.lastIncomingAt || 0,
          lastHistoryMessageTime: st.lastHistoryMessageTime || 0,
          lastHistoryCheckedAt: st.lastHistoryCheckedAt || 0,
          lastHistoryCatchup: st.lastHistoryCatchup && typeof st.lastHistoryCatchup === 'object' ? st.lastHistoryCatchup : null,
          preSleepWaitSatisfiedAt: st.preSleepWaitSatisfiedAt || 0,
          preSleepWaitObservedAt: st.preSleepWaitObservedAt || 0,
          sendFailureStreak: st.sendFailureStreak || 0,
          wakeSuspendedUntil: st.wakeSuspendedUntil || 0,
          lastSendFailureAt: st.lastSendFailureAt || 0,
          channelGateLoggedAt: st.channelGateLoggedAt || 0,
          preSleepWaitAccumMs: st.preSleepWaitAccumMs || 0,
          lastUnreadSeq: st.lastUnreadSeq || 0,
          lastReadThroughSeq: st.lastReadThroughSeq || 0,
          activeTopics: Array.isArray(st.activeTopics) ? st.activeTopics.slice(-50) : [],
          pendingThoughts: Array.isArray(st.pendingThoughts) ? st.pendingThoughts.slice(-50) : [],
          memberImpressions: st.memberImpressions && typeof st.memberImpressions === 'object' ? st.memberImpressions : {},
          // 对话收尾记录：只存结论（收在哪 / 下次怎么接）+ 冷却时间，不存额外消息副本。
          closure: st.closure && typeof st.closure === 'object' ? st.closure : undefined,
          // 鱼群保护状态：冷却、直呼放行、最近触发记录。
          fishGuard: st.fishGuard && typeof st.fishGuard === 'object' ? st.fishGuard : undefined,
          fishGuardBypass: st.fishGuardBypass && typeof st.fishGuardBypass === 'object' ? st.fishGuardBypass : undefined,
          lastFishGuard: st.lastFishGuard && typeof st.lastFishGuard === 'object' ? st.lastFishGuard : undefined,
          fishGuardLog: Array.isArray(st.fishGuardLog) ? st.fishGuardLog.slice(-30) : [],
          seenForwardIds: Array.from(seenForwardIds.get(key) || []).slice(-1000),
        };
      }
      atomicWriteJson(file, obj);
    } catch (error) {
      (deps.log ?? console.log)('保存 socialV2 状态失败:', error?.message ?? error);
    }
  }

  return { loadSocialV2State, saveSocialV2State };
}
