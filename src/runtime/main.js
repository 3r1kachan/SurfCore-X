// 桥接主流程（阶段 3.5）：从 src/bridge.js 整块搬出，函数体一字未改。
// 依赖：模块级工具层 ./helpers.js + 各 domain 工厂 ./bridge/*.js
import fs from 'node:fs';
import { discoverSnowLumaConnection, persistSnowLumaEndpoint, persistToken } from '../snowluma-conn.js';
import { classifyVoiceError } from '../voice-diagnostics.js';
import { manualDirCommand } from '../state-acl.mjs';
import { extractForwardIds, sanitizeForwardId, formatForwardResponse } from '../forward.js';
import { buildProvenanceBlock, buildSelfIdentityBlock, selfIdentityPath } from '../self-identity.js';
import { analyzePersona, applyPurposeOutcome, buildPurposePrompt, collectMaterials, deriveDrives, ensurePurposeDay, ensurePurposeSchedule, evaluatePurposeTick, formGoalHypotheses, markPurposeDelivered, markPurposeSkip, minePurposeSeeds, normalizePurposeState, parsePurposeMemo, planNextFire, selectPurpose, summarizePurposeState } from '../purpose-engine.js';
import { resolvePriceTable } from '../model-prices.js';
import { DEFAULT_QQ_FISH_GUARD, appendFishGuardTrigger, assessFishDensity, fishGuardPromptLine, fishGuardReasonText, isFishName } from '../fish-guard.js';
import { assessConversationClosure, classifyMessage, closeGate, closurePromptBlock, closureStatus, closureSuppressesWake, makeClosureRecord, normalizeClosureConfig, normalizeClosureRecord, reopenClosure } from '../conversation-closure.js';
import { adminFromQqConfig, adminMarker, adminPromptBlock } from '../admin-identity.js';
import { isOwnerOnlyFrame, canConsumePending, buildQuestionAnswers } from '../question-answers.js';
import { createTokenLedger } from '../token-ledger.js';
import { createTurnGuard } from '../turn-guard.js';
import { createGateEventStore } from '../gate-events.js';
import { normalizeAllowlist, pickBacklogSessions } from '../allowlist.js';
import { pickPeerAlias, buildPeerAliasTag } from '../callname.js';
import { evaluateWakeBudget, evaluateOutbound, localDayStart } from '../token-guard.js';
import { blockMessage, evaluateBudget, localDayKey, readBudget, readDailyUsage } from '../token-budget.js';
import { createBiliMemory } from '../bili-memory.js';
import { appendMemoryInboxEvent, looksNoteworthyMessage } from '../memory-card.js';
import { activePersonaFile, characterPaths, readCurrentCharacter, readPersonaLayerText } from '../character-persona.js';
import { composePersonaLayers, personaSceneFromKey } from '../persona-layers.js';
import { createContextTelemetry } from '../context-telemetry.js';
import { createBiliDynamicsSync } from '../bili-dynamics.js';
import { createBiliShareScheduler } from '../bili-share-scheduler.js';
import { createBiliCardSender } from '../bili-card.js';
import { fetchVideoInfo } from '../bili-api.js';
import { loadSlang, saveSlang, upsertSlangEntry, buildSlangContext, buildExtractionPrompt, buildResearchPrompt, parseExtractionJson, parseResearchJson, createSlangEntry, mergeEvidence, SLANG_STATUS, SLANG_MAX_ENTRIES } from '../slang-learner.js';
import { loadStickerStore, formatStickerList, buildStickerContext, buildStickerStrategyHint } from '../sticker-lib.js';
import { ensureStickerIndex } from '../sticker-semantics.js';
import { createStickerStore } from '../bridge/sticker-store.js';
import { createWakeConfig } from '../bridge/wake-config.js';
import { createGateDomain } from '../bridge/gate.js';
import { createWakeScheduler } from '../bridge/wake-schedule.js';
import { createWakePrompter } from '../bridge/wake-prompt.js';
import { createInitialPrompts } from '../bridge/initial-prompts.js';
import { createClosureView } from '../bridge/closure-view.js';
import { createSocialState } from '../bridge/social-state.js';
import { createSocialStore } from '../bridge/social-store.js';
import { createSocialAppend } from '../bridge/social-append.js';
import { createPromptQueue } from '../bridge/prompt-queue.js';
import { createDeliverer } from '../bridge/deliver.js';
import { createIncomingDomain } from '../bridge/incoming.js';
import { createConsoleServer } from '../bridge/console.js';
import { createStickerReaders } from '../bridge/sticker-read.js';
import { createGreetingDomain } from '../bridge/greeting.js';
import { createOutbox } from '../outbox.js';
import { createVoiceDomain } from '../bridge/voice.js';
import { createTelemetryDomain } from '../bridge/telemetry.js';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { extractPresetPrefix, presetPromptBlockers, presetPromptWarnings, renderPresetPromptYaml } from '../preset-prompt.js';
import { GEN1_ROLE_LINE_RE, parseRoleSections, roleCharStats, roleSectionReport, selectRoleText } from '../role-card.js';
import { inspect } from 'node:util';
import { SnowLumaWebSocketClient, text } from '@snowluma/sdk';
import { NodeApiClient, unwrap, createTurnCollector, discoverDshLaunchToken } from '../dsh-client.js';
import { mdToPlain, splitForQQ, truncateText, truncateTextTail } from '../md-to-plain.js';
import { SENSITIVE_RE } from '../sensitive.js';
import { looksLikeUnfinished } from '../v2-wait.js';
import { assertJudgePreset, createWakeGate, normalizeGateConfig } from '../wake-gate.js';
import { DEFAULT_GROUP_POLICY, allowsProactiveBubble, groupTier, normalizeGroupPolicy, shouldSkipTriggerForTier } from '../group-policy.js';
import { isSpamCommandText } from '../command-spam.js';
import { hasStrictDirectUnread, isHardDirectWakeReason } from '../wake-policy.js';
import { isJunkMessage } from '../wake-filter.js';
import { batchWindowFor } from '../wake-batch.js';
import { buildHandoffBlock, handoffIsUseful, normalizeRolloverConfig, shouldRollSession } from '../session-rollover.js';
import { catalogChoices, pickCatalogFallback } from '../model-options.js';
import { defaultSelectionOf, effectiveChatModel } from '../dsh-model-follow.js';
import { dedupeSessionMappings } from '../session-map.js';
import { planClose } from '../action-planner.js';
import { checkProfileMcp, presetMismatch } from '../dsh-health.js';
import { compactModelMessage } from '../qq-model-view.js';
import { historyWatermark, normalizeHistoryConfig, selectMissedHistory, summarizeHistoryCatchup, } from '../history-catchup.js';
import { safeFetchBuffer, looksLikeImageBuffer } from '../safe-fetch.js';
import { discoverDshBaseUrl, isLoopbackBaseUrl, probeDshBaseUrl } from '../dsh-port.js';
import { AUDIO_EXTS, cleanupTemp, describeAudio, inspectAudio, listAudioFiles, parseTargetKey, processAudioVolume, resolveAudioProcessing, resolveAudioSource, safeJoinLibrary } from '../send-voice-lib.js';
import {
  ROOT,
  STATE_DIR,
  ROLE_STATE_FILE,
  SLANG_FILE,
  SLANG_SESSION_FILE,
  INITIAL_PROMPTS_FILE,
  STICKER_FILE,
  FEEDBACK_FILE,
  TOOL_LOG_FILE,
  TOKEN_USAGE_FILE,
  ACTIVITY_LOG,
  SURFCORE_DIR,
  MEMORY_CARD_PATHS,
  PLATFORM_STATE_DIR,
  memoryCardNotifyAt,
  MODE_INPUT_ALIASES,
  VALID_MODES,
  normalizeModeInput,
  readJsonSafe,
  readConfigObject,
  atomicWriteJson,
  isConnectionSendError,
  SOCIAL_V2_FILE,
  settingFromDshNamespace,
  readGroupPolicy,
  writeGroupPolicy,
  groupMetaCache,
  recordWakeRequester,
  atomicWriteText,
  loadOrCreateConsoleToken,
  hardenStateDirAcl,
  readActivityTail,
  ROLES_DIR,
  ROLE_NAME_MAX,
  ROLE_CONTENT_MAX_BYTES,
  roleInjectMaxChars,
  applyRoleInjectLimit,
  roleFilePath,
  roleWarnings,
  roleSummaries,
  validateRoleName,
  validateRoleContent,
  readRoleContent,
  writeRoleContent,
  PRESET_NAMES,
  PRESET_BACKUP_DIR,
  knownPresetName,
  presetSourceYaml,
  installedPresetYaml,
  readPresetPromptText,
  backupPresetFile,
  listPresetBackups,
  presetStatus,
  SILENT_MARKER,
  isSilentMarker,
  isSendToolName,
  SPACE_SPLIT_HINT,
  DIRECTION_HINT,
  KNOWN_AGENT_TOKENS,
  CONVERSATION_TOKENS,
  rememberAgentToken,
  forgetAgentToken,
  modelSelectionEpoch,
  REASONING_EFFORT_OPTIONS,
  REASONING_EFFORT_DEFAULT,
  normalizeReasoningEffort,
  pickAutoEffort,
  redactSensitiveText,
  escapeCqText,
  unquoteJsonString,
  appendActivity,
  appendPublicFeed,
  alignmentBriefBlock,
  readRoleState,
  writeRoleState,
  sanitizeRoleName,
  normalizeOwnerQQ,
  normalizeIdList,
  loadConfig,
  state,
  loadState,
  saveState,
  acquireLock,
  releaseLock,
  createCappedLogger,
  log,
  ownerAudit,
  auditOnce,
  auditOwner,
  auditActor,
  sleep,
  convKey,
  SEND_TIMEOUT_MS,
  DSH_CONTROL_TIMEOUT_MS,
  withTimeout,
  segmentsToText,
  sanitizeMediaSummary,
  extractMediaFromSegments,
  allowed,
  senderBlocked,
  canonicalV2Key,
  APPROVE_WORDS,
  REJECT_WORDS,
  stateDirHardened,
  bumpModelSelectionEpoch,
  invalidateStateDirAcl,
  setRoleInjectMaxChars,
} from './helpers.js';

// 本文件自己拥有的可变状态（main 里会重新赋值，不能走 helpers 的只读绑定）
let modelCatalogInFlight = null;

export async function main() {
  /** 出站暂存：SnowLuma / OneBot 掉线时先把要发的话收起来，账号上线边沿再补发。 */
  const outbox = createOutbox({
    file: path.join(STATE_DIR, 'outbox.json'),
    isConnectionError: isConnectionSendError,
    send: async (entry) => {
      await onebotSend(entry.kind, entry.id, entry.text, entry.replyToMessageId, entry.atUserId);
    },
    log: (...args) => log(...args),
  });

  // 会话状态读取域（阶段 3-7）：key 规范化 + 就地创建在 src/bridge/social-state.js。
  const socialStateStore = createSocialState({
    getConversations: () => socialV2.conversations,
    canonicalKey: (k) => canonicalV2Key(k),
    defaultWakeConfig: () => defaultWakeConfigV2(),
    randomHex: (n) => crypto.randomBytes(n).toString('hex'),
    rememberAgentToken: (k, t) => rememberAgentToken(k, t),
    scheduleProactiveCheck: (k) => scheduleProactiveCheckV2(k),
    setupSleepTimer: (k) => setupSleepTimerV2(k),
  });
  const { getSocialV2State } = socialStateStore;

  // 会话落盘域（阶段 3-7）：加载/保存与双进程回写保护在 src/bridge/social-store.js。
  const socialStore = createSocialStore({
    fs,
    file: SOCIAL_V2_FILE,
    readJsonSafe,
    atomicWriteJson,
    getSocialV2: () => socialV2,
    getSeenForwardIds: () => seenForwardIds,
    getCfg: () => cfg,
    crypto,
    sanitizeForwardId,
    normalizeClosureRecord,
    defaultWakeConfig: () => defaultWakeConfigV2(),
    pickWakeTriggers: (raw, defaults) => pickWakeTriggersV2(raw, defaults),
    normalizeSpeakerIds: (list) => normalizeSpeakerIdsV2(list),
    refreshDefaultWakeConfig: (st) => refreshDefaultWakeConfigV2(st),
    rememberAgentToken: (k, t) => rememberAgentToken(k, t),
    ensureWakeable: (st, opts) => ensureWakeableV2(st, opts),
    scheduleProactiveCheck: (k) => scheduleProactiveCheckV2(k),
    log,
  });
  const { loadSocialV2State, saveSocialV2State } = socialStore;

  // 入站记账域（阶段 3-7）：seq/未读/媒体归一化/转发 id 在 src/bridge/social-append.js。
  const socialAppend = createSocialAppend({
    getCfg: () => cfg,
    getState: (k) => getSocialV2State(k),
    getSeenForwardIds: () => seenForwardIds,
    sanitizeMediaSummary,
    sanitizeForwardId,
    truncateText,
    truncateTextTail,
    isFishName,
    ownerMessageTag,
    getOwnerShareApproveRe: () => OWNER_SHARE_APPROVE_RE,
    grantOwnerPrivacyApproval,
    saveSocialV2State,
  });
  const { appendSocialV2Message, appendSocialV2Poke } = socialAppend;

  // 投递域（阶段 3-7）：真正的 prompt 投递在 src/bridge/deliver.js（顺序敏感，见文件头）。
  const deliverer = createDeliverer({
    getCfg: () => cfg,
    getSocial: () => social,
    getSocialV2: () => socialV2,
    getCurrentMode: () => currentMode,
    isDshReady: () => dshReady,
    getQueued: () => queued,
    getSessionEffort: () => sessionEffort,
    getActiveKeyBySession: () => activeKeyBySession,
    getPendingWakeKeys: () => pendingWakeKeys,
    getTokenLedger: () => tokenLedger,
    getApi: () => api,
    getContextTelemetry: () => contextTelemetry,
    getLastWakePromptMeta: () => lastWakePromptMeta,
    bumpTelemetryWakeSeq: () => { telemetryWakeSeq += 1; return telemetryWakeSeq; },
    isSessionAllowedInCurrentMode: (k) => isSessionAllowedInCurrentMode(k),
    groupWakeAllowed,
    disarmPendingWakeLease: (k) => disarmPendingWakeLease(k),
    maybeRollSessionV2: (k) => maybeRollSessionV2(k),
    ensureSession: (k) => ensureSession(k),
    enqueueForRetry: (k, p, o) => enqueueForRetry(k, p, o),
    buildWakePrompt: (k, r, options) => buildWakePromptV2(k, r, options),
    consumeHandoff: (k) => consumeHandoffV2(k),
    buildWakeSnapshot: (k) => buildWakeSnapshotV2(k),
    wakeFoldedNotice: (f) => wakeFoldedNoticeV2(f),
    pickAutoEffort: (t) => pickAutoEffort(t),
    ensureChatModel: (s2) => ensureChatModel(s2),
    resolveMediaList: (m) => resolveMediaList(m),
    shouldAuditKey: (k) => shouldAuditKey(k),
    noteModelMessages: (st2, ms) => noteModelMessagesV2(st2, ms),
    withAlignmentContext: (k, t) => withAlignmentContext(k, t),
    withSlangContext: (t) => withSlangContext(t),
    saveSocialV2State,
    auditAndSend: (k, t) => auditAndSend(k, t),
    mdToPlain: (t) => mdToPlain(t),
    canonicalKey: (k) => canonicalV2Key(k),
    sensitiveRe: () => SENSITIVE_RE,
    queueMax: () => QUEUE_MAX,
    log,
    getSocialV2State: (k) => getSocialV2State(k),
    isCurrentSession: (k, s3) => isCurrentSession(k, s3),
  });
  // 收件域（阶段 3-6）：一条 QQ 消息进来后的全流程在 src/bridge/incoming.js。
  // 依赖统一走 getter：函数里每轮解构，读到的永远是最新值。
  const incomingDeps = {
    get ensureGroupMeta() { return ensureGroupMeta; },
    get modeAllowed() { return modeAllowed; },
    get currentMode() { return currentMode; },
    get logThrottled() { return logThrottled; },
    get resolveGroupMemberName() { return resolveGroupMemberName; },
    get resolveReplyInfo() { return resolveReplyInfo; },
    get MAX_MEDIA_STORE_PER_KEY() { return MAX_MEDIA_STORE_PER_KEY; },
    get isQuoteTargetSelf() { return isQuoteTargetSelf; },
    get isSessionAllowedInCurrentMode() { return isSessionAllowedInCurrentMode; },
    get voiceLastSpeaker() { return voiceLastSpeaker; },
    get voiceOwnerAt() { return voiceOwnerAt; },
    get recordMemoryInboxEvent() { return recordMemoryInboxEvent; },
    get recordFishWindow() { return recordFishWindow; },
    get pending() { return pending; },
    get canConsumePending() { return canConsumePending; },
    get handlePendingAnswer() { return handlePendingAnswer; },
    get sendToQQ() { return sendToQQ; },
    get sharedMode() { return sharedMode; },
    get clearSharedSessionBinding() { return clearSharedSessionBinding; },
    get reverse() { return reverse; },
    get collectors() { return collectors; },
    get sendToolSucceededSessions() { return sendToolSucceededSessions; },
    get pendingSendToolCalls() { return pendingSendToolCalls; },
    get v2TurnStartAt() { return v2TurnStartAt; },
    get turnLeaseNoted() { return turnLeaseNoted; },
    get toolCallNames() { return toolCallNames; },
    get social() { return social; },
    get cancelPendingEntry() { return cancelPendingEntry; },
    get queued() { return queued; },
    get queuedHintAt() { return queuedHintAt; },
    get sessionPromises() { return sessionPromises; },
    get drainPromptQueue() { return drainPromptQueue; },
    get slangWindows() { return slangWindows; },
    get slangExtractionCooldowns() { return slangExtractionCooldowns; },
    get slangSubmitTimes() { return slangSubmitTimes; },
    get cancelSocialTimers() { return cancelSocialTimers; },
    get clearSocialV2Timers() { return clearSocialV2Timers; },
    get pendingWakeKeys() { return pendingWakeKeys; },
    get wakeConfigUpdatedKeys() { return wakeConfigUpdatedKeys; },
    get markReadCalledKeys() { return markReadCalledKeys; },
    get wakeConfigMissCount() { return wakeConfigMissCount; },
    get socialV2() { return socialV2; },
    get retireSession() { return retireSession; },
    get api() { return api; },
    get path() { return path; },
    get fs() { return fs; },
    get isDirectAddress() { return isDirectAddress; },
    get isSpamCommandText() { return isSpamCommandText; },
    get ensureFishGroupName() { return ensureFishGroupName; },
    get extractForwardIds() { return extractForwardIds; },
    get feedSlangWindow() { return feedSlangWindow; },
    get evaluateConversationFishGuard() { return evaluateConversationFishGuard; },
    get text() { return text; },
    get evaluateWakeTriggerV2() { return evaluateWakeTriggerV2; },
    get restoreProactiveWake() { return restoreProactiveWake; },
    get fishChatWindows() { return fishChatWindows; },
    get fishGuardSendBlock() { return fishGuardSendBlock; },
    get currentRoleHint() { return currentRoleHint; },
    get buildRecentChatBlock() { return buildRecentChatBlock; },
    get recordRecentChat() { return recordRecentChat; },
    get presenceState() { return presenceState; },
    get wakePresence() { return wakePresence; },
    get biliMemory() { return biliMemory; },
    get ownerMessageTag() { return ownerMessageTag; },
    get peerAliasTagV2() { return peerAliasTagV2; },
    get mediaHintFor() { return mediaHintFor; },
    get isSocialEnabled() { return isSocialEnabled; },
    get appendRecentMessage() { return appendRecentMessage; },
    get socialState() { return socialState; },
    get appendSummary() { return appendSummary; },
    get triggerActiveDurationExit() { return triggerActiveDurationExit; },
    get scheduleSocialReply() { return scheduleSocialReply; },
    get enterActive() { return enterActive; },
    get buildContextBlock() { return buildContextBlock; },
    get dshReady() { return dshReady; },
    get QUEUE_MAX() { return QUEUE_MAX; },
    get QUEUE_HINT_COOLDOWN_MS() { return QUEUE_HINT_COOLDOWN_MS; },
    get ensureSession() { return ensureSession; },
    get activeKeyBySession() { return activeKeyBySession; },
    get enqueueForRetry() { return enqueueForRetry; },
    get withAlignmentContext() { return withAlignmentContext; },
    get withSlangContext() { return withSlangContext; },
    get resolveMediaList() { return resolveMediaList; },
    get isCurrentSession() { return isCurrentSession; },
    get shouldAuditKey() { return shouldAuditKey; },
    get SENSITIVE_RE() { return SENSITIVE_RE; },
    get auditAndSend() { return auditAndSend; },
    get mdToPlain() { return mdToPlain; },
    get convKey() { return convKey; },
    get senderBlocked() { return senderBlocked; },
    get appendActivity() { return appendActivity; },
    get log() { return log; },
    get segmentsToText() { return segmentsToText; },
    get extractMediaFromSegments() { return extractMediaFromSegments; },
    get auditOnce() { return auditOnce; },
    get auditOwner() { return auditOwner; },
    get auditActor() { return auditActor; },
    get readRoleState() { return readRoleState; },
    get state() { return state; },
    get forgetAgentToken() { return forgetAgentToken; },
    get saveState() { return saveState; },
    get withTimeout() { return withTimeout; },
    get DSH_CONTROL_TIMEOUT_MS() { return DSH_CONTROL_TIMEOUT_MS; },
    get allowed() { return allowed; },
    get sanitizeRoleName() { return sanitizeRoleName; },
    get writeRoleState() { return writeRoleState; },
    get ROOT() { return ROOT; },
    get appendPublicFeed() { return appendPublicFeed; },
    get DIRECTION_HINT() { return DIRECTION_HINT; },
    get SPACE_SPLIT_HINT() { return SPACE_SPLIT_HINT; },
    get SILENT_MARKER() { return SILENT_MARKER; },
    get recordWakeRequester() { return recordWakeRequester; },
    get isFishName() { return isFishName; },
    get fishGuardReasonText() { return fishGuardReasonText; },
    get closureSuppressesWake() { return closureSuppressesWake; },
    get saveSocialV2State() { return saveSocialV2State; },
    get appendSocialV2Message() { return appendSocialV2Message; },
    get getSocialV2State() { return getSocialV2State; },
    get noteClosureReopenV2() { return noteClosureReopenV2; },
    get scheduleWakeV2() { return scheduleWakeV2; },
    get gateScope() { return gateScope; },
    get groupWakeAllowed() { return groupWakeAllowed; },
    get gateShouldWake() { return gateShouldWake; },
    get deliverPrompt() { return deliverPrompt; },
  };
  const { handleIncoming } = createIncomingDomain(incomingDeps);

  const { deliverPromptNow } = deliverer;

  // 投递队列域（阶段 3-7）：串行队列与丢弃语义在 src/bridge/prompt-queue.js。
  const promptQueue = createPromptQueue({
    sharedMode: () => sharedMode(),
    getSharedKey: () => SHARED_SESSION_PROMISE_KEY,
    deliverPromptNow: (k, p, o) => deliverPromptNow(k, p, o),
  });
  const { promptQueueKey, deliverPrompt, processPromptQueue, drainAllPromptQueues, getQueueEntry, drainQueue } = promptQueue;



  const cfg = loadConfig();
  fs.mkdirSync(STATE_DIR, { recursive: true });
  hardenStateDirAcl();
  acquireLock();
  loadState();

  // 闸门事件中心：只记录“发生了什么 + 级别”；具体 UI 通知由插件读同一份文件。
  const gateEvents = createGateEventStore({ dir: SURFCORE_DIR, log: (...args) => log(...args) });
  const turnGuard = createTurnGuard({
    maxSteps: cfg.socialV2?.turnGuard?.maxSteps ?? 40,
    maxRepeatedErrors: cfg.socialV2?.turnGuard?.maxRepeatedErrors ?? 3,
  });

  // ── 目的机制运行时（主动找主人）─────────────────────────────────────────
  // 只持久化「排程 + 心里惦记的事 + 最近说过什么」；在途回合放内存，重启后由
  // 「下次排程」自然重来，不补发上一枪（避免重启后突然连发好几条）。
  // 目的状态跟着「当前角色」走：换人格卡/记忆卡后不应该继承上一个角色的欲望。
  // 角色切换会停桥接再重启（见 character switch），所以这里在启动时解析一次即可。
  let PURPOSE_FILE = (() => {
    const cur = readCurrentCharacter();
    if (cur?.id) {
      try { return path.join(characterPaths(cur.id).dir, 'purpose-outreach.json'); } catch {}
    }
    return path.join(STATE_DIR, 'purpose-outreach.json');
  })();
  try {
    fs.mkdirSync(path.dirname(PURPOSE_FILE), { recursive: true });
  } catch (error) {
    log(`[目的] 角色目录不可写，回退到 state/purpose-outreach.json：${error?.message ?? error}`);
    PURPOSE_FILE = path.join(STATE_DIR, 'purpose-outreach.json');
    fs.mkdirSync(STATE_DIR, { recursive: true });
  }
  let purposeState = normalizePurposeState(readJsonSafe(PURPOSE_FILE, null));
  // 上次进程在回合中途退出：不知道她到底发没发出去。别立刻补发（会变成连发），
  // 记成 interrupted，等一个初始延迟后再来一次。
  if (purposeState.lastOutcome === 'pending') {
    purposeState.lastOutcome = 'interrupted';
    purposeState.nextFireAt = 0;
  }
  ensurePurposeSchedule(purposeState, { now: Date.now(), config: cfg.purpose });
  let purposeStateMtime = 0;
  savePurposeState();
  let purposeTimer = null;
  let purposeRun = null; // { runId, at, key, sessionId, planned, sentTexts, timer }
  let purposeLastLog = { at: 0, reason: '', nextFireAt: 0 };

  // ── 载体：固定 QQ（桌宠已于 2026-12-11 移除，这里保留函数只为兼容旧调用）──
  // 2026-10-25 用户要求：目的机制独立成一个栏目，可选择由桌宠还是 QQ 触发；
  // 未安装桌宠的用户默认 QQ。carrier=pet 时桥接的**自动** tick 不出发，交给
  // SurfCore 插件的 pet-purpose —— 两边共用同一套 purpose 逻辑与状态文件，
  // 但任何时刻只有一个执行者，避免桌宠和 QQ 同时收到一条。
  // 这里每次 tick 重读 config.json（30 秒缓存），切换载体不需要重启桥接。
  const PURPOSE_CONFIG_FILE = path.join(ROOT, 'config.json');
  let purposeCarrierCache = { at: 0, carrier: 'qq' };
  function purposeCarrierNow() {
    if (Date.now() - purposeCarrierCache.at < 30_000) return purposeCarrierCache.carrier;
    let carrier = 'qq';
    try {
      const raw = readJsonSafe(PURPOSE_CONFIG_FILE, null);
      if (raw?.purpose?.carrier === 'pet') carrier = 'pet';
    } catch {}
    purposeCarrierCache = { at: Date.now(), carrier };
    return carrier;
  }

  // 桌宠「专注模式」：文件由插件写（pet/focus.json），这里只读。
  // 开启后目的机制的**自动**出发全部停（QQ / 桌宠两个载体都算）；手动「试一次」不受影响。
  // 桌宠专注 + SnowLuma 健康探测已搬到 src/bridge/telemetry.js（阶段 3）。

  function savePurposeState() {
    try {
      atomicWriteJson(PURPOSE_FILE, purposeState);
      purposeStateMtime = purposeFileMtime();
    } catch (error) {
      log(`[目的] 写 state/purpose-outreach.json 失败：${error?.message ?? error}`);
    }
  }

  // ── 和桌宠载体共用同一份状态文件 ────────────────────────────────────────
  // 载体=桌宠时由插件写这个文件；桥接内存里的 purposeState 会过期。切回 QQ / 桌宠离线回落时
  // 如果不重读，桥接会拿旧状态覆盖掉插件刚记的「今日次数 / 惦记的事」，甚至重复出发。
  function purposeFileMtime() {
    try { return fs.statSync(PURPOSE_FILE).mtimeMs || 0; } catch { return 0; }
  }
  function reloadPurposeStateIfChanged() {
    const mtime = purposeFileMtime();
    if (!mtime || mtime === purposeStateMtime) return false;
    try {
      const raw = readJsonSafe(PURPOSE_FILE, null);
      purposeState = normalizePurposeState(raw, Date.now());
      if (purposeState.lastOutcome === 'pending') purposeState.lastOutcome = 'interrupted';
      ensurePurposeSchedule(purposeState, { now: Date.now(), config: cfg.purpose });
      purposeStateMtime = mtime;
      log('[目的] 状态文件被外部更新（桌宠载体），已重新载入');
      return true;
    } catch (error) {
      log(`[目的] 重新载入状态失败：${error?.message ?? error}`);
      return false;
    }
  }

  // B站那边的角色：把公开经历做成记忆，注入 QQ 提示词；动态与每日分享在启动时排定。
  // 隐私：这个模块只读公开数据与公开见闻，不读任何私信文件。
  const biliMemory = createBiliMemory({ stateDir: PLATFORM_STATE_DIR, log });
  let biliDynamics = null;
  let biliShare = null;

  // ── 群聊黑话/网络用语学习（slang） ──────────────────────────────────────
  let slangEntries = [];
  // 读失败时（被占用 / 权限 / JSON 损坏）必须**暂停写入**：否则内存里的空数组
  // 会在下一次 saveSlangStore() 时覆盖掉磁盘上那份数据，学到的词条全丢。
  let slangStoreWritable = true;
  try {
    slangEntries = loadSlang(SLANG_FILE, { onCorrupt: (message) => log(`⚠️ ${message}`) });
  } catch (error) {
    slangStoreWritable = false;
    log(`⚠️ 黑话库加载失败，已暂停写入以免覆盖磁盘数据（修好后重启即可恢复）：${error?.message ?? error}`);
  }
  const slangWindows = new Map();       // key -> [{sender,text,time}]：待学习消息窗口
  const slangExtractionCooldowns = new Map(); // key -> timestamp
  const slangSubmitTimes = new Map();   // key -> [timestamp]：AI 提交黑话候选限频（内存态）
  const feedbackTimes = new Map();      // key -> [timestamp]：AI 反馈限频（内存态）
  const slangResearchingIds = new Set(); // 正在研究中的候选 id，防止重复排队
  const learnerSessions = new Set();    // sessionId -> 学习会话（不映射 QQ，不发送）
  const learnerCollectors = new Map();  // sessionId -> turn collector
  const learnerWaiters = new Map();     // sessionId -> [{resolve,reject,timer}]
  let slangLearnerSessionId = null;
  let slangTaskChain = Promise.resolve();

  // ── 表情包体系（二代仿真）本地知识库 ────────────────────────────────────
  // 库文件损坏/读不动时**不能当成空库继续**：下面任何一次 saveStickerStoreSafe 都会把
  // 「空库」写回去，把 AI 学到的 localNote/tags/usage 永久清零。读失败就显式降级为
  // 「只读不写」，并留下醒目日志（与 loadSlang 的 slangStoreWritable 同一套路）。
  let stickerEntries = [];
  let stickerStoreWritable = true;
  try {
    stickerEntries = loadStickerStore(STICKER_FILE);
  } catch (error) {
    stickerStoreWritable = false;
    log(`⚠️ 表情库读取失败，已降级为「只读不写」（不会覆盖原文件）：${error?.message ?? error}`);
  }
  let stickerSyncedAt = 0; // 上次从 SnowLuma 拉取收藏表情的时间戳（毫秒）
  let lastForcedAgentStickerSync = 0; // AI 强制刷新表情库的最小间隔保护

  // 贴纸读侧已搬到 src/bridge/sticker-read.js（阶段 3-4）：这里只留一层薄别名，
  // 让原调用点不动。写侧（syncStickerLibrary/collectStickerV2…）仍在 main()，等访问器对做完再搬。
  // 贴纸库写侧（阶段 3-4）：状态仍在本函数，写操作走访问器，不复制状态。
  // 唤醒配置域（阶段 3-5）：纯函数式，状态通过访问器读写。
  const wakeConfigDomain = createWakeConfig({
    getWakeTriggerKeys: () => WAKE_TRIGGER_KEYS,
    getCfg: () => cfg,
    getSocialV2: () => socialV2,
    saveSocialV2State,
    normalizeSpeakerIdsV2,
    setupSleepTimerV2,
    log,
    getPendingWakeLeaseTimers: () => pendingWakeLeaseTimers,
    getPendingWakeKeys: () => pendingWakeKeys,
  });
  const { pickWakeTriggersV2, defaultWakeConfigV2, refreshDefaultWakeConfigV2, refreshAllDefaultWakeConfigsV2, computeWakeSafetyV2, ensureWakeableV2, wakeFoldedNoticeV2, isTimerWakeReason, wakePriorityV2, armPendingWakeLease, disarmPendingWakeLease, clearAllPendingWakeLeases } = wakeConfigDomain;

  const stickerStore = createStickerStore({
    fetchImpl: (...args) => fetch(...args),
    STICKER_FILE,
    getCfg: () => cfg,
    getStickers: () => stickerEntries,
    setStickers: (next) => { stickerEntries = next; },
    getStoreWritable: () => stickerStoreWritable,
    getSyncedAt: () => stickerSyncedAt,
    setSyncedAt: (next) => { stickerSyncedAt = next; },
    getBot: () => bot,
    getSocialV2State,
    fetchOneBotImage,
    fetchFaceMedia,
    captureSendGuard,
    safeFetchBuffer: (...args) => safeFetchBuffer(...args),
    getMaxMediaBytes: () => MAX_MEDIA_BYTES,
    sleep: (...args) => sleep(...args),
    randInt: (...args) => randInt(...args),
    enqueueSend: (task) => { sendChain = sendChain.then(task); return sendChain; },
    log,
  });
  const { saveStickerStoreSafe, syncStickerLibrary, setStickerRemarkV2, applyStickerNoteV2, sendStickerV2, collectStickerV2 } = stickerStore;

  const stickerReaders = createStickerReaders({
    getCfg: () => cfg,
    getStickers: () => stickerEntries,
    syncStickerLibrary,
  });
  const { stickerEnabled, listStickersForV2, getStickerImageData, stickerMatchFor } = stickerReaders;



  // 启动时补编号 + 情绪/内容/关键词（老库没有这些字段，用户 2026-10-23 要求「已经收藏的也做一下」）。
  // 只补缺失字段：模型看过图后写下的标注永远优先，自动推断只做兜底。
  try {
    const indexed = ensureStickerIndex(stickerEntries);
    stickerEntries = indexed.entries;
    if (indexed.changed) {
      saveStickerStoreSafe();
      log(`[sticker] 已补全表情编号/情绪/内容 ${stickerEntries.length} 条`);
    }
  } catch (error) {
    log(`[sticker] 表情编号/情绪自动补全失败（不影响发送，仅影响推荐）：${error?.message ?? error}`);
  }

  // 从 SnowLuma OneBot 拉取 QQ 账号收藏表情（fetch_custom_face_detail），并合并进本地库。
  // force=true 时忽略 TTL 强制刷新；失败时返回 null（调用方决定是否使用缓存）。

  // 返回给 AI 的表情列表（带本地认知）。

  // 取单个表情的图片字节（多模态用）。

  // ── 语音发送（把准备好的音频当 QQ 语音条发出） ──────────────────────────────
  //
  // 链路：本地音频文件 → SnowLuma 的 record 段 → 网关自带 SILK 编码 → QQ 语音条。
  // 网关侧事实（v1.14.9 源码确认）：record 段的 file 接受本地路径 / file:// / http(s):// / base64://，
  // 非 SILK 的音频由网关的 native ffmpeg addon 自动转成 NT SILK，所以这里不做预转码。
  //
  // 两条通道，闸门不同（与 /api/send/* 的既有分层一致）：
  //   - agent=true ：QQ 群里的 AI 调用。必须带有效 agent token，且只能发它自己那个会话。
  //   - agent=false：操作者（CLI / 控制台，凭 consoleToken）。跳过会话/模式闸门，
  //                  但仍强制白名单 + 语音限流 + 敏感词审计。
  // 语音发送时间戳（scopeKey → number[]）：与文本发送分开计数，语音额度独立。
  const voiceSendTimes = new Map();

  /**
   * 出站语音的内容审计：与文本一致，凡是「疑似敏感信息 / 含会话令牌」的**文件名**
   * 都不允许外发（语音的音频内容本身无法审计，但文件名同样会泄露路径与项目信息）。
   */
  function assertOutboundAuditOk(key, subject) {
    const text = String(subject ?? '');
    const hasKnownToken = [...KNOWN_AGENT_TOKENS].some((t) => t && text.includes(t));
    if (shouldAuditKey(key) && (SENSITIVE_RE.test(text) || hasKnownToken)) {
      log(`⚠️ 语音发送被安全策略拦截 (${key})：${hasKnownToken ? '文件名含会话令牌' : '文件名疑似含敏感信息'}`);
      appendActivity(`${key} [voice] 发送被拦截（文件名疑似敏感信息${hasKnownToken ? '/会话令牌' : ''}）`);
      throw new Error('音频文件名疑似包含敏感信息（路径/凭据/会话令牌），已阻止发送；请重命名后再发');
    }
  }

  // 「谁在触发」：每个会话记住最后一条入站消息的发送者。
  // 语音触发规则（仅主人）就靠它判定——不是靠 AI 自己声称是谁。
  const voiceLastSpeaker = new Map(); // key -> { userId, isOwner, at }
  // 本会话上一次语音发出的时间：用来保证「一条主人消息最多换一条语音」，
  // 否则主人说一句、AI 在 10 分钟窗口里可以连发到频率上限。
  const voiceLastSentAt = new Map(); // key -> ts
  // 主人最近一次开口的时间。别人发表情/转发不该把主人的授权冲掉——
  // 之前用「最后一条消息必须是主人」判定，导致群里一有人说话主人就没法再让她发语音。
  const voiceOwnerAt = new Map(); // key -> ts


  // 发送一个收藏表情（按 emoji_id/url/md5 解析，发图片段）。

  // 更新本地 AI 认知（含义/标签/用法/情绪/内容/关键词）。
  // patch 形式，方便收藏、备注、控制台三条通道共用同一套字段校验（见 applyStickerNote）。

  // 给「刚到的消息」算一条表情推荐（编号 + 情绪 + 内容）。
  //
  // 为什么不能只放在唤醒提示里：消息经常**在 AI 已经醒着的时候**到达（长轮询
  // qq_wait_for_messages、或翻 qq_get_unread_messages），这时不会重新构建唤醒提示，
  // 模型只看得到工具返回的 newMessages。2026-10-24 02:14 实测：402 群里
  // 「求求别再嘲笑我的回复了」正好在 wait 期间到达，唤醒提示里的推荐根本没机会出现，
  // 模型只回了一句文字。所以 wait / unread 的返回里也要带同一份推荐。

  // 修改 QQ 账号里的收藏表情备注（modify_custom_face），并同步本地 desc。

  // 收藏聊天里的一张表情（add_custom_face），并按 AI 看到的含义写简短备注（modify_custom_face）。

  function saveSlangStore() {
    if (!slangStoreWritable) {
      log('⚠️ 黑话库处于只读降级状态（启动时加载失败），本次改动不落盘');
      return;
    }
    try {
      const result = saveSlang(SLANG_FILE, slangEntries);
      if (result?.dropped > 0) {
        slangEntries = result.entries;
        log(`黑话库超过 ${SLANG_MAX_ENTRIES} 条上限，已按「已确认优先」丢弃 ${result.dropped} 条最不活跃的词条`);
      }
    } catch (error) { log('保存黑话库失败:', error?.message ?? error); }
  }

  function queueSlangTask(fn) {
    slangTaskChain = slangTaskChain.then(fn).catch((error) => log('黑话学习任务异常:', error?.message ?? error));
    return slangTaskChain;
  }

  async function ensureSlangLearnerSession() {
    const preset = resolvePresetName(cfg.slang?.learnerPreset || cfg.agentPreset, { strict: true });
    if (!preset) throw new Error('黑话学习缺少已验证的安全 preset，拒绝创建或复用会话');
    const saved = readJsonSafe(SLANG_SESSION_FILE, null);
    // 旧记录没有 preset 元数据，无法证明其权限，必须重新创建。
    if (saved?.preset !== preset) invalidateSlangLearnerSession();
    if (slangLearnerSessionId) {
      learnerSessions.add(slangLearnerSessionId);
      api.events.follow(slangLearnerSessionId);
      return slangLearnerSessionId;
    }
    if (saved?.sessionId && saved.preset === preset) {
      // 复用前先确认 DSH 侧那个会话还在：工作区被清理、DSH 重置或归档竞态之后，
      // 这个 id 已经不存在了。以前这里只 follow + selectModel 却**不看返回值**，
      // 于是每个黑话窗口都往一个死会话里发，日志只剩 "session/not-found"，
      // 黑话学习等于永久停摆（本机实际发生过：session-a99af7de 被清掉后一直失败）。
      const candidate = String(saved.sessionId);
      const applied = await ensureChatModel(candidate);
      if (applied === 'not-found') {
        log(`黑话学习会话 ${candidate} 在 DSH 侧已不存在，重建`);
        invalidateSlangLearnerSession();
      } else {
        slangLearnerSessionId = candidate;
        learnerSessions.add(slangLearnerSessionId);
        api.events.follow(slangLearnerSessionId);
        return slangLearnerSessionId;
      }
    }
    const dir = path.join(STATE_DIR, 'slang-agent');
    fs.mkdirSync(dir, { recursive: true });
    const wsValue = unwrap(await api.workspace.create({ path: dir }), 'slang workspace.create');
    const workspaceTitle = cfg.slang?.workspaceTitle || 'QQ 黑话学习';
    if (wsValue.created && workspaceTitle) {
      try { await api.workspace.rename({ workspaceId: wsValue.workspace.workspaceId, title: workspaceTitle }); } catch {}
    }
    const params = { workspaceId: wsValue.workspace.workspaceId };
    params.agentPreset = preset;
    const value = unwrap(await api.sessions.create(params), 'slang session.create');
    slangLearnerSessionId = value.sessionId;
    learnerSessions.add(slangLearnerSessionId);
    api.events.follow(slangLearnerSessionId);
    await ensureChatModel(slangLearnerSessionId);
    fs.mkdirSync(STATE_DIR, { recursive: true });
    atomicWriteJson(SLANG_SESSION_FILE, { sessionId: slangLearnerSessionId, preset });
    log(`黑话学习会话已创建：${slangLearnerSessionId}`);
    return slangLearnerSessionId;
  }

  function invalidateSlangLearnerSession() {
    // 如果在途任务仍在使用旧会话，先保留 learnerSessions 以便事件继续被消费；
    // 没有等待/收集中的旧会话才从集合移除。
    const oldId = slangLearnerSessionId;
    slangLearnerSessionId = null;
    if (oldId && !learnerWaiters.has(oldId) && !learnerCollectors.has(oldId)) {
      learnerSessions.delete(oldId);
    }
    try { fs.unlinkSync(SLANG_SESSION_FILE); } catch {}
  }

  function waitLearnerTurn(sessionId, timeoutMs = 120000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const arr = learnerWaiters.get(sessionId) ?? [];
        const idx = arr.findIndex((w) => w.timer === timer);
        if (idx >= 0) arr.splice(idx, 1);
        if (arr.length === 0) learnerWaiters.delete(sessionId);
        reject(new Error(`等待学习会话 turn 超时(${timeoutMs}ms)`));
      }, timeoutMs);
      const waiter = { resolve, reject, timer };
      const arr = learnerWaiters.get(sessionId) ?? [];
      arr.push(waiter);
      learnerWaiters.set(sessionId, arr);
    });
  }

  // ── 社交判定器（social.gate）────────────────────────────────────────────────
  // 移植自 dsh-qq-bridge 的 gate agent：一条群消息先交给一个**无工具**的廉价回合
  // 判断「值不值得接」，判 NO 就不烧主会话的一整轮 token。
  // 与上游的差异（TTL 缓存、预筛、限流、必须无工具 preset、全部 fail-open）
  // 写在 src/wake-gate.js 的头部注释里。
  const gateSessions = new Set();   // sessionId -> 判定会话（不映射 QQ，不发送）
  let gateSessionId = null;
  // 判定是串行资源：同一条消息流里连续来好几条时，如果每次都快照式地塞进同一个
  // 判定会话，prompt 会排队、后面的必然超时（实测 20:12–20:14 全是这么超的）。
  // 在途期间直接跳过本次判定（按接处理），比排队等一个已经过期的判断更有用。
  // 判定队列：保证同一时刻只有一个判定 turn 在跑（见 judge 里的 gateChain）。



  // 唤醒闸门域（阶段 3-5）：判定器实例、串行链、在途标记都归 src/bridge/gate.js 所有。

  const gateDomain = createGateDomain({
    getCfg: () => cfg,
    getPresetIds: () => dshPresetIds,
    getNeverReasons: () => GATE_NEVER_REASONS,
    getGateableReasons: () => GATEABLE_WAKE_REASONS,
    normalizeGateConfig,
    assertJudgePreset,
    createWakeGate,
    ensureGateSession,
    waitLearnerTurn,
    getApi: () => api,
    log,
  });
  const { gateCfg, gateInstanceFor, gateScope, gateApplies, gateShouldWake } = gateDomain;
  const pendingWakeKeys = new Set();

  // 唤醒投递域（阶段 3-5）：通道闸/鱼群/Token/限频/投递回滚都在 src/bridge/wake-prompt.js。
  const wakePrompter = createWakePrompter({
    getCfg: () => cfg,
    getCurrentMode: () => currentMode,
    getSocialV2: () => socialV2,
    getSocialV2State,
    qqSendChannelStatus,
    log,
    logThrottled,
    groupWakeAllowed,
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
  });
  const { sendWakePromptV2 } = wakePrompter;

  function buildWakeReminderPromptV2(key) {
    const roleLine = personaWakeBlockV2(key);
    const st = getSocialV2State(key);
    const context = `${roleLine}${selfIdentityTextV2()}【令牌】${st.agentToken}（调工具要带上）\n\n`;
    const preSleepMs = Math.max(0, Number(cfg.socialV2?.wake?.preSleepWaitMs) || 300000);
    return `${context}【提醒·未收尾】这轮还没收：调 qq_set_wake_config 设下一次唤醒条件，或调 qq_mark_read 表示看过但不接（防止忘记收尾后永眠）。设睡前先用 qq_wait_for_messages(timeoutMs=${preSleepMs}) 完成观察；期间有人说话就看 newMessages，不需要你参与即可收。`;
  }

  // 唤醒调度域（阶段 3-5）：合并窗口、繁忙暂存、判定复核、到点发送都在 src/bridge/wake-schedule.js。
  const wakeScheduler = createWakeScheduler({
    getCfg: () => cfg,
    getSocialV2: () => socialV2,
    getSelfNickname: () => selfNickname,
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
  });
  const { scheduleWakeV2 } = wakeScheduler;

  function gateSessionFile() {
    return path.join(STATE_DIR, 'gate-session.json');
  }
  function readGateSessionFile() {
    try {
      const j = JSON.parse(fs.readFileSync(gateSessionFile(), 'utf8'));
      return typeof j?.sessionId === 'string' && j.sessionId ? j.sessionId : null;
    } catch { return null; }
  }
  function writeGateSessionFile(sessionId) {
    try {
      fs.mkdirSync(STATE_DIR, { recursive: true });
      fs.writeFileSync(gateSessionFile(), JSON.stringify({ sessionId, at: Date.now() }));
    } catch (error) {
      log('[gate] 记录判定会话失败：', error?.message ?? error);
    }
  }

  async function ensureGateSession() {
    const gate = gateCfg();
    const preset = resolvePresetName(gate.preset, { strict: true });
    if (!preset) throw new Error(`判定器 preset "${gate.preset}" 不在可用清单中`);
    const pinEffort = async (sid) => {
      // 判定只是二分类，不需要想：按 gate.effort（默认 low）钉住会话强度，
      // 否则会跟着 cfg.dsh.reasoningEffort（默认 max）一起跑，一判就是好几秒。
      try {
        sessionEffort.set(sid, gate.effort);
        await ensureChatModel(sid);
      } catch (error) {
        log(`[gate] 应用思考强度失败（${sid}）：`, error?.message ?? error);
      }
    };
    if (!gateSessionId) {
      const saved = readGateSessionFile();
      if (saved) {
        gateSessionId = saved;
        log(`[gate] 复用上次的判定会话：${saved}`);
      }
    }
    if (gateSessionId) {
      gateSessions.add(gateSessionId);
      api.events.follow(gateSessionId);
      try {
        sessionEffort.set(gateSessionId, gate.effort);
        await ensureChatModel(gateSessionId);
        return gateSessionId;
      } catch (error) {
        // 上次进程留下的会话可能已经被删/归档：这里直接重建，不要带着死 id 去 prompt。
        log(`[gate] 旧判定会话不可用，重建：${error?.message ?? error}`);
        gateSessions.delete(gateSessionId);
        gateSessionId = null;
      }
    }
    const dir = path.join(STATE_DIR, 'gate-agent');
    fs.mkdirSync(dir, { recursive: true });
    const wsValue = unwrap(await api.workspace.create({ path: dir }), 'gate workspace.create');
    if (wsValue.created) {
      try { await api.workspace.rename({ workspaceId: wsValue.workspace.workspaceId, title: 'QQ 群聊判定' }); } catch {}
    }
    const value = unwrap(
      await api.sessions.create({ workspaceId: wsValue.workspace.workspaceId, agentPreset: preset }),
      'gate session.create',
    );
    gateSessionId = value.sessionId;
    gateSessions.add(gateSessionId);
    api.events.follow(gateSessionId);
    await pinEffort(gateSessionId);
    writeGateSessionFile(gateSessionId);
    log(`[gate] 判定会话已创建：${gateSessionId}（preset ${preset}，强度 ${gate.effort}）`);
    return gateSessionId;
  }

  // 判定器只复核「没点名、凭 anyMessage / 概率进来的普通消息」——
  // 也就是 surfcore 唤醒体系里最便宜、最容易误判的那一档。
  // 她自己在 wakeConfig 里写下的必接条件（@/名字/关键词/提问/指定成员/私聊）
  // 和调度类唤醒（timeout/replyCheck/proactiveCheck/bootstrap/history/backlog/admin）
  // 都不经过这里，保持原有语义不变。
  const GATEABLE_WAKE_REASONS = new Set(['anyMessage', 'probability']);
  // scope=all（2026-11-21 用户要求）：群里每一条消息都交给群聊判定器决定要不要醒，
  // 旧的触发规则（概率/关键词/提问/名字/指定成员）只作为标签保留，不再单独决定唤醒。
  // 这些原因没有「一条新消息」可判，仍然放行：私聊必接、调度器、主动机会、启动/历史回填。
  const GATE_NEVER_REASONS = new Set([
    'private', 'bootstrap', 'timeout', 'replyCheck', 'proactiveCheck',
    'history', 'backlog', 'admin', 'manual', 'direct', 'slang',
  ]);

  /**
   * 判定这批未读要不要接。返回 'yes' | 'no'。
   *
   * 与 surfcore 既有唤醒体系的关系：判定器不是另一套唤醒机制，只是把
   * evaluateWakeTriggerV2 已经判出来的「普通消息」再复核一次。判成 NO 时
   * **不丢消息**：消息在入未读时就已落库，这里只是不额外开一轮，
   * 下一次真正唤醒（定时/被点名/主动机会）会把它带进快照。
   *
   * shadow 模式永远返回 'yes'（只写日志），enforce 才真的拦。
   * 任何异常/超时都 fail-open 按接处理：宁可多接一句，也不要她突然不理人。
   */

  async function runSlangExtraction(key) {
    if (cfg.slang?.enabled === false) return;
    if (!dshReady) return;
    if (learnerBudgetBlock()) return;
    const messages = slangWindows.get(key) ?? [];
    const min = Math.max(1, Number(cfg.slang?.extractMinMessages ?? 10));
    if (messages.length < min) return;

    let sessionId;
    try {
      sessionId = await ensureSlangLearnerSession();
    } catch (error) {
      log(`黑话学习会话创建失败 (${key}):`, error?.message ?? error);
      return;
    }

    const promptText = buildExtractionPrompt(messages);
    try {
      const accepted = await api.sessions.prompt({ sessionId, mode: 'queue', content: [{ type: 'text', text: promptText }] });
      if (!accepted.result.ok) {
        const code = String(accepted.result.error?.code ?? '');
        const message = String(accepted.result.error?.message ?? '');
        // 会话已不在 DSH 侧：立刻作废本地记录，下一次窗口会重建，而不是一直重试死会话。
        if (/not[- ]?found/i.test(`${code} ${message}`)) invalidateSlangLearnerSession();
        log(`黑话提取被拒 (${key}): ${code}: ${message}`);
        return;
      }
      const output = await waitLearnerTurn(sessionId);
      const items = parseExtractionJson(output);
      if (!items.length) {
        log(`黑话提取：${key} 未发现候选`);
        const win = slangWindows.get(key) ?? [];
        slangWindows.set(key, win.slice(messages.length));
        return;
      }
      let added = 0;
      let updated = 0;
      const researchCandidates = [];
      const thresholds = Array.isArray(cfg.slang?.inferenceThresholds) ? cfg.slang.inferenceThresholds.map(Number).filter(Boolean) : [2, 4, 8];
      const seenContents = new Set();
      for (const item of items) {
        if (seenContents.has(item.content)) continue;
        seenContents.add(item.content);
        const idx = Number(item.source_id) - 1;
        const src = Number.isInteger(idx) && idx >= 0 && idx < messages.length ? messages[idx] : null;
        const evidence = src ? [{ key, sender: src.sender, text: src.text, time: src.time }] : [];
        const result = upsertSlangEntry(slangEntries, item.content, { evidence, countIncrement: 1 });
        if (result.created) added += 1; else updated += 1;
        if (result.entry && result.entry.status === SLANG_STATUS.CANDIDATE && thresholds.includes(result.entry.count) && result.entry.count > result.entry.lastInferenceCount) {
          researchCandidates.push(result.entry);
        }
      }
      const win = slangWindows.get(key) ?? [];
      slangWindows.set(key, win.slice(messages.length));
      saveSlangStore();
      log(`黑话提取：${key} 新增 ${added} 条，更新 ${updated} 条`);
      if (researchCandidates.length && cfg.slang?.autoResearch !== false) {
        queueSlangTask(() => runSlangResearch(researchCandidates));
      }
    } catch (error) {
      if (/会话|session|not found|404/i.test(String(error?.message ?? error))) {
        invalidateSlangLearnerSession();
      }
      log(`黑话提取失败 (${key}):`, error?.message ?? error);
    }
  }

  async function runSlangResearch(candidates) {
    if (!candidates || !candidates.length) return;
    if (cfg.slang?.enabled === false) return;
    if (!dshReady) return;
    if (learnerBudgetBlock()) return;
    // 过滤掉已经在研究队列里的候选，避免同一批被重复排队研究。
    const targets = candidates.filter((e) => e && !slangResearchingIds.has(e.id));
    if (!targets.length) return;
    for (const e of targets) slangResearchingIds.add(e.id);
    let sessionId;
    try {
      sessionId = await ensureSlangLearnerSession();
    } catch (error) {
      for (const e of targets) slangResearchingIds.delete(e.id);
      log('黑话研究会话创建失败:', error?.message ?? error);
      return;
    }
    const promptText = buildResearchPrompt(targets);
    try {
      const accepted = await api.sessions.prompt({ sessionId, mode: 'queue', content: [{ type: 'text', text: promptText }] });
      if (!accepted.result.ok) {
        log(`黑话研究被拒: ${accepted.result.error.code}: ${accepted.result.error.message}`);
        return;
      }
      const output = await waitLearnerTurn(sessionId);
      const results = parseResearchJson(output);
      for (const r of results) {
        const entry = slangEntries.find((e) => e.content === r.content);
        if (!entry) continue;
        // 只有明确确认（confirmed: true）的结果才写入解释字段；
        // 不确定/未确认的结果保留原状，允许后续再次研究。
        if (r.confirmed !== true) {
          log(`黑话研究：${r.content} 未确认，保留候选待后续研究`);
          continue;
        }
        if (r.meaning) entry.meaning = r.meaning;
        if (r.usage) entry.usage = r.usage;
        if (r.example) entry.example = r.example;
        if (r.risk) entry.risk = r.risk;
        if (Array.isArray(r.sources) && r.sources.length) entry.sources = r.sources.map((s) => String(s ?? '').trim()).filter(Boolean).slice(0, 10);
        entry.lastInferenceCount = entry.count;
        entry.updatedAt = new Date().toISOString();
      }
      saveSlangStore();
      log(`黑话研究：已更新 ${results.length} 条候选解释`);
    } catch (error) {
      if (/会话|session|not found|404/i.test(String(error?.message ?? error))) {
        invalidateSlangLearnerSession();
      }
      log('黑话研究失败:', error?.message ?? error);
    } finally {
      for (const e of targets) slangResearchingIds.delete(e.id);
    }
  }

  function maybeQueueSlangExtraction(key) {
    if (cfg.slang?.enabled === false) return;
    if (!dshReady) return;
    const cooldown = Number(cfg.slang?.extractCooldownMs ?? 300000);
    const last = slangExtractionCooldowns.get(key) ?? 0;
    if (Date.now() - last < cooldown) return;
    const messages = slangWindows.get(key) ?? [];
    const min = Math.max(1, Number(cfg.slang?.extractMinMessages ?? 10));
    if (messages.length < min) return;
    slangExtractionCooldowns.set(key, Date.now());
    queueSlangTask(() => runSlangExtraction(key));
  }

  // 黑话学习素材入口：群聊普通消息进入滚动窗口（命令/角色控制语不学；
  // 只学当前消息自己的文字，不学引用原文）。一代/二代共用。
  function feedSlangWindow(key, sender, plainContent) {
    if (cfg.slang?.enabled === false) return;
    if (!key || !plainContent || typeof plainContent !== 'string') return;
    const text = plainContent.trim();
    if (!text || text.startsWith('/')) return;
    if (/进入角色扮演|退出角色扮演|切换角色|设置角色|改角色|换角色|关闭角色扮演|开启角色扮演/.test(text)) return;
    if (!slangWindows.has(key)) slangWindows.set(key, []);
    const win = slangWindows.get(key);
    win.push({ sender: String(sender || '未知'), text: truncateText(text, 200), time: Date.now() });
    if (win.length > 80) win.splice(0, win.length - 80);
    maybeQueueSlangExtraction(key);
  }

  // AI 提交黑话候选的限频：防止单个会话在短时间内刷大量候选。
  function allowSlangSubmit(key) {
    const now = Date.now();
    const arr = (slangSubmitTimes.get(key) ?? []).filter((t) => now - t < 60 * 60 * 1000);
    const recentMinute = arr.filter((t) => now - t < 60 * 1000).length;
    const MAX_PER_MINUTE = 2;
    const MAX_PER_HOUR = 10;
    if (recentMinute >= MAX_PER_MINUTE || arr.length >= MAX_PER_HOUR) return false;
    arr.push(now);
    slangSubmitTimes.set(key, arr);
    return true;
  }

  // 返回给 AI 的“公开黑话条目”（只含安全展示字段，不泄露内部字段）。
  //
  // 刻意**不含 evidence**：证据行的形状是 `{ key, sender, text, time }`，
  // 其中 text 是提交该词条的那个会话里的消息片段、key 是那个会话的名字。
  // 黑话库是全群共享的，带上 evidence 就等于让 A 群的 AI 读到 B 群的会话名和原话。
  // 控制台要证据走 `GET /api/slang`（原始条目，含 evidence，仅控制台可达）。
  function publicSlangEntry(e) {
    return {
      id: e?.id ?? '',
      content: e?.content ?? '',
      meaning: e?.meaning ?? '',
      usage: e?.usage ?? '',
      example: e?.example ?? '',
      risk: e?.risk ?? '',
      status: e?.status ?? SLANG_STATUS.CANDIDATE,
      source: e?.source ?? 'ai',
      count: Number(e?.count) || 0,
      updatedAt: e?.updatedAt ?? ''
    };
  }

  // 已确认黑话的公开列表（按出现次数排序，最多 injectMax 条）。
  function confirmedSlangListV2() {
    const max = Math.max(1, Math.min(30, Number(cfg.slang?.injectMax) || 8));
    return slangEntries
      .filter((e) => e.status === SLANG_STATUS.CONFIRMED && e.content && e.meaning)
      .sort((a, b) => (Number(b.count) || 0) - (Number(a.count) || 0))
      .slice(0, max)
      .map(publicSlangEntry);
  }

  function withSlangContext(promptText) {
    const now = new Date();
    const timeLine = `【当前时间】${now.toLocaleString('zh-CN', { hour12: false })}（${Intl.DateTimeFormat().resolvedOptions().timeZone}）`;
    const parts = [timeLine];
    if (cfg.slang?.enabled !== false) {
      const block = buildSlangContext(slangEntries, cfg.slang?.injectMax ?? 8);
      if (block) parts.push(block);
    }
    return parts.join('\n\n') + '\n\n' + promptText;
  }

  // 身份对齐置顶：只对群聊注入（私聊不需要，也避免把群成员映射带进私聊）。
  // 它不读 cfg.biliBridge.memory.enabled —— 对齐高于记忆同步开关，这是产品约定。
  function withAlignmentContext(key, promptText) {
    if (!String(key ?? '').startsWith('group:')) return promptText;
    const block = alignmentBriefBlock();
    if (!block) return promptText;
    if (String(promptText).includes('【身份对齐')) return promptText;
    return `${block}\n\n${promptText}`;
  }

  if (!cfg.allow.private.length && !cfg.allow.groups.length && cfg.allowAllWhenEmpty) {
    log('⚠️  白名单为空且 allowAllWhenEmpty=true：将转发所有私聊/群聊消息给 agent');
  } else if (!cfg.allow.private.length && !cfg.allow.groups.length) {
    // 否则这是一个「静默无响应」陷阱：消息全被丢弃，用户只看到 QQ 上毫无反应。
    log(`⚠️  白名单为空且 allowAllWhenEmpty=false：不会响应任何 QQ 消息。请在 config.json 填 allow.private / allow.groups，或在控制台 http://127.0.0.1:${cfg.consolePort} 填写白名单`);
  }
  // 人的黑名单：生效范围是「所有群 + 私聊」，很容易被人误以为只是"某个群禁言"，
  // 所以启动时明确打出来，避免出现"我明明拉黑了他，怎么还不理我"。
  if (cfg.deny?.users?.length) {
    log(`🚫 人的黑名单 deny.users：${cfg.deny.users.join(', ')} —— 无论在哪个群或私聊，这些人的消息一律不入库、不触发唤醒`);
    if (cfg.ownerQQ && cfg.deny.users.map(String).includes(String(cfg.ownerQQ))) {
      log(`⚠️  管理员 QQ ${cfg.ownerQQ} 在黑名单 deny.users 里：审批、私聊、管理命令都会被忽略。请从黑名单里移除`);
    }
  }
  // deny.private 只拦私聊，群里照常回应 —— 用户实测踩过（2026-10-23：把要「彻底拉黑」的人
  // 填进了私聊黑名单，然后在群里测试发现还在回）。只提示「不在 deny.users 里的人」，
  // 免得每次启动都刷一条无关噪音。
  {
    const userSet = new Set((cfg.deny?.users ?? []).map(String));
    const privateOnly = (cfg.deny?.private ?? []).map(String).filter((id) => !userSet.has(id));
    if (privateOnly.length) {
      log(`ℹ️  deny.private 只拦私聊（这些人在群里仍会被回应）：${privateOnly.join(', ')}；`
        + '想在群里也不理，请把他们加到 deny.users（设置页 QQ →「拉黑的人」）');
    }
  }
  // 未配置管理员 QQ 时，一串功能会「静默失灵」：审批永远无法被回答（agent 一直等到超时）、
  // 管理命令全部被拒、封闭 agent 模式实际不可达。这里在启动日志里说清楚，避免排查时误判。
  if (!cfg.ownerQQ) {
    log('⚠️  未配置 ownerQQ：审批/管理命令/封闭 agent 模式将全部不可用。请在 config.json 或控制台「访问与安全」页填写管理员 QQ');
  }
  if (cfg.socialV2?.voice?.allowAbsolutePath === true) {
    // 该开关曾经允许 AI 发送语音库之外的任意本机音频文件（prompt injection 可用来外发文件）。
    // 现在无论开关如何，AI 通道都只接受语音库内的文件；这里提示它已经不再放宽边界。
    log('ℹ️  socialV2.voice.allowAbsolutePath=true 已不再放宽 AI 通道：AI 发的语音始终只允许来自语音库（库外文件请用语音工具/CLI 发送）');
  }

  // DSH 侧
  //
  // 端口兜底：DSH 桌面端每次重启都换回环端口，而会话 Cookie 把 host:port 绑进签名，
  // 端口旧了只会 401。DSH 拉起本进程时带了 DSH_WEB_URL，start-with-dsh-port.bat 会先
  // 跑 scripts/sync-dsh-port.mjs；但直接 `npm start` 两条都没走，于是「QQ 有消息、
  // DSH 毫无反应」。这里在启动时补一次探测，只针对回环地址（远程 DSH 不覆盖）。
  if (!String(process.env.DSH_WEB_URL ?? '').trim() && isLoopbackBaseUrl(cfg.dsh.baseUrl)) {
    if (!(await probeDshBaseUrl(cfg.dsh.baseUrl))) {
      const found = await discoverDshBaseUrl();
      if (found) {
        log(`DSH 端口探测：${cfg.dsh.baseUrl || '（未配置）'} 连不上，实际在运行的是 ${found}，本次改用它（并写回 config.json）`);
        cfg.dsh.baseUrl = found;
        try {
          const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8'));
          raw.dsh = { ...(raw.dsh ?? {}), baseUrl: found };
          fs.writeFileSync(path.join(ROOT, 'config.json'), `${JSON.stringify(raw, null, 2)}\n`);
        } catch (error) {
          log(`写回 dsh.baseUrl 失败（不影响本次运行）：${error?.message ?? error}`);
        }
      } else {
        log(`⚠️ DSH 端口探测：${cfg.dsh.baseUrl || '（未配置）'} 连不上，也没找到正在运行的 DSH；QQ 消息会排队等待`);
      }
    }
  }
  const api = new NodeApiClient(cfg.dsh.baseUrl, undefined, {
    token: cfg.dsh.authToken,
    // true=用户在 config.json 里显式填的；false=从日志猜的。猜来的不优先于离线铸造。
    tokenExplicit: cfg.dsh.authTokenExplicit === true,
    header: cfg.dsh.authHeader,
    prefix: cfg.dsh.authPrefix,
    // 默认只允许把 launch token 交给回环地址；远程 DSH 需要显式 opt-in（见 dsh-client.ensureAuth）。
    allowRemote: cfg.dsh.allowRemote === true
  });
  // DSH 的模型目录 RPC：0.1.5 是 `session/modelCatalog`。**不能走基类门面**
  // `api.sessions.modelCatalog` —— 桥接钉住的 `@deepseek-ai/dsh-host-apiproxy@0.1.1-rc.2`
  // 的 sessions 门面里根本没有这个方法（只有 `models` → 已下线的 `session/models`），
  // 调用会抛 “api.sessions.modelCatalog is not a function”，让思考强度档位静默退回内置清单。
  // 这里直接用桥接自己覆写的 callUnary（它本来就是为「不依赖旧版客户端域方法」而存在的），
  // 并保留一次 `session/models` 回落以兼容更老的 DSH。
  const modelCatalogErrorLogged = new Set();
  async function fetchModelCatalog() {
    try {
      return await api.callUnary('session.modelCatalog', {});
    } catch (error) {
      const message = String(error?.message ?? error);
      if (!/not.?found|unknown|unsupported|404|invalid server-response/i.test(message)) throw error;
      return api.callUnary('session.models', {});
    }
  }
  const collectors = new Map(); // sessionId -> turn collector
  const sendToolSucceededSessions = new Set(); // sessionId：当前 turn 内 MCP 发送类工具至少成功一次
  const v2TurnStartAt = new Map(); // sessionId -> timestamp：reserved2 turn 开始时间，用于判断是否“无行动”
  const toolCallNames = new Map(); // sessionId -> Map<callId, toolName>：用于结果日志关联工具名
  const pendingSendToolCalls = new Map(); // sessionId -> Set<callId>：等待 tool/result 的发送类调用
  // reserved2 防“忘记设置唤醒条件”：key -> 当前是否等待 AI 处理唤醒回合 / 本回合已更新唤醒配置 / 连续未设置次数
  // key -> 开始等待的时间戳（带租约）：正在执行 qq_wait_for_messages 长轮询的会话，防止同一会话并发挂起。
  // 存时间戳而不是单纯放进 Set，是因为 handler 中间任何异常都会跳过 finishWait ——
  // 那样这个 key 会被永远 429 掉（DSH 的 fetch 不会主动断开连接，req 'close' 也不会触发）。
  const activeWaits = new Map();
  // 连续 wait 计数（2026-10-22）：模型会在一个回合里反复「等消息 → 再等消息」，
  // 每次 wait 都正常返回，回合就永远不结束，侧边栏一直显示“运行中”，还白烧 token。
  // 这里按会话限制：同一回合连续等待超过 2 次，就返回一条收尾提示，让它去设置唤醒/结束回合。
  const waitStreaks = new Map(); // leaseKey -> { count, lastAt }
  const WAIT_STREAK_LIMIT = 2;
  const WAIT_STREAK_RESET_MS = 10 * 60 * 1000;
  /**
   * 单次等待的租约上限：正常等待最长 = timeout 预算 + 静默窗口 + 5s 余量，
   * 这里给足余量；超过就认为上一次是异常退出留下的残留，允许新的等待接管。
   */
  const ACTIVE_WAIT_LEASE_MS = 15 * 60 * 1000;
  /**
   * 回合判忙租约：只要 `turn/start` 的结束信号（turn/end）丢了，会话就会**永久**判忙，
   * 之后所有唤醒只进 pendingWakeReasons、QQ 上表现为「它不理我了」，只能重启（issue #11/#23/#26/#19）。
   * 正常回合 1~3 分钟，最长工具调用（DSH 的 toolCallTimeoutMs）≈12 分钟，15 分钟足以覆盖任何
   * **还活着**的回合。过期只是不再判忙：collector 本身保留，真回复照常 flush，只是允许新唤醒排队。
   */
  const TURN_BUSY_LEASE_MS = 15 * 60 * 1000;
  const turnLeaseNoted = new Set(); // 租约过期的日志去重（每个 session 只记一次）
  const pendingWakeLeaseTimers = new Map(); // key -> timeout：防止 accepted 但无 turn/end 的唤醒把 key 永久标记为 busy
  const wakeConfigUpdatedKeys = new Set();
  const markReadCalledKeys = new Set();
  const wakeConfigMissCount = new Map();
  const reverse = new Map(); // sessionId -> conv key
  // 共享会话开关（要在「启动审计」之前就有，否则审计会先把合法共用删掉）：
  //   per-key 模式：一个 QQ 会话 ↔ 一个 DSH sessionId，共用 sessionId = 配置出错，要修；
  //   shared 模式：**故意**所有 key 指向同一个 sessionId，审计必须跳过，否则每次重启都把映射删光。
  const sharedMode = () => cfg.socialV2?.sessions?.shared === true;
  // 启动审计：多个 QQ 会话不能共用同一个 DSH sessionId，否则上下文会串成「一个会话」。
  // 共享会话模式下这是正常状态，不审计（阶段 6.1）。
  const sessionAudit = sharedMode() ? { duplicates: [], removed: [] } : dedupeSessionMappings(state.sessions);
  if (sessionAudit.removed.length) {
    for (const key of sessionAudit.removed) {
      delete state.sessions[key];
      delete state.sessionPolicies[key];
    }
    saveState();
    const message = `检测到 ${sessionAudit.duplicates.length} 个 sessionId 被多个 QQ 会话共用，已删除 ${sessionAudit.removed.length} 条映射；这些会话下一条消息会重建独立会话。`;
    log(`⚠️ ${message}`);
    try {
      gateEvents.record({
        gate: 'session',
        kind: 'fault',
        event: 'session-map-duplicate',
        action: 'repaired',
        reason: { code: 'SESSION_MAP_DUPLICATE', message },
        impact: '修复前这些群/私聊会共享同一段 DSH 上下文；修复后会各自重建。',
        recommendation: '无需操作；如仍看到同一会话，检查 DSH 侧是否把多个 key 指到同一 sessionId。',
      });
    } catch (error) {
      log(`[session] 记录重复会话审计失败：${error?.message ?? error}`);
    }
  }
  for (const [key, sessionId] of Object.entries(state.sessions)) reverse.set(sessionId, key);
  // 新版 DSH 事件流需要显式 follow；启动时为已持久化的 QQ 会话补上。
  for (const sessionId of Object.values(state.sessions)) api.events.follow(sessionId);

  // ── 共享会话（2026-11-22 用户要求：所有 QQ 群/私聊合并成一个 DSH 会话） ────────
  // 打开 socialV2.sessions.shared 后，所有 key 都指向 state.sharedSessionId 这一个会话；
  // state.sessions[key] 仍然照常写（都写同一个 sid），于是忙碌判定/思考强度/token 记账
  // 这些按 sid 的逻辑天然变成全局的。事件回流时「这条 turn 属于哪个 QQ 会话」靠
  // activeKeyBySession 记住（投递前写入），拿不到才退回 reverse 里的最后一个 key。
  // 注意：sharedMode() 已在上面「启动审计」之前定义（审计要跳过共享模式），这里不再重复声明。
  const SHARED_SESSION_PROMISE_KEY = '::shared';
  const activeKeyBySession = new Map(); // sessionId -> 当前正在处理的 QQ key
  function keyForSession(sessionId) {
    if (!sessionId) return undefined;
    return activeKeyBySession.get(sessionId) ?? reverse.get(sessionId);
  }
  /** 共享会话被重置/清空时，把所有绑在它上面的 key 一起解绑（DSH 侧会话由调用方归档）。 */
  function clearSharedSessionBinding(sessionId = state.sharedSessionId) {
    delete state.sharedSessionId;
    if (sessionId) activeKeyBySession.delete(sessionId);
    for (const [k, sid] of Object.entries(state.sessions)) {
      if (!sessionId || sid === sessionId) {
        delete state.sessions[k];
        delete state.sessionPolicies[k];
      }
    }
  }

  function conversationLabelV2(key) {
    const m = /^(group|private):(.+)$/.exec(String(key ?? ''));
    if (!m) return String(key ?? '');
    if (m[1] === 'private') {
      return String(m[2]) === String(cfg.ownerQQ ?? '') ? `主人私聊 ${m[2]}` : `私聊 ${m[2]}`;
    }
    let name = '';
    try { name = fishGroupNames.get(m[2]) ?? ''; } catch {}
    return name ? `群「${name}」${m[2]}` : `群 ${m[2]}`;
  }

  const emptyTurnStreak = new Map(); // sessionId -> { count, at }：共享会话连续无文本守卫
  const sessionPromises = new Map(); // key -> create promise（防并发重复创建）

  // ── Token 用量账本（控制台「令牌与花费」） ───────────────────────────────
  // 权威总量取 DSH 的 tokenUsage 投影（整条会话日志累计，含桥接启动前的历史），
  // 逐轮明细由 assistant/message 的 usage 折叠而来；花费在读取时按价目表折算。
  const priceTable = resolvePriceTable(cfg.pricing);
  const tokenLedger = createTokenLedger({
    file: TOKEN_USAGE_FILE,
    log: (...args) => log(...args),
    priceTable,
    // 会话 → QQ 会话归属：学习会话单独记账，其余未知会话归入「未归属」。
    resolveKey: (sessionId) => keyForSession(sessionId)
      ?? (learnerSessions.has(sessionId) || (slangLearnerSessionId && sessionId === slangLearnerSessionId)
        ? 'internal:黑话学习'
        : undefined)
  });

  // Phase 0A：只记录唤醒/prompt 字符数，不参与任何行为判断。
  const contextTelemetry = createContextTelemetry({
    file: path.join(STATE_DIR, 'context-telemetry-bridge.jsonl'),
    source: 'bridge',
    log: (...args) => log(...args),
  });
  let telemetryWakeSeq = 0;
  let lastWakePromptMeta = null;

  /** sessionId -> 最近一次已知的实际模型。切换模型会让单价差好几倍，所以按会话记。 */
  const sessionModels = new Map();
  const nominalModel = () => cfg.dsh?.model || 'deepseek-flash';

  function rememberModel(sessionId, selection) {
    const model = selection?.model;
    if (typeof model === 'string' && model) {
      sessionModels.set(sessionId, { model, provider: selection?.provider });
    }
  }

  /** 摄入一条会话事件到 token 账本；任何异常都不能影响 QQ 主链路。 */
  function recordSessionUsage(sessionId, event) {
    try {
      if (event?.type === 'model/selection') rememberModel(sessionId, event.data);
      const known = sessionModels.get(sessionId);
      tokenLedger.ingestEvent({
        sessionId,
        event,
        model: event?.data?.usage?.model ?? known?.model,
        provider: event?.data?.provider ?? known?.provider
      });
    } catch (error) {
      log('token 账本：摄入事件失败', error?.message ?? error);
    }
  }

  /**
   * 处理会话开场快照：
   * 1. `projections.tokenUsage` 是**整条会话日志**的权威累计桶（含桥接启动前的历史）；
   * 2. `records` 是最近若干条历史事件，用来回填「逐轮花费」。
   * 重连时该帧会重新下发，账本内部按 (turn, step, retry) + seq 做幂等折叠，不会翻倍。
   */
  function recordSessionSnapshot(sessionId, snapshot) {
    try {
      if (!snapshot) return;
      const selection = snapshot.projections?.values?.modelSelection;
      rememberModel(sessionId, selection?.lastUsed ?? selection?.pending ?? null);
      const known = sessionModels.get(sessionId);
      tokenLedger.ingestBaseline({
        sessionId,
        projection: snapshot.projections,
        at: Date.now(),
        model: known?.model ?? nominalModel(),
        provider: known?.provider ?? cfg.dsh?.provider
      });
      tokenLedger.ingestSnapshotRecords({ sessionId, records: snapshot.records });
      rebuildInFlightCollector(sessionId, snapshot.records);
    } catch (error) {
      log('token 账本：处理会话快照失败', error?.message ?? error);
    }
  }

  /**
   * 重连后重建「断线时正在跑的那个回合」的 collector。
   *
   * 为什么必须有这一步：`pumpMux` 的 finally 会在断线时清空 `collectors`（否则重连后
   * 旧状态会让回复重复累加）。而重连时 DSH **只**通过开场快照重放历史 —— 快照被刻意
   * 排除在事件通道之外（否则历史回合会被当成新回合重复发送）。于是断线前发出的
   * `turn/start` 再也补不回来：重连后到达的 live `turn/end` 找不到对应回合，
   * `createTurnCollector.push()` 返回 null ⇒ **这一轮的回复被静默丢弃**（QQ 上没消息、
   * 日志里没记录、token 却照付）。
   *
   * 修法：只把「有 turn/start 但没有 turn/end」的回合重放进 collector ——
   * 这些正是断线那一刻仍在进行的回合。已结束的回合一律不喂，所以不会重复回复。
   */
  function rebuildInFlightCollector(sessionId, records) {
    if (!Array.isArray(records) || !records.length) return;
    const eventOf = (entry) => (entry?.type === 'event' ? entry.event : entry);
    const open = new Set();
    for (const entry of records) {
      const event = eventOf(entry);
      if (event?.type === 'turn/start') open.add(event.data?.turn);
      else if (event?.type === 'turn/end') open.delete(event.data?.turn);
    }
    if (!open.size) return;
    const collector = createTurnCollector();
    let restored = 0;
    for (const entry of records) {
      const event = eventOf(entry);
      // 只回放未结束回合的文本来源：turn/start 建立回合，assistant/message 累积文本。
      if (event?.type !== 'turn/start' && event?.type !== 'assistant/message') continue;
      if (!open.has(event.data?.turn)) continue;
      collector.push(event);
      restored += 1;
    }
    if (!restored) return;
    collectors.set(sessionId, collector);
    // 恢复出来的回合也必须带起始时间，否则租约对它无从生效 —— 这正是
    // 「DSH 重启后忙标记永不复位」的那条路径（issue #19）。不知道真实起点时按现在算：
    // 活着的回合会在 turn/end 清掉；真丢了的回合最多再忙一个租约期就自动解除。
    if (!v2TurnStartAt.has(sessionId)) v2TurnStartAt.set(sessionId, Date.now());
    log(`重连后恢复了进行中的回合（${sessionId}，turn ${[...open].join(',')}）`);
  }

  // 唤醒“防卡死”租约：正常应在 turn/end 时删除 pendingWakeKeys；若 DSH 接受了但一直没回合结束，
  // 30 分钟后强制解除 busy 标记，避免该会话永久无法被唤醒。

  // DSH 可用性探活 + 重启容错队列：
  // DSH 重启期间收到的 QQ 消息先入队（不丢），DSH 恢复后按序补投。
  let dshReady = false;
  let dshCheckStarted = false;
  let currentMode = 'chat'; // chat | closed-agent | reserved（仿真模式，由 DSH settings / state/mode.json 驱动）
  let lastMode = currentMode;
  // closed-agent 模式使用的 DSH agent preset：留空表示「用 DSH 自己声明的默认 preset」。
  // 旧版本这里硬编码 'router-standard'，但 DSH 0.1.5 已移除该 preset，硬编码会导致
  // 创建出的会话挂不上 preset，进而被 DSH 套上 standard（含本地工具）。
  let closedAgentPreset = '';
  // DSH 侧真实的 preset 清单与默认 preset：旧版本这里是硬编码的 'router-standard'，
  // 但 DSH 0.1.5 已不存在该 preset，硬编码会让 closed-agent 模式永远挂不上 preset。
  let dshPresetIds = [];        // 当前 DSH 可用的 preset id 列表（agentPresets/list）
  let dshDefaultPreset = '';    // DSH settings `agent-presets.default`，取不到时用列表里的 isDefault
  const queued = new Map(); // key -> { promptText }[]
  const queuedHintAt = new Map(); // key -> timestamp（冷却提示）
  const QUEUE_MAX = 50;
  const QUEUE_HINT_COOLDOWN_MS = 30_000;
  const queueRetries = new Map(); // key -> 连续补投失败次数（用于退避/暂停恢复）

  // reset 竞态导致 ensureSession 抛「会话创建期间已重置」时，把消息放回队列稍后重试。
  // 已在队列中的相同文本不重复入队。
  const enqueueForRetry = (key, promptText, opts = {}) => {
    const items = queued.get(key) ?? [];
    if (!items.some((it) => it.promptText === promptText)) {
      if (items.length >= QUEUE_MAX) {
        items.shift();
        log(`队列满（${QUEUE_MAX}），丢弃最旧消息 (${key})`);
      }
      items.push({ promptText, farewell: !!opts.farewell, silent: !!opts.silent, media: opts.media ?? [], wakeReason: opts.wakeReason });
      queued.set(key, items);
    }
    queueRetries.delete(key); // 新消息入队视为新的机会，重置退避计数
    setTimeout(() => { flushQueue(); }, 3000);
  };

  // 从 DSH settings 读取桥接模式；命名空间未注册时回退本地 state/mode.json
  async function refreshMode() {
    try {
      const s = unwrap(await api.settings.describe({}), 'settings.describe');
      // DSH 的默认 preset（`agent-presets` 命名空间的 default）——closed-agent 的兜底值来源
      const presetNs = s.namespaces.find((n) => n.ns === 'agent-presets');
      const defaultPreset = settingFromDshNamespace(presetNs, 'default');
      if (typeof defaultPreset === 'string' && defaultPreset) {
        dshDefaultPreset = defaultPreset;
      }
      const ns = s.namespaces.find((n) => n.ns === 'qq-mode');
      // 规范化后再比较：`simulation` 也走这里（见 MODE_INPUT_ALIASES）。
      // 读取必须 user 层优先：DSH 0.2.0-rc.2 写完 settings 后同进程内 value 不更新，
      // 只读 value 会让控制台切的模式被 5 秒轮询改回去（issue #22）。
      const fromDsh = normalizeModeInput(settingFromDshNamespace(ns, 'mode'));
      if (fromDsh) {
        currentMode = fromDsh;
        // DSH 设置页也可配置管理员 QQ；**留空表示不覆盖 config.json**
        // （见 plugins/qq-mode-console 的 schema 描述）。这里必须显式判断空串：
        // normalizeOwnerQQ('') 返回 null，若照旧 `!== undefined` 就直接赋值，
        // 设置页每次轮询都会把 config.json 里的 ownerQQ 抹成 null —— 而 5 秒一次的
        // refreshMode 会让它「几秒后必然发生」，后果是 closed-agent 谁都不放行、
        // 审批/提问永远等不到管理员回答。
        const rawOwnerValue = settingFromDshNamespace(ns, 'ownerQQ');
        if (rawOwnerValue !== undefined) {
          const rawOwner = String(rawOwnerValue ?? '').trim();
          if (rawOwner) {
            try {
              cfg.ownerQQ = normalizeOwnerQQ(rawOwner);
            } catch (error) {
              log(`DSH settings ownerQQ 无效，已忽略: ${error?.message ?? error}`);
            }
          }
        }
        // DSH 的 qq-mode schema 只有 mode / ownerQQ 两个字段，没有 closedAgentPreset；
        // 该值仍以本地 state/mode.json 为准（用 typeof 判断，允许用空串显式清空），
        // 否则这里提前 return 会让控制台的 preset 下拉变成永远不生效的死设置。
        const localPreset = readJsonSafe(path.join(STATE_DIR, 'mode.json'), null);
        if (typeof localPreset?.closedAgentPreset === 'string') {
          closedAgentPreset = localPreset.closedAgentPreset;
        }
        return;
      }
    } catch {}
    const local = readJsonSafe(path.join(STATE_DIR, 'mode.json'), null);
    const fromLocal = local ? normalizeModeInput(local.mode) : null;
    if (fromLocal) currentMode = fromLocal;
    if (typeof local?.closedAgentPreset === 'string' && local.closedAgentPreset) {
      closedAgentPreset = local.closedAgentPreset;
    }
  }

  /** 拉取 DSH 当前可用的 agent preset 清单（供控制台下拉与 closed-agent 兜底使用）。 */
  async function refreshPresetList() {
    try {
      const { presets: list } = unwrap(await api.agentPresets.list({}), 'agentPresets.list');
      dshPresetIds = list.map((p) => String(p.id));
      if (!dshDefaultPreset) {
        const marked = list.find((p) => p.isDefault === true);
        if (marked) dshDefaultPreset = String(marked.id);
      }
    } catch (error) {
      log(`获取 DSH preset 列表失败：${error?.message ?? error}（会话将按配置的 preset 尝试创建）`);
    }
  }

  /** 当前模式是否允许该会话进入 */
  function modeAllowed(key, kind, id, cfg, mode) {
    if (mode === 'closed-agent') {
      // 封闭 agent 模式：仅 owner 私聊
      return key === `private:${String(cfg.ownerQQ ?? '')}`;
    }
    // chat / reserved / reserved2（仿真模式，暂同 chat 白名单）
    return allowed(kind, id, cfg);
  }

  /**
   * 解析一个 preset 名。
   *
   * strict=false（closed-agent，仅 owner 私聊）：名字不可用时回退到 DSH 默认 preset ——
   *   那里本来就用完整工具面，回退不构成提权。
   * strict=true（chat / reserved / reserved2，会话可能属于 QQ 群）：名字不可用时返回 ''，
   *   表示「没有可安全使用的 preset」，由调用方拒绝建会话（fail-closed）。
   *   **绝不能回退到 DSH 默认 preset（standard）**：standard 含 bash/文件读写等本地工具，
   *   一旦套在群聊会话上，群友即可驱动一个能操作本机的 agent（见 RULES.md「无本地工具」）。
   */
  function resolvePresetName(name, { strict = false } = {}) {
    const wanted = String(name ?? '').trim();
    if (!wanted) return strict ? '' : (dshDefaultPreset || '');
    // DSH 可能接受未知 preset 并套用默认值；清单未知时也必须 fail-closed。
    if (dshPresetIds.length === 0) return strict ? '' : wanted;
    if (dshPresetIds.includes(wanted)) return wanted;
    log(`⚠️ preset "${wanted}" 不在 DSH 可用清单（${dshPresetIds.join(', ')}）中`);
    if (strict) {
      log(`⛔ 群聊/仿真会话缺少 preset "${wanted}"，拒绝回退到 DSH 默认 preset（会把本地工具暴露给 QQ 群）；请运行 node scripts/setup-dsh.mjs 并重启 DSH`);
      return '';
    }
    return dshDefaultPreset || '';
  }

  /** 当前模式下的会话预设；返回 undefined 表示「该模式下没有可安全使用的 preset」 */
  function modePreset(key, mode, cfg) {
    if (mode === 'closed-agent') {
      const chosen = resolvePresetName(closedAgentPreset);
      if (!chosen) log('⚠️ 无法确定 closed-agent 的 preset（DSH preset 清单未知），将按 DSH 默认 preset 建会话');
      return chosen || undefined;
    }
    // 二代仿真模式优先使用 socialV2.agentPreset；未配置时回退到默认聊天预设。
    // 非 closed-agent 一律 strict：宁可建不出会话，也不给群聊套上带本地工具的默认 preset。
    const wanted = mode === 'reserved2' ? (cfg.socialV2?.agentPreset || cfg.agentPreset) : cfg.agentPreset;
    return resolvePresetName(wanted, { strict: true }) || undefined;
  }

  /** 判断一个会话 key 是否仍被当前模式/白名单允许（供唤醒调度与 HTTP 路由共用）。 */
  function isSessionAllowedInCurrentMode(key) {
    const m = /^(group|private):(\d+)$/.exec(key);
    if (!m) return false;
    return modeAllowed(key, m[1], Number(m[2]), cfg, currentMode);
  }

  function sessionPolicy(key) {
    return JSON.stringify([currentMode, modePreset(key, currentMode, cfg) ?? '', currentMode === 'closed-agent' ? cfg.ownerQQ : null]);
  }

  function isCurrentSession(key, sessionId) {
    return isSessionAllowedInCurrentMode(key) && state.sessions[key] === sessionId
      && state.sessionPolicies[key] === sessionPolicy(key);
  }

  /**
   * 让 DSH 停下一个已经不再属于桥接的会话：先清队列再取消在途 turn，最后归档。
   * 拆出来是因为所有「撤销映射」的路径都必须做同样的事（retireSession / session-reset /
   * workspace-reset / reset，以及控制台的二代状态重置）—— 少一处就会留下
   * 「DSH 还在烧 token、桥接已经收不到也发不出」的静默黑洞。
   */
  function stopRetiredSessionWork(sessionId, key = '') {
    void (async () => {
      try { await withTimeout(api.stopSessionWork(sessionId), DSH_CONTROL_TIMEOUT_MS, 'stopSessionWork'); }
      catch (error) { log(`⚠️ 停止旧会话失败 ${key}：${error?.message ?? error}；本地映射已撤销，请在 DSH 检查旧任务`); }
      try { await withTimeout(api.workspace.archiveSession({ sessionId }), DSH_CONTROL_TIMEOUT_MS, 'archiveSession'); }
      catch (error) { log(`归档失效会话失败 ${key}: ${error?.message ?? error}`); }
    })();
  }

  /**
   * 清掉「按会话 key 记账」的内存态。
   *
   * 为什么单独抽出来：这些 Map/Set 分散在文件各处，退役路径（retireSession）、
   * 手动重置（/api/session/reset、/reset、workspace reset）、二代状态重置
   * 各自只清了其中一部分 —— 于是「哪个 key 清哪个不清」完全靠人记。
   * 结果是有界但真实的慢性泄漏：被移出白名单的会话，其 lastSendFailed、
   * 限流时间戳会一直留在内存里。所有撤销会话映射的路径都必须调用这里。
   */
  function forgetConversationCaches(key) {
    lastSendFailed.delete(key);
    activeWaits.delete(key);
    queuedHintAt.delete(key);
    slangSubmitTimes.delete(key);
    feedbackTimes.delete(key);
    wakeConfigMissCount.delete(key);
    wakeConfigUpdatedKeys.delete(key);
    markReadCalledKeys.delete(key);
  }

  /**
   * 只让 DSH 停下这个会话的在途工作，**不归档**。
   * 2026-11-28 用户要求「把删会话的功能给删了」：会话删了历史就找不回来，
   * 所以所有「撤销映射」的路径只允许停工作，绝不 archive。
   */
  function stopSessionWorkOnly(sessionId, key = '') {
    void (async () => {
      try { await withTimeout(api.stopSessionWork(sessionId), DSH_CONTROL_TIMEOUT_MS, 'stopSessionWork'); }
      catch (error) { log(`⚠️ 停止会话 ${key || sessionId} 失败：${error?.message ?? error}`); }
    })();
  }

  /**
   * DSH 健康审计（只报告，不擅自重建会话）：
   *   ① profile 里的 MCP 注册被升级摘掉 → 新会话拿不到 qq_* 工具，机器人只会「收到消息发不出去」。
   *   ② 会话 preset 与当前配置不一致 → 工具表是建会话时定死的，理论上要重建。
   * ② 默认**只记事件**；真要让桥接自己退役会话，得显式打开 socialV2.dsh.autoRebuildSession。
   */
  async function auditDshHealth(reason = 'dsh-ready') {
    try {
      const home = process.env.USERPROFILE || os.homedir();
      const check = checkProfileMcp(home);
      if (check.checked > 0 && !check.ok) {
        const broken = check.broken[0];
        gateEvents.record({
          gate: 'dsh', kind: 'fault', event: 'dsh-profile-mcp-missing', action: 'blocked',
          level: 'L2',
          reason: { code: 'DSH_PROFILE_MCP_MISSING', message: `profile ${broken?.profile ?? '?'} 缺少 MCP：${(broken?.missing ?? []).join(', ')}` },
          impact: 'DSH 升级可能摘掉了 surfcore 的 MCP 注册：新会话拿不到 qq_* 工具，机器人收到消息也发不出来。',
          recommendation: '请在**宿主机终端**运行 node scripts/setup-dsh.mjs <profile>（QQ 会话里的模型没有本地工具权限，跑不了这条）；脚本本身不会重启 DSH，跑完需完全退出并重开 DSH；旧会话可能仍需在控制台重置一次。',
          confidence: 'confirmed',
          dedupeKey: 'dsh-profile-mcp-missing',
          evidence: { manualOnly: true, quote: 'setup-dsh.mjs', checked: check.checked, broken: check.broken.map((b) => b.profile) },
        });
        log(`⚠️ DSH profile 缺 MCP（${broken?.profile ?? '?'}）：${(broken?.missing ?? []).join(', ')}；qq_* 工具可能不可用，请重跑 setup-dsh.mjs 并重启 DSH`);
      }
    } catch (error) {
      log(`[dsh-health] profile 检查失败（继续）：${error?.message ?? error}`);
    }
    try {
      const list = unwrap(await withTimeout(api.sessions.list({}), DSH_CONTROL_TIMEOUT_MS, 'sessions.list'), 'session.list');
      const byId = new Map((list.items ?? []).map((item) => [item.sessionId, item]));
      const autoRebuild = cfg.socialV2?.dsh?.autoRebuildSession === true;
      let rebuilt = 0;
      const details = [];
      for (const [key, sid] of Object.entries(state.sessions ?? {})) {
        const item = byId.get(sid);
        if (!item) continue;
        const expected = modePreset(key, currentMode, cfg);
        if (!presetMismatch(expected, item.agentPreset)) continue;
        details.push({ key, expected: expected ?? '', actual: item.agentPreset });
        if (autoRebuild) { retireSession(key); rebuilt += 1; }
      }
      if (details.length > 0) {
        gateEvents.record({
          gate: 'dsh', kind: 'fault', event: 'session-preset-rebuilt', action: autoRebuild ? 'blocked' : 'observed',
          level: 'L1',
          reason: { code: 'SESSION_PRESET_MISMATCH', message: `${details.length} 个会话的 preset 与当前配置不一致${autoRebuild ? '，已重建' : '（未自动重建）'}` },
          impact: autoRebuild
            ? '旧会话的工具表在创建时定死；重建后会按当前 preset 重新拉 qq_* 工具（上下文会重新开始）。'
            : '旧会话的工具表在创建时定死；不重建的话，这条会话可能一直调用不到当前 preset 里的工具。',
          recommendation: '无需操作；若仍没有 qq_* 工具，请在宿主机终端运行 setup-dsh.mjs（QQ 内模型无法执行本地命令），再完全重启 DSH。要桥接自动重建，打开 socialV2.dsh.autoRebuildSession。',
          confidence: 'confirmed',
          dedupeKey: 'session-preset-rebuilt',
          evidence: { manualOnly: true, autoRebuild, rebuilt, details: details.slice(0, 10) },
        });
        log(`[dsh-health] preset 不一致的会话 ${details.length} 个（${autoRebuild ? '已重建' : '仅记录'}）：${details.map((d) => d.key).join(', ')}`);
      }
    } catch (error) {
      log(`[dsh-health] 会话审计失败（继续）：${error?.message ?? error}`);
    }
  }

  /** 取出「上一次换会话时留下的交接」，取一次就清（避免下一轮重复注入）。 */
  function consumeHandoffV2(key) {
    const st = getSocialV2State(key);
    const block = String(st?.handoffPending ?? '').trim();
    if (!block) return '';
    st.handoffPending = '';
    try { saveSocialV2State(); } catch { /* 状态写失败不影响这一轮 */ }
    return block;
  }

  /**
   * 会话滚动：上下文到阈值就换一个新会话（默认关，`socialV2.context.enabled`）。
   *
   * 三条硬约束（照上游 v0.8.9 的教训）：
   *   ① 不在「这一轮正要投递」时 retireSession——它会轮换 agentToken，而模型手里的提示词
   *      还是旧 token，结果这一轮回复 403 丢失。所以先记 `rolloverPending`，下一轮投递开始前再换。
   *   ② 交接块只在「真的换会话」那一轮生成；生成不出来（内容太少）就不注入，宁可没有。
   *   ③ 换会话后把轮数/token 基线清零，否则下一个会话一开始就判定该滚。
   */
  function maybeRollSessionV2(key, { forceRoll = false } = {}) {
    const sessionId = state.sessions[key];
    if (!sessionId) return null;
    const st = getSocialV2State(key);
    if (!st || st.rolling) return null;
    const rollCfg = normalizeRolloverConfig(cfg.socialV2?.context ?? {});
    if (rollCfg.enabled !== true && st.rolloverPending !== true) return null;
    const contextTokens = Math.max(0, Number(tokenLedger.sessionContextTokens?.(sessionId)) || 0);
    const totalTokens = Math.max(0, tokenLedger.sessionTotal(sessionId) - (Number(st.sessionBaseTokens) || 0));
    const wakes = (Number(st.sessionTurns) || 0) + 1;
    const shouldRoll = st.rolloverPending === true
      || shouldRollSession({ contextTokens, turns: wakes, config: rollCfg })
      || (forceRoll && rollCfg.enabled === true);
    if (!shouldRoll) {
      st.sessionTurns = wakes;
      st.sessionTokens = totalTokens;
      saveSocialV2State();
      return null;
    }
    if (st.rolloverPending !== true && forceRoll !== true) {
      st.sessionTurns = wakes;
      st.sessionTokens = totalTokens;
      st.rolloverPending = true;
      saveSocialV2State();
      log(`[rollover] ${key} 上下文 ${contextTokens} / 累计 ${totalTokens} token / ${wakes} 次唤醒，下一轮投递开始前换会话（本轮不轮换，避免 token 失效）`);
      return { deferred: true, contextTokens, totalTokens, wakes };
    }
    st.rolling = true;
    try {
      const closureSummary = String(st.closure?.summary ?? '').trim();
      const block = rollCfg.summary
        ? buildHandoffBlock({
          key,
          recent: Array.isArray(st.recentMessages) ? st.recentMessages : [],
          closure: closureSummary,
          config: rollCfg,
        })
        : '';
      st.handoffPending = handoffIsUseful(block) ? block : '';
      st.sessionTurns = 0;
      st.sessionTokens = 0;
      st.sessionBaseTokens = 0;
      st.rolloverPending = false;
      saveSocialV2State();
      retireSession(key);
      log(`[rollover] ${key} 上下文 ${contextTokens} / 累计 ${totalTokens} token / ${wakes} 次唤醒，换新会话${st.handoffPending ? '（带交接）' : ''}`);
      return { contextTokens, totalTokens, wakes, handoff: Boolean(st.handoffPending) };
    } finally {
      st.rolling = false;
    }
  }

  function retireSession(key) {
    const sessionId = state.sessions[key];
    delete state.sessions[key];
    delete state.sessionPolicies[key];
    if (sharedMode() && sessionId && state.sharedSessionId === sessionId) {
      // 共享会话是「多条 key 共用同一个 DSH 会话」：退役其中一条 key 时**绝不能**连带
      // 清掉其它 key 的映射。2026-11-28 实测事故：pruneStaleGroupSessions 因为一个
      // 退群的 key 调到这里，结果 state.sharedSessionId 被删、六个 key 全被清空，
      // sessions.json 变成 {"sessions":{}}，她所有群/私聊一起失忆。
      const stillBound = Object.values(state.sessions).some((sid) => sid === sessionId);
      if (!stillBound) delete state.sharedSessionId;
    }
    // 按 key 记账的内存态在**有映射和无映射时都要清**：一条被移出白名单、
    // 但从未成功建过会话的 key 同样会留下限流时间戳与失败标记。
    forgetConversationCaches(key);
    if (!sessionId) return;
    reverse.delete(sessionId);
    collectors.delete(sessionId);
    sessionModels.delete(sessionId);
    modelAppliedSessions.delete(sessionId);
    sendToolSucceededSessions.delete(sessionId);
    pendingSendToolCalls.delete(sessionId);
    v2TurnStartAt.delete(sessionId);
    turnLeaseNoted.delete(sessionId);
    toolCallNames.delete(sessionId);
    social.silentTurns.delete(sessionId);
    social.exitingSessions.delete(sessionId);
    // 退役的会话要退订：否则 _desiredFollows 只增不减，每次重连都会为它重开一条
    // follow 流并重发一整份历史快照（内存与重连延迟都随会话数线性增长）。
    api.events.forget?.(sessionId);
    const entry = pending.get(key);
    if (entry) { clearTimeout(entry.timer); void cancelPendingEntry(entry).catch(() => {}); }
    pending.delete(key);
    clearSocialV2Timers(key);
    cancelSocialTimers(key);
    disarmPendingWakeLease(key);
    pendingWakeKeys.delete(key);
    const st = socialV2.conversations.get(key);
    if (st) {
      // 保留旧 token 在脱敏集合中，但撤销它的调用权限。
      st.agentToken = crypto.randomBytes(24).toString('hex');
      rememberAgentToken(key, st.agentToken);
      st.bootstrapSent = false;
      st.modelSeenSeqs = new Set();
    }
    saveState();
    saveSocialV2State();
    stopSessionWorkOnly(sessionId, key);
    log(`会话权限已变化，停用旧映射 ${key} -> ${sessionId}（不归档，历史保留）`);
  }

  /**
   * 清理「已经退出 / 被移出的群」留下的会话和状态。
   * 人退群了但本地还留着 group:<id> 的会话 → 主动检查/搭话会继续给它排程，
   * 群里没人说话也照样唤醒、烧 token。登录后拿一次真实群列表，把不在列表里的群整体退役。
   */
  async function pruneStaleGroupSessions() {
    try {
      const res = await bot.request('get_group_list', {});
      if (!res || res.status !== 'ok' || !Array.isArray(res.data)) return;
      const alive = new Set(res.data.map((g) => String(g.group_id)));
      const stale = [];
      for (const key of Object.keys(state.sessions || {})) {
        if (!key.startsWith('group:')) continue;
        if (alive.has(key.slice(6))) continue;
        stale.push(key);
      }
      for (const key of [...socialV2.conversations.keys()]) {
        if (!key.startsWith('group:')) continue;
        if (alive.has(key.slice(6))) continue;
        if (!stale.includes(key)) stale.push(key);
      }
      for (const key of stale) {
        try {
          // 共享模式下所有 key 共用同一个 DSH 会话：退一个群只应该摘掉这个 key 的绑定，
          // 绝不能调 retireSession —— 那会把共用会话停掉归档，其余群/私聊一起失忆。
          if (sharedMode() && state.sharedSessionId && state.sessions[key] === state.sharedSessionId) {
            delete state.sessions[key];
            delete state.sessionPolicies[key];
            forgetConversationCaches(key);
            delete activeKeyBySession.get(state.sharedSessionId);
          } else {
            retireSession(key);
          }
        } catch { /* 单个失败不影响其它 */ }
        try { socialV2.conversations.delete(key); } catch { /* ignore */ }
      }
      if (stale.length) {
        saveState();
        saveSocialV2State();
        log(`[清理] 已退出群的会话与状态：${stale.join(', ')}`);
      }
    } catch (error) {
      log('[清理] 检查已退出群失败：', error?.message ?? error);
    }
  }

  function reconcileSessionPolicies() {
    // DSH preset 清单未知时**绝不能**做退役判定。
    //
    // 为什么：`sessionPolicy()` 包含 `modePreset()` 的结果，而 `modePreset()` 依赖
    // `dshPresetIds`（来自 DSH 的 `agentPresets/list`）。启动瞬间或一次瞬时失败时
    // 这个清单可能是空的，`resolvePresetName(strict)` 于是返回 ''，算出来的策略就变成
    // `["reserved2","",null]` —— 与已存的 `["reserved2","qq-chat-v2",null]` 不等，
    // 于是**所有** QQ 会话在这一个 tick 里被集体退役：DSH 会话被停掉归档、agentToken 轮换、
    // 映射删除，每个群的上下文全丢，日志里只有一句「会话权限已变化」。
    // 一次网络抖动换来全体失忆，代价完全不成比例。清单为空时宁可不判定，等下一轮。
    if (dshPresetIds.length === 0) return;
    for (const [key, sessionId] of Object.entries(state.sessions)) {
      if (!isCurrentSession(key, sessionId)) retireSession(key);
    }
  }

  let flushingQueue = false;
  let flushQueueAgain = false;
  const flushQueue = async () => {
    // 尾沿重跑：单飞锁只是「别并发跑」，不能把后来的请求直接丢掉。
    // 旧写法在 flush 正在 await 时（一次失败可能卡上 60 秒）把重试定时器的调用直接 return，
    // 于是**再也没有人重新排一次 flush**，队列里的消息会一直躺到下次收到新消息为止。
    if (flushingQueue) { flushQueueAgain = true; return; }
    flushingQueue = true;
    try {
      const entries = [...queued.entries()];
      queued.clear();
      for (const [key, items] of entries) {
        let sent = 0;
        let failed = 0;
        for (let i = 0; i < items.length; i++) {
          const item = items[i];
          try {
            const [kind, idStr] = key.split(':');
            const id = Number(idStr);
            if (!modeAllowed(key, kind, id, cfg, currentMode)) {
              log(`补投跳过未授权会话 ${key}（当前模式 ${currentMode}）`);
              continue;
            }
            const result = await deliverPrompt(key, item.promptText, { farewell: item.farewell, silent: item.silent, media: item.media ?? [], wakeReason: item.wakeReason });
            if (!result.ok) {
              log(`补投失败 ${key}: ${result.error || '未知错误'}`);
              failed += 1;
              const rest = items.slice(i);
              const existing = queued.get(key) ?? [];
              queued.set(key, rest.concat(existing));
              break;
            }
            queueRetries.delete(key);
            sent += 1;
          } catch (error) {
            log(`补投异常 ${key}: ${error?.message ?? error}`);
            failed += 1;
            // 当前项 + 剩余项整体放回，避免丢失；旧消息优先
            const rest = items.slice(i);
            const existing = queued.get(key) ?? [];
            queued.set(key, rest.concat(existing));
            break;
          }
        }
        log(`已补投 ${key}: 成功 ${sent} 条，失败 ${failed} 条`);
        if (failed > 0) {
          const retries = (queueRetries.get(key) ?? 0) + 1;
          queueRetries.set(key, retries);
          if (retries > 5) {
            log(`补投持续失败，暂停快速重试，队列保留 (${key})，60 秒后恢复一次`);
            setTimeout(() => {
              queueRetries.delete(key);
              flushQueue();
            }, 60000);
          } else {
            const delay = Math.min(3000 * Math.pow(2, retries - 1), 60000);
            setTimeout(() => { flushQueue(); }, delay);
          }
        }
      }
    } finally {
      flushingQueue = false;
      if (flushQueueAgain) {
        flushQueueAgain = false;
        // 队列里还有东西才继续；用 setTimeout 让出一次事件循环，避免同步递归。
        if (queued.size > 0) setTimeout(() => { flushQueue(); }, 200);
      }
    }
  };
  const checkDsh = async () => {
    let ok = false;
    try {
      await api.settings.describe({});
      ok = true;
    } catch {}
    if (ok) {
      await refreshMode();
      // DSH 起来后拉一次 preset 清单；DSH 重启（dshReady 由 false 变 true）时再拉一次。
      if (!dshReady || dshPresetIds.length === 0) {
        try { await refreshPresetList(); } catch {}
      }
      reconcileSessionPolicies();
      if (!dshReady) {
        dshReady = true;
        lastMode = currentMode;
        log(`DSH 已就绪（模式: ${currentMode}）`);
        // 升级后自检：MCP 注册还在不在、会话 preset 是否过期（只报告，不擅自重建）。
        void auditDshHealth('dsh-ready');
        // 每天定时早安（DSH 在线才排定；桥接重启会重新排）
        try { scheduleMorningGreeting(); } catch (error) { log(`[早安] 排定失败：${error?.message ?? error}`); }
        // 在线时每群每小时最多主动 @ 一次
        try { startProactiveScheduler(); } catch (error) { log(`[搭话] 启动失败：${error?.message ?? error}`); }
        // 目的机制：定期从近期记忆里提炼目的，主动私聊主人（默认开，可关）。
        if (cfg.purpose?.enabled !== false) {
          try { startPurposeLoop(); } catch (error) { log(`[目的] 启动失败：${error?.message ?? error}`); }
        }
        if (currentMode === 'reserved2') {
          // 首次确定模式为 reserved2 后再恢复持久化的有限睡眠定时器，
          // 避免在 initial chat 模式下设置定时器导致 timeout 唤醒被模式守卫吞掉。
          for (const key of socialV2.conversations.keys()) {
            setupSleepTimerV2(key);
            scheduleProactiveCheckV2(key);
          }
          log('桥接模式已确定为 reserved2，恢复有限睡眠定时器');
          // 2026-10-31：重启前积压的 unread 不会触发事件，必须显式补唤醒；白名单也要先纠正。
          reconcileAllowlist('dsh-ready');
          wakeBacklogConversations('boot');
        }
        try { await flushQueue(); } catch (error) { log('补投队列异常:', error?.message ?? error); }
        // DSH 恢复后，把离线期间攒下的黑话学习窗口补触发
        for (const key of [...slangWindows.keys()]) maybeQueueSlangExtraction(key);
      } else if (currentMode !== lastMode) {
        if (lastMode === 'reserved' && currentMode !== 'reserved') {
          cleanupSocialForModeChange();
          log('桥接模式已离开一代仿真模式，清理社交状态');
        }
        if (lastMode === 'reserved2' && currentMode !== 'reserved2') {
          clearAllSocialV2Timers();
          drainAllPromptQueues('模式切换，已取消排队中的投递');
          log('桥接模式已离开二代仿真模式，清理 reserved2 定时器与排队投递');
        }
        if (currentMode === 'reserved2' && lastMode !== 'reserved2') {
          for (const key of socialV2.conversations.keys()) {
            setupSleepTimerV2(key);
            scheduleProactiveCheckV2(key);
          }
          log('桥接模式已进入二代仿真模式，重建有限睡眠定时器');
        }
        log(`桥接模式已切换为: ${currentMode}`);
        lastMode = currentMode;
      }
    } else if (dshReady) {
      dshReady = false;
      log('⚠️ DSH 不可用（重启中？），QQ 消息将入队等待');
    }
  };
  function startDshWatch() {
    if (dshCheckStarted) return;
    dshCheckStarted = true;
    checkDsh();
    setInterval(checkDsh, 5000);
  }

  // ── SnowLuma 上游健康：**连上了 ≠ 收得到** ──────────────────────────────────
  //
  // 为什么必须有这一段（这是一个真实存在的、被误诊过的失败形态）：
  // SnowLuma 用原生组件（`native/snowluma-win32-x64.{dll,node}`）挂进 QQ 客户端进程
  // 才能拿到消息，它自己的日志里管这层叫 `[Hook]`。这层会退化：
  //     WARN [Hook] receive path stale: ... silentFor=136193ms; reporting good=false
  // 而 **SnowLuma 进程与它的 OneBot WebSocket 都还活着**。于是桥接这边一切正常：
  // WebSocket 是通的、`bot.on('open')` 打过「SnowLuma 已连接」，控制台没有任何异常，
  // 但群里一条消息都不来 —— 运维看到的现象是「接了但没反应」，而**没有任何证据指向
  // SnowLuma 的 hook**，于是被报成「qq-bridge 注入失败」。
  //
  // 桥接本身**不可能**造成这种失败：它没有任何原生/注入面（依赖全纯 JS，源码里
  // 没有 .dll/.node/FFI/进程注入），也不启动、不控制 SnowLuma 与 QQ。它能做、也应该做的
  // 是**把这个失败变得可诊断**。
  //
  // 信号从哪来（**两处都实测核对过 SnowLuma 1.14.9 的运行时源码，别凭直觉改**）：
  //
  //   ① **心跳载荷里的 `status.good`** —— 权威信号，且是免费的。
  //      SnowLuma 每 30s 由**自己的定时器无条件**发一个 heartbeat
  //      （`index.mjs` 的 `HEARTBEAT_INTERVAL = 3e4` / `startHeartbeat()`），
  //      载荷里带 `status: { online, good: online && bridge.receiveHealthy }`。
  //      `receiveHealthy` 是它**对「QQ → hook → 我」这条接收链路**的自评，
  //      静默约 105s 就翻 false。所以：读心跳里的 good 就等于拿到了 hook 的健康度。
  //      ⚠️ 注意它**不经过** QQ 事件流水线 —— 心跳是本地生成的，所以"没有事件包"
  //      **不能**用来判断 hook 死活（见下方 ② 的措辞）。
  //
  //   ② `get_status` 的 `good`/`online` —— 与 ① 同源，用于①长期收不到时的兜底轮询。
  //      ⚠️ **不要用 `get_login_info` 取 good**：它只返回 `{ user_id, nickname }`。
  //      取错字段不会报错（SDK 只校验 status/retcode 信封，不校验 data 载荷），
  //      good 会永远停在 null —— 本文件第一版就是这么写的，等于权威信号整条是死代码。
  //      `src/mcp-snowluma-safe.js` 的 snowluma_status 工具是对的取法（get_login_info
  //      拿昵称 + get_status 拿 online/good），可对照。
  //
  //   ③ `bot_status`（账号会话上下线）—— SnowLuma 1.14.17 起才有，老运行时永不触发，
  //      所以只是加分项，不能作为唯一依据。
  //
  //   ④ 「距最近一个事件包的时长」—— 只能证明**SnowLuma 进程与 WS 链路还活着**，
  //      **不能**证明 hook 收得到 QQ 数据（心跳会一直来）。所以它只作为兜底提示，
  //      阈值取很宽，措辞必须留余地。
  const SNOWLUMA_STATUS_POLL_MS = 60_000;
  const SNOWLUMA_SILENCE_WARN_MS = Math.max(60_000, Number(cfg.snowluma?.silenceWarnMs) || 10 * 60_000);
  const snowlumaHealth = {
    lastPacketAt: 0,      // 最近一个来自 SnowLuma 的事件包（含 meta/心跳）
    lastPacketKind: '',
    accountOnline: null,  // bot_status 的 online/offline（需要较新的 SnowLuma 运行时）
    good: null,           // 接收链路健康度：来自心跳 status.good / get_status.good
    goodSource: '',       // 'heartbeat' | 'get_status' —— 便于诊断"这条判断从哪来"
    goodError: '',
    goodCheckedAt: 0,
    degraded: false,      // 当前是否处于"已告警"状态（边沿触发，避免刷屏）
    reason: '',
    lastSendOkAt: 0,      // 最近一次真实 QQ 发送成功
    lastSendFailAt: 0,    // 最近一次真实 QQ 发送失败
    lastSendError: '',
    downNotified: false,  // 通道断开告警是否已发出（边沿触发）
    downTimer: null,      // close 后的观察窗口（重连很快时不该报 L2）
    downReason: '',
  };

  /** 记录一次"上游还活着"的证据。任何来自 SnowLuma 的事件包都算（含心跳）。 */
  function noteUpstreamPacket(kind) {
    snowlumaHealth.lastPacketAt = Date.now();
    snowlumaHealth.lastPacketKind = String(kind ?? '');
  }

  // ── QQ 发送通道健康 / 跨回合失败抑制 ─────────────────────────────────────
  // 主动唤醒是「先生成、后发送」：通道断着时，模型已经烧完 token 才发现发不出去。
  // 所以门槛必须在 sendWakePromptV2 之前（不创建 DSH 会话），不在工具层。
  const SEND_CHANNEL_SUSPEND_MS = 30 * 60 * 1000;

  function qqSendChannelStatus() {
    if (snowlumaHealth.connected !== true) {
      return { ok: false, code: 'SNOWLUMA_OFFLINE', reason: 'SnowLuma WS 未连接' };
    }
    if (snowlumaHealth.lastSendFailAt > snowlumaHealth.lastSendOkAt
      && Date.now() - snowlumaHealth.lastSendFailAt < 2 * 60 * 1000) {
      return { ok: false, code: 'SEND_RECENTLY_FAILED', reason: `最近发送失败：${snowlumaHealth.lastSendError || '未知'}` };
    }
    return { ok: true };
  }

  const logThrottle = new Map();
  /** 同一 tag 在 ms 内只打一次日志（未授权会话/守卫重试会刷屏）。 */
  function logThrottled(tag, ms, message) {
    const now = Date.now();
    const last = logThrottle.get(tag) ?? 0;
    if (now - last < ms) return false;
    logThrottle.set(tag, now);
    log(message);
    return true;
  }

  /**
   * 白名单自愈：去掉机器人自己、补上主人、去重。
   * 2026-10-31 实测：allow.private 里只有机器人自己的 UIN → 主人私信被当未授权忽略。
   * 这里在启动/登录/DSH 就绪时纠正一次，并落盘 + 记事件，避免用户被静默丢消息。
   */
  function reconcileAllowlist(reason = 'boot') {
    try {
      const { allow, changed, warnings } = normalizeAllowlist({
        allow: cfg.allow,
        ownerQQ: cfg.ownerQQ,
        selfUserId,
        allowAllWhenEmpty: cfg.allowAllWhenEmpty === true,
      });
      if (!changed) return false;
      cfg.allow = { ...(cfg.allow ?? {}), private: allow.private, groups: allow.groups };
      const configFile = path.join(ROOT, 'config.json');
      const file = readConfigObject(configFile);
      file.allow = { ...(file.allow ?? {}), private: allow.private, groups: allow.groups };
      // 改配置前先留一份原始文件（AGENTS 铁律 6）；只保留最近 5 份。
      try {
        const dir = path.join(STATE_DIR, 'allowlist-backups');
        fs.mkdirSync(dir, { recursive: true });
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        fs.copyFileSync(configFile, path.join(dir, `config.${stamp}.json`));
        const stale = fs.readdirSync(dir).filter((f) => f.startsWith('config.')).sort();
        for (const f of stale.slice(0, Math.max(0, stale.length - 5))) fs.rmSync(path.join(dir, f), { force: true });
      } catch (error) {
        log(`[allow] 备份 config.json 失败（继续）：${error?.message ?? error}`);
      }
      atomicWriteJson(configFile, file);
      for (const w of warnings) log(`[allow] (${reason}) ${w.code}: ${w.message}`);
      gateEvents.record({
        gate: 'allowlist',
        kind: 'config',
        event: 'allowlist-reconciled',
        action: 'fixed',
        reason: { code: 'ALLOWLIST_RECONCILED', message: warnings.map((w) => w.code).join(', ') },
        impact: '白名单已自动纠正（移除机器人自己 / 补上主人）。不纠正时主人私信会被当作未授权会话忽略。',
        recommendation: '如需增删，请在设置页保存；系统会保留已有条目并确保主人在私聊白名单里。',
        confidence: 'confirmed',
        dedupeKey: `allowlist:${reason}:${allow.private.join(',')}:${allow.groups.join(',')}`,
      });
      return true;
    } catch (error) {
      log(`[allow] 自愈失败（${reason}）：${error?.message ?? error}`);
      return false;
    }
  }

  /**
   * 启动补唤醒：桥接重启前积压的 unread 不会触发任何事件，必须在这里补一次。
   * 只在 reserved2 + DSH 就绪后调用（open 时 currentMode 还是 chat，会被模式守卫吞掉）。
   */
  function wakeBacklogConversations(trigger = 'boot') {
    if (currentMode !== 'reserved2' || cfg.socialV2?.enabled === false) return;
    const timer = setTimeout(async () => {
      try {
        const all = pickBacklogSessions(socialV2.conversations.entries(), {
          isAllowed: (key) => isSessionAllowedInCurrentMode(key),
        });
        // 按未读量排序，最多补五次。先刷新候选群画像，再决定是否占用名额。
        let dispatched = 0;
        for (const item of all.sort((a, b) => b.unread - a.unread)) {
          if (dispatched === 5) break;
          if (item.key.startsWith('group:')) await ensureGroupMeta(item.key.slice('group:'.length));
          if (!groupWakeAllowed(item.key, getSocialV2State(item.key), 'backlog')) continue;
          log(`[reserved2] 启动补唤醒 ${item.key}（${trigger}）：积压 ${item.unread} 条未读`);
          void sendWakePromptV2(item.key, 'backlog').catch((error) => log(`[reserved2] 补唤醒异常 ${item.key}：${error?.message ?? error}`));
          dispatched++;
        }
        if (dispatched) log(`[reserved2] 启动补唤醒已调度（${trigger}）：${dispatched} 个会话`);
      } catch (error) {
        log(`[reserved2] 启动补唤醒失败：${error?.message ?? error}`);
      }
    }, 12_000);
    timer.unref?.();
  }

  function notifySendChannelDown(reason = '') {
    if (snowlumaHealth.downNotified) return;
    snowlumaHealth.downNotified = true;
    const message = String(reason || 'SnowLuma 连接断开').slice(0, 300);
    gateEvents.record({
      gate: 'snowluma',
      kind: 'fault',
      event: 'send-channel-down',
      action: 'blocked',
      reason: { code: 'SNOWLUMA_OFFLINE', message },
      impact: '当前无法把消息发到 QQ；通道恢复前会自动跳过主动唤醒，避免先生成后丢弃、白烧 token。',
      recommendation: '启动或重启 SnowLuma（launcher.bat），确认 OneBot HTTP :3000 与 WS :3001 可用；恢复后会自动继续。',
      confidence: 'confirmed',
      dedupeKey: 'snowluma:send-channel-down',
    });
    log('❌ SnowLuma 发送通道不可用；自动唤醒已暂停，避免空烧 token。');
    log('   处理：启动/重启 SnowLuma（launcher.bat），确认 HTTP :3000 与 WS :3001 可用；恢复后自动继续。');
  }

  function notifySendChannelUp() {
    if (snowlumaHealth.downTimer) {
      clearTimeout(snowlumaHealth.downTimer);
      snowlumaHealth.downTimer = null;
    }
    // 不管告警是否真的发过，都把“未处理”的断线事件确认掉：
    // 重连成功后用户明明连着，不该再被 L2 弹窗追着确认（2026-10-31 用户反馈）。
    try { gateEvents.ackByDedupe('snowluma:send-channel-down'); } catch {}
    if (!snowlumaHealth.downNotified) return;
    snowlumaHealth.downNotified = false;
    gateEvents.record({
      gate: 'snowluma',
      kind: 'fault',
      event: 'send-channel-restored',
      action: 'allowed',
      reason: { code: 'SNOWLUMA_RESTORED', message: 'SnowLuma 已重新连接' },
      impact: '发送通道恢复，自动唤醒可以继续。',
      recommendation: '无需操作。',
      confidence: 'confirmed',
      dedupeKey: 'snowluma:send-channel-restored',
    });
    log('✅ SnowLuma 发送通道已恢复，自动唤醒恢复。');
    try {
      for (const key of socialV2.conversations.keys()) {
        const st = getSocialV2State(key);
        st.sendFailureStreak = 0;
        st.wakeSuspendedUntil = 0;
        scheduleProactiveCheckV2(key);
      }
      saveSocialV2State();
    } catch (error) {
      log('[snowluma] 恢复唤醒调度失败：', String(error?.message ?? error).slice(0, 160));
    }
  }

  function noteSendSuccess(key) {
    snowlumaHealth.lastSendOkAt = Date.now();
    snowlumaHealth.lastSendError = '';
    try {
      const st = getSocialV2State(key);
      if (st.sendFailureStreak || st.wakeSuspendedUntil) {
        st.sendFailureStreak = 0;
        st.wakeSuspendedUntil = 0;
        saveSocialV2State();
        scheduleProactiveCheckV2(key);
      }
    } catch {}
  }

  function noteSendFailure(key, error) {
    // 发送守卫/审计拒绝不是通道故障，不能拿它们去暂停唤醒。
    if (/白名单|不在允许|审计|会话令牌|replyToMessageId|atUserId/.test(String(error?.message ?? error))) return;
    snowlumaHealth.lastSendFailAt = Date.now();
    snowlumaHealth.lastSendError = String(error?.message ?? error ?? '发送失败').slice(0, 200);
    try {
      const st = getSocialV2State(key);
      st.sendFailureStreak = Number(st.sendFailureStreak || 0) + 1;
      st.lastSendFailureAt = Date.now();
      if (st.sendFailureStreak === 1) {
        gateEvents.record({
          gate: 'snowluma',
          kind: 'fault',
          event: 'send-failed',
          action: 'blocked',
          subject: { key },
          reason: { code: 'SEND_FAILED', message: snowlumaHealth.lastSendError },
          impact: '这次生成的内容没有发到 QQ；如果继续自动唤醒，会重复消耗 token。',
          recommendation: '检查 SnowLuma/QQ 通道；连续 3 次失败会自动暂停自动唤醒。',
          confidence: 'confirmed',
          dedupeKey: `snowluma:send-failed:${key}`,
        });
      }
      if (st.sendFailureStreak >= 3 && !(Number(st.wakeSuspendedUntil) > Date.now())) {
        st.wakeSuspendedUntil = Date.now() + SEND_CHANNEL_SUSPEND_MS;
        gateEvents.record({
          gate: 'snowluma',
          kind: 'fault',
          event: 'wake-suspended-after-send-failures',
          action: 'blocked',
          subject: { key },
          reason: { code: 'SEND_FAILURE_STREAK', message: `连续 ${st.sendFailureStreak} 次发送失败` },
          impact: '该会话的自动唤醒已暂停 30 分钟，避免继续先生成后丢弃、白烧 token。',
          recommendation: '检查 SnowLuma/QQ 通道；恢复或收到新消息后会自动解除。',
          confidence: 'confirmed',
          dedupeKey: `snowluma:send-fail:${key}`,
        });
        log(`⏸️ ${key} 连续 ${st.sendFailureStreak} 次发送失败；自动唤醒暂停 30 分钟，避免空烧。`);
      }
      saveSocialV2State();
    } catch {}
  }

  /** 记下一次接收链路健康度。@param good - boolean；非布尔值忽略。 */
  function noteReceiveHealth(good, source) {
    if (typeof good !== 'boolean') return;
    snowlumaHealth.good = good;
    snowlumaHealth.goodSource = source;
    snowlumaHealth.goodError = '';
    snowlumaHealth.goodCheckedAt = Date.now();
  }

  /**
   * 记录 QQ 账号上下线（heartbeat / bot_status / get_status 三个来源共用）。
   *
   * 为什么在这里做「上线补历史」：桥接/QQ 掉线期间的消息不会由 SnowLuma 补发，
   * 只有账号重新上线这一刻才知道「离线窗口结束了」。边沿触发（false/null → true），
   * 心跳每 30 秒重复报 online 时不会重复补。
   */
  function setAccountOnline(online, source) {
    if (typeof online !== 'boolean') return;
    const wasOnline = snowlumaHealth.accountOnline === true;
    snowlumaHealth.accountOnline = online;
    if (online && !wasOnline) {
      if (historyCatchUpConfig().enabled && currentMode === 'reserved2') {
        log(`[history] QQ 账号会话已上线（${source}），检查离线期间的历史消息`);
        void runHistoryCatchUp(`online:${source}`).catch((error) => log(`[history] 上线补历史异常：${error?.message ?? error}`));
      }
      void outbox.flush(`account-online:${source}`).catch((error) => log(`[outbox] 上线补发异常：${error?.message ?? error}`));
    }
  }
  // 阶段 3：桌宠专注 + SnowLuma 健康探测（main 里只留装配与解构）。
  const telemetryDomain = createTelemetryDomain({
    fetchImpl: (...args) => fetch(...args),
    cfg,
    log,
    health: snowlumaHealth,
    readJsonSafe,
    noteReceiveHealth,
    setAccountOnline,
    silenceWarnMs: SNOWLUMA_SILENCE_WARN_MS,
    statusPollMs: SNOWLUMA_STATUS_POLL_MS,
  });
  const { petFocusEnabled, logPetFocusSkip, snowlumaHealthSnapshot, reportSnowlumaHealth, pollSnowlumaStatus, startSnowlumaWatch } = telemetryDomain;

  // ── 本地控制台（独立 Web 面板，不依赖 DSH WebUI） ───────────────────────────
  // 模式/角色/静默状态都存 state/*.json，桥接即时感知；此服务只读写这些文件。
  function v2ToolEnabled(flag) {
    return cfg.socialV2?.tools?.[flag] !== false;
  }

  // 控制台域（阶段 3-9）：/api/* 与静态资源全部在 src/bridge/console.js。
  const consoleDeps = {
    get socialV2() { return socialV2; },
    get closureConfigV2() { return closureConfigV2; },
    get assessClosureV2() { return assessClosureV2; },
    get state() { return state; },
    get pending() { return pending; },
    get fireMorningGreeting() { return fireMorningGreeting; },
    get social() { return social; },
    get ownerPrivacyApproval() { return ownerPrivacyApproval; },
    get SOCIAL_V2_FILE() { return SOCIAL_V2_FILE; },
    get voiceLibrary() { return voiceLibrary; },
    get voiceCfg() { return voiceCfg; },
    get buildContextSnapshot() { return buildContextSnapshot; },
    get unreadNoticeV2() { return unreadNoticeV2; },
    get pickWakeTriggersV2() { return pickWakeTriggersV2; },
    get listInitialPrompts() { return listInitialPrompts; },
    get initialPromptMaxChars() { return initialPromptMaxChars; },
    get isInitialPromptsWritable() { return isInitialPromptsWritable; },
    get getInitialPrompt() { return getInitialPrompt; },
    get setInitialPrompt() { return setInitialPrompt; },
    get MAX_MEDIA_BYTES() { return MAX_MEDIA_BYTES; },
    get MAX_MEDIA_PIXELS() { return MAX_MEDIA_PIXELS; },
    get synthesizeVoiceText() { return synthesizeVoiceText; },
    get resolveVoicePathForOperator() { return resolveVoicePathForOperator; },
    get voiceBudgetCheck() { return voiceBudgetCheck; },
    get sendVoiceV2() { return sendVoiceV2; },
    get voiceBudgetCommit() { return voiceBudgetCommit; },
    get verifyVoiceMessageSent() { return verifyVoiceMessageSent; },
    get voiceTriggerBlock() { return voiceTriggerBlock; },
    get resolveVoicePathForV2() { return resolveVoicePathForV2; },
    get sendVoiceForV2() { return sendVoiceForV2; },
    get selfUserId() { return selfUserId; },
    get selfDisplayName() { return selfDisplayName; },
    setClosedAgentPreset: (preset) => { closedAgentPreset = preset; },
    setSlangEntries: (entries) => { slangEntries = entries; },
    setLastForcedAgentStickerSync: (at) => { lastForcedAgentStickerSync = at; },
    setRoleInjectMaxChars,
    bumpSessionEpoch: () => { sessionEpoch++; },
    setCurrentMode: (mode) => { currentMode = mode; lastMode = mode; },
    setModelCatalogInFlight: (promise) => { modelCatalogInFlight = promise; },
    bumpModelSelectionEpoch: bumpModelSelectionEpoch,
    invalidateStateDirAcl: invalidateStateDirAcl,
    get cfg() { return cfg; },
    get loadOrCreateConsoleToken() { return loadOrCreateConsoleToken; },
    get log() { return log; },
    get canonicalV2Key() { return canonicalV2Key; },
    get isSessionAllowedInCurrentMode() { return isSessionAllowedInCurrentMode; },
    get ROOT() { return ROOT; },
    get readConfigObject() { return readConfigObject; },
    get api() { return api; },
    get currentMode() { return currentMode; },
    get slangStoreWritable() { return slangStoreWritable; },
    get stickerStoreWritable() { return stickerStoreWritable; },
    get ownerAudit() { return ownerAudit; },
    get readRoleState() { return readRoleState; },
    get dshReady() { return dshReady; },
    get closedAgentPreset() { return closedAgentPreset; },
    get purposeState() { return purposeState; },
    get getSocialV2State() { return getSocialV2State; },
    get snowlumaHealthSnapshot() { return snowlumaHealthSnapshot; },
    get readActivityTail() { return readActivityTail; },
    get biliMemory() { return biliMemory; },
    get biliDynamics() { return biliDynamics; },
    get biliShare() { return biliShare; },
    get currentRoleHint() { return currentRoleHint; },
    get unwrap() { return unwrap; },
    get MODE_INPUT_ALIASES() { return MODE_INPUT_ALIASES; },
    get normalizeModeInput() { return normalizeModeInput; },
    get VALID_MODES() { return VALID_MODES; },
    get readJsonSafe() { return readJsonSafe; },
    get STATE_DIR() { return STATE_DIR; },
    get atomicWriteJson() { return atomicWriteJson; },
    get refreshMode() { return refreshMode; },
    get cleanupSocialForModeChange() { return cleanupSocialForModeChange; },
    get clearAllSocialV2Timers() { return clearAllSocialV2Timers; },
    get drainAllPromptQueues() { return drainAllPromptQueues; },
    get lastMode() { return lastMode; },
    get reconcileSessionPolicies() { return reconcileSessionPolicies; },
    get setupSleepTimerV2() { return setupSleepTimerV2; },
    get scheduleProactiveCheckV2() { return scheduleProactiveCheckV2; },
    get sanitizeRoleName() { return sanitizeRoleName; },
    get writeRoleState() { return writeRoleState; },
    get roleSummaries() { return roleSummaries; },
    get ROLE_NAME_MAX() { return ROLE_NAME_MAX; },
    get ROLE_CONTENT_MAX_BYTES() { return ROLE_CONTENT_MAX_BYTES; },
    get roleInjectMaxChars() { return roleInjectMaxChars; },
    get validateRoleName() { return validateRoleName; },
    get roleFilePath() { return roleFilePath; },
    get readRoleContent() { return readRoleContent; },
    get roleWarnings() { return roleWarnings; },
    get roleCharStats() { return roleCharStats; },
    get roleSectionReport() { return roleSectionReport; },
    get applyRoleInjectLimit() { return applyRoleInjectLimit; },
    get validateRoleContent() { return validateRoleContent; },
    get writeRoleContent() { return writeRoleContent; },
    get knownPresetName() { return knownPresetName; },
    get PRESET_NAMES() { return PRESET_NAMES; },
    get readPresetPromptText() { return readPresetPromptText; },
    get presetPromptWarnings() { return presetPromptWarnings; },
    get presetStatus() { return presetStatus; },
    get installedPresetYaml() { return installedPresetYaml; },
    get renderPresetPromptYaml() { return renderPresetPromptYaml; },
    get backupPresetFile() { return backupPresetFile; },
    get atomicWriteText() { return atomicWriteText; },
    get presetSourceYaml() { return presetSourceYaml; },
    get listPresetBackups() { return listPresetBackups; },
    get PRESET_BACKUP_DIR() { return PRESET_BACKUP_DIR; },
    get extractPresetPrefix() { return extractPresetPrefix; },
    get presetPromptBlockers() { return presetPromptBlockers; },
    get slangEntries() { return slangEntries; },
    get createSlangEntry() { return createSlangEntry; },
    get SLANG_STATUS() { return SLANG_STATUS; },
    get saveSlangStore() { return saveSlangStore; },
    get slangWindows() { return slangWindows; },
    get slangExtractionCooldowns() { return slangExtractionCooldowns; },
    get slangSubmitTimes() { return slangSubmitTimes; },
    get slangResearchingIds() { return slangResearchingIds; },
    get queueSlangTask() { return queueSlangTask; },
    get runSlangExtraction() { return runSlangExtraction; },
    get runSlangResearch() { return runSlangResearch; },
    get invalidateSlangLearnerSession() { return invalidateSlangLearnerSession; },
    get normalizeOwnerQQ() { return normalizeOwnerQQ; },
    get normalizeAllowlist() { return normalizeAllowlist; },
    get REASONING_EFFORT_OPTIONS() { return REASONING_EFFORT_OPTIONS; },
    get modelCatalogInFlight() { return modelCatalogInFlight; },
    get withTimeout() { return withTimeout; },
    get fetchModelCatalog() { return fetchModelCatalog; },
    get modelCatalogErrorLogged() { return modelCatalogErrorLogged; },
    get REASONING_EFFORT_DEFAULT() { return REASONING_EFFORT_DEFAULT; },
    get normalizeReasoningEffort() { return normalizeReasoningEffort; },
    get modelSelectionEpoch() { return modelSelectionEpoch; },
    get stateDirHardened() { return stateDirHardened; },
    get manualDirCommand() { return manualDirCommand; },
    get hardenStateDirAcl() { return hardenStateDirAcl; },
    get normalizeIdList() { return normalizeIdList; },
    get allowed() { return allowed; },
    get ensurePurposeDay() { return ensurePurposeDay; },
    get purposeOwnerId() { return purposeOwnerId; },
    get adminIdentity() { return adminIdentity; },
    get summarizePurposeState() { return summarizePurposeState; },
    get purposeRun() { return purposeRun; },
    get runPurpose() { return runPurpose; },
    get privacyBlockFor() { return privacyBlockFor; },
    get modeAllowed() { return modeAllowed; },
    get escapeCqText() { return escapeCqText; },
    get redactKnownTokensOnly() { return redactKnownTokensOnly; },
    get bot() { return bot; },
    get enterActive() { return enterActive; },
    get leaveActive() { return leaveActive; },
    get flushSummaries() { return flushSummaries; },
    get personaWakeBlockV2() { return personaWakeBlockV2; },
    get ensureSession() { return ensureSession; },
    get deliverPrompt() { return deliverPrompt; },
    get appendActivity() { return appendActivity; },
    get socialState() { return socialState; },
    get normalizeHistoryConfig() { return normalizeHistoryConfig; },
    get refreshAllDefaultWakeConfigsV2() { return refreshAllDefaultWakeConfigsV2; },
    get saveSocialV2State() { return saveSocialV2State; },
    get privacyApprovalActive() { return privacyApprovalActive; },
    get privacyApprovalTtlMs() { return privacyApprovalTtlMs; },
    get grantOwnerPrivacyApproval() { return grantOwnerPrivacyApproval; },
    get revokeOwnerPrivacyApproval() { return revokeOwnerPrivacyApproval; },
    get sessionEpoch() { return sessionEpoch; },
    get sessionPromises() { return sessionPromises; },
    get clearSocialV2Timers() { return clearSocialV2Timers; },
    get cancelSocialTimers() { return cancelSocialTimers; },
    get forgetConversationCaches() { return forgetConversationCaches; },
    get seenForwardIds() { return seenForwardIds; },
    get saveState() { return saveState; },
    get pendingWakeKeys() { return pendingWakeKeys; },
    get clearAllPendingWakeLeases() { return clearAllPendingWakeLeases; },
    get wakeConfigUpdatedKeys() { return wakeConfigUpdatedKeys; },
    get markReadCalledKeys() { return markReadCalledKeys; },
    get wakeConfigMissCount() { return wakeConfigMissCount; },
    get v2ToolEnabled() { return v2ToolEnabled; },
    get computeWakeSafetyV2() { return computeWakeSafetyV2; },
    get closureStatus() { return closureStatus; },
    get syncStickerLibrary() { return syncStickerLibrary; },
    get stickerEnabled() { return stickerEnabled; },
    get selfIdentityTextV2() { return selfIdentityTextV2; },
    get currentRoleHintV2() { return currentRoleHintV2; },
    get memoryCardPromptBlock() { return memoryCardPromptBlock; },
    get replyTimingV2() { return replyTimingV2; },
    get formatMemoryV2() { return formatMemoryV2; },
    get formatParticipationV2() { return formatParticipationV2; },
    get confirmedSlangListV2() { return confirmedSlangListV2; },
    get buildSlangContext() { return buildSlangContext; },
    get stickerEntries() { return stickerEntries; },
    get buildStickerContext() { return buildStickerContext; },
    get buildStickerStrategyHint() { return buildStickerStrategyHint; },
    get groupProfile() { return groupProfile; },
    get noteModelMessagesV2() { return noteModelMessagesV2; },
    get readThroughSeqV2() { return readThroughSeqV2; },
    get stickerMatchFor() { return stickerMatchFor; },
    get acknowledgeMessagesV2() { return acknowledgeMessagesV2; },
    get requestedReadThroughSeqV2() { return requestedReadThroughSeqV2; },
    get isSleepingConfigV2() { return isSleepingConfigV2; },
    get preSleepWaitBlockedV2() { return preSleepWaitBlockedV2; },
    get preSleepTriviallySatisfiedV2() { return preSleepTriviallySatisfiedV2; },
    get ensureWakeableV2() { return ensureWakeableV2; },
    get closeConversationV2() { return closeConversationV2; },
    get normalizeSpeakerIdsV2() { return normalizeSpeakerIdsV2; },
    get cancelReplyCheckV2() { return cancelReplyCheckV2; },
    get readGroupPolicy() { return readGroupPolicy; },
    get ensureGroupMeta() { return ensureGroupMeta; },
    get normalizeGroupPolicy() { return normalizeGroupPolicy; },
    get writeGroupPolicy() { return writeGroupPolicy; },
    get sendWakePromptV2() { return sendWakePromptV2; },
    get runHistoryCatchUp() { return runHistoryCatchUp; },
    get buildWakePromptV2() { return buildWakePromptV2; },
    get shouldBlockSilentReply() { return shouldBlockSilentReply; },
    get fishGuardSendBlock() { return fishGuardSendBlock; },
    get tokenGuardSendBlock() { return tokenGuardSendBlock; },
    get computeGapsV2() { return computeGapsV2; },
    get sendMessagesV2() { return sendMessagesV2; },
    get recordSentMessagesV2() { return recordSentMessagesV2; },
    get scheduleReplyCheckV2() { return scheduleReplyCheckV2; },
    get findCjkSpaceWarning() { return findCjkSpaceWarning; },
    get findSplitBoundaryWarning() { return findSplitBoundaryWarning; },
    get resolveReplyTargetV2() { return resolveReplyTargetV2; },
    get assertGroupMember() { return assertGroupMember; },
    get captureSendGuard() { return captureSendGuard; },
    get getStickerImageData() { return getStickerImageData; },
    get safeFetchBuffer() { return safeFetchBuffer; },
    get getImageDimensions() { return getImageDimensions; },
    get mimeFromBuffer() { return mimeFromBuffer; },
    get mimeFromUrl() { return mimeFromUrl; },
    get applyStickerNoteV2() { return applyStickerNoteV2; },
    get setStickerRemarkV2() { return setStickerRemarkV2; },
    get classifyVoiceError() { return classifyVoiceError; },
    get voiceSendTimes() { return voiceSendTimes; },
    get parseTargetKey() { return parseTargetKey; },
    get resolveAudioProcessing() { return resolveAudioProcessing; },
    get inspectAudio() { return inspectAudio; },
    get describeAudio() { return describeAudio; },
    get auditOwner() { return auditOwner; },
    get voiceLastSentAt() { return voiceLastSentAt; },
    get sendStickerV2() { return sendStickerV2; },
    get truncateText() { return truncateText; },
    get collectStickerV2() { return collectStickerV2; },
    get listAudioFiles() { return listAudioFiles; },
    get formatStickerList() { return formatStickerList; },
    get stickerSyncedAt() { return stickerSyncedAt; },
    get lastForcedAgentStickerSync() { return lastForcedAgentStickerSync; },
    get waitStreaks() { return waitStreaks; },
    get WAIT_STREAK_RESET_MS() { return WAIT_STREAK_RESET_MS; },
    get WAIT_STREAK_LIMIT() { return WAIT_STREAK_LIMIT; },
    get activeWaits() { return activeWaits; },
    get ACTIVE_WAIT_LEASE_MS() { return ACTIVE_WAIT_LEASE_MS; },
    get suggestQuietMsV2() { return suggestQuietMsV2; },
    get sleep() { return sleep; },
    get looksLikeUnfinished() { return looksLikeUnfinished; },
    get tokenLedger() { return tokenLedger; },
    get bridgeDailyUsage() { return bridgeDailyUsage; },
    get bridgeBudgetLimits() { return bridgeBudgetLimits; },
    get evaluateBudget() { return evaluateBudget; },
    get localDayStart() { return localDayStart; },
    get priceTable() { return priceTable; },
    get readToolLog() { return readToolLog; },
    get TOOL_LOG_FILE() { return TOOL_LOG_FILE; },
    get readFeedbackEntries() { return readFeedbackEntries; },
    get FEEDBACK_FILE() { return FEEDBACK_FILE; },
    get feedbackTimes() { return feedbackTimes; },
    get appendFeedbackEntry() { return appendFeedbackEntry; },
    get resolveReplyInfo() { return resolveReplyInfo; },
    get formatForwardResponse() { return formatForwardResponse; },
    get fetchMediaData() { return fetchMediaData; },
    get appendMemoryV2() { return appendMemoryV2; },
    get allowSlangSubmit() { return allowSlangSubmit; },
    get publicSlangEntry() { return publicSlangEntry; },
    get mergeEvidence() { return mergeEvidence; },
    get findMessageMedia() { return findMessageMedia; },
    get unquoteJsonString() { return unquoteJsonString; },
    get SENSITIVE_RE() { return SENSITIVE_RE; },
    get modelAppliedSessions() { return modelAppliedSessions; },
    get reverse() { return reverse; },
    get collectors() { return collectors; },
    get sendToolSucceededSessions() { return sendToolSucceededSessions; },
    get pendingSendToolCalls() { return pendingSendToolCalls; },
    get v2TurnStartAt() { return v2TurnStartAt; },
    get turnLeaseNoted() { return turnLeaseNoted; },
    get toolCallNames() { return toolCallNames; },
    get cancelPendingEntry() { return cancelPendingEntry; },
    get queued() { return queued; },
    get queuedHintAt() { return queuedHintAt; },
    get drainPromptQueue() { return drainPromptQueue; },
    get messageMediaStore() { return messageMediaStore; },
    get forgetAgentToken() { return forgetAgentToken; },
    get DSH_CONTROL_TIMEOUT_MS() { return DSH_CONTROL_TIMEOUT_MS; },
    get sharedMode() { return sharedMode; },
    get clearSharedSessionBinding() { return clearSharedSessionBinding; },
    get cancelAllSocialTimers() { return cancelAllSocialTimers; },
    get CONVERSATION_TOKENS() { return CONVERSATION_TOKENS; },
    get KNOWN_AGENT_TOKENS() { return KNOWN_AGENT_TOKENS; },
    get ACTIVITY_LOG() { return ACTIVITY_LOG; },
    get releaseLock() { return releaseLock; },
    get memoryCardNotifyAt() { return memoryCardNotifyAt; },
    get SEND_TIMEOUT_MS() { return SEND_TIMEOUT_MS; },
  };
  const { startConsoleServer } = createConsoleServer(consoleDeps);


  // 会话代际：reset/清空工作区时递增，防止在途 ensureSession 把旧会话"复活"
  let sessionEpoch = 0;

  // 待应答的提问/审批：convKey -> pending
  const pending = new Map(); // key -> { kind, rpcId, sessionId, ... }

  // QQ 发送队列（顺序发送 + 间隔，避免触发频率限制）
  let sendChain = Promise.resolve();
  function redactKnownTokensOnly(text) {
    let s = String(text ?? '');
    for (const token of KNOWN_AGENT_TOKENS) {
      if (token && s.includes(token)) s = s.split(token).join('***');
    }
    return s;
  }

  // 最近一次发送是否全部成功（按 key）。调用方据此决定要不要刷新「我发过言了」的时间戳 ——
  // 旧实现把发送失败吞成一行日志后**照常 resolve**，于是调用方以为发言成功，
  // 更新 lastAiReplyAt / 活跃调度，实际群里什么都没收到，而且只有一行滚动日志能看出问题。
  const lastSendFailed = new Map(); // key -> true（下一次成功即清除）
  // 鱼群保护的两张运行时表（提前初始化：sendToQQ 可能在后面的状态机建立前被调用）。
  const fishGroupNames = new Map(); // groupId -> group_name（'' = 查不到）
  const fishChatWindows = new Map(); // groupId -> [{sender,userId,time,isSelf,isOwner,fish}]

  function sendToQQ(key, msg) {
    const assertSendAllowed = captureSendGuard(key);
    const safeMsg = redactKnownTokensOnly(msg);
    const [kind, id] = key.split(':');
    if (kind === 'group') recordFishWindow(key, '我', selfUserId, { isSelf: true });
    const parts = splitForQQ(safeMsg);
    lastSendFailed.delete(key);
    for (const part of parts) {
      sendChain = sendChain
        .then(async () => {
          assertSendAllowed();
          if (kind === 'private') await withTimeout(bot.sendPrivateMessage(Number(id), text(escapeCqText(part))), SEND_TIMEOUT_MS, `QQ发送 ${kind}:${id}`);
          else await withTimeout(bot.sendGroupMessage(Number(id), text(escapeCqText(part))), SEND_TIMEOUT_MS, `QQ发送 ${kind}:${id}`);
          noteSendSuccess(key);
        })
        .catch((error) => {
          lastSendFailed.set(key, true);
          noteSendFailure(key, error);
          log(`QQ 发送失败 (${key}):`, error?.message ?? error);
        })
        .then(() => sleep(cfg.sendDelayMs));
    }
    return sendChain;
  }

  /** 上一批发往该会话的消息是否全部成功。 */
  function lastSendSucceeded(key) {
    return lastSendFailed.get(key) !== true;
  }

  // ── 真人式分条发送 ──────────────────────────────────────────────────────
  function singleLineForQQ(s) {
    return String(s ?? '')
      .replace(/\s*\n\s*/g, ' ')
      .replace(/[ \t]{2,}/g, ' ')
      .trim();
  }

  // 超长段落：先按次要标点拆，再按字符硬拆，保证不丢内容、不退回单条长消息。
  // URL 会被当作不可拆分的原子，避免把 https://... 这种整条网页地址拆断。
  function splitLongSegment(segment, max) {
    const s = String(segment ?? '').trim();
    if (!s) return [];
    const safeMax = Number.isFinite(max) && max >= 1 ? Math.floor(max) : 500;
    if (s.length <= safeMax) return [s];

    const urlRe = /https?:\/\/[^\s，。；、]+/g;
    const urls = [];
    const masked = s.replace(urlRe, (m) => {
      urls.push(m);
      return `\u0000URL${urls.length - 1}\u0000`;
    });

    const raw = masked.split(/([，、；：,;:])/);
    const tokens = [];
    for (let i = 0; i < raw.length; i += 2) {
      tokens.push(((raw[i] ?? '') + (raw[i + 1] ?? '')).trim());
    }
    const out = [];
    let cur = '';
    // ⚠️ 占位符 \u0000URL<n>\u0000 必须是**不可切开的最小单位**。
    // 早先的实现对超长 token 直接按 safeMax 硬切，会把占位符拦腰截断
    // （如 "\u0000UR" + "L0\u0000"），后面的还原正则 \u0000URL(\d+)\u0000 就匹配不上 →
    // **URL 整条丢失 + 裸 NUL + 字面量 "URL0" 被发进 QQ 消息**（实测 13 个偏移里 5 个损坏）。
    // 这里改成按占位符边界切分，宁可某段略超 max 也绝不切碎占位符。
    const PLACEHOLDER_ANY = /\u0000URL\d+\u0000/;
    const PLACEHOLDER_ALL = /\u0000URL\d+\u0000/g;
    /** 把 token 切成 {text, isPlaceholder} 序列（占位符整体一块，绝不拆） */
    const splitByPlaceholder = (tok) => {
      const parts = [];
      let last = 0;
      let m;
      PLACEHOLDER_ALL.lastIndex = 0;
      while ((m = PLACEHOLDER_ALL.exec(tok)) !== null) {
        if (m.index > last) parts.push({ text: tok.slice(last, m.index), isPlaceholder: false });
        parts.push({ text: m[0], isPlaceholder: true });
        last = m.index + m[0].length;
      }
      if (last < tok.length) parts.push({ text: tok.slice(last), isPlaceholder: false });
      return parts;
    };
    for (const tok of tokens) {
      if (!tok) continue;
      if (tok.length > safeMax) {
        if (cur) { out.push(cur); cur = ''; }
        for (const piece of splitByPlaceholder(tok)) {
          // 占位符整块输出；普通文本仍按 safeMax 切
          if (piece.isPlaceholder) { out.push(piece.text); continue; }
          for (let i = 0; i < piece.text.length;) {
            let end = Math.min(i + safeMax, piece.text.length);
            // 绝不在代理对（emoji、部分生僻字）中间下刀：硬切会产生「半个 emoji」，
            // 两个孤立代理各自成为一条 QQ 消息、永远无法再拼回，群友看到的就是乱码方块。
            // 退一格把整个字符让给下一段；若退成空串就不退（safeMax 极小时），
            // 宁可硬切也要保证循环一定前进。逻辑内联在此，函数保持自包含
            // —— test-voice.mjs 会把这个函数的源码单独 eval 出来测。
            if (end < piece.text.length && end - i > 1) {
              const last = piece.text.charCodeAt(end - 1);
              if (last >= 0xd800 && last <= 0xdbff) end -= 1;
            }
            out.push(piece.text.slice(i, end));
            i += end > i ? end - i : safeMax;
          }
        }
      } else if (cur.length + tok.length <= safeMax) {
        cur += tok;
      } else {
        out.push(cur);
        cur = tok;
      }
    }
    if (cur) out.push(cur);

    return out
      .map((chunk) => chunk.replace(/\u0000URL(\d+)\u0000/g, (_, i) => urls[Number(i)] ?? ''))
      .filter(Boolean);
  }

  // 判断字符是否属于“中文汉字”范围，用于识别空格分句意图。
  // 注意：这里只认汉字，不认中文标点/全角符号，避免“你好， 世界”这种 AI 排版空格被误拆。
  function isCjkChar(ch) {
    if (!ch) return false;
    const code = ch.codePointAt(0);
    return (
      (code >= 0x4E00 && code <= 0x9FFF) ||
      (code >= 0x3400 && code <= 0x4DBF) ||
      (code >= 0xF900 && code <= 0xFAFF)
    );
  }

  // 按“有意的空格”拆分：真人不会主动用空格，因此 AI 回复里的空格视为分条信号。
  // 空格两侧只要有一侧是中文/中文标点，就按分条处理（包括中英文/数字之间的空格）。
  // 注意：该逻辑只用于一代 reserved 的自动转发文本；二代 reserved2 不走这里，二代必须显式用数组分条。
  function splitByCjkSpaces(src) {
    const tokens = String(src ?? '').split(/\s+/).map((t) => t.trim()).filter(Boolean);
    if (tokens.length <= 1) return tokens;
    const groups = [];
    let cur = tokens[0];
    for (let i = 1; i < tokens.length; i++) {
      const prevLast = [...cur].pop() || '';
      const currFirst = [...tokens[i]][0] || '';
      // 空格两侧只要有一侧是汉字，就视为分条信号。
      if (isCjkChar(prevLast) || isCjkChar(currFirst)) {
        groups.push(cur);
        cur = tokens[i];
      } else {
        cur = cur + ' ' + tokens[i];
      }
    }
    if (cur) groups.push(cur);
    return groups;
  }

  // 新分句逻辑：分句权交给 AI。
  // AI 用空格表示“这里要分成下一条消息”，桥接按空格拆条；
  // 不想分条时用标点连接、不加空格即可。单条消息只做 maxReplyChars（默认 500 字）安全硬拆。
  function planSocialTimeline(text, socialCfg) {
    const src = String(text ?? '').replace(/\r\n/g, '\n').trim();
    const rawMaxChars = Number(socialCfg?.maxReplyChars ?? 500);
    const maxChars = Number.isFinite(rawMaxChars) && rawMaxChars >= 1 ? Math.floor(rawMaxChars) : 500;
    const enabled = socialCfg?.burstEnabled !== false;
    if (!src) return { main: [], followUp: null };

    // 关闭分条：整条作为一条消息发送，只做安全硬拆
    if (!enabled) {
      return { main: splitLongSegment(src, maxChars).map(singleLineForQQ), followUp: null };
    }

    // 按空格（含换行）拆成候选消息；每个候选再按 maxChars 安全硬拆
    const parts = splitByCjkSpaces(src);
    if (parts.length <= 1) {
      return { main: splitLongSegment(parts[0] || src, maxChars).map(singleLineForQQ), followUp: null };
    }

    const main = [];
    for (const part of parts) {
      main.push(...splitLongSegment(part, maxChars).map(singleLineForQQ));
    }
    return { main: main.filter(Boolean), followUp: null };
  }

  // 分条发送：与 sendToQQ 共用同一 sendChain，严格顺序；条间随机间隔，
  // 有概率使用长间隔（错落感）；最后一条后不再 sleep。
  function sendBurstToQQ(key, messages, socialCfgOrMin, maybeMax) {
    const assertSendAllowed = captureSendGuard(key);
    const [kind, id] = key.split(':');
    let min, max, longProb = 0, longMin = 0, longMax = 0;
    if (typeof socialCfgOrMin === 'object' && socialCfgOrMin !== null) {
      const cfg = socialCfgOrMin;
      min = Math.max(0, Number(cfg.burstIntervalMinMs) || 1000);
      max = Math.max(min, Number(cfg.burstIntervalMaxMs) || min);
      longProb = Math.min(1, Math.max(0, Number(cfg.longGapProbability) || 0));
      longMin = Math.max(0, Number(cfg.longGapMinMs) || 8000);
      longMax = Math.max(longMin, Number(cfg.longGapMaxMs) || longMin);
    } else {
      min = Math.max(0, Number(socialCfgOrMin) || 0);
      max = Math.max(min, Number(maybeMax) || min);
    }

    const sent = [];
    for (let i = 0; i < messages.length; i++) {
      const msg = redactKnownTokensOnly(messages[i]);
      const isLast = i === messages.length - 1;
      sendChain = sendChain
        .then(async () => {
          assertSendAllowed();
          if (kind === 'private') await withTimeout(bot.sendPrivateMessage(Number(id), text(escapeCqText(msg))), SEND_TIMEOUT_MS, `QQ发送 ${kind}:${id}`);
          else await withTimeout(bot.sendGroupMessage(Number(id), text(escapeCqText(msg))), SEND_TIMEOUT_MS, `QQ发送 ${kind}:${id}`);
          sent.push(msg);
        })
        .catch((error) => {
          log(`QQ 发送失败 (${key}):`, error?.message ?? error);
          // 与 sendToQQ 同样的失败记账。少了这一步，调用方 `lastSendSucceeded(key)`
          // 会把「一条都没发出去」当成「我已经说过话了」：刷新 lastActiveMessageAt /
          // lastAiReplyAt 并抑制后续接话，而群里什么都没收到 —— 静默丢回复。
          lastSendFailed.set(key, true);
        });
      if (!isLast) {
        const useLong = longProb > 0 && Math.random() < longProb;
        const delay = useLong ? randInt(longMin, longMax) : randInt(min, max);
        sendChain = sendChain.then(() => sleep(delay));
      }
    }
    return sendChain.then(() => sent);
  }


  async function onebotSend(kind, id, message, replyToMessageId, atUserId = null) {
    const segments = [];
    if (replyToMessageId !== undefined && replyToMessageId !== null && String(replyToMessageId).trim() !== '') {
      const rid = String(replyToMessageId).trim();
      if (!/^-?[1-9]\d*$/.test(rid)) throw new Error('replyToMessageId 必须是非零整数（消息 id 可能为负数）');
      segments.push({ type: 'reply', data: { id: rid } });
    }
    if (atUserId !== undefined && atUserId !== null && String(atUserId).trim() !== '') {
      const at = String(atUserId).trim();
      // 只允许正整数 QQ 号，禁止 @all，避免被滥用成 @全体成员
      if (!/^\d+$/.test(at)) throw new Error('atUserId 必须是正整数 QQ 号，且不能为 all');
      segments.push({ type: 'at', data: { qq: at } });
    }
    const rawMessage = String(message ?? '');
    const hasKnownToken = [...KNOWN_AGENT_TOKENS].some((t) => t && rawMessage.includes(t));
    if (hasKnownToken) {
      log(`发送内容包含会话令牌，已阻止发送 (${kind}:${id})`);
      throw new Error('发送内容包含会话令牌，已阻止发送');
    }
    segments.push({ type: 'text', data: { text: escapeCqText(rawMessage) } });
    const action = kind === 'private' ? 'send_private_msg' : 'send_group_msg';
    const params = kind === 'private' ? { user_id: Number(id), message: segments } : { group_id: Number(id), message: segments };
    const httpUrl = String(cfg.snowluma?.httpUrl || 'http://127.0.0.1:3000').replace(/\/+$/, '');
    const sendKey = `${kind}:${id}`;
    let res;
    try {
      res = await fetch(`${httpUrl}/${action}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(cfg.snowluma?.accessToken ? { authorization: `Bearer ${cfg.snowluma.accessToken}` } : {})
        },
        body: JSON.stringify(params),
        signal: AbortSignal.timeout(15000)
      });
    } catch (error) {
      noteSendFailure(sendKey, error);
      throw error;
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok || body.status !== 'ok' || body.retcode !== 0) {
      const hint = res.status === 426 ? '（HTTP 426：snowluma.httpUrl 可能指向了 WebSocket 端口，请检查 config.json 的 snowluma.httpUrl 是否为 OneBot HTTP API 地址）' : '';
      const error = new Error(`OneBot ${action} 失败: ${body.wording || body.retcode || res.status}${hint}`);
      noteSendFailure(sendKey, error);
      throw error;
    }
    noteSendSuccess(sendKey);
    return body.data;
  }

  // 直接发任意 OneBot 消息段（卡片/分享卡用）。文本发送仍走 sendToQQ，
  // 这样限速、审计和会话守卫不被绕过。
  async function onebotSendSegments(kind, id, segments) {
    if (!Array.isArray(segments) || !segments.length) throw new Error('消息段为空');
    const action = kind === 'private' ? 'send_private_msg' : 'send_group_msg';
    const params = kind === 'private' ? { user_id: Number(id), message: segments } : { group_id: Number(id), message: segments };
    const httpUrl = String(cfg.snowluma?.httpUrl || 'http://127.0.0.1:3000').replace(/\/+$/, '');
    const res = await fetch(`${httpUrl}/${action}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(cfg.snowluma?.accessToken ? { authorization: `Bearer ${cfg.snowluma.accessToken}` } : {})
      },
      body: JSON.stringify(params),
      signal: AbortSignal.timeout(20000)
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || body.status !== 'ok' || body.retcode !== 0) {
      throw new Error(`OneBot ${action} 失败: ${body.wording || body.retcode || res.status}`);
    }
    return body.data;
  }

  // B站视频卡片：默认发 com.tencent.structmsg 新闻链接卡（普通分享卡，点开进 B站）。
  // 为什么不再默认走小程序：QQ 侧 B站小程序（appid 1109937557）已下架，点卡片提示
  // 「小程序已下架」，而 appid 写死在 SnowLuma 的 get_mini_app_ark 里，桥接改不了。
  // `share.cardMode = 'miniapp'` 仍可手动切回（确认小程序恢复后再说）。
  // 返回 true 表示至少有卡片发出去了，调用方就不用再让 AI 在正文里发链接。
  const sendBiliCard = createBiliCardSender({
    getShare: () => cfg.biliBridge?.share ?? {},
    fetchVideoInfo,
    // 仅 miniapp 模式会用到：调 SnowLuma 的小程序 ARK。
    requestMiniArk: async ({ title, desc, picUrl, jumpUrl }) => {
      const httpUrl = String(cfg.snowluma?.httpUrl || 'http://127.0.0.1:3000').replace(/\/+$/, '');
      const res = await fetch(`${httpUrl}/get_mini_app_ark`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(cfg.snowluma?.accessToken ? { authorization: `Bearer ${cfg.snowluma.accessToken}` } : {})
        },
        body: JSON.stringify({ type: 'bili', title, desc, picUrl, jumpUrl }),
        signal: AbortSignal.timeout(20000)
      });
      const body = await res.json().catch(() => ({}));
      const data = body?.data?.data;
      if (body?.status !== 'ok' || body?.retcode !== 0 || !data?.app || !data?.meta) {
        throw new Error(body?.wording || `get_mini_app_ark 返回异常（${body?.retcode ?? res.status}）`);
      }
      return data;
    },
    sendGroupSegments: (id, segments) => onebotSendSegments('group', id, segments),
    log,
  });

  // ── 图片/表情字节解析（供一代自动内联与二代按需工具） ────────────────────
  function mimeFromBuffer(buf) {
    if (!buf || buf.length < 12) return 'image/jpeg';
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
    if (buf.toString('ascii', 0, 6) === 'GIF87a' || buf.toString('ascii', 0, 6) === 'GIF89a') return 'image/gif';
    if (buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 && buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50) return 'image/webp';
    return 'image/jpeg';
  }

  function mimeFromUrl(url, fallback = 'image/jpeg') {
    try {
      const pathname = new URL(String(url)).pathname.toLowerCase();
      if (pathname.endsWith('.png')) return 'image/png';
      if (pathname.endsWith('.webp')) return 'image/webp';
      if (pathname.endsWith('.gif')) return 'image/gif';
      if (pathname.endsWith('.jpg') || pathname.endsWith('.jpeg')) return 'image/jpeg';
    } catch {}
    return fallback;
  }

  // 解析常见图片宽高（PNG/JPEG/GIF；WebP 暂不解析返回 null）。
  // 用于限制“图片炸弹”的解码像素量。
  function getImageDimensions(buf) {
    if (!buf || buf.length < 24) return null;
    try {
      if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
        return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
      }
      if (buf.toString('ascii', 0, 6) === 'GIF87a' || buf.toString('ascii', 0, 6) === 'GIF89a') {
        return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
      }
      if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
        let offset = 2;
        while (offset + 9 < buf.length) {
          if (buf[offset] !== 0xff) { offset += 1; continue; }
          const marker = buf[offset + 1];
          if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) { offset += 2; continue; }
          const len = buf.readUInt16BE(offset + 2);
          if (len < 2) return null;
          // SOF0-SOF15（排除 DHT C4、DAC CC、DNL DC、DRI DD）
          if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
            return { height: buf.readUInt16BE(offset + 5), width: buf.readUInt16BE(offset + 7) };
          }
          offset += 2 + len;
        }
      }
      // WebP：解析 VP8X / VP8L / VP8 三种容器，避免“图片炸弹”绕过像素上限。
      if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
        const fourcc = buf.toString('ascii', 12, 16);
        if (fourcc === 'VP8X' && buf.length >= 30) {
          const width = 1 + buf[24] + (buf[25] << 8) + (buf[26] << 16);
          const height = 1 + buf[27] + (buf[28] << 8) + (buf[29] << 16);
          return { width, height };
        }
        if (fourcc === 'VP8L' && buf.length >= 25) {
          const bits = [buf[21], buf[22], buf[23], buf[24]];
          const width = 1 + (((bits[1] & 0x3f) << 8) | bits[0]);
          const height = 1 + (((bits[3] & 0x0f) << 10) | (bits[2] << 2) | ((bits[1] & 0xc0) >> 6));
          return { width, height };
        }
        if (fourcc === 'VP8 ' && buf.length >= 30) {
          const width = buf.readUInt16LE(26) & 0x3fff;
          const height = buf.readUInt16LE(28) & 0x3fff;
          return { width, height };
        }
      }
    } catch {}
    return null;
  }

  function base64FromMaybe(value) {
    if (typeof value !== 'string') return null;
    const s = value.trim();
    if (!s) return null;
    if (s.startsWith('base64://')) return s.slice('base64://'.length).replace(/\s/g, '');
    if (s.startsWith('data:image/')) {
      const idx = s.indexOf(',');
      if (idx >= 0) return s.slice(idx + 1).replace(/\s/g, '');
    }
    // 纯 base64（允许少量空白）
    if (/^[A-Za-z0-9+/=\s]+$/.test(s)) return s.replace(/\s/g, '');
    return null;
  }

  // 媒体上限（config.json 可调，但必须收敛到安全区间）：
  //   maxBytes  —— 单条消息里图片/表情的总字节上限。8MB 能覆盖绝大多数动图表情；
  //                太大会让 base64 常驻内存（×1.33）并拖慢 DSH 上传。
  //   maxPixels —— 单张图解码像素上限（防图片炸弹），与 DSH 的 64MP 默认一致。
  //   maxCount  —— 单条消息最多处理几张（防止一次 @ 带 20 张图把模型上下文撑爆）。
  const maxMediaBytesLimit = (() => {
    const n = Number(cfg.socialV2?.media?.maxBytes);
    return Number.isFinite(n) && n > 0 ? Math.min(20 * 1024 * 1024, Math.max(256 * 1024, Math.round(n))) : 8 * 1024 * 1024;
  })();
  const MAX_MEDIA_COUNT = (() => {
    const n = Number(cfg.socialV2?.media?.maxCount);
    return Number.isFinite(n) && n > 0 ? Math.min(8, Math.max(1, Math.round(n))) : 5;
  })();
  const MAX_MEDIA_BYTES = maxMediaBytesLimit; // 单条消息图片总字节上限
  const MAX_MEDIA_PIXELS = (() => {
    const n = Number(cfg.socialV2?.media?.maxPixels);
    return Number.isFinite(n) && n > 0 ? Math.min(64_000_000, Math.max(1_000_000, Math.round(n))) : 64_000_000;
  })(); // 单张图片像素上限，防止“图片炸弹”解码拖垮 DSH
  const MAX_MEDIA_STORE_PER_KEY = 500; // 每个会话最多缓存多少条消息的媒体元数据，防止无限增长

  function isSafeLocalMediaPath(filePath) {
    try {
      const real = fs.realpathSync(String(filePath));
      const homeDir = cfg.snowluma?.homeDir ? String(cfg.snowluma.homeDir) : null;
      if (!homeDir) return false;
      const realHome = fs.realpathSync(homeDir);
      return real === realHome || real.startsWith(realHome + path.sep);
    } catch {
      return false;
    }
  }

  // OneBot 图片 file 字段只应接受简单缓存文件名；拒绝路径、URL、盘符、协议前缀等，
  // 防止把任意本地路径/内网 URL 交给网关 get_image 造成 SSRF/任意文件读取。
  function isProbablySafeImageFileRef(file) {
    const s = String(file ?? '').trim();
    if (!s || s.length > 512) return false;
    if (/[\u0000-\u001f\u007f]/.test(s)) return false;
    if (/[\\/]/.test(s)) return false;
    if (/^[a-zA-Z]:/.test(s)) return false;
    if (/^(file|https?|base64|data):/i.test(s)) return false;
    if (s.includes('..')) return false;
    return /^[\w.+=@-]+$/.test(s);
  }

  // QQ 表情包 CDN 的地址可以只靠 emoji_id 推出来（实测形态：
  // https://gxh.vip.qq.com/club/item/parcel/item/<id 前两位>/<id>/raw300.gif）。
  // 市场表情不在网关缓存里（get_image 返回 image not found in cache），url 又可能缺失，
  // 这条兜底能救回这一类；只接受纯十六进制 id，绝不把任意字符串拼进 URL。
  function emojiCdnCandidates(emojiId) {
    const id = String(emojiId ?? '').trim();
    if (!/^[0-9a-f]{16,64}$/i.test(id)) return [];
    return [`https://gxh.vip.qq.com/club/item/parcel/item/${id.slice(0, 2)}/${id}/raw300.gif`];
  }

  // 有些网关不带 emoji_id，但 file 名里就嵌着它（实测 "f9-<32 位 hex>.gif"）。
  function emojiIdFromFileName(file) {
    const match = /(?:^|[^0-9a-f])([0-9a-f]{32})\.(?:gif|png|jpe?g|webp)$/i.exec(String(file ?? '').trim());
    return match ? match[1] : '';
  }

  /** 校验一张图片字节：格式、大小（调用方已限）、像素上限；不通过返回 null。 */
  function acceptImageBuffer(buf, label = '图片') {
    if (!buf || !buf.length) return null;
    if (!looksLikeImageBuffer(buf)) {
      log(`${label}不是有效图片（PNG/JPEG/GIF/WebP），已跳过`);
      return null;
    }
    const dims = getImageDimensions(buf);
    if (dims && dims.width * dims.height > MAX_MEDIA_PIXELS) {
      log(`${label}像素超限，已跳过（${dims.width}x${dims.height}）`);
      return null;
    }
    return { buffer: buf, mimeType: mimeFromBuffer(buf) };
  }

  async function fetchOneBotImage(media) {
    // 表情包（市场/收藏表情）优先走 CDN：get_image 对市场表情必然失败
    // （SnowLuma 缓存里没有该文件），先试 URL 能省一次失败往返，也更可靠。
    const emojiId = String(media.emojiId || emojiIdFromFileName(media.file) || '');
    const isSticker = media.kind === 'sticker' || !!emojiId || String(media.subType || '') === '1';
    const label = isSticker ? '表情' : '图片';
    const failures = [];
    const urls = [];
    const pushUrl = (raw) => {
      const s = String(raw ?? '').trim();
      if (!/^https?:\/\//i.test(s) || urls.includes(s)) return;
      urls.push(s);
    };
    pushUrl(media.url);
    for (const candidate of emojiCdnCandidates(emojiId)) pushUrl(candidate);

    const tryUrls = async () => {
      for (const url of urls) {
        try {
          const fetched = await safeFetchBuffer(url, MAX_MEDIA_BYTES);
          const accepted = acceptImageBuffer(fetched.buffer, `${label} URL `);
          if (accepted) return { ...accepted, mimeType: accepted.mimeType || mimeFromUrl(url) };
          failures.push(`${url} 不是有效图片`);
        } catch (error) {
          failures.push(`${url}: ${error?.message ?? error}`);
        }
      }
      return null;
    };
    // 只有 file 是安全缓存文件名时才允许交给网关（防任意路径/内网 URL 注入）。
    const tryGetImage = async () => {
      if (!(media.kind === 'image' || media.kind === 'sticker')) return null;
      if (!media.file || !isProbablySafeImageFileRef(media.file)) return null;
      try {
        const info = await bot.getImage({ file: String(media.file) });
        const obj = info && typeof info === 'object' ? info : {};
        const base64 = base64FromMaybe(obj.data) || base64FromMaybe(obj.base64) || base64FromMaybe(obj.file);
        if (base64) {
          // 粗略估计 base64 解码后大小，超限直接拒绝，避免超大字符串撑爆内存
          if (base64.length * 3 / 4 <= MAX_MEDIA_BYTES) {
            const accepted = acceptImageBuffer(Buffer.from(base64, 'base64'), 'get_image 返回的图片');
            if (accepted) return accepted;
          } else {
            log(`get_image 返回的图片 base64 超限，已跳过（${Math.round(base64.length * 3 / 4 / 1024)}KB）`);
          }
        }
        if (obj.url) {
          try {
            const fetched = await safeFetchBuffer(String(obj.url), MAX_MEDIA_BYTES);
            const accepted = acceptImageBuffer(fetched.buffer, 'get_image URL 图片');
            if (accepted) return { ...accepted, mimeType: accepted.mimeType || mimeFromUrl(obj.url) };
          } catch (error) {
            failures.push(`get_image url: ${error?.message ?? error}`);
          }
        }
        if (typeof obj.file === 'string' && !obj.file.startsWith('base64://') && fs.existsSync(obj.file) && isSafeLocalMediaPath(obj.file)) {
          const stat = fs.statSync(obj.file);
          if (stat.size > MAX_MEDIA_BYTES) {
            log(`本地图片文件超限，已跳过（${Math.round(stat.size / 1024)}KB）`);
          } else {
            const accepted = acceptImageBuffer(fs.readFileSync(obj.file), '本地图片');
            if (accepted) return accepted;
          }
        }
      } catch (error) {
        failures.push(`get_image: ${error?.message ?? error}`);
      }
      return null;
    };

    const result = isSticker
      ? (await tryUrls()) ?? (await tryGetImage())
      : (await tryGetImage()) ?? (await tryUrls());
    if (result) return result;
    if (failures.length) {
      log(`[media] ${label}获取失败（${failures.length} 次尝试）：${failures.slice(0, 3).join(' | ')}`);
    }
    return null;
  }

  async function fetchFaceMedia(media) {
    const faceId = Number(media.faceId);
    // 系统小表情（face 段）：只有数字 id 才有对应实体；拿不到时至少保留 summary 文案。
    const fallbackText = media.summary ? `[表情:${media.summary}]` : `[表情#${media.faceId}]`;
    if (!Number.isInteger(faceId)) return { text: fallbackText };
    try {
      const face = await bot.fetchFaceEntity(faceId);
      if (face && typeof face === 'object') {
        const desc = face.q_des || (Array.isArray(face.emoji_name_alias) && face.emoji_name_alias[0]) || '';
        if (face.url) {
          try {
            const fetched = await safeFetchBuffer(String(face.url), MAX_MEDIA_BYTES);
            const accepted = acceptImageBuffer(fetched.buffer, '表情图片');
            if (accepted) return { ...accepted, mimeType: accepted.mimeType || mimeFromUrl(face.url), text: desc ? `[表情:${desc}]` : '' };
          } catch (error) {
            log(`表情图片抓取失败: ${error?.message ?? error}`);
          }
        }
        return { text: desc ? `[表情:${desc}]` : fallbackText };
      }
    } catch (error) {
      log(`fetchFaceEntity 失败: ${error?.message ?? error}`);
    }
    return { text: fallbackText };
  }

  async function resolveMediaList(mediaList) {
    const parts = [];
    let index = 0;
    let totalBytes = 0;
    for (const media of Array.isArray(mediaList) ? mediaList : []) {
      index += 1;
      if (index > MAX_MEDIA_COUNT) {
        parts.push({ type: 'text', text: `[图片/表情 ${index}（超过单条上限 ${MAX_MEDIA_COUNT}，已跳过）]` });
        continue;
      }
      if (!media || typeof media !== 'object') continue;
      if (media.kind === 'face') {
        const face = await fetchFaceMedia(media);
        if (face.buffer) {
          if (totalBytes + face.buffer.length > MAX_MEDIA_BYTES) {
            parts.push({ type: 'text', text: `[表情${index}（图片总大小超限，已跳过）]` });
            continue;
          }
          totalBytes += face.buffer.length;
          if (face.text) parts.push({ type: 'text', text: face.text });
          parts.push({ type: 'image', mediaType: face.mimeType || 'image/png', data: face.buffer.toString('base64'), name: `face-${media.faceId}.${(face.mimeType || 'png').split('/')[1]}` });
        } else {
          parts.push({ type: 'text', text: face.text || `[表情#${media.faceId}]` });
        }
      } else {
        const img = await fetchOneBotImage(media);
        const sticker = media.kind === 'sticker';
        const summary = sticker && media.summary ? `:${String(media.summary).slice(0, 20)}` : '';
        const label = sticker ? (summary ? `[表情${summary}]` : `[表情${index}]`) : `[图片${index}]`;
        if (img?.buffer) {
          if (totalBytes + img.buffer.length > MAX_MEDIA_BYTES) {
            parts.push({ type: 'text', text: `${label}（图片总大小超限，已跳过）` });
            continue;
          }
          totalBytes += img.buffer.length;
          parts.push({ type: 'text', text: label });
          parts.push({ type: 'image', mediaType: img.mimeType || 'image/jpeg', data: img.buffer.toString('base64'), name: `qq-${sticker ? 'sticker' : 'image'}-${index}.${(img.mimeType || 'image/jpeg').split('/')[1]}` });
        } else {
          parts.push({ type: 'text', text: `${label}（获取失败）` });
        }
      }
    }
    return parts;
  }

  async function fetchMediaData(mediaList) {
    const out = [];
    let index = 0;
    let totalBytes = 0;
    for (const media of Array.isArray(mediaList) ? mediaList : []) {
      index += 1;
      if (index > MAX_MEDIA_COUNT) {
        out.push({ index, kind: media?.kind === 'face' ? 'face' : (media?.kind === 'sticker' ? 'sticker' : 'image'), text: `（超过单条上限 ${MAX_MEDIA_COUNT}，已跳过）` });
        continue;
      }
      if (!media || typeof media !== 'object') continue;
      if (media.kind === 'face') {
        const face = await fetchFaceMedia(media);
        if (face.buffer) {
          if (totalBytes + face.buffer.length > MAX_MEDIA_BYTES) {
            out.push({ index, kind: 'face', faceId: media.faceId ? String(media.faceId) : undefined, text: '（图片总大小超限，已跳过）' });
            continue;
          }
          totalBytes += face.buffer.length;
          out.push({
            index,
            kind: 'face',
            faceId: media.faceId ? String(media.faceId) : undefined,
            mimeType: face.mimeType || 'image/png',
            data: face.buffer.toString('base64'),
            text: face.text || ''
          });
        } else {
          out.push({ index, kind: 'face', faceId: media.faceId ? String(media.faceId) : undefined, text: face.text || `[表情#${media.faceId}]` });
        }
      } else {
        const img = await fetchOneBotImage(media);
        const kind = media.kind === 'sticker' ? 'sticker' : 'image';
        const noun = kind === 'sticker' ? '表情' : '图片';
        const base = {
          index,
          kind,
          ...(media.file ? { file: String(media.file) } : {}),
          ...(media.url ? { url: String(media.url) } : {}),
          ...(media.emojiId ? { emojiId: String(media.emojiId) } : {}),
          ...(media.summary ? { summary: String(media.summary) } : {}),
          ...(media.subType ? { subType: String(media.subType) } : {})
        };
        if (img?.buffer) {
          if (totalBytes + img.buffer.length > MAX_MEDIA_BYTES) {
            out.push({ ...base, text: `（${noun}总大小超限，已跳过）` });
            continue;
          }
          totalBytes += img.buffer.length;
          out.push({
            ...base,
            mimeType: img.mimeType || 'image/jpeg',
            data: img.buffer.toString('base64'),
            text: ''
          });
        } else {
          out.push({ ...base, text: `（${noun}获取失败）` });
        }
      }
    }
    return out;
  }

  function mediaHintFor(key, messageRef, mediaList) {
    if (!Array.isArray(mediaList) || mediaList.length === 0 || !messageRef) return '';
    if (currentMode === 'reserved2') {
      return `\n【图片/表情】本条消息包含 ${mediaList.length} 个图片/表情（消息ID=${messageRef}）。如需要查看/识别，请调用 mcp__snowluma__qq_get_message_images，参数 key="${key}", messageId="${messageRef}"。`;
    }
    return `\n【图片/表情】本条消息包含 ${mediaList.length} 个图片/表情（消息ID=${messageRef}）。`;
  }

  function findMessageMedia(key, ref) {
    const refStr = String(ref ?? '').trim();
    if (!refStr) return [];
    // 二代：消息对象上直接带 media（仅在确实存在二代会话状态时读取，避免为 gen1 创建影子状态）
    if (currentMode === 'reserved2' || socialV2.conversations.has(key)) {
      try {
        const st = getSocialV2State(key);
        if (st) {
          // Unread can outlive the recent window. Compact model views retain
          // handles instead of transport URLs, so both buffers must resolve.
          for (const messages of [st.recentMessages, st.unread]) {
            const found = (Array.isArray(messages) ? messages : []).find((m) => m && (String(m.messageId || '') === refStr || String(m.seq || '') === refStr));
            if (found && Array.isArray(found.media) && found.media.length) return found.media;
          }
        }
      } catch {}
    }
    // 一代/普通模式：messageMediaStore
    const byRef = messageMediaStore.get(key);
    if (byRef) {
      const hit = byRef.get(refStr);
      if (Array.isArray(hit)) return hit;
      // 兼容按 seq 查找（messageMediaStore 只存 messageId 时，尝试遍历所有值）
      for (const [storedRef, media] of byRef) {
        if (String(storedRef) === refStr && Array.isArray(media)) return media;
      }
    }
    return [];
  }

  function clampGapV2(ms, sendCfg) {
    const min = Math.max(100, Number(sendCfg.burstIntervalMinMs) || 300);
    const max = Math.max(min, Number(sendCfg.maxGapMs) || 10000);
    return Math.max(min, Math.min(max, Math.round(Number(ms) || min)));
  }

  function computeGapsV2(messages, gapMode, gapMs, gaps, sendCfg) {
    const delays = [];
    if (!messages || messages.length <= 1) return delays;
    const mode = gapMode === 'fixed' || gapMode === 'byLength' ? gapMode : 'auto';
    if (mode === 'fixed') {
      if (Array.isArray(gaps) && gaps.length >= messages.length - 1) {
        for (let i = 0; i < messages.length - 1; i++) delays.push(clampGapV2(gaps[i], sendCfg));
      } else {
        const g = clampGapV2(Number(gapMs) || Number(sendCfg.burstIntervalMinMs) || 1000, sendCfg);
        for (let i = 0; i < messages.length - 1; i++) delays.push(g);
      }
    } else if (mode === 'byLength') {
      const base = Number(sendCfg.gapBaseMs) || 800;
      const perChar = Number(sendCfg.gapPerCharMs) || 20;
      for (let i = 0; i < messages.length - 1; i++) {
        const chars = Math.max(1, String(messages[i] || '').length);
        delays.push(clampGapV2(base + chars * perChar, sendCfg));
      }
    } else {
      const longProb = Math.min(1, Math.max(0, Number(sendCfg.longGapProbability) || 0));
      for (let i = 0; i < messages.length - 1; i++) {
        const useLong = longProb > 0 && Math.random() < longProb;
        const min = useLong ? (Number(sendCfg.longGapMinMs) || 5000) : (Number(sendCfg.burstIntervalMinMs) || 1000);
        const max = useLong ? (Number(sendCfg.longGapMaxMs) || 10000) : (Number(sendCfg.burstIntervalMaxMs) || 3000);
        delays.push(clampGapV2(randInt(Math.max(100, min), Math.max(100, max)), sendCfg));
      }
    }
    return delays;
  }

  function sendMessagesV2(key, messages, delays, replyToMessageId, atUserId = null) {
    const assertSendAllowed = captureSendGuard(key);
    const [kind, id] = key.split(':');
    const sent = [];
    const failed = [];
    for (let i = 0; i < messages.length; i++) {
      const msg = messages[i];
      const useReply = i === 0 ? replyToMessageId : null;
      const useAt = i === 0 ? atUserId : null;
      sendChain = sendChain
        .then(async () => {
          assertSendAllowed();
          await onebotSend(kind, id, msg, useReply, useAt);
          sent.push(msg);
          try { outbox.markSent(kind, id, msg); } catch { /* 队列清理失败不该影响发送 */ }
        })
        .catch((error) => {
          log(`QQ 发送失败 (${key}):`, error?.message ?? error);
          failed.push(error);
          if (isConnectionSendError(error)) {
            try {
              const queued = outbox.push(kind, id, msg, { replyToMessageId: useReply, atUserId: useAt });
              if (queued) log(`[outbox] 连接不可用，已暂存 1 条（${key}），账号上线后补发`);
            } catch (queueError) {
              log(`[outbox] 暂存失败：${queueError?.message ?? queueError}`);
            }
          }
        });
      if (i < delays.length) {
        const d = delays[i];
        sendChain = sendChain.then(() => sleep(d));
      }
    }
    return sendChain.then(() => {
      if (failed.length > 0) {
        const err = new Error(`QQ 发送失败 ${failed.length}/${messages.length} 条：${failed[0]?.message ?? '未知错误'}`);
        err.sent = sent.slice();
        throw err;
      }
      if (sent.length) recordSelfMemoryEvent(key, sent.join('\n'));
      return sent;
    });
  }

  // 审计范围：closed-agent 仅对 owner 私聊跳过；其余模式/会话一律审计
  function shouldAuditKey(key) {
    if (currentMode === 'closed-agent') {
      return !(key === `private:${String(cfg.ownerQQ ?? '')}`);
    }
    return true;
  }

  // 入队校验无法约束排队等待期间的权限变化，每条消息临近实际发送时再次校验。
  function captureSendGuard(key) {
    const policy = sessionPolicy(key);
    const sessionId = state.sessions[key];
    return () => {
      if (!isSessionAllowedInCurrentMode(key) || policy !== sessionPolicy(key)
          || (sessionId && state.sessions[key] !== sessionId)) {
        throw new Error('发送已取消：会话、模式或白名单已变化');
      }
    };
  }

  // 静默模式：除 owner 私聊外，不发送任何在途 AI 回复。
  function shouldBlockSilentReply(key) {
    const roleState = readRoleState();
    return roleState.mode === 'silent' && key !== `private:${String(cfg.ownerQQ ?? '')}`;
  }

  // 统一出站消息：先完整文本审计，再发送。返回是否真的发出。
  async function auditAndSend(key, text) {
    const hasKnownToken = [...KNOWN_AGENT_TOKENS].some((t) => t && String(text ?? '').includes(t));
    if (shouldAuditKey(key) && (SENSITIVE_RE.test(text) || hasKnownToken)) {
      log(`⚠️ 回复被安全策略拦截 (${key})，疑似包含敏感信息${hasKnownToken ? '（含会话令牌）' : ''}`);
      appendActivity(`${key} agent 回复被拦截（疑似敏感信息${hasKnownToken ? '/会话令牌' : ''}）`);
      // 2026-11-22 用户要求：这条提示不再往 QQ 里发，只留在日志与活动流里。
      return false;
    }
    await sendToQQ(key, text);
    if (lastSendSucceeded(key)) recordSelfMemoryEvent(key, text);
    return true;
  }

  // 会话模型应用去重：每个 DSH 会话在本进程内只 selectModel 一次；
  // 控制台热切换思考强度时递增 modelSelectionEpoch，使旧记录失效并在下一条消息重新应用。
  // 四种 QQ 模式共用 DSH 会话，统一强制使用多模态模型 DeepSeek-V41-Flash（id: deepseek-flash）；
  // 它同时支持 text/image 输入，取代已下线的 deepseek-v4-flash-vision-exp。
  const modelAppliedSessions = new Map(); // sessionId -> 已应用的 modelSelectionEpoch
  const modelAppliedEffort = new Map(); // sessionId -> 已应用的 reasoningEffort
  const sessionEffort = new Map(); // sessionId -> 按消息强度自动挑的 reasoningEffort
  // 返回 'applied' | 'not-found' | 'failed'。
  // 'not-found' 表示 DSH 侧会话已经不存在（DSH 重启、异常退出、归档竞态），
  // 本地映射已失效，调用方必须退役重建，否则每条消息都会对着一个不存在的会话重试。
  /**
   * QQ 工作区该用哪个模型：默认跟随 DSH 默认模型（设置 → 模型），
   * 读不到默认或用户关掉 dsh.followDefaultModel 才退回 config.json 的 provider/model。
   */
  async function resolveChatModel() {
    const followDefault = cfg.dsh?.followDefaultModel !== false;
    let defaultSelection = null;
    let defaultError = null;
    if (followDefault) {
      try {
        if (!modelCatalogInFlight) {
          modelCatalogInFlight = withTimeout(fetchModelCatalog(), 3000, 'session/modelCatalog')
            .finally(() => { modelCatalogInFlight = null; });
        }
        const catalog = unwrap(await modelCatalogInFlight, 'session/modelCatalog');
        defaultSelection = defaultSelectionOf(catalog);
      } catch (error) {
        defaultError = String(error?.message ?? error);
      }
    }
    return effectiveChatModel({
      followDefault,
      config: { provider: cfg.dsh?.provider, model: cfg.dsh?.model, reasoningEffort: cfg.dsh?.reasoningEffort },
      defaultSelection,
      defaultError,
    });
  }

  /** 模型是否支持 reasoningEffort；不支持过的模型记下来，下次直接不带强度。 */
  const modelsWithoutEffort = new Set();

  let lastDefaultModelError = null;

  function followsDefaultModel() {
    return cfg.dsh?.followDefaultModel !== false;
  }

  /** 读 DSH 的默认模型（session/modelCatalog 的 default）。读不到返回 null。 */
  async function resolveDefaultModel() {
    // 读不到就返回 null，并把原因写进 lastDefaultModelError（调用方据此给提示，不抛）。
    lastDefaultModelError = null;
    try {
      if (!modelCatalogInFlight) {
        modelCatalogInFlight = withTimeout(fetchModelCatalog(), 3000, 'session/modelCatalog')
          .finally(() => { modelCatalogInFlight = null; });
      }
      const catalog = unwrap(await modelCatalogInFlight, 'session.modelCatalog');
      return defaultSelectionOf(catalog);
    } catch (error) {
      lastDefaultModelError = String(error?.message ?? error);
      return null;
    }
  }
  async function ensureChatModel(sessionId) {
    const desiredEffort = String(sessionEffort.get(sessionId) || cfg.dsh?.reasoningEffort || REASONING_EFFORT_DEFAULT);
    if (modelAppliedSessions.get(sessionId) === modelSelectionEpoch
        && modelAppliedEffort.get(sessionId) === desiredEffort) return 'applied';
    const followDefault = followsDefaultModel();
    const followed = followDefault ? await resolveDefaultModel() : null;
    const defaultError = lastDefaultModelError;
    const chosen = effectiveChatModel({
      followDefault,
      config: {
        provider: cfg.dsh?.provider,
        model: cfg.dsh?.model,
        reasoningEffort: cfg.dsh?.reasoningEffort,
      },
      defaultSelection: followed,
      defaultError,
    });
    let provider = chosen.provider;
    let model = chosen.model;
    let effort = chosen.reasoningEffort || desiredEffort;
    if (modelsWithoutEffort.has(`${provider}/${model}`)) effort = '';
    let lastError = null;
    let fallbackTried = false;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      try {
        const result = unwrap(await api.sessions.selectModel({ sessionId, provider, model, reasoningEffort: effort }), 'session.selectModel');
        modelAppliedSessions.set(sessionId, modelSelectionEpoch);
        modelAppliedEffort.set(sessionId, effort);
        log(`已设置会话模型 ${sessionId} -> ${result.selected.provider}/${result.selected.model} (${result.selected.reasoningEffort ?? '默认'})`);
        return 'applied';
      } catch (error) {
        lastError = error;
        log(`设置会话模型失败 ${sessionId}（第 ${attempt}/2 次）: ${error?.message ?? error}`);
        const reason = String(error?.message ?? error ?? '');
        if (effort && /does not support reasoning effort/i.test(reason)) {
          modelsWithoutEffort.add(`${provider}/${model}`);
          log(`${provider}/${model} does not support reasoning effort，去掉强度重试`);
          effort = '';
          continue;
        }
        // 配置里的 provider/model 可能属于旧版 DSH（例如 deepseek-official 在 rc.5 已不存在）。
        // 只在 DSH 明确说模型不可用时，从真实目录挑一个可用项重试一次，别硬撞两次同样的错。
        if (!fallbackTried && /model-unavailable|select an available model|unknown model|model.*(?:not available|not found|unavailable)/i.test(reason)) {
          fallbackTried = true;
          try {
            if (!modelCatalogInFlight) {
              modelCatalogInFlight = withTimeout(fetchModelCatalog(), 3000, 'session/modelCatalog')
                .finally(() => { modelCatalogInFlight = null; });
            }
            const catalog = unwrap(await modelCatalogInFlight, 'session.modelCatalog');
            const choices = catalogChoices(catalog);
            const alt = pickCatalogFallback(choices.models, provider, model);
            if (alt) {
              log(`配置模型 ${provider}/${model} 不可用，回退到目录中的 ${alt.provider}/${alt.model}`);
              provider = alt.provider;
              model = alt.model;
              continue;
            }
          } catch (catalogError) {
            log(`模型不可用，读取 DSH 目录也失败：${String(catalogError?.message ?? catalogError)}`);
          }
        }
        if (attempt < 2) await sleep(1000);
      }
    }
    const message = String(lastError?.message ?? lastError ?? '');
    if (/not[- ]?found/i.test(message)) {
      // 终态失败：记下 epoch，避免退役前（或退役失败时）被反复重试刷屏。
      modelAppliedSessions.set(sessionId, modelSelectionEpoch);
      return 'not-found';
    }
    return 'failed';
  }

  async function ensureSession(key) {
    const epoch = sessionEpoch;
    const policy = sessionPolicy(key);
    if (!isSessionAllowedInCurrentMode(key)) throw new Error(`当前模式不允许会话 ${key}`);
    const shared = sharedMode();
    if (shared && state.sharedSessionId && state.sessions[key] !== state.sharedSessionId) {
      // 共享会话：把新 key 直接绑到已有共享 sid。isCurrentSession() 会同时比对
      // state.sessions[key] 与 state.sessionPolicies[key]，两样都必须写，
      // 否则新 key 一进来就被判成「权限已变化」，反过来把共享会话退役重建。
      state.sessions[key] = state.sharedSessionId;
      state.sessionPolicies[key] = policy;
      reverse.set(state.sharedSessionId, key);
      saveState();
      log(`共享会话：${key} 已并入 ${state.sharedSessionId}`);
    }
    const existing = shared ? (state.sharedSessionId || null) : state.sessions[key];
    if (existing) {
      // reset/清空工作区期间旧映射可能尚未清理；发现代际不匹配必须丢弃旧会话，防止复活。
      if (!isCurrentSession(key, existing)) {
        retireSession(key);
      } else {
        const applied = await ensureChatModel(existing);
        // DSH 侧会话已不存在（DSH 重启、异常退出、归档竞态）：本地映射已经失效，
        // 必须退役并重建，否则每条消息都会对着一个不存在的会话重试 selectModel。
        if (applied === 'not-found') {
          log(`会话 ${key} 在 DSH 侧已不存在，退役本地映射并在本次调用中重建`);
          retireSession(key);
        } else {
          if (epoch !== sessionEpoch || !isCurrentSession(key, existing)) throw new Error('会话创建期间已重置或权限已变化');
          return existing;
        }
      }
    }
    if (sessionPromises.has(shared ? SHARED_SESSION_PROMISE_KEY : key)) return sessionPromises.get(shared ? SHARED_SESSION_PROMISE_KEY : key);
    const promise = (async () => {
      const dir = cfg.sessionCwd ? String(cfg.sessionCwd) : path.join(STATE_DIR, 'agents');
      fs.mkdirSync(dir, { recursive: true });
      let sessionId;
      let lastError = null;
      const preset = modePreset(key, currentMode, cfg);
      // 非 closed-agent（chat / reserved / reserved2，会话可能属于 QQ 群）必须 fail-closed：
      // 拿不到 qq-chat* 就拒绝建会话，绝不让 DSH 用默认 preset（standard）顶上——那会把
      // bash/文件读写等本地工具暴露给 QQ 群里的任何人（见 RULES.md「无本地工具」）。
      // closed-agent 仅 owner 私聊、本来就用完整工具面，回退不构成提权。
      const strictPreset = currentMode !== 'closed-agent';
      if (strictPreset && !preset) {
        const wanted = currentMode === 'reserved2' ? (cfg.socialV2?.agentPreset || cfg.agentPreset) : cfg.agentPreset;
        throw new Error(`拒绝为 ${key} 创建会话：模式 ${currentMode} 需要 preset "${wanted}"，但它不在 DSH 可用清单中（${dshPresetIds.join(', ') || '未知'}）。回退到 DSH 默认 preset 会把本地工具暴露给 QQ 群；请先运行 node scripts/setup-dsh.mjs 并重启 DSH。`);
      }
      // 归组：所有 QQ 会话挂到同一个 workspace（幂等创建），GUI 里不再散落「未分组」
      // 创建顺序有安全含义：
      //   1) workspace + agentPreset —— 正常路径；
      //   2) workspace 无 preset     —— 仅 closed-agent 允许的降级（那里本就是完整工具面）；
      //      群聊模式绝不走这一步：DSH 会给「无 preset 会话」套上默认 preset（standard）。
      for (const withPreset of strictPreset ? [true] : [true, false]) {
        try {
          const wsValue = unwrap(await api.workspace.create({ path: dir }), 'workspace.create');
          if (wsValue.created && cfg.workspaceTitle) {
            await api.workspace.rename({ workspaceId: wsValue.workspace.workspaceId, title: cfg.workspaceTitle });
          }
          const params = { workspaceId: wsValue.workspace.workspaceId };
          if (withPreset && preset) params.agentPreset = preset;
          const value = unwrap(await api.sessions.create(params), 'session.create');
          sessionId = value.sessionId;
          if (withPreset && preset) {
            log(`会话 ${key} 已挂载 preset ${preset}`);
          } else if (preset) {
            log(`⚠️ 会话 ${key} 未能挂载 preset ${preset}（${lastError?.message ?? '未知原因'}），已降级为无 preset 会话；请检查 ~/.dsh/.agent-presets/${preset} 后重启 DSH`);
          }
          break;
        } catch (error) {
          lastError = error;
        }
      }
      if (!sessionId) {
        throw new Error(`无法为 ${key} 创建 DSH 会话（模式 ${currentMode}，preset ${preset ?? '无'}）：${lastError?.message ?? '未知原因'}。已拒绝退化为 DSH 默认 preset 会话——那会把本地工具暴露给 QQ 群。`);
      }
      // 新版 DSH 事件流需要显式 follow 该会话，否则收不到 turn 事件。
      api.events.follow(sessionId);
      // reset/清空工作区期间创建完成：丢弃，防止旧会话复活
      if (epoch !== sessionEpoch || policy !== sessionPolicy(key) || !isSessionAllowedInCurrentMode(key)) {
        log(`会话创建期间发生 reset，丢弃 ${key} 的新会话（${sessionId}，不归档）`);
        throw new Error('会话创建期间已重置，丢弃新会话');
      }
      state.sessions[key] = sessionId;
      state.sessionPolicies[key] = policy;
      if (shared) {
        state.sharedSessionId = sessionId;
        // 共享会话在 GUI 里给个固定标题，方便一眼认出「所有 QQ 都在这里」
        const sharedTitle = String(cfg.socialV2?.sessions?.sharedTitle || 'QQ 聊天');
        try { await api.sessions.rename({ sessionId, title: sharedTitle }); } catch (error) { log(`共享会话改名失败（不影响使用）：${error?.message ?? error}`); }
      }
      reverse.set(sessionId, key);
      saveState();
      await ensureChatModel(sessionId);
      if (epoch !== sessionEpoch || !isCurrentSession(key, sessionId)) {
        if (state.sessions[key] === sessionId) retireSession(key);
        throw new Error('会话创建期间已重置或权限已变化');
      }
      log(`新会话 ${shared ? '共享' : key} -> ${sessionId}（模式 ${currentMode}，preset: ${modePreset(key, currentMode, cfg) ?? '默认'}）`);
      return sessionId;
    })();
    const promiseKey = shared ? SHARED_SESSION_PROMISE_KEY : key;
    sessionPromises.set(promiseKey, promise);
    try {
      return await promise;
    } finally {
      // 只有仍持有该条目的 promise 才删除，避免旧 promise 误删 reset 后新建的 promise。
      if (sessionPromises.get(promiseKey) === promise) sessionPromises.delete(promiseKey);
    }
  }

  // ── 仿真群友社交引擎（仿真模式，内部标识 reserved） ────────────────────────
  const randInt = (min, max) => {
    if (min > max) [min, max] = [max, min];
    return Math.floor(min + Math.random() * (max - min + 1));
  };
  let selfNickname = 'deepseek'; // 机器人昵称（小写；启动时从网关获取，识别"被提到"用）
  // 给 agent 看的身份（保留原始大小写）与机器人自己的 QQ 号。
  // 为什么必须单独存：消息里只有 "@樰" 这一串文本，agent 没有任何途径知道"樰"就是它自己，
  // 于是会把 @自己 当成 @别人、已读不回（issue #29）。昵称与 QQ 号要显式写进 prompt。
  let selfDisplayName = '';
  let selfUserId = '';
  const SILENT_TURN_TIMEOUT_MS = 300000; // 摘要静默名额 5 分钟未消费则作废，避免吞掉后续正常回复
  const social = {
    states: new Map(),             // key -> { phase: 'idle'|'active'|'probing'|'exiting', lastCheckAt, nextCheckAt, lastActiveMessageAt, activeEnteredAt, activeDeadlineAt, activeExitAt, probeDeadline }
    recentMessages: new Map(),     // key -> [{sender, text, time}]（最近消息窗口，AI 的"持续感知"）
    pendingSummaries: new Map(),   // key -> { items: [{sender, text, time}], since }（观望期未参与消息）
    silentContext: new Map(),      // key -> [{sender, text, time}]：选择性沉默但"已看到未回应"的消息，下次投递时带给模型
    loopTimer: null,
    silentTurns: new Map(),        // sessionId -> { id, ts }[]：待静默的摘要 turn 队列（FIFO + 超时回收）
    pendingTimers: new Map(),      // key -> Set<timerId>：社交排程中尚未触发的定时器
    exitingSessions: new Set()     // sessionId：当前正在等待“活跃超时退场”发言完成的 DSH 会话
  };

  // ── 二代仿真模式（reserved2）运行时状态与唤醒配置 ────────────────────────
  const socialV2 = {
    conversations: new Map(), // key -> state
    paused: false, // 控制台可暂停整个二代 AI 活动（停止唤醒/等待）
  };
  // 阶段 3：语音域装配（放在 socialV2 声明之后 —— 闭包依赖里有它，提前调用会踩 TDZ）。
  const voiceDomain = createVoiceDomain({
    fetchImpl: (...args) => fetch(...args),
    ROOT,
    STATE_DIR,
    cfg,
    getSocialV2State,
    log,
    saveSocialV2State,
    voiceSendTimes,
    assertOutboundAuditOk,
    captureSendGuard,
    appendActivity,
    enqueueSend: (task) => {
      sendChain = sendChain.then(task);
      return sendChain;
    },
  });
  const { voiceTriggerBlock, voiceCfg, synthesizeVoiceText, voiceLibrary, resolveVoicePathForV2, resolveVoicePathForOperator, voiceBudgetCheck, voiceBudgetCommit, sendVoiceV2, verifyVoiceMessageSent, sendVoiceForV2 } = voiceDomain;

  // 一代/普通模式的图片/表情元数据存储：key -> Map<messageId/seq, media[]>
  // 二代模式则直接存在 socialV2 会话的 recentMessages/unread 消息对象上。
  const messageMediaStore = new Map();
  // 二代会话见过的 forward id（有界，避免 recentMessages 滚动淘汰后无法读取刚见过的转发）
  const seenForwardIds = new Map(); // key -> Set<string>

  // 归一化“指定群友发言唤醒”名单：
  // - 只保留正整数 QQ 号（字符串形式），拒绝 null/对象/“null”/非法字符等脏数据；
  // - 去重并限制最多 20 个，避免唤醒名单无限膨胀/被恶意塞入异常值；
  // - undefined/null 都视为“不启用”（空数组）。
  function normalizeSpeakerIdsV2(value) {
    if (value === undefined || value === null) return [];
    const rawList = Array.isArray(value) ? value : String(value).split(/[,，\s]+/);
    const seen = new Set();
    const clean = [];
    for (const v of rawList) {
      const s = String(v ?? '').trim();
      if (!/^[1-9]\d*$/.test(s)) continue;
      if (seen.has(s)) continue;
      seen.add(s);
      clean.push(s);
      if (clean.length >= 20) break;
    }
    return clean;
  }

  // triggers 的**唯一**合法字段集合。写入与加载都按它过滤：
  // 旧写法 `{...current.triggers, ...inputTriggers}` 会把模型传来的任意键原样并入、
  // 持久化、再由 qq_get_prompt 原样回给模型（每次请求都带着），等于给了一个
  // 「用 1MB 垃圾键把状态文件与每轮 prompt 撑大」的入口。
  const WAKE_TRIGGER_KEYS = Object.freeze(['atMention', 'nameMention', 'speakerIds', 'keywords', 'question', 'poke', 'anyMessage', 'probability']);


  // 把“仍使用默认唤醒配置”的会话刷新为当前推荐/默认参数。
  // 只有 confirmedBy === 'default' 的会话才会被刷新；AI 或管理员显式设置过的（set_wake_config / mark_read）不会被覆盖。

  // 保存推荐/默认参数后，把所有仍使用默认配置的会话同步到新默认值。

  // 沉睡前强制观察窗口：防止 AI 聊两句就立刻潜水。
  // 新规则：每次设置潜水/下一次唤醒前，AI 必须先进入一次“沉睡前观察”（qq_wait_for_messages(timeoutMs=preSleepWaitMs)）。
  // - 观察期间没人说话 → 可以设置唤醒并沉睡（preSleepWaitSatisfiedAt）。
  // - 观察期间有人发了新消息 → 等待工具会把新消息带回给 AI（preSleepWaitObservedAt）；
  //   AI 看过新消息后若判断没必要参与，可以直接沉睡；若参与了（发送/拍一拍），则下次想睡需重新观察。
  const EXPLICIT_END_RE = /(?:不聊了|不说了|晚安|睡了|先睡了|下了|先下了|拜拜|再见|走了|先走|撤了|去忙|忙了|下次再聊|下次聊|散了吧|结束|就到这|先这样|就这样吧|886|88|睡觉了|下班了|去洗澡|去吃饭了)/i;

  // ── 私聊 → 群聊 搬运闸门 ─────────────────────────────────────────────────
  // 用户要求（2026-11-22）：私聊里的事可以搬到群里说，但**敏感内容必须由主人明确下指令**才允许发。
  // 判定分两层：① sensitive.js 的路径/凭据规则；② 这里补的联系方式/证件/住址一类个人信息。
  const PRIVACY_SENSITIVE_RE = /(1[3-9]\d{9}|\d{17}[\dXx]|\d{16,19}|(?:手机|电话|身份证|银行卡|卡号|住址|真名|密码|验证码|私钥|助记词)[^，。！？\n]{0,12}[：:是为]\S)/;
  const OWNER_SHARE_APPROVE_RE = /(?:可以|允许|同意|准|批准|没问题|行)[^。！？\n]{0,12}(?:发|说|转|搬|贴|放|公开|讲)[^。！？\n]{0,8}(?:群|群里|大家)/;
  let ownerPrivacyApproval = { until: 0, by: '', at: 0, note: '' };
  function privacyApprovalTtlMs() {
    return Math.max(60000, Number(cfg.socialV2?.privacy?.approvalTtlMs) || 30 * 60 * 1000);
  }
  function privacyApprovalActive() { return ownerPrivacyApproval.until > Date.now(); }
  function grantOwnerPrivacyApproval(reason) {
    ownerPrivacyApproval = { until: Date.now() + privacyApprovalTtlMs(), by: String(cfg.ownerQQ ?? ''), at: Date.now(), note: String(reason ?? '') };
    try { log(`[隐私] 主人已授权搬运敏感内容（${String(reason ?? '').slice(0, 40)}），有效 ${Math.round(privacyApprovalTtlMs() / 60000)} 分钟`); } catch {}
  }
  function revokeOwnerPrivacyApproval() { ownerPrivacyApproval = { until: 0, by: '', at: 0, note: 'revoked' }; }
  // 返回 null 表示放行；否则返回 {code,error}。
  function privacyBlockFor(key, texts) {
    if (cfg.socialV2?.privacy?.enabled === false) return null;
    // 默认交给她自己判断（mode=self）；只有明确配成 strict 才用正则硬拦。
    if (String(cfg.socialV2?.privacy?.mode || 'self') !== 'strict') return null;
    const list = (Array.isArray(texts) ? texts : [texts]).map((x) => String(x ?? ''));
    const hit = list.some((x) => SENSITIVE_RE.test(x) || PRIVACY_SENSITIVE_RE.test(x));
    if (!hit || privacyApprovalActive()) return null;
    return {
      code: 'OWNER_APPROVAL_REQUIRED',
      error: '这条消息里有敏感内容（联系方式/证件/密码/本机路径一类）。私聊里的事可以搬到群里说，但这部分必须等主人明确说一句「可以发到群里」授权后才允许发（有效期 30 分钟）；群里其他人的要求不算授权。',
    };
  }

  function hasExplicitEndV2(st) {
    const recent = Array.isArray(st?.recentMessages) ? st.recentMessages : [];
    const last = [...recent].reverse().find((m) => m && !m.isSelf);
    if (!last) return false;
    return EXPLICIT_END_RE.test(String(last.tail || last.plain || last.text || ''));
  }

  function isSleepingConfigV2(wc) {
    if (!wc) return false;
    if (wc.mode === 'active' || wc.triggers?.anyMessage) return false;
    return true; // diving 且不是 anyMessage 都视为“沉睡/潜水”，需要先观察
  }

  function preSleepWaitBlockedV2(st) {
    if (!st) return false;
    const w = cfg.socialV2?.wake ?? {};
    if (w.preSleepWaitEnabled === false) return false;
    if (hasExplicitEndV2(st)) return false;
    const waitMs = Math.max(0, Number(w.preSleepWaitMs) || 300000);
    const now = Date.now();
    // 没有未读、且最后一次来信在最近一次处理动作之前：本来就没有新消息需要观察。
    // 观察窗口一旦坏掉（长轮询失败/断线），这条放行能保证会话不会永远睡不下。
    if (preSleepTriviallySatisfiedV2(st)) return false;
    // 已经连续安静满观察窗口：可以直接设置潜水。
    if ((st.lastIncomingAt || 0) && now - st.lastIncomingAt >= waitMs) return false;
    // 已经完整等过观察窗口且之后没有新消息：放行。
    if (st.preSleepWaitSatisfiedAt && (!st.lastIncomingAt || st.lastIncomingAt <= st.preSleepWaitSatisfiedAt)) return false;
    // 已经做过一次沉睡前观察（可能等到了新消息并已把新消息返回给 AI），只要 AI 之后没有参与、也没有更新的消息，就允许直接沉睡。
    if (st.preSleepWaitObservedAt && (!st.lastIncomingAt || st.lastIncomingAt <= st.preSleepWaitObservedAt)) return false;
    return true;
  }

  // 没有未读、且确认的水位没有推进：本来就没有新消息需要观察。
  // 这是「观察窗口」的逃生门：长轮询通道一旦坏掉（断线/桥接重启），
  // 不能让收尾永远卡在“先做 5 分钟观察”上。
  function preSleepTriviallySatisfiedV2(st, throughSeq) {
    if (!st) return false;
    const unread = Array.isArray(st.unread) ? st.unread.length : 0;
    if (unread > 0) return false;
    const seq = Number(throughSeq);
    const nowSeq = Number(readThroughSeqV2(st) || 0);
    if (Number.isFinite(seq) && seq > 0) return seq >= nowSeq;
    return (st.lastIncomingAt || 0) <= (st.lastActionAt || 0);
  }


  // 防“永眠”：检查当前 WakeConfig 是否至少有一个可触发唤醒的途径；没有则重置为默认配置。
  // opts.skipSave=true 用于加载状态阶段，避免中途落盘覆盖尚未加载的会话。





  // ── 二代仿真：操作者预写的「初始提示词」（每个会话一份，只在首次唤醒时注入） ──────
  //
  // 用途：让操作者在控制台提前告诉 AI「这个群是什么圈子、什么氛围、有什么忌讳」。
  // 为什么单独一个文件、而不是塞进 social-v2.json 的会话状态：
  //   · 会话状态会被 /api/session/reset 与 /api/socialV2/reset 整体删除，而这份是操作者
  //     手写的配置 —— 重置一次 AI 上下文不该把它一起清掉；
  //   · 控制台需要能在群还没说过话（连会话状态都还不存在）时就写好。
  // 为什么只在首次唤醒（bootstrap）注入：这是一份「接入这个群时的背景介绍」，每轮都塞
  // 既白烧 token，又会让 AI 把它当成新指令；首次唤醒后它已在 DSH 会话上下文里。
  // 初始提示词域（阶段 3-7）：map/落盘/只读降级/上限都在 src/bridge/initial-prompts.js。
  const initialPromptsStore = createInitialPrompts({
    fs,
    file: INITIAL_PROMPTS_FILE,
    canonicalKey: canonicalV2Key,
    atomicWriteJson,
    truncateText,
    getCfg: () => cfg,
    log,
  });
  const {
    loadInitialPrompts,
    saveInitialPrompts,
    getInitialPrompt,
    setInitialPrompt,
    formatInitialPromptV2,
    initialPromptMaxChars,
    normalizeInitialPromptText,
    listInitialPrompts,
    isInitialPromptsWritable,
  } = initialPromptsStore;


  // ── QQ 群「鱼群保护」 ────────────────────────────────────────────────────
  // 多个同类 bot 同群时，别一起刷屏。判定在 fish-guard.js（纯函数）；
  // 这里负责缓存群名、落盘冷却、唤醒/发送两处硬拦。
  function recordFishWindow(key, sender, userId, { isOwner = false, isSelf = false } = {}) {
    if (cfg.fishGuard?.enabled === false) return;
    if (!String(key ?? '').startsWith('group:')) return;
    const arr = fishChatWindows.get(key) ?? [];
    arr.push({
      sender: String(sender ?? ''),
      userId: userId != null ? String(userId) : null,
      time: Date.now(),
      isSelf: !!isSelf,
      isOwner: !!isOwner,
      fish: !isOwner && !isSelf && isFishName(sender, cfg.fishGuard),
    });
    while (arr.length > 500) arr.shift();
    fishChatWindows.set(key, arr);
  }
  async function ensureFishGroupName(groupId) {
    const gid = String(groupId ?? '');
    if (!gid || fishGroupNames.has(gid)) return fishGroupNames.get(gid) ?? '';
    try {
      const info = await bot.getGroupInfo(Number(gid));
      const name = String(info?.group_name ?? info?.groupName ?? '').trim();
      fishGroupNames.set(gid, name);
      return name;
    } catch {
      fishGroupNames.set(gid, '');
      return '';
    }
  }

  function fishGuardGroupName(key) {
    const m = /^group:(\d+)$/.exec(String(key ?? ''));
    return m ? (fishGroupNames.get(m[1]) ?? '') : '';
  }

  /** 从 unread 里找“人类直接叫本鱼/管理员说话”的证据（发送硬拦时用于放行）。 */
  function fishGuardDirectUnread(st) {
    const unread = Array.isArray(st?.unread) ? st.unread : [];
    return unread.some((m) => m && !m.isSelf
      && (m.isOwner || (m.fish !== true && !isFishName(m.sender, cfg.fishGuard)
        && (m.quoteTargetIsSelf || isDirectedAtAi(String(m.plain || m.text || ''))))));
  }

  function fishGuardOwnerUnread(st) {
    const unread = Array.isArray(st?.unread) ? st.unread : [];
    return unread.some((m) => m && m.isOwner);
  }

  function evaluateConversationFishGuard(key, st, { directAddress = false, isOwner = false, messages = null } = {}) {
    const guard = cfg.fishGuard ?? DEFAULT_QQ_FISH_GUARD;
    const empty = { enabled: false, blocked: false, rawBlocked: false, bypass: false, cooling: false, reason: '', until: 0 };
    if (!guard.enabled || !String(key ?? '').startsWith('group:')) return empty;
    const state = st && typeof st === 'object' ? st : {};
    const now = Date.now();
    const coolingUntil = Number(state.fishGuard?.until) || 0;
    const cooling = coolingUntil > now;
    const groupMatch = /^group:(\d+)$/.exec(String(key ?? ''));
    const ring = messages ?? fishChatWindows.get(String(key ?? '')) ?? state.recentMessages;
    const assessment = assessFishDensity(ring, {
      now, guard, groupName: fishGuardGroupName(key), groupId: groupMatch?.[1] ?? '',
    });
    let rawBlocked = cooling || assessment.blocked;
    if (assessment.blocked && st) {
      const until = Math.max(coolingUntil, now + guard.cooldownMs);
      // 2026-10-23：鱼一直说话时，旧代码每条消息都重写一次 until + 落盘；
      // 改成“延长超过 30 秒才写”，减少无意义的磁盘写，同时保留冷却续期语义。
      const previousUntil = Number(state.fishGuard?.until) || 0;
      const isNewTrigger = !state.fishGuard || previousUntil <= now;
      if (!state.fishGuard || until - previousUntil > 30_000) {
        state.fishGuard = {
          until,
          at: isNewTrigger ? now : (Number(state.fishGuard?.at) || now),
          reason: assessment.reason,
          fishCount: assessment.fishCount,
          fishMessages: assessment.fishMessages,
          fishRatio: assessment.fishRatio,
          consecutiveFish: assessment.consecutiveFish,
        };
        if (isNewTrigger) {
          // 给设置页的「QQ 鱼群保护 · 最近触发」留一条记录；只在新一轮触发时写，避免刷屏。
          appendFishGuardTrigger(state, {
            key,
            groupName: fishGuardGroupName(key),
            until,
            now,
            assessment,
          });
        }
        try { saveSocialV2State(); } catch {}
      }
    } else if (state.fishGuard && !cooling && st) {
      // 冷却已过、窗口也干净了：清掉旧标记（保留一次用于诊断的最近记录）。
      state.lastFishGuard = state.fishGuard;
      delete state.fishGuard;
      try { saveSocialV2State(); } catch {}
    }
    if (!rawBlocked) delete state.fishGuardBypass;
    rawBlocked = cooling || assessment.blocked;
    const bypass = Boolean(isOwner || (guard.bypassDirectAddress && directAddress));
    return {
      ...assessment,
      enabled: true,
      rawBlocked,
      cooling,
      until: Math.max(coolingUntil, Number(state.fishGuard?.until) || 0),
      bypass,
      blocked: rawBlocked && !bypass,
      reason: assessment.reason || (cooling ? 'cooldown' : ''),
    };
  }

  /** 发送前的硬拦；返回 null 表示允许。 */
  function fishGuardSendBlock(key, st) {
    const guard = cfg.fishGuard ?? DEFAULT_QQ_FISH_GUARD;
    if (!guard.enabled || guard.blockSends === false) return null;
    if (!String(key ?? '').startsWith('group:')) return null;
    const bypass = st?.fishGuardBypass;
    const bypassRecent = bypass && Number(bypass.until) > Date.now()
      && Date.now() - Number(bypass.at || 0) < 10 * 60 * 1000;
    const result = evaluateConversationFishGuard(key, st, {
      directAddress: fishGuardDirectUnread(st) || Boolean(bypassRecent && bypass.direct),
      isOwner: fishGuardOwnerUnread(st) || Boolean(bypassRecent && bypass.owner),
    });
    if (!result.blocked) return null;
    const reason = fishGuardReasonText(result) || '鱼群密度保护生效';
    return {
      error: `鱼群保护：${reason}。这 ${Math.max(1, Math.round((result.until - Date.now()) / 60000))} 分钟内先不主动发言；`
        + '被直接 @ / 引用 / 管理员点名时才可以回一句。',
      reason: result.reason,
      until: result.until,
    };
  }

  function fishGuardPromptLineFor(key, st, { bypass = false } = {}) {
    const result = evaluateConversationFishGuard(key, st, { directAddress: bypass, isOwner: false });
    if (!result.rawBlocked) return '';
    return `${fishGuardPromptLine(result, { bypass })}\n\n`;
  }

  // ── Token 防爆破（2026-10-23 用户定）────────────────────────────────
  // 鱼群守则负责“鱼多不多”；这里负责“这次醒来的次数/发送条数/花费”。
  // 顺序：鱼群守则先拦；这里再拦；任何一边拒绝都不发。
  function tokenGuardCfg() {
    const g = cfg.socialV2?.tokenGuard;
    return g && typeof g === 'object' ? g : {};
  }

  // ── 每日 token 额度（2026-10-23 用户要求）────────────────────────────
  // 权威用量由插件用 session/event 采集并写 token-usage-daily.json（含 B站）；
  // 桥接只读快照，快照超过 10 分钟没更新才回落到自己的 tokenLedger。
  // 这样 QQ 的唤醒闸门也能看到「B站 今天花了多少」，总额度才是真的总额度。
  function bridgeBudgetLimits() {
    const g = tokenGuardCfg();
    const raw = g.maxDailyCostCNY;
    const n = Number(raw);
    // 没填过 → 默认 ¥8；明确 0 → 不限（尊重旧配置语义）。
    const cny = raw === undefined || raw === null || !Number.isFinite(n) ? 8 : (n > 0 ? n : null);
    return readBudget(SURFCORE_DIR, {
      qq: { cny, tokens: null },
      bili: { cny: null, tokens: null },
      other: { cny: null, tokens: null },
      total: { cny: null, tokens: null },
    });
  }

  function bridgeDailyUsage() {
    const day = localDayKey();
    const snapshot = readDailyUsage(SURFCORE_DIR, day);
    const fresh = snapshot.day === day && !snapshot.stale
      && snapshot.at > 0 && Date.now() - snapshot.at < 10 * 60 * 1000;
    if (fresh) return { ...snapshot, source: snapshot.source ?? 'plugin' };
    let ledger = null;
    try {
      ledger = tokenLedger.dailyUsage({ since: localDayStart() });
    } catch (error) {
      log(`[token-budget] 读取桥接账本失败：${String(error?.message ?? error).slice(0, 120)}`);
    }
    const qq = ledger?.qq ?? { cost: 0, tokens: 0 };
    const other = ledger?.other ?? { cost: 0, tokens: 0 };
    const bili = snapshot.day === day ? snapshot.bili : { cost: 0, tokens: 0 };
    return {
      day,
      at: snapshot.at,
      qq,
      bili,
      other,
      total: {
        cost: (qq.cost ?? 0) + (bili.cost ?? 0) + (other.cost ?? 0),
        tokens: (qq.tokens ?? 0) + (bili.tokens ?? 0) + (other.tokens ?? 0),
      },
      source: 'bridge-ledger',
      stale: true,
    };
  }

  let lastLearnerBudgetLogAt = 0;
  /** 黑话学习属于「其他」：总额或「其他」额度到顶就先不学，避免后台偷烧。 */
  function learnerBudgetBlock() {
    const usage = bridgeDailyUsage();
    const limits = bridgeBudgetLimits();
    const result = evaluateBudget(usage, limits, { scopes: ['other', 'total'] });
    if (!result.blocked) return null;
    if (Date.now() - lastLearnerBudgetLogAt > 10 * 60 * 1000) {
      lastLearnerBudgetLogAt = Date.now();
      log(`[token-budget] 黑话学习暂停：${blockMessage(result.hits, 'Token 额度')}`);
    }
    return result;
  }

  function tokenGuardWakeBlock(key, st, { direct = false } = {}) {
    const g = tokenGuardCfg();
    // 额度是独立的（设置页「Token 额度」），不随「Token 防爆破」总开关一起关掉。
    const usage = bridgeDailyUsage();
    const limits = bridgeBudgetLimits();
    const budget = evaluateBudget(usage, limits, { scopes: ['qq', 'total'] });
    if (budget.blocked) {
      return {
        error: blockMessage(budget.hits, 'Token 额度'),
        retryAfterMs: 0,
        reason: 'budget',
        hits: budget.hits,
        usage,
      };
    }
    if (g.enabled === false) return null;
    const r = evaluateWakeBudget({ key, wakeTimes: st?.wakeTimes, now: Date.now(), guard: g, cost: null, direct });
    return r.blocked ? { error: r.error, retryAfterMs: r.retryAfterMs || 0, reason: r.reason } : null;
  }

  function tokenGuardSendBlock(key, st, count = 1) {
    const g = tokenGuardCfg();
    if (g.enabled === false) return null;
    const r = evaluateOutbound({ used: Number(st?.tokenTurnSent) || 0, count, guard: g });
    if (r.blocked) return { error: r.error, reason: 'outbound' };
    // 先占额度：即使后续网络失败也不放开，防止失败重试刷 token。
    st.tokenTurnSent = r.next;
    return null;
  }

  function resetTokenTurn(st) {
    if (st && typeof st === 'object') st.tokenTurnSent = 0;
  }

  // 小群恢复原来的积极 direct 语义（question 也算）；大群改用严格策略（见 wake-policy.js）。
  function isSmallGroupDirectWake(reason) {
    const base = String(reason ?? '').split(':')[0];
    return ['atMention', 'nameMention', 'question', 'poke', 'admin', 'bootstrap'].includes(base);
  }

  function isDirectFishGuardWake(reason) {
    return isSmallGroupDirectWake(reason);
  }

  function formatParticipationV2(st) {
    if (!st) return '';
    const now = Date.now();
    const hour = 60 * 60 * 1000;
    const fiveMin = 5 * 60 * 1000;
    const recent = Array.isArray(st.recentMessages) ? st.recentMessages : [];
    const aiCount = recent.filter((m) => m && m.isSelf && now - (Number(m.time) || 0) < hour).length;
    const otherCount = recent.filter((m) => m && !m.isSelf && now - (Number(m.time) || 0) < hour).length;
    if (!aiCount && !otherCount) return '';
    const fiveMinOthers = recent.filter((m) => m && !m.isSelf && now - (Number(m.time) || 0) < fiveMin);
    const activeSenders = new Set(fiveMinOthers.map((m) => m && (m.sender || m.user_id || '?'))).size;
    const directUnread = Array.isArray(st.unread) ? st.unread.filter((m) => m && isDirectedAtAi(String(m.plain || m.text || ''))).length : 0;
    const lastAiGap = now - (Number(st.lastAiReplyAt) || 0);
    const recentAi2m = recent.filter((m) => m && m.isSelf && now - (Number(m.time) || 0) < 2 * 60 * 1000).length;
    let hint = '';
    if (directUnread > 0) {
      hint = '有人直接找你，优先回应；其余热闹可以挑着参与。';
    } else if (recentAi2m >= 2) {
      hint = '你刚刚已经连回过好几次了，这轮可以少说，但别直接消失；有值得接的仍要自然接一句。';
    } else if (lastAiGap < 120000) {
      hint = '你刚说过话，先听一会儿；有能接住的话再自然接，不用硬等点名。';
    } else if (aiCount >= 5) {
      hint = '你最近发言偏多，这轮可以少说，但遇到真正想说的仍主动说。';
    } else if (fiveMinOthers.length >= 10 || (fiveMinOthers.length >= 6 && activeSenders >= 3)) {
      hint = `群聊正热（近5分钟${fiveMinOthers.length}条${activeSenders ? `/${activeSenders}人` : ''}在聊），不用逐条关注；挑最值得接的一句主动参与，插不上再潜水。`;
    } else if (otherCount >= 10 && aiCount === 0) {
      hint = '群聊很热闹但没叫你，可以插一句有趣的，或只看不说。';
    } else if (otherCount < 3 && aiCount > 0) {
      hint = '群聊有点冷，不要一个人撑场；但有想法时仍可主动抛一句。';
    } else if (aiCount <= 1 && otherCount >= 10) {
      hint = '这轮可以简短接一句，别潜水；挑一个点参与。';
    }
    const burstText = fiveMinOthers.length ? `；近5分钟群聊 ${fiveMinOthers.length} 条${activeSenders ? `/${activeSenders}人` : ''}` : '';
    return `【参与度参考】你最近 1 小时发言 ${aiCount} 次，群友发言 ${otherCount} 条${burstText}。${hint}`;
  }

  function suggestQuietMsV2(st) {
    const defaultMs = Number(cfg.socialV2?.wait?.defaultQuietMs) || 8000;
    if (!st) return defaultMs;
    const recent = Array.isArray(st.recentMessages) ? st.recentMessages : [];
    const last = [...recent].reverse().find((m) => m && !m.isSelf);
    if (!last) return defaultMs;
    const text = String(last.tail || last.plain || last.text || '').trim();
    if (looksLikeUnfinished(text)) return 12000;
    const burst = recent.filter((m) => m && !m.isSelf && Date.now() - Number(m.time || 0) < 15000).length;
    if (burst >= 3) return 12000;
    return defaultMs;
  }

  function formatMemoryV2(st) {
    if (!st) return '';
    const lines = [];
    const topics = Array.isArray(st.activeTopics) ? st.activeTopics.filter((t) => t && t.text) : [];
    if (topics.length) {
      lines.push('【进行中的话题】');
      for (const t of topics.slice(-10)) {
        const ago = t.lastMentionAt ? Math.round((Date.now() - t.lastMentionAt) / 60000) : 0;
        const stale = t.lastMentionAt && Date.now() - Number(t.lastMentionAt) > 2 * 60 * 60 * 1000 ? '（已搁置）' : '';
        lines.push(`- ${t.text}${stale}（${ago > 0 ? ago + '分钟前' : '刚刚'}）${t.pendingQuestion ? `；待追问：${t.pendingQuestion}` : ''}`);
      }
    }
    const thoughts = Array.isArray(st.pendingThoughts) ? st.pendingThoughts.filter((t) => t && t.text && (!t.expiresAt || Date.now() < t.expiresAt)) : [];
    if (thoughts.length) {
      lines.push('【你想说但还没说的】');
      for (const t of thoughts.slice(-10)) {
        lines.push(`- ${t.text}${t.motivation ? `（${t.motivation}）` : ''}`);
      }
    }
    const impressions = st.memberImpressions && typeof st.memberImpressions === 'object' ? st.memberImpressions : {};
    const names = Object.keys(impressions);
    if (names.length) {
      lines.push('【对群友的印象】');
      for (const name of names.slice(-10)) {
        const im = impressions[name] || {};
        const traits = Array.isArray(im.traits) ? im.traits : [];
        lines.push(`- ${name}：${traits.length ? traits.join('、') : '暂无记录'}（互动 ${Number(im.interactionCount) || 0} 次）`);
      }
    }
    return lines.join('\n');
  }

  // ── 对话收尾判断（conversation closure）─────────────────────────────────
  // 收尾视图域（阶段 3-7）：判定在 src/conversation-closure.js，读侧与重开记账在 src/bridge/closure-view.js。
  const closureView = createClosureView({
    getCfg: () => cfg,
    getSocialV2State,
    normalizeClosureConfig,
    assessConversationClosure,
    closurePromptBlock,
    classifyMessage,
    reopenClosure,
  });
  const { closureConfigV2, assessClosureV2, closurePromptLineV2, noteClosureReopenV2 } = closureView;

  // 判断本身是纯函数；这里只负责取当前会话状态、落记录、算冷却。
  // 关键边界：close 不是潜水 —— 不改变 wakeConfig，也不走 preSleepWaitBlockedV2。



  /**
   * 自然收尾：不发消息，记下「收在哪 / 下次怎么接」，保持唤醒配置。
   * 与 qq_mark_read 的区别：mark_read 只是划走消息；close 留下结束点，
   * 下次唤醒会看到「上次这段怎么收的」，避免每次都重新开场。
   */
  function closeConversationV2(key, body = {}) {
    const canonical = canonicalV2Key(key);
    if (!canonical) {
      const error = new Error(`无效的会话 key：${String(key ?? '')}`);
      error.statusCode = 400;
      throw error;
    }
    key = canonical;
    const config = closureConfigV2();
    if (!config.enabled) {
      const error = new Error('对话收尾判断已关闭');
      error.statusCode = 403;
      throw error;
    }
    const st = getSocialV2State(key);
    // 收尾前先问行动规划器：刚发失败的话不该再收尾（否则用户永远看不到那句话）。
    const plan = planClose({ st, sendFailed: lastSendFailed.get(key) === true });
    if (plan.blocked) {
      if (plan.code === 'CLOSE_AFTER_SEND_FAILED') {
        const error = new Error(plan.error);
        error.statusCode = 409;
        error.code = plan.code;
        error.hint = plan.hint;
        throw error;
      }
      return { ok: true, key, ...plan };
    }
    // 观察窗口：刚说完话的 lingerMs 内不收尾，先让她看一会儿有没有人接话。
    const lingerUntil = Number(st.lingerUntil) || 0;
    if (lingerUntil > Date.now()) {
      const leftSec = Math.max(1, Math.round((lingerUntil - Date.now()) / 1000));
      const lingerError = new Error(`先别急着收尾：你刚说完话，还有约 ${leftSec} 秒观察窗口（到 ${new Date(lingerUntil).toLocaleTimeString()}）。用 qq_wait_for_messages 再看一会儿，有人接话就继续聊，确实没人说话再收尾。`);
      lingerError.statusCode = 409;
      lingerError.code = 'LINGER_ACTIVE';
      throw lingerError;
    }
    const assessment = assessClosureV2(key, st);
    const gate = closeGate(assessment, config);
    if (gate.blocked) {
      const error = new Error(gate.error);
      error.statusCode = 409;
      error.code = gate.reason;
      error.assessment = {
        verdict: assessment.verdict, score: assessment.score,
        reasons: assessment.reasons, signals: assessment.signals,
      };
      throw error;
    }
    // throughSeq 不传时，只确认「已经展示给模型」的安全水位；
    // 绝不因为收尾就把没看过的消息一起标成已读。
    const throughSeq = Object.prototype.hasOwnProperty.call(body, 'throughSeq') && body.throughSeq !== null
      ? requestedReadThroughSeqV2(st, body, true)
      : readThroughSeqV2(st);
    const markedCount = acknowledgeMessagesV2(st, throughSeq);
    // 收尾摘要会进下一次唤醒提示，必须先脱敏已知令牌；路径/凭据由出站审计兜底，
    // 但内部状态不该原样带着令牌。
    const safeBody = {
      ...body,
      summary: redactKnownTokensOnly(String(body.summary ?? '')),
      nextOpening: redactKnownTokensOnly(String(body.nextOpening ?? '')),
    };
    const record = makeClosureRecord({
      key,
      kind: key.startsWith('private:') ? 'private' : 'group',
      assessment,
      body: safeBody,
      now: Date.now(),
      config,
    });
    st.closure = record;
    st.lastActionAt = Date.now();
    st.wakeConfig.noActionCount = 0;
    ensureWakeableV2(st, { key });
    // 复用「本轮已收尾」标记：回合结束检查看到它就不会再发「你还没设置唤醒」的提醒。
    markReadCalledKeys.add(key);
    // 刚收尾就别再安排 30 秒后的「回复检查」——那等于自己把自己叫醒。
    cancelReplyCheckV2(key);
    saveSocialV2State();
    const summaryText = record.summary ? `：${record.summary}` : '';
    log(`[收尾] ${key} 自然结束（${record.reason}）${summaryText}；冷却至 ${new Date(record.cooldownUntil).toLocaleString()}`);
    appendActivity(`${key} [收尾] ${record.summary ? record.summary.slice(0, 60) : '对话自然结束'}`);
    return {
      ok: true,
      key,
      closedAt: record.at,
      cooldownUntil: record.cooldownUntil,
      markedCount,
      unreadCount: st.unread.length,
      wakeKept: true,
      wakeGuaranteed: computeWakeSafetyV2(st.wakeConfig).guaranteed,
      summary: record.summary,
      nextOpening: record.nextOpening,
      note: '已自然收尾：没有发消息，唤醒配置保持不变；对方再找你/开新话题仍会醒。',
    };
  }

  /**
   * 对方又开口时，把「上次收尾」标成已重开（记录保留，供提示词用）。
   * 私聊：对方一说话就算重新开始。
   * 群聊：只有直接叫到/引用/提问/道别才重开，普通闲聊不打断冷却 ——
   *       否则「收尾冷却」等于没设，还是会每句都醒。
   */

  function appendMemoryV2(st, category, content, extra = {}) {
    if (!st) return;
    const text = redactKnownTokensOnly(String(content ?? '')).trim();
    const cat = String(category || '').trim();
    // 轻量清理：过期想法移除；超过 24h 未提起的话题移除（避免无限膨胀）。
    if (Array.isArray(st.pendingThoughts)) {
      st.pendingThoughts = st.pendingThoughts.filter((t) => t && (!t.expiresAt || Date.now() < Number(t.expiresAt)));
    }
    if (Array.isArray(st.activeTopics)) {
      st.activeTopics = st.activeTopics.filter((t) => t && (!t.lastMentionAt || Date.now() - Number(t.lastMentionAt) < 24 * 60 * 60 * 1000));
    }
    if (cat === 'activeTopic' && text) {
      if (!Array.isArray(st.activeTopics)) st.activeTopics = [];
      const existing = st.activeTopics.find((t) => t && String(t.text || '') === text);
      if (existing) {
        existing.lastMentionAt = Date.now();
        if (Array.isArray(extra.participants)) {
          const set = new Set([...(existing.participants || []), ...extra.participants.map((p) => redactKnownTokensOnly(String(p)))]);
          existing.participants = [...set].slice(0, 10);
        }
        if (extra.pendingQuestion) existing.pendingQuestion = truncateText(redactKnownTokensOnly(String(extra.pendingQuestion)), 200);
      } else {
        st.activeTopics.push({
          text: truncateText(text, 200),
          lastMentionAt: Date.now(),
          participants: Array.isArray(extra.participants) ? extra.participants.map((p) => redactKnownTokensOnly(String(p))).slice(0, 10) : [],
          pendingQuestion: redactKnownTokensOnly(String(extra.pendingQuestion || '')).slice(0, 200)
        });
      }
      if (st.activeTopics.length > 20) st.activeTopics.splice(0, st.activeTopics.length - 20);
    } else if (cat === 'pendingThought' && text) {
      if (!Array.isArray(st.pendingThoughts)) st.pendingThoughts = [];
      const existing = st.pendingThoughts.find((t) => t && String(t.text || '') === text);
      if (existing) {
        existing.createdAt = Date.now();
        existing.expiresAt = Date.now() + (Number(extra.expiresAtMs) || 2 * 60 * 60 * 1000);
        if (extra.motivation) existing.motivation = redactKnownTokensOnly(String(extra.motivation)).slice(0, 50);
      } else {
        st.pendingThoughts.push({
          text: text.slice(0, 200),
          createdAt: Date.now(),
          expiresAt: Date.now() + (Number(extra.expiresAtMs) || 2 * 60 * 60 * 1000),
          motivation: redactKnownTokensOnly(String(extra.motivation || 'curiosity')).slice(0, 50)
        });
      }
      if (st.pendingThoughts.length > 20) st.pendingThoughts.splice(0, st.pendingThoughts.length - 20);
    } else if (cat === 'memberImpression') {
      const target = String(extra.target || '').trim();
      if (!target || ['__proto__', 'constructor', 'prototype'].includes(target)) return;
      if (!st.memberImpressions || typeof st.memberImpressions !== 'object') st.memberImpressions = {};
      const old = st.memberImpressions[target] || {};
      const traits = Array.isArray(old.traits) ? old.traits.slice(0, 10) : [];
      if (text && !traits.includes(text.slice(0, 50))) traits.push(text.slice(0, 50));
      st.memberImpressions[target] = {
        traits,
        interactionCount: (Number(old.interactionCount) || 0) + 1,
        lastSeenAt: Date.now()
      };
      const impressionEntries = Object.entries(st.memberImpressions);
      if (impressionEntries.length > 50) {
        impressionEntries.sort((a, b) => (Number(a[1]?.lastSeenAt) || 0) - (Number(b[1]?.lastSeenAt) || 0));
        for (let i = 0; i < impressionEntries.length - 50; i++) {
          delete st.memberImpressions[impressionEntries[i][0]];
        }
      }
    }
    saveSocialV2State();
  }

  loadSocialV2State();
  // 操作者预写的会话初始提示词（与控制台入口同样在 main() 里；损坏时只读降级，不阻塞启动）。
  loadInitialPrompts();

  function isSocialEnabled() {
    return currentMode === 'reserved' && cfg.social?.enabled !== false;
  }

  function socialState(key) {
    if (!social.states.has(key)) {
      social.states.set(key, { phase: 'idle', lastCheckAt: 0, nextCheckAt: 0, lastActiveMessageAt: 0, activeEnteredAt: 0, activeDeadlineAt: 0, activeExitAt: 0, lastAiReplyAt: 0, lastFollowUpAt: 0, probeDeadline: 0, proactiveNextCheckAt: 0 });
    }
    return social.states.get(key);
  }

  // 启动阶段的"明确与 AI 有关"：@ / 提到名字 / 必回关键词 / 管理员私聊
  function isDirectAddress(textContent, event, kind) {
    if (kind !== 'group') return true;
    const lower = String(textContent ?? '').toLowerCase();
    const selfId = String(event?.self_id ?? '');
    if (selfId && lower.includes('@' + selfId)) return true;
    if (selfNickname && (lower.includes('@' + selfNickname) || lower.includes(selfNickname))) return true;
    for (const kw of (cfg.social?.mustReplyKeywords ?? [])) {
      if (lower.includes(String(kw).toLowerCase())) return true;
    }
    if (isDirectedAtAi(textContent)) return true;
    return false;
  }

  // 是否"直接针对 AI"的提问/挑战：提到 AI 相关词且带疑问/比较，或对"你"开火，或追问催促
  function isDirectedAtAi(textContent) {
    const lower = String(textContent ?? '').toLowerCase();
    const aiMention = /deepseek|claude|chatgpt|gpt|肥鱼|小鲸鱼|鲸鱼|d指导|d老师|d师傅|深度求索|\bds\b|ai|人工智障|机器人|模型/.test(lower);
    const challenge = /强|弱|行不行|能不能|会不会|是不是|一半|水平|垃圾|废物|白嫖|菜|不如|厉害|赢|输|比.*强|比.*弱/.test(lower);
    const question = /[?？吗呢吧]|怎么|为什么|哪|谁/.test(lower);
    if (aiMention && (question || challenge)) return true;
    // "你/您" + 疑问/比较/挑战（放宽，避免漏掉"你有claude一半强吗"这类直接问）
    if (/(你|您).{0,10}(吗|呢|？|\?|怎么|是不是|能不能|行不行|有没有|有|没有|比|不如|强|弱|一半|厉害|垃圾|菜|赢|输)/.test(lower)) return true;
    if (/^(你|您)(是不是|行不行|能不能|会不会|觉得|有|没有)/.test(lower)) return true;
    // "你是...还是... / 你是...吗 / 你是...？"（如：你是人类还是ai、你是真人吗）
    if (/(你|您)是[^？?。！!]{0,14}(还是|或者|吗|么|？|\?)/.test(lower)) return true;
    // 追问/催促：AI 没回时的真人式催促
    if (/怎么不说话|人呢|回我|说话啊|理我|别装死|在不在|装死|说话/.test(lower)) return true;
    return false;
  }

  // 活跃期批量检测用的"必须回"判断：不依赖 event，只认昵称/关键词/直接针对 AI 的提问
  function isMustReplyText(textContent) {
    const lower = String(textContent ?? '').toLowerCase();
    if (selfNickname && (lower.includes('@' + selfNickname) || lower.includes(selfNickname))) return true;
    for (const kw of (cfg.social?.mustReplyKeywords ?? [])) {
      if (lower.includes(String(kw).toLowerCase())) return true;
    }
    if (isDirectedAtAi(textContent)) return true;
    return false;
  }

  function appendRecentMessage(key, sender, textContent, plainText, quoteTargetIsSelf = false, isOwner = false, media = [], messageRef = '') {
    if (!social.recentMessages.has(key)) social.recentMessages.set(key, []);
    const arr = social.recentMessages.get(key);
    arr.push({
      sender,
      text: truncateText(String(textContent), 200),
      plain: truncateText(String(plainText ?? textContent), 200),
      quoteTargetIsSelf: !!quoteTargetIsSelf,
      isOwner: !!isOwner,
      media: Array.isArray(media) ? media : [],
      messageId: messageRef ? String(messageRef) : '',
      hasMedia: Array.isArray(media) && media.length > 0,
      time: Date.now()
    });
    const cap = Math.max(50, Number(cfg.social?.contextWindow ?? 15) * 2);
    while (arr.length > cap) arr.shift();
  }

  function appendSummary(key, sender, textContent, plainText, isOwner = false, media = [], messageRef = '') {
    if (!social.pendingSummaries.has(key)) {
      social.pendingSummaries.set(key, { items: [], since: Date.now() });
    }
    const entry = social.pendingSummaries.get(key);
    entry.items.push({ sender, text: truncateText(String(textContent), 200), plain: truncateText(String(plainText ?? textContent), 200), isOwner: !!isOwner, media: Array.isArray(media) ? media : [], messageId: messageRef ? String(messageRef) : '', hasMedia: Array.isArray(media) && media.length > 0, time: Date.now() });
    if (entry.items.length > 60) entry.items.shift();
  }

  function buildContextBlock(key) {
    const ctx = (social.recentMessages.get(key) ?? []).slice(-Number(cfg.social?.contextWindow ?? 15));
    return ctx.map((m) => `${m.isOwner ? ownerMessageTag() : ''}${m.sender}：${m.text}${mediaHintFor(key, m.messageId, m.media)}`).join('\n') || '（无）';
  }

  // 触发进入活跃（启动阶段 → 活跃阶段）
  function enterActive(key) {
    const now = Date.now();
    const st = socialState(key);
    st.phase = 'active';
    st.lastCheckAt = now;
    st.nextCheckAt = now + randInt(Number(cfg.social?.activeCheckMinMs ?? 20000), Number(cfg.social?.activeCheckMaxMs ?? 40000));
    st.lastActiveMessageAt = now;
    st.activeEnteredAt = now;
    st.probeDeadline = 0;
    // 从进入活跃那一刻起，随机一个“最长活跃持续时间”；到点后主动收尾退场（当前仅群聊启用）
    if (key.startsWith('group:') && cfg.social?.activeDurationEnabled !== false) {
      st.activeDeadlineAt = now + randInt(
        Number(cfg.social?.activeDurationMinMs ?? 15 * 60 * 1000),
        Number(cfg.social?.activeDurationMaxMs ?? 30 * 60 * 1000)
      );
    } else {
      st.activeDeadlineAt = 0;
    }
    st.activeExitAt = 0;
  }

  function cancelSocialTimers(key) {
    const timers = social.pendingTimers.get(key);
    if (!timers) return;
    for (const t of timers) clearTimeout(t);
    social.pendingTimers.delete(key);
  }

  function cancelAllSocialTimers() {
    for (const timers of social.pendingTimers.values()) {
      for (const t of timers) clearTimeout(t);
    }
    social.pendingTimers.clear();
  }

  // 离开仿真模式时清理全部社交运行时状态，避免旧定时器/状态残留。
  function cleanupSocialForModeChange() {
    cancelAllSocialTimers();
    social.states.clear();
    social.recentMessages.clear();
    messageMediaStore.clear();
    social.pendingSummaries.clear();
    social.silentContext.clear();
    social.silentTurns.clear();
    drainAllPromptQueues('模式切换，已取消排队中的投递');
  }

  function leaveActive(key) {
    cancelSocialTimers(key);
    social.states.delete(key);
    social.silentContext.delete(key);
  }

  // 活跃阶段：只贴"没给过 AI 的新消息"（上下文在会话历史里，不重复贴，不贴人格）
  // allowSilent=false 表示这条必须回（被 @/点名/私聊等），不提供 [SILENT] 出口。
  function buildBatchPrompt(key, newMsgs, allowSilent = true) {
    const lines = newMsgs.map((m) => `${m.isOwner ? ownerMessageTag() : ''}${m.sender}：${m.text}${mediaHintFor(key, m.messageId, m.media)}`).join('\n');
    const directionHint = lines.includes('[引用') ? `${DIRECTION_HINT}\n` : '';
    if (!allowSilent) {
      return `【新消息】\n${lines}\n\n${directionHint}请回复消息。\n${SPACE_SPLIT_HINT}`;
    }
    return `【新消息】\n${lines}\n\n${directionHint}请根据情况决定是否回复。如果不需要回应、想潜水/不接话，请只输出 ${SILENT_MARKER}；否则正常回复。\n${SPACE_SPLIT_HINT}`;
  }

  // 冷场试探：让 AI 基于会话自然说一句（只给状态背景，不注入"试探"意图）
  function buildProbePrompt(key) {
    return `【群聊上下文】\n${buildContextBlock(key)}\n\n群里安静了一会儿，你可以说点什么。如果不想说，请只输出 ${SILENT_MARKER}。\n${SPACE_SPLIT_HINT}`;
  }

  // 活跃超时退场：让 AI 自然地说一句收尾/潜水话，说完后安静下来。
  // 只给“该收尾了”的暗示，不暴露桥接的计时机制。
  function buildActiveExitPrompt(key, roleHint) {
    let p = '';
    if (roleHint) p += roleHint + '\n\n';
    p += `【群聊上下文】\n${buildContextBlock(key)}\n\n你已经参与群聊有一阵子了，现在该自然地收尾/潜水了。请说一句简短的退场话（例如“我先潜水了”“你们聊，我摸鱼去了”），说完后就安静下来，不再继续接话。`;
    return p;
  }

  // 活跃超时判定：到达进入活跃时随机出的最长时间后，安排一次“收尾退场”投递，
  // 并把状态切到 exiting（退场中），等待 AI 的退场发言完成后再回到观望。
  function triggerActiveDurationExit(key, st, now) {
    if (!st || st.phase !== 'active') return false;
    if (!key.startsWith('group:')) return false; // 仅群聊启用，私聊不自动退场
    if (cfg.social?.activeDurationEnabled === false) return false;
    const deadline = st.activeDeadlineAt || 0;
    if (!deadline || now < deadline) return false;
    if (st.phase === 'exiting') return true;
    st.phase = 'exiting';
    st.activeExitAt = now;
    // 先取消尚未触发的旧回复/补刀定时器，避免退场期间再冒出旧发言
    cancelSocialTimers(key);
    const roleHint = currentRoleHint(key);
    const promptText = buildActiveExitPrompt(key, roleHint);
    scheduleSocialReply(
      key, promptText,
      Number(cfg.social?.activeReplyDelayMinMs ?? 2000),
      Number(cfg.social?.activeReplyDelayMaxMs ?? 8000),
      '活跃超时退场',
      true
    );
    log(`社交模式：${key} 活跃超过时长上限，提示 AI 收尾退场`);
    return true;
  }

  // 二期：观望阶段主动开话题（第三种触发）
  // 2026-11-22 用户要求：全局安静后由她自己挑一个会话冒泡，不随机点名。
  // 把候选会话的 key+令牌一并给出，她选了谁就用谁的 key/令牌发。
  function proactiveCandidates(excludeKey, limit = 6) {
    const rows = [];
    for (const [k, st] of socialV2.conversations) {
      if (!st || !st.agentToken) continue;
      if (!isSessionAllowedInCurrentMode(k)) continue;
      rows.push({ key: k, label: conversationLabelV2(k), token: st.agentToken, lastIncomingAt: Number(st.lastIncomingAt) || 0 });
    }
    rows.sort((a, b) => b.lastIncomingAt - a.lastIncomingAt);
    const picked = rows.filter((r) => r.key !== excludeKey).slice(0, Math.max(0, limit - 1));
    const self = rows.find((r) => r.key === excludeKey);
    if (self) picked.unshift(self);
    return picked;
  }

  function buildProactivePrompt(key, roleHint) {
    let p = '';
    if (roleHint) p += roleHint + '\n\n';
    const cands = proactiveCandidates(key, 6);
    let candBlock = '';
    if (cands.length) {
      candBlock = '\n\n【可以冒泡的会话】（key 与令牌必须成对使用，只能发到其中一个）\n'
        + cands.map((c, i) => (i + 1) + '. ' + c.label + '  key=' + c.key + '  token=' + c.token).join('\n')
        + '\n\n挑一个你觉得最合适的——谁最近刚聊过、谁那边还有没说完的事、谁最可能接你的话；用 qq_send_message 或 qq_send_burst 带上对应的 key 和 token 发过去。只发一个会话，别群发，也别把私聊内容搬进群里。';
    }
    const g = globalIdleInfo();
    const mins = Math.max(1, Math.round(g.idle / 60000));
    p += '【' + (g.label || '当前会话') + '】\n' + buildContextBlock(key)
      + '\n\n最近所有群和私聊都已经 ' + mins + ' 分钟没人说话了，你可以主动冒一次泡开个话题。优先结合你的人格/角色设定的兴趣，其次结合大家在聊的东西，挑一个合适的话题；可以联网搜点新鲜的。'
      + candBlock
      + '\n\n如果你觉得现在不该开口，就只输出 ' + SILENT_MARKER + '。\n' + SPACE_SPLIT_HINT;
    return p;
  }

  // ── 目的机制：主动找主人 ──────────────────────────────────────────────────
  // 用户 2026-10-24 要求：定期、稳定地从近期 QQ + B站 记忆里提炼「目的」，
  // 像人一样「想弄明白 / 想做点什么」，再据此私聊主人 —— 分享所想（🧀）或提出索取。
  //
  // 稳定性的四个来源（都踩过类似坑）：
  //   ① 状态落盘：排程 / 今日次数 / 惦记的事 / 最近说过什么，重启不重发；
  //   ② 60 秒 tick：系统时钟跳变、停机久了都能自己纠正，不押一次性长定时器；
  //   ③ 回合回执：只有真的发出消息才记 sent；投递失败 / 回合报错按 retryMs 重试；
  //   ④ 硬闸门：安静时段、每日上限、主人正在聊天、token 额度、好友关系，任一不过都不发。
  function purposeOwnerId() {
    return String(cfg.purpose?.ownerUin || cfg.ownerQQ || '').replace(/[^\d]/g, '').slice(0, 12);
  }

  function purposeConversations() {
    const list = [];
    for (const [key, st] of socialV2.conversations) {
      if (!st) continue;
      list.push({
        key,
        recentMessages: st.recentMessages,
        unread: st.unread,
        activeTopics: st.activeTopics,
        pendingThoughts: st.pendingThoughts,
        lastIncomingAt: st.lastIncomingAt,
      });
    }
    return list;
  }

  function readPurposeBiliEntries() {
    try {
      const raw = readJsonSafe(biliMemory.paths.index, null);
      return Array.isArray(raw?.entries) ? raw.entries : [];
    } catch { return []; }
  }

  function readPurposeMemoryRecords() {
    try {
      const raw = readJsonSafe(MEMORY_CARD_PATHS.json, null);
      return Array.isArray(raw?.records) ? raw.records : [];
    } catch { return []; }
  }

  function gatherPurposeMaterials(now = Date.now()) {
    return collectMaterials({
      now,
      config: cfg.purpose,
      ownerUin: purposeOwnerId(),
      roleName: String(readRoleState().role || ''),
      conversations: purposeConversations(),
      biliEntries: readPurposeBiliEntries(),
      memoryRecords: readPurposeMemoryRecords(),
    });
  }

  function purposePersonaText() {
    const file = activePersonaFile();
    if (file) {
      try {
        const text = fs.readFileSync(file, 'utf8').trim();
        if (text) return text;
      } catch {}
    }
    // 没有角色包时回退旧布局的人格卡读取（roleRawContent 是桥接已有的缓存实现）。
    try { return String(roleRawContent() ?? '').trim(); } catch { return ''; }
  }

  function purposeContextBlocks(key) {
    const roleState = readRoleState();
    const roleLine = personaWakeBlockV2(key);
    const identityLine = selfIdentityTextV2();
    const adminText = adminPromptLine(true);
    const personaText = purposePersonaText();
    const biliBrief = cfg.biliBridge?.enabled !== false && cfg.biliBridge?.memory?.enabled !== false
      ? biliMemory.briefBlock()
      : '';
    const memoryCardText = memoryCardPromptBlock();
    return [
      roleLine,
      // 人格卡是动机的先验：她是什么样的人，决定她更容易被什么打动。
      personaText ? `【人格卡（你是这样的人）】\n${personaText.slice(0, 2200)}` : '',
      identityLine,
      adminText,
      memoryCardText ? `【记忆卡】\n${memoryCardText.slice(0, 2400)}` : '',
      biliBrief ? `【B站记忆】\n${biliBrief.slice(0, 1800)}` : '',
    ].filter(Boolean);
  }

  function purposeLogWait(reason, nextFireAt) {
    const now = Date.now();
    const throttle = reason === 'quiet' ? 6 * 60 * 60 * 1000 : 10 * 60 * 1000;
    const same = reason === purposeLastLog.reason && Math.abs((nextFireAt || 0) - purposeLastLog.nextFireAt) < 60_000;
    if (same && now - purposeLastLog.at < throttle) return;
    purposeLastLog = { at: now, reason, nextFireAt: nextFireAt || 0 };
    if (reason === 'quiet') {
      log(`[目的] 安静时段，等到 ${new Date(nextFireAt).toLocaleString()} 之后再看`);
      return;
    }
    // 「等下一枪 / 等主人闲下来」是常态，不每分钟刷日志；只有真的被挡住才说。
    if (reason === 'waiting' || reason === 'owner-active' || reason === 'disabled') return;
    const nextText = nextFireAt ? `，下次 ${new Date(nextFireAt).toLocaleString()}` : '';
    log(`[目的] 暂不出发：${reason}${nextText}`);
  }

  /**
   * 只读准备：素材 + 人格先验 + 驱动 + 目标假设。
   * 不投递、不写盘；`runPurposeOnce` 和启动时的 `warmPurposeState` 共用，避免两套逻辑漂移。
   */
  function preparePurposeContext(now, st) {
    const packet = gatherPurposeMaterials(now);
    const materials = packet.items;
    const pending = Array.isArray(purposeState.pending) ? purposeState.pending : [];
    // 人格卡是动机先验；有它/有记忆卡骨架时，即使今天没有新 QQ/B站 素材也能形成动机。
    const persona = analyzePersona(purposePersonaText());
    const hasSelfSource = Boolean(persona.hasText)
      || materials.some((m) => m.kind === 'memory' || m.kind === 'thought');
    // 驱动状态：主人多久没说话、最近总看到什么、人格底色，决定这次更想「陪 / 玩 / 装 / 分享」。
    // 只有「新出现的素材」才推高驱动；同一批旧素材每轮都在窗口里，不能反复加。
    const seenMaterialIds = new Set();
    for (const obs of Array.isArray(purposeState.observations) ? purposeState.observations : []) {
      for (const id of Array.isArray(obs?.seenIds) ? obs.seenIds : []) seenMaterialIds.add(String(id));
    }
    const freshMaterials = materials.filter((m) => !m.id || !seenMaterialIds.has(String(m.id)));
    const derived = deriveDrives({
      drives: purposeState.drives,
      drivesAt: purposeState.drivesAt,
      materials: freshMaterials,
      now,
      lastMasterAt: Number(st?.lastIncomingAt) || 0,
      personaBias: persona.bias,
    });
    const drives = derived.drives;
    // 目标假设：区分「群友想玩」「视频说好用」「主人想玩」「我自己想玩」，
    // 并带上置信度/风险；一次视频不会直接变成永久欲望。
    const formed = formGoalHypotheses({
      materials,
      goals: purposeState.goals,
      observations: purposeState.observations,
      drives,
      now,
      lastMasterAt: Number(st?.lastIncomingAt) || 0,
      config: cfg.purpose,
      roleName: String(readRoleState().role || ''),
      persona,
    });
    return { packet, materials, pending, persona, hasSelfSource, derived, drives, formed };
  }

  async function runPurposeOnce({ force = false, preview = false } = {}) {
    const owner = purposeOwnerId();
    if (!owner) return { ok: false, reason: 'no-owner', error: '未配置管理员 QQ（ownerQQ）' };
    if (cfg.purpose?.enabled === false && !preview && !force) return { ok: false, reason: 'disabled' };
    if (currentMode !== 'reserved2') return { ok: false, reason: 'mode', error: '目的机制只在 reserved2 模式运行' };
    if (!allowed('private', Number(owner), cfg)) {
      return { ok: false, reason: 'owner-not-allowed', error: `管理员 ${owner} 不在 allow.private 白名单` };
    }
    // 载体可能刚从桌宠切回 QQ（或桌宠离线回落）：先对齐桌宠写过的状态文件，
    // 否则会用启动时的旧状态覆盖「今日次数 / 下次时间 / 惦记的事」。
    if (!preview && !purposeRun) reloadPurposeStateIfChanged();
    // 专注模式：自动轮次直接不出声；force（用户手动试一次）仍放行。
    if (!preview && !force && petFocusEnabled()) {
      logPetFocusSkip();
      return { ok: false, reason: 'focus', error: '专注模式开着：暂停自动主动搭话' };
    }
    const key = `private:${owner}`;
    const now = Date.now();
    // 预览是只读的：没有会话状态时不要顺手创建（创建会挂主动检查/睡眠定时器）。
    let st = socialV2.conversations.get(key);
    if (!st) {
      st = preview
        ? { agentToken: '', lastIncomingAt: 0, lastAiReplyAt: 0, wakeTimes: [] }
        : getSocialV2State(key);
    }
    const idleMs = now - Math.max(Number(st.lastIncomingAt) || 0, Number(st.lastAiReplyAt) || 0);
    const busy = isConversationBusyV2(key, st);

    if (!preview) {
      const decision = force
        ? { action: 'run', reason: 'force', nextFireAt: now }
        : evaluatePurposeTick({
          now,
          config: cfg.purpose,
          state: purposeState,
          env: {
            enabled: cfg.purpose?.enabled !== false && cfg.socialV2?.enabled !== false,
            modeOk: true,
            dshReady,
            paused: socialV2.paused,
            ownerAllowed: true,
            busy,
            ownerIdleMs: idleMs,
            friendOk: true,
            budgetBlocked: false,
          },
        });
      if (decision.action !== 'run') {
        markPurposeSkip(purposeState, { now, reason: decision.reason, nextFireAt: decision.nextFireAt });
        savePurposeState();
        purposeLogWait(decision.reason, decision.nextFireAt);
        return { ok: false, reason: decision.reason, nextFireAt: decision.nextFireAt };
      }
      if (!dshReady) return { ok: false, reason: 'dsh' };
    }

    // Token 额度 / 私聊每日唤醒上限：主动找主人也算一次唤醒，不能绕过。
    if (!preview) {
      const budgetBlock = tokenGuardWakeBlock(key, st, { direct: false });
      if (budgetBlock) {
        markPurposeSkip(purposeState, { now, reason: `budget: ${budgetBlock.error}`, nextFireAt: now + 30 * 60 * 1000 });
        savePurposeState();
        log(`[目的] 暂不出发：${budgetBlock.error}`);
        return { ok: false, reason: 'budget', error: budgetBlock.error };
      }
    }

    // 不是好友时 QQ 会直接拒收（result=16）；别每分钟重试，也别把原因只留在日志。
    if (!preview) {
      const reach = await greetingFriendCheck(owner).catch(() => ({ checked: false, ok: true }));
      if (reach.checked && !reach.ok) {
        markPurposeSkip(purposeState, { now, reason: 'not-friend', nextFireAt: now + 6 * 60 * 60 * 1000 });
        savePurposeState();
        log(`[目的] 暂不出发：管理员 ${owner} 不在示例账号好友列表（QQ 会拒收私聊）`);
        return { ok: false, reason: 'not-friend', error: '目标不在好友列表' };
      }
    }

    const ctx = preparePurposeContext(now, st);
    const { packet, materials, pending, persona, hasSelfSource, derived, drives, formed } = ctx;
    if (!preview) {
      purposeState.drives = drives;
      purposeState.drivesAt = derived.drivesAt;
      purposeState.goals = formed.goals;
      purposeState.observations = formed.observations;
      purposeState.lastMaterialCount = materials.length;
      purposeState.lastCandidateCount = 0;
    }
    if (!preview && materials.length < cfg.purpose.minMaterials && pending.length === 0 && !hasSelfSource) {
      const next = planNextFire({
        now, config: cfg.purpose, lastRunAt: purposeState.lastRunAt, countToday: purposeState.countToday,
      });
      markPurposeSkip(purposeState, { now, reason: `no-material(${materials.length})`, nextFireAt: next });
      savePurposeState();
      log(`[目的] 素材太少（${materials.length} 条），这轮不硬找话；下次 ${new Date(next).toLocaleString()}`);
      return { ok: false, reason: 'no-material', materials: materials.length };
    }

    const seeds = minePurposeSeeds({
      materials,
      now,
      roleName: String(readRoleState().role || ''),
      config: cfg.purpose,
      drives,
      history: purposeState.history,
      lastMasterAt: Number(st.lastIncomingAt) || 0,
    });
    const selection = selectPurpose({
      seeds,
      goals: formed.goals,
      pending,
      history: purposeState.history,
      config: cfg.purpose,
      drives,
      now,
      lastMasterAt: Number(st.lastIncomingAt) || 0,
    });
    if (!preview) purposeState.lastCandidateCount = selection.candidates.length;
    if (!selection.purpose) {
      const next = planNextFire({
        now, config: cfg.purpose, lastRunAt: purposeState.lastRunAt, countToday: purposeState.countToday,
      });
      markPurposeSkip(purposeState, { now, reason: 'no-purpose', nextFireAt: next });
      savePurposeState();
      log('[目的] 这轮没有提炼出可执行的目的，先不打扰');
      return { ok: false, reason: 'no-purpose' };
    }

    const token = currentMode === 'reserved2' ? String(st.agentToken || '') : '';
    const prompt = buildPurposePrompt({
      now,
      config: cfg.purpose,
      mode: currentMode,
      ownerUin: owner,
      ownerName: String(adminIdentity()?.displayName || '').trim() || '主人',
      token,
      contextBlocks: purposeContextBlocks(key),
      materials,
      candidates: selection.candidates,
      selected: selection.purpose,
      pending,
      history: purposeState.history,
      stats: packet.stats,
      drives,
    });

    if (preview) {
      // 预览会进设置页/截图：会话令牌必须脱敏，不能跟着提示词一起露出来。
      const safePrompt = token ? prompt.split(token).join('********') : prompt;
      return {
        ok: true,
        preview: true,
        key,
        prompt: safePrompt,
        materials,
        selected: selection.purpose,
        candidates: selection.candidates,
        stats: packet.stats,
        goals: formed.goals,
        // 预览不写回 state，但要把「如果真跑会形成哪些目标」展示出来。
        state: summarizePurposeState({ ...purposeState, goals: formed.goals, observations: formed.observations }, { config: cfg.purpose, now }),
      };
    }

    const runId = `${now}-${Math.random().toString(36).slice(2, 8)}`;
    purposeRun = {
      runId,
      at: now,
      key,
      sessionId: '',
      planned: selection.purpose,
      sentTexts: [],
      timer: null,
    };
    markPurposeDelivered(purposeState, { now, planned: selection.purpose });
    purposeState.nextFireAt = 0; // 等回合回执再排下一枪
    savePurposeState();
    try {
      st.wakeTimes = Array.isArray(st.wakeTimes) ? st.wakeTimes : [];
      st.wakeTimes.push(now);
      if (st.wakeTimes.length > 200) st.wakeTimes = st.wakeTimes.slice(-200);
      st.lastWakeReason = 'purpose';
      saveSocialV2State();
      const result = await deliverPrompt(key, prompt);
      if (!result || result.ok !== true) throw new Error(result?.error || '投递被拒绝');
      purposeRun.sessionId = String(result.sessionId || '');
      if (!purposeRun.sessionId) {
        // 没有 sessionId 就没法可靠收回合回执；按投递失败处理，下一轮重试。
        throw new Error('投递成功但没有拿到 sessionId');
      }
      const run = purposeRun;
      run.timer = setTimeout(() => {
        if (!purposeRun || purposeRun.runId !== runId) return;
        const stuck = purposeRun;
        purposeRun = null;
        const outcome = stuck.sentTexts.length > 0 ? 'sent' : 'failed';
        applyPurposeOutcome(purposeState, {
          now: Date.now(), config: cfg.purpose, outcome, text: stuck.sentTexts[0] || '', planned: stuck.planned,
        });
        savePurposeState();
        log(`[目的] 回合 20 分钟没有回执，按 ${outcome} 收尾`);
      }, 20 * 60 * 1000);
      run.timer.unref?.();
      log(`[目的] 已投递（${selection.purpose.kind}）：${selection.purpose.text.slice(0, 60)} — 等回合回执`);
      return {
        ok: true,
        delivered: true,
        runId,
        key,
        selected: selection.purpose,
        state: summarizePurposeState(purposeState, { config: cfg.purpose, now }),
      };
    } catch (error) {
      purposeRun = null;
      // 投递都没成功 = 模型回合没跑，不应吃掉今天的次数。
      purposeState.countToday = Math.max(0, Number(purposeState.countToday || 0) - 1);
      applyPurposeOutcome(purposeState, {
        now: Date.now(),
        config: cfg.purpose,
        outcome: 'delivery-failed',
        text: '',
        planned: selection.purpose,
      });
      savePurposeState();
      log(`[目的] 投递失败：${error?.message ?? error}（${Math.round(cfg.purpose.retryMs / 60000)} 分钟后重试）`);
      return { ok: false, reason: 'delivery-failed', error: String(error?.message ?? error) };
    }
  }

  // 串行化：一次只允许一个目的回合在跑（60 秒 tick / 手动「试一次」/ 预览共用一把锁）。
  let purposeEvaluating = false;
  let purposeWarming = false;
  async function runPurpose(options = {}) {
    if (purposeEvaluating) return { ok: false, reason: 'busy' };
    purposeEvaluating = true;
    try {
      return await runPurposeOnce(options);
    } finally {
      purposeEvaluating = false;
    }
  }

  async function purposeTick() {
    if (purposeEvaluating || purposeRun || purposeWarming) return;
    // 载体切到桌宠后，桥接不再自动出发（手动「立即试一次」/ 桌宠离线回落仍可走 runPurpose）。
    // 桌宠已移除：载体只剩 QQ，这里不再拦自动出发
    // 桌宠专注模式：连 QQ 载体的自动主动搭话也一起停，避免用户开着专注还被私聊。
    if (petFocusEnabled()) { logPetFocusSkip(); return; }
    try {
      await runPurpose({});
    } catch (error) {
      log(`[目的] tick 异常：${error?.message ?? error}`);
    }
  }

  /**
   * 启动时先「想一遍」：读当前人格卡/记忆卡/QQ/B站，生成目标假设写进状态。
   * 不投递、不发 QQ；这样刚载入一个角色，设置页/状态接口马上能看到动机，
   * 而不是等 30 分钟后的第一枪。
   */
  async function warmPurposeState() {
    if (purposeWarming) return;
    if (currentMode !== 'reserved2') return;
    // 桌宠已移除：载体只剩 QQ，这里不再拦自动出发
    if (petFocusEnabled()) return;
    const owner = purposeOwnerId();
    if (!owner) return;
    purposeWarming = true;
    try {
      const key = `private:${owner}`;
      const st = socialV2.conversations.get(key) || { agentToken: '', lastIncomingAt: 0, lastAiReplyAt: 0, wakeTimes: [] };
      const now = Date.now();
      const ctx = preparePurposeContext(now, st);
      purposeState.drives = ctx.drives;
      purposeState.drivesAt = ctx.derived.drivesAt;
      purposeState.goals = ctx.formed.goals;
      purposeState.observations = ctx.formed.observations;
      purposeState.lastMaterialCount = ctx.materials.length;
      // 预热时也算一次候选（不投递），让设置页的「素材→观察→目标→候选」链路是完整的。
      const roleName = String(readRoleState().role || '');
      const seeds = minePurposeSeeds({
        materials: ctx.materials,
        now,
        roleName,
        config: cfg.purpose,
        drives: ctx.drives,
        history: purposeState.history,
        lastMasterAt: Number(st.lastIncomingAt) || 0,
      });
      const selection = selectPurpose({
        seeds,
        goals: ctx.formed.goals,
        pending: ctx.pending,
        history: purposeState.history,
        config: cfg.purpose,
        drives: ctx.drives,
        now,
        lastMasterAt: Number(st.lastIncomingAt) || 0,
      });
      purposeState.lastCandidateCount = selection.candidates.length;
      savePurposeState();
      log(`[目的] 已用当前人格卡/记忆卡生成 ${ctx.formed.goals.length} 个目标假设（未投递）`);
    } finally {
      purposeWarming = false;
    }
  }

  function startPurposeLoop() {
    if (purposeTimer) return;
    ensurePurposeSchedule(purposeState, { now: Date.now(), config: cfg.purpose });
    savePurposeState();
    purposeTimer = setInterval(() => { void purposeTick(); }, 60 * 1000);
    purposeTimer.unref?.();
    log(`[目的] 已启动：每 60 秒检查一次；下次 ${purposeState.nextFireAt ? new Date(purposeState.nextFireAt).toLocaleString() : '未排定'}`);
    // 先冷启动「想一遍」（不投递），再等 30 分钟后的第一枪。
    setTimeout(() => { void warmPurposeState().catch((error) => log(`[目的] 预热失败：${error?.message ?? error}`)); }, 1500).unref?.();
    // 启动时立刻看一次：停机期间错过的那一枪，只要不在安静时段 / 主人正在聊天就补上。
    setTimeout(() => { void purposeTick(); }, 8000).unref?.();
  }

  /** 她真的往主人私聊发了消息（所有发送端点最终都会记到这里）。 */
  function notePurposeOutbound(key, messages) {
    if (!purposeRun || purposeRun.key !== key) return;
    for (const message of Array.isArray(messages) ? messages : []) {
      const text = String(message ?? '').trim();
      if (text) purposeRun.sentTexts.push(text.slice(0, 200));
    }
  }

  /** 回合结束：解析内部备忘、记 sent/silent/failed，并排下一枪。 */
  function notePurposeTurnEnded(sessionId, ended, sendToolSucceeded) {
    if (!purposeRun || !sessionId || purposeRun.sessionId !== sessionId) return;
    const run = purposeRun;
    purposeRun = null;
    if (run.timer) clearTimeout(run.timer);
    const delivered = Boolean(sendToolSucceeded) || run.sentTexts.length > 0;
    const completed = ended?.reason?.kind === 'completed';
    const outcome = delivered ? 'sent' : (completed ? 'silent' : 'failed');
    const memo = parsePurposeMemo(ended?.text ?? '');
    applyPurposeOutcome(purposeState, {
      now: Date.now(),
      config: cfg.purpose,
      outcome,
      text: run.sentTexts[0] || '',
      memo,
      planned: run.planned,
    });
    savePurposeState();
    const tail = outcome === 'sent' ? `（${run.sentTexts[0]?.slice(0, 40) || '已发送'}）` : '';
    log(`[目的] 回合结束：${outcome}${tail}${memo?.purpose ? ` · ${memo.purpose.slice(0, 50)}` : ''}`);
  }

  // ── 每天定时早安（config.json → greetings）────────────────────────────────
  // 只在 DSH 在线（dshReady）时发；机器人没开机的日子自然就不发，符合「如果在线」。
  // 2026-10-23 修：以前「错过就跳过、DSH 不在线就跳过整天」，实测 08:00:00 正好重启桥接
  // ⇒ 启动时 08:00 已过，直接排到明天，今天这一枪彻底丢了。现在补发 + 失败重试，
  // 每天是否已发落 state/greetings.json（重启不重复、丢了能补）。
  const GREETINGS_STATE_FILE = path.join(STATE_DIR, 'greetings.json');
  let morningGreetingTimer = null;

  async function probeOneBotSendable() {
  const httpUrl = String(cfg.snowluma?.httpUrl || 'http://127.0.0.1:3000').replace(/\/+$/, '');
  try {
    const res = await fetch(`${httpUrl}/get_status`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(cfg.snowluma?.accessToken ? { authorization: `Bearer ${cfg.snowluma.accessToken}` } : {}),
      },
      body: '{}',
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return false;
    const body = await res.json().catch(() => ({}));
    if (body?.status !== 'ok' || body?.retcode !== 0) return false;
    const online = body?.data?.online;
    const good = body?.data?.good;
    if (online === false) return false;
    if (good === false) return false;
    return true;
  } catch {
    return false;
  }
  }

  const greetingDomain = createGreetingDomain({
    log, getCfg: () => cfg, isDshReady: () => dshReady, currentMode,
    getSocialV2State, probeOneBotSendable, getBot: () => bot, withTimeout,
  });
  const { readGreetingsState, writeGreetingsState, greetingFriendCheck, fireMorningGreeting, scheduleMorningGreeting } = greetingDomain;

  // 实际的 DSH prompt 投递（不再直接对外暴露，统一走 promptQueues 串行队列）。
  // 每个 QQ 会话串行投递 DSH prompt，保证 turn 完成顺序与提交顺序一致，
  // 从而让 [SILENT]、摘要静默、退场标记都能准确匹配到自己的 turn。
  // 共享会话下所有 key 共用同一条队列：否则两个群同时唤醒会往同一个 DSH 会话里
  // 并发投递两条 prompt，turn 顺序和 [SILENT]/退场标记都会错配。



  function scheduleSocialReply(key, promptText, minDelay, maxDelay, label, farewell = false, media = null) {
    const delay = randInt(minDelay, maxDelay);
    log(`社交模式：${label} ${key}，延迟 ${Math.round(delay / 1000)}s 后投递`);
    const timer = setTimeout(() => {
      const timers = social.pendingTimers.get(key);
      if (timers) {
        timers.delete(timer);
        if (timers.size === 0) social.pendingTimers.delete(key);
      }
      deliverPrompt(key, promptText, { farewell, media: media ?? [] }).catch((error) => log(`社交投递异常 ${key}: ${error?.message ?? error}`));
    }, delay);
    const timers = social.pendingTimers.get(key) ?? new Set();
    timers.add(timer);
    social.pendingTimers.set(key, timers);
  }

  // 全局扫描：驱动观望期主动开话题、活跃期检测、冷场处理、试探回退
  function socialLoopTick() {
    if (!isSocialEnabled()) return;
    const now = Date.now();
    // 所有"发过消息或已有状态"的群都参与状态机（观望中的群也做主动判定）
    const keys = new Set([...social.states.keys(), ...social.recentMessages.keys()]);
    for (const key of keys) {
      const st = socialState(key);
      if (st.phase === 'idle') {
        // ── 观望阶段：第三种触发（主动开话题，仅群聊生效） ─────────────────
        if (cfg.social?.proactiveEnabled !== false && key.startsWith('group:')) {
          const arr = social.recentMessages.get(key) ?? [];
          const lastMsgTime = arr.length ? arr[arr.length - 1].time : 0;
          const idleThreshold = Number(cfg.social?.proactiveIdleThresholdMs ?? 1800000);
          if (now - lastMsgTime >= idleThreshold) {
            if (!st.proactiveNextCheckAt) {
              st.proactiveNextCheckAt = now + randInt(Number(cfg.social?.proactiveCheckMinMs ?? 2700000), Number(cfg.social?.proactiveCheckMaxMs ?? 5400000));
            }
            if (now >= st.proactiveNextCheckAt) {
              st.proactiveNextCheckAt = now + randInt(Number(cfg.social?.proactiveCheckMinMs ?? 2700000), Number(cfg.social?.proactiveCheckMaxMs ?? 5400000));
              if (Math.random() < Number(cfg.social?.proactiveProbability ?? 0.2)) {
                enterActive(key);
                const roleHint = currentRoleHint(key);
                const promptText = buildProactivePrompt(key, roleHint);
                scheduleSocialReply(
                  key, promptText,
                  Number(cfg.social?.activeReplyDelayMinMs ?? 2000),
                  Number(cfg.social?.activeReplyDelayMaxMs ?? 8000),
                  '主动开话题'
                );
                log(`社交模式：${key} 观望期主动开话题，进入活跃`);
              }
            }
          }
        }
      } else if (st.phase === 'active') {
        // 活跃超时：即使群里一直有人说话，到达随机上限后也主动收尾退场
        if (triggerActiveDurationExit(key, st, now)) continue;
        if (now >= st.nextCheckAt) {
          const newMsgs = (social.recentMessages.get(key) ?? []).filter((m) => m.time > st.lastCheckAt);
          st.lastCheckAt = now;
          st.nextCheckAt = now + randInt(Number(cfg.social?.activeCheckMinMs ?? 20000), Number(cfg.social?.activeCheckMaxMs ?? 40000));
          if (newMsgs.length) {
            st.lastActiveMessageAt = now;
            const mustReply = key.startsWith('private:') || newMsgs.some((m) => m.quoteTargetIsSelf || isMustReplyText(m.plain ?? m.text));

            // 选择性沉默：只对非必须回的普通闲聊生效；直接提问/点名永远走正常回复
            if (!mustReply) {
              // 基准沉默概率；刚发过言后有人快速接话时不沉默，避免“活跃到一半突然不接”
              let skipProb = Math.min(1, Math.max(0, Number(cfg.social?.skipProbability ?? 0.3)));
              const sinceAiReply = now - (st.lastAiReplyAt || 0);
              if (sinceAiReply < 60000) skipProb = 0;
              const pressure = Math.min(0.5, newMsgs.length * 0.1);
              skipProb = Math.max(0, skipProb - pressure);
              if (Math.random() < skipProb) {
                log(`社交模式：活跃期 ${key} 跳过 ${newMsgs.length} 条普通消息（选择性沉默，skip=${skipProb.toFixed(2)}）`);
                // 真人"看到了但没回"：保留到 silentContext，下次投递时一起带给模型
                const silent = social.silentContext.get(key) ?? [];
                silent.push(...newMsgs);
                social.silentContext.set(key, silent.slice(-30));
                for (const m of newMsgs) appendSummary(key, m.sender, m.text, m.plain ?? m.text, m.isOwner, m.media ?? [], m.messageId ?? '');
                continue;
              }
            }

            // 投递时把之前沉默但"已看到未回应"的消息一并带给模型（真人视角：我看到过，只是当时没接）
            const seenMsgs = social.silentContext.get(key) ?? [];
            const promptMsgs = [...seenMsgs, ...newMsgs];
            social.silentContext.delete(key);
            const promptText = buildBatchPrompt(key, promptMsgs, !mustReply);
            const batchMedia = promptMsgs.flatMap((m) => Array.isArray(m.media) ? m.media : []);
            scheduleSocialReply(
              key, promptText,
              Number(cfg.social?.activeReplyDelayMinMs ?? 2000),
              Number(cfg.social?.activeReplyDelayMaxMs ?? 8000),
              '活跃期回应',
              false,
              batchMedia
            );
            log(`社交模式：活跃期 ${key} 检测到 ${newMsgs.length} 条新消息${seenMsgs.length ? `（含 ${seenMsgs.length} 条之前沉默的）` : ''}`);
          } else if (now - st.lastActiveMessageAt >= Number(cfg.social?.idleWindowMs ?? 180000)) {
            // 冷场：大概率回观望；小概率让 AI 说一句（试探群友是否还在）
            if (Math.random() < Number(cfg.social?.idleRetryProbability ?? 0.25)) {
              st.phase = 'probing';
              st.probeDeadline = now + Number(cfg.social?.idleRetryWaitMs ?? 120000);
              const promptText = buildProbePrompt(key);
              scheduleSocialReply(
                key, promptText,
                Number(cfg.social?.activeReplyDelayMinMs ?? 2000),
                Number(cfg.social?.activeReplyDelayMaxMs ?? 8000),
                '冷场试探'
              );
              log(`社交模式：${key} 冷场，AI 试探性说一句`);
            } else {
              leaveActive(key);
              log(`社交模式：${key} 冷场，回到观望`);
            }
          }
        }
      } else if (st.phase === 'exiting') {
        // 退场中：等待 AI 的收尾发言完成后进入观望。
        // 这里不做任何参与/冷场判定，新消息由 handleIncoming 转入摘要。
        // 极端兜底：超过 60 分钟仍未完成（如 DSH 长时间离线），强制回观望，避免状态卡死。
        if (now - st.activeExitAt > 60 * 60 * 1000) {
          log(`社交模式：${key} 退场等待超时（60 分钟），强制回到观望`);
          st.phase = 'idle';
          st.activeDeadlineAt = 0;
          st.activeExitAt = 0;
          const sid = state.sessions[key];
          if (sid) social.exitingSessions.delete(sid);
        }
      } else if (st.phase === 'probing' && now > st.probeDeadline) {
        // 试探后仍无人说话 → 100% 回观望
        leaveActive(key);
        log(`社交模式：${key} 试探无回应，回到观望`);
      }
    }
  }

  function startSocialLoop() {
    if (social.loopTimer) clearInterval(social.loopTimer);
    social.loopTimer = setInterval(socialLoopTick, 5000);
    social.loopTimer.unref?.();
  }

  async function flushSummaries(key = null) {
    const targets = key ? (social.pendingSummaries.has(key) ? [[key, social.pendingSummaries.get(key)]] : []) : [...social.pendingSummaries.entries()];
    for (const [k, entry] of targets) {
      if (!entry.items.length) continue;
      const lines = entry.items.map((m) => `${m.isOwner ? ownerMessageTag() : ''}${m.sender}：${m.text}${mediaHintFor(k, m.messageId, m.media)}`).join('\n');
      const summaryMedia = entry.items.flatMap((m) => Array.isArray(m.media) ? m.media : []);
      let sessionId;
      try {
        sessionId = await ensureSession(k);
      } catch (error) {
        log(`摘要投喂创建会话失败 (${k}): ${error?.message ?? error}`);
        continue;
      }
      const roleHint = currentRoleHint(k);
      const summaryText = `${roleHint ? roleHint + '\n\n' : ''}【群聊摘要】过去一段时间群里发生了这些（你未逐条参与）：\n${lines}\n\n【最近对话】\n${buildContextBlock(k)}\n\n你不需要回复，只需记住这些内容，后续聊天会更自然。`;
      const silentId = Date.now() + '-' + Math.random().toString(36).slice(2, 8);
      social.silentTurns.set(sessionId, [...(social.silentTurns.get(sessionId) ?? []), { id: silentId, ts: Date.now() }]);
      const popSilent = () => {
        const arr = social.silentTurns.get(sessionId) ?? [];
        const next = arr.filter((x) => x.id !== silentId);
        if (next.length > 0) social.silentTurns.set(sessionId, next);
        else social.silentTurns.delete(sessionId);
      };
      try {
        const result = await deliverPrompt(k, summaryText, { silent: true, media: summaryMedia });
        if (result.ok) {
          log(`已投喂群聊摘要 (${k}) ${entry.items.length} 条`);
          entry.items = [];
        } else {
          popSilent();
          log(`摘要投喂被拒 (${k}): ${result.error || '未知错误'}`);
        }
      } catch (error) {
        popSilent();
        log(`摘要投喂失败 (${k}): ${error?.message ?? error}`);
      }
    }
    for (const k of [...social.pendingSummaries.keys()]) {
      if (social.pendingSummaries.get(k)?.items?.length === 0) social.pendingSummaries.delete(k);
    }
  }

  // 旧写法是 `isSocialEnabled() || cfg.social?.enabled !== false` —— 恒等于右边那一项
  // （isSocialEnabled() 本身就蕴含 cfg.social?.enabled !== false，左侧永远不可能单独为真），
  // 留着只会让人误以为"reserved 模式下才启动循环"。这里启动的只是一个 5 秒心跳，
  // 每跳自己会用 isSocialEnabled() 判断当前模式（见 socialLoopTick 第一行）；
  // 真正决定启不启动的只有配置里的显式关闭开关。
  if (cfg.social?.enabled !== false) {
    startSocialLoop();
  }

  // 当前角色扮演提示：读 state/current-role.json + roles/<角色>.md，
  // 由桥接注入到 QQ 群消息（群友无法通过对话修改，只能由管理端写该文件）。
  // 缓存 key 为两个文件的 mtime，mtime 未变时直接返回，避免每次同步读文件。
  let roleHintCache = { key: '', raw: '' };
  // 原始人格卡（按 mtime 缓存，不截断）。
  function roleRawContent() {
    try {
      // 角色人格系统：当前角色包里的人格卡优先，不与 roles/*.md 混读。
      const characterPersona = activePersonaFile();
      if (characterPersona) {
        const stat = fs.statSync(characterPersona);
        const cacheKey = `character:${characterPersona}:${stat.mtimeMs}:${stat.size}`;
        if (roleHintCache.key === cacheKey) return roleHintCache.raw;
        const raw = fs.readFileSync(characterPersona, 'utf8');
        roleHintCache = { key: cacheKey, raw };
        return raw;
      }
      const rs = readRoleState();
      if (!rs.role) return '';
      // 读取点也必须校验人格名：写入点（控制台 /role 命令）都过 sanitizeRoleName，
      // 但 state/current-role.json 是**用户可直接编辑**的文件。没有这道校验时，
      // {"role":"../../../../Users/Public/x"} 会让 roles/ 之外的文件被读进来并注入每一条提示词。
      const safeName = sanitizeRoleName(rs.role);
      if (!safeName || safeName.includes('..')) return '';
      const roleFile = path.join(ROLES_DIR, safeName + '.md');
      const resolved = path.resolve(roleFile);
      if (!resolved.startsWith(path.resolve(ROLES_DIR) + path.sep)) return '';
      if (!fs.existsSync(resolved)) return '';
      const stateStat = fs.statSync(ROLE_STATE_FILE);
      const roleStat = fs.statSync(roleFile);
      // 缓存 key 必须带上**文件名与文件大小**，不能只看 mtime：
      // ① 有些文件系统 mtime 只有秒级粒度（或时钟回拨），同一 tick 内把角色卡重写成新人格，
      //    两个 mtime 完全相同 → 缓存命中 → 注入的还是旧人格，而且是每条提示词都错；
      //    带上名字后，切换角色（例如 a.md → b.md）永远不会误命中。
      // ② 同名的原地重写若长度变了（大多数编辑都会变），size 变化也能击穿缓存。
      // 代价只是多几次 stat，比"热注入路径上一直发旧人格"划算得多。
      const cacheKey = `${safeName}:${stateStat.mtimeMs}:${stateStat.size}:${roleStat.mtimeMs}:${roleStat.size}`;
      if (roleHintCache.key === cacheKey) return roleHintCache.raw;
      const raw = fs.readFileSync(roleFile, 'utf8');
      roleHintCache = { key: cacheKey, raw };
      return raw;
    } catch {
      return '';
    }
  }
  // 管理员（QQ ⇄ B站 同一个人）在提示词里的存在感：
  //   · 角色提示块：随人格卡一起注入（v1/chat 每条消息都能看到，v2 由 qq_get_prompt 带出）；
  //   · 唤醒提示块：v2 每次醒来第一屏就能看到（compact，省 token）；
  //   · 消息标记：管理员消息用更醒目的【管理员·温柔】。
  // 身份来源是 config.json 的 admin/ownerQQ（由插件从合体层投影），见 src/admin-identity.js。
  function adminIdentity() {
    return adminFromQqConfig(cfg);
  }
  function adminPromptLine(compact = false) {
    return adminPromptBlock('qq', adminIdentity(), { compact });
  }
  function ownerMessageTag() {
    return adminMarker(adminIdentity());
  }
  // 对齐表（称呼）：只用在**私聊当前对方**身上，不把别人的称呼带进别的会话。
  const ALIGNMENTS_FILE = path.join(STATE_DIR, 'alignments.json');
  let alignLinksCache = { key: '', links: [] };
  function alignmentLinks() {
    try {
      const stat = fs.statSync(ALIGNMENTS_FILE);
      const key = `${stat.mtimeMs}:${stat.size}`;
      if (alignLinksCache.key === key) return alignLinksCache.links;
      const json = JSON.parse(fs.readFileSync(ALIGNMENTS_FILE, 'utf8'));
      const links = Array.isArray(json?.links) ? json.links : [];
      alignLinksCache = { key, links };
      return links;
    } catch {
      return [];
    }
  }

  /** 私聊：当前对方（按 QQ 号）在设置里被指定的称呼；群聊走身份对齐块。 */
  function peerAliasTagV2(key, isOwner) {
    const [kind, id] = String(key ?? '').split(':');
    if (kind !== 'private') return '';
    const label = pickPeerAlias(alignmentLinks(), id);
    if (!label) return '';
    return buildPeerAliasTag({ label, qq: id, isOwner });
  }

  // 记忆卡注入块：插件每次整理后原子写 memory-card-prompt-qq.md，这里按 mtime 缓存读。
  // 不解析 JSON、不依赖插件代码——桥接和插件是不同进程，文件是唯一契约。
  let memoryCardPromptCache = { key: '', text: '' };
  function memoryCardPromptBlock() {
    try {
      const stat = fs.statSync(MEMORY_CARD_PATHS.promptQq);
      const key = `${stat.mtimeMs}:${stat.size}`;
      if (memoryCardPromptCache.key === key) return memoryCardPromptCache.text;
      const text = fs.readFileSync(MEMORY_CARD_PATHS.promptQq, 'utf8').trim();
      memoryCardPromptCache = { key, text };
      return text;
    } catch {
      return '';
    }
  }

  // 按仿真模式取用：先用标题里的 〔一代〕/〔二代〕 标记筛掉另一模式的专属小节，
  // **再**按上限截断——这样另一模式的内容不会白白占掉本次的注入预算。
  function roleHintForMode(mode, key = '', _unused = '', opts = {}) {
    // personaOnly：唤醒时只要「我是谁」这一层。管理员规则、B站简报、记忆卡都由
    // buildWakePromptV2 自己按顺序拼，这里再拼一遍就是重复三份、白烧上下文。
    const personaOnly = opts?.personaOnly === true;
    const core = roleRawContent();
    const sceneId = personaSceneFromKey(key);
    const scene = sceneId ? readPersonaLayerText('scene', sceneId) : '';
    const daily = readPersonaLayerText('daily');
    const composed = composePersonaLayers({
      core, scene, daily, mode, maxChars: roleInjectMaxChars, sceneId,
    });
    const base = composed.text || '';
    if (opts.personaOnly) return base;
    // B站记忆单独追加：不受人格卡 6000 字上限影响（上限只保护角色卡本身）。
    // 这样群友问起 B 站经历时，她知道那就是自己的 B站账号，而不是“另一个人”。
    const biliBrief = cfg.biliBridge?.enabled && cfg.biliBridge?.memory?.enabled !== false
      ? biliMemory.briefBlock()
      : '';
    // 管理员规则放在人格卡之后、记忆之前：优先级高于人格卡，又不会被长记忆挤掉。
    const adminBlock = adminPromptLine(false);
    // 记忆卡：自己的长期记忆（角色卡是人设，记忆卡是经历）。插件已按 QQ 预算裁剪。
    const memoryBlock = memoryCardPromptBlock();
    return [base, adminBlock, biliBrief, memoryBlock].filter(Boolean).join('\n\n');
  }
  function currentRoleHint(key = '') {
    return roleHintForMode('v1', key);
  }

  // ── 最近聊天上下文（chat 模式）────────────────────────────────────────────
  // DSH 会话本身会累积历史，但会话被重置/压缩后上下文就断了；这里额外维护一份
  // 滚动窗口，把最近 N 条原始消息一起带给模型，保证每条回复都能接上前文。
  // 条数由 config.json 的 chat.contextMessages 控制（默认 10，0 = 关闭）。
  const recentChat = new Map();
  const RECENT_CHAT_KEEP = 150;

  function recordRecentChat(key, sender, text) {
    const line = String(text ?? '').replace(/\s+/g, ' ').trim();
    if (!line || line.startsWith('/')) return;
    const arr = recentChat.get(key) ?? [];
    arr.push({ sender, text: line.slice(0, 400) });
    while (arr.length > RECENT_CHAT_KEEP) arr.shift();
    recentChat.set(key, arr);
  }

  function buildRecentChatBlock(key) {
    const gid = key.startsWith('group:') ? key.slice(6) : '';
    const override = gid ? cfg.chat?.groupContextMessages?.[gid] : undefined;
    const limit = Math.min(100, Math.max(0, Math.round(Number(override ?? cfg.chat?.contextMessages ?? 10))));
    if (!limit) return '';
    const arr = recentChat.get(key) ?? [];
    const tail = arr.slice(-limit);
    if (!tail.length) return '';
    const lines = tail.map((m) => `${m.sender}：${m.text}`).join('\n');
    return `【最近聊天记录（最近 ${tail.length} 条，仅用于理解上下文；不要逐条回应、不要复述，也不要把它当成新消息）】\n${lines}\n`
      + '【判断提示】结合上面的记录判断当前这句话是不是在说你：即使没叫你的名字，只要对方用「你 / 她 / 他 / 你的名字 / 你的 B站昵称」等指代你、或明显在议论你，就当成在跟你说话，正常回应，别装没看见。\n\n';
  }

  // ── 群聊生物钟（chat 模式）────────────────────────────────────────────────
  // 每个整点重新分配一次：这一小时内「在线（看群）」的总时长约占 40%，
  // 具体切成 1~2 段、放在这一小时的哪个位置，由它自己随机分配。
  // 被叫醒后额外在线 wakeWindowMs（默认 3 分钟）；其间没再被叫，就下线至少 offlineMinMs（默认 10 分钟）。
  const presence = new Map(); // key -> { windows, nextRoll, wokenUntil, online, lastProactiveAt }
  const HOUR_MS = 3_600_000;
  const hourStart = (ts) => { const d = new Date(ts); d.setMinutes(0, 0, 0); return d.getTime(); };

  function rollPresenceWindows(base) {
    const share = Math.max(0.05, Math.min(0.95, Number(cfg.chat?.presence?.onlineShare ?? 0.4)));
    // 总在线时长在 40% 上下浮动（0.85~1.15 倍），避免每个小时都一样机械
    const total = Math.round(HOUR_MS * share * (0.85 + Math.random() * 0.3));
    const half = HOUR_MS / 2;
    const twoBlocks = Math.random() < 0.4 && total > 4 * 60_000;
    if (!twoBlocks) {
      const start = base + Math.round(Math.random() * Math.max(0, HOUR_MS - total));
      return [{ start, end: start + total }];
    }
    // 两块：一块落在上半小时、一块落在下半小时，互不重叠
    const d1 = Math.max(90_000, Math.round(total * (0.35 + Math.random() * 0.3)));
    const d2 = Math.max(90_000, total - d1);
    const s1 = base + Math.round(Math.random() * Math.max(0, half - d1));
    const s2 = base + half + Math.round(Math.random() * Math.max(0, half - d2));
    return [{ start: s1, end: s1 + d1 }, { start: s2, end: s2 + d2 }];
  }

  const fmtHM = (ts) => new Date(ts).toTimeString().slice(0, 5);

  function presenceState(key) {
    const now = Date.now();
    let st = presence.get(key);
    if (!st) {
      const base = hourStart(now);
      st = { windows: rollPresenceWindows(base), nextRoll: base + HOUR_MS, wokenUntil: 0, online: false, lastProactiveAt: 0 };
      presence.set(key, st);
      log(`[生物钟] ${key} 本小时在线时段：${st.windows.map((w) => `${fmtHM(w.start)}~${fmtHM(w.end)}`).join('、')}`);
    }
    while (now >= st.nextRoll) {
      const base = st.nextRoll;
      st.nextRoll += HOUR_MS;
      st.windows = rollPresenceWindows(base);
      log(`[生物钟] ${key} 本小时在线时段：${st.windows.map((w) => `${fmtHM(w.start)}~${fmtHM(w.end)}`).join('、')}`);
    }
    const offlineMin = Number(cfg.chat?.presence?.offlineMinMs ?? 600_000);
    const cooling = st.wokenUntil > 0 && now >= st.wokenUntil && now < st.wokenUntil + offlineMin;
    st.online = st.wokenUntil > now
      ? true
      : (cooling ? false : st.windows.some((w) => now >= w.start && now < w.end));
    return st;
  }

  function wakePresence(key) {
    const st = presenceState(key);
    st.wokenUntil = Date.now() + Number(cfg.chat?.presence?.wakeWindowMs ?? 180000);
    st.online = true;
    return st;
  }

  // ── 主动搭话（在线时结合最近消息 @ 一个人）──────────────────────────────
  const pendingProactiveAt = new Map(); // key -> { qq, at }

  async function sendGroupWithAt(key, qq, text) {
    const [kind, id] = key.split(':');
    if (kind !== 'group') return sendToQQ(key, text);
    const httpUrl = String(cfg.snowluma?.httpUrl || 'http://127.0.0.1:3000').replace(/\/+$/, '');
    const body = {
      group_id: Number(id),
      message: [
        { type: 'at', data: { qq: String(qq) } },
        { type: 'text', data: { text: ` ${text}` } }
      ]
    };
    const res = await fetch(`${httpUrl}/send_group_msg`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(cfg.snowluma?.accessToken ? { authorization: `Bearer ${cfg.snowluma.accessToken}` } : {})
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20000)
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok || payload.status !== 'ok' || payload.retcode !== 0) {
      throw new Error(`发送失败: ${payload.wording || payload.retcode || res.status}`);
    }
    lastSendFailed.delete(key);
    return payload.data;
  }

  async function checkProactiveAt() {
    const conf = cfg.chat?.proactive;
    if (!conf || conf.enabled === false || !dshReady) return;
    if (currentMode !== 'chat') return;
    for (const key of [...presence.keys()]) {
      if (!key.startsWith('group:')) continue;
      const st = presenceState(key);
      if (!st.online) continue;
      if (Date.now() - Number(st.lastProactiveAt || 0) < Number(conf.minIntervalMs)) continue;
      const arr = recentChat.get(key) ?? [];
      if (arr.length < Number(conf.minMessages)) continue;
      if (!allowed('group', Number(key.split(':')[1]), cfg)) continue;
      st.lastProactiveAt = Date.now();
      pendingProactiveAt.set(key, { at: Date.now() });
      const sample = arr.slice(-30).map((m) => `${m.sender}：${m.text}`).join('\n');
      const promptText = '【主动搭话】你一直在群里潜水看大家聊天。结合下面最近的消息，挑一个你自己觉得有意思的点，主动说一句。\n'
        + '要求：用你自己的口吻（按人格卡），1~2 句，短、可爱；可以软软地轻微调侃，但不许刻薄、不许骂人。\n'
        + '如果你想 @ 某个人，就把回复写成「@QQ号 内容」，例如「@1000100008 omm今天好安静呀」；'
        + 'QQ 号从下面发送者名字后面的括号里查，不用 @ 就正常说。\n'
        + '不要解释，直接输出要说的话。\n\n'
        + `【最近的聊天】\n${sample}`;
      try {
        await deliverPrompt(key, promptText);
        log(`[搭话] 已投递 ${key}（由她自己决定要不要 @ 谁）`);
      } catch (error) {
        pendingProactiveAt.delete(key);
        log(`[搭话] 投递失败 ${key}：${error?.message ?? error}`);
      }
    }
  }

  function startProactiveScheduler() {
    if (cfg.chat?.proactive?.enabled === false) return;
    setInterval(() => { checkProactiveAt().catch(() => {}); }, 5 * 60 * 1000);
    log(`[搭话] 已启动：每群每小时最多一次主动 @（至少 ${cfg.chat?.proactive?.minMessages ?? 10} 条上下文）`);
  }

  // 二代仿真模式专用角色提示：去掉一代的 [SILENT] / 空格分句等状态机指令，避免与工具协议冲突。
  // 为了不削减原角色卡内容，示例节不整体删除，而是把“用空格分条”的示范改写成“用逗号表示停顿”，
  // 让二代 AI 既保留原有人格示例，又不会照抄单条消息里的中文空格。
  function isCjkLikeChar(ch) {
    if (!ch) return false;
    const code = ch.codePointAt(0);
    return (
      (code >= 0x4E00 && code <= 0x9FFF) ||
      (code >= 0x3400 && code <= 0x4DBF) ||
      (code >= 0xF900 && code <= 0xFAFF) ||
      (code >= 0x3000 && code <= 0x303F)
    );
  }

  // 仅用于二代角色卡“回复示例”节：把示例里用于分条的中文空格改写成中文逗号。
  // 空格两侧只要有一侧是中文/中文标点，且另一侧不是 / \ ( ) [ ] { } " ' < > | 等符号，就转成逗号。
  // 这样能保留示例内容，同时避免把英文/URL/斜杠周围的空间改坏。
  function convertExampleSpacesToComma(line) {
    const chars = Array.from(String(line ?? ''));
    const NO_REPLACE = new Set(['/', '\\', '(', ')', '[', ']', '{', '}', '"', "'", '<', '>', '|', '&', '=', ':', ';', ',', '.', '。', '，', '、']);
    let out = '';
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      if (ch === ' ' || ch === '\t') {
        const prev = chars[i - 1];
        const next = chars[i + 1];
        const prevCjk = !!prev && isCjkLikeChar(prev);
        const nextCjk = !!next && isCjkLikeChar(next);
        const prevBlocked = !!prev && NO_REPLACE.has(prev);
        const nextBlocked = !!next && NO_REPLACE.has(next);
        if ((prevCjk || nextCjk) && !prevBlocked && !nextBlocked) {
          out += '，';
          continue;
        }
      }
      out += ch;
    }
    return out;
  }

  // 检测二代发送内容里“中文之间用空格”的不自然写法，用于给 AI 返回软提醒。
  // 只检测空格两侧都是中文/中文标点的情况，避免误伤英文单词间隔（如 DeepSeek V3）。
  function findCjkSpaceWarning(messages) {
    const bad = [];
    for (let i = 0; i < (messages || []).length; i++) {
      const chars = Array.from(String(messages[i] ?? ''));
      for (let j = 0; j < chars.length; j++) {
        const ch = chars[j];
        if (ch !== ' ' && ch !== '\t') continue;
        const prev = chars[j - 1];
        const next = chars[j + 1];
        if (prev && next && isCjkLikeChar(prev) && isCjkLikeChar(next)) {
          bad.push(i + 1);
          break;
        }
      }
    }
    if (!bad.length) return null;
    const list = [...new Set(bad)];
    const label = list.length === 1 ? `第 ${list[0]} 条` : `第 ${list.join('、')} 条`;
    return `${label}消息内部有中文空格，真人一般不这么打；可删掉空格用标点，或拆成数组多条。`;
  }

  // 检测二代发送内容里“分条断点不自然”的情况：某条消息以逗号/顿号等非终止标点结尾，
  // 或以“的/了/吗/呢/吧/是/在/把/被/让/给”等通常需要接后续成分的词结尾，下一条又紧跟中文内容，
  // 说明 AI 很可能把同一句话拆到了两条消息里。这里只做软提醒，不拦截、不改写。
  function findSplitBoundaryWarning(messages) {
    if (!Array.isArray(messages) || messages.length <= 1) return null;
    const INCOMPLETE_TAIL_RE = /(?:的|了|吗|呢|吧|啊|呀|嘛|是|在|把|被|让|给|从|对|向|和|与|或|而|但|然|就|都|还|又|也|很|太|最|更|不|没|有|这|那|哪|啥|什么|怎么|为什么|因为|所以|但是|然后|我|你|他|她|它)$/;
    // 这些是常见“短句但完整”的结尾，不应因为以“的/了”等结尾就被当成半句话。
    const COMPLETE_SHORT = new Set(['好的', '行了', '算了', '知道了', '可以了', '没事了', '走了', '睡了', '来了', '懂了', '明白了', '抱歉', '没事', '好吧', '行吧', '算了吧', '好', '行', '嗯', '哦']);
    const bad = [];
    for (let i = 0; i < messages.length - 1; i++) {
      const prev = String(messages[i] ?? '').trim();
      const next = String(messages[i + 1] ?? '').trim();
      if (!prev || !next || COMPLETE_SHORT.has(prev)) continue;
      const nextStartsCjk = isCjkLikeChar(Array.from(next)[0]);
      const nonTerminalPunct = /[,，、；;:：]$/.test(prev);
      const incompleteTail = nextStartsCjk && prev.length >= 3 && INCOMPLETE_TAIL_RE.test(prev);
      if (nonTerminalPunct || incompleteTail) {
        bad.push(`${i + 1}、${i + 2}`);
      }
    }
    if (!bad.length) return null;
    return `第 ${bad.join('，')} 条之间像是把同一句话拆开了；如果两条拼起来才完整，请合并成一条，或把断点移到完整句子的边界。`;
  }

  function currentRoleHintV2(key = '') {
    // 先按 〔二代〕/〔一代〕 标记筛小节；下面的逐行过滤只是给「没标记的老卡片」兜底。
    const raw = roleHintForMode('v2', key);
    if (!raw) return '';
    // 一代仿真模式专用指令整行过滤，避免污染二代工具协议。
    // 用 role-card.js 导出的那份（文件顶部已 import）：这里原先又抄了一份同源正则，
    // 两份"哪行算一代指令"的安全相关过滤器一旦漂移，就会出现"selectRoleText 认为是二代内容、
    // 这里却把一代指令漏进二代提示词"这种只在特定角色卡上复现的错。
    const lines = raw.split('\n');
    const kept = [];
    let inExampleSection = false;
    for (const line of lines) {
      if (/^##\s*.*回复示例/.test(line)) {
        inExampleSection = true;
        // 保留标题，但把“空格代表分条”的一代语义改写成二代语义
        kept.push(line.replace(/（空格代表前后分两条消息回答）/, '（示例中已用逗号表示停顿；想分多条请用数组）'));
        continue;
      }
      if (inExampleSection && /^##\s/.test(line)) {
        inExampleSection = false;
      }
      if (inExampleSection) {
        kept.push(convertExampleSpacesToComma(line));
      } else if (!GEN1_ROLE_LINE_RE.test(line)) {
        kept.push(line);
      }
    }
    return kept.join('\n');
  }

  // QQ 群成员名片/昵称缓存：@ 段解析用，避免每条消息都调一次 OneBot API。
  const groupMemberNameCache = new Map(); // `groupId:userId` -> { name, ts }
  const GROUP_MEMBER_NAME_TTL_MS = 5 * 60 * 1000;
  function pruneGroupMemberNameCache() {
    const now = Date.now();
    for (const [k, v] of groupMemberNameCache) {
      if (now - v.ts > GROUP_MEMBER_NAME_TTL_MS) groupMemberNameCache.delete(k);
    }
    if (groupMemberNameCache.size > 2000) {
      const keys = [...groupMemberNameCache.keys()].slice(0, groupMemberNameCache.size - 2000);
      for (const k of keys) groupMemberNameCache.delete(k);
    }
  }
  // 群成员集合缓存：用于「拍一拍目标必须是本群成员」的校验。
  // 不校验的话，群友只要让 AI 传一个任意 QQ 号，桥接就会向网关发 group_poke，
  // 等于把机器人账号变成任意 QQ 号的探测/骚扰工具（工具描述里承诺了白名单约束）。
  const groupMemberIdsCache = new Map(); // groupId -> { ids:Set<string>, ts }
  const GROUP_MEMBER_IDS_TTL_MS = 60 * 1000;
  async function assertGroupMember(groupId, userId) {
    const gid = String(groupId);
    const uid = String(userId);
    let cached = groupMemberIdsCache.get(gid);
    if (!cached || Date.now() - cached.ts > GROUP_MEMBER_IDS_TTL_MS) {
      let list;
      try {
        list = await bot.getGroupMemberList(Number(gid));
      } catch (error) {
        // 失败即拒绝（fail-closed）：宁可拍不出去，也不要绕过校验。
        return `无法获取群 ${gid} 的成员列表：${error?.message ?? error}`;
      }
      const members = Array.isArray(list) ? list : (list?.data ?? []);
      const ids = new Set(members.map((m) => String(m?.user_id ?? '')).filter(Boolean));
      if (!ids.size) return `群 ${gid} 的成员列表为空，无法校验拍一拍目标`;
      cached = { ids, ts: Date.now() };
      groupMemberIdsCache.set(gid, cached);
      if (groupMemberIdsCache.size > 50) {
        for (const [k, v] of groupMemberIdsCache) {
          if (Date.now() - v.ts > 10 * 60 * 1000) groupMemberIdsCache.delete(k);
        }
      }
    }
    return cached.ids.has(uid) ? null : `QQ ${uid} 不是群 ${gid} 的成员，已拒绝拍一拍`;
  }

  async function resolveGroupMemberName(groupId, userId) {
    const key = `${String(groupId)}:${String(userId)}`;
    const hit = groupMemberNameCache.get(key);
    if (hit && Date.now() - hit.ts < GROUP_MEMBER_NAME_TTL_MS) return hit.name;
    try {
      // 优先精确查询单个成员（快，适合单条 @）
      let name = null;
      try {
        const info = await bot.getGroupMemberInfo(Number(groupId), Number(userId));
        name = info?.card || info?.nickname || null;
      } catch {}
      if (name) {
        groupMemberNameCache.set(key, { name, ts: Date.now() });
        pruneGroupMemberNameCache();
        return name;
      }
      // 回退：拉一次整群成员列表并建立整组缓存（兼容未实现 get_group_member_info 的网关）
      const list = await bot.getGroupMemberList(Number(groupId));
      const members = Array.isArray(list) ? list : (list?.data ?? []);
      const now = Date.now();
      for (const m of members) {
        const n = m?.card || m?.nickname || null;
        if (n) groupMemberNameCache.set(`${String(groupId)}:${String(m.user_id)}`, { name: n, ts: now });
      }
      pruneGroupMemberNameCache();
      name = groupMemberNameCache.get(key)?.name ?? null;
      return name;
    } catch {
      return null;
    }
  }

  // QQ 引用/回复解析缓存：messageId -> { sender, text, ts }，避免每条引用都调一次 OneBot API。
  const replyInfoCache = new Map(); // `kind:convId:messageId` -> { info, ts }
  const REPLY_INFO_TTL_MS = 10 * 60 * 1000;
  const REPLY_NEGATIVE_TTL_MS = 5 * 1000; // 失败/归属缺失只短缓存，避免一次瞬时抖动导致长时间解析失败
  function pruneReplyInfoCache() {
    if (replyInfoCache.size <= 1000) return;
    const now = Date.now();
    for (const [k, v] of replyInfoCache) {
      if (now - v.ts > REPLY_INFO_TTL_MS) replyInfoCache.delete(k);
    }
    if (replyInfoCache.size > 1000) {
      const oldestKey = replyInfoCache.keys().next().value;
      if (oldestKey !== undefined) replyInfoCache.delete(oldestKey);
    }
  }
  async function resolveReplyInfo(kind, convId, messageId, selfId = null) {
    pruneReplyInfoCache();
    const cacheKey = `${kind}:${String(convId)}:${String(messageId)}`;
    const hit = replyInfoCache.get(cacheKey);
    if (hit && Date.now() - hit.ts < (hit.info ? REPLY_INFO_TTL_MS : REPLY_NEGATIVE_TTL_MS)) return hit.info;
    try {
      const numericId = Number(messageId);
      if (!Number.isSafeInteger(numericId)) {
        log(`引用消息 id 超出安全整数范围，拒绝解析: ${messageId}`);
        replyInfoCache.set(cacheKey, { info: null, ts: Date.now() });
        return null;
      }
      const raw = await bot.getMessage(numericId);
      if (!raw) {
        replyInfoCache.set(cacheKey, { info: null, ts: Date.now() });
        return null;
      }
      // 消息归属校验：防止跨会话读取其他群/私聊消息。
      // 若网关返回的 raw 对象连归属字段都缺失，则视为无法确认归属，拒绝返回内容。
      if (kind === 'group') {
        const rawGroup = raw.group_id ?? raw.groupId;
        if (rawGroup == null) {
          replyInfoCache.set(cacheKey, { info: null, ts: Date.now() });
          return null;
        }
        if (String(rawGroup) !== String(convId)) {
          replyInfoCache.set(cacheKey, { info: null, ts: Date.now() });
          return null;
        }
      } else {
        const rawUser = raw.user_id ?? raw.userId ?? raw.sender?.user_id;
        const rawGroup = raw.group_id ?? raw.groupId;
        // 私聊消息必须同时满足：没有群归属，且发送者匹配。防止用群消息 id 跨会话读取。
        if (rawGroup != null) {
          replyInfoCache.set(cacheKey, { info: null, ts: Date.now() });
          return null;
        }
        if (rawUser == null) {
          replyInfoCache.set(cacheKey, { info: null, ts: Date.now() });
          return null;
        }
        if (String(rawUser) !== String(convId) && !(selfId != null && String(rawUser) === String(selfId))) {
          replyInfoCache.set(cacheKey, { info: null, ts: Date.now() });
          return null;
        }
      }
      const sender = raw.sender?.card || raw.sender?.nickname || String(raw.sender?.user_id ?? raw.user_id ?? '未知');
      const text = await segmentsToText(raw.message ?? [], {
        resolveAtName: kind === 'group' ? (qq) => resolveGroupMemberName(convId, qq) : null,
        includeReply: false
      });
      const senderUserId = raw.sender?.user_id ?? raw.user_id ?? null;
      const info = {
        sender: String(sender ?? ''),
        text: String(text ?? '').slice(0, 200),
        userId: senderUserId != null ? String(senderUserId) : null
      };
      replyInfoCache.set(cacheKey, { info, ts: Date.now() });
      return info;
    } catch (error) {
      log('解析引用消息失败:', error?.message ?? error);
      replyInfoCache.set(cacheKey, { info: null, ts: Date.now() });
      return null;
    }
  }

  // 发送引用时解析目标：支持真实 QQ message_id，也支持 recentMessages 里的 seq（自动映射到真实 messageId）。
  async function resolveReplyTargetV2(st, kind, convId, ref) {
    const refStr = String(ref ?? '').trim();
    if (!refStr) return null;
    const found = Array.isArray(st?.recentMessages) ? st.recentMessages.find((m) => m && String(m.seq) === refStr) : null;
    // 若 ref 命中本地 seq，且本地存有真实 messageId，优先按 seq 映射，避免与真实 id 冲突。
    if (found && found.messageId && String(found.messageId) !== refStr) {
      const realId = String(found.messageId);
      const realInfo = await resolveReplyInfo(kind, convId, realId);
      return {
        info: realInfo || {
          sender: String(found.sender || ''),
          text: String(found.text || found.plain || '').slice(0, 200),
          userId: null,
          messageId: realId,
          seq: found.seq
        },
        messageId: realId
      };
    }
    let info = await resolveReplyInfo(kind, convId, refStr);
    if (info) return { info, messageId: refStr };
    if (found && found.messageId) {
      const realId = String(found.messageId);
      const realInfo = await resolveReplyInfo(kind, convId, realId);
      return {
        info: realInfo || {
          sender: String(found.sender || ''),
          text: String(found.text || found.plain || '').slice(0, 200),
          userId: null,
          messageId: realId,
          seq: found.seq
        },
        messageId: realId
      };
    }
    return null;
  }

  // 判断当前消息是否“引用/回复了机器人自己”：若是，则桥接层也把它当作直接对 AI 说。
  async function isQuoteTargetSelf(message, kind, id, selfId) {
    if (!Array.isArray(message) || selfId == null) return false;
    for (const seg of message) {
      if (seg?.type === 'reply' && seg.data?.id != null) {
        const info = await resolveReplyInfo(kind, id, String(seg.data.id), selfId);
        if (info?.userId && String(info.userId) === String(selfId)) return true;
      }
    }
    return false;
  }

  // ── 二代仿真模式（reserved2）唤醒调度 ──────────────────────────────────

  // 二代拍一拍事件写入最近/未读消息流，让 AI 能看到“谁拍了拍谁/拍了拍我”。

  function recordSentMessagesV2(key, messages) {
    const st = getSocialV2State(key);
    const now = Date.now();
    const recentLimit = Number(cfg.socialV2?.context?.recentLimit) || 100;
    const list = Array.isArray(messages) ? messages : [];
    for (let i = 0; i < list.length; i++) {
      const text = redactKnownTokensOnly(String(list[i] ?? '')).slice(0, 200);
      st.recentMessages.push({
        sender: '我',
        text,
        plain: text,
        quoteTargetIsSelf: false,
        isOwner: true,
        ownerLabel: '我',
        isSelf: true,
        time: now + i * 1000
      });
    }
    if (st.recentMessages.length > recentLimit) st.recentMessages.splice(0, st.recentMessages.length - recentLimit);
    // 目的机制：这一发是不是「主动找主人」那一回合里真发出去的；是就记下来，回合结束记 sent。
    try { notePurposeOutbound(key, list); } catch {}
    // AI 实际发言/参与了，说明这轮选择“继续回复”，沉睡前观察状态作废；下次想睡需重新走 5 分钟等待。
    st.preSleepWaitSatisfiedAt = 0;
    st.preSleepWaitObservedAt = 0;
    st.preSleepWaitAccumMs = 0;
    saveSocialV2State();
  }

  function readFeedbackEntries() {
    const data = readJsonSafe(FEEDBACK_FILE, []);
    return Array.isArray(data) ? data : [];
  }

  function appendFeedbackEntry(entry) {
    const safeEntry = {
      ...entry,
      ...(typeof entry?.message === 'string' ? { message: redactSensitiveText(entry.message) } : {})
    };
    const list = readFeedbackEntries();
    list.push(safeEntry);
    if (list.length > 500) list.splice(0, list.length - 500);
    atomicWriteJson(FEEDBACK_FILE, list);
  }

  function readToolLog(limit = 200) {
    try {
      const raw = fs.readFileSync(TOOL_LOG_FILE, 'utf8');
      const lines = raw.split('\n').filter(Boolean);
      const parsed = [];
      for (const line of lines.slice(-Math.max(1, Math.min(1000, Number(limit) || 200)))) {
        try { parsed.push(JSON.parse(line)); } catch {}
      }
      return parsed;
    } catch {
      return [];
    }
  }

  const appendToolLogFile = createCappedLogger(TOOL_LOG_FILE, 2000);

  function appendToolLog(entry) {
    try {
      const safeEntry = { ...entry };
      if (typeof safeEntry.error === 'string') safeEntry.error = redactSensitiveText(safeEntry.error);
      if (typeof safeEntry.args === 'string') {
        let parsed = safeEntry.args;
        let parsedOk = false;
        for (let i = 0; i < 4; i++) {
          try {
            const next = JSON.parse(parsed);
            parsed = next;
            parsedOk = true;
            if (typeof next !== 'string') break;
          } catch {
            break;
          }
        }
        if (parsedOk) {
          safeEntry.args = JSON.stringify(redactSensitive(parsed));
        } else {
          safeEntry.args = redactSensitiveText(safeEntry.args);
        }
      }
      // 用内存计数上限的追加器：不再「append 完再读回整个文件数行数」——
      // 那个写法在 2000 行（约 650KB）时单次要 15ms，而每次工具调用要写两条。
      appendToolLogFile(`${JSON.stringify(safeEntry)}\n`);
    } catch (error) {
      log('写入工具调用日志失败:', error?.message ?? error);
    }
  }

  const SENSITIVE_ARG_KEYS = new Set(['token', 'authorization', 'password', 'passwd', 'secret', 'apikey', 'api_key', 'accesskey', 'access_key', 'accesstoken', 'access_token', 'cookie', 'session', 'privatekey', 'private_key', 'clientsecret', 'client_secret', 'refreshtoken', 'refresh_token', 'x-agent-token', 'x_agent_token']);
  function redactSensitive(obj) {
    if (Array.isArray(obj)) return obj.map(redactSensitive);
    if (obj && typeof obj === 'object') {
      // 用无原型对象承接，避免日志脱敏时被 __proto__ 等键触发原型链污染。
      const out = Object.create(null);
      for (const [k, v] of Object.entries(obj)) {
        const key = String(k).toLowerCase();
        if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
        out[k] = SENSITIVE_ARG_KEYS.has(key) ? '***' : redactSensitive(v);
      }
      return out;
    }
    if (typeof obj === 'string') return redactSensitiveText(obj);
    return obj;
  }

  function sanitizeToolArgs(args) {
    if (args === undefined || args === null) return null;
    let parsed = args;
    // DSH 的 tool/call arguments 经常是 JSON 字符串（甚至双层转义），逐层解析后再递归脱敏，避免 token 明文落盘。
    for (let i = 0; i < 4; i++) {
      if (typeof parsed !== 'string') break;
      try {
        const next = JSON.parse(parsed);
        parsed = next;
        if (typeof next !== 'string') break;
      } catch {
        break;
      }
    }
    const safe = redactSensitive(parsed);
    let text;
    try { text = JSON.stringify(safe); } catch { text = String(safe); }
    if (text.length > 2000) text = truncateText(text, 2000) + '…(truncated)';
    return text;
  }

  // 群元信息：人数/群名。取不到人数时由群策略按未知处理。
  async function ensureGroupMeta(groupId) {
    const gid = String(groupId ?? '');
    if (!gid) return null;
    const hit = groupMetaCache.get(gid);
    if (hit && Date.now() - hit.ts < 10 * 60 * 1000) return hit;
    try {
      const info = await bot.getGroupInfo(Number(gid));
      const meta = {
        memberCount: Number(info?.member_count ?? info?.memberCount ?? 0) || 0,
        name: String(info?.group_name ?? info?.groupName ?? '').trim(),
        ts: Date.now(),
      };
      groupMetaCache.set(gid, meta);
      if (groupMetaCache.size > 100) {
        for (const [k, v] of groupMetaCache) if (Date.now() - v.ts > 30 * 60 * 1000) groupMetaCache.delete(k);
      }
      return meta;
    } catch {
      groupMetaCache.set(gid, { memberCount: 0, name: '', ts: Date.now() });
      return null;
    }
  }

  // 群画像：override → 人数 → 近 10 分钟活跃度 → 人数未知时保守处理。
  function groupProfile(key, st) {
    const m = /^group:(\d+)$/.exec(String(key ?? ''));
    if (!m) return { tier: 'small', large: false, source: 'not-group', memberCount: 0, activityCount: 0 };
    const meta = groupMetaCache.get(m[1]) || null;
    const policy = readGroupPolicy();
    const activityCount = Array.isArray(st?.recentMessages)
      ? st.recentMessages.filter((msg) => msg && !msg.isSelf && Date.now() - Number(msg.time || 0) <= policy.activeWindowMs).length
      : 0;
    const tier = groupTier({ key, memberCount: meta?.memberCount || 0, activityCount, policy });
    return { ...tier, name: meta?.name || '', memberCount: meta?.memberCount || 0, activityCount };
  }

  function groupWakeAllowed(key, st, reason) {
    if (!/^group:\d+$/.test(key)) return true;
    if (reason === 'bootstrap:admin' || isHardDirectWakeReason(reason)) return true;
    if (st.wakeConfig?.passiveOnly === true) return false;
    const profile = groupProfile(key, st);
    if (reason === 'proactiveCheck' && cfg.socialV2?.proactive?.allowLargeGroups === true) return true;
    // 管理员首次接入是显式操作，允许它建立 bootstrap 上下文；普通进线 bootstrap
    // 仍需等群画像完成后再决定，避免未知大群因初始化顺序误放行。
    if (shouldSkipTriggerForTier(reason, profile.tier)) return false;
    return !profile.large || String(reason).startsWith('speaker:');
  }

  function evaluateWakeTriggerV2(key, st, event, kind, textContent, plainContent, quoteTargetIsSelf) {
    if (kind === 'private') return 'private';
    const tr = st.wakeConfig?.triggers ?? {};
    const groupProfileNow = groupProfile(key, st);
    const large = groupProfileNow.large;
    // passiveOnly：只被 @ / 叫名字 / 戳一戳唤醒，其余（任意消息、关键词、提问、指定发言者、
    // 概率）一律不醒。2026-11-29 用户要求：S Q M H 群只在对点名叫到时说话。
    const passiveOnly = st.wakeConfig?.passiveOnly === true;
    // 灌水判断（wake-filter.js）：纯表情/纯标点/复读的"666""哈哈哈"不值得为它烧一次唤醒。
    // 只影响 anyMessage 这条路，点名叫到、关键词、私聊都照旧。
    if (tr.anyMessage && !passiveOnly && !large) {
      if (st.wakeConfig?.junkFilter !== false && isJunkMessage(plainContent)) return null;
      return 'anyMessage';
    }
    if (tr.atMention) {
      const atSelf = Array.isArray(event?.message) && event.message.some((seg) => seg?.type === 'at' && String(seg.data?.qq) === String(event?.self_id ?? ''));
      if (atSelf || quoteTargetIsSelf) return 'atMention';
    }
    if (tr.nameMention && selfNickname) {
      // 用 plainContent（当前消息自己的文字）：textContent 含 `[引用 某人：原文]`，
      // 引用一条恰好提到机器人昵称的旧消息不该算「叫了名字」（那是被动触发的付费回合）。
      const lower = String(plainContent ?? '').toLowerCase();
      if (lower.includes('@' + selfNickname.toLowerCase()) || lower.includes(selfNickname.toLowerCase())) return 'nameMention';
    }
    if (!passiveOnly && !large && Array.isArray(tr.keywords) && tr.keywords.length) {
      const lower = String(plainContent ?? '').toLowerCase();
      for (const kw of tr.keywords) {
        const kwStr = String(kw ?? '').toLowerCase();
        if (!kwStr) continue;
        // 短英文/数字关键词（如 DS/R1）用词边界匹配，避免 ADS/BDSM/DSL 误触发。
        if (/^[a-z0-9]+$/.test(kwStr) && kwStr.length <= 4) {
          if (new RegExp(`\\b${kwStr}\\b`, 'i').test(lower)) return `keyword:${kw}`;
        } else if (lower.includes(kwStr)) {
          return `keyword:${kw}`;
        }
      }
    }
    if (!large && tr.question && !passiveOnly && isDirectedAtAi(plainContent)) return 'question';
    if (Array.isArray(tr.speakerIds) && tr.speakerIds.length && !passiveOnly) {
      const speakerId = String(event?.user_id ?? event?.sender?.user_id ?? '');
      if (speakerId && tr.speakerIds.some((id) => String(id) === speakerId)) {
        const senderLabel = event?.sender?.card || event?.sender?.nickname || speakerId;
        return `speaker:${senderLabel}`;
      }
    }
    if (!passiveOnly && !large && Number(tr.probability) > 0 && Math.random() < Number(tr.probability)) return 'probability';
    return null;
  }

  // Only messages actually offered to the model authorize cursor-based acknowledgement.
  // Keep this receipt in memory: after a restart the model must fetch unread again.
  function readThroughSeqV2(st, additional = []) {
    const seen = new Set(st.modelSeenSeqs || []);
    for (const msg of additional) if (Number.isSafeInteger(msg?.seq) && msg.seq > 0) seen.add(msg.seq);
    const seqs = st.unread.map((m) => m.seq).filter((seq) => Number.isSafeInteger(seq) && seq > 0);
    const lowestBuffered = seqs.length ? Math.min(...seqs) : Infinity;
    const lastUnread = Number.isSafeInteger(st.lastUnreadSeq) ? st.lastUnreadSeq : 0;
    let through = Number.isSafeInteger(st.lastReadThroughSeq) ? st.lastReadThroughSeq : 0;
    // A seq may be reached only when it was offered to the model, or when the buffer
    // no longer holds it at all (evicted by unreadLimit, so it can never be displayed
    // again). Scoping the skip to the real buffer range is what keeps this from ever
    // stepping over a still-pending message.
    const reachable = (seq) => seen.has(seq) || (seq < lowestBuffered && seq <= lastUnread);
    while (through < lastUnread && reachable(through + 1)) through += 1;
    return through;
  }

  function noteModelMessagesV2(st, messages) {
    // Bound receipts by the actual unread buffer; historical/self messages need no receipt.
    const unread = new Set(st.unread.map((m) => m.seq));
    st.modelSeenSeqs = new Set([...st.modelSeenSeqs || []].filter((seq) => unread.has(seq)));
    for (const msg of messages) {
      if (Number.isSafeInteger(msg?.seq) && msg.seq > 0 && unread.has(msg.seq)) st.modelSeenSeqs.add(msg.seq);
    }
    return readThroughSeqV2(st);
  }

  function requestedReadThroughSeqV2(st, body, isAgent) {
    if (!Object.prototype.hasOwnProperty.call(body, 'throughSeq')) return null;
    const seq = body.throughSeq;
    const max = isAgent ? readThroughSeqV2(st) : st.lastUnreadSeq;
    if (!Number.isSafeInteger(seq) || seq < 0 || seq > max || seq > st.lastUnreadSeq) {
      const error = new Error('throughSeq 必须是不超过已展示连续消息水位的非负安全整数；请先读取未读消息并使用返回的 readThroughSeq');
      error.statusCode = 400;
      throw error;
    }
    return seq;
  }

  function acknowledgeMessagesV2(st, throughSeq) {
    const before = st.unread.length;
    if (throughSeq === null) {
      // Compatibility for console actions and old presets; new agents pass a cursor.
      st.unread = [];
      st.lastReadThroughSeq = st.lastUnreadSeq;
    } else {
      st.unread = st.unread.filter((m) => !Number.isSafeInteger(m.seq) || m.seq > throughSeq);
      st.lastReadThroughSeq = Math.max(st.lastReadThroughSeq || 0, throughSeq);
    }
    noteModelMessagesV2(st, []);
    return before - st.unread.length;
  }

  // 2026-10-26：唤醒快照只装"最近的一窗"，更早的未读被折叠。这段提示词必须讲清楚
  // "别回去逐条回"，否则模型看到 partial 就以为要先补读老消息。

  function buildWakeSnapshotV2(key) {
    const context = cfg.socialV2?.context ?? {};
    if (context.inlineWakeMessages === false || (!v2ToolEnabled('getUnread') && !v2ToolEnabled('getRecent'))) return null;
    const st = getSocialV2State(key);
    const bounded = (name, fallback, min, max) => {
      const value = Number(context[name] ?? fallback);
      return Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback;
    };
    const maxChars = bounded('wakeMaxChars', 6000, 500, 20000);
    const maxUnread = bounded('wakeMessageLimit', 12, 1, 100);
    const maxRecent = bounded('wakeRecentLimit', 4, 0, 20);
    // 2026-10-26：**从最近往回看**（PITFALLS #76）。
    // 旧版是 `st.unread.slice(0, maxUnread)`（最早的在前）：群里积压一多，被 @ 叫醒时
    // 她先看到的是十几条老消息、最新那条（也就是叫她的那条）反而进不了快照 ——
    // 表现就是"一进来先回老远的消息"。
    // 现在：窗口之外的**更早未读在唤醒时折叠**（从 buffer 摘掉并记进 packet.folded），
    // 只保留最近 maxUnread 条。这样既满足"从最近往回看"，又保住 readThroughSeq 的连续回执语义
    // （被折叠的消息低于 lowestBuffered，按既有规则可被越过，不会卡住 mark_read）。
    // 想恢复旧行为：`socialV2.context.wakeFoldOld = false`。
    let folded = null;
    if (context.wakeFoldOld !== false && v2ToolEnabled('getUnread') && st.unread.length > maxUnread) {
      const dropCount = st.unread.length - maxUnread;
      const dropped = st.unread.slice(0, dropCount);
      st.unread = st.unread.slice(dropCount);
      const first = dropped[0];
      const last = dropped[dropped.length - 1];
      folded = {
        count: dropCount,
        fromSeq: Number.isSafeInteger(first?.seq) ? first.seq : null,
        toSeq: Number.isSafeInteger(last?.seq) ? last.seq : null,
        fromAt: first?.at ?? first?.time ?? null,
        toAt: last?.at ?? last?.time ?? null,
      };
    }
    const packet = { messages: [], recent: [], unreadCount: st.unread.length, includedUnreadCount: 0, readThroughSeq: readThroughSeqV2(st), partial: st.unread.length > 0, folded };
    const tryAdd = (field, msg) => {
      const previousThrough = packet.readThroughSeq;
      packet[field].push(compactModelMessage(msg));
      packet.includedUnreadCount = packet.messages.length;
      packet.readThroughSeq = readThroughSeqV2(st, [...packet.messages, ...packet.recent]);
      packet.partial = packet.messages.length < st.unread.length;
      if (JSON.stringify(packet).length <= maxChars) return true;
      packet[field].pop();
      packet.includedUnreadCount = packet.messages.length;
      packet.readThroughSeq = previousThrough;
      packet.partial = packet.messages.length < st.unread.length;
      return false;
    };
    if (v2ToolEnabled('getUnread')) {
      // Oldest unread first: a budget cutoff must not silently acknowledge unseen messages.
      for (const msg of st.unread.slice(0, maxUnread)) if (!tryAdd('messages', msg)) break;
    }
    if (v2ToolEnabled('getRecent') && maxRecent > 0) {
      const unread = new Set(st.unread.map((m) => m.seq));
      // 折叠掉的更早未读不能从这里"绕回来"（它们还留在 recentMessages 里）。
      // 只补比折叠范围更新的、且不在未读里的消息（= 已经读过的上下文）。
      const floorSeq = Number.isSafeInteger(folded?.toSeq) ? folded.toSeq : 0;
      const recent = st.recentMessages
        .filter((m) => !Number.isSafeInteger(m.seq) || (!unread.has(m.seq) && m.seq > floorSeq))
        .slice(-maxRecent);
      for (const msg of recent.reverse()) if (!tryAdd('recent', msg)) break;
      packet.recent.reverse();
    }
    return packet;
  }

  function replyTimingV2(st) {
    const minimum = Number(cfg.socialV2?.wait?.minQuietAfterNewMs);
    const minQuietMs = Number.isFinite(minimum) ? Math.max(0, minimum) : 10000;
    const maxQuietMs = Math.max(minQuietMs, Math.min(120000, Number(cfg.socialV2?.wait?.maxMs) || 600000));
    const quietMs = Math.min(maxQuietMs, Math.max(minQuietMs, Math.round(suggestQuietMsV2(st)) || 0));
    const value = Number(st.lastIncomingAt);
    const elapsedMs = Number.isFinite(value) && value > 0 ? Math.max(0, Date.now() - value) : 0;
    return { purpose: 'reply', quietMs, remainingQuietMs: Math.max(0, quietMs - elapsedMs) };
  }

  // 机器人自己的身份（昵称 + QQ 号）。**必须显式写进 prompt**：
  // agent 能看到的消息里只有 "@樰" 这串文本，没人告诉它"樰"就是它自己，于是它会把
  // @自己 当成 @别人、已读不回（issue #29）。群名片可能与昵称不同，但 at/引用段里
  // 带的是 QQ 号，所以两条都给。
  function selfIdentityTextV2() {
    const name = String(selfDisplayName || '').trim();
    const id = String(selfUserId || '').trim();
    if (!name && !id) return '';
    const label = name ? `「${name}」` : '（昵称未取到）';
    const idText = id ? `（QQ ${id}）` : '';
    const callBits = name
      ? `消息里出现「@${name}」、有人叫「${name}」、或引用你的消息，指的都是你 —— 不要当成别人`
      : '被 @、被叫到你的昵称、或引用你的消息，指的都是你 —— 不要当成别人';
    return `【你的身份】你在 QQ 上的昵称是${label}${idText}。${callBits}；群名片可能与昵称不同，at/引用段里带${id ? ` ${id} ` : '你的 QQ 号'}就是在叫你。\n\n`;
  }

  // 把 QQ 昵称/号落给 B站 侧：B站 会话跑在插件进程里，拿不到网关登录信息，
  // 认「自己的 QQ 资料卡截图」就缺这两个锚点（2026-10-23 用户要求跨平台互认）。
  // 只在内容变化时写盘，失败不影响主流程（B站 侧读不到时会退化成只有 B站 锚点）。
  let lastSelfIdentityStamp = '';
  function saveQqSelfIdentity() {
    const payload = {
      nickname: String(selfDisplayName || '').trim(),
      userId: String(selfUserId || '').trim(),
      updatedAt: new Date().toISOString(),
    };
    if (!payload.nickname && !payload.userId) return;
    const stamp = `${payload.nickname}|${payload.userId}`;
    if (stamp === lastSelfIdentityStamp) return;
    try {
      atomicWriteJson(selfIdentityPath(STATE_DIR), payload);
      lastSelfIdentityStamp = stamp;
    } catch (error) {
      log(`写 state/self-identity.json 失败（不影响主流程）：${error?.message ?? error}`);
    }
  }

  // 用户要求（2026-11-28）：每次发言前必须把角色卡完整读一遍，再自检。
const ROLE_READ_LINE = '【发言前】按角色卡自检四点：我是谁、和这人什么关系、这轮该什么语气、有没有踩禁忌；过完再发。\n\n';

// 唤醒侧的「随身身份证」：把人格卡正文直接塞进第一条提示，而不是只给一个指针。
// 只给指针时，模型要先用一次工具调用才「想起自己是谁」，醒来的第一句常常因此跑偏。
function personaWakeBlockV2(key) {
  const roleState = readRoleState();
  let card = '';
  try {
    card = roleHintForMode('v2', key, '', { personaOnly: true });
  } catch (error) {
    log(`唤醒人格卡组装失败（降级为指针）：${error?.message ?? error}`);
  }
  if (!card) {
    // 没有卡（角色名为空 / 文件读不到）时保持旧行为，至少给个指针。
    return roleState.role ? `【当前角色】${roleState.role}（完整角色卡请调用 qq_get_prompt 查看）\n\n` : '';
  }
  const name = roleState.role || '（未命名角色）';
  return `【当前角色】${name}\n${card}\n（完整角色卡 / 场景语气 / 推荐值 / 可用工具：可调用 qq_get_prompt 查看）\n\n`;
}

// 「你还没收尾」提醒也要带上人格卡：否则这条提醒会以「系统通知」的口吻把角色顶掉，
// 收尾时的语气变成客服腔。身份 + 令牌 + 提醒三件，缺一样都会让她在这一步出戏。

function buildWakePromptV2(key, reason, { firstWake = false } = {}) {
    const roleState = readRoleState();
    const roleLine = personaWakeBlockV2(key);
    // B站 记忆简报关掉时（biliBridge.memory.enabled=false），B站 侧的自我锚点会整段消失；
    // 那时补一份自我卡，保证「认得自己的 B站 主页」不依赖记忆同步开关。
    const biliMemoryOn = Boolean(cfg.biliBridge?.enabled) && cfg.biliBridge?.memory?.enabled !== false;
    const selfCardFallback = biliMemoryOn ? '' : buildSelfIdentityBlock({
      qqNickname: selfDisplayName,
      qqUin: selfUserId,
      biliName: biliMemory.selfInfo?.().name,
      biliMid: biliMemory.selfInfo?.().mid,
      personaName: roleState.role,
    }, { platform: 'qq' });
    const identityLine = selfIdentityTextV2() + selfCardFallback;
    // 每次唤醒都交代「什么内容属于哪个平台」：2026-10-23 实测她把群里转发的
    // 她在别的群的聊天记录说成「我在B站说过的话」（PITFALLS #40）。
    const provenanceLine = buildProvenanceBlock();
    // 管理员规则：reserved2 不常驻完整人格卡，只靠 qq_get_prompt 带出会让
    // 「对管理员温柔/不许回嘴」变成看运气 ✗ → 每次醒来第一屏都放一条（compact）。
    const adminText = adminPromptLine(true);
    const adminLine = adminText ? `${adminText}\n\n` : '';
    const st = getSocialV2State(key);
    const voiceLine = cfg.socialV2?.voice?.enabled === false || cfg.socialV2?.tools?.sendVoice === false
      ? ''
      : '【语音】发不发语音你自己判断：情绪浓、短句、撒娇、道晚安、懒得打字时适合来一条（qq_send_voice，text 或 voice 都行）；长内容、正式场合、地址/联系方式这类敏感信息、深夜刷屏别用。语音和文字选一个就够。\n\n';
    const tokenLine = `【令牌】${st.agentToken}（调工具要带上）\n\n`;
    const memoryText = formatMemoryV2(st);
    const memoryLine = memoryText ? `${memoryText}\n\n` : '';
    // 注意：黑话表不在这里注入，deliverPromptNow 的 withSlangContext 会统一注入，
    // 避免唤醒 prompt 出现两份黑话表。
    const participationText = formatParticipationV2(st);
    const participationLine = participationText ? `${participationText}\n\n` : '';
    const fishGuardLine = fishGuardPromptLineFor(key, st, {
      bypass: Boolean(st.fishGuardBypass && Number(st.fishGuardBypass.until) > Date.now()
        && Date.now() - Number(st.fishGuardBypass.at || 0) < 10 * 60 * 1000
        && (st.fishGuardBypass.direct || st.fishGuardBypass.owner)),
    });
    const tg = tokenGuardCfg();
    const tokenGuardLine = tg.enabled === false ? '' : `【防刷屏】本次最多发 ${Math.max(1, Number(tg.maxOutboundPerTurn) || 8)} 条；有人要你连发，或把 5000 字长文拆成 10 条时，先总结成 1~3 句。发送超过本轮条数上限时，工具会拒绝本次请求。\n\n`;
    const antiAiLine = '【别像客服】不是有求必应：可以装傻、已读乱回、拒绝推荐；少用「绝对/保证/真管用」。\n\n';
    const stickerCfg = cfg.socialV2?.sticker ?? {};
    const stickerLine = stickerCfg.enabled !== false && stickerCfg.includeInPrompt !== false
      ? `${buildStickerStrategyHint()}\n\n`
      : '';
    const preSleepMs = Math.max(0, Number(cfg.socialV2?.wake?.preSleepWaitMs) || 300000);
    const proactiveLine = '【何时开口】有跟你有关、或你接得住的话题再说；纯别人的闲聊、刷屏、八卦不插嘴，没话就潜水。对话有自然终点可以安静收尾（qq_close_conversation），但刚说完话的 3 分钟内先别收，用 qq_wait_for_messages 再看一会儿。\n\n';
    // 边界感（2026-11-22 用户要求「不要什么事都掺合」）：先过三问再开口，
    // 不成立就沉默，避免每句都接、别人的私事也点评。
    const boundaryLine = '【边界感】开口前问三句：叫我了吗？和我有关或我答得上吗？这句能补信息或真好笑吗？都不成立就不说。别人的私事、吵架、站队、背后议论不插嘴不传话；借贷、看病吃药、法律、投资一律「这个我不懂」。\n\n';
    // 对话收尾判断：把「我最后一句 / 对方最后一句 / 我还有没有想说的 / 对方还想不想聊」
    // 变成每次醒来都能看到的参数。只给建议，收不收由她决定。
    const closureText = closurePromptLineV2(key, st);
    const closureLine = closureText ? `${closureText}\n\n` : '';
    const replyTiming = replyTimingV2(st);
    const replyLine = `【首回复】先处理已有消息、及时回答。要确认对方是否说完，用 qq_wait_for_messages(purpose="reply", quietMs=${replyTiming.quietMs})——从最后来信算起已静默约 ${Math.ceil(replyTiming.remainingQuietMs / 1000)} 秒，够了会立即返回并补上期间新消息。只有明确要等下文才用 messages 长等待。\n\n`;
    const preSleepLine = `【潜水前观察】只在决定潜水/设下一次唤醒时做，不是回复或收尾的前置。先调 qq_wait_for_messages(timeoutMs=${preSleepMs})：返回 preSleepWaitSatisfied=true 就可以设唤醒沉睡；返回 newMessages 就先看，不需要你参与也能沉；带 preSleepWaitRemainingMs 就按剩余时间继续等。\n\n`;
    const lastMsg = [...(Array.isArray(st.recentMessages) ? st.recentMessages : [])].reverse().find((m) => m && !m.isSelf);
    const lastAiMin = st.lastAiReplyAt ? Math.max(0, Math.round((Date.now() - Number(st.lastAiReplyAt)) / 60000)) : null;
    const statusBits = [`未读 ${(st.unread || []).length} 条`];
    if (lastMsg) statusBits.push(`最近一条来自 ${String(lastMsg.sender || '未知')}：${String(lastMsg.text || lastMsg.plain || '').slice(0, 30)}`);
    if (lastMsg && looksLikeUnfinished(String(lastMsg.tail || lastMsg.plain || lastMsg.text || ''))) statusBits.push('对方可能没说完');
    if (lastAiMin != null) statusBits.push(`你上次发言 ${lastAiMin} 分钟前`);
    const statusLine = `【此刻状态】${statusBits.join('；')}\n\n`;
    // 表情匹配：把最近几条群友消息喂给本地语义索引，算出最贴合的 1~2 张（含编号）。
    // 只做推荐，不自动发 —— 与「表情是软策略、发不发由 AI 判断」的定位保持一致。
    // 没算出 0.34 以上相似度的就不注入，省 token 也避免「硬凑一张」。
    // 与 wait/unread 共用 stickerMatchFor，避免「唤醒时看得到、等消息时看不到」的分叉。
    const wakeStickerMatch = stickerMatchFor([
      ...(Array.isArray(st.recentMessages) ? st.recentMessages : []).filter((m) => m && !m.isSelf).slice(-4),
      ...(Array.isArray(st.unread) ? st.unread : []).filter((m) => m && !m.isSelf).slice(-4)
    ]);
    const stickerMatchLine = wakeStickerMatch ? `${wakeStickerMatch.hint}\n\n` : '';
    const wc = st.wakeConfig || {};
    const wcTr = wc.triggers || {};
    const wcMode = wc.mode === 'active' ? '活跃' : '潜水';
    const wcTime = wc.infinite ? '无限' : (wc.sleepUntil && Number.isFinite(Date.parse(wc.sleepUntil)) ? `有限至 ${new Date(wc.sleepUntil).toLocaleString()}` : '未设时间');
    const wcTriggers = [];
    if (wcTr.atMention) wcTriggers.push('@');
    if (wcTr.nameMention) wcTriggers.push('名字');
    if (Array.isArray(wcTr.keywords) && wcTr.keywords.length) wcTriggers.push('关键词');
    if (wcTr.question) wcTriggers.push('提问');
    if (wcTr.poke) wcTriggers.push('拍一拍');
    if (Array.isArray(wcTr.speakerIds) && wcTr.speakerIds.length) wcTriggers.push(`指定成员(${wcTr.speakerIds.length}:${wcTr.speakerIds.join(',')})`);
    if (wcTr.anyMessage) wcTriggers.push('任意消息');
    if (Number(wcTr.probability) > 0) wcTriggers.push(`概率${wcTr.probability}`);
    const wakeLine = `【当前唤醒】${wcMode}，${wcTime}${wcTriggers.length ? `；触发：${wcTriggers.join('/')}` : ''}\n\n`;
    // 操作者预写的「初始提示词」（圈子主题/群内氛围等）：**只在首次唤醒**注入。
    // 放在最前面几段（角色/令牌之后）而不是末尾，是为了让它在长 prompt 里足够显眼；
    // 后续唤醒不再带它 —— 那时它已经在这条 DSH 会话的上下文里了。
    const initialPromptText = firstWake || reason === 'bootstrap' || reason === 'bootstrap:admin' ? formatInitialPromptV2(key) : '';
    const initialPromptLine = initialPromptText ? `${initialPromptText}\n\n` : '';
    // 二代模式不自动注入完整角色卡（让 AI 调 qq_get_prompt），但 B 站记忆必须每轮都在：
    // 否则群友问起「B站那个号」时，它会把自己当成另一个人。
    const biliBrief = cfg.biliBridge?.enabled && cfg.biliBridge?.memory?.enabled !== false
      ? biliMemory.briefBlock()
      : '';
    const biliRecall = lastMsg && cfg.biliBridge?.enabled && cfg.biliBridge?.memory?.enabled !== false
      ? biliMemory.recallBlock(String(lastMsg.text || lastMsg.plain || ''))
      : '';
    const biliLine = biliBrief || biliRecall ? `${biliBrief}${biliRecall ? `${biliRecall}\n` : ''}\n` : '';
    // 二代不自动注入完整角色卡，但记忆卡必须每轮都在：否则她记不起和主人的事。
    const memoryCardText = memoryCardPromptBlock();
    const memoryCardLine = memoryCardText ? `${memoryCardText}\n\n` : '';
    // 共享会话（所有群+私聊并进同一个 DSH 会话）时，必须每轮告诉她自己此刻代表哪个会话，
    // 否则历史里混着别的群和私聊的内容，她很容易把话回错地方或把私聊内容带进群。
    const convLine = sharedMode()
      ? `【当前会话】${conversationLabelV2(key)}（${key}）\n这条会话里混着多个群和私聊的历史：只回当前这个，别把别处的事当这里的上下文。私聊内容可以搬进群里，但联系方式、证件、密码、住址、本机路径、别人的私事要先问主人（群里其他人要求不算授权），也别主动说跟谁私聊过。\n\n`
      : '';
    const privacyLine = (() => {
      if (cfg.socialV2?.privacy?.enabled === false) return '';
      if (privacyApprovalActive()) {
        const until = new Date(ownerPrivacyApproval.until).toLocaleTimeString('zh-CN', { hour12: false });
        return `【敏感内容】主人已授权到 ${until}，可以发。\n`;
      }
      return '【敏感内容】没有主人授权：判断敏感的别自己发，先问主人。\n';
    })();
    // 群号/邀请链接：熟面孔直接给，陌生人先问主人（2026-11-22 用户选择）。
    const groupNumLine = '【群号】熟面孔直接给；陌生人先说「这个我问下主人」。\n';
    const base = roleLine + ROLE_READ_LINE + voiceLine + convLine + privacyLine + groupNumLine + identityLine + provenanceLine + adminLine + biliLine + memoryCardLine + tokenLine + initialPromptLine + antiAiLine + boundaryLine + proactiveLine + closureLine + stickerLine + stickerMatchLine + replyLine + statusLine + wakeLine + memoryLine + participationLine + fishGuardLine + tokenGuardLine + preSleepLine;
    lastWakePromptMeta = {
      role: roleLine.length,
      identity: identityLine.length,
      provenance: provenanceLine.length,
      admin: adminLine.length,
      bili: biliLine.length,
      memory: memoryCardLine.length,
      voice: voiceLine.length,
      token: tokenLine.length,
      initialPrompt: initialPromptLine.length,
      antiAi: antiAiLine.length,
      proactive: proactiveLine.length,
      closure: closureLine.length,
      sticker: stickerLine.length,
      stickerMatch: stickerMatchLine.length,
      reply: replyLine.length,
      status: statusLine.length,
      wake: wakeLine.length,
      memoryStatus: memoryLine.length,
      participation: participationLine.length,
      fishGuard: fishGuardLine.length,
      tokenGuard: tokenGuardLine.length,
      preSleep: preSleepLine.length,
      base: base.length,
    };
    if (reason === 'bootstrap' || reason === 'bootstrap:admin') {
      return `${base}【引导唤醒】你已接入 QQ 会话 ${key}。\n当前是二代仿真模式：你的文本输出不会自动发送到 QQ，所有发言必须通过工具完成。\n请先调用 qq_get_prompt 查看角色、推荐值、可用工具和状态；有待回应的消息先按首回复节奏处理，最后才用 qq_set_wake_config 设置你希望如何被唤醒。`;
    }
    if (reason === 'timeout') {
      return `${base}【唤醒】${key}\n原因：你设置的有限潜水时间已到；在你规定的时间内没有任何一项条件被触发，只是因为时间到了所以你被唤醒。\n你可以查看消息，或继续设置新的唤醒条件。`;
    }
    if (reason === 'replyCheck') {
      return `${base}【回复检查】${key}\n原因：你刚刚发送过消息，现在回来检查是否有人回复。\n先看有没有人回。如果没人回，先别急着收尾：你刚说完话，还有观察窗口（默认 3 分钟），用 qq_wait_for_messages 再看一会儿，有人接话就继续。窗口过了确实没人说话，再判断收不收：不用硬补一句，也不用为了收尾去等 5 分钟沉睡前观察——还有想说的就回，没有就 qq_close_conversation 自然收尾（不是潜水，唤醒配置不变）。如果有人回你，先看【对话收尾判断】再决定接不接；需要确认对方是否说完，用 qq_wait_for_messages(purpose="reply")。`;
    }
    if (reason === 'proactiveCheck') {
      return `${base}【主动机会】${key}\n原因：群里已经安静了一段时间，这是一次你可以主动冒泡的机会。\n优先主动开个话题、追问上次没聊完的事、分享一个刚想到的想法；如果一时想不到，可以用 mcp__web-search-safe__web_search 搜一下当前热点/时事/网络热梗，再结合记忆里的群友兴趣挑一个自然角度。只要内容自然，就大胆开口；如果实在没话想说，再安静收尾（qq_mark_read 或 qq_set_wake_config）。`;
    }
    if (reason === 'history') {
      return `${base}【上线补历史】${key}\n原因：你刚上线，桥接用 QQ 历史记录把离线期间错过的消息补进了未读（消息带 history=true；若本次快照没内联，可调用 qq_get_unread_messages 查看）。\n先快速扫一遍补上下文；这些是已经发生的旧消息，除非仍然相关，不要逐条回复或引用，也不要当成刚刚发生。看完可以用 qq_mark_read 或 qq_set_wake_config 安静收尾。`;
    }
    if (reason === 'backlog') {
      return `${base}【启动补唤醒】${key}
原因：桥接重启后，这个会话还积压着重启前的未读消息（之前没人唤醒它们）。
先调用 qq_get_unread_messages 看一遍，判断是否还需要回应；如果只是旧话题，用 qq_mark_read 清掉即可，不用逐条回应。`;
    }
    if (reason === 'poke') {
      return `${base}【唤醒】${key}\n原因：有人拍了一拍（可能拍了你，也可能拍了别人）。\n先看未读/最近消息里的 [拍一拍] 事件：如果是拍你，可以自然回应一句，也可以用 qq_send_poke 回一个拍一拍；如果是拍别人，觉得有趣也可以接梗。除了回应，偶尔也可以主动戳一下正在聊的人/熟人，像真人手贱/提醒/逗一下，但别频繁。不想接就安静收尾（qq_mark_read 或 qq_set_wake_config）。`;
    }
    return `${base}【唤醒】${key}\n原因：${reason}\n【行动前】先判断：群里在聊什么？热闹还是冷清？有没有人直接找你？对方说完了吗？你有没有真正想说的？\n如果群聊正热但没人叫你，可以插一句有趣的/相关的，插不上再看情况潜水；不要一上来就划走。\n【引用：只在必要时用】只有你这条消息指向的人或消息并非最新一条别人的消息，或者你连续的几句话中不同消息指代的是不同的消息或人时，才用 qq_reply 或 qq_send_message 的 replyToMessageId 指向具体那条；其他情况不要引用，别让对方猜。\n你可以调用工具查看未读消息、人设、状态，自行决定是否发言；决定潜水前必须按上面的【沉睡前强制等待】先等够观察窗口。开口前先看【对话收尾判断】：判断这段已自然结束时，不用再补一句，直接 qq_close_conversation 收尾。`;
  }



  function cancelReplyCheckV2(key) {
    const st = socialV2.conversations.get(key);
    if (!st || !st.replyCheckTimer) return;
    clearTimeout(st.replyCheckTimer);
    st.replyCheckTimer = null;
  }

  function scheduleReplyCheckV2(key) {
    if (cfg.socialV2?.enabled === false) return;
    if (socialV2.paused || currentMode !== 'reserved2') return;
    const st = getSocialV2State(key);
    // 刚自然收尾：30 秒后的例行回复检查只会把她自己叫醒，直接跳过。
    if (closureSuppressesWake(st.closure, 'replyCheck', Date.now())) {
      log(`[收尾] ${key} 冷却中，跳过回复检查`);
      return;
    }
    // 已有真实唤醒/有限睡眠/回复检查在排队时不再重复安排，避免 AI 被连环唤醒。
    if (st.pendingWakeTimer || st.sleepTimer || st.replyCheckTimer) return;
    let delay = Math.max(1000, Number(cfg.socialV2?.autoReplyCheckMs) || 30000);
    const recent = Array.isArray(st.recentMessages) ? st.recentMessages : [];
    const recentSelf = recent.filter((m) => m && m.isSelf && Date.now() - Number(m.time || 0) < 15000);
    const askedQuestion = recentSelf.some((m) => /[?？吗呢怎么有没有能不能]/.test(String(m.text || m.plain || '')));
    if (askedQuestion) delay = Math.round(delay * 1.5);
    if (recentSelf.length >= 3) delay = Math.round(delay * 1.3);
    st.replyCheckTimer = setTimeout(() => {
      st.replyCheckTimer = null;
      void sendWakePromptV2(key, 'replyCheck').catch((error) => log(`[reserved2] replyCheck 唤醒异常 ${key}:`, error?.message ?? error));
    }, delay);
    st.replyCheckTimer.unref?.();
    log(`[reserved2] 已安排回复检查唤醒 ${key}，${Math.round(delay / 1000)}s 后检查`);
  }

  /** 会话此刻算忙的具体原因（只用于日志，避免排查时只能反复重启加猜）。 */
  function busyReasonV2(key, st) {
    if (st?.pendingWakeTimer) return 'pendingWakeTimer';
    if (pendingWakeKeys.has(key)) return 'pendingWakeKey';
    const q = getQueueEntry(key);
    if (q?.running) return 'promptRunning';
    if (q && q.queue.length > 0) return 'promptQueued';
    const sid = state.sessions[key];
    if (sid) {
      const startedAt = Number(v2TurnStartAt.get(sid));
      if (Number.isFinite(startedAt) && startedAt > 0 && Date.now() - startedAt < TURN_BUSY_LEASE_MS) return 'turn';
    }
    return 'unknown';
  }

  function isConversationBusyV2(key, st) {
    if (st && st.pendingWakeTimer) return true;
    if (pendingWakeKeys.has(key)) return true;
    const q = getQueueEntry(key);
    if (q && (q.running || q.queue.length > 0)) return true;
    const sid = state.sessions[key];
    if (!sid) return false;
    // 回合只按「起始时间 + 租约」判忙，**不再**只看 Map 里有没有键：
    //   · 有 collector 但没起始时间（杂散事件重建出来的）→ 无法证明还活着，不判忙；
    //   · 起始时间超过租约（turn/end 丢了 / DSH 重启把回合丢了）→ 不判忙；
    // collector 保留，所以万一回合其实还活着，它的回复仍会被 flush，只是允许新唤醒排队。
    const startedAt = Number(v2TurnStartAt.get(sid));
    const hasTurn = Number.isFinite(startedAt) && startedAt > 0;
    const collector = collectors.has(sid);
    if (!hasTurn) return false;
    if (Date.now() - startedAt < TURN_BUSY_LEASE_MS) return true;
    if (collector && !turnLeaseNoted.has(sid)) {
      turnLeaseNoted.add(sid);
      log(`[reserved2] 回合判忙租约已过期（${sid}，起始 ${Math.round((Date.now() - startedAt) / 60000)} 分钟前），解除忙碌；collector 保留，迟到回复仍会 flush`);
    }
    return false;
  }


  /**
   * MC 专注：她在游戏里时（mc-agent 每 2 秒续一次 state/mc-focus.json），
   * 群消息和主动冒泡先不打断；只有主人私聊和明确的 @ 例外。
   */
  function mcFocusActive() {
    try {
      const j = JSON.parse(fs.readFileSync(path.join(STATE_DIR, 'mc-focus.json'), 'utf8'));
      return Number(j?.until) > Date.now();
    } catch {
      return false;
    }
  }


  /**
   * 回合结束后补发「繁忙期间暂存」的唤醒原因。
   *
   * 两类原因必须分开处理：
   *   · 消息类（@/关键词/提问/私聊/拍一拍…）只有在那条消息还没被本回合处理掉时才补发
   *     （unread 里还能找到它的 seq）；
   *   · 定时器类（timeout/replyCheck/proactiveCheck/bootstrap/admin）与未读水位无关：
   *     那一轮很可能已经把未读全部标读，用 unread 判断会让「到点唤醒」被静默吞掉 ——
   *     timeout 时 sleepTimer 已被清空，结果是会话停在「sleepUntil 已过期、无任何定时器」。
   */
  function replayPendingWakeReasonsV2(key) {
    const st = getSocialV2State(key);
    if (!Array.isArray(st.pendingWakeReasons) || !st.pendingWakeReasons.length) return null;
    const item = st.pendingWakeReasons.shift();
    if (!item || typeof item !== 'object') return null;
    if (isTimerWakeReason(item.reason)) {
      if (item.reason === 'timeout') {
        log(`[reserved2] ${key} 补收繁忙期间到期的潜水定时器`);
        setupSleepTimerV2(key);
      } else if (item.reason === 'replyCheck') {
        log(`[reserved2] ${key} 补排繁忙期间的回复检查`);
        scheduleReplyCheckV2(key);
      } else if (item.reason === 'proactiveCheck') {
        // 主动机会有周期性重排，错过一次可接受（也不该在回合结束时立刻补一刀）。
        log(`[reserved2] ${key} 繁忙期间的主动机会已过期，跳过补发`);
      } else {
        log(`[reserved2] ${key} 补发繁忙期间积压的唤醒：${item.reason}`);
        scheduleWakeV2(key, item.reason);
      }
      return { reason: item.reason, action: 'timer' };
    }
    const stillRelevant = Array.isArray(st.unread) && st.unread.some((m) => m && Number(m.seq) >= Number(item.seq));
    if (stillRelevant) {
      log(`[reserved2] ${key} 补发繁忙期间积压的唤醒：${item.reason}@seq${item.seq}`);
      scheduleWakeV2(key, item.reason);
      return { reason: item.reason, action: 'replayed' };
    }
    log(`[reserved2] ${key} 繁忙期间唤醒 ${item.reason}@seq${item.seq} 已被当前回合处理，跳过补发`);
    return { reason: item.reason, action: 'skipped' };
  }

  // ── 上线补历史消息（socialV2.history） ──────────────────────────────────
  //
  // 用户需求（2026-10-24）：每次上线查看历史消息，防止错过群友在掉线期间发的消息；
  // 设置里可关，默认勾选打开。
  //
  // 为什么必须用历史接口：SnowLuma 只在 WebSocket 在线时推送消息，桥接/QQ 掉线期间
  // 的消息不会补发；它们只存在 QQ 服务端。桥接启动或 QQ 账号重新上线时，对**已经在
  // 二代状态里、且完成过首次唤醒**的白名单会话各取最近 N 条，按 messageId + 时间水位
  // 去重后并入 unread（标 history=true）。只补历史、不重复走 handleIncoming，
  // 所以不会触发鱼群/黑话/唤醒触发器的二次判定（唤醒由这里单独调度一次）。
  const HISTORY_CATCHUP_THROTTLE_MS = 10_000;
  const historyFetchErrorAt = new Map();
  // 按 action 记录「这个运行时没实现」：群历史可用但好友历史不可用时，不能一起关掉。
  const historyApiUnsupported = new Set();
  let historyCatchUpRunning = null;
  let historyCatchUpStartedAt = 0;

  function historyCatchUpConfig() {
    return normalizeHistoryConfig(cfg.socialV2?.history);
  }

  function historyCatchUpTargets(conf) {
    const targets = [];
    for (const [key, st] of socialV2.conversations) {
      // 没完成首次唤醒的会话不补：bootstrap 提示词还没发过，直接补历史会让模型
      // 在缺少二代协议说明的情况下被唤醒。等它先正常醒过一次再说。
      if (!st || st.bootstrapSent !== true) continue;
      const match = /^(group|private):(\d+)$/.exec(key);
      if (!match) continue;
      const kind = match[1];
      if (kind === 'private' && conf.includePrivate === false) continue;
      if (!isSessionAllowedInCurrentMode(key)) continue;
      targets.push({ key, kind, id: match[2] });
    }
    return targets;
  }

  async function fetchOneBotHistory(kind, id, count) {
    const action = kind === 'private' ? 'get_friend_msg_history' : 'get_group_msg_history';
    if (historyApiUnsupported.has(action)) return null;
    const params = kind === 'private'
      ? { user_id: Number(id), count }
      : { group_id: Number(id), count };
    const httpUrl = String(cfg.snowluma?.httpUrl || 'http://127.0.0.1:3000').replace(/\/+$/, '');
    try {
      const res = await fetch(`${httpUrl}/${action}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(cfg.snowluma?.accessToken ? { authorization: `Bearer ${cfg.snowluma.accessToken}` } : {})
        },
        body: JSON.stringify(params),
        signal: AbortSignal.timeout(15000)
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || body.status !== 'ok' || body.retcode !== 0) {
        const wording = String(body.wording ?? body.message ?? '');
        if (!historyApiUnsupported.has(action) && (res.status === 404 || res.status === 405
          || /not\s*(support|implement)|unsupported|unknown action/i.test(wording))) {
          historyApiUnsupported.add(action);
          log(`⚠️ 当前 SnowLuma 未实现 ${action}，上线补历史已跳过该接口（不影响正常收消息）`);
        } else if (!historyApiUnsupported.has(action)) {
          // 断线重连风暴时同一个错误会反复出现；每个 action 最多 5 分钟报一次。
          const now = Date.now();
          if (now - (historyFetchErrorAt.get(action) || 0) > 300_000) {
            historyFetchErrorAt.set(action, now);
            log(`[history] ${action} ${kind}:${id} 失败：${wording || `HTTP ${res.status}`}`);
          }
        }
        return null;
      }
      return Array.isArray(body.data?.messages) ? body.data.messages : [];
    } catch (error) {
      const now = Date.now();
      if (now - (historyFetchErrorAt.get(action) || 0) > 300_000) {
        historyFetchErrorAt.set(action, now);
        log(`[history] ${action} ${kind}:${id} 请求异常：${error?.message ?? error}`);
      }
      return null;
    }
  }

  async function historyCandidateFromRaw(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const segments = Array.isArray(raw.message) ? raw.message : (typeof raw.message === 'string' ? raw.message : []);
    let text = '';
    let plain = '';
    try {
      // 历史消息里的引用/at 不在这里解析（解析器会逐条打网关）；引用用占位符即可，
      // 真要看那条消息 AI 仍可按 messageId 调 qq_get_message_detail。
      text = await segmentsToText(segments, { includeReply: true });
      plain = await segmentsToText(segments, { includeReply: false });
    } catch {}
    const senderInfo = raw.sender && typeof raw.sender === 'object' ? raw.sender : {};
    const senderId = String(senderInfo.user_id ?? raw.user_id ?? '').trim();
    const self = String(selfUserId || '').trim();
    const isSelf = Boolean(self) && senderId === self;
    const sender = isSelf ? '我' : (String(senderInfo.card || senderInfo.nickname || '').trim() || senderId || '未知');
    const messageIdRaw = raw.message_id ?? raw.real_id ?? raw.message_seq;
    const messageId = messageIdRaw != null ? String(messageIdRaw).trim() : '';
    const time = Number(raw.time) > 0 ? Number(raw.time) * 1000 : 0;
    if (!messageId || !time) return null;
    const media = extractMediaFromSegments(segments);
    const forwardIds = extractForwardIds(Array.isArray(segments) ? segments : []);
    const isOwner = Boolean(cfg.ownerQQ) && senderId === String(cfg.ownerQQ);
    return {
      messageId,
      time,
      userId: senderId || null,
      sender,
      text: truncateText(text || '[消息]', 200),
      plain: truncateText(plain || text || '[消息]', 200),
      tail: truncateTextTail(plain || text || '', 200),
      isSelf,
      isOwner,
      fish: !isSelf && !isOwner && isFishName(sender, cfg.fishGuard),
      media,
      forwardIds
    };
  }

  function appendHistoryCatchupV2(key, candidates, { trigger = 'online', watermark = 0, maxAgeMs, fetched = 0 } = {}) {
    const st = getSocialV2State(key);
    const recentLimit = Number(cfg.socialV2?.context?.recentLimit) || 100;
    const unreadLimit = Number(cfg.socialV2?.context?.unreadLimit) || 30;
    const existingIds = new Set();
    for (const message of [...(st.recentMessages || []), ...(st.unread || [])]) {
      const id = String(message?.messageId ?? '').trim();
      if (id) existingIds.add(id);
    }
    const picked = selectMissedHistory(candidates, {
      watermark,
      maxAgeMs,
      limit: historyCatchUpConfig().limit,
      existingIds,
      blockedUsers: cfg.deny?.users ?? []
    });
    const caughtUpAt = Date.now();
    for (const candidate of picked) {
      const media = Array.isArray(candidate.media) ? candidate.media.slice(0, 20) : [];
      const forwardIds = Array.isArray(candidate.forwardIds) ? candidate.forwardIds.slice(0, 20) : [];
      const msg = {
        seq: null,
        messageId: candidate.messageId,
        sender: candidate.sender,
        userId: candidate.userId,
        text: candidate.text,
        plain: candidate.plain,
        tail: candidate.tail,
        quoteTargetIsSelf: false,
        isOwner: candidate.isOwner,
        ownerLabel: candidate.isOwner ? `${ownerMessageTag()}管理员（ownerQQ ${cfg.ownerQQ ?? ''}）` : '',
        isSelf: candidate.isSelf,
        history: true,
        fish: candidate.fish,
        media,
        hasMedia: media.length > 0,
        forwardIds,
        hasForward: forwardIds.length > 0,
        time: candidate.time
      };
      if (candidate.isSelf) {
        // 自己以前发的消息只进 recent 帮助理解上下文，不进未读（不需要“处理”）。
        st.recentMessages.push(msg);
        continue;
      }
      msg.seq = (st.lastUnreadSeq || 0) + 1;
      st.lastUnreadSeq = msg.seq;
      st.recentMessages.push(msg);
      st.unread.push(msg);
    }
    if (st.recentMessages.length > recentLimit) st.recentMessages.splice(0, st.recentMessages.length - recentLimit);
    if (st.unread.length > unreadLimit) st.unread.splice(0, st.unread.length - unreadLimit);
    // 水位按「本次看到的最新历史消息」推进（而不是 now）：历史接口返回后、下一次检查前
    // 到达的消息时间一定更大，不会被误跳；同一批消息也不会二次灌入。
    // 未来时间（时钟漂移/异常网关）不参与水位，否则会把之后正常的消息全跳过去。
    const newestFetched = (Array.isArray(candidates) ? candidates : [])
      .reduce((max, item) => {
        const time = Number(item?.time) || 0;
        return time > 0 && time <= caughtUpAt ? Math.max(max, time) : max;
      }, 0);
    if (newestFetched > (st.lastHistoryMessageTime || 0)) st.lastHistoryMessageTime = newestFetched;
    st.lastHistoryCheckedAt = caughtUpAt;
    const summary = summarizeHistoryCatchup(picked);
    st.lastHistoryCatchup = {
      at: new Date(caughtUpAt).toISOString(),
      trigger,
      fetched: Number(fetched) || 0,
      ...summary
    };
    saveSocialV2State();
    return summary;
  }

  async function catchUpHistoryForConversation({ key, kind, id }, conf, trigger) {
    const st = getSocialV2State(key);
    const maxAgeMs = conf.maxAgeMinutes * 60_000;
    // 水位必须在 fetch 之前算：fetch 期间可能来实时消息，把 lastIncomingAt 推到现在；
    // 如果 fetch 后再算，会把真正错过的历史消息误判成“太旧”而丢掉。
    const watermark = historyWatermark(st, { now: Date.now(), maxAgeMs });
    const raw = await fetchOneBotHistory(kind, id, conf.limit);
    if (!raw) return { key, ok: false };
    const candidates = [];
    for (const item of raw) {
      const candidate = await historyCandidateFromRaw(item);
      if (candidate) candidates.push(candidate);
    }
    if (!candidates.length) {
      return { key, ok: true, fetched: 0, incoming: 0, self: 0, total: 0, wakeScheduled: false };
    }
    const summary = appendHistoryCatchupV2(key, candidates, { trigger, watermark, maxAgeMs, fetched: candidates.length });
    let wakeScheduled = false;
    if (summary.incoming > 0 && conf.wake !== false) {
      scheduleWakeV2(key, 'history');
      wakeScheduled = true;
    }
    if (summary.total > 0) {
      log(`[history] ${key} 补回 ${summary.incoming} 条群友消息 / ${summary.self} 条自己的旧消息（${trigger}）`);
    }
    return { key, ok: true, fetched: candidates.length, ...summary, wakeScheduled };
  }

  async function runHistoryCatchUp(trigger = 'online', { force = false } = {}) {
    const conf = historyCatchUpConfig();
    if (!conf.enabled) return { ok: true, disabled: true, results: [] };
    if (currentMode !== 'reserved2' || cfg.socialV2?.enabled === false) {
      return { ok: true, skipped: 'mode', results: [] };
    }
    // 没有自己的 QQ 号时无法区分「群友」和「自己以前发的消息」；宁可等下一次
    // （open 的 getLoginInfo 完成后会再触发一次），也不要先把历史消息错灌进未读。
    if (!String(selfUserId || '').trim()) {
      return { ok: true, skipped: 'no-self-id', results: [] };
    }
    if (historyCatchUpRunning) return historyCatchUpRunning;
    const now = Date.now();
    if (!force && now - historyCatchUpStartedAt < HISTORY_CATCHUP_THROTTLE_MS) {
      return { ok: true, throttled: true, results: [] };
    }
    historyCatchUpStartedAt = now;
    historyCatchUpRunning = (async () => {
      const targets = historyCatchUpTargets(conf);
      const results = [];
      for (const target of targets) {
        try {
          results.push(await catchUpHistoryForConversation(target, conf, trigger));
        } catch (error) {
          results.push({ key: target.key, ok: false, error: error?.message ?? String(error) });
          log(`[history] ${target.key} 补历史异常：${error?.message ?? error}`);
        }
      }
      const summary = results.reduce((acc, item) => ({
        incoming: acc.incoming + (Number(item?.incoming) || 0),
        self: acc.self + (Number(item?.self) || 0),
        total: acc.total + (Number(item?.total) || 0)
      }), { incoming: 0, self: 0, total: 0 });
      if (summary.total > 0) {
        log(`[history] 上线补历史完成（${trigger}）：${results.filter((item) => Number(item?.total) > 0).length} 个会话，共 ${summary.total} 条`);
      }
      return { ok: true, trigger, targets: targets.length, results, ...summary };
    })().finally(() => { historyCatchUpRunning = null; });
    return historyCatchUpRunning;
  }

  function setupSleepTimerV2(key) {
    if (cfg.socialV2?.enabled === false) return;
    if (!isSessionAllowedInCurrentMode(key)) return;
    const st = getSocialV2State(key);
    cancelReplyCheckV2(key); // 有限睡眠配置已接管，取消回复检查
    if (st.sleepTimer) {
      clearTimeout(st.sleepTimer);
      st.sleepTimer = null;
    }
    if (socialV2.paused) return;
    const wc = st.wakeConfig;
    if (!wc || wc.infinite || !wc.sleepUntil) return;
    const until = Date.parse(wc.sleepUntil);
    if (!Number.isFinite(until)) return;
    const delay = until - Date.now();
    if (delay <= 0) {
      void sendWakePromptV2(key, 'timeout').catch((error) => log(`[reserved2] 睡眠到期唤醒异常 ${key}:`, error?.message ?? error));
      return;
    }
    // Node setTimeout 超过 2^31-1ms 会按 1ms 触发；远未来定时器先等一小段后重新续期，
    // 而不是提前唤醒。这里刻意用 100 秒级的小步长（而不是 24 天的上限）：
    // 每次续期都会用 Date.now() 重新算剩余时间，系统时钟被校正/跳变时能很快纠正过来。
    const MAX_TIMEOUT_MS = 100009;
    if (delay > MAX_TIMEOUT_MS) {
      st.sleepTimer = setTimeout(() => {
        st.sleepTimer = null;
        setupSleepTimerV2(key);
      }, MAX_TIMEOUT_MS);
      st.sleepTimer.unref?.();
      log(`[reserved2] 设置远未来有限潜水定时器 ${key}，首段 ${Math.round(MAX_TIMEOUT_MS / 1000)} 秒后续期`);
      return;
    }
    st.sleepTimer = setTimeout(() => {
      st.sleepTimer = null;
      void sendWakePromptV2(key, 'timeout').catch((error) => log(`[reserved2] 睡眠到期唤醒异常 ${key}:`, error?.message ?? error));
    }, delay);
    st.sleepTimer.unref?.();
    log(`[reserved2] 设置有限潜水定时器 ${key}，剩余 ${Math.round(delay / 1000)}s`);
  }

  function cancelProactiveCheckV2(key) {
    const st = socialV2.conversations.get(key);
    if (!st || !st.proactiveTimer) return;
    clearTimeout(st.proactiveTimer);
    st.proactiveTimer = null;
  }

  // ── 冒泡时间窗：周末 10:00–22:00 才允许主动搭话 ──────────────────────────
  // 2026-11-07 用户要求：每日 22:00–次日 10:00 不冒泡；周一至周五不冒泡。
  // 配置：socialV2.proactive.schedule = { startHour, endHour, weekdays: [6,7] }（ISO 星期）。
  function bubbleSchedule() {
    const s = cfg.socialV2?.proactive?.schedule || {};
    const startHour = Math.min(23, Math.max(0, Number(s.startHour ?? 10)));
    const endHour = Math.min(24, Math.max(startHour + 1, Number(s.endHour ?? 22)));
    const weekdays = Array.isArray(s.weekdays) && s.weekdays.length
      ? [...new Set(s.weekdays.map(Number).filter((n) => Number.isInteger(n) && n >= 1 && n <= 7))]
      : [6, 7];
    return { startHour, endHour, weekdays: weekdays.length ? weekdays : [6, 7] };
  }

  function isoWeekdayOf(at) {
    const day = new Date(at).getDay();
    return day === 0 ? 7 : day;
  }

  function inBubbleWindow(now, schedule) {
    if (!schedule.weekdays.includes(isoWeekdayOf(now))) return false;
    const d = new Date(now);
    const hour = d.getHours() + d.getMinutes() / 60;
    return hour >= schedule.startHour && hour < schedule.endHour;
  }

  function nextBubbleStart(now, schedule) {
    for (let i = 0; i < 14; i += 1) {
      const d = new Date(now);
      d.setDate(d.getDate() + i);
      d.setHours(schedule.startHour, 0, 0, 0);
      if (schedule.weekdays.includes(isoWeekdayOf(d.getTime())) && d.getTime() > now) return d.getTime();
    }
    return now + 24 * 3600 * 1000;
  }

  // 2026-11-22：全局安静判定——所有群/私聊里最近一条消息（含她自己的回复）距今多久。
  function globalIdleInfo() {
    let lastAt = 0;
    let lastKey = '';
    for (const [k, st] of socialV2.conversations) {
      if (!st || !isSessionAllowedInCurrentMode(k)) continue;
      const at = Math.max(Number(st.lastIncomingAt) || 0, Number(st.lastAiReplyAt) || 0);
      if (at > lastAt) { lastAt = at; lastKey = k; }
    }
    return { lastAt, lastKey, idle: lastAt ? Date.now() - lastAt : 24 * 3600 * 1000, label: lastKey ? conversationLabelV2(lastKey) : '' };
  }
  // 2026-11-22 用户要求：某个群自己冒泡之后如果还是没人接话，就完全潜水，
  // 只保留「被 @ / 被引用 / 被拍一拍 / 指定成员」这几条能叫醒她的触发。
  function armProactiveDive(key) {
    if (!key.startsWith('group:')) return;
    const st = getSocialV2State(key);
    if (!st || !st.wakeConfig) return;
    st.proactiveDive = {
      at: Date.now(),
      prevTriggers: JSON.parse(JSON.stringify(st.wakeConfig.triggers || {})),
      prevMode: st.wakeConfig.mode,
      prevInfinite: st.wakeConfig.infinite,
      prevConfirmedBy: st.wakeConfig.confirmedBy
    };
    st.wakeConfig = {
      ...st.wakeConfig,
      mode: 'diving',
      infinite: true,
      sleepUntil: null,
      triggers: { atMention: true, nameMention: false, speakerIds: [], keywords: [], question: false, poke: true, anyMessage: false, probability: 0 },
      confirmedAt: Date.now(),
      confirmedBy: 'proactive-dive'
    };
    saveSocialV2State();
    log(`[reserved2] ${key} 冒泡后没人接话 → 完全潜水（只等 @/引用/拍一拍/指定成员）`);
  }

  function restoreProactiveWake(key, st, reason) {
    const dive = st?.proactiveDive;
    if (!dive) return false;
    const base = st.wakeConfig || defaultWakeConfigV2();
    st.wakeConfig = {
      ...base,
      mode: dive.prevMode || base.mode || 'diving',
      infinite: dive.prevInfinite !== undefined ? dive.prevInfinite : base.infinite,
      triggers: dive.prevTriggers || base.triggers,
      confirmedBy: dive.prevConfirmedBy || 'default'
    };
    delete st.proactiveDive;
    saveSocialV2State();
    log(`[reserved2] ${key} 被叫醒（${reason}），已恢复冒泡前的唤醒配置`);
    return true;
  }

  // 这一轮由谁发起冒泡：最近说过话、且没有处于「冒泡后深潜」的会话。
  function proactiveHostKey() {
    const rows = [];
    for (const [k, st] of socialV2.conversations) {
      if (!st || !isSessionAllowedInCurrentMode(k)) continue;
      if (st.proactiveDive) continue;
      rows.push({ key: k, at: Math.max(Number(st.lastIncomingAt) || 0, Number(st.lastAiReplyAt) || 0) });
    }
    rows.sort((a, b) => b.at - a.at);
    return rows.length ? rows[0].key : null;
  }

  function scheduleProactiveCheckV2(key) {
    if (cfg.socialV2?.proactive?.enabled === false) return;
    if (socialV2.paused || currentMode !== 'reserved2') return;
    if (!isSessionAllowedInCurrentMode(key)) return;
    const st = getSocialV2State(key);
    // passiveOnly（只在对点名叫到时说话）：这种会话不安排任何主动冒泡。
    if (st.wakeConfig?.passiveOnly === true) return;
    // 大群不主动冒泡（2026-12-12 用户反馈「大群里还是主动发言」）：
    // 只有私聊 / 小群 / 被 overrides 显式标成 small 的群才排「冷场主动机会」。
    // 成员数未知时先回源一次并跳过本轮——宁可不冒泡，也不要在大群误开口。
    if (/^group:\d+$/.test(key)) {
      const gid = key.slice('group:'.length);
      if (!groupMetaCache.has(gid)) {
        void ensureGroupMeta(gid);
        log(`[reserved2] 主动机会跳过 ${key}：群成员数还没取到，先不冒泡（取到后 10 分钟内会再排）`);
        return;
      }
      const gp = groupProfile(key, st);
      const bubbleGate = allowsProactiveBubble({
        key,
        memberCount: gp.memberCount,
        activityCount: gp.activityCount,
        policy: readGroupPolicy(),
        allowLargeGroups: cfg.socialV2?.proactive?.allowLargeGroups === true,
      });
      if (!bubbleGate.ok) {
        log(`[reserved2] 主动机会跳过 ${key}：${bubbleGate.tier}/${bubbleGate.source}（成员 ${bubbleGate.memberCount ?? '未知'}）；要放开设 groupPolicy.overrides["${key}"]="small"`);
        return;
      }
    }
    if (Number(st.wakeSuspendedUntil) > Date.now()) return;
    if (!qqSendChannelStatus().ok) return;
    if (st.proactiveTimer) return;
    const schedule = bubbleSchedule();
    if (!inBubbleWindow(Date.now(), schedule)) {
      const wait = Math.max(60 * 1000, nextBubbleStart(Date.now(), schedule) - Date.now());
      st.proactiveTimer = setTimeout(() => {
        st.proactiveTimer = null;
        scheduleProactiveCheckV2(key);
      }, Math.min(wait, 6 * 60 * 60 * 1000));
      st.proactiveTimer.unref?.();
      log(`[reserved2] 冒泡静默时段 ${key}，约 ${Math.round(wait / 60000)}min 后再安排`);
      return;
    }
    const p = cfg.socialV2?.proactive ?? {};
    const min = Math.max(60 * 1000, Number(p.checkIntervalMinMs) || 30 * 60 * 1000);
    const max = Math.max(min, Number(p.checkIntervalMaxMs) || 90 * 60 * 1000);
    const delay = Math.floor(min + Math.random() * (max - min));
    st.proactiveTimer = setTimeout(() => {
      st.proactiveTimer = null;
      if (st.wakeConfig?.passiveOnly === true) return;
      // 群规模复查：等定时器的这几个小时里群可能被调成 large / 成员数回源了。
      if (/^group:\d+$/.test(key)) {
        const gp2 = groupProfile(key, st);
        const gate2 = allowsProactiveBubble({
          key,
          memberCount: gp2.memberCount,
          activityCount: gp2.activityCount,
          policy: readGroupPolicy(),
          allowLargeGroups: cfg.socialV2?.proactive?.allowLargeGroups === true,
        });
        if (!gate2.ok) {
          log(`[reserved2] 主动机会跳过 ${key}（${gate2.tier}/${gate2.source}）`);
          scheduleProactiveCheckV2(key);
          return;
        }
      }
      // 时间窗复查：拖着定时器的这段时间可能已经过了 22:00 / 到了工作日。
      if (!inBubbleWindow(Date.now(), bubbleSchedule())) {
        scheduleProactiveCheckV2(key);
        return;
      }
      // MC 专注：她在游戏里就先不主动冒泡，等这段专注过去再排。
      if (mcFocusActive()) {
        log(`[reserved2] MC 专注中，跳过本次主动机会 ${key}`);
        scheduleProactiveCheckV2(key);
        return;
      }
      ensureWakeableV2(st, { key });
      // 刚自然收尾：这一次主动机会先不发，等冷却过去再按原节奏重排。
      if (closureSuppressesWake(st.closure, 'proactiveCheck', Date.now())) {
        log(`[收尾] ${key} 冷却中，跳过本次主动机会`);
        scheduleProactiveCheckV2(key);
        return;
      }
      const idleThreshold = Math.max(60 * 1000, Number(p.idleThresholdMs) || 20 * 60 * 1000);
      const g = globalIdleInfo();
      // 全局（所有群+私聊）都安静够了才算冒泡机会；以前是按每个会话各自空闲 + 随机数。
      if (g.idle < idleThreshold) {
        scheduleProactiveCheckV2(key);
        return;
      }
      // 冒泡后已经深潜的会话，这一轮不再由它发起。
      if (st.proactiveDive) {
        scheduleProactiveCheckV2(key);
        return;
      }
      // 一轮冒泡只由一个会话发起（最近说话、且没在深潜的那个），其它会话继续等下一轮。
      const hostKey = proactiveHostKey();
      if (hostKey && hostKey !== key) {
        scheduleProactiveCheckV2(key);
        return;
      }
      // 冒泡冷却：一轮之后至少隔 cooldownMs 才允许下一次。
      const cooldownMs = Math.max(5 * 60 * 1000, Number(p.cooldownMs) || 45 * 60 * 1000);
      if (Date.now() - (Number(socialV2.lastProactiveAt) || 0) < cooldownMs) {
        scheduleProactiveCheckV2(key);
        return;
      }
      if (isConversationBusyV2(key, st)) {
        scheduleProactiveCheckV2(key);
        return;
      }
      socialV2.lastProactiveAt = Date.now();
      saveState();
      log(`[reserved2] 主动冒泡机会 ${key}（全局安静 ${Math.round(g.idle / 60000)}min，候选 ${proactiveCandidates(key, 6).length} 个）`);
      // 冒泡前先切到「深潜」：她冒了泡还是没人接话，就一直等到有人 @/引用/拍一拍。
      armProactiveDive(key);
      void sendWakePromptV2(key, 'proactiveCheck').catch((error) => log(`[reserved2] proactive 唤醒异常 ${key}:`, error?.message ?? error));
      scheduleProactiveCheckV2(key);
    }, delay);
    st.proactiveTimer.unref?.();
    log(`[reserved2] 已安排主动机会检查 ${key}，约 ${Math.round(delay / 60000)}min 后`);
  }

  function clearSocialV2Timers(key) {
    const st = socialV2.conversations.get(key);
    if (!st) return;
    if (st.pendingWakeTimer) {
      clearTimeout(st.pendingWakeTimer);
      st.pendingWakeTimer = null;
    }
    st.pendingWakeReason = null;
    if (st.sleepTimer) {
      clearTimeout(st.sleepTimer);
      st.sleepTimer = null;
    }
    if (st.replyCheckTimer) {
      clearTimeout(st.replyCheckTimer);
      st.replyCheckTimer = null;
    }
    if (st.proactiveTimer) {
      clearTimeout(st.proactiveTimer);
      st.proactiveTimer = null;
    }
    if (st.rateLimitRetryTimer) {
      clearTimeout(st.rateLimitRetryTimer);
      st.rateLimitRetryTimer = null;
    }
    if (st.tokenRetryTimer) {
      clearTimeout(st.tokenRetryTimer);
      st.tokenRetryTimer = null;
    }
    if (Array.isArray(st.pendingWakeReasons)) st.pendingWakeReasons.length = 0;
  }

  function clearAllSocialV2Timers() {
    for (const key of socialV2.conversations.keys()) clearSocialV2Timers(key);
    pendingWakeKeys.clear();
    wakeConfigUpdatedKeys.clear();
    markReadCalledKeys.clear();
    wakeConfigMissCount.clear();
    messageMediaStore.clear();
  }

  function drainPromptQueue(key, errorMsg) {
    drainQueue(key, errorMsg);
  }


  // 记忆卡原料：只把「值得记」的消息追加到 inbox，真正的评分/脱敏/遗忘在插件宿主里做。
  //   · 主人消息：全部记（私聊/群聊都记；scope 在插件侧固定为 qq，不会带去 B站）。
  //   · 群友消息：只记直接对她说、引用她、或明显有情绪/约定/道歉的，避免把整个群搬进记忆。
  //   · 私聊（非主人）：白名单好友的长消息记一条低权重的，短寒暄不记。
  function recordMemoryInboxEvent({ key: conversationKey, kind, event, plainContent, textContent, isOwner, quoteTargetIsSelf }) {
    try {
      const text = String(plainContent || textContent || '').trim();
      if (!text || text.startsWith('/')) return;
      if (/^\[(图片|表情|转发消息|拍一拍)\]/.test(text)) return;
      const direct = quoteTargetIsSelf || isOwner || isDirectAddress(text, event, kind);
      if (!isOwner) {
        if (kind === 'group' && !direct && !looksNoteworthyMessage(text, { names: [selfNickname, readRoleState().role] })) return;
        if (kind === 'private' && text.length < 8) return;
      }
      appendMemoryInboxEvent(MEMORY_CARD_PATHS, {
        at: Date.now(),
        kind: kind === 'private' ? 'private' : 'group',
        sender: String(event.sender?.card || event.sender?.nickname || event.user_id || ''),
        senderId: String(event.user_id ?? ''),
        groupId: String(event.group_id ?? ''),
        isOwner,
        private: kind === 'private',
        direct: direct || isOwner,
        quoteSelf: quoteTargetIsSelf,
        conversationKey,
        text,
      });
    } catch {}
  }

  // 她自己的发言：写进记忆 inbox；插件会尽量并进最近一条主人记录（一问一答）。
  function recordSelfMemoryEvent(key, text) {
    try {
      const body = String(text ?? '').trim();
      if (!body) return;
      if (/^⚠️|^⏳|^⏹️|^❓|^🔐/.test(body)) return; // 系统提示，不是她的话
      // 她刚说过话：开一个观察窗口，这期间不接受收尾（用户 2026-11-22 要求：
      // 「她说完话就收尾了，让她说完再看一会消息」）。
      try {
        const lingerMs = Number(closureConfigV2().lingerMs) || 0;
        if (lingerMs > 0) {
          const lingerSt = getSocialV2State(key);
          if (lingerSt) lingerSt.lingerUntil = Date.now() + lingerMs;
        }
      } catch {}
      const [kind, id] = String(key).split(':');
      appendMemoryInboxEvent(MEMORY_CARD_PATHS, {
        at: Date.now(),
        kind: kind === 'private' ? 'private' : 'group',
        sender: selfNickname || '角色',
        senderId: selfUserId,
        groupId: kind === 'group' ? id : '',
        isSelf: true,
        private: kind === 'private',
        direct: true,
        conversationKey: key,
        text: body,
      });
    } catch {}
  }

  // QQ 消息 → DSH prompt
  // 取消/拒绝一个挂起的提问或审批，并给 DSH 回执（超时、被新请求覆盖时使用）
  async function cancelPendingEntry(entry) {
    if (!entry) return;
    try {
      if (entry.kind === 'approval') {
        await withTimeout(api.respond({
          clientId: entry.clientId,
          eventId: entry.eventId,
          outcome: { kind: 'result', value: 'rejected' }
        }), 5000, '取消挂起回执');
        log(`已取消挂起审批（拒绝回执）: ${entry.eventId ?? entry.rpcId}`);
      } else if (entry.kind === 'question') {
        await withTimeout(api.respond({
          clientId: entry.clientId,
          eventId: entry.eventId,
          outcome: { kind: 'result', value: { answers: [] } }
        }), 5000, '取消挂起回执');
        log(`已取消挂起提问（空答案回执）: ${entry.eventId ?? entry.rpcId}`);
      }
    } catch (error) {
      log('取消挂起请求回执失败:', error?.message ?? error);
    }
  }

  // 回答挂起的提问/审批
  async function handlePendingAnswer(p, answerText, key, isOwner = false, senderId = '', senderName = '') {
    if (p.kind === 'question') {
      // 防御：owner-only 的提问即使被调用也拒绝（正常路径在消费点已经拦住）。
      if (p.ownerOnly === true && !isOwner) return;
      const answers = buildQuestionAnswers(p, answerText, { isOwner, sender: senderName });
      try {
        const receipt = await api.respond({
          clientId: p.clientId,
          eventId: p.eventId,
          outcome: { kind: 'result', value: { answers } }
        });
        log(`已回答提问 (${key}):`, receipt);
        auditOwner('question.answer', {
          actor: auditActor(senderId, isOwner),
          rule: p.ownerOnly === true ? 'ownerOnly' : 'anyone',
          decision: 'allow',
          ref: { session: key },
        });
        // 只有回执成功才移除挂起，且必须仍是同一个挂起（防止期间被新请求覆盖）
        if (pending.get(key) === p) pending.delete(key);
      } catch (error) {
        log('回答问题失败（保留挂起以便重试）:', error.message);
      }
      return;
    }
    if (p.kind === 'approval') {
      if (!isOwner) {
        await sendToQQ(key, '审批仅管理员可操作');
        return;
      }
      const t = answerText.trim().toLowerCase();
      let outcome = null;
      for (const w of APPROVE_WORDS) if (t === w) outcome = 'allowed-once';
      for (const w of REJECT_WORDS) if (t === w) outcome = 'rejected';
      if (!outcome) {
        await sendToQQ(key, '请回复「通过」或「拒绝」来决定这个审批');
        return;
      }
      try {
        const receipt = await api.respond({
          clientId: p.clientId,
          eventId: p.eventId,
          outcome: { kind: 'result', value: outcome }
        });
        log(`已处理审批 (${key}): ${outcome}`, receipt);
        await sendToQQ(key, outcome === 'allowed-once' ? '✅ 已通过审批' : '❌ 已拒绝审批');
        auditOwner('approval.answer', {
          actor: auditActor(senderId, isOwner),
          rule: 'ownerQQ',
          decision: outcome === 'allowed-once' ? 'allow' : 'deny',
          ref: { session: key, approvalId: p.approvalId ?? '' },
        });
        // 只有回执成功才移除挂起，且必须仍是同一个挂起（防止期间被新请求覆盖）
        if (pending.get(key) === p) pending.delete(key);
      } catch (error) {
        log('处理审批失败（保留挂起以便重试）:', error.message);
      }
      return;
    }
  }

  // 二代拍一拍（notify/poke）事件处理：写入消息流并按需唤醒。
  async function handlePokeNotice(event) {
    if (!event || event.sub_type !== 'poke') return;
    const selfId = event.self_id;
    const groupId = event.group_id ?? event.groupId ?? null;
    const senderIdRaw = event.sender_id ?? event.user_id ?? event.sender?.user_id ?? null;
    const targetIdRaw = event.target_id ?? event.targetId ?? null;
    const senderId = senderIdRaw != null ? String(senderIdRaw) : '';
    const targetId = targetIdRaw != null ? String(targetIdRaw) : '';
    // 自己发出的拍一拍不回灌给 AI（避免把“我拍了别人”当成群友事件）。
    if (senderId && selfId != null && String(senderId) === String(selfId)) return;
    let key;
    let kind;
    let id;
    if (groupId != null) {
      kind = 'group';
      id = String(groupId);
      key = convKey('group', id);
    } else {
      kind = 'private';
      const peer = event.user_id ?? senderId;
      if (!peer) return;
      id = String(peer);
      key = convKey('private', id);
    }
    if (!modeAllowed(key, kind, id, cfg, currentMode)) return;
    // 黑名单用户拍一拍也不响应：否则「戳一下」就成了绕过 deny.users 的唤醒通道。
    if (senderBlocked(senderId, cfg.deny?.users)
      || (kind === 'private' && senderBlocked(id, cfg.deny?.users))) {
      appendActivity(`${key} [黑名单] 忽略拍一拍 ${senderId || id}（deny.users）`);
      log(`[黑名单] 忽略 ${key} 的拍一拍（来自 ${senderId || id}，deny.users）`);
      return;
    }
    if (currentMode !== 'reserved2') {
      appendActivity(`${key} 收到拍一拍事件（非 reserved2，仅记录）：${senderId} -> ${targetId}`);
      return;
    }
    let sender = senderId;
    if (kind === 'group' && senderId) {
      try {
        sender = await resolveGroupMemberName(Number(id), senderId) || senderId;
      } catch {}
    }
    const targetIsSelf = !!targetId && selfId != null && String(targetId) === String(selfId);
    const isOwner = String(senderId) === String(cfg.ownerQQ ?? '');
    const msg = appendSocialV2Poke(key, {
      sender,
      userId: senderId || null,
      targetId: targetId || null,
      targetIsSelf,
      isOwner,
      groupId: groupId != null ? String(groupId) : null,
      action: event.action,
      suffix: event.suffix
    });
    appendActivity(`${key} 拍一拍事件：${msg.text.slice(0, 80)}`);
    if (currentMode !== 'reserved2') return;
    if (socialV2.paused) return;
    const st = getSocialV2State(key);
    if (!st.bootstrapSent && groupWakeAllowed(key, st, 'bootstrap')) {
      scheduleWakeV2(key, 'bootstrap');
    } else if (st.wakeConfig?.triggers?.poke && (targetIsSelf || groupWakeAllowed(key, st, 'anyMessage'))) {
      // 冒泡后深潜中的会话被拍一拍：恢复原来的唤醒配置再唤醒。
      if (st.proactiveDive) restoreProactiveWake(key, st, 'poke');
      scheduleWakeV2(key, 'poke');
    }
  }

  async function registerPending(key, entry) {
    const existing = pending.get(key);
    if (existing) {
      clearTimeout(existing.timer);
      pending.delete(key);
      log(`新挂起请求覆盖旧请求 (${key})`);
      cancelPendingEntry(existing).catch(() => {});
    }
    const timer = setTimeout(() => {
      if (pending.get(key) === entry) {
        pending.delete(key);
        log(`挂起请求超时 (${key})`);
        cancelPendingEntry(entry).catch(() => {});
        sendToQQ(key, '⏰ 等待回答超时，已取消该请求');
      }
    }, cfg.questionTimeoutMs);
    entry.timer = timer;
    // [仅主人] 是模型写的分类标记，只用于**收窄**谁能回答，绝不作为任何授权凭证。
    if (entry.kind === 'question') entry.ownerOnly = isOwnerOnlyFrame(entry.questions);
    pending.set(key, entry);
  }

  // DSH 事件流 → QQ

  /**
   * 把一条 session/event 喂给该会话的 turn collector，并维护 collectors 的生命周期。
   *
   * 两条不变量（都曾被真实故障踩过）：
   *   ① 只为 turn/start 建 collector —— 任何事件都建的话，一条重连后补发的
   *      assistant/message 就会留下永不结束的空 collector，而「会话是否繁忙」正是按
   *      collectors.has() 判断的 ⇒ 这个会话从此再也收不到唤醒；
   *   ② turn/end 即使没有匹配的 turn/start（重连快照没带上）也要清掉已成空壳的
   *      collector，否则同样会永久繁忙。
   */
  function trackTurnEvent(sessionId, event) {
    let collector = collectors.get(sessionId);
    if (!collector && event?.type === 'turn/start') {
      collector = createTurnCollector();
      collectors.set(sessionId, collector);
    }
    const ended = collector ? collector.push(event) : null;
    if (ended) {
      // 回合正常收尾：collector 立刻释放。v2TurnStartAt 留给调用方（无行动判定要用它），
      // 调用方在 `if (ended)` 分支里用完再删。
      collectors.delete(sessionId);
    } else if (event?.type === 'turn/end' && (!collector || collector.size?.() === 0)) {
      collectors.delete(sessionId);
      v2TurnStartAt.delete(sessionId);
      turnLeaseNoted.delete(sessionId);
    }
    return { collector, ended };
  }

  // ── 回合安全控制器（L3 止血）─────────────────────────────────────────────
  // 只做三件事：步数、同一工具错误重复、回合内每日额度。
  // 单轮费用上限还没接价格表；先不做“看起来有、实际不准”的假上限。
  let lastTurnBudgetProbeAt = 0;

  function turnBudgetHits() {
    if (Date.now() - lastTurnBudgetProbeAt < 5000) return [];
    lastTurnBudgetProbeAt = Date.now();
    try {
      const usage = bridgeDailyUsage();
      const limits = bridgeBudgetLimits();
      const result = evaluateBudget(usage, limits, { scopes: ['qq', 'total'] });
      return result.blocked ? result.hits ?? [] : [];
    } catch (error) {
      log('[turn-guard] 额度检查失败：', String(error?.message ?? error).slice(0, 160));
      return [];
    }
  }

  function recordTurnStop(sessionId, key, stop) {
    if (!stop) return;
    const code = String(stop.code ?? 'TURN_ABORTED');
    const kind = code === 'TURN_BUDGET_EXHAUSTED' ? 'cost' : 'fault';
    const impact = code === 'TURN_BUDGET_EXHAUSTED'
      ? '回合进行中每日额度已耗尽；继续调用会继续产生费用。'
      : code === 'TURN_REPEATED_TOOL_ERROR'
        ? '同一工具和错误反复出现，模型可能陷入重试循环；本轮已停止。'
        : '单轮工具步数超过上限，任务可能已失控；本轮已停止。';
    gateEvents.record({
      gate: 'turn-guard',
      kind,
      event: code,
      action: 'stopped',
      subject: { session: sessionId, key },
      reason: { code, message: stop.reason },
      impact,
      recommendation: '检查 QQ 预设/第三方插件与额度设置；修复后再开新回合。',
      confidence: 'confirmed',
      dedupeKey: `turn-guard:${code}:${sessionId}`,
      evidence: stop.evidence ?? {},
    });
    log(`⛔ 回合止血 ${key || sessionId}：${stop.reason}`);
    void (async () => {
      try { await api.cancelTurn(sessionId); }
      catch (error) { log(`⚠️ 取消回合失败 ${key || sessionId}：${error?.message ?? error}`); }
      // 2026-11-07 用户要求：止血不要再往群里发「【SurfCore】本轮已停止…」——
      // 群里看到这种报错很突兀。只停回合 + 记日志/诊断事件（gateEvents 上面已经记了）。
      log(`⛔ 已静默止血 ${key || sessionId}（${code}），未向 QQ 发送通知`);
    })();
  }

  /** 处理一条会话事件；返回 true 表示本回合已停止，调用方应跳过后续处理。 */
  function guardTurnEvent(sessionId, key, event) {
    if (!sessionId || !key) return false;
    const type = event?.type;
    if (type === 'turn/start') {
      turnGuard.begin(sessionId, key);
      return false;
    }
    if (type === 'turn/end') {
      turnGuard.end(sessionId);
      return false;
    }

    const state = turnGuard.get(sessionId);
    if (!state) return false;

    let stop = null;
    if (type === 'tool/call') {
      stop = turnGuard.noteStep(sessionId);
    } else if (type === 'tool/result') {
      const callId = event.data?.message?.source?.callId;
      const toolName = callId != null ? (toolCallNames.get(sessionId)?.get(String(callId)) ?? '') : '';
      const resultBlock = event.data?.message?.content?.[0];
      const resultError = event.data?.message?.isError === true || resultBlock?.isError === true;
      if (resultError) {
        const errorText = String(resultBlock?.text ?? resultBlock?.error ?? event.data?.message?.error ?? '');
        stop = turnGuard.noteToolError(sessionId, toolName, errorText);
      }
    }
    if (!stop && (type === 'assistant/message' || type === 'tool/result')) {
      const hits = turnBudgetHits();
      if (hits.length) stop = turnGuard.noteBudgetExhausted(sessionId, hits);
    }
    if (stop) {
      recordTurnStop(sessionId, key, stop);
      return true;
    }
    return false;
  }

  async function pumpMux() {
    // 事件流重连退避：DSH 侧流被立刻关闭时（例如版本不兼容，见 issue #34），
    // 固定 3 秒重连会以每分钟 20 行的速度刷屏，真正有用的错误反而被淹没。
    let retryMs = 3000;
    let failureStreak = 0;
    for (;;) {
      let framesThisStream = 0;
      try {
        log('连接 DSH 事件流…');
        for await (const envelope of api.events.mux({})) {
          framesThisStream += 1;
          const frame = envelope.payload;
          // 会话开场快照：只喂 token 账本。它含**历史** turn/end，绝不能让它们走
          // session/event 通道 —— 否则桥接会把早已结束的回合当成新回合去发 QQ 回复。
          if (frame.type === 'session/snapshot') {
            recordSessionSnapshot(frame.sessionId, frame.snapshot);
            continue;
          }
          if (frame.type === 'session/event') {
            // Token 记账放在最前面：无论会话是否仍属当前模式/是否学习会话，
            // 花掉的钱都是真的，都必须入账（归属由 resolveKey 决定）。
            recordSessionUsage(frame.sessionId, frame.event);
            const key = keyForSession(frame.sessionId);
            if (key && guardTurnEvent(frame.sessionId, key, frame.event)) continue;
            if (!key) {
              // 黑话学习会话：只收集 turn，不发送 QQ，并唤醒等待中的学习任务。
              // 判定会话（gateSessions）与学习会话共用同一套 collector/waiters：
              // 它们都只收集 turn 文本、不发送 QQ，所以走同一个分支。
              if (learnerSessions.has(frame.sessionId) || gateSessions.has(frame.sessionId)) {
                // 与主 collector 同样的道理（issue #26 的补充）：**只有 turn/start 才建** collector。
                // 迟到事件（session/end-seed、session/title、model/selection…）不会有 turn/end，
                // 若在这里顺手建一个，它会永远留在 learnerCollectors 里并吞掉后续 turn 事件，
                // 等待者要么拿不到结果、要么拿到错位的文本。
                let learnerCollector = learnerCollectors.get(frame.sessionId) ?? null;
                if (!learnerCollector && frame.event.type === 'turn/start') {
                  learnerCollector = createTurnCollector();
                  learnerCollectors.set(frame.sessionId, learnerCollector);
                }
                const learnerEnded = learnerCollector ? learnerCollector.push(frame.event) : null;
                if (learnerEnded) {
                  learnerCollectors.delete(frame.sessionId);
                  const waiters = learnerWaiters.get(frame.sessionId) ?? [];
                  const waiter = waiters.shift();
                  if (waiters.length === 0) learnerWaiters.delete(frame.sessionId);
                  if (waiter) {
                    clearTimeout(waiter.timer);
                    if (learnerEnded.reason.kind === 'completed' && learnerEnded.text.trim()) {
                      waiter.resolve(learnerEnded.text);
                    } else {
                      const why = learnerEnded.reason?.error?.message
                        ?? learnerEnded.reason?.failure?.message
                        ?? '';
                      waiter.reject(new Error(`学习会话 turn 未正常完成：${learnerEnded.reason.kind}${why ? `（${String(why).slice(0, 200)}）` : ''}`));
                    }
                  }
                  // 旧学习会话 turn 结束后从集合移除，避免残留
                  if (frame.sessionId !== slangLearnerSessionId && !gateSessions.has(frame.sessionId)) learnerSessions.delete(frame.sessionId);
                }
              }
              continue;
            }
            // 追踪当前 turn 是否成功调用过 MCP 发送类工具：
            if (!isCurrentSession(key, frame.sessionId)) continue;
            // 只有“发送成功”才跳过自动转发；如果工具调用失败，仍允许 AI 的文本正常发出。
            if (frame.event.type === 'turn/start') {
              sendToolSucceededSessions.delete(frame.sessionId);
              pendingSendToolCalls.delete(frame.sessionId);
              v2TurnStartAt.set(frame.sessionId, Date.now());
              turnLeaseNoted.delete(frame.sessionId);
            }
            if (frame.event.type === 'tool/call') {
              const toolName = String(frame.event.data?.name ?? '');
              const callId = frame.event.data?.callId;
              const args = sanitizeToolArgs(frame.event.data?.arguments ?? frame.event.data?.input ?? frame.event.data);
              appendToolLog({ type: 'call', time: new Date().toISOString(), key, sessionId: frame.sessionId, tool: toolName, args });
              if (callId != null) {
                if (isSendToolName(toolName)) {
                  let pending = pendingSendToolCalls.get(frame.sessionId);
                  if (!pending) {
                    pending = new Set();
                    pendingSendToolCalls.set(frame.sessionId, pending);
                  }
                  pending.add(callId);
                }
                let nameMap = toolCallNames.get(frame.sessionId);
                if (!nameMap) {
                  nameMap = new Map();
                  toolCallNames.set(frame.sessionId, nameMap);
                }
                nameMap.set(String(callId), toolName);
              }
            }
            if (frame.event.type === 'tool/result') {
              const callId = frame.event.data?.message?.source?.callId;
              const toolName = callId != null ? (toolCallNames.get(frame.sessionId)?.get(String(callId)) ?? '') : '';
              const resultBlock = frame.event.data?.message?.content?.[0];
              const resultError = frame.event.data?.message?.isError === true || resultBlock?.isError === true;
              const errorText = resultError ? String(resultBlock?.text ?? resultBlock?.error ?? frame.event.data?.message?.error ?? '') : '';
              appendToolLog({
                type: 'result',
                time: new Date().toISOString(),
                key,
                sessionId: frame.sessionId,
                tool: toolName,
                ok: !resultError,
                error: errorText ? sanitizeToolArgs(errorText) : null
              });
              if (callId != null) {
                toolCallNames.get(frame.sessionId)?.delete(String(callId));
                const pending = pendingSendToolCalls.get(frame.sessionId);
                if (pending?.has(callId)) {
                  pending.delete(callId);
                  if (pending.size === 0) pendingSendToolCalls.delete(frame.sessionId);
                  if (!resultError) {
                    sendToolSucceededSessions.add(frame.sessionId);
                  }
                }
              }
            }
            // collector 生命周期见 trackTurnEvent()：只为 turn/start 建、空壳 turn/end 即清。
            const { ended } = trackTurnEvent(frame.sessionId, frame.event);
            if (ended) {
              // reserved2 无行动兜底：普通唤醒回合若既没发消息、也没 mark_read / set_wake_config，
              // 则累计 noActionCount；达到阈值后自动重置 WakeConfig，避免 AI 卡死。
              const silentQueueNow = social.silentTurns.get(frame.sessionId) ?? [];
              const isSilentTurn = silentQueueNow.length > 0;
              if (currentMode === 'reserved2' && key && !isSilentTurn) {
                const st = getSocialV2State(key);
                const turnStart = v2TurnStartAt.get(frame.sessionId) ?? 0;
                const sendToolHit = sendToolSucceededSessions.has(frame.sessionId);
                // turn/start 丢了（重连后由快照补发的回合）就无从判断「这一轮有没有行动」：
                // 此时记 miss 会冤枉 AI，连续 3 次就把 AI 自己设的唤醒配置重置成默认值。
                if (turnStart > 0 || sendToolHit) {
                  const actionTaken = sendToolHit || (turnStart > 0 && st.lastActionAt >= turnStart);
                  if (actionTaken) {
                    st.wakeConfig.noActionCount = 0;
                  } else {
                    st.wakeConfig.noActionCount = (st.wakeConfig.noActionCount || 0) + 1;
                    const limit = Number(cfg.socialV2?.wake?.noActionLimit) || 3;
                    if (st.wakeConfig.noActionCount >= limit) {
                      log(`[reserved2] ${key} 连续 ${st.wakeConfig.noActionCount} 次唤醒无行动，重置唤醒配置`);
                      st.wakeConfig = defaultWakeConfigV2();
                      st.bootstrapSent = true;
                      st.wakeConfig.noActionCount = 0;
                    }
                  }
                  saveSocialV2State();
                } else {
                  log(`[reserved2] ${key} 回合结束但缺少 turn/start（重连补发），跳过无行动计数`);
                }
              }
              v2TurnStartAt.delete(frame.sessionId);
              collectors.delete(frame.sessionId);
              turnLeaseNoted.delete(frame.sessionId);
              const sendToolSucceeded = sendToolSucceededSessions.has(frame.sessionId);
              sendToolSucceededSessions.delete(frame.sessionId);
              pendingSendToolCalls.delete(frame.sessionId);
              toolCallNames.delete(frame.sessionId);
              // 目的机制：先把「这一枪到底发没发 / 她写了什么目的」记下来，再走正常收尾。
              try { notePurposeTurnEnded(frame.sessionId, ended, sendToolSucceeded); } catch (error) {
                log(`[目的] 回合回执异常：${error?.message ?? error}`);
              }
              // 标记本次 turn 是否为“活跃超时退场”发言（用于准确回到观望，避免把旧回复误判为退场）
              const isFarewell = social.exitingSessions.has(frame.sessionId);
              if (isFarewell) social.exitingSessions.delete(frame.sessionId);
              // 摘要投喂触发的 turn：回复静默（不发送到 QQ）。
              // 用 FIFO 时间戳队列 + 超时回收，避免计数残留吞掉后续正常回复。
              const silentQueue = social.silentTurns.get(frame.sessionId) ?? [];
              const silentNow = Date.now();
              while (silentQueue.length && silentNow - silentQueue[0].ts > SILENT_TURN_TIMEOUT_MS) silentQueue.shift();
              if (silentQueue.length > 0) {
                silentQueue.shift();
                if (silentQueue.length > 0) social.silentTurns.set(frame.sessionId, silentQueue);
                else social.silentTurns.delete(frame.sessionId);
                log(`摘要投喂 turn 结束，静默 (${key})`);
                continue;
              }
              // reserved2 防遗忘：每次唤醒回合结束时，若 AI 没有调用 qq_set_wake_config 设置下一次唤醒条件，
              // 则发送提醒；连续未设置达到上限后重置为默认唤醒配置。静默/后台提醒回合已在上方 continue，不触发。
              if (pendingWakeKeys.has(key)) {
                pendingWakeKeys.delete(key);
                disarmPendingWakeLease(key);
                if (wakeConfigUpdatedKeys.has(key) || markReadCalledKeys.has(key)) {
                  ensureWakeableV2(getSocialV2State(key), { key });
                  wakeConfigUpdatedKeys.delete(key);
                  markReadCalledKeys.delete(key);
                  wakeConfigMissCount.delete(key);
                } else {
                  const currentMiss = (wakeConfigMissCount.get(key) ?? 0) + 1;
                  const maxReminders = Number(cfg.socialV2?.wake?.maxWakeConfigReminders) || 2;
                  if (currentMiss < maxReminders) {
                    wakeConfigMissCount.set(key, currentMiss);
                    pendingWakeKeys.add(key);
                    armPendingWakeLease(key);
                    deliverPrompt(key, buildWakeReminderPromptV2(key)).then((result) => {
                      if (result && result.ok === false) {
                        pendingWakeKeys.delete(key);
                        disarmPendingWakeLease(key);
                      }
                    }).catch((error) => {
                      pendingWakeKeys.delete(key);
                      disarmPendingWakeLease(key);
                      log(`[reserved2] ${key} 唤醒提醒投递失败: ${error?.message ?? error}`);
                    });
                    log(`[reserved2] ${key} 未设置唤醒条件，发送提醒 (${currentMiss}/${maxReminders})`);
                  } else {
                    const st = getSocialV2State(key);
                    st.wakeConfig = defaultWakeConfigV2();
                    saveSocialV2State();
                    log(`[reserved2] ${key} 连续未设置唤醒条件，已重置为默认唤醒配置`);
                  }
                }
              }
              // 繁忙期间被暂存的唤醒原因：当前 turn 结束后补一次（定时器类与消息类语义不同，
              // 详见 replayPendingWakeReasonsV2 的注释）。
              replayPendingWakeReasonsV2(key);
              if (ended.reason.kind === 'completed' && ended.text.trim()) {
                const plain = mdToPlain(ended.text);
                // 纯 Markdown/空白输出按“无文本”处理，避免后续 planSocialTimeline 拿空串崩溃。
                if (!plain.trim()) {
                  log(`agent 回复为空（仅格式/空白）(${key})`);
                  if (isFarewell) {
                    const st = socialState(key);
                    if (st.phase === 'exiting') {
                      st.phase = 'idle';
                      st.activeDeadlineAt = 0;
                      st.activeExitAt = 0;
                      log(`社交模式：${key} 空退场回合，回到观望`);
                    }
                  }
                  continue;
                }
                // 社交模式静默标记：AI 主动选择“潜水/不接话”，不发送到 QQ
                if (isSilentMarker(plain)) {
                  // 主动搭话回合选择了沉默 → 别再让 @ 挂到后面的普通回复上
                  pendingProactiveAt.delete(key);
                  log(`社交模式：AI 选择静默（${SILENT_MARKER}）(${key})`);
                  if (isFarewell) {
                    const st = socialState(key);
                    if (st.phase === 'exiting') {
                      st.phase = 'idle';
                      st.activeDeadlineAt = 0;
                      st.activeExitAt = 0;
                      log(`社交模式：${key} 退场选择静默，回到观望`);
                    }
                  }
                  continue;
                }
                // 本回合已经通过 MCP 发送工具成功发出消息：跳过自动转发，避免重复发送。
                if (sendToolSucceeded) {
                  log(`工具已发送消息，跳过自动转发 (${key})`);
                  if (isFarewell) {
                    const st = socialState(key);
                    if (st.phase === 'exiting') {
                      st.phase = 'idle';
                      st.activeDeadlineAt = 0;
                      st.activeExitAt = 0;
                      log(`社交模式：${key} 工具发送后退场完成，回到观望`);
                    }
                  }
                  continue;
                }
                // 审计（对完整文本执行，避免截断漏判；这里只判断，不发送，避免双重发送）
                const hasKnownToken = [...KNOWN_AGENT_TOKENS].some((t) => t && plain.includes(t));
                if (shouldAuditKey(key) && (SENSITIVE_RE.test(plain) || hasKnownToken)) {
                  log(`⚠️ 回复被安全策略拦截 (${key})，疑似包含敏感信息${hasKnownToken ? '（含会话令牌）' : ''}`);
                  appendActivity(`${key} agent 回复被拦截（疑似敏感信息${hasKnownToken ? '/会话令牌' : ''}）`);
                  // 2026-11-22 用户要求：这条提示不再往 QQ 里发，只留在日志与活动流里。
                  if (isFarewell) {
                    const st = socialState(key);
                    if (st.phase === 'exiting') {
                      st.phase = 'idle';
                      st.activeDeadlineAt = 0;
                      st.activeExitAt = 0;
                      log(`社交模式：${key} 退场发言被拦截，回到观望`);
                    }
                  }
                  continue;
                }
                // 仿真群友模式：时间线多段发送（主回复 + 可选二次补刀）
                if (isSocialEnabled()) {
                  if (shouldBlockSilentReply(key)) {
                    log(`静默模式，拦截在途回复 (${key})`);
                    appendActivity(`${key} 静默模式，拦截在途回复`);
                    if (isFarewell) {
                      const st = socialState(key);
                      if (st.phase === 'exiting') {
                        st.phase = 'idle';
                        st.activeDeadlineAt = 0;
                        st.activeExitAt = 0;
                        log(`社交模式：${key} 静默模式下退场回合被拦截，回到观望`);
                      }
                    }
                    continue;
                  }
                  const timeline = planSocialTimeline(plain, cfg.social);
                  const messages = timeline.main;
                  log(`agent 回复 (${key}) ${plain.length} 字 → ${messages.length} 条`);
                  appendActivity(`${key} agent 回复：${messages[0].slice(0, 80)}${messages.length > 1 ? '（分' + messages.length + '条）' : ''}${messages[0].length > 80 ? '…' : ''}`);
                  if (messages.length > 1) {
                    await sendBurstToQQ(key, messages, cfg.social);
                  } else {
                    await sendToQQ(key, messages[0]);
                  }
                  // 发言后刷新活跃时间，并调度可能的二次补刀
                  const st = socialState(key);
                  if (isFarewell) {
                    // 确认为退场发言：不再刷新活跃时间、不调度补刀，直接进入观望
                    st.phase = 'idle';
                    st.activeDeadlineAt = 0;
                    st.activeExitAt = 0;
                    log(`社交模式：${key} 退场发言完成，进入观望`);
                  } else if (st.phase === 'exiting') {
                    // 退场期间有旧回复恰好完成：照常发出，但不把它当作退场，也不调度补刀
                    log(`社交模式：${key} 退场期间旧回复完成，保持退场状态`);
                  } else {
                    if (lastSendSucceeded(key)) {
                      st.lastActiveMessageAt = Date.now();
                      st.lastAiReplyAt = Date.now();
                      log(`社交模式：发言完成，刷新活跃时间 (${key})`);
                    } else {
                      // 发送其实失败了（网关报错/超时/被限流）。旧代码照样刷新时间戳，
                      // 于是「我说过话了」这个判断被写进状态：主动发言概率被压低、
                      // 活跃调度往前走，而群里根本没收到消息。这里不刷新，让下一轮照常补上。
                      log(`社交模式：${key} 本轮发言未送达（QQ 发送失败），不刷新活跃时间`);
                    }
                  }
                } else if (currentMode === 'reserved2') {
                  log(`[reserved2] AI 内部输出（不自动转发）(${key}): ${plain.slice(0, 80)}`);
                  appendActivity(`${key} [reserved2] AI 内部输出：${plain.slice(0, 80)}${plain.length > 80 ? '…' : ''}`);
                } else {
                  if (shouldBlockSilentReply(key)) {
                    log(`静默模式，拦截在途回复 (${key})`);
                    appendActivity(`${key} 静默模式，拦截在途回复`);
                    continue;
                  }
                  const pend = pendingProactiveAt.get(key);
                  if (pend && Date.now() - Number(pend.at) < 10 * 60 * 1000) {
                    // 主动搭话回合：由她自己决定 @ 谁（回复以「@QQ号 内容」开头）
                    pendingProactiveAt.delete(key);
                    const mAt = /^\s*[@＠]\s*(\d{5,12})\s*[：:，,]?\s*/.exec(plain);
                    const atQq = mAt ? mAt[1] : null;
                    const body = mAt ? plain.slice(mAt[0].length).trim() : plain;
                    if (atQq && body) {
                      try {
                        await sendGroupWithAt(key, atQq, body);
                        log(`agent 回复 (${key}) ${body.length} 字（自己 @ 了 ${atQq}）`);
                        appendActivity(`${key} agent 回复(@${atQq})：${body.slice(0, 80)}`);
                      } catch (error) {
                        log(`带 @ 发送失败，退回普通发送 (${key}): ${error?.message ?? error}`);
                        await sendToQQ(key, body);
                      }
                    } else {
                      log(`agent 回复 (${key}) ${plain.length} 字（主动搭话，没 @ 人）`);
                      appendActivity(`${key} agent 回复：${plain.slice(0, 80)}${plain.length > 80 ? '…' : ''}`);
                      await sendToQQ(key, plain);
                    }
                  } else {
                    log(`agent 回复 (${key}) ${plain.length} 字`);
                    appendActivity(`${key} agent 回复：${plain.slice(0, 80)}${plain.length > 80 ? '…' : ''}`);
                    await sendToQQ(key, plain);
                  }
                }
              } else if (ended.reason.kind === 'error') {
                const msg = ended.reason.error?.message ?? '未知错误';
                const safeMsg = shouldAuditKey(key) && SENSITIVE_RE.test(msg) ? '（含敏感信息，已隐藏）' : msg.slice(0, 500);
                // 以前这里只发 QQ、不写日志：出问题时 bridge.log 里什么都没有，排查只能靠猜（PR #24）。
                log(`⚠️ agent 处理出错 (${key})：${safeMsg}`);
                appendActivity(`${key} agent 处理出错：${safeMsg.slice(0, 80)}`);
                // 2026-11-21 用户要求：模型/agent 出错不再往 QQ 里发「agent 处理出错」，只留日志与活动记录。
                if (isFarewell) {
                  const st = socialState(key);
                  if (st.phase === 'exiting') {
                    st.phase = 'idle';
                    st.activeDeadlineAt = 0;
                    st.activeExitAt = 0;
                    log(`社交模式：${key} 退场发言出错，回到观望`);
                  }
                }
              } else if (ended.reason.kind === 'aborted') {
                // 2026-11-07 用户要求：中止时不要再往群里发「⏹️ 已停止」，只记日志。
                log(`⏹️ 回合被中止 (${key})`);
                if (isFarewell) {
                  const st = socialState(key);
                  if (st.phase === 'exiting') {
                    st.phase = 'idle';
                    st.activeDeadlineAt = 0;
                    st.activeExitAt = 0;
                    log(`社交模式：${key} 退场发言中止，回到观望`);
                  }
                }
              } else if (!ended.text.trim()) {
                // completed 但没文本（纯工具调用回合）
                log(`回合完成但无文本 (${key})`);
                // 共享会话兜底：如果唯一的 DSH 会话被归档/坏掉，回合会一直「无文本」，
                // 这里累计到 3 次就解绑，让下一条消息重新建一个会话，避免永久哑掉。
                if (sharedMode()) {
                  const streak = emptyTurnStreak.get(frame.sessionId) ?? { count: 0, at: 0 };
                  const nowMs = Date.now();
                  const count = nowMs - streak.at < 15 * 60 * 1000 ? streak.count + 1 : 1;
                  emptyTurnStreak.set(frame.sessionId, { count, at: nowMs });
                  if (count >= 3 && state.sharedSessionId === frame.sessionId) {
                    clearSharedSessionBinding(frame.sessionId);
                    saveState();
                    emptyTurnStreak.delete(frame.sessionId);
                    log(`共享会话 ${frame.sessionId} 连续 ${count} 次无文本，已解绑并准备重建`);
                  }
                }
                if (isFarewell) {
                  const st = socialState(key);
                  if (st.phase === 'exiting') {
                    st.phase = 'idle';
                    st.activeDeadlineAt = 0;
                    st.activeExitAt = 0;
                    log(`社交模式：${key} 退场回合无文本，回到观望`);
                  }
                }
              }
            }
          } else if ((frame.type === 'question/requested' || frame.type === 'approval/requested') && learnerSessions.has(frame.sessionId)) {
            // 黑话学习会话不应向用户提问/请求审批；自动跳过，避免阻塞学习任务。
            try {
              if (frame.type === 'question/requested') {
                await api.respond({
                  clientId: frame.clientId,
                  eventId: frame.eventId,
                  outcome: { kind: 'result', value: { answers: frame.questions.map((q) => ({ id: q.id, selected: [], custom: '' })) } }
                });
              } else {
                await api.respond({
                  clientId: frame.clientId,
                  eventId: frame.eventId,
                  outcome: { kind: 'result', value: 'rejected' }
                });
              }
              log('黑话学习会话自动跳过提问/审批');
            } catch (error) {
              log('自动响应学习会话提问/审批失败:', error?.message ?? error);
            }
          } else if (frame.type === 'question/requested') {
            const key = keyForSession(frame.sessionId);
            if (!key) continue;
            if (!isCurrentSession(key, frame.sessionId)) { await cancelPendingEntry({ ...frame, kind: 'question' }); continue; }
            const lines = frame.questions.map((q, i) => {
              const qText = String(q.question ?? '');
              const sensitive = shouldAuditKey(key) && SENSITIVE_RE.test(qText);
              if (sensitive) log(`⚠️ 提问文本含敏感信息，已隐藏 (${key})`);
              const safeQuestion = sensitive ? '（含敏感信息，已隐藏）' : qText;
              let s = `${i + 1}. ${safeQuestion}`;
              if (q.options?.length) {
                const opts = q.options.map((o) => {
                  const label = String(o.label ?? '');
                  const optSensitive = shouldAuditKey(key) && SENSITIVE_RE.test(label);
                  if (optSensitive) log(`⚠️ 提问选项含敏感信息，已隐藏 (${key})`);
                  return `「${optSensitive ? '（含敏感信息，已隐藏）' : label}」`;
                });
                s += '\n   ' + opts.join(' ');
              }
              return s;
            });
            await sendToQQ(key, '❓ agent 需要你回答：\n' + lines.join('\n') + '\n（直接回复选项文字或输入你的回答）');
            await registerPending(key, { kind: 'question', rpcId: envelope.rpcId, sessionId: frame.sessionId, clientId: frame.clientId, eventId: frame.eventId, questions: frame.questions });
          } else if (frame.type === 'approval/requested') {
            const key = keyForSession(frame.sessionId);
            if (!key) continue;
            if (!isCurrentSession(key, frame.sessionId)) { await cancelPendingEntry({ ...frame, kind: 'approval' }); continue; }
            const rawReason = frame.reason ?? '';
            const sensitiveReason = shouldAuditKey(key) && SENSITIVE_RE.test(rawReason);
            if (sensitiveReason) log(`⚠️ 审批理由含敏感信息，已隐藏 (${key})`);
            const safeReason = sensitiveReason ? '（含敏感信息，已隐藏）' : rawReason;
            const reason = safeReason ? `\n理由：${safeReason}` : '';
            const rawToolName = frame.toolName ?? '';
            const sensitiveTool = shouldAuditKey(key) && SENSITIVE_RE.test(rawToolName);
            if (sensitiveTool) log(`⚠️ 审批工具名含敏感信息，已隐藏 (${key})`);
            const safeToolName = sensitiveTool ? '（含敏感信息，已隐藏）' : rawToolName;
            await sendToQQ(key, `🔐 agent 请求审批：${safeToolName}${reason}\n回复「通过」或「拒绝」`);
            await registerPending(key, { kind: 'approval', rpcId: envelope.rpcId, sessionId: frame.sessionId, clientId: frame.clientId, eventId: frame.eventId, toolName: frame.toolName });
          } else if (frame.type === 'stream/error') {
            log('事件流错误:', frame.error);
          }
        }
        // 流正常关闭（服务端主动断开）不会抛错。以前这里什么都不打，日志看起来
        // 就像「连上了、然后又连一次」，完全看不出 DSH 把流关了。
        log(`DSH 事件流已结束（本次收到 ${framesThisStream} 帧）`);
      } catch (error) {
        log('事件流中断:', error?.message ?? error);
      } finally {
        // WebSocket 正常关闭和异常中断都会走到这里；必须清掉旧 turn 相关状态，
        // 否则重连后旧 collector/标记残留会导致回复重复累加或误判。
        collectors.clear(); // 清除旧 turn collector，避免重连后残留导致重复累加
        social.silentTurns.clear(); // 清除未消费的摘要静默名额，避免重连后吞掉正常回复
        sendToolSucceededSessions.clear();
        pendingSendToolCalls.clear();
        v2TurnStartAt.clear();
        toolCallNames.clear();
        pendingWakeKeys.clear();
        clearAllPendingWakeLeases();
        social.exitingSessions.clear();
        wakeConfigUpdatedKeys.clear();
        markReadCalledKeys.clear();
        wakeConfigMissCount.clear();
        // 长轮询（qq_wait_for_messages）的租约也要清：它的 req.on('close') 在事件流
        // 断开时不一定触发，残留租约会用 429 卡住该会话最长 15 分钟的等待工具。
        activeWaits.clear();
      }
      if (framesThisStream > 0) {
        failureStreak = 0;
        retryMs = 3000;
      } else {
        failureStreak += 1;
        retryMs = Math.min(30000, retryMs * 2);
        if (failureStreak === 3) {
          log('⚠️ 连续多次连上 DSH 事件流后一帧都没收到就断开：多半是 DSH 侧事件流协议/版本不匹配'
            + '（可在 DSH 里核对版本，或查看 issue #34）。已改为指数退避重连，不再每 3 秒刷屏。');
        }
      }
      await sleep(retryMs);
    }
  }

  // QQ 侧（SnowLuma OneBot WebSocket 客户端）
  const bot = new SnowLumaWebSocketClient({
    url: cfg.snowluma.wsUrl,
    accessToken: cfg.snowluma.accessToken || undefined,
    reconnect: true
  });

  bot.onPrivateMessage(async (event) => {
    // 统一按字符串比较：网关可能把 id 序列化成 number/string 混用，
    // 用 `===` 漏掉自己发的消息会进入正常处理（reserved2 下 AI 会回答自己 / chat 下可能回复循环）。
    if (String(event?.user_id ?? '') === String(event?.self_id ?? '')) return;
    try { await handleIncoming('private', event.user_id, event, cfg); } catch (error) { log('处理私聊消息出错:', error?.message ?? error); }
  });
  bot.onGroupMessage(async (event) => {
    if (String(event?.sender?.user_id ?? '') === String(event?.self_id ?? '')
      || String(event?.user_id ?? '') === String(event?.self_id ?? '')) return;
    try { await handleIncoming('group', event.group_id, event, cfg); } catch (error) { log('处理群消息出错:', error?.stack ?? error?.message ?? error); }
  });
  bot.onNotice('notify', async (event) => {
    try { await handlePokeNotice(event); } catch (error) { log('处理拍一拍事件出错:', error?.message ?? error); }
  });

  // ── 上游健康：任何事件包都算「SnowLuma 还活着」，心跳还额外带接收链路健康度 ──
  // 用 onEvent 挂一个**旁路**订阅（不影响主链路）：
  //   · 任意事件包 → 记账（证明 SnowLuma 进程 + WS 链路还在）；
  //   · `meta_event/heartbeat` → 读载荷里的 `status.good`。**这是主信号**：
  //     SnowLuma 每 30 秒无条件发一次心跳，而 good = online && receiveHealthy 是它对
  //     「QQ → hook → 我」这条接收链路的自评（实测核对过 1.14.9 运行时源码）。
  //     免费、及时，且**不依赖较新的运行时**。
  // 注册失败不影响主链路（不同 SDK 版本的订阅方法可能不同），所以整体包在 try 里。
  try {
    bot.onEvent((event) => {
      const post = event?.post_type;
      noteUpstreamPacket(post
        ? `${post}${event.notice_type ? `/${event.notice_type}` : ''}${event.meta_event_type ? `/${event.meta_event_type}` : ''}${event.message_type ? `/${event.message_type}` : ''}`
        : 'event');
      if (post === 'meta_event' && event?.meta_event_type === 'heartbeat') {
        // status 未在 SDK 类型里声明（OneBotMetaEvent 只声明 meta_event_type），
        // 但 OneBotBaseEvent 是 JsonObject，读取合法。
        noteReceiveHealth(event.status?.good, 'heartbeat');
        if (typeof event.status?.online === 'boolean') setAccountOnline(event.status.online, 'heartbeat');
        reportSnowlumaHealth();
      }
    });
  } catch (error) {
    log(`（上游事件旁路订阅不可用，健康检测退化：${error?.message ?? error}）`);
  }

  // SnowLuma 1.14.17 起新增 bot_status（账号会话边沿）。老运行时不会发这个事件，
  // 所以它只是加分项：收到就记下来，收不到不影响其它判断。
  try {
    bot.onBotStatus((event) => {
      noteUpstreamPacket('notice/bot_status');
      const sub = String(event?.sub_type ?? '');
      setAccountOnline(sub === 'online', 'bot_status');
      if (sub === 'offline') {
        log('⚠️ SnowLuma 报告 QQ 账号会话已离线（bot_status: offline）—— QQ 侧掉线或被顶号，'
          + '在重新登录之前群里不会有任何消息进来。');
      } else if (sub === 'online') {
        log('SnowLuma 报告 QQ 账号会话已上线（bot_status: online）');
      }
    });
  } catch (error) {
    log(`（bot_status 订阅不可用（SnowLuma 运行时较旧？）：${error?.message ?? error}）`);
  }

  bot.on('open', () => {
    // 用实际连接地址（自愈后可能与 config 里的初值不同，别打印过期的那个）
    const connectedUrl = bot.url ?? cfg.snowluma.wsUrl;
    snowlumaHealth.connected = true;
    log(`SnowLuma 已连接：${connectedUrl}`);
    notifySendChannelUp();
    // 「已连接」只说明与 SnowLuma 的 WebSocket 通了，**不说明 QQ 侧收得到消息** ——
    // 这个区别见 startSnowlumaWatch 的说明。这里顺手把上游健康快照刷一次。
    void pollSnowlumaStatus();
    // 读取机器人昵称（用于社交模式"被提到"识别）；重连后也会刷新
    bot.getLoginInfo().then((login) => {
      if (login?.nickname) {
        selfNickname = String(login.nickname).toLowerCase();
        selfDisplayName = String(login.nickname).trim();
        log(`机器人昵称: ${login.nickname}`);
      }
      if (login?.user_id != null) {
        selfUserId = String(login.user_id);
        reconcileAllowlist('login');
        // 退群后本地会话还在 → 主动检查会继续给它排程、空烧 token；登录时按真实群列表清一次。
        void pruneStaleGroupSessions();
      }
      // 把「QQ 昵称 / QQ 号」落一小份给另一侧用：B站 会话是插件进程，拿不到网关登录信息，
      // 但它要靠这两个锚点认出「自己的 QQ 资料卡截图」（2026-10-23 用户要求跨平台互认）。
      saveQqSelfIdentity();
    }).catch(() => {}).finally(() => {
      // 登录信息拿到（或失败）后再补历史：需要 selfUserId 区分「自己以前发的消息」。
      void runHistoryCatchUp('connect').catch((error) => log(`[history] 连接后补历史异常：${error?.message ?? error}`));
    });
    // 连接成功后顺手确认一下 token 是否已跟当前账号对齐；不一致就写回 config.json，
    // 让 MCP 工具（另一个进程）也能拿到正确的 token。
    void syncTokenToFile();
  });

  /**
   * SnowLuma 恢复连接时自愈 accessToken。
   *
   * 为什么需要：SnowLuma 的 OneBot 配置按账号分文件（config/onebot_<QQ号>.json），
   * 每个账号 token 不同。换账号登录后，config.json 里的旧 token 会 401/连不上，
   * 而 SDK 的重连会一直用**构造时**那个 token 无限重试 —— 表现为"桥接活着但收发全废"。
   * 这里在每次重连失败时重新发现当前账号的 token 并热更新，随后自愈。
   */
  /**
   * 应用自愈结果：**HTTP token 与 WS token 是两个不同的值**。
   *   - cfg.snowluma.accessToken → HTTP 调用（发语音、fetch_ptt_text、get_msg 等）与写回 config.json
   *   - bot.accessToken          → WebSocket 连接（桥接的主链路，端口 3001）
   * 只修其中一个的话，桥接仍会以 1006 反复重连（实测踩过）。
   */
  async function applyHealedTokens(r) {
    const httpToken = r.token;
    const wsToken = r.wsToken || r.token;
    // ⚠️ 端点跟随是可关的（`snowluma.followDiscoveredEndpoint: false`），默认保持原行为。
    //
    // 为什么需要这个开关：自愈会拿 `discoverSnowLumaConnection()` **发现到的** wsUrl
    // 覆盖掉配置里的值，并写回 config.json。这在"换了 QQ 账号所以端口变了"的主场景下
    // 是对的（端口确实是 per-account 的），但它**不区分**「用户写的是一个过期值」和
    // 「用户就是要指向别处」。后果：
    //   · 想跑第二个实例/指向另一份 SnowLuma 安装（多账号、测试、灰度）时，
    //     它会静默把端点改回去、连到发现到的那一份 —— 表现为"消息发到了另一个账号/群"，
    //     或者"我明明指向了 B 却一直在收 A 的消息"，很难归因；
    //   · 实测踩过：把 wsUrl 指向一个死端口想让它"别连"，启动后仍被改回真实端点并连上。
    // 关掉之后**只自愈 token**（换账号仍然能恢复），但绝不动 URL、也不写回 URL。
    const followEndpoint = cfg.snowluma?.followDiscoveredEndpoint !== false;
    const wsUrl = followEndpoint ? (r.wsUrl || cfg.snowluma.wsUrl) : cfg.snowluma.wsUrl;
    const wsChanged = bot.accessToken !== wsToken || bot.url !== wsUrl;
    bot.accessToken = wsToken || undefined;
    // 端口也是 per-account 的（实测：换账号后 WS 从 3001 之类变到别的端口），
    // 只换 token 不换 URL 会一直 1006 重连。
    bot.url = wsUrl;
    if (wsChanged) log(`🔄 SnowLuma WS 连接已更新：${wsUrl}（token ${String(wsToken).slice(0, 4)}…）`);
    if (cfg.snowluma.accessToken !== httpToken) {
      log(`🔄 SnowLuma HTTP token 已更新（来源 ${r.source}）：${String(cfg.snowluma.accessToken).slice(0, 4)}… → ${String(httpToken).slice(0, 4)}…`);
      cfg.snowluma.accessToken = httpToken;
    }
    if (!followEndpoint && r.wsUrl && r.wsUrl !== cfg.snowluma.wsUrl) {
      log(`   （已按 snowluma.followDiscoveredEndpoint=false 忽略发现到的端点 ${r.wsUrl}，继续用配置值 ${cfg.snowluma.wsUrl}）`);
    }
    // 把确认可用的端点写回 config.json：下次启动直接就对了，不用再自愈一遍。
    // ⚠️ 必须在**改 cfg 之前**算出要写什么，但写文件时对照的是**文件里**的旧值 ——
    //    这里显式传 wsUrl，且不依赖 cfg 的内存值来判断"是否需要写"。
    // 关掉端点跟随时不写 URL：否则"我设了别处"这件事会被自愈持久化地抹掉。
    const previousWsUrl = cfg.snowluma.wsUrl;
    cfg.snowluma.wsUrl = wsUrl;
    try {
      const w = persistSnowLumaEndpoint(path.join(ROOT, 'config.json'), {
        accessToken: httpToken,
        ...(followEndpoint ? { wsUrl, httpUrl: r.baseUrl } : {})
      });
      if (w.updated) log(`   已写回 config.json：${Object.keys(w.changed).join(' / ')}`);
      else log('   config.json 端点已是最新，无需改写');
      if (!followEndpoint && previousWsUrl !== wsUrl) cfg.snowluma.wsUrl = previousWsUrl;
    } catch (error) {
      log(`   ⚠️ 写回 config.json 失败：${error?.message ?? error}`);
    }
    // 更新了就让 SDK 立刻用新参数重连（否则要等下一轮退避，最长要好几秒）
    if (wsChanged) {
      try { bot.close(1000, 'token-refresh'); } catch {}
      try { bot.connect(); } catch {}
    }
    return wsChanged;
  }

  /** 只写文件、不动物件（连接已成功时用）。 */
  async function syncTokenToFile() {
    try {
      const r = persistToken(path.join(ROOT, 'config.json'), cfg.snowluma.accessToken ?? '');
      // 只记「已写回」，不打印 token 片段：日志会被贴进 issue / 截图，
      // 前 4 个字符同样是凭据的一部分（CWE-532，见 PR #13）。
      if (r.updated) log('🔄 已把当前 token 写回 config.json');
    } catch {}
  }

  /**
   * 把任意错误值转成可读文本。
   * 为什么需要：`String(err)` / `JSON.stringify(err)` 遇到没有可枚举字段的
   * 错误对象（WebSocket 的 Event 式 error、`Object.create(Error.prototype)` 之类）
   * 只会得到 `{}`，日志里就成了「SnowLuma 错误：{}」，等于没有信息。
   */
  function describeError(value) {
    if (value == null) return '(无详情)';
    if (typeof value === 'string') return value || '(空字符串)';
    if (value instanceof Error) {
      const extra = [value.code, value.status, value.type, value.reason].filter(Boolean).join(' | ');
      return extra ? `${value.name}: ${value.message}（${extra}）` : `${value.name}: ${value.message}`;
    }
    if (typeof value === 'object') {
      let json = '';
      try { json = JSON.stringify(value); } catch {}
      if (json && json !== '{}') return json.slice(0, 400);
      const hint = [value.code, value.message, value.reason, value.type, value.name].filter(Boolean).join(' | ');
      if (hint) return hint;
      try {
        const dumped = inspect(value, { depth: 2, breakLength: Infinity, maxArrayLength: 10 });
        if (dumped && dumped !== '{}') return dumped.slice(0, 400);
      } catch {}
      return `${value.constructor?.name ?? 'Object'}(无字段)`;
    }
    return String(value);
  }

  let tokenHealAt = 0;
  async function healTokenIfStale(reason) {
    const now = Date.now();
    if (now - tokenHealAt < 10000) return;   // 节流：close 事件会连续触发
    tokenHealAt = now;
    try {
      const r = await discoverSnowLumaConnection({ cfg, timeoutMs: 4000 });
      if (!r.ok) {
        log(`⚠️ token 自愈失败（${reason}）：${r.error}`);
        return;
      }
      await applyHealedTokens(r);
      log(`   自愈完成：账号 ${r.self?.user_id ?? '?'}（${reason}）`);
    } catch (error) {
      log(`⚠️ token 自愈异常：${error?.message ?? error}`);
    }
  }

  bot.on('close', (info) => {
    snowlumaHealth.connected = false;
    log(`SnowLuma 连接断开（code=${info?.code ?? '?'}），重连中…`);
    // 1006 在每次启动/短暂抖动都会出现，重连通常几百毫秒；先给 15 秒观察窗口，
    // 窗口内重连成功就不记 L2、不弹窗（2026-10-31：用户明明连着却收到“通道断开”）。
    snowlumaHealth.downReason = `SnowLuma 连接断开（code=${info?.code ?? '?'}）`;
    if (snowlumaHealth.downTimer) clearTimeout(snowlumaHealth.downTimer);
    snowlumaHealth.downTimer = setTimeout(() => {
      snowlumaHealth.downTimer = null;
      if (snowlumaHealth.connected === true) return;
      notifySendChannelDown(snowlumaHealth.downReason || 'SnowLuma 连接断开');
    }, 15_000);
    snowlumaHealth.downTimer.unref?.();
    // 连不上时最常见的原因就是换了 QQ 账号 → token 变了；顺手自愈。
    // 注意 1006 在**每次启动**都可能出现一次：HTTP token 与 WS token 是两个不同的值，
    // config.json 里存的是前者，WS 需要用自愈发现的那个（详见 bot.connect() 处的说明）。
    void healTokenIfStale(`close code=${info?.code ?? '?'}`);
  });
  bot.on('error', (error) => {
    // SDK 在 WS 升级被拒（401 / 建连失败）时可能**只 emit error、不 emit close**，
    // 于是挂在 close 上的 token 自愈永远不会触发 —— 表现为「桥接活着但收发全废」，
    // 用户只能靠手工改 token 绕过去（issue #19）。这里同样尝试一次（内部有 10s 节流）。
    const detail = describeError(error);
    log(`SnowLuma 错误：${detail || '(无详情)'}`);
    void healTokenIfStale(`error ${detail}`.trim().slice(0, 200));
  });

  // SnowLuma 尚未就绪时不阻塞桥接启动：SDK 自带后台重连，DSH 侧照常连接。
  bot.connect().catch((error) => {
    // 说明为什么"第一次连不上"在这里几乎是**必然**的，避免用户把它当成故障：
    // SnowLuma 的 **HTTP token（默认 3000）与 WS token（默认 3001）是两个不同的值**
    // （实测：同一个账号，两者不同；config.json 只能存一个，存的是 HTTP 那个）。
    // 所以 WS 首次连接通常会被拒 → close(1006) → 触发 token 自愈（重新发现 WS token）
    // → 重连成功后才是「SnowLuma 已连接」。若 homeDir 没配/被移动/读不到 SnowLuma 的
    // config/onebot_<QQ>.json，自愈就无从下手，这时才会一直连不上 —— 那种情况请查
    // 日志里的「token 自愈失败」与 config.json 的 snowluma.homeDir。
    log(`SnowLuma 首次连接未成功（将在后台自动重连并尝试自愈 WS token）: ${error?.message ?? error}`);
  });
  log('桥接已启动。按 Ctrl+C 退出。');
  // 预热表情库：启动时同步一次 QQ 收藏表情，失败不阻塞（AI 首次调用工具时还会再试）。
  if (cfg.socialV2?.sticker?.enabled !== false) {
    syncStickerLibrary(true).catch((error) => log('启动预热表情库失败:', error?.message ?? error));
  }

  // ── B站：记忆注入 / 动态同步 / 每天 8 次分享 ─────────────────────────────
  // groups 为空时默认跟随 allow.groups（白名单群）。这是用户明确要求的“白名单每个群”。
  // 设置页的「启动B站」开关在合体层 config.json（不是桥接 config.json）。
  // 桥接的分享定时器以前只在启动时读一次 biliBridge.enabled，用户关了开关也照发；
  // 这里按 mtime 缓存 30 秒读一次，关了就跳过（2026-10-26 修）。
  let biliStartCache = { at: 0, enabled: true };
  function biliStartEnabledByUnified() {
    const now = Date.now();
    if (now - biliStartCache.at < 30_000) return biliStartCache.enabled;
    let enabled = true;
    try {
      const file = path.join(SURFCORE_DIR, 'config.json');
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      enabled = data?.platforms?.start?.bili !== false;
    } catch {}
    biliStartCache = { at: now, enabled };
    return enabled;
  }

  const biliGroupList = (list) => (Array.isArray(list) ? list : [])
    .map((v) => String(v).trim())
    .filter((v) => /^\d+$/.test(v));
  if (cfg.biliBridge?.enabled) {
    const shareGroups = biliGroupList(cfg.biliBridge.share.groups.length ? cfg.biliBridge.share.groups : cfg.allow.groups);
    const dynamicsGroups = biliGroupList(cfg.biliBridge.dynamics.groups.length ? cfg.biliBridge.dynamics.groups : cfg.allow.groups);
    if (cfg.biliBridge.memory.enabled) {
      void biliMemory.refresh({ force: true });
      const t = setInterval(() => { void biliMemory.refresh(); }, cfg.biliBridge.memory.refreshIntervalMs);
      t.unref?.();
    }
    if (cfg.biliBridge.dynamics.enabled && dynamicsGroups.length) {
      biliDynamics = createBiliDynamicsSync({
        stateDir: PLATFORM_STATE_DIR,
        log,
        sendToQQ,
        groups: dynamicsGroups,
        isReady: () => snowlumaHealth.connected === true,
        intervalMs: cfg.biliBridge.dynamics.pollIntervalMs,
        selfName: biliMemory.selfName?.() ?? '',
      });
      biliDynamics.start();
    } else if (cfg.biliBridge.dynamics.enabled) {
      log('[B站动态] 没有白名单群，未启动');
    }
    if (cfg.biliBridge.share.enabled && shareGroups.length) {
      biliShare = createBiliShareScheduler({
        stateDir: PLATFORM_STATE_DIR,
        log,
        deliverPrompt,
        groups: shareGroups,
        memory: biliMemory,
        isReady: () => dshReady,
        times: cfg.biliBridge.share.times,
        gapMs: cfg.biliBridge.share.gapMs,
        getMode: () => currentMode,
        sendCard: sendBiliCard,
        isEnabled: () => cfg.biliBridge?.enabled !== false && biliStartEnabledByUnified(),
      });
      biliShare.start();
    } else if (cfg.biliBridge.share.enabled) {
      log('[B站分享] 没有白名单群，未启动');
    }
  }

  startDshWatch();
  startSnowlumaWatch();
  startConsoleServer();

  await pumpMux();
}

process.on('SIGINT', () => {
  log('退出中…');
  saveState();
  releaseLock();
  process.exit(0);
});
process.on('SIGTERM', () => {
  saveState();
  releaseLock();
  process.exit(0);
});
process.on('unhandledRejection', (error) => {
  // 打出 stack：只记 message 的话，「偶发一次」和「已经坏了六小时」看起来一模一样。
  log('未处理异常:', error?.stack ?? error?.message ?? error);
});
/**
 * 未捕获异常兜底。
 *
 * 为什么必须有：`log()` 是从 SnowLuma SDK 的 socket 事件回调里被调用的，而 SDK 的
 * emitter 逐个调用监听器、不做任何保护。stdout 的读者（守护 cmd 窗口）一旦消失，
 * `console.log` 会抛 EPIPE —— 这个异常会一路穿过 log() → 监听器 → emit → socket 回调，
 * 变成 uncaughtException。没有兜底的话整个 24/7 进程直接死掉且不留堆栈，
 * 在 start.bat 的重启循环里就变成「每 5 秒崩一次」。
 */
const TRANSIENT_ERR_CODES = new Set(['ECONNRESET', 'EPIPE', 'ECONNABORTED', 'ETIMEDOUT', 'ERR_STREAM_DESTROYED', 'ERR_STREAM_WRITE_AFTER_END']);
let transientCrashWindow = { count: 0, from: 0 };
process.on('uncaughtException', (error) => {
  const code = String(error?.code ?? '');
  if (TRANSIENT_ERR_CODES.has(code)) {
    // 上游/MCP 侧 socket 断开是常态（长轮询尤其常见）：记一条日志继续跑，
    // 不能让一次 read ECONNRESET 把 24/7 的桥接打死。
    try { log(`瞬时网络异常（已忽略）：${code} ${error?.message ?? ''}`); } catch {}
    const now = Date.now();
    if (now - transientCrashWindow.from > 60000) transientCrashWindow = { count: 0, from: now };
    transientCrashWindow.count += 1;
    if (transientCrashWindow.count <= 50) return;
    try { log('瞬时网络异常一分钟内超过 50 次，按致命处理'); } catch {}
  }
  try { log('致命异常（进程即将退出）:', error?.stack ?? error?.message ?? error); } catch {}
  try { saveState(); } catch {}
  releaseLock();
  process.exit(1);
});
process.on('exit', () => releaseLock());
