# 待迁清单（阶段 1.4 自动生成）

生成时间：2026-12-11T14:24:30.667Z

> 行范围 = 从声明行到大括号配平处（粗粒度估算，字符串里的括号会被误算，误差 ±几行）。

## `plugins/surfcore/lib/index.js`

目标：≤300 行（装配 + 生命周期）。

共 128 个，合计 6824 行。

| 名称 | 行范围 | 行数 |
| --- | --- | ---: |
| apply | 180–3853 | 3674 |
| handleDiagnostics | 1676–1893 | 218 |
| handleConfig | 852–1038 | 187 |
| handleModules | 3487–3629 | 143 |
| handleBridge | 3025–3162 | 138 |
| handlePersona | 1129–1227 | 99 |
| handlePurpose | 2341–2436 | 96 |
| runInstall | 1566–1657 | 92 |
| handleCharacters | 1041–1126 | 86 |
| watchStartupCompletion | 2076–2159 | 84 |
| handleServices | 2936–3014 | 79 |
| handleImpressions | 1299–1376 | 78 |
| overview | 775–849 | 75 |
| startComponent | 2501–2569 | 69 |
| launchSnowLuma | 1980–2044 | 65 |
| startLocalService | 2859–2918 | 60 |
| handleMode | 1421–1477 | 57 |
| handleDshRepair | 3376–3432 | 57 |
| handleGroupPolicy | 2167–2222 | 56 |
| stopComponent | 2571–2623 | 53 |
| switchCharacterEverywhere | 584–633 | 50 |
| handleWakeSettings | 2224–2267 | 44 |
| handleBrowse | 2278–2316 | 39 |
| handleMemoryCard | 1233–1270 | 38 |
| launchStatus | 2461–2495 | 35 |
| handleBilling | 3451–3485 | 35 |
| handleUpdates | 3295–3328 | 34 |
| startSchedulerNow | 433–465 | 33 |
| handleAlign | 1386–1418 | 33 |
| hideServiceWindowsNow | 2826–2857 | 32 |
| handleTokenBudget | 3333–3364 | 32 |
| ensureAdminProjection | 481–510 | 30 |
| route | 744–772 | 29 |
| maybeAutoStartBridge | 716–741 | 26 |
| showStartupPopup | 2048–2073 | 26 |
| handlePreferenceScan | 3227–3251 | 25 |
| handleOwnerAudit | 3262–3285 | 24 |
| snowlumaLaunchSpec | 2777–2799 | 23 |
| installChecks | 1523–1544 | 22 |
| ensureCharacterSystem | 516–536 | 21 |
| purposeAvailability | 2319–2339 | 21 |
| handleWatchHistory | 3203–3223 | 21 |
| dshProfileWithSurfcore | 1502–1521 | 20 |
| hideServiceWindows | 2804–2823 | 20 |
| handleExtensions | 1480–1497 | 18 |
| archiveBridgeRuntimeState | 566–582 | 17 |
| doctorFix | 1659–1674 | 16 |
| diagnoseSnowLuma | 1963–1978 | 16 |
| handleQqFishGuard | 3184–3199 | 16 |
| featureGate | 3640–3655 | 16 |
| allReady | 2090–2104 | 15 |
| stopLocalService | 2920–2934 | 15 |
| runBili | 3165–3179 | 15 |
| resolveSnowLumaLauncher | 1910–1923 | 14 |
| runLaunchAction | 2625–2638 | 14 |
| readServiceLog | 2721–2734 | 14 |
| serviceState | 2759–2772 | 14 |
| pluginLog | 117–129 | 13 |
| stopAllBridgeSessions | 551–563 | 13 |
| readTextTail | 142–153 | 12 |
| bridgeStaleReason | 698–709 | 12 |
| snowLumaWebui | 1934–1945 | 12 |
| openLocalUrl | 1948–1959 | 12 |
| successLines | 2093–2104 | 12 |
| voicePacksSnapshot | 2448–2459 | 12 |
| portPid | 2736–2747 | 12 |
| idleSchedulerStatus | 419–429 | 11 |
| writeCharacterRolePointer | 538–548 | 11 |
| startSyncTimer | 666–676 | 11 |
| runCommand | 1554–1564 | 11 |
| persistModuleEnabled | 228–237 | 10 |
| stopSchedulerNow | 466–475 | 10 |
| runCharacterAutoSave | 650–659 | 10 |
| readImpressionsDoc | 1281–1290 | 10 |
| portOpen | 1899–1908 | 10 |
| billingDayTotal | 3437–3446 | 10 |
| readOwnVersion | 102–110 | 9 |
| activateExtensions | 679–687 | 9 |
| layerPaths | 1130–1138 | 9 |
| fetchJsonShort | 2749–2757 | 9 |
| fileInfo | 159–166 | 8 |
| onebot | 1966–1973 | 8 |
| explicitModuleOverrides | 218–224 | 7 |
| currentDshUrl | 689–695 | 7 |
| summarize | 2169–2175 | 7 |
| voiceSettingsSnapshot | 3017–3023 | 7 |
| readJson | 3491–3497 | 7 |
| one | 3582–3588 | 7 |
| writeImpressionsDoc | 1292–1297 | 6 |
| handleMemoryCardFull | 1378–1383 | 6 |
| handleLogs | 3254–3259 | 6 |
| safeBackupName | 131–135 | 5 |
| countByLevel | 1309–1313 | 5 |
| installStep | 1548–1552 | 5 |
| qqReady | 2085–2089 | 5 |
| normalizeLaunchComponents | 2442–2446 | 5 |
| servicesDir | 2683–2687 | 5 |
| pidAlive | 2698–2702 | 5 |
| writeServicePid | 2715–2719 | 5 |
| run | 3405–3409 | 5 |
| parseModeState | 168–171 | 4 |
| platformStartState | 412–415 | 4 |
| impressionsPath | 1276–1279 | 4 |
| findSnowLumaInstall | 1927–1930 | 4 |
| esc | 2053–2056 | 4 |
| serviceById | 2678–2681 | 4 |
| coreOk | 3089–3092 | 4 |
| readBillingDays | 3447–3450 | 4 |
| readTextFile | 137–139 | 3 |
| mtimeIso | 155–157 | 3 |
| QQ_STATE_DIR | 173–175 | 3 |
| platformStartEnabled | 416–418 | 3 |
| groups | 1837–1839 | 3 |
| launchItem | 2497–2499 | 3 |
| readJsonFileSafe | 2694–2696 | 3 |
| servicePidFile | 2707–2709 | 3 |
| readServicePid | 2711–2713 | 3 |
| handlePlatforms | 3288–3290 | 3 |
| pack | 2549–2550 | 2 |
| running | 2600–2601 | 2 |
| done | 1567–1567 | 1 |
| add | 1679–1679 | 1 |
| done | 1902–1902 | 1 |
| psQuote | 2290–2290 | 1 |
| writeOut | 2292–2292 | 1 |
| finish | 2832–2832 | 1 |
| fail | 3490–3490 | 1 |
| exists | 3507–3507 | 1 |


## `src/bridge.js`

目标：≤200 行装配器。先搬纯函数候选。

共 524 个，合计 31323 行。

| 名称 | 行范围 | 行数 | 备注 |
| --- | --- | ---: | --- |
| main | 1917–17296 | 15380 | 含状态 |
| startConsoleServer | 4741–9530 | 4790 | 含状态 |
| handleIncoming | 15533–16137 | 605 | 含状态 |
| pumpMux | 16439–16957 | 519 | 含状态 |
| loadConfig | 879–1380 | 502 | 含状态 |
| runPurposeOnce | 12261–12488 | 228 | 含状态 |
| sendWakePromptV2 | 14503–14680 | 178 | 含状态 |
| buildWakePromptV2 | 14324–14492 | 169 | 纯函数候选 |
| loadSocialV2State | 10977–11129 | 153 | 含状态 |
| deliverPromptNow | 12789–12930 | 142 | 含状态 |
| socialLoopTick | 12993–13109 | 117 | 含状态 |
| ensureSession | 10556–10666 | 111 | 含状态 |
| closeConversationV2 | 11694–11788 | 95 | 含状态 |
| scheduleProactiveCheckV2 | 15330–15414 | 85 | 含状态 |
| sendVoiceV2 | 2476–2558 | 83 | 含状态 |
| fireMorningGreeting | 12685–12765 | 81 | 含状态 |
| scheduleWakeV2 | 14796–14876 | 81 | 含状态 |
| fetchOneBotImage | 10047–10125 | 79 | 含状态 |
| appendSocialV2Message | 13780–13858 | 79 | 含状态 |
| splitLongSegment | 9596–9671 | 76 | 纯函数候选 |
| segmentsToText | 1735–1809 | 75 | 纯函数候选 |
| sendStickerV2 | 2666–2738 | 73 | 含状态 |
| ensureChatModel | 10482–10554 | 73 | 含状态 |
| appendHistoryCatchupV2 | 15040–15111 | 72 | 含状态 |
| resolveVoicePathForV2 | 2349–2418 | 70 | 含状态 |
| promise | 10590–10657 | 68 | 含状态 |
| appendMemoryV2 | 11809–11876 | 68 | 含状态 |
| handlePokeNotice | 16226–16293 | 68 | 含状态 |
| flushQueue | 4193–4259 | 67 | 含状态 |
| checkDsh | 4260–4326 | 67 | 含状态 |
| runSlangExtraction | 3190–3255 | 66 | 含状态 |
| resolveReplyInfo | 13662–13726 | 65 | 含状态 |
| buildWakeSnapshotV2 | 14179–14243 | 65 | 纯函数候选 |
| acquireLock | 1460–1522 | 63 | 含状态 |
| fetchMediaData | 10198–10259 | 62 | 含状态 |
| evaluateConversationFishGuard | 11373–11434 | 62 | 含状态 |
| handlePendingAnswer | 16164–16223 | 60 | 含状态 |
| newMsgs | 13031–13089 | 59 | 含状态 |
| getSocialV2State | 10921–10975 | 55 | 含状态 |
| collectStickerV2 | 2827–2880 | 54 | 含状态 |
| runSlangResearch | 3257–3310 | 54 | 含状态 |
| auditDshHealth | 3952–4005 | 54 | 含状态 |
| readBody | 4826–4879 | 54 | 含状态 |
| synthesizeVoiceText | 2266–2318 | 53 | 含状态 |
| ensureGateSession | 3069–3121 | 53 | 含状态 |
| applyHealedTokens | 17073–17125 | 53 | 含状态 |
| gateInstanceFor | 2999–3049 | 51 | 含状态 |
| maybeRollSessionV2 | 4026–4076 | 51 | 含状态 |
| refreshMode | 3771–3820 | 50 | 含状态 |
| retireSession | 4078–4127 | 50 | 含状态 |
| onebotSend | 9782–9830 | 49 | 含状态 |
| evaluateWakeTriggerV2 | 14069–14116 | 48 | 含状态 |
| ensureSlangLearnerSession | 2901–2947 | 47 | 含状态 |
| getImageDimensions | 9909–9955 | 47 | 含状态 |
| saveSocialV2State | 11131–11177 | 47 | 含状态 |
| warmPurposeState | 12521–12566 | 46 | 含状态 |
| resolveMediaList | 10153–10196 | 44 | 含状态 |
| fetchOneBotHistory | 14956–14999 | 44 | 含状态 |
| biliGroupList | 17246–17289 | 44 | 含状态 |
| extractMediaFromSegments | 1827–1869 | 43 | 含状态 |
| reconcileAllowlist | 4431–4473 | 43 | 含状态 |
| sendMessagesV2 | 10335–10377 | 43 | 含状态 |
| loadInitialPrompts | 11210–11252 | 43 | 含状态 |
| noteSendFailure | 4569–4610 | 42 | 含状态 |
| sendBurstToQQ | 9738–9779 | 42 | 含状态 |
| voiceCfg | 2202–2242 | 41 | 含状态 |
| flushSummaries | 13117–13157 | 41 | 含状态 |
| appendSocialV2Poke | 13861–13901 | 41 | 含状态 |
| pruneStaleGroupSessions | 4134–4173 | 40 | 含状态 |
| roleRawContent | 13173–13212 | 40 | 含状态 |
| runHistoryCatchUp | 15141–15180 | 40 | 含状态 |
| stickerMatchFor | 2765–2803 | 39 | 含状态 |
| tryGetImage | 10077–10115 | 39 | 含状态 |
| preparePurposeContext | 12221–12259 | 39 | 含状态 |
| setupSleepTimerV2 | 15182–15220 | 39 | 含状态 |
| sendVoiceForV2 | 2626–2663 | 38 | 含状态 |
| historyCandidateFromRaw | 15001–15038 | 38 | 含状态 |
| guardTurnEvent | 16400–16437 | 38 | 含状态 |
| resolveReplyTargetV2 | 13729–13765 | 37 | 含状态 |
| biliCardDetail | 1698–1733 | 36 | 含状态 |
| formatParticipationV2 | 11578–11612 | 35 | 纯函数候选 |
| loadState | 1389–1422 | 34 | 含状态 |
| notifySendChannelUp | 4520–4553 | 34 | 含状态 |
| snowlumaHealthSnapshot | 4642–4674 | 33 | 含状态 |
| defaultWakeConfigV2 | 10739–10771 | 33 | 含状态 |
| syncStickerLibrary | 2106–2136 | 31 | 含状态 |
| gateShouldWake | 3158–3188 | 31 | 含状态 |
| formatMemoryV2 | 11627–11657 | 31 | 纯函数候选 |
| resolveGroupMemberName | 13615–13645 | 31 | 含状态 |
| recordTurnStop | 16367–16397 | 31 | 含状态 |
| verifyVoiceMessageSent | 2591–2620 | 30 | 含状态 |
| checkProactiveAt | 13417–13446 | 30 | 含状态 |
| appendToolLog | 13963–13992 | 30 | 含状态 |
| replayPendingWakeReasonsV2 | 14888–14917 | 30 | 含状态 |
| clearSocialV2Timers | 15416–15445 | 30 | 含状态 |
| findMessageMedia | 10269–10297 | 29 | 含状态 |
| computeGapsV2 | 10305–10333 | 29 | 纯函数候选 |
| bridgeDailyUsage | 11490–11518 | 29 | 含状态 |
| currentRoleHintV2 | 13541–13569 | 29 | 含状态 |
| recordSelfMemoryEvent | 15502–15530 | 29 | 含状态 |
| roleSummaries | 505–532 | 28 | 含状态 |
| rebuildInFlightCollector | 3682–3709 | 28 | 含状态 |
| createCappedLogger | 1546–1572 | 27 | 含状态 |
| setInitialPrompt | 11282–11308 | 27 | 含状态 |
| sendGroupWithAt | 13389–13415 | 27 | 含状态 |
| recordSentMessagesV2 | 13903–13929 | 27 | 含状态 |
| catchUpHistoryForConversation | 15113–15139 | 27 | 含状态 |
| pollSnowlumaStatus | 4699–4723 | 25 | 含状态 |
| fetchFaceMedia | 10127–10151 | 25 | 含状态 |
| assertGroupMember | 13589–13613 | 25 | 含状态 |
| recordMemoryInboxEvent | 15475–15499 | 25 | 含状态 |
| run | 3018–3041 | 24 | 含状态 |
| sendToQQ | 9556–9579 | 24 | 含状态 |
| planSocialTimeline | 9711–9734 | 24 | 含状态 |
| probeOneBotSendable | 12660–12683 | 24 | 含状态 |
| roleHintForMode | 13271–13294 | 24 | 含状态 |
| fmtHM | 13354–13377 | 24 | 纯函数候选 |
| scheduleReplyCheckV2 | 14689–14712 | 24 | 含状态 |
| resolveChatModel | 10433–10455 | 23 | 含状态 |
| ensureWakeableV2 | 10897–10919 | 23 | 含状态 |
| triggerActiveDurationExit | 12053–12075 | 23 | 含状态 |
| armProactiveDive | 15277–15299 | 23 | 含状态 |
| currentMiss | 16627–16649 | 23 | 含状态 |
| processPromptQueue | 12953–12974 | 22 | 含状态 |
| presenceState | 13356–13377 | 22 | 含状态 |
| convertExampleSpacesToComma | 13471–13492 | 22 | 含状态 |
| ensureGroupMeta | 14033–14054 | 22 | 含状态 |
| isConversationBusyV2 | 14729–14750 | 22 | 纯函数候选 |
| cancelPendingEntry | 16140–16161 | 22 | 含状态 |
| roleWarnings | 483–503 | 21 | 含状态 |
| recordVoiceSentV2 | 2561–2581 | 21 | 含状态 |
| wakeBacklogConversations | 4479–4499 | 21 | 含状态 |
| notePurposeTurnEnded | 12591–12611 | 21 | 含状态 |
| registerPending | 16295–16315 | 21 | 含状态 |
| describeError | 17143–17163 | 21 | 含状态 |
| onebotSendSegments | 9834–9853 | 20 | 含状态 |
| fishGuardSendBlock | 11437–11456 | 20 | 含状态 |
| enterActive | 11968–11987 | 20 | 含状态 |
| purposeContextBlocks | 12180–12199 | 20 | 含状态 |
| scheduleMorningGreeting | 12767–12786 | 20 | 含状态 |
| findCjkSpaceWarning | 13496–13515 | 20 | 含状态 |
| findSplitBoundaryWarning | 13520–13539 | 20 | 含状态 |
| sanitizeToolArgs | 14011–14030 | 20 | 含状态 |
| rememberAgentToken | 707–725 | 19 | 含状态 |
| setStickerRemarkV2 | 2806–2824 | 19 | 含状态 |
| recordSessionSnapshot | 3649–3667 | 19 | 含状态 |
| splitByCjkSpaces | 9688–9706 | 19 | 纯函数候选 |
| tokenGuardWakeBlock | 11534–11552 | 19 | 含状态 |
| notifySendChannelDown | 4501–4518 | 18 | 含状态 |
| preSleepWaitBlockedV2 | 10850–10867 | 18 | 含状态 |
| buildProactivePrompt | 12094–12111 | 18 | 纯函数候选 |
| trackTurnEvent | 16329–16346 | 18 | 含状态 |
| saveInitialPrompts | 11254–11270 | 17 | 含状态 |
| appendRecentMessage | 11935–11951 | 17 | 含状态 |
| rollPresenceWindows | 13336–13352 | 17 | 含状态 |
| hardenStateDirAcl | 409–424 | 16 | 含状态 |
| log | 1583–1598 | 16 | 含状态 |
| firstCardUrl | 1649–1664 | 16 | 纯函数候选 |
| reloadPurposeStateIfChanged | 2022–2037 | 16 | 含状态 |
| voiceBudgetCheck | 2444–2459 | 16 | 含状态 |
| safeForwardIds | 13801–13816 | 16 | 纯函数候选 |
| saveQqSelfIdentity | 14275–14290 | 16 | 含状态 |
| restoreProactiveWake | 15301–15316 | 16 | 含状态 |
| healTokenIfStale | 17166–17181 | 16 | 含状态 |
| settingFromDshNamespace | 215–229 | 15 | 含状态 |
| renameWithRetry | 269–283 | 15 | 含状态 |
| recordWakeRequester | 348–362 | 15 | 含状态 |
| consolePortInUse | 1444–1458 | 15 | 含状态 |
| describeCardJson | 1666–1680 | 15 | 含状态 |
| applyStickerNoteV2 | 2742–2756 | 15 | 含状态 |
| waitLearnerTurn | 2960–2974 | 15 | 含状态 |
| reconcileSessionPolicies | 4175–4189 | 15 | 含状态 |
| remember | 8807–8821 | 15 | 含状态 |
| resolveDefaultModel | 10467–10481 | 15 | 含状态 |
| normalizeSpeakerIdsV2 | 10707–10721 | 15 | 纯函数候选 |
| refreshDefaultWakeConfigV2 | 10775–10789 | 15 | 含状态 |
| recordFishWindow | 11326–11340 | 15 | 含状态 |
| assessClosureV2 | 11666–11680 | 15 | 含状态 |
| isDirectedAtAi | 11908–11922 | 15 | 纯函数候选 |
| cleanupSocialForModeChange | 12004–12018 | 15 | 含状态 |
| purposeConversations | 12126–12140 | 15 | 含状态 |
| purposeLogWait | 12201–12215 | 15 | 含状态 |
| greetingFriendCheck | 12638–12652 | 15 | 含状态 |
| scheduleSocialReply | 12976–12990 | 15 | 含状态 |
| redactSensitive | 13995–14009 | 15 | 含状态 |
| readThroughSeqV2 | 14120–14134 | 15 | 含状态 |
| personaWakeBlockV2 | 14297–14311 | 15 | 含状态 |
| historyCatchUpTargets | 14940–14954 | 15 | 含状态 |
| backupPresetFile | 623–636 | 14 | 含状态 |
| appendPublicFeed | 816–829 | 14 | 含状态 |
| publicSlangEntry | 3359–3372 | 14 | 含状态 |
| recordSessionUsage | 3628–3641 | 14 | 含状态 |
| reportSnowlumaHealth | 4677–4690 | 14 | 含状态 |
| saveSlangStore | 2882–2894 | 13 | 含状态 |
| enqueueForRetry | 3756–3768 | 13 | 含状态 |
| resolvePresetName | 3856–3868 | 13 | 含状态 |
| noteSendSuccess | 4555–4567 | 13 | 含状态 |
| getVoicePacksCached | 4793–4805 | 13 | 含状态 |
| isUnderState | 9404–9416 | 13 | 纯函数候选 |
| splitByPlaceholder | 9624–9636 | 13 | 纯函数候选 |
| base64FromMaybe | 9957–9969 | 13 | 含状态 |
| acceptImageBuffer | 10033–10045 | 13 | 含状态 |
| tryUrls | 10063–10075 | 13 | 含状态 |
| ensureFishGroupName | 11341–11353 | 13 | 含状态 |
| bridgeBudgetLimits | 11476–11488 | 13 | 含状态 |
| proactiveCandidates | 12080–12092 | 13 | 含状态 |
| alignmentLinks | 13230–13242 | 13 | 含状态 |
| readToolLog | 13947–13959 | 13 | 含状态 |
| acknowledgeMessagesV2 | 14158–14170 | 13 | 含状态 |
| tryAdd | 14214–14226 | 13 | 含状态 |
| busyReasonV2 | 14715–14727 | 13 | 含状态 |
| turnBudgetHits | 16353–16365 | 13 | 含状态 |
| atomicWriteJson | 286–297 | 12 | 含状态 |
| readGroupPolicy | 327–338 | 12 | 含状态 |
| alignmentBriefBlock | 833–844 | 12 | 含状态 |
| describeCardXml | 1682–1693 | 12 | 含状态 |
| getStickerImageData | 2146–2157 | 12 | 含状态 |
| resolveVoicePathForOperator | 2425–2436 | 12 | 含状态 |
| maybeQueueSlangExtraction | 3312–3323 | 12 | 含状态 |
| feedSlangWindow | 3327–3338 | 12 | 含状态 |
| refreshPresetList | 3823–3834 | 12 | 含状态 |
| retries | 4237–4248 | 12 | 含状态 |
| setAccountOnline | 4628–4639 | 12 | 含状态 |
| auditAndSend | 10406–10417 | 12 | 含状态 |
| privacyBlockFor | 10824–10835 | 12 | 含状态 |
| computeWakeSafetyV2 | 10882–10893 | 12 | 纯函数候选 |
| suggestQuietMsV2 | 11614–11625 | 12 | 含状态 |
| noteClosureReopenV2 | 11796–11807 | 12 | 含状态 |
| isDirectAddress | 11894–11905 | 12 | 纯函数候选 |
| purposeTick | 12503–12514 | 12 | 含状态 |
| startPurposeLoop | 12568–12579 | 12 | 含状态 |
| deliverPrompt | 12940–12951 | 12 | 含状态 |
| memoryCardPromptBlock | 13256–13267 | 12 | 含状态 |
| buildRecentChatBlock | 13315–13326 | 12 | 纯函数候选 |
| biliStartEnabledByUnified | 17233–17244 | 12 | 含状态 |
| atomicWriteText | 365–375 | 11 | 含状态 |
| listPresetBackups | 638–648 | 11 | 含状态 |
| presetStatus | 650–660 | 11 | 含状态 |
| redactSensitiveText | 774–784 | 11 | 含状态 |
| unquoteJsonString | 792–802 | 11 | 含状态 |
| endpointOf | 2279–2289 | 11 | 含状态 |
| allowSlangSubmit | 3341–3351 | 11 | 含状态 |
| modePreset | 3871–3881 | 11 | 含状态 |
| isSafeLocalMediaPath | 9991–10001 | 11 | 纯函数候选 |
| learnerBudgetBlock | 11522–11532 | 11 | 含状态 |
| gatherPurposeMaterials | 12156–12166 | 11 | 含状态 |
| purposePersonaText | 12168–12178 | 11 | 含状态 |
| pruneReplyInfoCache | 13651–13661 | 11 | 含状态 |
| groupProfile | 14057–14067 | 11 | 含状态 |
| requestedReadThroughSeqV2 | 14146–14156 | 11 | 含状态 |
| selfIdentityTextV2 | 14259–14269 | 11 | 含状态 |
| readJsonSafe | 233–242 | 10 | 含状态 |
| loadOrCreateConsoleToken | 378–387 | 10 | 含状态 |
| listRoles | 436–445 | 10 | 含状态 |
| pickAutoEffort | 761–770 | 10 | 纯函数候选 |
| allowed | 1871–1880 | 10 | 含状态 |
| purposeCarrierNow | 1972–1981 | 10 | 含状态 |
| petFocusEnabled | 1991–2000 | 10 | 含状态 |
| invalidateSlangLearnerSession | 2949–2958 | 10 | 含状态 |
| pinEffort | 3073–3082 | 10 | 含状态 |
| withSlangContext | 3384–3393 | 10 | 含状态 |
| clearSharedSessionBinding | 3566–3575 | 10 | 含状态 |
| conversationLabelV2 | 3577–3586 | 10 | 含状态 |
| armPendingWakeLease | 3713–3722 | 10 | 含状态 |
| forgetConversationCaches | 3923–3932 | 10 | 含状态 |
| qqSendChannelStatus | 4404–4413 | 10 | 含状态 |
| mimeFromUrl | 9896–9905 | 10 | 含状态 |
| isProbablySafeImageFileRef | 10005–10014 | 10 | 纯函数候选 |
| captureSendGuard | 10388–10397 | 10 | 含状态 |
| pickWakeTriggersV2 | 10728–10737 | 10 | 纯函数候选 |
| isCjkLikeChar | 13457–13466 | 10 | 纯函数候选 |
| pruneGroupMemberNameCache | 13574–13583 | 10 | 含状态 |
| isQuoteTargetSelf | 13768–13777 | 10 | 纯函数候选 |
| appendFeedbackEntry | 13936–13945 | 10 | 含状态 |
| globalIdleInfo | 15265–15274 | 10 | 含状态 |
| proactiveHostKey | 15319–15328 | 10 | 含状态 |
| readActivityTail | 426–434 | 9 | 含状态 |
| validateRoleContent | 543–551 | 9 | 含状态 |
| normalizeOwnerQQ | 862–870 | 9 | 纯函数候选 |
| tryCreate | 1463–1471 | 9 | 含状态 |
| assertOutboundAuditOk | 2176–2184 | 9 | 含状态 |
| codedVoiceError | 2253–2261 | 9 | 含状态 |
| attempt | 2281–2289 | 9 | 含状态 |
| voiceLibrary | 2320–2328 | 9 | 含状态 |
| fetchModelCatalog | 3481–3489 | 9 | 含状态 |
| startSnowlumaWatch | 4725–4733 | 9 | 含状态 |
| entry | 5840–5848 | 9 | 含状态 |
| isCjkChar | 9675–9683 | 9 | 纯函数候选 |
| preSleepTriviallySatisfiedV2 | 10872–10880 | 9 | 含状态 |
| tokenGuardSendBlock | 11554–11562 | 9 | 含状态 |
| isMustReplyText | 11925–11933 | 9 | 纯函数候选 |
| runPurpose | 12493–12501 | 9 | 含状态 |
| noteModelMessagesV2 | 14136–14144 | 9 | 含状态 |
| replyTimingV2 | 14245–14253 | 9 | 含状态 |
| bubbleSchedule | 15232–15240 | 9 | 含状态 |
| nextBubbleStart | 15254–15262 | 9 | 含状态 |
| readConfigObject | 255–262 | 8 | 含状态 |
| validateRoleName | 534–541 | 8 | 含状态 |
| readPresetPromptText | 608–615 | 8 | 含状态 |
| auditOwner | 1610–1617 | 8 | 含状态 |
| savePurposeState | 2007–2014 | 8 | 含状态 |
| writeGateSessionFile | 3060–3067 | 8 | 含状态 |
| confirmedSlangListV2 | 3375–3382 | 8 | 含状态 |
| nominalModel | 3618–3625 | 8 | 含状态 |
| modeAllowed | 3837–3844 | 8 | 含状态 |
| stopRetiredSessionWork | 3905–3912 | 8 | 含状态 |
| consumeHandoffV2 | 4008–4015 | 8 | 含状态 |
| logThrottled | 4417–4424 | 8 | 含状态 |
| fail | 4832–4839 | 8 | 含状态 |
| redactExtra | 8926–8933 | 8 | 含状态 |
| mimeFromBuffer | 9887–9894 | 8 | 含状态 |
| refreshAllDefaultWakeConfigsV2 | 10792–10799 | 8 | 含状态 |
| fileStamp | 10984–10991 | 8 | 含状态 |
| nowStamp | 11112–11119 | 8 | 含状态 |
| formatInitialPromptV2 | 11314–11321 | 8 | 纯函数候选 |
| appendSummary | 11953–11960 | 8 | 含状态 |
| buildBatchPrompt | 12028–12035 | 8 | 纯函数候选 |
| recordRecentChat | 13306–13313 | 8 | 含状态 |
| buildWakeReminderPromptV2 | 14315–14322 | 8 | 纯函数候选 |
| privacyLine | 14432–14439 | 8 | 含状态 |
| buildWakeReminderPromptV2 | 14494–14501 | 8 | 纯函数候选 |
| restoreFiniteSleep | 14649–14656 | 8 | 含状态 |
| mcFocusActive | 14787–14794 | 8 | 含状态 |
| clearAllSocialV2Timers | 15447–15454 | 8 | 含状态 |
| syncTokenToFile | 17128–17135 | 8 | 含状态 |
| firstMeaningfulLine | 475–481 | 7 | 纯函数候选 |
| normalizeReasoningEffort | 746–752 | 7 | 纯函数候选 |
| releaseLock | 1523–1529 | 7 | 含状态 |
| auditOnce | 1603–1609 | 7 | 含状态 |
| withTimeout | 1629–1635 | 7 | 含状态 |
| canonicalV2Key | 1901–1907 | 7 | 含状态 |
| PURPOSE_FILE | 1936–1942 | 7 | 含状态 |
| limited | 2450–2456 | 7 | 纯函数候选 |
| gateCfg | 2991–2997 | 7 | 含状态 |
| withAlignmentContext | 3397–3403 | 7 | 含状态 |
| sharedMode | 3558–3564 | 7 | 含状态 |
| eventOf | 3684–3690 | 7 | 含状态 |
| noteReceiveHealth | 4613–4619 | 7 | 含状态 |
| isLiveAgentToken | 4780–4786 | 7 | 纯函数候选 |
| tokenMatches | 4906–4912 | 7 | 含状态 |
| gapMode | 7240–7246 | 7 | 含状态 |
| seenInRecent | 8797–8803 | 7 | 含状态 |
| redactKnownTokensOnly | 9540–9546 | 7 | 含状态 |
| mediaHintFor | 10261–10267 | 7 | 含状态 |
| list | 10828–10834 | 7 | 含状态 |
| normalizeInitialPromptText | 11197–11203 | 7 | 纯函数候选 |
| notePurposeOutbound | 12582–12588 | 7 | 含状态 |
| writeGreetingsState | 12626–12632 | 7 | 含状态 |
| peerAliasTagV2 | 13245–13251 | 7 | 含状态 |
| drainPromptQueue | 15456–15462 | 7 | 含状态 |
| writeGroupPolicy | 339–344 | 6 | 含状态 |
| forgetAgentToken | 728–733 | 6 | 含状态 |
| readRoleState | 848–853 | 6 | 含状态 |
| times | 1341–1346 | 6 | 含状态 |
| saveState | 1423–1428 | 6 | 含状态 |
| senderBlocked | 1893–1898 | 6 | 含状态 |
| logVoiceError | 2245–2250 | 6 | 含状态 |
| voicePathInsideLibrary | 2342–2347 | 6 | 含状态 |
| readGateSessionFile | 3054–3059 | 6 | 含状态 |
| rememberModel | 3620–3625 | 6 | 含状态 |
| stopSessionWorkOnly | 3939–3944 | 6 | 含状态 |
| startDshWatch | 4327–4332 | 6 | 含状态 |
| tokenEq | 4761–4766 | 6 | 含状态 |
| done | 4840–4845 | 6 | 含状态 |
| recentMinute | 7168–7173 | 6 | 含状态 |
| recentMinute | 7305–7310 | 6 | 含状态 |
| recentMinute | 7405–7410 | 6 | 含状态 |
| recentMinute | 8089–8094 | 6 | 含状态 |
| recentMinute | 8162–8167 | 6 | 含状态 |
| seenInUnread | 8798–8803 | 6 | 含状态 |
| recentMinute | 9282–9287 | 6 | 含状态 |
| singleLineForQQ | 9587–9592 | 6 | 含状态 |
| shouldAuditKey | 10380–10385 | 6 | 含状态 |
| hasExplicitEndV2 | 10837–10842 | 6 | 纯函数候选 |
| fishGuardDirectUnread | 11361–11366 | 6 | 含状态 |
| closurePromptLineV2 | 11682–11687 | 6 | 含状态 |
| socialState | 11886–11891 | 6 | 含状态 |
| cancelSocialTimers | 11989–11994 | 6 | 含状态 |
| cancelAllSocialTimers | 11996–12001 | 6 | 含状态 |
| buildActiveExitPrompt | 12044–12049 | 6 | 纯函数候选 |
| readPurposeBiliEntries | 12142–12147 | 6 | 含状态 |
| readPurposeMemoryRecords | 12149–12154 | 6 | 含状态 |
| wakeBlocked | 12793–12798 | 6 | 含状态 |
| popSilent | 13134–13139 | 6 | 含状态 |
| wakePresence | 13379–13384 | 6 | 含状态 |
| cancelReplyCheckV2 | 14682–14687 | 6 | 含状态 |
| cancelProactiveCheckV2 | 15222–15227 | 6 | 含状态 |
| inBubbleWindow | 15247–15252 | 6 | 含状态 |
| drainAllPromptQueues | 15464–15469 | 6 | 含状态 |
| normalizeModeInput | 199–203 | 5 | 纯函数候选 |
| applyRoleInjectLimit | 457–461 | 5 | 含状态 |
| knownPresetName | 583–587 | 5 | 含状态 |
| localClock | 1575–1579 | 5 | 含状态 |
| logPetFocusSkip | 2001–2005 | 5 | 含状态 |
| listStickersForV2 | 2139–2143 | 5 | 含状态 |
| voiceTriggerBlock | 2196–2200 | 5 | 含状态 |
| voiceBudgetCommit | 2462–2466 | 5 | 含状态 |
| gateScope | 3136–3140 | 5 | 含状态 |
| gateApplies | 3141–3145 | 5 | 含状态 |
| privateOnly | 3424–3428 | 5 | 含状态 |
| disarmPendingWakeLease | 3723–3727 | 5 | 含状态 |
| isSessionAllowedInCurrentMode | 3884–3888 | 5 | 纯函数候选 |
| agentTokenOk | 4767–4771 | 5 | 含状态 |
| recentHour | 7169–7173 | 5 | 含状态 |
| recentHour | 7306–7310 | 5 | 含状态 |
| recentHour | 7406–7410 | 5 | 含状态 |
| recentHour | 8090–8094 | 5 | 含状态 |
| recentHour | 8163–8167 | 5 | 含状态 |
| found | 8728–8732 | 5 | 含状态 |
| recentHour | 9283–9287 | 5 | 含状态 |
| emojiCdnCandidates | 10020–10024 | 5 | 含状态 |
| pushUrl | 10055–10059 | 5 | 含状态 |
| clampGapV2 | 10299–10303 | 5 | 含状态 |
| isSleepingConfigV2 | 10844–10848 | 5 | 纯函数候选 |
| fishGuardPromptLineFor | 11458–11462 | 5 | 含状态 |
| leaveActive | 12020–12024 | 5 | 含状态 |
| skipWake | 12794–12798 | 5 | 含状态 |
| startSocialLoop | 13111–13115 | 5 | 含状态 |
| startProactiveScheduler | 13448–13452 | 5 | 含状态 |
| rollbackWakeTime | 14640–14644 | 5 | 含状态 |
| newestFetched | 15095–15099 | 5 | 含状态 |
| resolveAtName | 15548–15552 | 5 | 含状态 |
| isConnectionSendError | 312–315 | 4 | 纯函数候选 |
| writeRoleContent | 557–560 | 4 | 含状态 |
| appendActivity | 806–809 | 4 | 含状态 |
| normalizeIdList | 873–876 | 4 | 纯函数候选 |
| clampMs | 1336–1339 | 4 | 含状态 |
| cardClean | 1644–1647 | 4 | 含状态 |
| pick | 1685–1688 | 4 | 纯函数候选 |
| sanitizeMediaSummary | 1815–1818 | 4 | 含状态 |
| saveStickerStoreSafe | 2086–2089 | 4 | 含状态 |
| bucket | 2463–2466 | 4 | 含状态 |
| list | 2770–2773 | 4 | 含状态 |
| idx | 2817–2820 | 4 | 含状态 |
| found | 2830–2833 | 4 | 含状态 |
| queueSlangTask | 2896–2899 | 4 | 含状态 |
| arr | 3343–3346 | 4 | 含状态 |
| keyForSession | 3561–3564 | 4 | 含状态 |
| clearAllPendingWakeLeases | 3728–3731 | 4 | 含状态 |
| isCurrentSession | 3894–3897 | 4 | 纯函数候选 |
| noteUpstreamPacket | 4394–4397 | 4 | 含状态 |
| sendJson | 4822–4825 | 4 | 含状态 |
| readonlyStore | 5034–5037 | 4 | 含状态 |
| toNum | 5781–5784 | 4 | 纯函数候选 |
| group | 5839–5842 | 4 | 含状态 |
| fileV2 | 6260–6263 | 4 | 含状态 |
| normalizeTriggerBool | 6782–6785 | 4 | 纯函数候选 |
| incomingAt | 8439–8442 | 4 | 含状态 |
| quiet | 8490–8493 | 4 | 含状态 |
| normPath | 9403–9406 | 4 | 含状态 |
| maxMediaBytesLimit | 9976–9979 | 4 | 含状态 |
| MAX_MEDIA_COUNT | 9980–9983 | 4 | 含状态 |
| MAX_MEDIA_PIXELS | 9985–9988 | 4 | 含状态 |
| emojiIdFromFileName | 10027–10030 | 4 | 含状态 |
| found | 10280–10283 | 4 | 含状态 |
| shouldBlockSilentReply | 10400–10403 | 4 | 含状态 |
| randInt | 10669–10672 | 4 | 含状态 |
| grantOwnerPrivacyApproval | 10818–10821 | 4 | 含状态 |
| initialPromptMaxChars | 11191–11194 | 4 | 含状态 |
| getInitialPrompt | 11272–11275 | 4 | 含状态 |
| fishGuardGroupName | 11355–11358 | 4 | 含状态 |
| fishGuardOwnerUnread | 11368–11371 | 4 | 含状态 |
| tokenGuardCfg | 11467–11470 | 4 | 含状态 |
| isSmallGroupDirectWake | 11569–11572 | 4 | 纯函数候选 |
| buildContextBlock | 11962–11965 | 4 | 纯函数候选 |
| readGreetingsState | 12621–12624 | 4 | 含状态 |
| readFeedbackEntries | 13931–13934 | 4 | 含状态 |
| reachable | 14131–14134 | 4 | 含状态 |
| wakeFoldedNoticeV2 | 14174–14177 | 4 | 含状态 |
| bounded | 14183–14186 | 4 | 含状态 |
| recentMinute | 14581–14584 | 4 | 含状态 |
| recentHour | 14582–14585 | 4 | 含状态 |
| times | 14589–14592 | 4 | 含状态 |
| times | 14593–14596 | 4 | 含状态 |
| wakePriorityV2 | 14770–14773 | 4 | 含状态 |
| isoWeekdayOf | 15242–15245 | 4 | 含状态 |
| resolveReply | 15553–15556 | 4 | 含状态 |
| roleFilePath | 471–473 | 3 | 含状态 |
| readRoleContent | 553–555 | 3 | 含状态 |
| presetSourceYaml | 589–591 | 3 | 含状态 |
| dshHomeDir | 593–595 | 3 | 含状态 |
| installedPresetYaml | 597–599 | 3 | 含状态 |
| presetBackupPrefix | 619–621 | 3 | 含状态 |
| isSilentMarker | 667–669 | 3 | 纯函数候选 |
| isSendToolName | 674–676 | 3 | 纯函数候选 |
| escapeCqText | 787–789 | 3 | 纯函数候选 |
| writeRoleState | 854–856 | 3 | 含状态 |
| sanitizeRoleName | 857–859 | 3 | 含状态 |
| auditActor | 1618–1620 | 3 | 含状态 |
| purposeFileMtime | 2019–2021 | 3 | 含状态 |
| stickerEnabled | 2082–2084 | 3 | 含状态 |
| gateSessionFile | 3051–3053 | 3 | 含状态 |
| sessionPolicy | 3890–3892 | 3 | 含状态 |
| wakes | 4035–4037 | 3 | 含状态 |
| v2ToolEnabled | 4737–4739 | 3 | 含状态 |
| lastSendSucceeded | 9582–9584 | 3 | 含状态 |
| followsDefaultModel | 10462–10464 | 3 | 含状态 |
| privacyApprovalTtlMs | 10814–10816 | 3 | 含状态 |
| resetTokenTurn | 11564–11566 | 3 | 含状态 |
| isDirectFishGuardWake | 11574–11576 | 3 | 纯函数候选 |
| closureConfigV2 | 11662–11664 | 3 | 含状态 |
| isSocialEnabled | 11882–11884 | 3 | 纯函数候选 |
| buildProbePrompt | 12038–12040 | 3 | 纯函数候选 |
| purposeOwnerId | 12122–12124 | 3 | 含状态 |
| promptQueueKey | 12936–12938 | 3 | 含状态 |
| adminIdentity | 13218–13220 | 3 | 含状态 |
| adminPromptLine | 13221–13223 | 3 | 含状态 |
| ownerMessageTag | 13224–13226 | 3 | 含状态 |
| currentRoleHint | 13295–13297 | 3 | 含状态 |
| isTimerWakeReason | 14779–14781 | 3 | 纯函数候选 |
| historyCatchUpConfig | 14936–14938 | 3 | 含状态 |
| p | 1577–1578 | 2 | 含状态 |
| sleep | 1622–1623 | 2 | 含状态 |
| textOf | 3164–3165 | 2 | 含状态 |
| ctx | 11963–11964 | 2 | 含状态 |
| convKey | 1623–1623 | 1 | 含状态 |
| bv | 1705–1705 | 1 | 含状态 |
| finishWait | 8407–8407 | 1 | 含状态 |
| privacyApprovalActive | 10817–10817 | 1 | 含状态 |
| revokeOwnerPrivacyApproval | 10822–10822 | 1 | 含状态 |
| rawImp | 11043–11043 | 1 | 含状态 |
| rollback | 11291–11291 | 1 | 含状态 |
| hourStart | 13334–13334 | 1 | 含状态 |
| currentLine | 16047–16047 | 1 | 含状态 |


## `plugins/surfcore/lib/client.js`

目标：≤200 行（只做 tab 注册）。

共 320 个，合计 7967 行。

| 名称 | 行范围 | 行数 |
| --- | --- | ---: |
| OverviewTab | 1466–2009 | 544 |
| VoiceTab | 4137–4643 | 507 |
| QQBIliWhaleSection | 6616–6873 | 258 |
| MemoryCardPanel | 3455–3688 | 234 |
| ModulesTab | 6162–6395 | 234 |
| DiagnosticsTab | 5114–5332 | 219 |
| PurposeCard | 2063–2268 | 206 |
| PetTab | 5733–5917 | 185 |
| BiliTab | 3188–3357 | 170 |
| TasteEditor | 3027–3186 | 160 |
| VoiceTab | 5971–6120 | 150 |
| GroupPolicyPanel | 3898–4033 | 136 |
| QQTab | 2469–2602 | 134 |
| AlignTab | 4848–4978 | 131 |
| BiliQrModal | 2898–3021 | 124 |
| TokenTab | 5609–5730 | 122 |
| CharactersTab | 5336–5453 | 118 |
| ToolsTab | 6397–6513 | 117 |
| UpdatesModal | 1257–1370 | 114 |
| MemoryTab | 4735–4845 | 111 |
| AdminCard | 487–596 | 110 |
| WatchTab | 2790–2892 | 103 |
| FishGuardStatusCard | 2685–2785 | 101 |
| WakeTab | 4035–4135 | 101 |
| CloudForm | 3802–3896 | 95 |
| PersonaEditor | 3362–3450 | 89 |
| ImpressionsPanel | 4646–4734 | 89 |
| PurposeCarrierCard | 2273–2350 | 78 |
| BridgePills | 6518–6595 | 78 |
| AdvancedTab | 5045–5111 | 67 |
| BlacklistCard | 708–769 | 62 |
| FullMemoryCardPanel | 3691–3752 | 62 |
| ExtensionsTab | 4981–5042 | 62 |
| card | 6285–6346 | 62 |
| CompatModal | 1373–1426 | 54 |
| Field | 324–376 | 53 |
| ClosureCard | 2414–2466 | 53 |
| WhitelistCard | 648–698 | 51 |
| McTab | 5920–5968 | 49 |
| PetChatTestCard | 2353–2400 | 48 |
| BudgetScopeCard | 5562–5607 | 46 |
| QqFishGuardStatusCard | 2014–2058 | 45 |
| QqShareSection | 2637–2680 | 44 |
| AuditModal | 446–485 | 40 |
| CloudStats | 3759–3798 | 40 |
| IdListEditor | 608–646 | 39 |
| ModuleField | 6125–6160 | 36 |
| ListInput | 288–322 | 35 |
| LimitField | 5500–5534 | 35 |
| save | 6734–6763 | 30 |
| act | 4345–4373 | 29 |
| detectSnowLuma | 1585–1611 | 27 |
| AutomationCard | 2606–2632 | 27 |
| waitImport | 4191–4216 | 26 |
| startImportFlow | 4218–4243 | 26 |
| apply | 6878–6903 | 26 |
| runLaunch | 1638–1661 | 24 |
| api | 229–251 | 23 |
| PlatformStartCard | 776–797 | 22 |
| downloadSample | 3838–3859 | 22 |
| startInstall | 5160–5181 | 22 |
| pill | 6566–6587 | 22 |
| WindowsEditor | 1201–1221 | 21 |
| runScan | 3065–3085 | 21 |
| digits | 499–518 | 20 |
| applySelected | 1273–1292 | 20 |
| doRun | 2095–2114 | 20 |
| shareNow | 2641–2660 | 20 |
| add | 4858–4877 | 20 |
| actionCell | 2828–2846 | 19 |
| openInstall | 5141–5159 | 19 |
| checkUid | 501–518 | 18 |
| AliasCell | 802–819 | 18 |
| ErrorModal | 1447–1464 | 18 |
| submitImport | 4245–4262 | 18 |
| parseBudgetInput | 5466–5483 | 18 |
| active | 6806–6823 | 18 |
| save | 4059–4075 | 17 |
| renderTab | 6807–6823 | 17 |
| FieldGroups | 379–394 | 16 |
| JsonCell | 396–411 | 16 |
| doctorFix | 5182–5197 | 16 |
| flatten | 1224–1238 | 15 |
| GateAlertModal | 1429–1443 | 15 |
| checkUpdates | 1516–1530 | 15 |
| runCompat | 1532–1546 | 15 |
| selectedRecords | 3476–3490 | 15 |
| setChat | 5739–5753 | 15 |
| preparePayload | 6185–6199 | 15 |
| groupedFields | 6228–6242 | 15 |
| check | 6687–6701 | 15 |
| save | 3817–3830 | 14 |
| toggle | 4291–4304 | 14 |
| BudgetMeter | 5547–5560 | 14 |
| act | 5937–5950 | 14 |
| Section | 413–425 | 13 |
| doPreview | 2081–2093 | 13 |
| act | 3478–3490 | 13 |
| save | 3917–3929 | 13 |
| setSpam | 3936–3948 | 13 |
| privacyAct | 4077–4089 | 13 |
| importFile | 4907–4919 | 13 |
| pathKeys | 210–221 | 12 |
| saveGithubToken | 1494–1505 | 12 |
| verifyAccount | 3199–3210 | 12 |
| mergeSelected | 3511–3522 | 12 |
| p | 4197–4208 | 12 |
| removeImportedSource | 4264–4275 | 12 |
| removeImportBackup | 4277–4288 | 12 |
| grouped | 4658–4669 | 12 |
| act | 5352–5363 | 12 |
| installDir | 6247–6258 | 12 |
| runSteps | 6541–6552 | 12 |
| applyBudget | 6647–6658 | 12 |
| setPath | 211–221 | 11 |
| useStyleOnce | 253–263 | 11 |
| applyPreset | 2116–2126 | 11 |
| runTtsCheck | 4323–4333 | 11 |
| save | 4659–4669 | 11 |
| toggleVoice | 6555–6565 | 11 |
| Browse | 824–833 | 10 |
| cardStyle | 2303–2312 | 10 |
| send | 2364–2373 | 10 |
| runDeps | 3253–3262 | 10 |
| toggleSelect | 3496–3505 | 10 |
| openSampleFolder | 3861–3870 | 10 |
| openNetdisk | 4312–4321 | 10 |
| purge | 4763–4772 | 10 |
| exportJson | 4897–4906 | 10 |
| restore | 5206–5215 | 10 |
| BudgetChips | 5536–5545 | 10 |
| act | 5756–5765 | 10 |
| actFocus | 5768–5777 | 10 |
| saveVoice | 6017–6026 | 10 |
| saveConfig | 6209–6218 | 10 |
| compressMemoryCardNow | 6774–6783 | 10 |
| ProgressBar | 32–40 | 9 |
| onQrConfirmed | 3086–3094 | 9 |
| duplicateGroups | 3099–3107 | 9 |
| saveCookie | 3263–3271 | 9 |
| save | 3392–3400 | 9 |
| setFirstMeet | 3497–3505 | 9 |
| remove | 4678–4686 | 9 |
| saveConfig | 5001–5009 | 9 |
| toggleFollow | 5056–5064 | 9 |
| commit | 5506–5514 | 9 |
| sendPreview | 6027–6035 | 9 |
| toggle | 6200–6208 | 9 |
| dismissMemoryAlert | 6784–6792 | 9 |
| browseNative | 42–49 | 8 |
| openFolder | 456–463 | 8 |
| inferKind | 1239–1246 | 8 |
| flattenFields | 1247–1254 | 8 |
| dismissThis | 1293–1300 | 8 |
| copy | 1377–1384 | 8 |
| pickSnowLumaFile | 1614–1621 | 8 |
| act | 1630–1637 | 8 |
| reasonText | 2023–2030 | 8 |
| PurposeTab | 2402–2409 | 8 |
| fixPermission | 2694–2701 | 8 |
| toggle | 3108–3115 | 8 |
| pendingAct | 3277–3284 | 8 |
| setLevel | 4670–4677 | 8 |
| syncNow | 4687–4694 | 8 |
| saveLabel | 4884–4891 | 8 |
| backupAll | 5198–5205 | 8 |
| formatBudgetInput | 5485–5492 | 8 |
| serviceAct | 6009–6016 | 8 |
| Pill | 6276–6283 | 8 |
| tick | 6402–6409 | 8 |
| toggleMc | 6558–6565 | 8 |
| Row | 277–283 | 7 |
| ackGate | 1577–1583 | 7 |
| pickSnowLuma | 1623–1629 | 7 |
| load | 2072–2078 | 7 |
| testGreeting | 2504–2510 | 7 |
| removeWord | 3051–3057 | 7 |
| addWord | 3058–3064 | 7 |
| addPicked | 3109–3115 | 7 |
| setCurrent | 3385–3391 | 7 |
| setConfig | 3523–3529 | 7 |
| loadLogs | 5134–5140 | 7 |
| uninstall | 6265–6271 | 7 |
| Pill | 6424–6430 | 7 |
| reset | 6765–6771 | 7 |
| fmtBytes | 269–274 | 6 |
| parse | 300–305 | 6 |
| failed | 1279–1284 | 6 |
| staged | 1865–1870 | 6 |
| modeText | 2814–2819 | 6 |
| badgeOf | 2822–2827 | 6 |
| close | 2962–2967 | 6 |
| setInject | 3524–3529 | 6 |
| tick | 3764–3769 | 6 |
| test | 3831–3836 | 6 |
| setOverride | 3930–3935 | 6 |
| setQqToBili | 4752–4757 | 6 |
| reloadModule | 6219–6224 | 6 |
| rescan | 6259–6264 | 6 |
| commit | 301–305 | 5 |
| commit | 617–621 | 5 |
| fmtV | 1260–1264 | 5 |
| toggle | 1268–1272 | 5 |
| staged | 1280–1284 | 5 |
| failed | 1866–1870 | 5 |
| fmtDur | 2809–2813 | 5 |
| timeText | 2815–2819 | 5 |
| toggleRow | 2823–2827 | 5 |
| testNotify | 3272–3276 | 5 |
| restore | 3401–3405 | 5 |
| clearFirstMeet | 3506–3510 | 5 |
| addManual | 3525–3529 | 5 |
| fmt | 4375–4379 | 5 |
| syncNow | 4753–4757 | 5 |
| scan | 4758–4762 | 5 |
| act | 4878–4882 | 5 |
| scan | 4892–4896 | 5 |
| toggle | 4996–5000 | 5 |
| reloadExt | 5010–5014 | 5 |
| setP | 5999–6003 | 5 |
| clone | 204–207 | 4 |
| getPath | 205–208 | 4 |
| p | 222–225 | 4 |
| labelize | 223–226 | 4 |
| fmtTime | 265–268 | 4 |
| load | 450–453 | 4 |
| privateList | 495–498 | 4 |
| list | 609–612 | 4 |
| remove | 623–626 | 4 |
| remain | 2031–2034 | 4 |
| pv | 2065–2068 | 4 |
| setP | 2066–2069 | 4 |
| toPet | 2096–2099 | 4 |
| stepBox | 2152–2155 | 4 |
| choose | 2283–2286 | 4 |
| cv | 2416–2419 | 4 |
| setC | 2417–2420 | 4 |
| weightOf | 3043–3046 | 4 |
| setWeight | 3047–3050 | 4 |
| exists | 3095–3098 | 4 |
| pickTop | 3116–3119 | 4 |
| forget | 3492–3495 | 4 |
| setTrig | 4055–4058 | 4 |
| copyNetdisk | 4308–4311 | 4 |
| stageRow | 4335–4338 | 4 |
| saveRules | 4376–4379 | 4 |
| card | 4381–4384 | 4 |
| add | 5567–5570 | 4 |
| sum | 5619–5622 | 4 |
| fmt | 5779–5782 | 4 |
| fields | 6234–6237 | 4 |
| openDir | 6243–6246 | 4 |
| toggleSnow | 6553–6556 | 4 |
| toggleBridge | 6554–6557 | 4 |
| notify | 6641–6644 | 4 |
| AdvancedSettings | 429–431 | 3 |
| StatusDot | 433–435 | 3 |
| Btn | 437–439 | 3 |
| parseIdListText | 602–604 | 3 |
| bad | 1652–1654 | 3 |
| bad | 1818–1820 | 3 |
| load | 2360–2362 | 3 |
| run | 4163–4165 | 3 |
| active | 4170–4172 | 3 |
| p | 4182–4184 | 3 |
| setAdmin | 6711–6713 | 3 |
| setList | 652–653 | 2 |
| setList | 717–718 | 2 |
| del | 1204–1205 | 2 |
| ids | 1863–1864 | 2 |
| capText | 2610–2611 | 2 |
| fishMissing | 3077–3078 | 2 |
| tierLabel | 3949–3950 | 2 |
| mb | 4468–4469 | 2 |
| installCard | 5238–5239 | 2 |
| fmtTokenNum | 5495–5496 | 2 |
| budgetRatio | 5497–5498 | 2 |
| mask | 455–455 | 1 |
| set | 492–492 | 1 |
| change | 622–622 | 1 |
| commit | 807–807 | 1 |
| F | 822–822 | 1 |
| upd | 1203–1203 | 1 |
| add | 1205–1205 | 1 |
| at | 2134–2134 | 1 |
| numberRow | 2135–2135 | 1 |
| minutesRow | 2141–2141 | 1 |
| textRow | 2147–2147 | 1 |
| seg | 2287–2287 | 1 |
| at | 2421–2421 | 1 |
| kindLine | 2611–2611 | 1 |
| kv | 2612–2612 | 1 |
| weightRow | 3120–3120 | 1 |
| lines | 3257–3257 | 1 |
| pin | 3491–3491 | 1 |
| fmtDate | 3530–3530 | 1 |
| fmtDate | 3706–3706 | 1 |
| search | 3708–3708 | 1 |
| cell | 3774–3774 | 1 |
| row | 3872–3872 | 1 |
| trigOf | 4054–4054 | 1 |
| checkbox | 4090–4090 | 1 |
| runningId | 4290–4290 | 1 |
| checkRows | 5217–5217 | 1 |
| installRows | 5235–5235 | 1 |
| fmtMoney | 5494–5494 | 1 |
| fmtBudgetValue | 5496–5496 | 1 |
| fmtPercent | 5498–5498 | 1 |
| setUnit | 5566–5566 | 1 |
| setScope | 5618–5618 | 1 |
| kv | 5783–5783 | 1 |
| svcRow | 6040–6040 | 1 |
| setField | 6225–6225 | 1 |
| svcOf | 6422–6422 | 1 |
| Card | 6431–6431 | 1 |
| svcOf | 6533–6533 | 1 |
| setQqPath | 6707–6707 | 1 |
| setBiliPath | 6708–6708 | 1 |
| setUnifiedPath | 6709–6709 | 1 |
| reload | 6764–6764 | 1 |


## 搬运顺序建议

1. 纯函数候选 58 个（922 行）：无状态，搬了就跑测试。
2. 有状态但边界清晰：loadConfig / loadState / atomicWriteJson / renameWithRetry / appendPublicFeed / segmentsToText / extractMediaFromSegments / describeCardJson / firstCardUrl。
3. 剩余 466 个有状态函数按域归属（inbound / gate / send / wake / prompt / bili / voice）。
