/**
 * handleBridge 的 HTTP 服务（阶段 2：从 lib/index.js 抽出）。
 * 路由调用的控制、存储、记忆服务均由内核显式注入。
 *
 * 注意：`scheduler` 在内核里是 `let scheduler = null`（生物钟没启动时就是 null），
 * 直接按值注入会把「合法的 null」当成「缺依赖」，apply 在 2377 行抛错、路由一条都不注册 → 面板全 404。
 * 所以这两项必须传取值函数。
 */
export function createBridgeControlService(deps) {
  const {
    json, callBridge, readBody, bridgeStatus, startBridge, stopBridge, restartBridge,
    normalizeSnowLumaInstall, snowLumaMissingReport, findSnowLumaInstall, saveQqConfig,
    platformStartEnabled, platformStartState, currentDshUrl, launchSnowLuma,
    startSchedulerNow, runLaunchAction, getScheduler, getSchedulerStatus, idleSchedulerStatus,
    bridgeStaleReason, watchStartupCompletion, refreshBiliToQq,
  } = deps;
  const missing = Object.entries({
    json, callBridge, readBody, bridgeStatus, startBridge, stopBridge, restartBridge,
    normalizeSnowLumaInstall, snowLumaMissingReport, findSnowLumaInstall, saveQqConfig,
    platformStartEnabled, platformStartState, currentDshUrl, launchSnowLuma,
    startSchedulerNow, runLaunchAction, getScheduler, getSchedulerStatus, idleSchedulerStatus,
    bridgeStaleReason, watchStartupCompletion, refreshBiliToQq,
  }).filter(([, value]) => typeof value !== 'function').map(([key]) => key);
  if (missing.length) throw new Error('handleBridge 缺少依赖：' + missing.join(', '));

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
    const running = Boolean(getScheduler() && getSchedulerStatus().running);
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
  if (action === 'stop') {
    const result = await stopBridge();
    json(res, 200, result.ok ? result : {
      ...result, code: 'QQ_STOP_FAILED', error: result.error || result.message || 'QQ 桥接停止失败',
      hint: '查看桥接日志和服务状态，再重试停止',
    });
    return;
  }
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
  if (action === 'refresh-bili') {
    const result = await refreshBiliToQq({ callBridge });
    json(res, 200, result.ok ? result : {
      ...result, code: 'BILI_MEMORY_REFRESH_FAILED', hint: '确认 QQ 桥接可用后重试刷新 B站记忆',
    });
    return;
  }
  json(res, 400, { ok: false, error: '未知 action' });
}

  return { handleBridge };
}
