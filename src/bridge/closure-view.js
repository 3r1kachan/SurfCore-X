// 收尾判断（阶段 3-7）：从 src/bridge.js 的 main() 搬出的「读侧 + 重开记账」四件套。
//
// 判定本身是 src/conversation-closure.js 的纯函数；这里只负责：
//   取当前会话状态 → 按配置算评估 → 生成唤醒用的收尾提示行 → 有人接话时把收尾状态重开。
// 边界：close 不是潜水 —— 不改 wakeConfig，也不走 preSleepWaitBlockedV2。
// 活变量 cfg 走 getter（收尾配置可能被操作者热改）。

export function createClosureView(deps = {}) {
  const {
    getCfg,
    getSocialV2State,
    normalizeClosureConfig,
    assessConversationClosure,
    closurePromptBlock,
    classifyMessage,
    reopenClosure,
  } = deps;
  for (const [name, value] of Object.entries({
    getCfg, getSocialV2State, normalizeClosureConfig, assessConversationClosure,
    closurePromptBlock, classifyMessage, reopenClosure,
  })) {
    if (typeof value === 'undefined') throw new Error(`收尾视图缺少依赖：${name}`);
  }

  function closureConfigV2() {
    return normalizeClosureConfig(getCfg().socialV2?.closure ?? {});
  }

  function assessClosureV2(key, st) {
    if (!st) st = getSocialV2State(key);
    return assessConversationClosure({
      key,
      kind: String(key ?? '').startsWith('private:') ? 'private' : 'group',
      messages: st.recentMessages,
      unread: st.unread,
      now: Date.now(),
      lastAiReplyAt: st.lastAiReplyAt,
      lastIncomingAt: st.lastIncomingAt,
      activeTopics: st.activeTopics,
      pendingThoughts: st.pendingThoughts,
      config: closureConfigV2(),
    });
  }

  function closurePromptLineV2(key, st) {
    const config = closureConfigV2();
    if (!config.enabled || !config.promptInWake) return '';
    const assessment = assessClosureV2(key, st);
    return closurePromptBlock(assessment, { record: st?.closure ?? null, now: Date.now(), config });
  }

  function noteClosureReopenV2(key, st, { plain, text, quoteSelf = false, directAddress = false, media = [] } = {}) {
    if (!st?.closure) return false;
    const cls = classifyMessage({
      plain: plain ?? text, text: text ?? plain,
      quoteSelf, atSelf: directAddress, media,
    });
    const isPrivate = String(key ?? '').startsWith('private:');
    const reopen = isPrivate || directAddress || quoteSelf || ['question', 'request', 'ending'].includes(cls.kind);
    if (!reopen) return false;
    st.closure = reopenClosure(st.closure, { reason: cls.kind, now: Date.now() });
    return true;
  }

  return { closureConfigV2, assessClosureV2, closurePromptLineV2, noteClosureReopenV2 };
}
