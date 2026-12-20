/**
 * 配置读写（阶段 2：从 lib/index.js 抽出，行为不变）
 * 依赖全部由 createConfigService(deps) 注入，便于单测时替换。
 */
import path from 'node:path';
import { redactForUi, restoreMaskedSecrets } from '../store.js';

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/** 只挑出 incoming 相对 base 真正改过的字段（忽略被旧快照带回来的未改动字段）。 */
function diffChangedFields(base, incoming) {
  if (incoming === undefined) return undefined;
  if (!isPlainObject(incoming) || !isPlainObject(base)) {
    return JSON.stringify(base) === JSON.stringify(incoming) ? undefined : incoming;
  }
  const patch = {};
  let changed = false;
  for (const [key, value] of Object.entries(incoming)) {
    if (key === '__proto__' || key === 'prototype' || key === 'constructor') continue;
    const child = diffChangedFields(base[key], value);
    if (child !== undefined) { patch[key] = child; changed = true; }
  }
  return changed ? patch : undefined;
}

/** 合并两份改动补丁：同一字段两边都改时 over（QQ 设置页）为准。 */
function mergeChangedFields(base, over) {
  if (base === undefined) return over;
  if (over === undefined) return base;
  if (!isPlainObject(base) || !isPlainObject(over)) return over;
  const out = { ...base };
  for (const [key, value] of Object.entries(over)) {
    if (key === '__proto__' || key === 'prototype' || key === 'constructor') continue;
    out[key] = isPlainObject(out[key]) && isPlainObject(value) ? mergeChangedFields(out[key], value) : value;
  }
  return out;
}

const DEPS = ["fileStamp","json","readUnified","readAll","readQqConfig","readBiliConfig","QQ_CONFIG","BILI_CONFIG","STATE_DIR","pathSummary","listBackups","readBody","isStale","adminFromSources","projectAdminSave","normalizeAllowlist","saveQqConfig","saveBiliConfig","QQBOT_ROOT","readPackCharacters","validateCharacter","saveUnified","writeAlignmentBriefs","runMemoryCardMaintenance","syncQqToBili","stopBridge","startBridge","restartBridge","platformStartState","schedulerStatus","currentDshUrl","portOpen","startSyncTimer","idleSchedulerStatus","startSchedulerNow","platformStartEnabled","scheduler"];

export function createConfigService(deps = {}) {
  const missing = DEPS.filter((k) => deps[k] === undefined);
  if (missing.length) throw new Error('config 服务缺少依赖：' + missing.join(', '));
  const {
    fileStamp,
    json,
    readUnified,
    readAll,
    readQqConfig,
    readBiliConfig,
    QQ_CONFIG,
    BILI_CONFIG,
    STATE_DIR,
    pathSummary,
    listBackups,
    readBody,
    isStale,
    adminFromSources,
    projectAdminSave,
    normalizeAllowlist,
    saveQqConfig,
    saveBiliConfig,
    QQBOT_ROOT,
    readPackCharacters,
    validateCharacter,
    saveUnified,
    writeAlignmentBriefs,
    runMemoryCardMaintenance,
    syncQqToBili,
    stopBridge,
    startBridge,
    restartBridge,
    platformStartState,
    schedulerStatus,
    currentDshUrl,
    portOpen,
    startSyncTimer,
    idleSchedulerStatus,
    startSchedulerNow,
    platformStartEnabled,
    scheduler,
  } = deps;

  return async function handleConfig(req, res) {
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
  // 角色名校验必须在任何配置落盘前完成，否则无效 unified 会让 QQ/B站 先被部分保存。
  const incomingCharacter = body?.unified?.socialV2?.voice?.tts?.character;
  if (typeof incomingCharacter === 'string' && incomingCharacter.trim()) {
    const packsDir = path.resolve(String(currentQq?.voicePacks?.dir || path.join(QQBOT_ROOT, 'state', 'voice-packs')));
    const { characters } = readPackCharacters(packsDir);
    const verdict = validateCharacter(incomingCharacter, characters);
    if (!verdict.ok) {
      json(res, 400, {
        ok: false,
        code: 'voice.character-invalid',
        error: verdict.reason,
        hint: '从「语音」设置里选择当前语音包提供的角色名，再保存；其他配置没有写入。',
        characters: verdict.characters,
      });
      return;
    }
  }
  if (body.qq && typeof body.qq === 'object' && body.qq.allow && typeof body.qq.allow === 'object') {
    const ownerForAllow = planned.unified?.admin?.qq || readQqConfig().config?.ownerQQ || '';
    const { allow, warnings } = normalizeAllowlist({ allow: body.qq.allow, ownerQQ: ownerForAllow, allowAllWhenEmpty: body.qq.allowAllWhenEmpty === true });
    body.qq.allow = allow;
    for (const w of warnings) result.warnings.push(`白名单：${w.message}`);
  }
  // 独立桌面模式：QQ 配置与合体层配置指向同一个 config.json（SURFCORE_ROOT/config.json）。
  // 不能按两份快照先后回写——后写的旧 unified 快照会把先写的 qq 新值覆盖回去（standalone-audit P0-1）。
  // 这里只取相对当前视图真正改动的字段，合成一份补丁单次落盘；同一字段两边都改时以 qq 为准。
  const unifiedFilePath = path.join(STATE_DIR, 'config.json');
  const sameConfigFile = path.resolve(String(QQ_CONFIG)) === path.resolve(String(unifiedFilePath));
  if (sameConfigFile) {
    const patchQq = body.qq && typeof body.qq === 'object'
      ? diffChangedFields(readQqConfig().config, restoreMaskedSecrets(body.qq, readQqConfig().config))
      : undefined;
    const patchUnified = body.unified && typeof body.unified === 'object'
      ? diffChangedFields(readUnified().config, restoreMaskedSecrets(body.unified, readUnified().config))
      : undefined;
    const merged = mergeChangedFields(patchUnified, patchQq);
    if (merged) {
      const saved = saveUnified(merged);
      result.saved.unified = true;
      result.unified = saved.config;
      result.unifiedBackup = saved.backup;
    }
    if (body.qq && typeof body.qq === 'object') {
      result.saved.qq = true;
      result.qq = redactForUi(readQqConfig().config);
      result.qqBackup = result.unifiedBackup ?? null;
      result.warnings.push('QQ 配置已保存；桥接只在启动时读 config.json，需要「重启桥接」才会生效。');
    }
    if (body.bili && typeof body.bili === 'object') {
      const saved = saveBiliConfig(body.bili);
      result.saved.bili = true;
      result.bili = saved.config;
      result.biliBackup = saved.backup;
      result.warnings.push('B站配置已保存；生物钟每轮重读配置，下一轮即生效。');
    }
  } else {
    if (body.qq && typeof body.qq === 'object') {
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
    if (body.unified && typeof body.unified === 'object') {
      const saved = saveUnified(body.unified);
      result.saved.unified = true;
      result.unified = saved.config;
    }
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
  };
}
