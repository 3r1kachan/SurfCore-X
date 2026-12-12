// 入站记账（阶段 3-7）：从 src/bridge.js 的 main() 搬出 appendSocialV2Message。
//
// 一条入站消息进内存时要同时完成：
//   ①分配单调递增的 seq（未读水位依赖它）②归一化媒体（kind/file/url/faceId/emojiId/summary/subType 一个都不能丢，
//   否则表情会走必然失败的 get_image、20 秒超时）③登记 forward id（有界 1000）④写 recentMessages / unread 并按上限裁剪
//   ⑤清掉「沉睡前已等待」的三个时间戳 ⑥主人说「可以发到群里」时授予 30 分钟隐私放行 ⑦命中话题/参与者就刷新 lastMentionAt
//   ⑧落盘。
//
// 顺序敏感：seq 必须在使用前写回 st，落盘放在最后（一次性写完整条消息）。

export function createSocialAppend(deps = {}) {
  const {
    getCfg,
    getState,
    getSeenForwardIds,
    sanitizeMediaSummary,
    sanitizeForwardId,
    truncateText,
    truncateTextTail,
    isFishName,
    ownerMessageTag,
    getOwnerShareApproveRe,
    grantOwnerPrivacyApproval,
    saveSocialV2State,
  } = deps;
  for (const [name, value] of Object.entries({
    getCfg, getState, getSeenForwardIds, sanitizeMediaSummary, sanitizeForwardId, truncateText,
    truncateTextTail, isFishName, ownerMessageTag, getOwnerShareApproveRe, grantOwnerPrivacyApproval, saveSocialV2State,
  })) {
    if (typeof value === 'undefined') throw new Error(`入站记账缺少依赖：${name}`);
  }

  function appendSocialV2Message(key, sender, textContent, plainContent, quoteTargetIsSelf, isOwner, messageId, media = [], userId = null, forwardIds = []) {
    const cfg = getCfg();
    const st = getState(key);
    const recentLimit = Number(cfg.socialV2?.context?.recentLimit) || 100;
    const unreadLimit = Number(cfg.socialV2?.context?.unreadLimit) || 30;
    // 存储层的归一化不能只留 kind/file/url/faceId：reserved2 的图片/表情工具只从这里的产物取字段。
    const safeMedia = Array.isArray(media) ? media.map((m) => {
      const kind = m?.kind === 'face' ? 'face' : (m?.kind === 'sticker' ? 'sticker' : 'image');
      const item = { kind };
      if (m?.file) item.file = String(m.file);
      if (m?.url) item.url = String(m.url);
      if (m?.faceId) item.faceId = String(m.faceId);
      if (m?.emojiId) item.emojiId = String(m.emojiId);
      if (m?.summary) item.summary = sanitizeMediaSummary(m.summary);
      if (m?.subType) item.subType = String(m.subType);
      return item;
    }).filter((m) => (m.kind === 'face' ? !!m.faceId : !!(m.file || m.url || m.emojiId))) : [];
    const safeForwardIds = (Array.isArray(forwardIds) ? forwardIds : []).map(sanitizeForwardId).filter(Boolean);
    if (safeForwardIds.length) {
      const seenForwardIds = getSeenForwardIds();
      let set = seenForwardIds.get(key);
      if (!set) {
        set = new Set();
        seenForwardIds.set(key, set);
      }
      for (const fid of safeForwardIds) set.add(fid);
      // 有界：最多保留 1000 个最近见过的 forward id
      if (set.size > 1000) {
        for (const old of set) {
          set.delete(old);
          if (set.size <= 1000) break;
        }
      }
    }
    const msg = {
      seq: (st.lastUnreadSeq || 0) + 1,
      messageId: messageId != null ? String(messageId) : null,
      sender,
      userId: userId != null ? String(userId) : null,
      text: truncateText(String(textContent), 200),
      plain: truncateText(String(plainContent ?? textContent), 200),
      tail: truncateTextTail(String(plainContent ?? textContent), 200),
      quoteTargetIsSelf: !!quoteTargetIsSelf,
      isOwner: !!isOwner,
      ownerLabel: isOwner ? `${ownerMessageTag()}管理员（ownerQQ ${cfg.ownerQQ ?? ''}）` : '',
      isSelf: false,
      // 入站时就标记：后续群名/昵称/规则改了也不影响已经发生的判定。
      fish: !isOwner && isFishName(sender, cfg.fishGuard),
      media: safeMedia,
      hasMedia: safeMedia.length > 0,
      forwardIds: safeForwardIds,
      hasForward: safeForwardIds.length > 0,
      time: Date.now(),
    };
    st.lastUnreadSeq = msg.seq;
    st.lastIncomingAt = Date.now();
    st.preSleepWaitSatisfiedAt = 0; // 有新消息进来，之前的「沉睡前已等待/已观察」作废
    st.preSleepWaitObservedAt = 0;
    st.preSleepWaitAccumMs = 0;
    st.recentMessages.push(msg);
    if (st.recentMessages.length > recentLimit) st.recentMessages.splice(0, st.recentMessages.length - recentLimit);
    st.unread.push(msg);
    if (st.unread.length > unreadLimit) st.unread.splice(0, st.unread.length - unreadLimit);
    // 主人在群里/私聊说「可以发到群里」= 授予 30 分钟内可搬运敏感内容。
    if (msg.isOwner && getOwnerShareApproveRe().test(String(plainContent ?? textContent ?? ''))) {
      grantOwnerPrivacyApproval(`主人发言：${String(plainContent ?? '').slice(0, 40)}`);
    }
    const lowerPlain = String(plainContent ?? textContent ?? '');
    for (const t of st.activeTopics || []) {
      if (!t || typeof t !== 'object') continue;
      const topicHit = String(t.text || '').length > 0 && lowerPlain.includes(String(t.text || '').slice(0, 10));
      const participantHit = Array.isArray(t.participants) && t.participants.some((p) => p && lowerPlain.includes(String(p)));
      if (topicHit || participantHit) t.lastMentionAt = Date.now();
    }
    saveSocialV2State();
  }

  // 二代拍一拍事件写入最近/未读消息流，让 AI 能看到「谁拍了拍谁/拍了拍我」。
  // 与普通消息的差别：无媒体、无 forward、带 poke 元数据、seq 同样要单调递增并落盘。
  function appendSocialV2Poke(key, { sender, userId, targetId, targetIsSelf, isOwner = false, groupId = null, action = '', suffix = '' }) {
    const cfg = getCfg();
    const st = getState(key);
    const recentLimit = Number(cfg.socialV2?.context?.recentLimit) || 100;
    const unreadLimit = Number(cfg.socialV2?.context?.unreadLimit) || 30;
    const actor = String(sender || userId || '未知');
    const target = targetIsSelf ? '你' : (String(targetId || '未知'));
    const actionText = action ? String(action) : '拍了拍';
    const suffixText = suffix ? ` ${String(suffix)}` : '';
    const text = `[拍一拍] ${actor} ${actionText} ${target}${suffixText}`.slice(0, 200);
    const msg = {
      seq: (st.lastUnreadSeq || 0) + 1,
      messageId: null,
      sender: actor,
      userId: userId != null ? String(userId) : null,
      text,
      plain: text,
      tail: text,
      kind: 'poke',
      quoteTargetIsSelf: !!targetIsSelf,
      isOwner: !!isOwner,
      ownerLabel: isOwner ? `${ownerMessageTag()}管理员（ownerQQ ${cfg.ownerQQ ?? ''}）` : '',
      isSelf: false,
      media: [],
      hasMedia: false,
      forwardIds: [],
      hasForward: false,
      poke: { targetId: targetId != null ? String(targetId) : null, targetIsSelf: !!targetIsSelf, groupId: groupId != null ? String(groupId) : null },
      time: Date.now(),
    };
    st.lastUnreadSeq = msg.seq;
    st.lastIncomingAt = Date.now();
    st.preSleepWaitSatisfiedAt = 0;
    st.preSleepWaitObservedAt = 0;
    st.preSleepWaitAccumMs = 0;
    st.recentMessages.push(msg);
    if (st.recentMessages.length > recentLimit) st.recentMessages.splice(0, st.recentMessages.length - recentLimit);
    st.unread.push(msg);
    if (st.unread.length > unreadLimit) st.unread.splice(0, st.unread.length - unreadLimit);
    saveSocialV2State();
    return msg;
  }

  return { appendSocialV2Message, appendSocialV2Poke };
}
