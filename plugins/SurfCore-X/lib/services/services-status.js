/**
 * handleServices 的 HTTP 服务（阶段 2：从 lib/index.js 抽出）。
 * 依赖由内核注入，桥接启停不从此服务直接访问进程。
 */
export function createServicesStatusService(deps) {
  const { json, readBody, bridgeStatus, startBridge, stopBridge, restartBridge, serviceState, pidAlive, platformStartEnabled, currentDshUrl, startLocalService, stopLocalService, SERVICE_DEFS, fetchJsonShort, readJsonFileSafe, MC_AGENT_PID_FILE, snowlumaLaunchSpec, hideServiceWindowsNow, serviceById, snowlumaControl } = deps;
  const missing = ["json","readBody","bridgeStatus","startBridge","stopBridge","restartBridge","serviceState","pidAlive","platformStartEnabled","currentDshUrl","startLocalService","stopLocalService","SERVICE_DEFS","fetchJsonShort","readJsonFileSafe","MC_AGENT_PID_FILE","snowlumaLaunchSpec","hideServiceWindowsNow","serviceById"].filter((k) => deps[k] === undefined || deps[k] === null);
  if (missing.length) throw new Error('handleServices 缺少依赖：' + missing.join(', '));

async function runQqServiceAction(res, action, execute) {
  try {
    const result = await execute();
    if (result.ok) { json(res, 200, result); return; }
    json(res, 200, { ...result, ok: false, code: typeof result.code === 'string' && result.code || `QQ_${action}_FAILED`, error: result.error || result.message || 'QQ 桥接操作失败', hint: result.hint || '查看 QQ 桥接日志及服务状态后重试' });
  } catch (error) {
    json(res, 500, { ok: false, code: `QQ_${action}_FAILED`, error: String(error?.message ?? error), hint: '查看 QQ 桥接日志及服务状态后重试' });
  }
}

async function handleServices(req, res) {
  if (req.method === 'GET') {
    const items = [];
    for (const svc of SERVICE_DEFS) items.push(await serviceState(svc));
    const bridge = await bridgeStatus().catch(() => null);
    const breeze = await fetchJsonShort('http://127.0.0.1:8767/health');
    const edge = await fetchJsonShort('http://127.0.0.1:8765/v1/voices');
    const mcPid = Number(readJsonFileSafe(MC_AGENT_PID_FILE)?.pid ?? 0);
    let snowlumaSnapshot = null;
    if (snowlumaControl) { try { snowlumaSnapshot = await snowlumaControl.snapshot(); } catch { snowlumaSnapshot = null; } }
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
        const state = snowlumaSnapshot;
        const alive = state ? (['starting', 'needs-login', 'failed'].includes(state.state)
          ? state.owned === true && Number.isInteger(state.pid) && state.pid > 0 && pidAlive(state.pid)
          : ['running', 'external'].includes(state.state)) : false;
        return { found: state ? state.found === true : spec.ok === true, alive, command: String(spec.command ?? spec.launcherPath ?? ''), homeDir: String(spec.homeDir ?? state?.homeDir ?? ''), hint: String(spec.hint ?? state?.hint ?? ''), ...(state ? { state: state.state, owned: state.owned === true, pid: state.pid ?? null, webuiUrl: state.webuiUrl ?? null } : {}) };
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
  const runSnowLumaAction = async (kind) => {
    try {
      if (kind === 'stop' || kind === 'restart') {
        const before = await snowlumaControl.snapshot();
        if (before?.state === 'external' || (before?.state === 'needs-login' && !before?.owned)
          || (['running', 'needs-login'].includes(before?.state) && !before?.owned && !before?.managed)) {
          json(res, 409, { ok: false, code: 'SNOWLUMA_EXTERNAL_RUNNING', error: '检测到外部 SnowLuma，未停止或重启它', hint: '外部实例不会被 SurfCore 关闭；请在其所属程序中手动停止。' });
          return;
        }
      }
      const result = kind === 'start' ? await snowlumaControl.ensure()
        : kind === 'stop' ? await snowlumaControl.stop()
          : await snowlumaControl.restart();
      if (result?.ok === false) json(res, result.code === 'SNOWLUMA_EXTERNAL_RUNNING' ? 409 : 200, { ...result, code: result.code || (result.state === 'not-installed' ? 'SNOWLUMA_NOT_INSTALLED' : 'SNOWLUMA_OPERATION_FAILED'), error: result.error || 'SnowLuma 操作失败', hint: result.hint || '检查 SnowLuma 状态与宿主日志后重试。' });
      else json(res, 200, { ok: true, ...result });
    } catch (error) {
      json(res, 500, { ok: false, code: 'SNOWLUMA_OPERATION_FAILED', error: String(error?.message ?? error), hint: '检查宿主日志与 SnowLuma 安装后重试。' });
    }
  };
  if (id === 'snowluma' && snowlumaControl && ['start', 'stop', 'restart'].includes(action)) { await runSnowLumaAction(action); return; }
  if (action === 'start') {
    if (svc.kind === 'bridge') {
      if (!platformStartEnabled('qq')) {
        json(res, 409, { ok: false, code: 'QQ_START_DISABLED', error: 'QQ 启动开关已关闭', hint: '去「QQ」页打开「启动 QQ」并保存' });
        return;
      }
      await runQqServiceAction(res, 'START', () => startBridge({ dshWebUrl: currentDshUrl() }));
      return;
    }
    json(res, 200, await startLocalService(svc));
    return;
  }
  if (action === 'stop') {
    if (svc.kind === 'bridge') { await runQqServiceAction(res, 'STOP', stopBridge); return; }
    json(res, 200, await stopLocalService(svc));
    return;
  }
  if (action === 'restart') {
    if (svc.kind === 'bridge') {
      if (!platformStartEnabled('qq')) {
        json(res, 409, { ok: false, code: 'QQ_START_DISABLED', error: 'QQ 启动开关已关闭', hint: '去「QQ」页打开「启动 QQ」并保存' });
        return;
      }
      await runQqServiceAction(res, 'RESTART', () => restartBridge({ dshWebUrl: currentDshUrl() }));
      return;
    }
    if (id === 'snowluma' && snowlumaControl) { await runSnowLumaAction('restart'); return; }
    await stopLocalService(svc);
    json(res, 200, await startLocalService(svc));
    return;
  }
  json(res, 400, { ok: false, error: 'action 只支持 start / stop / restart / status' });
}

  return { handleServices };
}
