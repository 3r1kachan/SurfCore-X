/**
 * surfcore —— 宿主半边（设置窗口的唯一后端）。
 *
 * 它把原来两个插件的能力装进一个进程：
 *   · QQ 侧：读/写 <surfcore>/config.json、桥接探活/启停/重启、模式与 ownerQQ、
 *            白名单、social/socialV2/chat/slang/webSearch 等全部参数；
 *   · B站侧：读/写 ~/.dsh/surfcore/bili.config.json、cookie 写入、依赖体检、
 *            待审回复、通知测试、生物钟（scheduler.js）；
 *   · 合体层：统一人设卡、QQ→B站 脱敏记忆、身份对齐、扩展接口、平台适配器
 *            （qq/bili 内置，tieba 预留）。
 *
 * 安全：
 *   · 所有路由只接受本机回环 + DSH connection.requestRejection；
 *   · 写操作要求 application/json，且 Origin（若有）必须同源；
 *   · 读配置脱敏（********），保存时 ******** 表示保持原值；
 *   · 每次写文件前备份到 ~/.dsh/surfcore/backups/。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { execFile, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  ALIGN_FILE, BACKUP_DIR, BILI_AI_DIR, BILI_ALIGNMENT_FILE, BILI_CONFIG, BILI_CRED, BILI_DIR, BILI_MJS,
  BILI_TOOLS_DIR, DSH_HOME, EXTENSIONS_DIR, MEMORY_DIR, PLUGIN_ROOT, PLUGIN_LOG, QQ_ALIGNMENT_BRIEF,
  QQ_CONFIG, QQBOT_ROOT, STATE_DIR, UNIFIED_FILE, ensureDirs, findNodeExe, maskPath,
} from './paths.js';
import { resolvePersonaFile } from './persona.js';
import { unwrapSchemaValue } from '../../../src/schema-values.js';
import { discoverSnowLumaConnection } from '../../../src/snowluma-conn.js';
import { findSnowLumaInstall as findSnowLumaInstallIn, normalizeSnowLumaInstall, snowLumaMissingReport } from './snowluma-install.js';
import { buildInstallChecks, installOk, planDoctorFix } from './doctor.js';
import { VOICE_PORTS, readPackCharacters, validateCharacter } from './voice-health.js';
import {
  autoSnapshot, beforeSwitchSnapshot, characterDetail, characterOverview, createCharacterFromPayload,
  deleteCharacter, manualSnapshot, migrateIfNeeded, restoreCharacterSnapshot, switchToCharacter,
  updateCharacterFromPayload,
} from './characters.js';
import { activeMemoryPaths, activePersonaLayers, activePlatformStateDir, readCurrentCharacter, touchCharacter } from '../../../src/character-persona.js';
import { automationSnapshot } from './automation.js';
import {
  backupFile, listBackups, pathSummary,
  readAll, readBiliConfig, readJson, readQqConfig, readUnified,
  saveBiliConfig, saveQqConfig, saveUnified, writeJsonAtomic, writeTextAtomic,
} from './store.js';
import {
  PRIVACY_POLICY_VERSION, explainText, scanText,
} from './privacy.js';
import {
  addLink, approveCandidate, exportAlignments, importAlignments, listCandidates,
  listLinks, rejectCandidate, removeLink, stats as alignStats,
  updateLink, writeAlignmentBriefs,
} from './align.js';
import {
  auditTail, biliToQqStatus, memoryStatus, previewQqForBili, rebuildAllPrompts,
  refreshBiliToQq, scanBiliFeedForCandidates, scanQqFeedForCandidates,
  syncQqToBili,
} from './memory.js';
import {
  bridgeLogTail, callBridge, restart as restartBridge, start as startBridge,
  status as bridgeStatus, stop as stopBridge,
  consoleBase, consoleToken } from './bridge.js';
import { PlatformRegistry } from './platforms.js';
import { ExtensionHost } from './extensions.js';
import { createModuleHost } from './modules/registry.js';
import { isLoopbackReq, json, readBody, sameOrigin } from './http-guard.js';
import { startScheduler } from './scheduler.js';
import { createTokenBudgetService } from './token-budget.js';
import { scanPluginCompatibility } from './compat.js';
import { createGateEventStore } from '../../../src/gate-events.js';
import { normalizeAllowlist } from '../../../src/allowlist.js';
import { createPetService, detectElectronPath, installElectronRuntime, ELECTRON_VERSION, electronDownloadUrl } from './pet.js';
import { createPetChatService } from './pet-chat.js';
import { createPetPurposeService } from './pet-purpose.js';
import { createPetApiService } from './pet-api.js';
import { createUpdatesService, resumePendingApply } from './updates.js';
import {
  adminFromSources, adminSummary, normalizeAdmin, projectAdminSave,
} from '../../../src/admin-identity.js';
import {
  applyMemoryCardAction, compactMemoryCardNow, fullMemoryCardSnapshot, memoryCardIdle, memoryCardSnapshot,
  memoryCardPaths, memoryCardStatusNow, notifyOwnerIfNeeded, restoreMemoryCardBackup, runMemoryCardMaintenance,
  startMemoryCardTimer,
} from './memory-card.js';
import { readWatchHistory } from '../tools/lib/watch-history.mjs';
import { enrichWatchHistory } from '../tools/lib/watch-actions.mjs';
import { scanPreferences } from '../tools/lib/pref-scan.mjs';
import {
  cancelQrLogin, closeAllQrLogins, pollQrLogin, readFishAccount, readOwnerAccount, startQrLogin, verifyStoredCredentials,
} from './bili-qr-login.mjs';
import { fishGuardStateSummary } from '../tools/lib/fish-guard.mjs';
import { summarizeQqFishGuard } from './qq-fish-guard.js';
import { applySessionPermission } from './scheduler.js';
import { fileStamp, isStale } from '../../../src/config-stamps.js';
import { createContextTelemetry } from '../../../src/context-telemetry.js';

// 版本号只有一个来源：仓库根 package.json（与 plugins/surfcore/package.json 必须一致，
// 由 scripts/version.mjs check 与 test-version.mjs 把关）。
// 这里不做硬编码，避免"改了一处忘了另一处"。
function readOwnVersion() {
  try {
    const here = path.dirname(fileURLToPath(import.meta.url)); // plugins/surfcore/lib
    const rootPkg = path.resolve(here, '../../../package.json');
    return JSON.parse(fs.readFileSync(rootPkg, 'utf8')).version || '0.0.0-dev';
  } catch {
    return '0.0.0-dev';
  }
}

const VERSION = readOwnVersion();
const API_PREFIX = '/dsh-surfcore/api';
const EXT_PREFIX = '/dsh-surfcore/ext';
const HERE = path.dirname(fileURLToPath(import.meta.url));

const pluginLog = (...args) => {
  const line = `[${new Date().toISOString()}] ${args.map((a) => typeof a === 'string' ? a : JSON.stringify(a)).join(' ')}\n`;
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    // 2026-10-22 审计：只 append 不轮转会无限增长。超过 2MB 就滚一份 .1（保留一代）。
    try {
      const stat = fs.statSync(PLUGIN_LOG);
      if (stat.size > 2 * 1024 * 1024) fs.renameSync(PLUGIN_LOG, `${PLUGIN_LOG}.1`);
    } catch {}
    fs.appendFileSync(PLUGIN_LOG, line);
  } catch {}
  try { console.log(`[surfcore] ${args.join(' ')}`); } catch {}
};

function safeBackupName(name) {
  const base = path.basename(String(name ?? ''));
  if (!base || base !== String(name)) return '';
  return base;
}

function readTextFile(file, fallback = '') {
  try { return fs.readFileSync(file, 'utf8'); } catch { return fallback; }
}

/** 只读文件尾部（默认 512KB）：日志接口不能因为日志变大就一次读进内存。 */
function readTextTail(file, maxBytes = 512 * 1024) {
  try {
    const stat = fs.statSync(file);
    const start = Math.max(0, stat.size - maxBytes);
    const fd = fs.openSync(file, 'r');
    try {
      const buf = Buffer.alloc(stat.size - start);
      fs.readSync(fd, buf, 0, buf.length, start);
      return buf.toString('utf8');
    } finally { fs.closeSync(fd); }
  } catch { return ''; }
}

function mtimeIso(file) {
  try { return fs.statSync(file).mtime.toISOString(); } catch { return null; }
}

function fileInfo(file) {
  try {
    const stat = fs.statSync(file);
    return { exists: true, bytes: stat.size, mtime: stat.mtime.toISOString() };
  } catch {
    return { exists: false, bytes: 0, mtime: null };
  }
}

function parseModeState() {
  const local = readJson(path.join(QQ_STATE_DIR(), 'mode.json'), {}) ?? {};
  return { localMode: local.mode ?? null, localRole: local.role ?? null };
}

function QQ_STATE_DIR() {
  return path.join(path.dirname(QQ_CONFIG), 'state');
}

export const name = 'surfcore';
export const inject = ['webServer', 'connection', 'sessionController'];

export function apply(ctx) {
  ensureDirs();

  // 上次的"退出后应用"可能没跑起来（Electron 宿主没带 ELECTRON_RUN_AS_NODE）：
  // 这里重新排队，用户下次退出 DSH 就会应用（2026-10-28 反馈：点几次都还是旧版本）。
  try { resumePendingApply({ stateDir: STATE_DIR, pluginLog }); } catch (error) { pluginLog('[updates] 启动重试失败：', String(error?.message ?? error)); }

  // 2026-10-22 起：`surface_core` 迁移期的一次性逻辑**已整段删除**。
  // 原因：当年为了把旧工作区改名，留了「有 .legacy-workspace 标记就删/移旧目录」的代码；
  // 这类「启动时按标记动用户目录」的代码风险远大于收益（误删不可逆），迁移也早已完成。
  // 现在的约定：插件**不碰**任何工作区目录；清理旧目录一律由人工或用脚本先备份再动。
  // 相关事故与处置见 docs/PITFALLS.md #1/#3。

  const platforms = new PlatformRegistry();
  platforms.setStatus('qq', () => bridgeStatus());
  platforms.setStatus('bili', () => biliToQqStatus());
  const extensionHost = new ExtensionHost({
    platforms,
    memory: { memoryStatus, previewQqForBili, syncQqToBili, refreshBiliToQq, biliToQqStatus, auditTail },
    align: { listLinks, listCandidates, addLink, updateLink, removeLink, approveCandidate, rejectCandidate, stats: alignStats },
    bridge: {
      status: bridgeStatus,
      start: () => startBridge({ dshWebUrl: currentDshUrl() }),
      stop: stopBridge,
      restart: () => restartBridge({ dshWebUrl: currentDshUrl() }),
      call: callBridge,
    },
    log: pluginLog,
  });

  // ── 模块系统（2026-11-29 用户要求：核心之外的都做成可装卸模块）──────────────
  // 核心 = QQ 收发/身份/会话/配置读写（本文件）；其余（语音、B站、陪伴、记忆…）
  // 都在 plugins/surfcore/modules/ 下，可以随时启用/停用、单独配置、单独管工具白名单。
  // 「停用」是真停用：对应 API 前缀直接 409，模块声明的工具进 qq-tool-restrict 黑名单。
  // 内置模块要用到的内核实例。用户模块别依赖这里（那是内部通道，见 docs/guides/MODULES.md）。
  // config.json 的 modules.enabled / modules.config 优先于 state.json：
  // 但必须只认**用户显式写下的**那几项——readQqConfig() 会把 config.example 的默认值合并进来，
  // 若直接拿合并结果，界面上的开关永远被默认值盖住（2026-12-06 实测：停用 voice 后 isEnabled 仍是 true）。
  function explicitModuleOverrides() {
    const raw = readJsonFileSafe(QQ_CONFIG) ?? {};
    const mods = raw && typeof raw.modules === 'object' && raw.modules ? raw.modules : {};
    const enabled = mods.enabled && typeof mods.enabled === 'object' ? mods.enabled : {};
    const config = mods.config && typeof mods.config === 'object' ? mods.config : {};
    return { enabled: { ...enabled }, config: { ...config } };
  }

  // 界面开关写回 config.json（只在那个键本来就存在时）：
  // 否则「钉死的值」和界面会打架，用户点了开关没反应。
  function persistModuleEnabled(moduleId, enabled) {
    const raw = readJsonFileSafe(QQ_CONFIG) ?? {};
    const mods = raw && typeof raw.modules === 'object' && raw.modules ? raw.modules : null;
    if (!mods || !mods.enabled || typeof mods.enabled !== 'object') return false;
    if (!Object.prototype.hasOwnProperty.call(mods.enabled, moduleId)) return false;
    if (mods.enabled[moduleId] === enabled) return false;
    mods.enabled[moduleId] = enabled;
    writeJsonAtomic(QQ_CONFIG, { ...raw, modules: { ...mods, enabled: { ...mods.enabled } } });
    return true;
  }

  const featureShared = {
    get config() { return readQqConfig().config ?? {}; },
    get dshUrl() { return currentDshUrl(); },
    get petService() { return petService; },
    get petChat() { return petChat; },
    get petApi() { return petApi; },
    get electronJob() { return electronJob; },
    set electronJob(value) { electronJob = value; },
    get runBili() { return runBili; },
    // DSH 的插件上下文本身（sessionController / sessions / permissionPresets 都挂在它上面）。
    // 只给内置模块用：换会话权限这类事，用户模块不该有。
    get ctx() { return ctx; },
  };
  const moduleHost = createModuleHost({
    apiPrefix: API_PREFIX,
    shared: featureShared,
    pluginVersion: VERSION,
    log: pluginLog,
    // 只认用户显式写进 config.json 的开关（默认值不算「钉死」），见 explicitModuleOverrides()
    getConfig: () => ({ ...readQqConfig().config, modules: explicitModuleOverrides() }),
    core: {
      qq: {
        config: () => readQqConfig(),
        call: callBridge,
        status: bridgeStatus,
        start: () => startBridge({ dshWebUrl: currentDshUrl() }),
        stop: stopBridge,
      },
      bili: { status: biliToQqStatus },
      // llm 故意不给：模块要花钱得自己接，核心不代扣。
      fs: {
        readText: (file) => fs.promises.readFile(file, 'utf8'),
        writeText: (file, text) => fs.promises.writeFile(file, text, 'utf8'),
        list: (dir) => fs.promises.readdir(dir),
      },
      shell: {
        run: (file, args = [], options = {}) => new Promise((resolve) => {
          execFile(file, args, { timeout: 60_000, windowsHide: true, maxBuffer: 4 * 1024 * 1024, ...options }, (error, stdout, stderr) => {
            resolve({ ok: !error, code: error?.code ?? 0, stdout: String(stdout ?? ''), stderr: String(stderr ?? '') });
          });
        }),
      },
      net: {
        fetchText: async (url) => {
          const response = await fetch(url, { redirect: 'follow' });
          return response.text();
        },
      },
    },
  });

  let scheduler = null;
  let schedulerStatus = { running: false, startedAt: null, lastError: null, lastTickAt: null };
  let syncTimer = null;
  let memoryCardTimer = null;
  let characterTimer = null;

  // ── 每日 token 额度 / 用量采集（2026-10-23 用户要求）────────────────────
  // 插件是唯一能同时看到 QQ、B站、黑话学习会话的地方：用 session/event 实时累计，
  // 设置页展示、B站 调度器拦截、QQ 桥接（读 daily 快照）都共用这一份。
  const tokenBudget = createTokenBudgetService({
    ctx,
    dshHome: DSH_HOME,
    qqStateDir: QQ_STATE_DIR(),
    getQqConfig: () => readQqConfig().config,
    log: (message) => pluginLog(message),
  });
  // 闸门事件中心：桥接负责写，插件负责展示/确认；同一份文件、同一套分级。
  const gateEvents = createGateEventStore({ dir: STATE_DIR, log: (message) => pluginLog(message) });
  // ── 桌宠（独立栏目，默认不安装；用户自己安装才生效）────────────────────
  const petService = createPetService({ stateDir: STATE_DIR, pluginLog, getSubprocess: () => ctx.get('subprocess') });
  // 桌宠对话与「目的机制」的桌宠载体：和 QQ / B站 共用当前角色的人格卡、记忆卡、目的状态。
  // Phase 0A：旁路遥测（只读事件，不改 prompt/工具/会话行为）。
  const contextTelemetry = createContextTelemetry({
    file: path.join(STATE_DIR, 'context-telemetry-plugin.jsonl'),
    source: 'plugin',
    log: (message) => pluginLog(message),
  });

  const petChat = createPetChatService({ ctx, stateDir: STATE_DIR, pluginLog, tokenBudget });
  const petPurpose = createPetPurposeService({ chat: petChat, tokenBudget, pluginLog, callBridge });
  const petApi = createPetApiService({
    chat: petChat,
    purpose: petPurpose,
    petService,
    stateDir: STATE_DIR,
    currentDshUrl,
    pluginLog,
    version: VERSION,
  });

  // ── 组件更新（2026-10-26 用户要求）──────────────────────────────────────
  // 检查 SurfCore 本体 + 语音包 + 桌宠 + 未来登记的扩展：只读 git fetch，更新只允许 --ff-only。
  // 组件清单每次动态解析：换路径 / 新装包 / 新扩展都不用重启插件。
  const updates = createUpdatesService({
    stateDir: STATE_DIR,
    pluginLog,
    githubToken: () => String(readUnified().config?.updates?.githubToken ?? ''),
    blockedReason: (component) => {
      if (component.kind === 'pet' || component.id === 'surfpet') {
        try {
          const st = petService.status();
          if (st?.running) return '桌宠正在运行，先停止再更新';
        } catch {}
      }
      return '';
    },
    components: () => {
      const list = [];
      const updCfg = readUnified().config?.updates ?? {};
      // 1) SurfCore 本体：源码树，走 git
      list.push({ id: 'surfcore', name: 'SurfCore 本体', dir: QQBOT_ROOT, kind: 'git', branch: 'main', versionRepo: 'Mieksido/surfcore' });
      // 2) 语音包**不进入自动更新列表**：它是离线运行时/模型/vendor 包，
      //    不是 SurfCore 那种代码 zip；统一 updateFromZip 会按 surfcore-* + package.json
      //    解析而必然失败（2026-10-30 用户反馈）。需要新包时在「语音」页重新导入离线包，
      //    由 voice-pack-import 保留 config.toml / .venv / models / vendor。
      //    语音包自己的 version.json / models.json 仍由语音页/包管理读取。
      // 3) 桌宠：构建产物，走版本清单（zip 安装包）；更新交给 petService.updateFromZip（保留 data/）
      try {
        const st = petService.status();
        if (st?.dir) {
          list.push({
            id: 'surfpet', name: '桌宠', dir: st.dir, kind: 'release',
            versionUrl: updCfg.pet?.versionUrl || '',
            versionFile: 'package.json',
            installZip: (zipPath) => petService.updateFromZip(zipPath),
          });
        }
      } catch {}
      // 4) 用户/未来扩展登记的组件：unified config 的 updates.components[]
      try {
        const custom = updCfg.components;
        if (Array.isArray(custom)) {
          for (const item of custom) {
            if (!item || typeof item !== 'object' || !item.id || !item.dir) continue;
            list.push({
              id: String(item.id).slice(0, 60),
              name: String(item.name ?? item.id).slice(0, 80),
              dir: String(item.dir),
              kind: ['git', 'release', 'auto'].includes(item.kind) ? item.kind : 'auto',
              branch: item.branch ? String(item.branch).slice(0, 60) : undefined,
              versionUrl: item.versionUrl ? String(item.versionUrl) : '',
            });
          }
        }
      } catch {}
      // 去重（同 id 只留第一个）
      const seen = new Set();
      return list.filter((item) => (seen.has(item.id) ? false : (seen.add(item.id), true)));
    },
  });

  let sessionEventOff = null;
  try {
    if (typeof ctx.on === 'function') {
      sessionEventOff = ctx.on('session/event', (session, event) => {
        try { tokenBudget.ingestEvent(session, event); }
        catch (error) { pluginLog('token 用量采集失败：', String(error?.message ?? error).slice(0, 160)); }
        try { contextTelemetry.ingestEvent(session, event); }
        catch (error) { pluginLog('上下文遥测失败：', String(error?.message ?? error).slice(0, 160)); }
      });
    }
  } catch (error) {
    pluginLog('token 用量采集监听注册失败：', String(error?.message ?? error));
  }

  // 启动时先重建身份对齐提示块（bridge 与 B站调度器都读它）。
  try { writeAlignmentBriefs(); } catch (error) { pluginLog('启动时写对齐简报失败：', error?.message ?? error); }

  // ── 平台启动开关（2026-10-24 用户要求：不是所有用户都想同时开 QQ / B站）──
  // 唯一真相在合体层 config.json 的 platforms.start.{qq,bili}；旧 bridge.autoStart
  // 只在 readUnified() 里做一次迁移。开关关掉 = 不自动启动、不被「一键启动」带上，
  // 保存配置时宿主会把正在跑的那一边停掉（save/restart 流程见 handleConfig）。
  function platformStartState() {
    const start = readUnified().config.platforms?.start ?? {};
    return { qq: start.qq !== false, bili: start.bili !== false };
  }
  function platformStartEnabled(id) {
    return platformStartState()[id] !== false;
  }
  function idleSchedulerStatus(reason = 'disabled') {
    return {
      running: false,
      disabled: !platformStartEnabled('bili'),
      reason,
      startedAt: null,
      lastError: null,
      lastTickAt: null,
      sessionId: schedulerStatus.sessionId ?? null,
    };
  }
  // B站生物钟：合体后由本插件接管（旧 dsh-bili-whale 会被停用）。
  // 抽成函数给「一键启动」复用：DSH 重启后插件加载时按平台开关决定是否自动启动，
  // 失败后也能手动拉起。
  function startSchedulerNow() {
    if (scheduler && schedulerStatus.running) return schedulerStatus;
    if (!platformStartEnabled('bili')) {
      schedulerStatus = idleSchedulerStatus('disabled');
      pluginLog('生物钟未启动：B站 启动开关关闭（设置 → B站 → 启动 B站）');
      return schedulerStatus;
    }
    // 没登录过 B站 就不要自动起会话：新用户第一次装完，60s 一次的 tick 只会空烧 token。
    // （凭据由扫码登录写入 BILI_CRED；用户登录后会自然启动。）
    if (!fs.existsSync(BILI_CRED)) {
      schedulerStatus = idleSchedulerStatus('not-logged-in');
      pluginLog('生物钟未启动：B站 还没登录（设置 → B站 → 扫码登录），避免空转消耗 token');
      return schedulerStatus;
    }
    try {
      const character = readCurrentCharacter();
      const sessionId = character ? `bili-whale-${character.id}` : 'bili-whale';
      scheduler = startScheduler(ctx, {
        dshHome: DSH_HOME,
        biliMjs: BILI_MJS,
        cwd: os.homedir(),
        sessionId,
        tokenBudget,
        log: (message) => pluginLog(message),
      });
      schedulerStatus = { running: true, disabled: false, reason: '', startedAt: new Date().toISOString(), lastError: null, lastTickAt: null, sessionId };
      pluginLog(`生物钟已启动（会话 ${sessionId}）`);
    } catch (error) {
      schedulerStatus.lastError = String(error?.message ?? error);
      pluginLog('生物钟启动失败：', schedulerStatus.lastError);
    }
    return schedulerStatus;
  }
  function stopSchedulerNow() {
    const wasRunning = Boolean(scheduler && schedulerStatus.running);
    try { scheduler?.stop?.(); } catch (error) {
      pluginLog('生物钟停止失败：', String(error?.message ?? error));
    }
    scheduler = null;
    schedulerStatus = { running: false, startedAt: null, lastError: null, lastTickAt: null };
    if (wasRunning) pluginLog('生物钟已停止');
    return { ok: true, wasRunning, scheduler: schedulerStatus };
  }
  startSchedulerNow();

  // 管理员称呼的存量修复：v0.7.2 及以前只把 ownerQQ 投影到 QQ config.json，
  // displayName/biliName/gentle 留在 unified，桥接独立进程读不到 → 叫“管理员”。
  // 启动时补一次投影（有变化才写），桥接在跑就重启让它重新读配置。
  function ensureAdminProjection() {
    try {
      const qqState = readQqConfig();
      const unifiedState = readUnified();
      const biliState = readBiliConfig();
      const unifiedAdmin = unifiedState.hasAdmin ? unifiedState.config?.admin : undefined;
      const sourceAdmin = unifiedAdmin ?? qqState.config?.admin;
      const current = adminFromSources({
        unified: { admin: sourceAdmin },
        qq: qqState.config,
        bili: biliState.config,
      });
      if (!current.qq && !current.biliMid) return;
      const next = normalizeAdmin(current);
      const prev = normalizeAdmin(qqState.config?.admin);
      if (JSON.stringify(prev) === JSON.stringify(next)) return;
      const planned = projectAdminSave({ current: next, qq: qqState.config });
      if (!planned.qq) return;
      saveQqConfig(planned.qq);
      pluginLog('管理员称呼已补齐到 QQ config.json（桥接重启后生效）');
      setTimeout(() => {
        void bridgeStatus().then((st) => {
          if (!st.running) return;
          return restartBridge({ dshWebUrl: currentDshUrl() });
        }).catch(() => {});
      }, 1500).unref?.();
    } catch (error) {
      pluginLog('管理员称呼投影失败（继续使用现有配置）：', error?.message ?? error);
    }
  }

  ensureAdminProjection();

  // ── 角色人格：启动迁移 + 切换编排 ───────────────────────────────────────
  // 迁移只做一次：有旧记忆/旧 B站 账本才建第一个角色；旧目录原样保留作冷备份。
  function ensureCharacterSystem() {
    if (process.env.SURFCORE_DISABLE_CHARACTER_MIGRATION === '1') return { ok: true, skipped: true, reason: 'disabled' };
    try {
      const result = migrateIfNeeded({
        personaFile: resolvePersonaFile(),
        memoryDir: MEMORY_DIR,
        biliDir: BILI_DIR,
        stateDir: QQ_STATE_DIR(),
      });
      if (result.migrated) {
        pluginLog(`角色系统：已从旧数据迁移出「${result.character?.name ?? result.current?.name}」（备份 ${maskPath(result.backupDir)}）`);
        writeCharacterRolePointer();
        // 桥接可能已经在跑旧路径：给它一次重启，让它读新角色目录。
        setTimeout(() => { void bridgeStatus().then((st) => { if (st.running) return restartBridge({ dshWebUrl: currentDshUrl() }); }).catch(() => {}); }, 1500).unref?.();
      }
      return result;
    } catch (error) {
      pluginLog('角色系统迁移失败（继续用旧布局）：', error?.message ?? error);
      return { ok: false, error: String(error?.message ?? error) };
    }
  }

  function writeCharacterRolePointer() {
    const cur = readCurrentCharacter();
    if (!cur) return;
    const file = path.join(QQ_STATE_DIR(), 'current-role.json');
    const old = readJson(file, {}) ?? {};
    try {
      writeJsonAtomic(file, { role: cur.name, mode: old.mode === 'silent' ? 'silent' : 'active' });
    } catch (error) {
      pluginLog('写 current-role.json 失败：', error?.message ?? error);
    }
  }

  /** 先让桥接停掉全部旧会话（v1 + v2），再停进程；否则旧 DSH 回合可能带着旧人格继续发消息。 */
  async function stopAllBridgeSessions() {
    try {
      const listed = await callBridge('/api/sessions', { timeoutMs: 8000 });
      const sessions = Array.isArray(listed?.data?.sessions) ? listed.data.sessions : [];
      for (const item of sessions) {
        if (!item?.key) continue;
        await callBridge('/api/session/reset', { method: 'POST', body: { key: item.key }, timeoutMs: 15000 }).catch(() => {});
      }
      await callBridge('/api/socialV2/reset', { method: 'POST', timeoutMs: 20000 }).catch(() => {});
    } catch (error) {
      pluginLog('切换角色：停止旧桥接会话失败（继续停进程）：', error?.message ?? error);
    }
  }

  /** 切换角色前把桥接的会话映射挪走：新角色必须从空会话开始，不能带旧人格上下文。 */
  function archiveBridgeRuntimeState() {    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const dir = path.join(BACKUP_DIR, `character-switch-${stamp}`);
    fs.mkdirSync(dir, { recursive: true });
    const files = ['sessions.json', 'social-v2.json'];
    const moved = [];
    for (const name of files) {
      const src = path.join(QQ_STATE_DIR(), name);
      try {
        if (!fs.existsSync(src)) continue;
        fs.renameSync(src, path.join(dir, name));
        moved.push(name);
      } catch (error) {
        pluginLog(`切换角色：归档 ${name} 失败：`, error?.message ?? error);
      }
    }
    return { dir, moved };
  }

  async function switchCharacterEverywhere(id) {
    const current = readCurrentCharacter();
    if (current && current.id === id) return { ok: true, already: true, current };
    const target = characterDetail(id).character;
    const skipPlatform = process.env.SURFCORE_DISABLE_PLATFORM_RESTART === '1';
    await memoryCardIdle();
    const wasRunning = skipPlatform ? false : (await bridgeStatus()).running;
    let schedulerWasRunning = !skipPlatform && Boolean(scheduler && schedulerStatus.running);
    try {
      if (schedulerWasRunning) {
        try { await scheduler?.retire?.(); } catch (error) { pluginLog('切换角色：停 B站 会话失败：', error?.message ?? error); }
        scheduler = null;
        schedulerStatus = { running: false, startedAt: null, lastError: null, lastTickAt: null };
      }
      if (wasRunning) {
        await stopAllBridgeSessions();
        const stopped = await stopBridge();
        if (!stopped.ok) {
          schedulerWasRunning = true;
          startSchedulerNow();
          throw new Error(`切换失败：QQ 桥接没停下来（${stopped.error || stopped.message || '未知原因'}）`);
        }
      }
      // 到这里两个平台都停了：给旧角色拍切换前存档，然后原子换指针。
      if (current) beforeSwitchSnapshot(current.id);
      const switched = switchToCharacter(id);
      writeCharacterRolePointer();
      const archived = archiveBridgeRuntimeState();
      // 先把新角色的记忆卡 prompt 生成好，再启动桥接/调度器，避免开头几条提示词读不到记忆。
      await runMemoryCardMaintenance({}).catch((error) => pluginLog('切换角色后整理记忆卡失败：', error?.message ?? error));
      if (wasRunning) {
        const started = await startBridge({ dshWebUrl: currentDshUrl() });
        if (!started.ok) pluginLog('切换角色：桥接重启失败（角色已切换，平台保持停止）：', started.error || started.message);
      }
      if (!skipPlatform) startSchedulerNow();
      pluginLog(`角色已切换：${current?.name ?? '（无）'} → ${target.name}（epoch ${switched.current?.epoch}）`);
      return {
        ok: true,
        current: switched.current,
        previous: current,
        bridgeRestarted: wasRunning,
        archived,
        scheduler: schedulerStatus,
      };
    } catch (error) {
      pluginLog('角色切换失败：', error?.message ?? error);
      if (schedulerWasRunning && (!scheduler || !schedulerStatus.running)) startSchedulerNow();
      throw error;
    }
  }

  const characterMigration = ensureCharacterSystem();
  // 迁移发生在 scheduler 启动之后：用新角色重启一次，换掉旧会话 id 与旧状态路径。
  if (characterMigration?.migrated) {
    try { scheduler?.stop?.(); } catch {}
    scheduler = null;
    schedulerStatus = { running: false, startedAt: null, lastError: null, lastTickAt: null };
    startSchedulerNow();
  }


  // 记忆卡：插件宿主是唯一维护者。启动 8 秒后整理一次（摄取桥接 inbox + B站记忆），
  // 之后每 10 分钟一次；每日衰减由 memory-card 自己按 dailyHour 判断。
  memoryCardTimer = startMemoryCardTimer({ log: pluginLog, callBridge });

  // 角色自动存档：启动 10 秒后跑一次，之后每 6 小时检查（每天最多一份 + 11 个年龄档轮换）。
  const runCharacterAutoSave = () => {
    const cur = readCurrentCharacter();
    if (!cur) return;
    try {
      const result = autoSnapshot(cur.id);
      if (result.pruned?.length) pluginLog(`角色自动存档：${cur.name} 清理 ${result.pruned.length} 个旧档`);
    } catch (error) {
      pluginLog('角色自动存档失败：', error?.message ?? error);
    }
  };
  const characterInitial = setTimeout(runCharacterAutoSave, 10_000);
  characterInitial.unref?.();
  characterTimer = setInterval(runCharacterAutoSave, 6 * 60 * 60 * 1000);
  characterTimer.unref?.();

  // QQ → B站 定时同步（默认关闭；开启后每 30 分钟一次，启动 20 秒后先跑一次）。
  const startSyncTimer = () => {
    if (syncTimer) { clearInterval(syncTimer); syncTimer = null; }
    const unified = readUnified().config;
    if (unified.memory?.qqToBili?.enabled !== true) return;
    setTimeout(() => {
      try { syncQqToBili(); } catch (error) { pluginLog('首次 QQ→B站 同步失败：', error?.message ?? error); }
    }, 20_000).unref?.();
    syncTimer = setInterval(() => {
      try { syncQqToBili(); } catch (error) { pluginLog('定时 QQ→B站 同步失败：', error?.message ?? error); }
    }, Math.max(5 * 60_000, Number(unified.memory?.qqToBili?.intervalMs) || 30 * 60_000));
  };

  // 扩展：只加载显式启用的；默认示例全部 disabled。
  const activateExtensions = async () => {
    if (readUnified().config.extensions?.enabled === false) return;
    try {
      const results = await extensionHost.activateEnabled();
      if (results.length) pluginLog(`扩展启用结果：${JSON.stringify(results)}`);
    } catch (error) {
      pluginLog('扩展启用失败：', error?.message ?? error);
    }
  };

  function currentDshUrl() {
    try {
      const ws = ctx.get('webServer');
      if (ws?.port) return `${ws.protocol || 'http:'}//127.0.0.1:${ws.port}`;
    } catch {}
    return String(process.env.DSH_WEB_URL ?? '').trim();
  }

  // 桥接是否还是“上一轮 DSH 的”：旧版本不报 root/dshBaseUrl，或者端口已经变了。
  function bridgeStaleReason(status) {
    if (!status?.running) return '';
    const runningRoot = status.root ? path.resolve(String(status.root)) : '';
    if (!runningRoot || runningRoot !== path.resolve(QQBOT_ROOT)) {
      return `桥接还在旧目录（root=${status.root ?? '未知'}）`;
    }
    const expected = currentDshUrl().replace(/\/+$/, '');
    const actual = String(status.dshBaseUrl ?? '').trim().replace(/\/+$/, '');
    if (!actual) return '桥接是旧版本，无法报告 DSH 地址';
    if (expected && actual !== expected) return `桥接还连着旧 DSH（${actual} ≠ ${expected}）`;
    return '';
  }

  // 自动拉起桥接（默认关；用户可在设置里开）。
  // 2026-10-22：除了启动时检查一次，再加一个 2 分钟自愈轮询 ——
  // DSH 重启后端口会变，桥接如果还连着旧端口，下一次轮询会自动重启它（而不是等用户发现）。
  let bridgeRepairBusy = false;
  let bridgeRepairTimer = null;
  const maybeAutoStartBridge = async () => {
    if (bridgeRepairBusy) return;
    bridgeRepairBusy = true;
    try {
      if (process.env.SURFCORE_SKIP_AUTOSTART === '1') return;
      // 新开关是唯一真相；旧 bridge.autoStart 已由 readUnified() 迁移，不再直接读。
      if (!platformStartEnabled('qq')) return;
      const status = await bridgeStatus();
      if (status.running) {
        const stale = bridgeStaleReason(status);
        if (stale) {
          pluginLog(`autoStartBridge：${stale}，自动重启`);
          const restarted = await restartBridge({ dshWebUrl: currentDshUrl() });
          pluginLog('autoStartBridge 重启结果：', restarted.message || restarted.error || '');
        }
        return;
      }
      pluginLog('autoStartBridge：桥接未运行，尝试启动');
      const result = await startBridge({ dshWebUrl: currentDshUrl() });
      pluginLog('autoStartBridge 结果：', result.message || result.error || '');
    } catch (error) {
      pluginLog('autoStartBridge 失败：', error?.message ?? error);
    } finally {
      bridgeRepairBusy = false;
    }
  };

  const disposers = [];
  function route(kind, pathname, handler) {
    disposers.push(ctx.webServer.register({
      kind,
      path: pathname,
      handler: async (req, res) => {
        if (!isLoopbackReq(req)) { json(res, 403, { ok: false, error: '只接受本机回环访问' }); return; }
        if (req.method !== 'GET' && !sameOrigin(req)) { json(res, 403, { ok: false, error: '跨站请求被拒绝' }); return; }
        if (req.method !== 'GET' && !String(req.headers['content-type'] ?? '').toLowerCase().includes('application/json')) {
          json(res, 415, { ok: false, error: '写操作必须是 application/json' });
          return;
        }
        try {
          const conn = ctx.get('connection');
          if (conn && typeof conn.requestRejection === 'function') {
            const code = conn.requestRejection(req);
            if (code !== undefined && code !== null && code !== false) {
              res.statusCode = typeof code === 'number' ? code : 403;
              res.end();
              return;
            }
          }
          await handler(req, res);
        } catch (error) {
          pluginLog('API 失败：', error?.message ?? error);
          try { json(res, 500, { ok: false, error: String(error?.message ?? error) }); } catch {}
        }
      },
    }));
  }

  // ── 概览 ────────────────────────────────────────────────────────────────
  async function overview() {
    const all = readAll();
    const snow = readQqConfig().config?.snowluma ?? {};
    const [bridge, bili, memory] = await Promise.all([
      bridgeStatus().catch((error) => ({ ok: false, error: String(error?.message ?? error) })),
      Promise.resolve(biliToQqStatus()),
      Promise.resolve(memoryStatus()),
    ]);
    // SnowLuma 只报「未连接」没用：这里给出可执行的诊断（没启动 / 在登录页 / token 不对）。
    const snowDiag = await diagnoseSnowLuma(bridge?.snowluma ?? {}).catch(() => ({ state: 'unknown', hint: '' }));
    const personaText = readTextFile(resolvePersonaFile());
    const mode = parseModeState();
    let dshMode = null;
    try {
      const settings = ctx.get('settings');
      if (settings?.describe) {
        const rows = settings.describe({ redactSecrets: true });
        const row = rows.find((item) => item.ns === 'qq-mode');
        dshMode = row?.value?.mode ?? null;
      }
    } catch {}
    return {
      ok: true,
      version: VERSION,
      privacyPolicyVersion: PRIVACY_POLICY_VERSION,
      bridge,
      bili,
      memory,
      memoryCard: memoryCardStatusNow(),
      admin: adminSummary(all.unified?.admin),
      alignment: alignStats(),
      platforms: platforms.list(),
      extensions: extensionHost.describe(),
      // 平台启动开关：设置页顶部状态点、概览三按钮的可用性都读它。
      platformStart: platformStartState(),
      // 组件更新：概览「更新」卡与启动弹窗都读它（检查结果是缓存的，不在这里触发网络）。
      updates: updates.status(),
      scheduler: schedulerStatus,
      launch: await launchStatus(),
      snowluma: {
        launcherPath: String(snow.launcherPath ?? ''),
        allowLaunch: snow.allowLaunch === true,
        downloadUrl: String(snow.downloadUrl ?? 'https://github.com/SnowLuma/SnowLuma/releases/latest'),
        detected: findSnowLumaInstall().ok,
        diagnosis: snowDiag,
      },
      mode: {
        local: mode.localMode,
        dsh: dshMode,
        effective: dshMode || mode.localMode,
        role: mode.localRole,
        ownerQQ: all.qq?.ownerQQ ?? null,
        allowGroups: all.qq?.allow?.groups?.length ?? 0,
        allowPrivate: all.qq?.allow?.private?.length ?? 0,
      },
      persona: {
        path: resolvePersonaFile(),
        exists: Boolean(personaText),
        chars: personaText.length,
        mtime: mtimeIso(resolvePersonaFile()),
      },
      character: (() => {
        const cur = readCurrentCharacter();
        return cur ? { id: cur.id, name: cur.name, epoch: cur.epoch, switchedAt: cur.switchedAt } : null;
      })(),
      paths: { ...pathSummary(), ...memory.paths, backupDir: BACKUP_DIR },
      files: {
        pluginLog: fileInfo(PLUGIN_LOG),
        qqConfig: fileInfo(QQ_CONFIG),
        biliConfig: fileInfo(BILI_CONFIG),
        alignment: fileInfo(ALIGN_FILE),
        qqForBili: fileInfo(activeMemoryPaths().qqForBili),
      },
    };
  }

  // ── 配置读写 ────────────────────────────────────────────────────────────
  async function handleConfig(req, res) {
    if (req.method === 'GET') {
      json(res, 200, {
        ok: true, ...readAll(), paths: pathSummary(), backups: listBackups(20),
        // 保存时回传这些戳：服务端据此判断"加载之后配置有没有被别处改过"
        stamps: {
          qq: fileStamp(QQ_CONFIG),
          bili: fileStamp(BILI_CONFIG),
          unified: fileStamp(path.join(STATE_DIR, 'config.json')),
        },
      });
      return;
    }
    const body = JSON.parse(await readBody(req) || '{}');
    // 乐观并发：设置页加载后，如果配置被控制台/别的窗口改过，这里拒绝整份回写，
    // 否则会把别人的修改覆盖掉（2026-10-29：语音开关"自己回弹"）。
    const baseStamp = body?.baseStamp && typeof body.baseStamp === 'object' ? body.baseStamp : null;
    const currentStamps = {
      qq: fileStamp(QQ_CONFIG),
      bili: fileStamp(BILI_CONFIG),
      unified: fileStamp(path.join(STATE_DIR, 'config.json')),
    };
    if (baseStamp) {
      const stale = ['qq', 'bili', 'unified'].filter((k) => isStale(baseStamp[k], currentStamps[k]));
      if (stale.length) {
        json(res, 409, {
          ok: false, code: 'CONFIG_STALE',
          error: `配置已被别处修改（${stale.join(' / ')}），本次保存未执行`,
          hint: '点「重新读取」拿到最新配置后再改；直接覆盖会丢掉别人的修改',
          stamps: currentStamps,
        });
        return;
      }
    }
    const result = { ok: true, saved: {}, warnings: [] };
    // ── 管理员：QQ ⇄ B站 默认是同一个人 ────────────────────────────────────
    // 合体层 admin 是唯一真相；旧格式（qq.ownerQQ / bili.owner）是投影。
    // 合并逻辑放在 src/admin-identity.js 的 projectAdminSave（纯函数，有单测），
    // 这里只负责把结果写回三份文件，避免「只改了一边」。
    // 管理员 B站 UID：显式拒绝非法值，别静默清空（用户会以为"填不进去"）
    const rawAdminMid = String(body?.unified?.admin?.biliMid ?? '').trim();
    if (rawAdminMid && !/^\d{4,20}$/.test(rawAdminMid)) {
      json(res, 400, {
        ok: false, code: 'admin.mid-invalid',
        error: `管理员 B站 UID「${rawAdminMid}」不合法`,
        hint: 'B站 UID 是 4~20 位数字（个人空间地址 space.bilibili.com/<数字>）；不要带字母或空格',
      });
      return;
    }

    const currentQq = readQqConfig().config;
    const currentBili = readBiliConfig().config;
    const currentUnifiedState = readUnified();
    const beforePlatformStart = platformStartState();
    // 合并默认值后 admin 永远存在（默认空串）；只有用户文件里明确写过才当"显式清空"，
    // 否则会把旧字段 ownerQQ / owner.mid 当成没配置，保存时把两边投影抹掉。
    const currentUnified = currentUnifiedState.hasAdmin
      ? currentUnifiedState.config
      : { ...currentUnifiedState.config, admin: undefined };
    const currentAdmin = adminFromSources({ unified: currentUnified, qq: currentQq, bili: currentBili });
    const planned = projectAdminSave({ current: currentAdmin, qq: body.qq, bili: body.bili, unified: body.unified });
    if (planned.conflict) {
      result.warnings.push('管理员卡片与高级参数同时改了 ownerQQ / owner.mid：已按管理员卡片对齐，两边会同时写成同一个人。');
    }
    body.qq = planned.qq;
    body.bili = planned.bili;
    body.unified = planned.unified;
    if (body.qq && typeof body.qq === 'object') {
      if (body.qq.allow && typeof body.qq.allow === 'object') {
        const ownerForAllow = planned.unified?.admin?.qq || readQqConfig().config?.ownerQQ || '';
        const { allow, warnings } = normalizeAllowlist({ allow: body.qq.allow, ownerQQ: ownerForAllow, allowAllWhenEmpty: body.qq.allowAllWhenEmpty === true });
        body.qq.allow = allow;
        for (const w of warnings) result.warnings.push(`白名单：${w.message}`);
      }
      const saved = saveQqConfig(body.qq);
      result.saved.qq = true;
      result.qq = saved.config;
      result.qqBackup = saved.backup;
      result.warnings.push('QQ 配置已保存；桥接只在启动时读 config.json，需要「重启桥接」才会生效。');
    }
    if (body.bili && typeof body.bili === 'object') {
      const saved = saveBiliConfig(body.bili);
      result.saved.bili = true;
      result.bili = saved.config;
      result.biliBackup = saved.backup;
      result.warnings.push('B站配置已保存；生物钟每轮重读配置，下一轮即生效。');
    }
    // 角色名校验：tts.character 必须是 [voice.characters] 里的名字，不能填音色 id。
    const incomingCharacter = body?.unified?.socialV2?.voice?.tts?.character;
    if (typeof incomingCharacter === 'string' && incomingCharacter.trim()) {
      const packsDir = path.resolve(String(currentQq?.voicePacks?.dir || path.join(QQBOT_ROOT, 'state', 'voice-packs')));
      const { characters } = readPackCharacters(packsDir);
      const verdict = validateCharacter(incomingCharacter, characters);
      if (!verdict.ok) {
        json(res, 400, { ok: false, error: verdict.reason, characters: verdict.characters });
        return;
      }
    }
    if (body.unified && typeof body.unified === 'object') {
      const saved = saveUnified(body.unified);
      result.saved.unified = true;
      result.unified = saved.config;
    }
    if (result.saved.unified) {
      // 切了语音路由就要当场告诉用户"目标服务没起"（否则现象是"切了没反应"）。
      try {
        const tts = readUnified().config?.socialV2?.voice?.tts ?? {};
        if (tts.enabled) {
          const need = tts.route === 'cloud' ? { port: 8767, label: '云端语音包' } : { port: 9880, label: 'GPT-SoVITS（本地音色）' };
          if (!(await portOpen(need.port, 800))) {
            result.warnings.push(`语音路由已切到「${tts.route === 'cloud' ? '云端' : '本地'}」，但 ${need.label}（${need.port}）没在监听：发语音会失败。`);
          }
        }
      } catch {}
      try { writeAlignmentBriefs(); } catch (error) { result.warnings.push(`对齐简报重建失败：${error?.message ?? error}`); }
      try { scheduler?.invalidate?.(); } catch {}
      startSyncTimer();
      // 改了记忆卡容量/注入上限后立刻重渲染，避免「设置保存了但提示词还是旧的」。
      try {
        const memoryCard = await runMemoryCardMaintenance({ config: readUnified().config.memoryCard });
        result.memoryCard = { status: memoryCard.status, changed: memoryCard.changed };
      } catch (error) {
        result.warnings.push(`记忆卡重渲染失败：${error?.message ?? error}`);
      }
      if (readUnified().config.memory?.qqToBili?.enabled === true) {
        try { result.qqMemory = syncQqToBili(); } catch (error) { result.warnings.push(`QQ→B站 同步失败：${error?.message ?? error}`); }
      }
    }
    // 平台启动开关的副作用：保存即生效（不是等下次重启）。
    // 用户关掉哪一边，就把正在跑的那一边停掉；重新打开则拉起来。
    // 这是「是否启动」和「只是改个参数」的区别，不能只写文件不执行。
    // 目的载体同理：切到桌宠后桥接下一次 tick 就不再自动出发（30 秒内生效），
    // 桌宠那边由 petPurpose 接手；不用重启桥接。
    if (result.saved.qq || result.saved.unified) {
      const afterCarrier = readQqConfig().config?.purpose?.carrier === 'pet' ? 'pet' : 'qq';
      const beforeCarrier = currentQq?.purpose?.carrier === 'pet' ? 'pet' : 'qq';
      result.purposeCarrier = afterCarrier;
      if (afterCarrier !== beforeCarrier) {
        result.warnings.push(afterCarrier === 'pet'
          ? '目的载体已切到「桌宠」：QQ 桥接不再自动主动搭话，改由桌宠气泡/语音发出（30 秒内生效，不用重启桥接）。'
          : '目的载体已切回「QQ」：桌宠不再主动搭话，改由桥接私聊你（30 秒内生效）。');
      }
    }
    const afterPlatformStart = platformStartState();
    result.platformStart = afterPlatformStart;
    if (result.saved.unified && process.env.SURFCORE_SKIP_AUTOSTART !== '1') {
      if (!afterPlatformStart.bili && beforePlatformStart.bili) {
        // 用 retire 而不是 stop：除了清定时器，还取消当前在途的 DSH 回合，
        // 否则关掉开关后她这一轮仍可能把消息发出去（见 PITFALLS #62）。
        try { await scheduler?.retire?.(); } catch (error) { result.warnings.push(`取消 B站 在途回合失败：${error?.message ?? error}`); }
        scheduler = null;
        schedulerStatus = idleSchedulerStatus('disabled');
        result.scheduler = schedulerStatus;
        result.warnings.push('B站 启动开关已关闭：生物钟已停止。');
      } else if (afterPlatformStart.bili && !beforePlatformStart.bili) {
        result.scheduler = startSchedulerNow();
        result.warnings.push(result.scheduler.running
          ? 'B站 启动开关已打开：生物钟已启动。'
          : 'B站 启动开关已打开，但生物钟启动失败（看插件日志）。');
      }
      if (!afterPlatformStart.qq && beforePlatformStart.qq) {
        const stopped = await stopBridge();
        // 不要写 result.bridge：前端把它当成「已重启」并显示错误提示；启停单独记。
        result.bridgeStop = stopped;
        result.warnings.push(stopped.ok
          ? 'QQ 启动开关已关闭：QQ 桥接已停止。'
          : `QQ 启动开关已关闭，但桥接没停下来：${stopped.error ?? stopped.message ?? '未知'}`);
      } else if (afterPlatformStart.qq && !beforePlatformStart.qq && body.restartBridge !== true) {
        const started = await startBridge({ dshWebUrl: currentDshUrl() });
        result.bridgeStart = started;
        result.warnings.push(started.ok
          ? 'QQ 启动开关已打开：QQ 桥接已启动。'
          : `QQ 启动开关已打开，但桥接启动失败：${started.error ?? started.message ?? '未知'}`);
      }
    }
    if (body.restartBridge === true) {
      // 开关关掉时不允许「保存并重启」把 QQ 又拉起来；否则用户刚关的开关会被绕过。
      if (!platformStartEnabled('qq')) {
        result.warnings.push('QQ 启动开关已关闭：已跳过「保存并重启 QQ 桥接」。');
      } else {
        const restart = await restartBridge({ dshWebUrl: currentDshUrl() });
        result.bridge = restart;
        if (!restart.ok) result.warnings.push(`桥接重启失败：${restart.error ?? restart.message ?? '未知'}`);
      }
    }
    json(res, 200, result);
  }

  // ── 角色人格 ────────────────────────────────────────────────────────────
  async function handleCharacters(req, res, url) {
    if (req.method === 'GET') {
      const id = String(url.searchParams.get('id') ?? '').trim();
      try {
        json(res, 200, id ? characterDetail(id) : { ...characterOverview(), migration: characterMigration });
      } catch (error) {
        json(res, 404, { ok: false, error: String(error?.message ?? error) });
      }
      return;
    }
    let body = {};
    try { body = JSON.parse(await readBody(req, 16 * 1024 * 1024) || '{}'); } catch { json(res, 400, { ok: false, error: '请求体不是合法 JSON' }); return; }
    const action = String(body.action ?? '');
    const id = String(body.id ?? readCurrentCharacter()?.id ?? '').trim();
    try {
      if (action === 'create') {
        const created = createCharacterFromPayload(body);
        if (body.load === true) {
          const switched = await switchCharacterEverywhere(created.character.id);
          json(res, 200, { ok: true, created, switched });
        } else {
          json(res, 200, created);
        }
        return;
      }
      if (action === 'load') {
        if (!id) throw new Error('缺少角色 id');
        json(res, 200, await switchCharacterEverywhere(id));
        return;
      }
      if (action === 'update') {
        if (!id) throw new Error('缺少角色 id');
        json(res, 200, updateCharacterFromPayload(id, body));
        return;
      }
      if (action === 'snapshot') {
        if (!id) throw new Error('缺少角色 id');
        json(res, 200, manualSnapshot(id, { label: String(body.label ?? '') }));
        return;
      }
      if (action === 'auto-snapshot') {
        if (!id) throw new Error('缺少角色 id');
        json(res, 200, autoSnapshot(id, { force: body.force === true }));
        return;
      }
      if (action === 'restore') {
        if (!id) throw new Error('缺少角色 id');
        const current = readCurrentCharacter();
        if (!current || current.id !== id) throw new Error('只能回档当前角色；先加载这个角色再回档');
        const skipPlatform = process.env.SURFCORE_DISABLE_PLATFORM_RESTART === '1';
        const wasRunning = skipPlatform ? false : (await bridgeStatus()).running;
        await memoryCardIdle();
        if (!skipPlatform && scheduler?.retire) await scheduler.retire();
        scheduler = null;
        schedulerStatus = { running: false, startedAt: null, lastError: null, lastTickAt: null };
        if (wasRunning) {
          await stopAllBridgeSessions();
          const stopped = await stopBridge();
          if (!stopped.ok) {
            if (!skipPlatform) startSchedulerNow();
            throw new Error(`回档失败：QQ 桥接没停下来（${stopped.error || stopped.message || '未知原因'}）`);
          }
        }
        const restored = restoreCharacterSnapshot(id, String(body.slot ?? ''));
        writeCharacterRolePointer();
        archiveBridgeRuntimeState();
        await runMemoryCardMaintenance({}).catch((error) => pluginLog('回档后整理记忆卡失败：', error?.message ?? error));
        if (wasRunning) await startBridge({ dshWebUrl: currentDshUrl() });
        if (!skipPlatform) startSchedulerNow();
        json(res, 200, { ...restored, bridgeRestarted: wasRunning, scheduler: schedulerStatus });
        return;
      }
      if (action === 'migrate') {
        json(res, 200, ensureCharacterSystem());
        return;
      }
      if (action === 'delete') {
        if (!id) throw new Error('缺少角色 id');
        json(res, 200, deleteCharacter(id));
        return;
      }
      json(res, 400, { ok: false, error: `未知 action：${action}` });
    } catch (error) {
      json(res, 400, { ok: false, error: String(error?.message ?? error) });
    }
  }

  // ── 人设卡 ──────────────────────────────────────────────────────────────
  async function handlePersona(req, res) {
    const layerPaths = () => {
      const layers = activePersonaLayers();
      return layers ? {
        core: resolvePersonaFile(),
        daily: layers.daily,
        scenes: layers.scenes,
        scenesDir: layers.scenesDir,
      } : { core: resolvePersonaFile(), daily: '', scenes: {}, scenesDir: '' };
    };
    const sceneLabels = { 'qq-group': 'QQ 群聊', 'qq-private': 'QQ 私聊', bili: 'B站', pet: '桌宠' };
    if (req.method === 'GET') {
      const paths = layerPaths();
      const core = readTextFile(paths.core);
      const daily = paths.daily ? readTextFile(paths.daily) : '';
      const scenes = {};
      for (const [id, file] of Object.entries(paths.scenes || {})) {
        scenes[id] = { path: file, text: readTextFile(file), chars: readTextFile(file).length };
      }
      const backups = listBackups(120).filter((item) => /^persona(?:-|$)/.test(item.name));
      json(res, 200, {
        ok: true,
        path: paths.core,
        text: core,
        chars: core.length,
        mtime: mtimeIso(paths.core),
        layers: {
          core: { path: paths.core, text: core, chars: core.length },
          daily: { path: paths.daily, text: daily, chars: daily.length },
          scenes,
        },
        sceneLabels,
        backups,
        note: '人格卡分层：persona.md 是核心；persona.daily.md 是日常；persona.scenes/* 是场景。所有层都手动编辑，不会自动改写。',
      });
      return;
    }
    const body = JSON.parse(await readBody(req) || '{}');
    if (body.action === 'restore') {
      const name = safeBackupName(body.name);
      if (!name) { json(res, 400, { ok: false, error: '备份名非法' }); return; }
      const source = path.join(BACKUP_DIR, name);
      if (!fs.existsSync(source)) { json(res, 404, { ok: false, code: 'PERSONA_BACKUP_MISSING', error: '备份不存在', hint: '刷新备份列表后重试' }); return; }
      const paths = layerPaths();
      let target = paths.core;
      let label = 'persona';
      if (name.startsWith('persona-daily-')) { target = paths.daily; label = 'persona-daily'; }
      else if (name.startsWith('persona-scene-')) {
        const scene = Object.keys(sceneLabels).find((id) => name.startsWith(`persona-scene-${id}-`));
        if (!scene) { json(res, 400, { ok: false, code: 'PERSONA_SCENE_UNKNOWN', error: '备份对应的场景未知', hint: '检查备份文件名' }); return; }
        target = paths.scenes?.[scene] || '';
        label = `persona-scene-${scene}`;
      }
      if (!target) { json(res, 400, { ok: false, code: 'PERSONA_LAYER_UNAVAILABLE', error: '这个层在当前角色里没有路径（可能未启用角色系统）', hint: '先创建/加载角色' }); return; }
      backupFile(target, label);
      fs.copyFileSync(source, target);
      const cur = readCurrentCharacter();
      if (cur) touchCharacter(cur.id);
      json(res, 200, { ok: true, restored: name, target, text: readTextFile(target), layers: layerPaths() });
      return;
    }
    const layer = String(body.layer || 'core');
    const scene = String(body.scene || '');
    const paths = layerPaths();
    let target = paths.core;
    let label = 'persona';
    if (layer === 'daily') {
      target = paths.daily;
      label = 'persona-daily';
    } else if (layer === 'scene') {
      if (!sceneLabels[scene]) { json(res, 400, { ok: false, code: 'PERSONA_SCENE_UNKNOWN', error: `未知场景：${scene}`, hint: '只支持 qq-group / qq-private / bili / pet' }); return; }
      target = paths.scenes?.[scene] || '';
      label = `persona-scene-${scene}`;
    }
    if (!target) {
      json(res, 400, { ok: false, code: 'PERSONA_LAYER_UNAVAILABLE', error: '这个层在当前角色里没有路径（可能未启用角色系统）', hint: '先创建/加载角色' });
      return;
    }
    const text = String(body.text ?? '');
    if (layer === 'core' && text.length < 50) { json(res, 400, { ok: false, code: 'PERSONA_CORE_TOO_SHORT', error: '人格核心太短（至少 50 字）', hint: '核心卡是每次注入的底座，不能留空' }); return; }
    if (text.length > 64 * 1024) { json(res, 400, { ok: false, code: 'PERSONA_TOO_LARGE', error: '人格内容超过 64KB', hint: '拆成核心/场景/日常层，或精简内容' }); return; }
    const scan = scanText(text);
    const severe = scan.secrets.length > 0 || scan.pii.some((hit) => hit.severe);
    if (severe) {
      json(res, 400, {
        ok: false,
        code: 'PERSONA_SENSITIVE',
        error: '人格内容里命中密钥/密码/身份证/住址规则，拒绝保存',
        hint: '删掉这些内容后再保存；人格卡不应包含凭据',
        labels: [...new Set([...scan.secrets, ...scan.pii.filter((h) => h.severe)].map((h) => h.label))],
      });
      return;
    }
    const backup = backupFile(target, label);
        writeTextAtomic(target, text.endsWith('\n') ? text : `${text}\n`);
    const cur = readCurrentCharacter();
    if (cur) touchCharacter(cur.id);
    json(res, 200, { ok: true, layer, scene: layer === 'scene' ? scene : '', chars: text.length, backup, path: target, layers: layerPaths() });
  }

  // ── 记忆 ────────────────────────────────────────────────────────────────
  // ── 记忆卡（角色的长期记忆）──────────────────────────────────────────────
  // 和上面的「双向脱敏同步」不是一回事：memory 是 QQ⇄B站 的搬运；
  // memory-card 是她自己的记忆（冲浪 + 聊天 + 主人互动），带清晰度/遗忘/容量规则。
  async function handleMemoryCard(req, res) {
    const config = readUnified().config.memoryCard;
    if (req.method === 'GET') {
      json(res, 200, memoryCardSnapshot(config));
      return;
    }
    const body = JSON.parse(await readBody(req) || '{}');
    const action = String(body.action ?? '');
    if (action === 'maintain') {
      const result = await runMemoryCardMaintenance({ forceDecay: body.forceDecay === true, config });
      const snapshot = memoryCardSnapshot(config);
      json(res, 200, { ...snapshot, changed: result.changed, addedBili: result.addedBili, addedQq: result.addedQq, addedPet: result.addedPet });
      return;
    }
    if (action === 'compact') {
      const result = await compactMemoryCardNow({ targetRatio: Number(body.targetRatio) || 0.8, config });
      json(res, 200, { ...memoryCardSnapshot(config), steps: result.steps });
      return;
    }
    if (action === 'restore') {
      const result = await restoreMemoryCardBackup(String(body.name ?? ''), { config });
      if (!result.ok) { json(res, 400, result); return; }
      json(res, 200, memoryCardSnapshot(config));
      return;
    }
    if (action === 'notify-test') {
      const result = await notifyOwnerIfNeeded({ callBridge, config });
      json(res, 200, result);
      return;
    }
    if (['pin', 'forget', 'ack', 'add', 'set-first-meet', 'clear-first-meet', 'merge-memories'].includes(action)) {
      const result = await applyMemoryCardAction(action, body, { config });
      if (!result.ok) { json(res, 400, result); return; }
      json(res, 200, memoryCardSnapshot(config));
      return;
    }
    json(res, 400, { ok: false, error: '未知 action' });
  }

  // ── MC 唤醒器控制（2026-11-14 新设置页用）────────────────────────────────

  // ── 全量记忆卡（只存档；不参与日常提示词）───────────────────────────────
  // 一级记忆：对人的印象／感觉。文件是唯一来源，维护时同步进卡片（tier=l1，永不淡忘）。
function impressionsPath() {
  const paths = memoryCardPaths();
  return paths.impressionsJson || path.join(paths.dir || '', 'memory-impressions.json');
}

function readImpressionsDoc() {
  const file = impressionsPath();
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    const entries = Array.isArray(raw) ? raw : (Array.isArray(raw?.entries) ? raw.entries : []);
    return { file, doc: Array.isArray(raw) ? { version: 1, entries } : { version: 1, ...raw, entries } };
  } catch {
    return { file, doc: { version: 1, entries: [] } };
  }
}

function writeImpressionsDoc(file, doc) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(doc, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

async function handleImpressions(req, res) {
  const config = readUnified().config.memoryCard;
  const { file, doc } = readImpressionsDoc();
  const entries = Array.isArray(doc.entries) ? doc.entries : [];
  const levelCaps = config?.impressionLevels ?? {
    close: { max: 10, maxChars: 300 },
    familiar: { max: 50, maxChars: 150 },
    acquaintance: { max: 60, maxChars: 60 },
    known: { max: 60, maxChars: 40 },
  };
  const countByLevel = () => {
    const out = { close: 0, familiar: 0, acquaintance: 0, known: 0 };
    for (const item of entries) { const lv = String(item?.level ?? 'close'); if (out[lv] != null) out[lv] += 1; }
    return out;
  };
  if (req.method === 'GET') {
    const status = memoryCardStatusNow(config);
    json(res, 200, {
      ok: true,
      file,
      entries,
      levels: countByLevel(),
      levelCaps,
      level1: status?.counts?.impressions ?? 0,
      maxImpressions: config?.maxImpressions ?? 40,
      impressionMaxChars: config?.impressionMaxChars ?? 2400,
      consolidateDays: config?.impressionConsolidateDays ?? 7,
    });
    return;
  }
  const body = JSON.parse((await readBody(req)) || '{}');
  const action = String(body.action ?? 'upsert');
  const who = String(body.target ?? '').trim();
  const level = ['close', 'familiar', 'acquaintance', 'known'].includes(String(body.level ?? '')) ? String(body.level) : '';
  if (action === 'sync') {
    const result = await runMemoryCardMaintenance({ config });
    const next = readImpressionsDoc().doc.entries ?? [];
    json(res, 200, { ok: true, entries: next, level1: memoryCardStatusNow(config)?.counts?.impressions ?? 0, changed: result?.changed ?? false });
    return;
  }
  if (action === 'set-level') {
    if (!who) { json(res, 400, { ok: false, error: '要改谁？请给 target' }); return; }
    if (!level) { json(res, 400, { ok: false, error: '请给 level：close/familiar/acquaintance/known' }); return; }
    const idx = entries.findIndex((item) => String(item?.target ?? '').trim() === who);
    if (idx < 0) { json(res, 404, { ok: false, error: `没找到「${who}」` }); return; }
    entries[idx] = { ...entries[idx], level, levelSource: 'self', levelTouchedAt: Date.now(), updatedAt: new Date().toISOString() };
    doc.entries = entries;
    writeImpressionsDoc(file, doc);
    json(res, 200, { ok: true, entries: doc.entries, levels: countByLevel(), level1: memoryCardStatusNow(config)?.counts?.impressions ?? 0 });
    return;
  }
  if (action === 'upsert') {
    const text = String(body.text ?? '').trim();
    if (!who || !text) { json(res, 400, { ok: false, error: 'target 和 text 都不能为空' }); return; }
    const prev = entries.find((item) => String(item?.target ?? '').trim() === who);
    const entry = {
      target: who,
      text,
      importance: Math.min(100, Math.max(1, Math.round(Number(body.importance) || 70))),
      updatedAt: new Date().toISOString(),
      level: level || prev?.level || 'close',
    };
    if (level) { entry.levelSource = 'self'; entry.levelTouchedAt = Date.now(); }
    // 一个人只留一条：同一 target 的旧记录替换掉，避免卡片里堆重复。
    doc.entries = [...entries.filter((item) => String(item?.target ?? '').trim() !== who), entry];
    writeImpressionsDoc(file, doc);
    json(res, 200, { ok: true, entries: doc.entries, levels: countByLevel(), level1: memoryCardStatusNow(config)?.counts?.impressions ?? 0 });
    return;
  }
  if (action === 'remove') {
    if (!who) { json(res, 400, { ok: false, error: '要删谁？请给 target' }); return; }
    doc.entries = entries.filter((item) => String(item?.target ?? '').trim() !== who);
    writeImpressionsDoc(file, doc);
    json(res, 200, { ok: true, entries: doc.entries, level1: memoryCardStatusNow(config)?.counts?.impressions ?? 0 });
    return;
  }
  json(res, 400, { ok: false, error: `未知 action：${action}` });
}

async function handleMemoryCardFull(req, res, url) {
    if (req.method !== 'GET') { json(res, 405, { ok: false, error: '只读接口' }); return; }
    const q = String(url.searchParams.get('q') ?? '');
    const limit = Math.max(1, Math.min(200, Number(url.searchParams.get('limit')) || 40));
    json(res, 200, fullMemoryCardSnapshot({ q, limit, config: readUnified().config.memoryCard }));
  }

  // ── 身份对齐 ────────────────────────────────────────────────────────────
  async function handleAlign(req, res) {
    if (req.method === 'GET') {
      json(res, 200, {
        ok: true,
        labelsSupported: true,
        links: listLinks(),
        candidates: listCandidates(),
        stats: alignStats(),
        platforms: platforms.list(),
        briefs: {
          qqChars: readTextFile(QQ_ALIGNMENT_BRIEF).length,
          biliChars: readTextFile(BILI_ALIGNMENT_FILE).length,
        },
      });
      return;
    }
    const body = JSON.parse(await readBody(req) || '{}');
    const action = String(body.action ?? '');
    if (action === 'add') { json(res, 200, { ok: true, link: addLink(body.link ?? body) }); return; }
    if (action === 'update') { json(res, 200, { ok: true, link: updateLink(String(body.id), body.link ?? body.patch ?? {}) }); return; }
    if (action === 'remove') { json(res, 200, { ok: true, ...removeLink(String(body.id)) }); return; }
    if (action === 'approve') { json(res, 200, { ok: true, link: approveCandidate(String(body.id), body.overrides ?? {}) }); return; }
    if (action === 'reject') { json(res, 200, { ok: true, ...rejectCandidate(String(body.id)) }); return; }
    if (action === 'scan') {
      const qq = scanQqFeedForCandidates({ maxMessages: 1200 });
      const bili = await scanBiliFeedForCandidates({ maxPages: 2 });
      json(res, 200, { ok: true, qq, bili, candidates: listCandidates() });
      return;
    }
    if (action === 'import') { json(res, 200, { ok: true, state: importAlignments(body.payload ?? body.data, { merge: body.merge !== false }) }); return; }
    if (action === 'export') { json(res, 200, { ok: true, ...exportAlignments() }); return; }
    json(res, 400, { ok: false, error: '未知 action' });
  }

  // ── 模式 / ownerQQ ─────────────────────────────────────────────────────
  async function handleMode(req, res) {
    if (req.method === 'GET') {
      // 上游 0.8.9 起：DSH 的 schema 值可能是仓储对象（带 get()）或分层值，
      // 直接塞给前端会显示成 [object Object] / 空，必须先拆包。
      let dshSetting = null;
      let dshMode = null;
      let dshOwnerQQ = null;
      try {
        const settings = ctx.get('settings');
        if (settings?.describe) {
          const rows = settings.describe({ redactSecrets: true });
          const row = rows.find((item) => item.ns === 'qq-mode');
          if (row) {
            const raw = row.value;
            dshSetting = unwrapSchemaValue(raw);
            if (raw && typeof raw === 'object') {
              dshMode = unwrapSchemaValue(raw.mode) ?? null;
              dshOwnerQQ = unwrapSchemaValue(raw.ownerQQ) ?? null;
            }
          }
        }
      } catch {}
      json(res, 200, { ok: true, ...parseModeState(), dshSetting, dshMode, dshOwnerQQ });
      return;
    }
    const body = JSON.parse(await readBody(req) || '{}');
    const mode = body.mode ? String(body.mode) : null;
    const ownerQQ = body.ownerQQ === undefined ? undefined : (body.ownerQQ === '' || body.ownerQQ === null ? null : String(body.ownerQQ));
    if (mode && !['chat', 'closed-agent', 'reserved', 'reserved2', 'simulation'].includes(mode)) {
      json(res, 400, { ok: false, error: 'mode 必须是 chat / closed-agent / reserved / reserved2 / simulation' });
      return;
    }
    const stateFile = path.join(QQ_STATE_DIR(), 'mode.json');
    const current = readJson(stateFile, {}) ?? {};
    const next = { ...current, ...(mode ? { mode } : {}) };
    writeJsonAtomic(stateFile, next);
    const settings = ctx.get('settings');
    if (settings?.update) {
      try {
        await settings.update('qq-mode', {
          ...(mode ? { mode } : {}),
          ...(ownerQQ !== undefined ? { ownerQQ: ownerQQ ?? '' } : {}),
        });
      } catch (error) {
        pluginLog('写 DSH qq-mode 设置失败（本地 mode.json 已写）：', error?.message ?? error);
      }
    }
    if (ownerQQ !== undefined) {
      const qq = readQqConfig().config;
      qq.ownerQQ = ownerQQ;
      saveQqConfig(qq);
    }
    if (mode) {
      try { await callBridge('/api/mode', { method: 'POST', body: { mode } }); } catch {}
    }
    json(res, 200, { ok: true, mode: mode ?? current.mode ?? null, ownerQQ: ownerQQ ?? null, note: '若桥接未运行，下次启动时生效。' });
  }

  // ── 扩展 ────────────────────────────────────────────────────────────────
  async function handleExtensions(req, res) {
    if (req.method === 'GET') {
      json(res, 200, { ok: true, extensions: extensionHost.describe(), platforms: platforms.list(), dir: EXTENSIONS_DIR });
      return;
    }
    const body = JSON.parse(await readBody(req) || '{}');
    const action = String(body.action ?? '');
    const id = String(body.id ?? '');
    if (action === 'toggle') { json(res, 200, { ok: true, result: await extensionHost.setEnabled(id, body.enabled === true), extensions: extensionHost.describe() }); return; }
    if (action === 'config') { json(res, 200, { ok: true, config: extensionHost.setConfig(id, body.config ?? {}) }); return; }
    if (action === 'reload') {
      await extensionHost.deactivate(id);
      const result = await extensionHost.activate(id);
      json(res, 200, { ok: true, result, extensions: extensionHost.describe() });
      return;
    }
    json(res, 400, { ok: false, error: '未知 action' });
  }

  // ── 诊断 / 备份 ─────────────────────────────────────────────────────────
  // ── 新手体检（只读）＋ 一键配置（只写"缺失项"，绝不覆盖已有值）────────────
  // 目标：新人装完点一下就知道"还差什么、在哪补"，不用去翻文档。
  function dshProfileWithSurfcore() {
    const root = path.join(DSH_HOME, 'profiles');
    let names = [];
    try { names = fs.readdirSync(root).filter((n) => { try { return fs.statSync(path.join(root, n)).isDirectory(); } catch { return false; } }); } catch { return ''; }
    for (const name of names) {
      // 两种都能作为"已装进 DSH"的证据：
      //   ① profile package.json 的 dsh.profile.bundles 里有 surfcore；
      //   ② cordis.patch.yml 里有我们托管的 mcp 条目（不同版本写的是不同 id）。
      try {
        const pkg = JSON.parse(fs.readFileSync(path.join(root, name, 'package.json'), 'utf8'));
        const bundles = pkg?.dsh?.profile?.bundles;
        if (Array.isArray(bundles) && bundles.includes('surfcore')) return name;
      } catch {}
      try {
        const patch = fs.readFileSync(path.join(root, name, 'cordis.patch.yml'), 'utf8');
        if (/surfcore|mcp-snowluma/.test(patch)) return name;
      } catch {}
    }
    return '';
  }

  async function installChecks() {
    const all = readAll();
    const qqCfg = readQqConfig().config ?? {};
    const snow = qqCfg.snowluma ?? {};
    let snowState = { state: 'unknown', hint: '' };
    try { snowState = await diagnoseSnowLuma(snow); } catch {}
    const bridgeSrc = path.join(QQBOT_ROOT, 'src', 'bridge.js');
    return buildInstallChecks({
      nodeVersion: process.versions.node,
      hasUnified: readUnified().hasUserFile,
      unifiedMasked: maskPath(UNIFIED_FILE),
      ownerQQ: String(all.unified?.admin?.qq ?? '').trim(),
      groups: Array.isArray(qqCfg.allow?.groups) ? qqCfg.allow.groups : [],
      privates: Array.isArray(qqCfg.allow?.private) ? qqCfg.allow.private : [],
      snow,
      snowState,
      bridgeSrc: fs.existsSync(bridgeSrc),
      bridgeMasked: maskPath(bridgeSrc),
      profile: dshProfileWithSurfcore(),
      token: String(qqCfg.consoleToken ?? '').trim(),
    });
  }

  let installJob = { running: false, startedAt: null, finishedAt: null, steps: [] };

  function installStep(key, name) {
    const step = { key, name, status: 'running', detail: '', at: new Date().toISOString() };
    installJob.steps.push(step);
    return step;
  }

  function runCommand(cmd, args, { cwd, timeoutMs = 600_000 } = {}) {
    return new Promise((resolve) => {
      const child = spawn(cmd, args, { cwd, windowsHide: true, shell: process.platform === 'win32' });
      let out = '';
      const timer = setTimeout(() => { try { child.kill(); } catch {} }, timeoutMs);
      child.stdout?.on('data', (d) => { out += String(d).slice(0, 4000); });
      child.stderr?.on('data', (d) => { out += String(d).slice(0, 4000); });
      child.on('error', (error) => { clearTimeout(timer); resolve({ ok: false, out: String(error?.message ?? error) }); });
      child.on('close', (code) => { clearTimeout(timer); resolve({ ok: code === 0, out: out.trim() }); });
    });
  }

  async function runInstall(opts) {
    const done = (step, ok, detail = '') => { step.status = ok ? 'ok' : 'fail'; step.detail = String(detail).slice(0, 600); };
    try {
      // 1) 依赖
      const depsStep = installStep('deps', '安装依赖（npm install）');
      if (fs.existsSync(path.join(QQBOT_ROOT, 'node_modules', '.package-lock.json')) || fs.existsSync(path.join(QQBOT_ROOT, 'node_modules', 'express'))) {
        done(depsStep, true, '已经装过，跳过');
      } else {
        const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
        const r = await runCommand(npm, ['install', '--no-audit', '--no-fund'], { cwd: QQBOT_ROOT, timeoutMs: 900_000 });
        done(depsStep, r.ok, r.ok ? '完成' : (r.out.slice(-400)));
        if (!r.ok) throw new Error('依赖安装失败');
      }

      // 2) 装进 DSH
      const dshStep = installStep('dsh', '装进 DSH（预设 / MCP / bundle）');
      if (dshProfileWithSurfcore()) {
        done(dshStep, true, '已注册，跳过');
      } else {
        // profile 必须跟着"当前 DSH 用的那个"走：setup-dsh 默认写 web，
        // 而用户可能是 desktop/自定义 profile —— 写错地方插件根本不会出现。
        let profile = String(process.env.DSH_PROFILE ?? '').trim();
        if (!profile) {
          try {
            const names = fs.readdirSync(path.join(DSH_HOME, 'profiles')).filter((n) => fs.statSync(path.join(DSH_HOME, 'profiles', n)).isDirectory() && !n.includes('.'));
            profile = names.includes('web') ? 'web' : (names[0] ?? 'web');
          } catch { profile = 'web'; }
        }
        const r = await runCommand(process.execPath, [path.join(QQBOT_ROOT, 'scripts', 'setup-dsh.mjs'), profile], { cwd: QQBOT_ROOT, timeoutMs: 120_000 });
        done(dshStep, r.ok, r.ok ? '已注册（重启 DSH 生效）' : (r.out.slice(-400)));
      }

      // 3) 配置与令牌
      const cfgStep = installStep('config', '生成配置 / 控制台令牌');
      const changed = doctorFix({ ownerQQ: opts.ownerQQ });
      done(cfgStep, true, changed.length ? changed.join('、') : '已经齐了');

      // 4) SnowLuma 端点 / token
      const snowStep = installStep('snowluma', '发现并写入 SnowLuma 连接');
      try {
        const found = await discoverSnowLumaConnection({ cfg: readQqConfig().config ?? {}, timeoutMs: 4000 });
        if (found.ok) {
          const snow = { httpUrl: found.baseUrl };
          if (found.wsUrl) snow.wsUrl = found.wsUrl;
          if (found.token) snow.accessToken = found.token;
          saveQqConfig({ snowluma: snow });
          done(snowStep, true, `已连上 ${found.self?.nickname ?? ''}（${found.self?.user_id ?? ''}）`);
        } else {
          done(snowStep, false, String(found.error ?? '没连上：先启动 SnowLuma 并扫码登录'));
        }
      } catch (error) { done(snowStep, false, String(error?.message ?? error)); }

      // 5) 主人 + 白名单
      const idStep = installStep('identity', '写入主人 QQ 与白名单');
      if (opts.groups.length) {
        // 保留用户已有私聊白名单，只追加主人（2026-10-31：以前 [owner] 整体替换会冲掉用户加的人）
        const { allow, warnings } = normalizeAllowlist({
          allow: { ...(readQqConfig().config?.allow ?? {}), groups: opts.groups },
          ownerQQ: opts.ownerQQ,
          allowAllWhenEmpty: readQqConfig().config?.allowAllWhenEmpty === true,
        });
        saveQqConfig({ allow });
        for (const w of warnings) pluginLog(`[安装] 白名单：${w.code} ${w.message}`);
        done(idStep, true, `${opts.groups.length} 个群${opts.ownerQQ ? ' + 主人私聊' : ''}${warnings.length ? `（${warnings.length} 条修正）` : ''}`);
      } else {
        done(idStep, true, '没选群，跳过（之后在设置 → QQ → 白名单里加）');
      }

      // 6) 可选：语音包 / 桌宠（只报告状态，不自动下 GB 级内容）
      const optStep = installStep('optional', '可选组件（语音包 / 桌宠）');
      const voiceDir = path.join(STATE_DIR, 'voice-packs');
      const voiceInstalled = fs.existsSync(voiceDir) && fs.readdirSync(voiceDir).length > 0;
      done(optStep, true, voiceInstalled ? '语音包已存在' : '未装（体积大，需要时按 INSTALL.md §7 单独装）');

      // 7) 起桥接
      const bridgeStep = installStep('bridge', '启动 QQ 桥接');
      try {
        const before = await bridgeStatus().catch(() => ({ running: false }));
        if (before.running) done(bridgeStep, true, `已在运行（端口 ${before.port}）`);
        else {
          await startBridge({ dshWebUrl: currentDshUrl() });
          done(bridgeStep, true, '已启动');
        }
      } catch (error) { done(bridgeStep, false, String(error?.message ?? error)); }
    } catch (error) {
      const last = installJob.steps[installJob.steps.length - 1];
      if (last && last.status === 'running') { last.status = 'fail'; last.detail = String(error?.message ?? error); }
    } finally {
      installJob.running = false;
      installJob.finishedAt = new Date().toISOString();
    }
  }

  function doctorFix(body) {
    const all = readAll();
    const qqCfg = readQqConfig().config ?? {};
    const actions = planDoctorFix({
      hasUnified: readUnified().hasUserFile,
      hasToken: Boolean(String(qqCfg.consoleToken ?? '').trim()),
      ownerQQ: body?.ownerQQ,
      currentOwnerQQ: all.unified?.admin?.qq,
    });
    for (const action of actions) {
      if (action.startsWith('生成统一配置')) saveUnified({});
      else if (action.startsWith('生成控制台令牌')) saveQqConfig({ consoleToken: randomUUID().replace(/-/g, '') });
      else if (action.startsWith('写入管理员 QQ')) saveUnified({ admin: { qq: String(body.ownerQQ).trim() } });
    }
    return actions;
  }

  async function handleDiagnostics(req, res) {
    if (req.method === 'GET') {
      const checks = [];
      const add = (name, ok, detail = '') => checks.push({ name, ok: Boolean(ok), detail });
      add('插件目录', fs.existsSync(PLUGIN_ROOT), PLUGIN_ROOT);
      add('surfcore 根目录', fs.existsSync(QQ_CONFIG), maskPath(QQ_CONFIG));
      add('QQ 桥接源码', fs.existsSync(path.join(path.dirname(QQ_CONFIG), 'src', 'bridge.js')), 'src/bridge.js');
      add('B站工具链', fs.existsSync(BILI_MJS), maskPath(BILI_MJS));
      add('B站配置', fs.existsSync(BILI_CONFIG), maskPath(BILI_CONFIG));
      add('B站 cookie', fs.existsSync(BILI_CRED), fs.existsSync(BILI_CRED) ? '已写入（不回显内容）' : '未写入');
      add('人设卡', fs.existsSync(resolvePersonaFile()), maskPath(resolvePersonaFile()));
      add('身份对齐表', fs.existsSync(ALIGN_FILE), maskPath(ALIGN_FILE));
      const qqMemoryOn = readAll().unified.memory?.qqToBili?.enabled === true;
      add('QQ→B站记忆', qqMemoryOn ? fs.existsSync(activeMemoryPaths().qqForBili) : true,
        qqMemoryOn ? maskPath(activeMemoryPaths().qqForBili) : '未开启（正常）');
      add('B站→QQ简报', fs.existsSync(path.join(activePlatformStateDir(QQ_STATE_DIR()), 'bili-memory-brief.md')), '当前角色 bili/bili-memory-brief.md');
      let ffmpeg = false;
      try {
        const result = await new Promise((resolve) => execFile('ffmpeg', ['-version'], { timeout: 5000, windowsHide: true }, (error) => resolve(!error)));
        ffmpeg = result;
      } catch {}
      add('ffmpeg（可选）', ffmpeg, ffmpeg ? '可用' : '未安装：只影响“抽帧看画面”');
      let bridge = { running: false };
      try { bridge = await bridgeStatus(); } catch {}
      add('QQ 桥接', bridge.running, bridge.running ? `端口 ${bridge.port}` : '未运行');
      const all = readAll();
      add('隐私策略', PRIVACY_POLICY_VERSION >= 3, `v${PRIVACY_POLICY_VERSION}（私信/密钥/PII 一律不跨平台）`);
      const install = await installChecks();
      // 语音链路：只报端口状态 + 一句怎么补（2026-10-27 用户踩过"只起了 8765 就以为装好了"）
      try {
        const v = readUnified().config?.socialV2?.voice?.tts ?? {};
        for (const item of VOICE_PORTS) {
          const open = await portOpen(item.port, 800);
          const hint = item.key === 'voxd'
            ? '启动语音包：voice-packs\voice-local\run.bat'
            : item.key === 'gsv'
              ? '本地音色还需要 GPT-SoVITS：voice-local\gsv.bat，等约 40 秒'
              : '云端包：voice-cloud\run.bat，并在设置→语音里启用';
          const optional = item.key !== 'voxd';
          install.push({
            name: item.label, level: open ? 'ok' : (optional ? 'warn' : 'fail'), ok: open,
            detail: open ? `端口 ${item.port} 在监听` : `端口 ${item.port} 没监听${v.route === 'cloud' && item.key === 'cloud' ? '（当前路由是云端，会直接失败）' : ''}`,
            fix: open ? '' : hint,
          });
        }
        if (v.enabled && v.route === 'local' && !install.find((x) => x.name.includes('GPT-SoVITS'))?.ok) {
          install.push({
            name: '语音配置', level: 'warn', ok: true,
            detail: `路由=本地，角色=${v.character ?? '(未填)'}：本地引擎没起，合成会 503`,
            fix: '先起 gsv.bat；只想马上能用可把路由切到「本机 Piper」或云端',
          });
        }
      } catch {}

      // 同名检查只留一条（installChecks 与旧 checks 有重叠，比如"QQ 桥接源码"）。
      const seen = new Set();
      const allChecks = [...install, ...checks].filter((c) => (seen.has(c.name) ? false : (seen.add(c.name), true)));
      // 本分支自检：模块系统 + 工具面（这两个是本分支特有的，上游 0.7.23 没有）
      let modInfo = { enabled: 0, running: 0, failed: [] };
      try {
        const list = moduleHost.describe().modules ?? [];
        modInfo = {
          enabled: list.filter((m) => m.enabled).length,
          running: list.filter((m) => m.running).length,
          failed: list.filter((m) => m.enabled && !m.running).map((m) => m.id),
        };
      } catch { /* 模块系统不可用时保持默认值 */ }
      const forkInfo = {
        name: 'SurfCore-X',
        version: VERSION,
        base: 'surfcore 0.7.23',
        upstream: 'Mieksido/surfcore',
        versionLine: 'independent',
        note: '1.x 是本分支自己的版本线，不跟随上游自动更新；上游新功能按 docs/guides/UPSTREAM-PORT-PLAN.md 手工比对。',
        toolProfile: readQqConfig().config?.socialV2?.toolProfile ?? 'balanced',
      };
      json(res, 200, {
        ok: allChecks.every((c) => c.ok || c.name.includes('可选')),
        checks: allChecks,
        installOk: installOk(install),
        install: installJob,
        bridge,
        paths: pathSummary(),
        fork: forkInfo,
        modules: modInfo,
      });
      return;
    }
    const body = JSON.parse(await readBody(req) || '{}');
    // ── 一键安装：发现 SnowLuma → 拉群 → 写配置（只写这一台机器上真实存在的群）
    if (body.action === 'install-scan') {
      const cfg = readQqConfig().config ?? {};
      let found = { ok: false, error: '未探测' };
      try { found = await discoverSnowLumaConnection({ cfg, timeoutMs: 4000 }); } catch (error) { found = { ok: false, error: String(error?.message ?? error) }; }
      let groups = [];
      if (found.ok) {
        try {
          const resp = await fetch(`${found.baseUrl}/get_group_list`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...(found.token ? { Authorization: `Bearer ${found.token}` } : {}) },
            body: '{}',
          });
          const data = await resp.json().catch(() => ({}));
          groups = (Array.isArray(data?.data) ? data.data : [])
            .map((g) => ({ id: String(g.group_id ?? ''), name: String(g.group_name ?? '') }))
            .filter((g) => /^\d{5,15}$/.test(g.id));
        } catch {}
      }
      json(res, 200, {
        ok: found.ok,
        error: found.ok ? '' : String(found.error ?? '连不上 SnowLuma'),
        snow: {
          online: Boolean(found.ok),
          uin: String(found.self?.user_id ?? ''),
          nickname: String(found.self?.nickname ?? ''),
          httpUrl: found.baseUrl ?? '',
          wsUrl: found.wsUrl ?? '',
          hasToken: Boolean(found.token),
          wsToken: Boolean(found.wsToken),
        },
        groups,
      });
      return;
    }
    // ── 一键安装：把整机装成"能用"的状态（依赖 → 装进 DSH → 配置 → SnowLuma → 白名单 → 桥接）
    if (body.action === 'install-run') {
      if (installJob.running) { json(res, 200, { ok: true, install: installJob }); return; }
      const opts = {
        ownerQQ: String(body.ownerQQ ?? '').trim(),
        groups: (Array.isArray(body.groups) ? body.groups : []).map((g) => String(g ?? '').trim()).filter((g) => /^\d{5,15}$/.test(g)),
        voice: body.voice === true,
        pet: body.pet === true,
      };
      installJob = { running: true, startedAt: new Date().toISOString(), finishedAt: null, steps: [] };
      void runInstall(opts);
      json(res, 200, { ok: true, install: installJob });
      return;
    }
    if (body.action === 'install-apply') {
      const changed = [];
      const cfg = readQqConfig().config ?? {};
      // 1) 端点 / token：服务端再发现一次（不把 token 交给浏览器）
      if (body.discoverSnow !== false) {
        try {
          const found = await discoverSnowLumaConnection({ cfg, timeoutMs: 4000 });
          if (found.ok) {
            const snow = { httpUrl: found.baseUrl };
            if (found.wsUrl) snow.wsUrl = found.wsUrl;
            if (found.token) snow.accessToken = found.token;
            saveQqConfig({ snowluma: snow });
            changed.push('写入 SnowLuma 地址与 token');
          }
        } catch {}
      }
      // 2) 主人 QQ（用户确认过的才写）
      const owner = String(body.ownerQQ ?? '').trim();
      if (/^\d{5,15}$/.test(owner)) {
        saveUnified({ admin: { qq: owner } });
        changed.push('写入管理员 QQ');
      }
      // 3) 白名单：只写用户点过 confirm 的那些群
      const groups = (Array.isArray(body.groups) ? body.groups : [])
        .map((g) => String(g ?? '').trim())
        .filter((g) => /^\d{5,15}$/.test(g));
      if (body.applyGroups && groups.length) {
        // 同样保留现有私聊白名单（2026-10-31 反馈：安装/诊断修复后用户加的人丢失）
        const { allow, warnings } = normalizeAllowlist({
          allow: { ...(cfg.allow ?? {}), groups },
          ownerQQ: owner || cfg.ownerQQ || '',
          allowAllWhenEmpty: cfg.allowAllWhenEmpty === true,
        });
        saveQqConfig({ allow });
        for (const w of warnings) pluginLog(`[install-apply] 白名单：${w.code} ${w.message}`);
        changed.push(`写入白名单（${groups.length} 个群${owner ? ' + 主人私聊' : ''}${warnings.length ? `，${warnings.length} 条修正` : ''}）`);
      }
      // 4) 配置骨架 / 控制台令牌
      for (const action of doctorFix({ ownerQQ: owner })) {
        if (!changed.includes(action)) changed.push(action);
      }
      json(res, 200, { ok: true, changed, needRestart: changed.some((c) => /DSH|白名单/.test(c)) });
      return;
    }
    if (body.action === 'doctor-fix') {
      const changed = doctorFix(body);
      json(res, 200, { ok: true, changed, restartRequired: changed.length > 0 });
      return;
    }
    if (body.action === 'backup') {
      const created = [];
      for (const [label, file] of [
        ['qq-config', QQ_CONFIG], ['bili-config', BILI_CONFIG], ['unified-config', path.join(STATE_DIR, 'config.json')],
        ['persona', resolvePersonaFile()], ['alignments', ALIGN_FILE],
        ['qq-memory', activeMemoryPaths().qqForBili], ['qq-alignment', QQ_ALIGNMENT_BRIEF], ['bili-alignment', BILI_ALIGNMENT_FILE],
      ]) {
        const out = backupFile(file, label);
        if (out) created.push({ label, file: maskPath(out) });
      }
      json(res, 200, { ok: true, created });
      return;
    }
    if (body.action === 'restore') {
      const name = safeBackupName(body.name);
      if (!name) { json(res, 400, { ok: false, error: '备份名非法' }); return; }
      const source = path.join(BACKUP_DIR, name);
      if (!fs.existsSync(source)) { json(res, 404, { ok: false, code: 'PERSONA_BACKUP_MISSING', error: '备份不存在', hint: '刷新备份列表后重试' }); return; }
      const map = [
        ['qq-config-', QQ_CONFIG], ['bili-config-', BILI_CONFIG], ['unified-config-', path.join(STATE_DIR, 'config.json')],
        ['persona-', resolvePersonaFile()], ['alignments-', ALIGN_FILE],
      ];
      const hit = map.find(([prefix]) => name.startsWith(prefix));
      if (!hit) { json(res, 400, { ok: false, error: '这个备份不支持一键恢复（请手动复制）' }); return; }
      backupFile(hit[1], 'before-restore');
      fs.copyFileSync(source, hit[1]);
      json(res, 200, { ok: true, restored: name, target: maskPath(hit[1]) });
      return;
    }
    json(res, 400, { ok: false, error: '未知 action' });
  }

  // ── SnowLuma 启动（只打开本机已安装程序，不安装、不部署、不代扫码）──────
  // 默认关闭；必须用户在设置页显式开启 snowluma.allowLaunch，且只在点击
  // 「一键启动 / 打开 SnowLuma」时执行。源码/测试里的 L6 边界仍保持：
  // MCP 工具面没有 start_snowluma，桥接本身也只探测不启动。
  function portOpen(port, timeout = 600) {
    return new Promise((resolve) => {
      const socket = net.connect({ port, host: '127.0.0.1' });
      const done = (ok) => { socket.destroy(); resolve(ok); };
      socket.setTimeout(timeout);
      socket.once('connect', () => done(true));
      socket.once('timeout', () => done(false));
      socket.once('error', () => done(false));
    });
  }

  function resolveSnowLumaLauncher() {
    const cfg = readQqConfig().config?.snowluma ?? {};
    const explicit = String(cfg.launchScript ?? '').trim();
    if (explicit) return path.isAbsolute(explicit) ? explicit : path.resolve(QQBOT_ROOT, explicit);
    const base = String(cfg.launcherPath ?? '').trim();
    if (!base) return '';
    const root = path.isAbsolute(base) ? base : path.resolve(QQBOT_ROOT, base);
    const candidates = [
      path.join(root, 'app', 'launcher.bat'),
      path.join(root, 'launcher.bat'),
      path.join(root, 'SnowLuma.exe'),
    ];
    return candidates.find((file) => { try { return fs.existsSync(file); } catch { return false; } }) ?? '';
  }

  // SnowLuma 安装位置识别：规则在 snowluma-install.js（「检测」与「浏览…」共用同一套，
  // 避免两边各猜各的）。这里只负责把当前 QQ 配置喂进去。
  function findSnowLumaInstall(extraPaths = []) {
    const snow = readQqConfig().config?.snowluma ?? {};
    return findSnowLumaInstallIn({ snowluma: snow, extraPaths });
  }

  // SnowLuma 没有原生窗口，它的界面是 WebUI（默认 http://127.0.0.1:5100）。
  // 端口从 SnowLuma 自己的 runtime.json 读，读不到就回退 5100。
  function snowLumaWebui() {
    const cfg = readQqConfig().config?.snowluma ?? {};
    let port = 5100;
    try {
      const root = String(cfg.launcherPath ?? '').trim();
      if (root) {
        const runtime = JSON.parse(fs.readFileSync(path.join(root, 'app', 'config', 'runtime.json'), 'utf8'));
        if (Number(runtime?.webuiPort) > 0) port = Number(runtime.webuiPort);
      }
    } catch {}
    return { port, url: `http://127.0.0.1:${port}` };
  }

  // 只用系统默认浏览器打开本地回环地址；URL 由端口拼出，不接受外部输入。
  function openLocalUrl(url) {
    if (process.env.SURFCORE_SKIP_AUTOSTART === '1') return false;
    if (!/^http:\/\/127\.0\.0\.1:\d{2,5}$/.test(String(url))) return false;
    try {
      spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/c', 'start', '""', `"${url}"`], {
        detached: true, stdio: 'ignore', windowsHide: true, windowsVerbatimArguments: true,
      }).unref();
      return true;
    } catch {
      return false;
    }
  }

  // SnowLuma 连不上时到底卡在哪一步：进程没起 / 停在登录页 / token 或端口不对。
  // 桥接的 goodError 只有一句 fetch failed，光看它没法给用户任何可执行的信息。
  async function diagnoseSnowLuma(bridgeSnow = {}) {
    if (bridgeSnow.connected === true) return { state: 'ok', hint: '' };
    const webui = snowLumaWebui();
    const onebot = (await portOpen(3000)) || (await portOpen(3001));
    const webuiUp = await portOpen(webui.port);
    if (onebot) {
      return {
        state: 'onebot-rejected',
        hint: 'OneBot 端口在监听但桥接连不上：多半是 accessToken 不匹配（对齐 config.json 的 snowluma.accessToken），或 httpUrl 指到了 WebSocket 端口',
      };
    }
    if (webuiUp) {
      return { state: 'needs-login', hint: `SnowLuma 已启动但还没登录：打开 ${webui.url} 扫码/登录` };
    }
    return { state: 'not-running', hint: 'SnowLuma 没在运行：设置 → SurfCore → 概览 → 一键启动（会按需打开控制台）' };
  }

  async function launchSnowLuma() {
    if (process.env.SURFCORE_SKIP_AUTOSTART === '1') {
      return { ok: true, skipped: true, message: '测试环境：跳过打开 SnowLuma' };
    }
    const cfg = readQqConfig().config?.snowluma ?? {};
    if (cfg.allowLaunch !== true) {
      return { ok: false, error: '未开启「允许插件打开 SnowLuma」：设置 → SurfCore → QQ → SnowLuma' };
    }
    const webui = snowLumaWebui();

    // 已登录（OneBot 3000/3001 在听）：什么都不用做，也别弹窗口。
    if (await portOpen(3000) || await portOpen(3001)) {
      return { ok: true, already: true, opened: false, message: 'SnowLuma 已在运行且已登录' };
    }

    // 进程在、但 OneBot 没起 → 多半停在登录页：直接把 WebUI 打开让人扫码。
    if (await portOpen(webui.port)) {
      const opened = openLocalUrl(webui.url);
      return {
        ok: true,
        needsLogin: true,
        opened,
        webui: webui.url,
        message: opened ? `SnowLuma 在登录页，已打开控制台 ${webui.url}` : `SnowLuma 在登录页：请打开 ${webui.url} 扫码`,
      };
    }

    const launcher = resolveSnowLumaLauncher();
    if (!launcher) {
      return { ok: false, error: '找不到 SnowLuma 启动脚本：请在设置里填「SnowLuma 安装目录」或「启动脚本」' };
    }
    try {
      const cwd = path.dirname(launcher);
      const lower = launcher.toLowerCase();
      if (lower.endsWith('.bat') || lower.endsWith('.cmd')) {
        // 2026-10-22 审计：旧写法把 basename 拼进 cmd 命令串，路径里带 `&` 可注入命令。
        // 现在整条路径作为「verbatim 参数」交给 cmd，并且拒绝含引号/换行的路径。
        if (/["\r\n]/.test(launcher)) return { ok: false, error: '启动脚本路径含引号或换行，拒绝执行' };
        spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/c', 'start', '""', `"${launcher}"`], {
          cwd, detached: true, stdio: 'ignore', windowsHide: false, windowsVerbatimArguments: true,
        }).unref();
      } else {
        spawn(launcher, [], { cwd, detached: true, stdio: 'ignore', windowsHide: false }).unref();
      }
      // 等 WebUI 端口起来（最多 10 秒）：起来了就打开浏览器；没起来也给出地址让用户自己点。
      const until = Date.now() + 10_000;
      while (Date.now() < until) {
        await new Promise((resolve) => setTimeout(resolve, 400));
        if (await portOpen(webui.port)) {
          const opened = openLocalUrl(webui.url);
          return {
            ok: true,
            started: true,
            opened,
            webui: webui.url,
            launcher,
            message: opened ? `已启动 SnowLuma 并打开控制台 ${webui.url}` : `已启动 SnowLuma：${webui.url}`,
          };
        }
      }
      return { ok: true, started: true, pending: true, webui: webui.url, launcher, message: `已启动 SnowLuma，控制台稍后可访问：${webui.url}` };
    } catch (error) {
      return { ok: false, error: `打开 SnowLuma 失败：${error?.message ?? error}` };
    }
  }

  // ── 启动完成弹窗 ────────────────────────────────────────────────────────
  // 用 wscript 的 WScript.Shell.Popup：独立 GUI 窗口，不弹控制台，不依赖 DSH。
  function showStartupPopup(title, text, seconds = 30) {
    if (process.platform !== 'win32' || process.env.SURFCORE_SKIP_AUTOSTART === '1') return false;
    try {
      const wscript = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'wscript.exe');
      if (!fs.existsSync(wscript)) return false;
      const esc = (value) => String(value ?? '').replace(/"/g, '""');
      const body = String(text ?? '').replace(/\r?\n/g, '" & vbCrLf & "');
      const vbs = [
        'Set sh = CreateObject("WScript.Shell")',
        // 64 = vbInformation，4096 = vbSystemModal：强制置顶，避免弹到 DSH 后面。
        `sh.Popup "${body}", ${Math.max(5, Math.round(seconds))}, "${esc(title)}", ${64 + 4096}`,
        '',
      ].join('\r\n');
      const file = path.join(os.tmpdir(), `surfcore-startup-${process.pid}-${Date.now()}.vbs`);
      // VBScript 在 wscript 下按 UTF-16LE + BOM 读最稳，中文不会乱码。
      fs.writeFileSync(file, Buffer.concat([Buffer.from([0xFF, 0xFE]), Buffer.from(vbs, 'utf16le')]));
      const child = spawn(wscript, ['//nologo', file], { detached: true, stdio: 'ignore', windowsHide: true });
      child.unref();
      pluginLog(`启动弹窗已请求：${title}（pid ${child.pid ?? '?'}，${seconds}s）`);
      setTimeout(() => { try { fs.unlinkSync(file); } catch {} }, 120000).unref?.();
      return true;
    } catch (error) {
      pluginLog('启动弹窗失败：', error?.message ?? error);
      return false;
    }
  }

  let startupWatcher = null;
  async function watchStartupCompletion({ qq = true, bili = true } = {}) {
    if (startupWatcher) return startupWatcher;
    startupWatcher = (async () => {
      try {
        const notify = readUnified().config.bridge?.startupNotify !== false;
        if (!notify || (!qq && !bili)) return;
        // DSH 重启/桥接切端口时，鉴权握手可能比 90 秒慢；给 3 分钟，
        // 并在超时前再做一次 final check，避免把“还在连”误报成“DSH 未连接”。
        const until = Date.now() + 180_000;
        const qqReady = (bridge) => {
          const snow = bridge?.snowluma ?? {};
          return Boolean(bridge?.running && bridge?.ok !== false && bridge?.dshReady === true
            && snow.connected === true && snow.accountOnline === true);
        };
        const allReady = (bridge, schedulerRunning) => Boolean(
          (!qq || qqReady(bridge)) && (!bili || schedulerRunning),
        );
        const successLines = (bridge) => {
          const snow = bridge?.snowluma ?? {};
          return [
            '全部启动成功 ✓',
            '',
            ...(qq ? [
              `QQ 桥接：运行中（端口 ${bridge.port ?? 3100}，DSH 已连接）`,
              `SnowLuma：已连接，QQ ${snow.accountOnline ? '在线' : '离线'}`,
            ] : ['QQ：启动开关关闭（未启动）']),
            ...(bili ? ['B站生物钟：运行中'] : ['B站：启动开关关闭（未启动）']),
          ];
        };
        let last = null;
        while (Date.now() < until) {
          const [bridge, schedulerRunning] = await Promise.all([
            bridgeStatus().catch((error) => ({ ok: false, running: false, error: String(error?.message ?? error) })),
            Promise.resolve(schedulerStatus.running),
          ]);
          last = { bridge, schedulerRunning };
          if (allReady(bridge, schedulerRunning)) {
            const snow = bridge?.snowluma ?? {};
            pluginLog(`启动检查通过：qq=${qq} bili=${bili} DSH=${bridge.dshBaseUrl ?? '?'} SnowLuma=${snow.connected} 账号=${snow.accountOnline}`);
            showStartupPopup('SurfCore 启动完成', successLines(bridge).join('\n'), 30);
            return;
          }
          await new Promise((resolve) => setTimeout(resolve, 2000));
        }
        // 最后一次补查：桥接可能刚好在超时边界上完成 DSH 握手。
        try {
          await new Promise((resolve) => setTimeout(resolve, 1500));
          const [bridge, schedulerRunning] = await Promise.all([
            bridgeStatus().catch(() => null),
            Promise.resolve(schedulerStatus.running),
          ]);
          if (bridge) last = { bridge, schedulerRunning };
          if (bridge && allReady(bridge, schedulerRunning)) {
            showStartupPopup('SurfCore 启动完成', successLines(bridge).join('\n'), 30);
            return;
          }
        } catch {}
        const bridge = last?.bridge ?? {};
        const snow = bridge.snowluma ?? {};
        const snowDiag = await diagnoseSnowLuma(snow).catch(() => ({ state: 'unknown', hint: '' }));
        pluginLog(`启动检查未通过：qq=${qq} bili=${bili} running=${Boolean(bridge.running)} dshReady=${Boolean(bridge.dshReady)} dshBaseUrl=${bridge.dshBaseUrl ?? '?'} snow=${Boolean(snow.connected)} snowState=${snowDiag.state} account=${Boolean(snow.accountOnline)} scheduler=${Boolean(last?.schedulerRunning)}`);
        showStartupPopup('SurfCore 启动状态', [
          '还没全部就绪：',
          '',
          ...(qq ? [
            `QQ 桥接：${bridge.running ? (bridge.ok ? '运行中' : '运行中但状态异常') : '未运行'}`,
            `DSH：${bridge.dshReady
              ? '已连接'
              : (bridge.dshBaseUrl && bridge.dshBaseUrl !== currentDshUrl()
                ? `桥接还连着旧端口 ${bridge.dshBaseUrl}（当前 ${currentDshUrl()}）`
                : 'DSH 已打开，但桥接还在鉴权/等待连接')}`,
            `SnowLuma：${snow.connected ? '已连接' : `未就绪（${snowDiag.state}）`}`,
            ...(snowDiag.hint ? [`   → ${snowDiag.hint}`] : []),
          ] : ['QQ：启动开关关闭（未启动）']),
          ...(bili ? [`B站生物钟：${last?.schedulerRunning ? '运行中' : '未启动'}`] : ['B站：启动开关关闭（未启动）']),
        ].join('\n'), 40);
      } catch (error) {
        pluginLog('启动完成检查失败：', error?.message ?? error);
      } finally {
        startupWatcher = null;
      }
    })();
    return startupWatcher;
  }

  // ── 桥接控制 ────────────────────────────────────────────────────────────

  // 语音：把面板请求原样转发给桥接的 /api/voice/*（语音包安装、启停、规则）。
  // 插件自己不做业务，只负责带控制台令牌转发，桥接那边怎么改这里都不用动。
  // 唤醒设置：读写每个会话的唤醒触发器、隐私闸门状态（2026-11-22）
  // 群分层策略（桥接侧 state/group-policy.json）：GET 读策略+群画像；POST 保存策略 / 刷屏开关。
  async function handleGroupPolicy(req, res) {
    const method = String(req.method || 'GET').toUpperCase();
    const summarize = (policy, groups, extra = {}) => ({
      ok: true,
      policy: policy ?? null,
      groups: Array.isArray(groups) ? groups : [],
      ignoreSpamCommands: readQqConfig()?.socialV2?.ignoreSpamCommands !== false,
      ...extra,
    });
    if (method === 'GET') {
      const r = await callBridge('/api/socialV2/group-policy', { timeoutMs: 8000 });
      if (!r.data?.ok) {
        json(res, 200, {
          ok: false,
          policy: null,
          groups: [],
          ignoreSpamCommands: readQqConfig()?.socialV2?.ignoreSpamCommands !== false,
          code: 'bridge-unavailable',
          error: r.error || r.data?.error || '读不到桥接的群分层策略',
          hint: '先启动 QQ 桥接（概览 → 启动），再回来刷新',
        });
        return;
      }
      json(res, 200, summarize(r.data.policy, r.data.groups));
      return;
    }
    if (method !== 'POST') {
      json(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', error: '只支持 GET / POST', hint: '刷新设置页后重试' });
      return;
    }
    let body = {};
    try { body = JSON.parse((await readBody(req)) || '{}'); } catch { body = {}; }
    let latest = null;
    if (body.policy && typeof body.policy === 'object') {
      const r = await callBridge('/api/socialV2/group-policy', { method: 'POST', body: body.policy, timeoutMs: 10000 });
      if (!r.data?.ok) {
        json(res, r.status && r.status >= 400 ? r.status : 502, {
          ok: false,
          code: 'bridge-unavailable',
          error: r.error || r.data?.error || '保存失败：桥接不可用',
          hint: '先启动 QQ 桥接，再保存',
        });
        return;
      }
      latest = r.data.policy ?? null;
    }
    if (Object.prototype.hasOwnProperty.call(body, 'ignoreSpamCommands')) {
      const doc = readQqConfig() || {};
      saveQqConfig({ ...doc, socialV2: { ...(doc.socialV2 || {}), ignoreSpamCommands: body.ignoreSpamCommands !== false } });
    }
    if (!latest) {
      const r = await callBridge('/api/socialV2/group-policy', { timeoutMs: 8000 });
      latest = r.data?.policy ?? null;
    }
    json(res, 200, summarize(latest, []));
  }

  async function handleWakeSettings(req, res, url) {
    const method = String(req.method || 'GET').toUpperCase();
    if (method === 'GET') {
      const states = await callBridge('/api/socialV2/states', { timeoutMs: 8000 });
      const privacy = await callBridge('/api/socialV2/privacy', { timeoutMs: 8000 });
      json(res, 200, {
        ok: Boolean(states.data?.ok || Array.isArray(states.data?.conversations)),
        conversations: Array.isArray(states.data?.conversations) ? states.data.conversations : [],
        privacy: privacy.data ?? null,
        error: states.error || null,
      });
      return;
    }
    if (method !== 'POST') { json(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', error: '只支持 GET / POST' }); return; }
    let body = {};
    try { body = JSON.parse((await readBody(req)) || '{}'); } catch { body = {}; }
    const action = String(body.action || '');
    if (action === 'set-triggers') {
      const key = String(body.key || '').trim();
      if (!key) { json(res, 400, { ok: false, error: 'key 不能为空' }); return; }
      const triggers = body.triggers && typeof body.triggers === 'object' ? body.triggers : {};
      const r = await callBridge('/api/socialV2/wake-config', { method: 'POST', body: { key, config: { triggers } }, timeoutMs: 12000 });
      json(res, r.status || 200, r.data ?? { ok: false, error: r.error || '桥接不可用' });
      return;
    }
    if (action === 'privacy') {
      const op = String(body.op || '').trim();
      if (op !== 'grant' && op !== 'revoke') { json(res, 400, { ok: false, error: 'op 只能是 grant / revoke' }); return; }
      const r = await callBridge('/api/socialV2/privacy', { method: 'POST', body: { action: op, note: body.note || undefined }, timeoutMs: 8000 });
      json(res, r.status || 200, r.data ?? { ok: false, error: r.error || '桥接不可用' });
      return;
    }
    if (action === 'privacy-mode') {
      const mode = String(body.mode || '').trim();
      if (mode !== 'self' && mode !== 'strict') { json(res, 400, { ok: false, error: 'mode 只能是 self 或 strict' }); return; }
      const cur = readQqConfig() || {};
      const next = { ...cur, socialV2: { ...(cur.socialV2 || {}), privacy: { ...((cur.socialV2 || {}).privacy || {}), mode } } };
      saveQqConfig(next);
      const restarted = await restartBridge({ dshWebUrl: currentDshUrl() }).catch((error) => ({ ok: false, error: String(error?.message ?? error) }));
      json(res, 200, { ok: true, mode, restarted });
      return;
    }
    json(res, 400, { ok: false, error: '未知 action' });
  }

  // 桌宠：安装 / 卸载 / 启动 / 停止 / 状态（本机文件，不经过桥接）
  let electronJob = null;

  // 原生「浏览目录 / 选择文件」——浏览器拿不到绝对路径，只能由宿主进程弹 Windows 对话框。
  // 仅 Windows 且 DSH 跑在本机时有意义；其它情况返回可读错误，前端提示手动填。
  //
  // 路径不能走 PowerShell stdout：Windows PowerShell 5.1 重定向时用 OEM/GBK 编码，
  // Node 按 UTF-8 解码，中文目录会变成 `�`，后端 fsp.stat 直接 ENOENT（2026-10-29 反馈）。
  // 改成：PowerShell 把选中路径写进临时 UTF-8 文件，Node 读文件后删除；彻底绕开控制台编码。
  async function handleBrowse(req, res, url) {
    const mode = url.searchParams.get('mode') === 'file' ? 'file' : 'dir';
    const title = url.searchParams.get('title') || (mode === 'file' ? '选择文件' : '选择目录');
    // 文件过滤只认枚举（目前只有 snowluma）：不接受任意 filter 串，避免用户被诱导选错类型。
    const filterKey = String(url.searchParams.get('filter') || '').trim().toLowerCase();
    const fileFilter = filterKey === 'snowluma'
      ? 'SnowLuma 启动文件 (SnowLuma.exe;launcher.bat)|SnowLuma.exe;launcher.bat|所有文件 (*.*)|*.*'
      : '可执行文件 (*.exe)|*.exe|所有文件 (*.*)|*.*';
    if (process.platform !== 'win32') {
      json(res, 200, { ok: false, error: '只有 Windows 支持原生选择框，请手动填路径' });
      return;
    }
    const psQuote = (s) => `'${String(s).replace(/'/g, "''")}'`;
    const outFile = path.join(os.tmpdir(), `surfcore-browse-${process.pid}-${randomUUID()}.txt`);
    const writeOut = (expr) => `[System.IO.File]::WriteAllText(${psQuote(outFile)}, ${expr}, (New-Object System.Text.UTF8Encoding -ArgumentList $false))`;
    const ps = mode === 'file'
      ? `Add-Type -AssemblyName System.Windows.Forms;
$d = New-Object System.Windows.Forms.OpenFileDialog;
$d.Title = ${psQuote(title)};
$d.Filter = ${psQuote(fileFilter)};
if ($d.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { ${writeOut('$d.FileName')} }`
      : `Add-Type -AssemblyName System.Windows.Forms;
$d = New-Object System.Windows.Forms.FolderBrowserDialog;
$d.Description = ${psQuote(title)};
$d.ShowNewFolderButton = $true;
if ($d.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { ${writeOut('$d.SelectedPath')} }`;
    const child = execFile('powershell.exe', ['-STA', '-NoProfile', '-Command', ps], { windowsHide: true, timeout: 180_000 }, (error) => {
      let picked = '';
      try { picked = String(fs.readFileSync(outFile, 'utf8')).replace(/^\uFEFF/, '').trim(); } catch {}
      try { fs.unlinkSync(outFile); } catch {}
      if (error && !picked) json(res, 200, { ok: false, error: `选择框打不开：${String(error.message || error).slice(0, 160)}` });
      else if (!picked) json(res, 200, { ok: false, cancelled: true, error: '已取消' });
      else json(res, 200, { ok: true, path: picked });
    });
    child.on('error', () => {
      try { fs.unlinkSync(outFile); } catch {}
      json(res, 200, { ok: false, error: '无法启动 PowerShell（可能不在本机桌面）' });
    });
  }

  // ── 目的机制（设置页「目的」）：按当前载体路由到 Bridge 或桌宠 ─────────────
  async function purposeAvailability() {
    const petStatus = petService.status();
    const online = petChat.online();
    let bridge = null;
    try { bridge = await bridgeStatus(); } catch (error) { bridge = { ok: false, running: false, error: String(error?.message ?? error) }; }
    return {
      pet: {
        installed: Boolean(petStatus.installed),
        running: Boolean(petStatus.running),
        online: Boolean(online.online),
        lastPollAt: online.lastSeenAt || 0,
        roleName: petChat.roleInfo().name,
      },
      qq: {
        running: Boolean(bridge?.running),
        mode: bridge?.mode || bridge?.status?.mode || null,
        ok: bridge?.ok !== false,
        error: bridge?.error || '',
      },
    };
  }

  async function handlePurpose(req, res, url) {
    const suffix = url.pathname.slice(`${API_PREFIX}/purpose`.length) || '/status';
    const method = String(req.method || 'GET').toUpperCase();
    const carrier = readQqConfig().config?.purpose?.carrier === 'pet' ? 'pet' : 'qq';
    const availability = await purposeAvailability();
    try {
      if (suffix === '/status' && method === 'GET') {
        if (carrier === 'pet') {
          const st = petPurpose.status();
          json(res, 200, {
            ok: true,
            source: 'pet',
            carrier: 'pet',
            availability,
            enabled: st.enabled,
            modality: st.modality,
            fallbackToQQ: st.fallbackToQQ,
            ownerUin: st.ownerUin,
            ownerName: st.ownerName,
            focus: st.focus,
            config: st.config,
            state: st.state,
            online: st.online,
            lastTickAt: st.lastTickAt,
            lastError: st.lastError,
            lastFallback: st.lastFallback,
          });
          return;
        }
        if (!availability.qq.running) {
          json(res, 200, {
            ok: false,
            source: 'qq',
            carrier: 'qq',
            availability,
            focus: petChat.focusEnabled(),
            error: 'QQ 桥接没在运行：先在「QQ」页启动，或者把载体切到桌宠',
            config: readQqConfig().config?.purpose ?? {},
            state: null,
          });
          return;
        }
        const remote = await callBridge('/api/purpose/status', { timeoutMs: 8000 });
        const data = remote?.data ?? {};
        json(res, remote?.status || 200, {
          ...data,
          source: 'qq',
          carrier: 'qq',
          availability,
          focus: petChat.focusEnabled(),
          ok: data.ok !== false,
          error: data.ok === false ? (data.error || '读取目的状态失败') : '',
        });
        return;
      }
      if (suffix === '/preview' && method === 'POST') {
        if (carrier === 'pet') {
          const result = await petPurpose.preview();
          json(res, result.ok ? 200 : 400, { ...result, source: 'pet', carrier: 'pet', availability });
          return;
        }
        if (!availability.qq.running) {
          json(res, 409, { ok: false, error: 'QQ 桥接没在运行，无法预览 QQ 载体的目的回合', availability });
          return;
        }
        const remote = await callBridge('/api/purpose/preview', { method: 'POST', body: {}, timeoutMs: 20000 });
        json(res, remote?.status || 200, { ...(remote?.data ?? {}), source: 'qq', carrier: 'qq', availability });
        return;
      }
      if (suffix === '/run' && method === 'POST') {
        const body = JSON.parse((await readBody(req)) || '{}');
        if (carrier === 'pet') {
          const result = await petPurpose.run({ force: body.force !== false });
          json(res, result.ok ? 200 : 409, { ...result, source: 'pet', carrier: 'pet', availability });
          return;
        }
        if (!availability.qq.running) {
          json(res, 409, { ok: false, error: 'QQ 桥接没在运行，无法让 QQ 载体出发', availability });
          return;
        }
        const remote = await callBridge('/api/purpose/run', { method: 'POST', body: { force: body.force !== false }, timeoutMs: 30000 });
        json(res, remote?.status || 200, { ...(remote?.data ?? {}), source: 'qq', carrier: 'qq', availability });
        return;
      }
      if (suffix === '/pet-chat' && method === 'POST') {
        // 设置页测一句话（不占主动搭话额度）。
        const body = JSON.parse((await readBody(req)) || '{}');
        const result = await petChat.chat({ text: body.text || '在吗', modality: body.modality === 'voice' ? 'voice' : 'text' });
        json(res, result.ok ? 200 : 400, result);
        return;
      }
      json(res, 404, { ok: false, error: `未知目的接口：${suffix}` });
    } catch (error) {
      json(res, 500, { ok: false, error: String(error?.message ?? error) });
    }
  }

  // ── 一键启动 / 停止（概览、QQ、B站、桌宠、语音共用同一份状态）────────────
  const LAUNCH_IDS = ['qq', 'bili', 'pet', 'voice'];
  const LAUNCH_LABELS = { qq: 'QQ（含 SnowLuma）', bili: 'B站', pet: '桌宠', voice: '语音' };

  function normalizeLaunchComponents(input) {
    const list = Array.isArray(input) ? input : [];
    const picked = list.map((x) => String(x)).filter((x) => LAUNCH_IDS.includes(x));
    return [...new Set(picked)];
  }

  async function voicePacksSnapshot() {
    const bridge = await bridgeStatus().catch(() => ({ running: false }));
    if (!bridge.running) return { ok: false, running: false, packs: [], error: 'QQ 桥接未运行，无法读取语音包状态', code: 'VOICE_BRIDGE_DOWN' };
    try {
      const r = await callBridge('/api/voice/packs', { timeoutMs: 8000 });
      const packs = Array.isArray(r?.data?.packs) ? r.data.packs : [];
      const running = packs.find((p) => p.running) || null;
      return { ok: true, running: Boolean(running), id: running?.id || '', packs, bridge };
    } catch (error) {
      return { ok: false, running: false, packs: [], bridge, error: `读取语音包状态失败：${String(error?.message ?? error).slice(0, 160)}`, code: 'VOICE_STATUS_FAILED' };
    }
  }

  async function launchStatus() {
    const bridge = await bridgeStatus().catch((error) => ({ running: false, error: String(error?.message ?? error) }));
    let voice = { ok: false, running: false, packs: [], id: '', error: bridge.running ? '' : 'QQ 桥接未运行' };
    if (bridge.running) voice = await voicePacksSnapshot();
    const pet = petService.status();
    return {
      qq: {
        running: Boolean(bridge.running),
        ok: Boolean(bridge.running && bridge.ok !== false),
        port: bridge.port ?? null,
        pid: bridge.pid ?? bridge.lockPid ?? null,
        snowluma: bridge.snowluma ?? null,
        lastError: bridge.error ?? null,
      },
      bili: {
        running: Boolean(scheduler && schedulerStatus.running),
        lastError: schedulerStatus.lastError ?? null,
        reason: schedulerStatus.reason ?? '',
      },
      pet: {
        running: Boolean(pet.running),
        installed: Boolean(pet.installed),
        pid: pet.pid ?? null,
        lastError: pet.lastError ?? null,
      },
      voice: {
        ok: voice.ok !== false,
        running: Boolean(voice.running),
        id: voice.id || '',
        installed: (voice.packs ?? []).filter((p) => p.installed).map((p) => p.id),
        packs: (voice.packs ?? []).map((p) => ({ id: p.id, installed: Boolean(p.installed), running: Boolean(p.running), name: p.name || p.id })),
        lastError: voice.error || null,
      },
    };
  }

  function launchItem(id, ok, extra = {}) {
    return { id, label: LAUNCH_LABELS[id] || id, ok: ok !== false, ...extra };
  }

  async function startComponent(id, opts = {}) {
    try {
      if (id === 'qq') {
        if (!platformStartEnabled('qq')) {
          return launchItem(id, false, { code: 'PLATFORM_DISABLED', error: 'QQ 启动开关已关闭', hint: '去「QQ」页打开「启动 QQ」并保存' });
        }
        const status = await bridgeStatus();
        const stale = bridgeStaleReason(status);
        const bridge = stale ? await restartBridge({ dshWebUrl: currentDshUrl() }) : await startBridge({ dshWebUrl: currentDshUrl() });
        const snowluma = await launchSnowLuma().catch((error) => ({ ok: false, error: String(error?.message ?? error), hint: '检查 SnowLuma 安装目录/允许插件打开设置' }));
        const bridgeOk = bridge?.ok !== false;
        const snowOk = snowluma?.ok !== false || snowluma?.skipped === true || snowluma?.already === true;
        return launchItem(id, bridgeOk && snowOk, {
          message: [bridge?.message, snowluma?.message || snowluma?.error].filter(Boolean).join('；'),
          code: bridgeOk && snowOk ? '' : 'QQ_START_PARTIAL',
          error: bridgeOk ? (snowOk ? '' : `QQ 桥接已启动，但 SnowLuma 未打开：${snowluma?.error || '未知原因'}`) : (bridge?.error || bridge?.message || 'QQ 桥接启动失败'),
          hint: bridgeOk ? (snowOk ? '' : (snowluma?.hint || '启动 SnowLuma（launcher.bat）并确认端口 3000/3001')) : '检查桥接日志/端口；必要时重启 DSH',
          detail: { bridge, snowluma },
        });
      }
      if (id === 'bili') {
        if (!platformStartEnabled('bili')) {
          return launchItem(id, false, { code: 'PLATFORM_DISABLED', error: 'B站 启动开关已关闭', hint: '去「B站」页打开「启动 B站」并保存' });
        }
        const state = startSchedulerNow();
        return launchItem(id, state.running === true, {
          code: state.running ? '' : 'BILI_START_FAILED',
          error: state.running ? '' : `B站生物钟未启动：${state.reason || state.lastError || '未登录或配置缺失'}`,
          hint: state.running ? '' : '先在「B站」页完成扫码登录；仍失败看插件日志',
          detail: state,
        });
      }
      if (id === 'pet') {
        const result = await petService.start();
        return launchItem(id, result?.ok !== false, {
          code: result?.ok === false ? 'PET_START_FAILED' : '',
          error: result?.ok === false ? (result.error || '桌宠启动失败') : '',
          hint: result?.ok === false ? (result.hint || '先在「桌宠」页安装桌宠/Electron') : '',
          detail: result,
        });
      }
      if (id === 'voice') {
        const bridge = await bridgeStatus().catch(() => ({ running: false }));
        if (!bridge.running) {
          return launchItem(id, false, { code: 'VOICE_BRIDGE_DOWN', error: '语音包由 QQ 桥接托管，桥接未运行', hint: '同时勾选「QQ（含 SnowLuma）」或先启动 QQ' });
        }
        const packs = await voicePacksSnapshot();
        const wanted = String(opts.voicePack === 'voice-cloud' ? 'voice-cloud' : 'voice-local');
        const pack = (packs.packs ?? []).find((p) => p.id === wanted);
        if (!pack) return launchItem(id, false, { code: 'VOICE_PACK_UNKNOWN', error: `未知语音包：${wanted}`, hint: '在「语音」页确认包 ID' });
        if (!pack.installed) return launchItem(id, false, { code: 'VOICE_PACK_NOT_INSTALLED', error: `${pack.name || wanted} 还没安装`, hint: '先在「语音」页导入离线包或安装语音包' });
        const r = await callBridge('/api/voice/packs/activate', { method: 'POST', body: { id: wanted }, timeoutMs: 90_000 });
        const data = r?.data ?? {};
        return launchItem(id, r?.ok !== false && data.ok !== false, {
          code: data.ok === false ? 'VOICE_START_FAILED' : '',
          error: data.ok === false ? (data.error || '语音包启动失败') : '',
          hint: data.ok === false ? (data.hint || '检查语音包是否装好、端口 8765/8767 是否被占用') : '',
          detail: { packId: wanted, ...data },
        });
      }
      return launchItem(id, false, { code: 'UNKNOWN_COMPONENT', error: `未知启动项：${id}` });
    } catch (error) {
      return launchItem(id, false, {
        code: `${String(id).toUpperCase()}_START_FAILED`,
        error: `${LAUNCH_LABELS[id] || id} 启动失败：${String(error?.message ?? error).slice(0, 300)}`,
        hint: '看设置页状态/日志；修复后重试',
      });
    }
  }

  async function stopComponent(id, opts = {}) {
    try {
      if (id === 'qq') {
        const r = await stopBridge();
        return launchItem(id, r?.ok !== false, {
          message: 'QQ 桥接已停止（SnowLuma 本体不会被本程序关闭）',
          code: r?.ok === false ? 'QQ_STOP_FAILED' : '',
          error: r?.ok === false ? (r.error || 'QQ 桥接停止失败') : '',
          hint: r?.ok === false ? '看桥接日志/手动结束残留进程' : '',
          detail: r,
        });
      }
      if (id === 'bili') {
        const r = stopSchedulerNow();
        return launchItem(id, true, { message: r.wasRunning ? 'B站生物钟已停止' : 'B站生物钟本来就没在跑', detail: r });
      }
      if (id === 'pet') {
        const r = await petService.stop();
        return launchItem(id, r?.ok !== false, {
          code: r?.ok === false ? 'PET_STOP_FAILED' : '',
          error: r?.ok === false ? (r.error || '桌宠停止失败') : '',
          hint: r?.ok === false ? '在「桌宠」页重试，或手动结束进程' : '',
          detail: r,
        });
      }
      if (id === 'voice') {
        const bridge = await bridgeStatus().catch(() => ({ running: false }));
        if (!bridge.running) return launchItem(id, true, { message: 'QQ 桥接未运行，语音包无需单独停止' });
        const packs = await voicePacksSnapshot();
        const running = (packs.packs ?? []).filter((p) => p.running);
        if (!running.length) return launchItem(id, true, { message: '语音包本来就没在跑' });
        const results = [];
        for (const p of running) {
          const r = await callBridge('/api/voice/packs/stop', { method: 'POST', body: { id: p.id }, timeoutMs: 30_000 });
          results.push({ id: p.id, ok: r?.ok !== false && r?.data?.ok !== false, error: r?.data?.error || r?.error || '' });
        }
        const failed = results.find((x) => !x.ok);
        return launchItem(id, !failed, {
          code: failed ? 'VOICE_STOP_FAILED' : '',
          error: failed ? (failed.error || `语音包 ${failed.id} 停止失败`) : '',
          hint: failed ? '检查端口占用；必要时在「语音」页手动停止' : '',
          detail: results,
        });
      }
      return launchItem(id, false, { code: 'UNKNOWN_COMPONENT', error: `未知停止项：${id}` });
    } catch (error) {
      return launchItem(id, false, {
        code: `${String(id).toUpperCase()}_STOP_FAILED`,
        error: `${LAUNCH_LABELS[id] || id} 停止失败：${String(error?.message ?? error).slice(0, 300)}`,
        hint: '看设置页状态/日志；必要时手动结束进程',
      });
    }
  }

  async function runLaunchAction(action, body) {
    const ids = normalizeLaunchComponents(body.components);
    if (!ids.length) {
      return { ok: false, code: 'NO_COMPONENTS', error: '没有选择要启动/停止的项目', hint: '至少勾选一项', items: [], status: await launchStatus() };
    }
    const items = [];
    // 停止时先停语音（它由 QQ 桥接托管），再停桥接；否则桥接先死，语音进程会变成孤儿。
    const ordered = action === 'stop' ? ['voice', 'qq', 'bili', 'pet'].filter((id) => ids.includes(id)) : ids;
    for (const id of ordered) {
      items.push(action === 'stop' ? await stopComponent(id, body) : await startComponent(id, body));
    }
    const status = await launchStatus();
    return { ok: items.every((x) => x.ok), items, status };
  }

  // ── 本机服务控制：QQ 桥接 + 两个语音中继 ─────────────────────────────────
  // 2026-11-21 用户要求：QQ 聊天和语音消息需要的桥接都能像 MC 唤醒器一样在设置页启停。
  // 判定「在跑」以端口为准（桥接/中继都会自己监听），pid 文件只用于精确停止。
  const SERVICE_DEFS = [
    {
      id: 'snowluma',
      label: 'SnowLuma 网关',
      port: 3000,
      kind: 'snowluma',
      desc: 'QQ 的 OneBot 网关；它不在线就收不到也发不出消息（首次需扫码登录）',
    },
    {
      id: 'bridge',
      label: 'QQ 桥接',
      port: 3100,
      kind: 'bridge',
      desc: '连 QQ 与 DSH：收发消息、语音、群管理',
    },
    {
      id: 'tts-edge',
      label: '本地兜底音色',
      port: 8765,
      kind: 'node',
      script: path.join(QQBOT_ROOT, 'src', 'voxd-edge.mjs'),
      args: ['--port', '8765'],
      desc: '免费 edge-tts，云端音色失败时自动回落',
    },
    {
      id: 'tts-breeze',
      label: '云端音色（BreezeBlue）',
      port: 8767,
      kind: 'node',
      script: path.join(QQBOT_ROOT, 'src', 'voxd-breeze.mjs'),
      args: ['--port', '8767'],
      desc: '收费音色，按当日 credits 上限计费',
    },
  ];

  function serviceById(id) {
    const key = String(id ?? '').trim();
    return SERVICE_DEFS.find((item) => item.id === key) ?? null;
  }

  function servicesDir() {
    const dir = path.join(STATE_DIR, 'services');
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  // 2026-11-29：模块化搬迁把 readJsonFileSafe / pidAlive 一起搬进了
  // 模块 features，但「服务总览」(handleServices) 还要用它们，
  // 结果 /api/services 抛 `readJsonFileSafe is not defined`，概览顶部三个状态点全灰。
  // 这里恢复成内核通用小工具：只读 pid 文件、只判进程存活，不参与 mc 的启停
  //（本发布版不含该类模块）。
  function readJsonFileSafe(file) {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
  }

  function pidAlive(pid) {
    const n = Number(pid);
    if (!Number.isFinite(n) || n <= 0) return false;
    try { process.kill(n, 0); return true; } catch { return false; }
  }

  // 派生进程写的 pid 文件；内核只读来显示，不写。
  const MC_AGENT_PID_FILE = path.join(STATE_DIR, 'mc-agent.pid');

  function servicePidFile(svc) {
    return path.join(servicesDir(), `${svc.id}.pid`);
  }

  function readServicePid(svc) {
    return Number(readJsonFileSafe(servicePidFile(svc))?.pid ?? 0);
  }

  function writeServicePid(svc, pid) {
    try {
      fs.writeFileSync(servicePidFile(svc), JSON.stringify({ pid, at: Date.now() }, null, 2));
    } catch { /* ignore */ }
  }

  function readServiceLog(svc) {
    try {
      const file = path.join(servicesDir(), `${svc.id}.log`);
      const stat = fs.statSync(file);
      const start = Math.max(0, stat.size - 4000);
      const fd = fs.openSync(file, 'r');
      const buf = Buffer.alloc(stat.size - start);
      fs.readSync(fd, buf, 0, buf.length, start);
      fs.closeSync(fd);
      return buf.toString('utf8');
    } catch {
      return '';
    }
  }

  function portPid(port) {
    return new Promise((resolve) => {
      execFile('netstat', ['-ano'], { windowsHide: true, timeout: 4000 }, (error, stdout) => {
        if (error) { resolve(0); return; }
        const needle = new RegExp(`[:.]${port}\\s`);
        const line = String(stdout ?? '').split(/\r?\n/).find((row) => needle.test(row) && /LISTENING/i.test(row));
        if (!line) { resolve(0); return; }
        const parts = line.trim().split(/\s+/);
        resolve(Number(parts[parts.length - 1]) || 0);
      });
    });
  }

  async function fetchJsonShort(url, timeoutMs = 900) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
      if (!r.ok) return null;
      return await r.json();
    } catch {
      return null;
    }
  }

  async function serviceState(svc) {
    const alive = await portOpen(svc.port, 400);
    let pid = readServicePid(svc);
    if (!pidAlive(pid)) pid = alive ? await portPid(svc.port) : 0;
    return {
      id: svc.id,
      label: svc.label,
      port: svc.port,
      desc: svc.desc,
      kind: svc.kind,
      alive,
      pid: pidAlive(pid) ? pid : 0,
    };
  }

  // SnowLuma 不是我们的脚本，而是本机安装的 QQ 网关（见 config 的 snowluma.launcherPath / homeDir）。
  // 启动优先用它自带的 node.exe 直接跑 index.mjs（不经过 cmd/bat，窗口不会被弹出来）；
  // 只有找不到 node.exe 时才退回 launcher.bat。
  function snowlumaLaunchSpec() {
    const snow = readQqConfig().config?.snowluma ?? {};
    const homeDir = String(snow.homeDir ?? '').trim() || 'D:\\SnowLuma';
    const launcherPath = String(snow.launcherPath ?? '').trim();
    const fallbackLauncher = path.join(homeDir, 'launcher.bat');
    const bundledNode = path.join(homeDir, 'node.exe');
    const entry = path.join(homeDir, 'index.mjs');
    // 用户要求：只走 launcher.bat（它自己会检查 node 版本再拉 index.mjs，不会额外弹窗）
    const launcher = launcherPath && fs.existsSync(launcherPath) ? launcherPath : (fs.existsSync(fallbackLauncher) ? fallbackLauncher : '');
    if (launcher) {
      return { ok: true, command: launcher, args: [], cwd: path.dirname(launcher), form: 'launcher', homeDir };
    }
    if (fs.existsSync(bundledNode) && fs.existsSync(entry)) {
      return { ok: true, command: bundledNode, args: [entry], cwd: homeDir, form: 'node', homeDir };
    }
    return {
      ok: false,
      homeDir,
      launcherPath: launcherPath || fallbackLauncher,
      error: '没找到 SnowLuma：既没有 node.exe + index.mjs，也没有 launcher.bat',
      hint: '在「QQ」页设置 SnowLuma 安装目录，或去 GitHub releases 下载后解压到 D:\\SnowLuma',
    };
  }

  // SnowLuma 的 node 会自己 AllocConsole：windowsHide 拦不住窗口，只能在窗口出现后 ShowWindow(SW_HIDE)。
  // 窗口经常在启动十几秒后才被 fork 出来，所以交给脚本自己盯一段时间（-WatchSeconds），而不是只扫几次。
  let hideWatcherUntil = 0;
  function hideServiceWindows(watchSeconds = 0) {
    const script = path.join(QQBOT_ROOT, 'tools', 'hide-console.ps1');
    if (!fs.existsSync(script)) return;
    const now = Date.now();
    if (watchSeconds > 0 && now < hideWatcherUntil) return; // 已经有一个在盯，别重复开
    const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', script];
    if (watchSeconds > 0) {
      hideWatcherUntil = now + watchSeconds * 1000;
      args.push('-WatchSeconds', String(watchSeconds), '-IntervalSeconds', '2');
    }
    try {
      const child = spawn('powershell.exe', args, {
        cwd: QQBOT_ROOT,
        // 不要 detached：Windows 上 detached 会新建控制台（闪一下窗口），windowsHide 就够了。
        windowsHide: true,
        stdio: 'ignore',
      });
      child.unref();
    } catch { /* 藏不掉也不影响服务本身 */ }
  }

  // 手动「再藏一次」：这次的用户点按钮，想要即时结果，所以前台跑并回收输出。
  function hideServiceWindowsNow(timeoutMs = 25000) {
    return new Promise((resolve) => {
      const script = path.join(QQBOT_ROOT, 'tools', 'hide-console.ps1');
      if (!fs.existsSync(script)) { resolve({ ok: false, error: '没找到 tools/hide-console.ps1' }); return; }
      let out = '';
      let done = false;
      const finish = (payload) => { if (done) return; done = true; resolve(payload); };
      let child;
      try {
        child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', script], {
          cwd: QQBOT_ROOT,
          windowsHide: true,
          env: { ...process.env, SURFCORE_HIDE_VERBOSE: '1' },
        });
      } catch (error) {
        finish({ ok: false, error: String(error?.message ?? error) });
        return;
      }
      const timer = setTimeout(() => {
        try { child.kill(); } catch { /* ignore */ }
        finish({ ok: false, error: '隐藏脚本超时（窗口可能被系统拒绝）' });
      }, timeoutMs);
      child.stdout.on('data', (buf) => { out += buf.toString('utf8'); });
      child.stderr.on('data', (buf) => { out += buf.toString('utf8'); });
      child.on('error', (error) => { clearTimeout(timer); finish({ ok: false, error: String(error?.message ?? error) }); });
      child.on('close', (code) => {
        clearTimeout(timer);
        const hit = /hidden (\d+) window/.exec(out);
        finish({ ok: code === 0, code, hidden: hit ? Number(hit[1]) : 0, output: out.trim().slice(-1500) });
      });
    });
  }

  async function startLocalService(svc) {
    if (await portOpen(svc.port, 400)) {
      return { ok: true, already: true, message: `${svc.label} 已在运行（端口 ${svc.port}）` };
    }
    const node = findNodeExe();
    const logFile = path.join(servicesDir(), `${svc.id}.log`);
    let out = 'ignore';
    try {
      out = fs.openSync(logFile, 'a');
      fs.writeSync(out, `\n--- ${new Date().toISOString()} 启动 ${svc.id} ---\n`);
    } catch { out = 'ignore'; }
    let child = null;
    let spec = null;
    if (svc.kind === 'snowluma') {
      spec = snowlumaLaunchSpec();
      if (!spec.ok) {
        if (typeof out === 'number') { try { fs.closeSync(out); } catch { /* ignore */ } }
        return { ok: false, code: 'SNOWLUMA_NOT_FOUND', error: spec.error, hint: spec.hint };
      }
    }
    try {
      child = spec
        ? spawn(spec.command, spec.args, {
          cwd: spec.cwd,
          detached: true,
          windowsHide: true,
          stdio: ['ignore', out, out],
        })
        : spawn(node, [svc.script, ...(svc.args ?? [])], {
          cwd: QQBOT_ROOT,
          detached: true,
          windowsHide: true,
          stdio: ['ignore', out, out],
        });
      child.unref();
    } catch (error) {
      if (typeof out === 'number') { try { fs.closeSync(out); } catch { /* ignore */ } }
      return { ok: false, code: 'SERVICE_SPAWN_FAILED', error: `启动 ${svc.label} 失败：${String(error?.message ?? error)}`, hint: `检查 ${spec?.command ?? svc.script} 是否存在` };
    }
    if (typeof out === 'number') { try { fs.closeSync(out); } catch { /* ignore */ } }
    if (child?.pid) writeServicePid(svc, child.pid);
    // 不管哪种服务都盯一会儿窗口：SnowLuma 会自己开控制台，桥接/音色在部分终端下也会被接成窗口。
    hideServiceWindows(svc.kind === 'snowluma' ? 180 : 60);
    // SnowLuma 启动比我们的脚本慢（要起网关和客户端），给它 40 秒。
    const tries = svc.kind === 'snowluma' ? 160 : 12;
    for (let i = 0; i < tries; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      if (await portOpen(svc.port, 300)) {
        return { ok: true, pid: child?.pid ?? 0, message: `${svc.label} 已启动（端口 ${svc.port}）` };
      }
    }
    return {
      ok: false,
      pid: child?.pid ?? 0,
      code: 'SERVICE_START_TIMEOUT',
      error: `${svc.label} 启动后端口 ${svc.port} 仍不可用`,
      hint: `看日志：${logFile}`,
      log: readServiceLog(svc).slice(-1200),
    };
  }

  async function stopLocalService(svc) {
    const pid = readServicePid(svc) || await portPid(svc.port);
    try { fs.rmSync(servicePidFile(svc), { force: true }); } catch { /* ignore */ }
    if (!pid || !pidAlive(pid)) {
      return { ok: true, already: true, message: `${svc.label} 本来就没在跑` };
    }
    await new Promise((resolve) => {
      execFile('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }, () => resolve());
    });
    for (let i = 0; i < 12; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 200));
      if (!(await portOpen(svc.port, 250))) return { ok: true, pid, message: `${svc.label} 已停止` };
    }
    return { ok: false, pid, code: 'SERVICE_STOP_TIMEOUT', error: `${svc.label} 进程已结束但端口 ${svc.port} 仍被占用`, hint: '可能有另一个同名进程在监听这个端口' };
  }

  async function handleServices(req, res) {
    if (req.method === 'GET') {
      const items = [];
      for (const svc of SERVICE_DEFS) items.push(await serviceState(svc));
      const bridge = await bridgeStatus().catch(() => null);
      const breeze = await fetchJsonShort('http://127.0.0.1:8767/health');
      const edge = await fetchJsonShort('http://127.0.0.1:8765/v1/voices');
      const mcPid = Number(readJsonFileSafe(MC_AGENT_PID_FILE)?.pid ?? 0);
      json(res, 200, {
        ok: true,
        items: items.map((item) => (item.id === 'bridge' ? { ...item, bridgeOk: bridge?.ok !== false, bridgeError: bridge?.ok === false ? (bridge?.error ?? bridge?.hint ?? '') : '' } : item)),
        bridge,
        breeze: breeze
          ? {
            configured: breeze.configured === true,
            creditsToday: Number(breeze.creditsToday ?? 0),
            requestsToday: Number(breeze.requestsToday ?? 0),
            maxCreditsPerDay: Number(breeze.maxCreditsPerDay ?? 0),
            voice: String(breeze.voice ?? ''),
            tokenFile: String(breeze.tokenFile ?? ''),
          }
          : null,
        edge: edge
          ? { voices: (Array.isArray(edge.voices) ? edge.voices : []).map((v) => (typeof v === 'string' ? v : String(v?.name ?? v?.voice ?? ''))).filter(Boolean) }
          : null,
        mc: { pid: pidAlive(mcPid) ? mcPid : 0, alive: pidAlive(mcPid) },
        snowluma: (() => {
          const spec = snowlumaLaunchSpec();
          return { found: spec.ok === true, command: String(spec.command ?? spec.launcherPath ?? ''), homeDir: String(spec.homeDir ?? ''), hint: String(spec.hint ?? '') };
        })(),
      });
      return;
    }
    const body = JSON.parse((await readBody(req)) || '{}');
    const id = String(body.id ?? '').trim();
    const action = String(body.action ?? 'status').trim();
    if (action === 'hide-windows') {
      json(res, 200, await hideServiceWindowsNow());
      return;
    }
    if (id === 'mc-agent') {
      json(res, 409, { ok: false, code: 'USE_MC_ENDPOINT', error: 'MC 唤醒器请走 /mc/start、/mc/stop', hint: '会话标题栏的「MC 操控」开关用的就是这两个接口' });
      return;
    }
    const svc = serviceById(id);
    if (!svc) { json(res, 404, { ok: false, error: `未知服务：${id}` }); return; }
    if (action === 'status') { json(res, 200, { ok: true, service: await serviceState(svc) }); return; }
    if (action === 'start') {
      if (svc.kind === 'bridge') {
        if (!platformStartEnabled('qq')) {
          json(res, 409, { ok: false, error: 'QQ 启动开关已关闭：去「QQ」页打开「启动 QQ」并保存' });
          return;
        }
        json(res, 200, await startBridge({ dshWebUrl: currentDshUrl() }));
        return;
      }
      json(res, 200, await startLocalService(svc));
      return;
    }
    if (action === 'stop') {
      if (svc.kind === 'bridge') { json(res, 200, await stopBridge()); return; }
      json(res, 200, await stopLocalService(svc));
      return;
    }
    if (action === 'restart') {
      if (svc.kind === 'bridge') {
        if (!platformStartEnabled('qq')) {
          json(res, 409, { ok: false, error: 'QQ 启动开关已关闭：先在「QQ」页打开「启动 QQ」并保存' });
          return;
        }
        json(res, 200, await restartBridge({ dshWebUrl: currentDshUrl() }));
        return;
      }
      await stopLocalService(svc);
      json(res, 200, await startLocalService(svc));
      return;
    }
    json(res, 400, { ok: false, error: 'action 只支持 start / stop / restart / status' });
  }

  // ── 语音设置（桥接真正读取的是 <surfcore>/config.json）────────────────────
  function voiceSettingsSnapshot() {
    const qq = readQqConfig().config ?? {};
    return {
      voice: qq.socialV2?.voice ?? {},
      ownerQQ: String(qq.ownerQQ ?? '').trim(),
    };
  }

  async function handleBridge(req, res) {
    if (req.method === 'GET') { json(res, 200, { ok: true, status: await bridgeStatus() }); return; }
    const body = JSON.parse(await readBody(req) || '{}');
    const action = String(body.action ?? 'status');
    if (action === 'status') { json(res, 200, { ok: true, status: await bridgeStatus() }); return; }
    if (action === 'start') {
      if (!platformStartEnabled('qq')) {
        json(res, 409, { ok: false, error: 'QQ 启动开关已关闭：去「QQ」页打开「启动 QQ」并保存' });
        return;
      }
      json(res, 200, await startBridge({ dshWebUrl: currentDshUrl() }));
      return;
    }
    if (action === 'start-qq') {
      // 概览的「启动 QQ」：桥接 + 按需打开 SnowLuma（仍是用户显式点击，不自动弹）。
      if (!platformStartEnabled('qq')) {
        json(res, 409, { ok: false, error: 'QQ 启动开关已关闭：去「QQ」页打开「启动 QQ」并保存' });
        return;
      }
      const bridge = await startBridge({ dshWebUrl: currentDshUrl() });
      const snowluma = await launchSnowLuma();
      json(res, 200, {
        ok: bridge?.ok !== false,
        message: [bridge?.message, snowluma?.message || snowluma?.error].filter(Boolean).join('；'),
        bridge,
        snowluma,
      });
      return;
    }
    if (action === 'start-bili') {
      if (!platformStartEnabled('bili')) {
        json(res, 409, { ok: false, error: 'B站 启动开关已关闭：去「B站」页打开「启动 B站」并保存' });
        return;
      }
      const running = Boolean(scheduler && schedulerStatus.running);
      const schedulerState = startSchedulerNow();
      json(res, 200, {
        ok: schedulerState.running === true,
        message: running ? 'B站生物钟本来就在跑' : (schedulerState.running ? 'B站生物钟已启动' : `B站生物钟未启动：${schedulerState.lastError ?? '看插件日志'}`),
        scheduler: schedulerState,
      });
      return;
    }
    if (action === 'start-selected' || action === 'start-components') {
      json(res, 200, await runLaunchAction('start', body));
      return;
    }
    if (action === 'stop-selected' || action === 'stop-components') {
      json(res, 200, await runLaunchAction('stop', body));
      return;
    }
    if (action === 'start-all') {
      // 一键启动：按平台启动开关拉起 QQ 桥接 / B站生物钟；QQ 打开时才尝试打开 SnowLuma。
      const starts = platformStartState();
      const status = await bridgeStatus();
      const stale = bridgeStaleReason(status);
      const dshWebUrl = currentDshUrl();
      const bridge = starts.qq
        ? (stale ? await restartBridge({ dshWebUrl }) : await startBridge({ dshWebUrl }))
        : { ok: true, skipped: true, message: 'QQ 启动开关关闭，已跳过桥接' };
      const schedulerState = starts.bili
        ? startSchedulerNow()
        : { ...idleSchedulerStatus('disabled'), message: 'B站 启动开关关闭，已跳过生物钟' };
      const snowluma = starts.qq ? await launchSnowLuma() : { ok: true, skipped: true, message: 'QQ 启动开关关闭，已跳过 SnowLuma' };
      const coreOk = (!starts.qq || bridge?.ok !== false) && (!starts.bili || schedulerState.running);
      const message = [
        bridge?.message,
        starts.bili ? (schedulerState.running ? 'B站生物钟在跑' : 'B站生物钟未启动') : '',
        snowluma?.message || snowluma?.error,
        starts.qq || starts.bili ? '启动完成后会弹窗告诉你结果' : 'QQ 和 B站 的启动开关都关着，没有需要启动的平台',
      ].filter(Boolean).join('；');
      json(res, 200, {
        ok: coreOk,
        pending: starts.qq || starts.bili,
        message,
        bridge,
        scheduler: schedulerState,
        snowluma,
        platformStart: starts,
      });
      if (starts.qq || starts.bili) void watchStartupCompletion(starts);
      return;
    }
    if (action === 'start-snowluma') {
      json(res, 200, await launchSnowLuma());
      return;
    }
    if (action === 'detect-snowluma') {
      // 可选 path：用户点「浏览…」选了解压目录/app 目录/launcher.bat 时，**只验证这个路径**——
      // 用户明确选了一个，就不能悄悄回退去猜别的目录（否则会"检测成功"但保存的是另一份安装）。
      const picked = String(body.path ?? '').trim();
      const direct = picked ? normalizeSnowLumaInstall(picked) : null;
      const found = picked
        ? (direct ? { ok: true, ...direct, tried: [{ path: picked, ok: true }] } : { ok: false, tried: [{ path: picked, ok: false }] })
        : findSnowLumaInstall();
      if (!found.ok) {
        // 失败必须有结构化报告：code + 人读的 error + 下一步 hint + 试过的路径（AGENTS 1.7）。
        const report = snowLumaMissingReport({ picked, tried: found.tried.map((x) => x.path).slice(0, 12) });
        json(res, 200, { ok: false, code: report.code, title: report.title, error: report.error, hint: report.hint, tried: report.tried });
        return;
      }
      saveQqConfig({ snowluma: { launcherPath: found.root, allowLaunch: true } });
      json(res, 200, { ok: true, found: true, path: found.root, launcher: found.launcher, message: `已找到 SnowLuma：${found.root}` });
      return;
    }
    if (action === 'stop') { json(res, 200, await stopBridge()); return; }
    if (action === 'restart') {
      if (!platformStartEnabled('qq')) {
        json(res, 409, { ok: false, error: 'QQ 启动开关已关闭：先在「QQ」页打开「启动 QQ」并保存' });
        return;
      }
      json(res, 200, await restartBridge({ dshWebUrl: currentDshUrl() }));
      return;
    }
    if (action === 'greeting-test') {
      const result = await callBridge('/api/greeting/test', { method: 'POST', body: {} });
      json(res, result.status || 200, result.data ?? { ok: result.ok, error: result.error });
      return;
    }
    // 目的机制：状态 / 只读预览 / 立刻试一次（真发，设置页会先 confirm）。
    if (action === 'purpose-status') {
      const result = await callBridge('/api/purpose/status', { timeoutMs: 8000 });
      json(res, result.status || 200, result.data ?? { ok: result.ok, error: result.error });
      return;
    }
    if (action === 'purpose-preview') {
      const result = await callBridge('/api/purpose/preview', { method: 'POST', body: {}, timeoutMs: 20000 });
      json(res, result.status || 200, result.data ?? { ok: result.ok, error: result.error });
      return;
    }
    if (action === 'purpose-run') {
      const result = await callBridge('/api/purpose/run', { method: 'POST', body: { force: true }, timeoutMs: 25000 });
      json(res, result.status || 200, result.data ?? { ok: result.ok, error: result.error });
      return;
    }
    if (action === 'refresh-bili') { json(res, 200, await refreshBiliToQq({ callBridge })); return; }
    json(res, 400, { ok: false, error: '未知 action' });
  }

  // ── B站动作：依赖体检 / cookie / 待审 / 通知测试 ────────────────────────
  function runBili(args, timeoutMs = 120_000) {
    return new Promise((resolve) => {
      execFile(findNodeExe(), [BILI_MJS, ...args], {
        cwd: BILI_TOOLS_DIR,
        timeout: timeoutMs,
        windowsHide: true,
        maxBuffer: 8 * 1024 * 1024,
      }, (error, stdout, stderr) => resolve({
        ok: !error,
        code: error?.code ?? 0,
        out: String(stdout ?? '').slice(-20_000),
        err: String(stderr ?? '').slice(-4000),
      }));
    });
  }

  // ── QQ 鱼群保护（设置页「最近触发」）────────────────────────────────────
  // 桥接把每次新触发写进 social-v2.json 的 fishGuardLog（每群最多 30 条）；
  // 设置页只读这个文件，不再靠翻活动日志。见 PITFALLS #30 / #31。
  function handleQqFishGuard(res) {
    try {
      const file = path.join(QQ_STATE_DIR(), 'social-v2.json');
      const data = readJson(file, {}) ?? {};
      const summary = summarizeQqFishGuard(data, { now: Date.now() });
      json(res, 200, {
        ok: true,
        file,
        now: new Date().toISOString(),
        ...summary,
        config: readQqConfig().config?.fishGuard ?? {},
      });
    } catch (error) {
      json(res, 500, { ok: false, error: String(error?.message ?? error) });
    }
  }

  // ── 观看历史（设置页「观看历史」）───────────────────────────────────────
  // 数据来自当前角色 bili/watch-history.jsonl；旧数据从 bili-memory.json 补。
  function handleWatchHistory(res, url) {
    try {
      const current = readCurrentCharacter();
      const data = readWatchHistory({
        limit: Number(url.searchParams.get('limit')) || 200,
        q: url.searchParams.get('q') ?? '',
        days: Number(url.searchParams.get('days')) || 0,
      });
      // 2026-10-23 用户要求：每条看过之后她做了什么（评论怎么发的/收藏/动态）。
      const enriched = enrichWatchHistory(data.items);
      json(res, 200, {
        ok: true,
        character: current ? { id: current.id, name: current.name, epoch: current.epoch } : null,
        ...data,
        items: enriched.items,
        actions: enriched.actions,
      });
    } catch (error) {
      json(res, 500, { ok: false, error: String(error?.message ?? error) });
    }
  }

  // ── 偏好关键词扫描（设置页「口味权重 / 一键抓取」）──────────────────────
  // 只读：从当前账号的观看历史 / 收藏夹 + 本地记录里抽候选词，不写配置、不外发。
  async function handlePreferenceScan(res, url) {
    const raw = String(url.searchParams.get('sources') ?? '').trim();
    const sources = raw
      ? raw.split(/[,，]/).map((item) => item.trim()).filter(Boolean)
      : undefined;
    const target = ['fish', 'owner', 'both'].includes(String(url.searchParams.get('target') ?? ''))
      ? String(url.searchParams.get('target'))
      : 'fish';
    const limit = Math.max(4, Math.min(60, Number(url.searchParams.get('limit')) || 24));
    let timer = null;
    try {
      const result = await Promise.race([
        scanPreferences({ sources, limit, target }),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('扫描超时（20 秒）：网络太慢，可先在命令行跑 prefs scan')), 20_000);
          timer.unref?.();
        }),
      ]);
      json(res, 200, result);
    } catch (error) {
      json(res, 500, { ok: false, error: String(error?.message ?? error) });
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  // ── 日志 ────────────────────────────────────────────────────────────────
  function handleLogs(res, url) {
    const lines = Math.max(10, Math.min(500, Number(url.searchParams.get('lines')) || 120));
    const plugin = readTextTail(PLUGIN_LOG).split('\n').slice(-lines).join('\n');
    const bridge = bridgeLogTail(lines);
    json(res, 200, { ok: true, plugin, bridge, paths: { pluginLog: PLUGIN_LOG, bridgeLog: path.join(QQ_STATE_DIR(), 'bridge.log') } });
  }

  // 主人特权操作审计：只读桥接写好的 state/owner-audit.jsonl；agent 永远拿不到。
  async function handleOwnerAudit(req, res, url) {
    if (req.method === 'GET') {
      const limit = Math.max(1, Math.min(200, Number(url.searchParams.get('limit')) || 50));
      const result = await callBridge(`/api/owner-audit?limit=${limit}`, { timeoutMs: 8000 });
      json(res, result.status || 200, result.data ?? { ok: false, error: result.error || '桥接不可用' });
      return;
    }
    if (req.method === 'POST') {
      let body = {};
      try { body = JSON.parse((await readBody(req)) || '{}'); } catch { json(res, 400, { ok: false, error: '请求体不是合法 JSON' }); return; }
      // 只支持「打开所在文件夹」；路径固定，不接受任何用户输入。
      if (body.action !== 'open') { json(res, 400, { ok: false, error: '未知 action' }); return; }
      if (process.platform !== 'win32') { json(res, 200, { ok: false, error: '只有 Windows 支持打开文件夹' }); return; }
      const dir = path.join(QQBOT_ROOT, 'state');
      try {
        spawn('explorer.exe', [dir], { detached: true, stdio: 'ignore', windowsHide: false }).unref();
        json(res, 200, { ok: true, path: dir });
      } catch (error) {
        json(res, 500, { ok: false, error: String(error?.message ?? error) });
      }
      return;
    }
    json(res, 405, { ok: false, error: 'method not allowed' });
  }

  // ── 平台 ────────────────────────────────────────────────────────────────
  async function handlePlatforms(req, res) {
    json(res, 200, { ok: true, platforms: await platforms.statusAll(), capabilities: ['identity', 'memory.read', 'memory.write', 'prompt.block', 'actions'] });
  }

  // ── 组件更新 ────────────────────────────────────────────────────────────
  // GET  : 最近一次检查结果 + 待更新项 + 是否该弹窗
  // POST : { action:'check' | 'apply' | 'dismiss' | 'reset', ids?: string[] }
  async function handleUpdates(req, res) {
    if (req.method === 'GET') { json(res, 200, updates.status()); return; }
    let body = {};
    try { body = JSON.parse((await readBody(req)) || '{}'); } catch { json(res, 400, { ok: false, error: '请求体不是合法 JSON' }); return; }
    const action = String(body.action ?? '');
    const ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
    if (action === 'check') { json(res, 200, await updates.check({ fetch: true })); return; }
    if (action === 'apply') { json(res, 200, await updates.apply(ids)); return; }
    if (action === 'set-token' || action === 'clear-token') {
      try {
        const current = readUnified().config ?? {};
        const next = { ...current, updates: { ...(current.updates ?? {}) } };
        if (action === 'clear-token') delete next.updates.githubToken;
        else next.updates.githubToken = String(body.token ?? '').trim();
        saveUnified(next);
        json(res, 200, { ok: true, configured: action === 'set-token' && Boolean(next.updates.githubToken) });
      } catch (error) {
        json(res, 500, {
          ok: false, code: 'token.save-failed',
          error: `保存 token 失败：${String(error?.message ?? error).slice(0, 160)}`,
          hint: '检查 config.json 是否可写；也可以稍后重试',
        });
      }
      return;
    }
    if (action === 'rollback') {
      const target = String(body.id ?? ids[0] ?? '').trim();
      json(res, 200, await updates.rollback(target));
      return;
    }
    if (action === 'dismiss') { json(res, 200, updates.dismiss(ids)); return; }
    if (action === 'reset') { json(res, 200, updates.resetDismissed()); return; }
    json(res, 400, { ok: false, error: '未知 action' });
  }

  // ── 每日 token 额度 ─────────────────────────────────────────────────────
  // GET  : 额度 + 今日三类用量 + 比例 + 当天唯一的 80% 提醒（取走即落盘）
  // POST : { limits } 整体保存 / { add:{scope,unit,amount} } 快捷加额度 / { reset:true } 清空
  async function handleTokenBudget(req, res, url) {
    if (req.method === 'GET') {
      const takeAlertFlag = url?.searchParams?.get('alert') !== '0';
      json(res, 200, await tokenBudget.status({ takeAlertFlag }));
      return;
    }
    if (req.method !== 'POST') { json(res, 405, { ok: false, error: '只支持 GET / POST' }); return; }
    let body;
    try {
      body = JSON.parse((await readBody(req)) || '{}');
    } catch {
      json(res, 400, { ok: false, error: '请求体不是合法 JSON' });
      return;
    }
    try {
      if (body?.reset === true) {
        backupFile(tokenBudget.budgetFile, 'token-budget-before-reset');
        tokenBudget.resetLimits();
      } else if (body?.add && typeof body.add === 'object') {
        backupFile(tokenBudget.budgetFile, 'token-budget-before-add');
        tokenBudget.addLimit(body.add.scope, body.add.unit, body.add.amount);
      } else if (body?.limits !== undefined) {
        backupFile(tokenBudget.budgetFile, 'token-budget-before-save');
        tokenBudget.saveLimits(body.limits);
      } else {
        throw new Error('缺少 limits，或 add / reset');
      }
      json(res, 200, await tokenBudget.status({ takeAlertFlag: false }));
    } catch (error) {
      json(res, 400, { ok: false, error: `保存额度失败：${String(error?.message ?? error)}` });
    }
  }

  // ── 模块管理（/modules）──────────────────────────────────────────────────
  // GET  /modules                 全部模块 + 工具快照（设置页「模块」栏的数据源）
  // GET  /modules/tools           工具快照（qq-tool-restrict 读的是它的落盘版）
  // GET  /modules/<id>/status     单个模块（含 blockers / 日志尾部）
  // POST /modules/<id>/toggle     { enabled:true|false } —— 真启动/真停用
  // GET  /modules/<id>/config     脱敏配置 + 表单描述
  // POST /modules/<id>/config     保存（secret 字段收到 ******** 表示保持原值）
  // POST /modules/<id>/reload     改了模块代码之后重载
  // 其余 /modules/<id>/**        交给模块自己注册的路由
  // DSH 注册修复：只由设置页按钮显式触发，**不在启动时自动跑**（改 profile 属外部副作用）。
  async function handleDshRepair(req, res) {
    if (req.method !== 'POST') {
      json(res, 405, { ok: false, code: 'DSH_REPAIR_METHOD', error: '只支持 POST', hint: '从设置页点「修复 DSH 注册」' });
      return;
    }
    let body = {};
    try { body = JSON.parse((await readBody(req)) || '{}'); } catch {
      json(res, 400, { ok: false, code: 'DSH_REPAIR_BODY', error: '请求体不是合法 JSON' });
      return;
    }
    const profile = String(body.profile ?? '').trim();
    if (profile && (profile === '.' || profile === '..' || /[\\/\x00-\x1f<>:"|?*]/.test(profile) || /[. ]$/.test(profile))) {
      json(res, 400, { ok: false, code: 'DSH_REPAIR_PROFILE', error: 'profile 名非法', hint: '只填 profile 目录名（如 desktop），不要填路径' });
      return;
    }
    const repoRoot = path.dirname(rootPkg);
    const script = path.join(repoRoot, 'scripts', 'setup-dsh.mjs');
    if (!fs.existsSync(script)) {
      json(res, 400, {
        ok: false,
        code: 'DSH_REPAIR_SCRIPT_MISSING',
        error: `找不到修复脚本：${script}`,
        hint: '这是 zip 安装缺失 scripts/ 的情况：重新解压完整安装包，或手动在仓库根目录运行 node scripts/setup-dsh.mjs',
      });
      return;
    }
    const args = [script, ...(profile ? [profile] : [])];
    // Electron 宿主里 process.execPath 是 DSH 自己，带这个环境变量才按 node 跑。
    const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1', PYTHONIOENCODING: 'utf-8' };
    const run = (cmd) => new Promise((resolve) => {
      execFile(cmd, args, {
        cwd: repoRoot, timeout: 180_000, windowsHide: true, maxBuffer: 4 * 1024 * 1024, env,
      }, (error, stdout, stderr) => resolve({ error, stdout: String(stdout ?? ''), stderr: String(stderr ?? '') }));
    });
    let result = await run(process.execPath);
    if (result.error && (result.error.code === 'ENOENT' || result.error.code === 'EACCES')) {
      result = await run('node');
    }
    const output = `${result.stdout}\n${result.stderr}`.trim();
    if (result.error) {
      json(res, 500, {
        ok: false,
        code: 'DSH_REPAIR_FAILED',
        error: String(result.stderr || result.error.message || result.error).slice(0, 1200),
        hint: '在宿主机终端手动运行 node scripts\\setup-dsh.mjs <profile> 查看完整输出；按提示完全重启 DSH',
        output: output.slice(-4000),
      });
      return;
    }
    json(res, 200, {
      ok: true,
      profile: profile || '(auto)',
      requiresRestart: true,
      hint: '已写回 profile。请**完全退出并重开 DSH**（不是刷新页面），然后到控制台重置旧的 QQ 会话。',
      output: output.slice(-4000),
    });
  }

  // 账单：token-usage-daily.json 只存「今天」，所以每次读的时候把跨天的前一天快照进 billing-days.json。
  const BILLING_DAYS_FILE = path.join(STATE_DIR, 'billing-days.json');
  const BILLING_DAYS_KEEP = 60;
  function billingDayTotal(rec) {
    const cats = ['qq', 'bili', 'other'];
    let cost = 0;
    let tokens = 0;
    for (const c of cats) {
      cost += Number(rec?.[c]?.cost) || 0;
      tokens += Number(rec?.[c]?.tokens) || 0;
    }
    return { cost, tokens };
  }
  function readBillingDays() {
    const doc = readJson(BILLING_DAYS_FILE, { days: [] });
    return Array.isArray(doc?.days) ? doc.days : [];
  }
  async function handleBilling(req, res) {
    const today = readJson(path.join(STATE_DIR, 'token-usage-daily.json'), null);
    let days = readBillingDays();
    if (today && today.day) {
      const rest = days.filter((d) => d.day !== today.day);
      const merged = [...rest, {
        day: today.day,
        at: today.at ?? '',
        categories: { qq: today.qq ?? {}, bili: today.bili ?? {}, other: today.other ?? {} },
        ...billingDayTotal(today),
      }].sort((a, b) => String(a.day).localeCompare(String(b.day))).slice(-BILLING_DAYS_KEEP);
      if (JSON.stringify(merged) !== JSON.stringify(days)) {
        days = merged;
        try {
          writeJsonAtomic(BILLING_DAYS_FILE, { version: 1, days });
        } catch (error) {
          pluginLog(`[billing] 写入 ${BILLING_DAYS_FILE} 失败：${error?.message ?? error}`);
        }
      }
    }
    const budget = readJson(path.join(STATE_DIR, 'token-budget.json'), null);
    const week = days.slice(-7);
    json(res, 200, {
      ok: true,
      today: today ? { day: today.day, at: today.at ?? '', categories: { qq: today.qq ?? {}, bili: today.bili ?? {}, other: today.other ?? {} }, ...billingDayTotal(today) } : null,
      days,
      week: {
        days: week.length,
        cost: Number(week.reduce((s, d) => s + (Number(d.cost) || 0), 0).toFixed(4)),
        tokens: week.reduce((s, d) => s + (Number(d.tokens) || 0), 0),
      },
      budget: budget ?? null,
      note: '按天累计；token-usage-daily.json 只保留当天，跨天后自动归档到 billing-days.json（最多 60 天）。',
    });
  }

  async function handleModules(req, res, url) {
    const base = `${API_PREFIX}/modules`;
    const suffix = url.pathname.slice(base.length);
    const fail = (status, code, error, hint) => json(res, status, { ok: false, code, error, hint });
    const readJson = async () => {
      try {
        return JSON.parse((await readBody(req)) || '{}');
      } catch {
        throw Object.assign(new Error('请求体不是合法 JSON'), { code: 'body.invalid', hint: '外层用 {} 包住字段' });
      }
    };
    if (suffix === '' || suffix === '/') { json(res, 200, moduleHost.describe()); return; }
    if (suffix === '/tools') { json(res, 200, { ok: true, ...moduleHost.toolsSnapshot() }); return; }
    // 模块目录：给设置页显示 + 「打开目录」，方便用户自己丢一个模块进去。
    if (suffix === '/_dirs') {
      const dirs = {
        builtin: path.join(PLUGIN_ROOT, 'modules', 'builtin'),
        user: path.join(STATE_DIR, 'modules.user'),
        env: String(process.env.SURFCORE_MODULES_DIR ?? '').split(';').map((x) => x.trim()).filter(Boolean),
      };
      const exists = (dir) => { try { return fs.statSync(dir).isDirectory(); } catch { return false; } };
      json(res, 200, {
        ok: true,
        builtin: { dir: dirs.builtin, exists: exists(dirs.builtin) },
        user: { dir: dirs.user, exists: exists(dirs.user) },
        env: dirs.env.map((dir) => ({ dir, exists: exists(dir) })),
        hint: '把自己的模块放成 <目录>/<id>/manifest.json + index.js，然后点「刷新」；不需要重启 DSH。',
      });
      return;
    }
    if (suffix === '/_open-dir') {
      if (req.method !== 'POST') { fail(405, 'method', '_open-dir 只接受 POST', '用 POST 带 {"which":"user"}'); return; }
      let which = 'user';
      try { which = String((await readJson())?.which ?? 'user'); } catch { which = 'user'; }
      if (!['user', 'builtin'].includes(which)) { fail(400, 'module.bad-dir', `只能打开 user / builtin，收到：${which}`, ''); return; }
      const target = which === 'user' ? path.join(STATE_DIR, 'modules.user') : path.join(PLUGIN_ROOT, 'modules', 'builtin');
      if (process.platform !== 'win32') {
        json(res, 200, { ok: false, code: 'unsupported', error: '当前系统不支持自动打开目录', hint: `手动打开：${maskPath(target)}` });
        return;
      }
      try {
        fs.mkdirSync(target, { recursive: true });
        spawn('explorer.exe', [target], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
        json(res, 200, { ok: true, dir: maskPath(target) });
      } catch (error) {
        json(res, 500, { ok: false, code: 'module.open-dir-failed', error: `打开目录失败：${String(error?.message ?? error).slice(0, 120)}`, hint: `手动打开：${maskPath(target)}` });
      }
      return;
    }
    if (suffix === '/_tool') {
      if (req.method !== 'POST') { fail(405, 'method', '_tool 只接受 POST', '用 POST 带 {"name":"工具名","args":{}}'); return; }
      try {
        const body = await readJson();
        const result = await moduleHost.callTool(body?.name, body?.args && typeof body.args === 'object' ? body.args : {});
        json(res, 200, result);
      } catch (error) {
        json(res, 400, { ok: false, code: error?.code ?? 'module.tool-failed', error: String(error?.message ?? error), hint: error?.hint ?? '看「设置 → 模块」里该模块的日志' });
      }
      return;
    }
    // 安装 / 卸载 / 重扫描：让「装一个模块」不用碰文件管理器。
    if (suffix === '/_install-dir') {
      if (req.method !== 'POST') { fail(405, 'method', '_install-dir 只接受 POST', '用 POST 带 {"path":"D:\\\\modules\\\\my-module","overwrite":false}'); return; }
      try {
        const body = await readJson();
        const result = await moduleHost.installFromDir(body?.path, { id: body?.id, overwrite: body?.overwrite === true });
        json(res, 200, result);
      } catch (error) {
        json(res, 400, { ok: false, code: error?.code ?? 'module.install', error: String(error?.message ?? error), hint: error?.hint ?? '看 docs/guides/MODULES.md §安装' });
      }
      return;
    }
    if (suffix === '/_uninstall') {
      if (req.method !== 'POST') { fail(405, 'method', '_uninstall 只接受 POST', '用 POST 带 {"id":"模块 id"}'); return; }
      try {
        const body = await readJson();
        const result = await moduleHost.uninstall(String(body?.id ?? ''), { deleteFiles: body?.deleteFiles !== false });
        json(res, 200, result);
      } catch (error) {
        json(res, 400, { ok: false, code: error?.code ?? 'module.uninstall', error: String(error?.message ?? error), hint: error?.hint ?? '' });
      }
      return;
    }
    if (suffix === '/_rescan') {
      json(res, 200, moduleHost.rescan());
      return;
    }
    const match = /^\/([a-z][a-z0-9_-]{1,31})(\/.*)?$/.exec(suffix);
    if (!match) { fail(404, 'module.bad-path', `模块路径不合法：${url.pathname}`, '格式：/modules/<id>/<动作>'); return; }
    const id = match[1];
    const rest = match[2] || '/';
    if (!moduleHost.manifestOf(id)) {
      fail(404, 'module.missing', `没有这个模块：${id}`, '设置页 → 模块里看 id（目录名，不是显示名）');
      return;
    }
    const one = () => moduleHost.describe().modules.find((item) => item.id === id) ?? null;
    if (rest === '/' || rest === '/status') {
      const item = one();
      if (!item) { fail(404, 'module.missing', `没有这个模块：${id}`, '刷新页面后重试'); return; }
      json(res, 200, { ok: true, ...item });
      return;
    }
    if (rest === '/toggle') {
      if (req.method !== 'POST') { fail(405, 'method', 'toggle 只接受 POST', '用 POST 带 {"enabled":true|false}'); return; }
      try {
        const body = await readJson();
        const enabled = body?.enabled !== false;
        await moduleHost.setEnabled(id, enabled);
        const wroteConfig = persistModuleEnabled(id, enabled);
        json(res, 200, { ok: true, id, enabled: moduleHost.isEnabled(id), running: moduleHost.isRunning(id), wroteConfig, module: one() });
      } catch (error) {
        json(res, 400, { ok: false, code: error?.code ?? 'module.toggle-failed', error: String(error?.message ?? error), hint: error?.hint ?? '看该模块日志' });
      }
      return;
    }
    if (rest === '/config') {
      if (req.method === 'GET') {
        json(res, 200, { ok: true, id, config: moduleHost.configMasked(id), schema: one()?.schema ?? null });
        return;
      }
      if (req.method !== 'POST') { fail(405, 'method', 'config 只接受 GET / POST', 'GET 看配置，POST 保存'); return; }
      try {
        const body = await readJson();
        moduleHost.setConfig(id, body?.config ?? body ?? {});
        json(res, 200, { ok: true, id, config: moduleHost.configMasked(id), schema: one()?.schema ?? null });
      } catch (error) {
        json(res, 400, { ok: false, code: error?.code ?? 'module.config-invalid', error: String(error?.message ?? error), hint: error?.hint ?? '按 schema 提示改' });
      }
      return;
    }
    if (rest === '/reload') {
      if (req.method !== 'POST') { fail(405, 'method', 'reload 只接受 POST', '用 POST 触发重载'); return; }
      try {
        await moduleHost.reload(id);
        json(res, 200, { ok: true, id, running: moduleHost.isRunning(id), logs: one()?.logs ?? [] });
      } catch (error) {
        json(res, 400, { ok: false, code: error?.code ?? 'module.reload-failed', error: String(error?.message ?? error), hint: error?.hint ?? '看该模块日志' });
      }
      return;
    }
    // 剩下的是模块自己注册的路由（契约：/modules/<id>/... 与模块内 route('GET','/health') 对应）
    await moduleHost.handleRoute(req, res, `${id}${rest}`, { json });
  }

  // ── 功能门禁：模块停用后对应的 API 前缀直接 409 ─────────────────────────
  // 只挡「整块功能」的入口，核心的 /config /overview 等不受影响（核心永远在）。
  const FEATURE_MODULES = Object.freeze([
    { prefix: '/voice', module: 'voice', label: '语音' },
    { prefix: '/bili', module: 'bili', label: 'B站' },
    { prefix: '/pet', module: 'pet', label: '陪伴' },
    { prefix: '/memory', module: 'memory', label: '记忆' },
    ]);
  function featureGate(pathname) {
    const relative = pathname.slice(API_PREFIX.length);
    for (const item of FEATURE_MODULES) {
      const hit = item.prefix.endsWith('/') ? relative.startsWith(item.prefix) : (relative === item.prefix || relative.startsWith(`${item.prefix}/`));
      if (!hit) continue;
      if (!moduleHost.manifestOf(item.module)) return null; // 没装这个模块 → 老行为，交给原 handler
      if (moduleHost.isEnabled(item.module)) return null;
      return {
        ok: false,
        code: 'module.disabled',
        error: `${item.label}模块已停用（${item.module}）`,
        hint: `设置页 → 模块 → 打开「${item.label}」，或者在 config.json 的 modules.enabled.${item.module} 设为 true`,
      };
    }
    return null;
  }

  // ── 路由：API 前缀 ──────────────────────────────────────────────────────
  route('prefix', API_PREFIX, async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const pathname = url.pathname;
    // 模块停用后整块功能关掉（409 + 下一步该点哪），核心路径不经过这里。
    const gate = featureGate(pathname);
    if (gate) { json(res, 409, gate); return; }
    // 模块可以接管原路径（/api/memory、/api/voice…）：停用模块后这些接口就不存在了。
    const moduleRoute = moduleHost.matchTopRoute(req.method, pathname);
    if (moduleRoute) { await moduleRoute.handler(req, res, url); return; }
    if (pathname === `${API_PREFIX}/dsh/repair`) { await handleDshRepair(req, res); return; }
    if (pathname === `${API_PREFIX}/billing`) { await handleBilling(req, res); return; }
    if (pathname === `${API_PREFIX}/modules` || pathname.startsWith(`${API_PREFIX}/modules/`)) { await handleModules(req, res, url); return; }
    if (pathname === `${API_PREFIX}/overview`) { json(res, 200, await overview()); return; }
    if (pathname === `${API_PREFIX}/config`) { await handleConfig(req, res); return; }
    if (pathname === `${API_PREFIX}/characters`) { await handleCharacters(req, res, url); return; }
    if (pathname === `${API_PREFIX}/persona`) { await handlePersona(req, res); return; }
    if (pathname === `${API_PREFIX}/watch-history`) { handleWatchHistory(res, url); return; }
    if (pathname === `${API_PREFIX}/preferences/scan`) {
      if (req.method !== 'GET') { json(res, 405, { ok: false, error: '只支持 GET' }); return; }
      await handlePreferenceScan(res, url);
      return;
    }
    if (pathname === `${API_PREFIX}/fish-guard/qq`) { handleQqFishGuard(res); return; }
    if (pathname === `${API_PREFIX}/memory-card/full`) { await handleMemoryCardFull(req, res, url); return; }
    if (pathname === `${API_PREFIX}/memory-card`) { await handleMemoryCard(req, res); return; }
    if (pathname === `${API_PREFIX}/memory-impressions`) { await handleImpressions(req, res); return; }
    if (pathname === `${API_PREFIX}/services`) { await handleServices(req, res); return; }
    if (pathname === `${API_PREFIX}/wake`) { await handleWakeSettings(req, res, url); return; }
    if (pathname === `${API_PREFIX}/group-policy`) { await handleGroupPolicy(req, res); return; }
    if (pathname === `${API_PREFIX}/align`) { await handleAlign(req, res); return; }
    if (pathname === `${API_PREFIX}/mode`) { await handleMode(req, res); return; }
    if (pathname === `${API_PREFIX}/extensions`) { await handleExtensions(req, res); return; }
    if (pathname === `${API_PREFIX}/platforms`) { await handlePlatforms(req, res); return; }
    if (pathname === `${API_PREFIX}/compat/scan`) {
      try {
        let version = '';
        try { version = String(JSON.parse(fs.readFileSync(path.join(QQBOT_ROOT, 'package.json'), 'utf8')).version ?? ''); } catch {}
        const report = scanPluginCompatibility({ surfcoreVersion: version });
        // 体检结果进闸门事件中心：只记 blocker/high，unknown/info 留在体检报告里，避免噪音。
        for (const issue of report.issues ?? []) {
          if (issue.severity !== 'blocker' && issue.severity !== 'high') continue;
          gateEvents.record({
            gate: 'plugin-compat',
            kind: 'compat',
            event: issue.code,
            action: 'blocked',
            subject: { bundle: issue.evidence?.bundle ?? '', profile: report.profile?.name ?? '' },
            reason: { code: issue.code, message: issue.title },
            impact: issue.impact,
            recommendation: issue.recommendation,
            confidence: issue.confidence,
            dedupeKey: `compat:${issue.code}:${issue.evidence?.bundle ?? ''}`,
            evidence: issue.evidence ?? {},
          });
        }
        json(res, 200, report);
      } catch (error) {
        json(res, 500, {
          ok: false,
          code: 'COMPAT_SCAN_FAILED',
          error: `插件体检失败：${String(error?.message ?? error)}`,
          hint: '先确认 DSH_HOME/profiles 可读；如果刚升级过 DSH，重启 DSH 后再试。',
        });
      }
      return;
    }
    if (pathname === `${API_PREFIX}/gate-events`) {
      if (req.method === 'GET') {
        const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit')) || 50));
        const level = String(url.searchParams.get('level') ?? '').trim();
        const includeAcked = url.searchParams.get('includeAcked') !== '0';
        json(res, 200, { ok: true, ...gateEvents.list({ limit, level, includeAcked }), gateEvents: true });
        return;
      }
      if (req.method === 'POST') {
        const body = JSON.parse(await readBody(req) || '{}');
        const acked = gateEvents.ack(Array.isArray(body.ids) ? body.ids : [], body.action === 'ack-all' || body.all === true);
        json(res, 200, { ok: true, ...acked, ...gateEvents.list({ limit: 50, includeAcked: false }) });
        return;
      }
      json(res, 405, { ok: false, code: 'GATE_EVENTS_METHOD', error: '只支持 GET / POST', hint: '刷新页面后重试' });
      return;
    }
    if (pathname === `${API_PREFIX}/diagnostics`) { await handleDiagnostics(req, res); return; }
    if (pathname === `${API_PREFIX}/bridge`) { await handleBridge(req, res); return; }
    if (pathname.startsWith(`${API_PREFIX}/purpose`)) { await handlePurpose(req, res, url); return; }

    if (pathname === `${API_PREFIX}/token-budget`) { await handleTokenBudget(req, res, url); return; }
    if (pathname === `${API_PREFIX}/updates`) { await handleUpdates(req, res); return; }
    if (pathname === `${API_PREFIX}/logs`) { handleLogs(res, url); return; }
    if (pathname === `${API_PREFIX}/owner-audit`) { await handleOwnerAudit(req, res, url); return; }
    if (pathname === `${API_PREFIX}/browse`) { await handleBrowse(req, res, url); return; }
    if (pathname === `${API_PREFIX}/privacy/explain`) {
      const body = req.method === 'POST' ? JSON.parse(await readBody(req) || '{}') : { text: url.searchParams.get('text') ?? '' };
      json(res, 200, { ok: true, ...explainText(String(body.text ?? '')) });
      return;
    }
    json(res, 404, { ok: false, error: `未知接口：${pathname}` });
  });

  // 扩展自定义路由：/dsh-surfcore/ext/<id>/<path>
  route('prefix', EXT_PREFIX, async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const rest = url.pathname.slice(EXT_PREFIX.length + 1);
    const [id, ...parts] = rest.split('/');
    if (!id) { json(res, 404, { ok: false, error: '缺少扩展 id' }); return; }
    const routePath = `/${parts.join('/')}`;
    const record = extensionHost.routeFor(id, req.method, routePath);
    if (!record) { json(res, 404, { ok: false, error: `扩展 ${id} 没有注册 ${req.method} ${routePath}` }); return; }
    await record.handler(req, res, { url, extensionId: id });
  });

  // 桌宠专用本地接口：独立前缀 + 自己的回环/令牌校验。
  // 不能塞进 /dsh-surfcore/api：那里有 DSH 的 connection.requestRejection（桌宠进程没有会话 Cookie，会 401）。
  disposers.push(ctx.webServer.register({
    kind: 'prefix',
    path: petApi.prefix,
    handler: async (req, res) => {
      try {
        const url = new URL(req.url, 'http://127.0.0.1');
        await petApi.handle(req, res, url);
      } catch (error) {
        pluginLog('[pet-api] 请求失败：', String(error?.message ?? error));
        try { json(res, 500, { ok: false, error: String(error?.message ?? error) }); } catch {}
      }
    },
  }));

  route('exact', '/dsh-surfcore/health', async (req, res) => {
    json(res, 200, { ok: true, name, version: VERSION, privacyPolicyVersion: PRIVACY_POLICY_VERSION });
  });

  // 桌宠发现文件（端口漂移 / 令牌轮换都由它兜底）：启动写一次，之后每 2 分钟对一次。
  try { petApi.writeHostFile(true); } catch (error) { pluginLog('[pet-api] 启动写 host.json 失败：', String(error?.message ?? error)); }
  const petHostTimer = setInterval(() => { try { petApi.writeHostFile(false); } catch {} }, 120_000);
  petHostTimer.unref?.();
  // 目的机制（桌宠载体）：carrier=pet 时由这里每 60 秒 tick；carrier=qq 时它自己会退出。
  try { petPurpose.start(); } catch (error) { pluginLog('[pet-purpose] 启动失败：', String(error?.message ?? error)); }

  // 启动后异步做的事（不阻塞插件激活）
  void activateExtensions();
  void maybeAutoStartBridge();
  // 组件更新检查（2026-10-26）：DSH 起来后延迟 20 秒查一次，之后每 6 小时一次。
  // 结果缓存在 updates.json；设置页概览打开时若 showPrompt 就自动弹窗。
  try {
    const updCfg = readUnified().config?.updates ?? {};
    updates.startAutoCheck({
      delayMs: Number(updCfg.startDelayMs ?? 20_000),
      intervalMs: Number(updCfg.intervalMs ?? 6 * 60 * 60 * 1000),
      enabled: updCfg.enabled !== false && updCfg.checkOnStart !== false,
    });
  } catch (error) {
    pluginLog('[updates] 启动检查失败：', String(error?.message ?? error));
  }
  // 端口漂移自愈：每 2 分钟检查一次（内部会判断 autoStart 是否开启、是否有并发）。
  bridgeRepairTimer = setInterval(() => { void maybeAutoStartBridge(); }, 120_000);
  bridgeRepairTimer.unref?.();
  startSyncTimer();

  // 模块系统：按拓扑序启动（依赖在前）。单个模块失败不拖垮插件——错误进该模块日志，
  // 设置页能看到 lastError；其余模块照常工作。
  void moduleHost.startAll().catch((error) => pluginLog('[modules] 启动失败：', String(error?.message ?? error)));

  // 保存设置后如果开启了“随插件自动启动”，这里也覆盖一次。
  ctx.effect(() => () => {
    try { scheduler?.stop?.(); } catch {}
    try { updates.dispose(); } catch {}
    try { petPurpose.stop?.(); } catch {}
    if (petHostTimer) clearInterval(petHostTimer);
    try { sessionEventOff?.(); } catch {}
    try { tokenBudget.dispose(); } catch {}
    try { memoryCardTimer?.stop?.(); } catch {}
    try { closeAllQrLogins(); } catch {}
    if (characterTimer) clearInterval(characterTimer);
    if (syncTimer) clearInterval(syncTimer);
    if (bridgeRepairTimer) clearInterval(bridgeRepairTimer);
    void extensionHost.deactivateAll();
    void moduleHost.stopAll();
    for (const dispose of disposers) { try { dispose(); } catch {} }
  });

  // 诊断日志：证明插件真的被装配，且知道它读的是哪一份配置。
  pluginLog(`已激活 v${VERSION}；surfcore=${maskPath(path.dirname(QQ_CONFIG))}；biliTools=${maskPath(BILI_MJS)}；privacy=v${PRIVACY_POLICY_VERSION}`);
  // 语音链路自检：本地音色要 9880（GPT-SoVITS）+ 8765（voxd）两个都在；少了就在日志里说清楚，
  // 免得用户以为"语音功能坏了"（2026-10-27 实测：只起 8765 时发语音全 503）。
  void (async () => {
    try {
      const v = readUnified().config?.socialV2?.voice?.tts ?? {};
      if (!v.enabled) return;
      const voxd = await portOpen(8765, 800);
      const gsv = await portOpen(9880, 800);
      if (!voxd) pluginLog('[语音] 8765（voxd）没监听：发语音会失败，先跑 voice-local\run.bat');
      else if (v.route === 'local' && !gsv) pluginLog(`[语音] 8765 在跑但 9880（GPT-SoVITS）没起：角色 ${v.character ?? '(空)'} 走本地音色会 503，先跑 voice-local\gsv.bat 等约 40 秒（也可切到 Piper/云端）`);
    } catch {}
  })();
}

export default { name, inject, apply };
