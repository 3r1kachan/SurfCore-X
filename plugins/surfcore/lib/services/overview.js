/**
 * 概览聚合（阶段 2：从 lib/index.js 抽出，行为不变）
 * 依赖全部由 createOverview(deps) 注入，便于单测时替换。
 */
const DEPS = ["readAll","readQqConfig","bridgeStatus","biliToQqStatus","memoryStatus","diagnoseSnowLuma","resolvePersonaFile","readTextFile","parseModeState","getSettings","VERSION","PRIVACY_POLICY_VERSION","memoryCardStatusNow","adminSummary","alignStats","platforms","extensionHost","platformStartState","updates","schedulerStatus","launchStatus","findSnowLumaInstall","mtimeIso","readCurrentCharacter","pathSummary","BACKUP_DIR","fileInfo","PLUGIN_LOG","QQ_CONFIG","BILI_CONFIG","ALIGN_FILE","activeMemoryPaths"];

export function createOverview(deps = {}) {
  const missing = DEPS.filter((k) => deps[k] === undefined);
  if (missing.length) throw new Error('overview 缺少依赖：' + missing.join(', '));
  const {
    readAll,
    readQqConfig,
    bridgeStatus,
    biliToQqStatus,
    memoryStatus,
    diagnoseSnowLuma,
    resolvePersonaFile,
    readTextFile,
    parseModeState,
    getSettings,
    VERSION,
    PRIVACY_POLICY_VERSION,
    memoryCardStatusNow,
    adminSummary,
    alignStats,
    platforms,
    extensionHost,
    platformStartState,
    updates,
    schedulerStatus,
    launchStatus,
    findSnowLumaInstall,
    mtimeIso,
    readCurrentCharacter,
    pathSummary,
    BACKUP_DIR,
    fileInfo,
    PLUGIN_LOG,
    QQ_CONFIG,
    BILI_CONFIG,
    ALIGN_FILE,
    activeMemoryPaths,
  } = deps;

  return async function overview() {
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
    // 这里原本写的是未定义的 ctx.get('settings')，异常被 catch 吞掉，DSH 会话模式永远读不到（standalone-audit P3-1）。
    const settings = getSettings?.();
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
  };
}
