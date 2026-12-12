// 唤醒闸门（gate）域：把「要不要接这批未读」的判定从 src/bridge.js 的 main() 搬出。
//
// 阶段 3-5。这里接管了三份原本散在 main() 的可变状态：
//   gateInstance（判定器实例）、gateInFlight（是否有判定在跑）、gateChain（判定串行链）。
// 它们现在只在本模块内可变，外部只能读（gateInFlightNow()）。
//
// 依赖一律由 main() 注入，且涉及配置/预设清单的一律用访问器，避免 TDZ 与旧快照。

export function createGateDomain(deps = {}) {
  const {
    getCfg,
    getPresetIds,
    getNeverReasons,
    getGateableReasons,
    normalizeGateConfig,
    assertJudgePreset,
    createWakeGate,
    ensureGateSession,
    waitLearnerTurn,
    getApi,
    log,
  } = deps;

  for (const [name, value] of Object.entries({
    getCfg, getPresetIds, getNeverReasons, getGateableReasons,
    normalizeGateConfig, assertJudgePreset, createWakeGate, ensureGateSession, waitLearnerTurn, getApi, log,
  })) {
    if (typeof value === 'undefined') throw new Error(`闸门域缺少依赖：${name}`);
  }

  let gateInstance = null;
  let gateInFlight = false;
  let gateChain = Promise.resolve();

  function gateCfg() {
    const gate = normalizeGateConfig(getCfg().social?.gate);
    // scope=all：连 @ / 引用她的消息也交给判定器（判定器默认 YES，但要有机会判 NO），
    // 预筛的 bypassOnMention 在这里关掉，否则 @ 会绕过判定直接醒。
    if (gate.scope === 'all') gate.bypassOnMention = false;
    return gate;
  }

  function gateInstanceFor() {
    const gate = gateCfg();
    if (!gate.enabled) return null;
    if (gateInstance) return gateInstance;
    // 预设清单是 let 声明、稍后才填，这里用 try 兜住 TDZ：启动瞬间读不到就当作「清单未知」。
    let available = [];
    try { available = Array.isArray(getPresetIds()) ? getPresetIds() : []; } catch { available = []; }
    const check = assertJudgePreset(gate, available);
    if (!check.ok) {
      log(`[gate] 判定器未启用：${check.reason}`);
      return null;
    }
    gateInstance = createWakeGate({
      cfg: gate,
      logger: (...args) => log(...args),
      judge: ({ prompt, timeoutMs }) => {
        // 串行化：判定会话一次只跑一个 turn，前一条跑完再判下一条。
        const run = async () => {
          gateInFlight = true;
          let sessionId;
          try {
            sessionId = await ensureGateSession();
            const res = await getApi().sessions.prompt({ sessionId, mode: 'queue', content: [{ type: 'text', text: prompt }] });
            if (!res?.result?.ok) {
              throw new Error(`gate prompt 被拒：${res?.result?.error?.code ?? 'unknown'}`);
            }
            try {
              return await waitLearnerTurn(sessionId, timeoutMs);
            } catch (error) {
              // 超时不要把还在跑的 turn 留着（DSH 会重试 5 次、约 70 秒），否则后面的判定永久排队。
              if (/超时/.test(String(error?.message ?? error))) {
                getApi().cancelTurn(sessionId, { timeoutMs: 5000 }).catch(() => {});
              }
              throw error;
            }
          } finally {
            gateInFlight = false;
          }
        };
        const next = gateChain.then(run, run);
        gateChain = next.catch(() => {});
        return next;
      },
    });
    log(`[gate] 判定器已启用（模式 ${gate.mode}，preset ${gate.preset}）`);
    return gateInstance;
  }

  function gateScope() {
    const gate = gateCfg();
    if (!gate.enabled) return 'plain';
    return gate.scope === 'all' ? 'all' : 'plain';
  }

  function gateApplies(reason) {
    const base = String(reason ?? '').split(':')[0];
    if (gateScope() === 'all') return !getNeverReasons().has(base);
    return getGateableReasons().has(base);
  }

  /**
   * 判定这批未读要不要接。返回 'yes' | 'no'。
   *
   * 判定器不是另一套唤醒机制，只是把 evaluateWakeTriggerV2 已判出的「普通消息」再复核一次。
   * 判成 NO 时**不丢消息**：消息在入未读时就已落库，下次真正唤醒会把它带进快照。
   * shadow 模式永远返回 'yes'（只写日志），enforce 才真的拦。
   * 任何异常/超时都 fail-open：宁可多接一句，也不要她突然不理人。
   */
  async function gateShouldWake(key, st, reason, overrides = {}) {
    const gate = gateInstanceFor();
    if (!gate) return 'yes';
    if (!gateApplies(reason)) return 'yes';
    if (overrides.direct === true && gateScope() !== 'all') return 'yes'; // plain 模式：被点名/引用自己必接
    const unread = Array.isArray(st?.unread) ? st.unread : [];
    const textOf = (m) => String(m?.text ?? m?.raw ?? m?.plain ?? '').trim();
    const latest = unread.length ? (unread[unread.length - 1] ?? {}) : {};
    const text = String(overrides.text ?? (unread.length ? textOf(latest) : '')).trim();
    if (!text) return 'yes';
    const senderName = String(overrides.senderName ?? latest.sender ?? latest.card ?? latest.nickname ?? latest.userId ?? '');
    const senderId = String(overrides.senderId ?? latest.userId ?? '');
    const history = unread.length
      ? unread.slice(-12).map((m) => `${String(m?.sender ?? m?.userId ?? '?')}：${textOf(m)}`).join('\n')
      : String(overrides.history ?? '');
    let verdict;
    try {
      verdict = await gate.decide({
        key, text, history, senderName, senderId,
        mentioned: overrides.direct === true || overrides.mentioned === true,
        replyToMe: overrides.replyToMe === true,
      });
    } catch (error) {
      log('[gate] 判定异常，按接处理：', error?.message ?? error);
      return 'yes';
    }
    const tag = verdict.reason ? `${verdict.source}/${verdict.reason}` : verdict.source;
    log(`[gate] ${key} → ${verdict.decision}（${tag}，${verdict.elapsedMs}ms，模式 ${gate.cfg.mode}，原因 ${reason}）`);
    if (gate.cfg.mode !== 'enforce') return 'yes';
    return verdict.decision === 'no' ? 'no' : 'yes';
  }

  return {
    gateCfg,
    gateInstanceFor,
    gateScope,
    gateApplies,
    gateShouldWake,
    gateInFlightNow: () => gateInFlight,
    resetGateInstance: () => { gateInstance = null; },
  };
}
