# bridge 域图（阶段 3 第 0 步 · 只读分析）

> 生成脚本：`_dev/_map-bridge.cjs`；源文件 `src/bridge.js`（17349 行）。
> `main()` 占 1917–17296 行（15380 行），内部一级函数 **340** 个、一级状态 **181** 个。

## 域概览

| 域 | 函数数 | 行数 | 最大的几个 |
| --- | --- | --- | --- |
| console/HTTP | 7 | 5555 | startConsoleServer(4790) · handleIncoming(605) · handlePokeNotice(68) · handlePendingAnswer(60) · tokenGuardWakeBlock(19) |
| 其它 | 141 | 3135 | pumpMux(519) · socialLoopTick(117) · closeConversationV2(95) · splitLongSegment(76) · runSlangExtraction(66) |
| QQ 收发 | 55 | 1652 | sendWakePromptV2(178) · sendVoiceV2(83) · fetchOneBotImage(79) · appendSocialV2Message(79) · sendStickerV2(73) |
| 唤醒/闸门 | 62 | 1402 | runPurposeOnce(228) · scheduleProactiveCheckV2(85) · fireMorningGreeting(81) · scheduleWakeV2(81) · buildWakeSnapshotV2(65) |
| 会话/记忆 | 46 | 927 | deliverPromptNow(142) · ensureSession(111) · maybeRollSessionV2(51) · retireSession(50) · ensureSlangLearnerSession(47) |
| 状态/持久化 | 8 | 322 | loadSocialV2State(153) · ensureChatModel(73) · saveSocialV2State(47) · readThroughSeqV2(15) · saveSlangStore(13) |
| 语音/TTS | 13 | 257 | resolveVoicePathForV2(70) · synthesizeVoiceText(53) · voiceCfg(41) · recordVoiceSentV2(21) · voiceBudgetCheck(16) |
| 桌宠/其它 | 6 | 96 | snowlumaHealthSnapshot(33) · pollSnowlumaStatus(25) · reportSnowlumaHealth(14) · petFocusEnabled(10) · startSnowlumaWatch(9) |
| B站 | 2 | 18 | biliStartEnabledByUnified(12) · readPurposeBiliEntries(6) |

## 共享状态（跨域访问 ≥2 个域）

| 状态 | 行 | 被哪些域用 |
| --- | --- | --- |
| `cfg` | 1918 | 唤醒/闸门×50，桌宠/其它×2，其它×100，状态/持久化×6，语音/TTS×1，QQ 收发×47，会话/记忆×20，console/HTTP×158 |
| `gateEvents` | 1925 | 其它×5，QQ 收发×5 |
| `purposeState` | 1950 | 唤醒/闸门×46，console/HTTP×3 |
| `purposeRun` | 1961 | 唤醒/闸门×15，console/HTTP×1 |
| `biliMemory` | 2041 | 唤醒/闸门×1，会话/记忆×1，console/HTTP×7，B站×1 |
| `slangEntries` | 2046 | 其它×3，状态/持久化×2，会话/记忆×1，console/HTTP×32 |
| `slangStoreWritable` | 2049 | 状态/持久化×1，console/HTTP×2 |
| `slangWindows` | 2056 | 其它×8，console/HTTP×6 |
| `slangExtractionCooldowns` | 2057 | 其它×2，console/HTTP×4 |
| `slangSubmitTimes` | 2058 | 其它×3，console/HTTP×4 |
| `feedbackTimes` | 2059 | 其它×1，console/HTTP×2 |
| `slangResearchingIds` | 2060 | 其它×4，console/HTTP×1 |
| `learnerSessions` | 2061 | 其它×3，会话/记忆×5 |
| `learnerCollectors` | 2062 | 其它×4，会话/记忆×1 |
| `learnerWaiters` | 2063 | 其它×6，会话/记忆×1 |
| `slangLearnerSessionId` | 2064 | 其它×1，会话/记忆×17 |
| `stickerEntries` | 2071 | 其它×18，状态/持久化×1，QQ 收发×3，console/HTTP×6 |
| `stickerStoreWritable` | 2072 | 状态/持久化×1，console/HTTP×2 |
| `stickerSyncedAt` | 2079 | 其它×4，console/HTTP×4 |
| `voiceSendTimes` | 2170 | 语音/TTS×3，console/HTTP×1 |
| `gateSessions` | 2981 | 唤醒/闸门×3，其它×3 |
| `api` | 3465 | 唤醒/闸门×9，其它×11，状态/持久化×1，QQ 收发×1，会话/记忆×16，console/HTTP×202 |
| `collectors` | 3490 | 其它×8，会话/记忆×1，console/HTTP×3 |
| `sendToolSucceededSessions` | 3491 | 其它×6，会话/记忆×1，console/HTTP×3 |
| `v2TurnStartAt` | 3492 | 其它×9，会话/记忆×1，console/HTTP×3 |
| `toolCallNames` | 3493 | 其它×7，会话/记忆×1，console/HTTP×3 |
| `pendingSendToolCalls` | 3494 | 其它×7，会话/记忆×1，console/HTTP×3 |
| `pendingWakeKeys` | 3496 | 唤醒/闸门×1，其它×9，QQ 收发×4，会话/记忆×2，console/HTTP×3 |
| `activeWaits` | 3500 | 其它×2，console/HTTP×3 |
| `turnLeaseNoted` | 3519 | 其它×5，会话/记忆×1，console/HTTP×2 |
| `wakeConfigUpdatedKeys` | 3521 | 其它×5，console/HTTP×4 |
| `markReadCalledKeys` | 3522 | 其它×6，console/HTTP×4 |
| `wakeConfigMissCount` | 3523 | 其它×6，console/HTTP×4 |
| `reverse` | 3524 | 唤醒/闸门×3，其它×1，会话/记忆×4，console/HTTP×4 |
| `sharedMode` | 3558 | 其它×1，QQ 收发×1，会话/记忆×3，console/HTTP×3 |
| `activeKeyBySession` | 3560 | QQ 收发×1，会话/记忆×3，console/HTTP×1 |
| `sessionPromises` | 3589 | 会话/记忆×3，console/HTTP×4 |
| `promptQueues` | 3590 | 其它×4，会话/记忆×10 |
| `tokenLedger` | 3596 | 其它×1，会话/记忆×6，console/HTTP×5 |
| `sessionModels` | 3617 | 其它×1，会话/记忆×3 |
| `dshReady` | 3735 | 唤醒/闸门×3，其它×4，会话/记忆×1，console/HTTP×4 |
| `currentMode` | 3738 | 唤醒/闸门×11，其它×8，QQ 收发×3，会话/记忆×10，console/HTTP×50 |
| `closedAgentPreset` | 3743 | 唤醒/闸门×5，其它×1，console/HTTP×7 |
| `dshPresetIds` | 3746 | 唤醒/闸门×3，其它×3，会话/记忆×3 |
| `dshDefaultPreset` | 3747 | 唤醒/闸门×3，其它×2 |
| `queued` | 3748 | QQ 收发×3，会话/记忆×5，console/HTTP×5 |
| `queuedHintAt` | 3749 | 其它×1，console/HTTP×5 |
| `QUEUE_MAX` | 3750 | 会话/记忆×2，console/HTTP×2 |
| `enqueueForRetry` | 3756 | 会话/记忆×1，console/HTTP×1 |
| `snowlumaHealth` | 4375 | 桌宠/其它×19，其它×6，语音/TTS×2，QQ 收发×16 |
| `sessionEpoch` | 9533 | 会话/记忆×4，console/HTTP×4 |
| `pending` | 9536 | 唤醒/闸门×8，其它×14，状态/持久化×1，会话/记忆×3，console/HTTP×14 |
| `lastSendFailed` | 9551 | 其它×2，QQ 收发×5 |
| `fishGroupNames` | 9553 | 其它×1，QQ 收发×4 |
| `fishChatWindows` | 9554 | 其它×3，console/HTTP×1 |
| `MAX_MEDIA_BYTES` | 9984 | 其它×5，QQ 收发×5，console/HTTP×1 |
| `MAX_MEDIA_PIXELS` | 9985 | 其它×1，console/HTTP×1 |
| `modelAppliedSessions` | 10423 | 状态/持久化×3，会话/记忆×1，console/HTTP×2 |
| `sessionEffort` | 10425 | 唤醒/闸门×2，状态/持久化×1，会话/记忆×2 |
| `lastDefaultModelError` | 10460 | 其它×3，状态/持久化×1 |
| `randInt` | 10669 | 唤醒/闸门×1，其它×6，QQ 收发×2 |
| `selfNickname` | 10673 | 唤醒/闸门×3，其它×2，会话/记忆×2 |
| `selfDisplayName` | 10677 | 其它×1，QQ 收发×1，console/HTTP×1 |
| `selfUserId` | 10678 | 其它×2，QQ 收发×4，会话/记忆×1，console/HTTP×2 |
| `social` | 10680 | 唤醒/闸门×5，其它×69，状态/持久化×1，QQ 收发×6，会话/记忆×8，console/HTTP×41 |
| `socialV2` | 10692 | 唤醒/闸门×24，其它×31，状态/持久化×7，语音/TTS×5，QQ 收发×20，会话/记忆×7，console/HTTP×154 |
| `messageMediaStore` | 10699 | 其它×2，QQ 收发×3，console/HTTP×5 |
| `seenForwardIds` | 10701 | 状态/持久化×5，QQ 收发×2，console/HTTP×7 |
| `WAKE_TRIGGER_KEYS` | 10727 | 唤醒/闸门×1，状态/持久化×1，console/HTTP×1 |
| `ownerPrivacyApproval` | 10813 | 其它×4，console/HTTP×4 |
| `initialPrompts` | 11188 | 会话/记忆×8，console/HTTP×2 |
| `initialPromptsWritable` | 11189 | 会话/记忆×4，console/HTTP×2 |
| `presence` | 13332 | 唤醒/闸门×1，其它×5，console/HTTP×1 |
| `roleState` | 14298 | 唤醒/闸门×3，其它×2，console/HTTP×9 |
| `card` | 14299 | 唤醒/闸门×2，其它×1，QQ 收发×3，会话/记忆×2，console/HTTP×8 |
| `name` | 14309 | 唤醒/闸门×6，其它×16，语音/TTS×4，QQ 收发×15，会话/记忆×3，console/HTTP×62 |
| `roleLine` | 14316 | 唤醒/闸门×4，console/HTTP×2 |
| `st` | 14318 | 唤醒/闸门×132，其它×247，状态/持久化×51，语音/TTS×6，QQ 收发×157，会话/记忆×39，console/HTTP×306 |
| `tokenLine` | 14319 | 唤醒/闸门×2，console/HTTP×3 |
| `preSleepMs` | 14320 | 唤醒/闸门×2，console/HTTP×8 |
| `bot` | 16960 | 桌宠/其它×3，其它×11，QQ 收发×12，console/HTTP×8 |

## 拆分批次的候选边界

按「状态耦合最少」排序（跨域共享的状态越少，越适合先切）：

- **console/HTTP**：独占状态 15 个（`biliDynamics` `biliShare` `lastForcedAgentStickerSync` `voiceLastSpeaker` `voiceLastSentAt` `voiceOwnerAt`），函数 7 个 / 5555 行
- **其它**：独占状态 24 个（`turnGuard` `slangTaskChain` `TURN_BUSY_LEASE_MS` `emptyTurnStreak` `dshCheckStarted` `checkDsh`），函数 141 个 / 3135 行
- **QQ 收发**：独占状态 15 个（`SEND_CHANNEL_SUSPEND_MS` `sendChain` `OWNER_SHARE_APPROVE_RE` `friendListCache` `groupMemberNameCache` `GROUP_MEMBER_NAME_TTL_MS`），函数 55 个 / 1652 行
- **唤醒/闸门**：独占状态 20 个（`PURPOSE_FILE` `purposeStateMtime` `purposeTimer` `purposeLastLog` `PURPOSE_CONFIG_FILE` `purposeCarrierCache`），函数 62 个 / 1402 行
- **会话/记忆**：独占状态 9 个（`SHARED_SESSION_PROMISE_KEY` `contextTelemetry` `telemetryWakeSeq` `lastWakePromptMeta` `nominalModel` `roleHintCache`），函数 46 个 / 927 行
- **状态/持久化**：独占状态 2 个（`modelAppliedEffort` `modelsWithoutEffort`），函数 8 个 / 322 行
- **语音/TTS**：独占状态 0 个，函数 13 个 / 257 行
- **桌宠/其它**：独占状态 6 个（`PET_FOCUS_FILE` `petFocusCache` `petFocusLogAt` `snowlumaWatchStarted` `SNOWLUMA_STATUS_POLL_MS` `SNOWLUMA_SILENCE_WARN_MS`），函数 6 个 / 96 行
- **B站**：独占状态 1 个（`biliStartCache`），函数 2 个 / 18 行
