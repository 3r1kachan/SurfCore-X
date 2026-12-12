/**
 * handleServices 的 HTTP 服务（阶段 2：从 lib/index.js 抽出）。
 * 依赖由内核注入：json, readBody, bridgeStatus, startBridge, serviceState, pidAlive, platformStartEnabled, currentDshUrl, startLocalService, stopLocalService, SERVICE_DEFS, fetchJsonShort, readJsonFileSafe, MC_AGENT_PID_FILE, snowlumaLaunchSpec, hideServiceWindowsNow, serviceById
 */
export function createServicesStatusService(deps) {
  const { json, readBody, bridgeStatus, startBridge, serviceState, pidAlive, platformStartEnabled, currentDshUrl, startLocalService, stopLocalService, SERVICE_DEFS, fetchJsonShort, readJsonFileSafe, MC_AGENT_PID_FILE, snowlumaLaunchSpec, hideServiceWindowsNow, serviceById } = deps;
  const missing = ["json","readBody","bridgeStatus","startBridge","serviceState","pidAlive","platformStartEnabled","currentDshUrl","startLocalService","stopLocalService","SERVICE_DEFS","fetchJsonShort","readJsonFileSafe","MC_AGENT_PID_FILE","snowlumaLaunchSpec","hideServiceWindowsNow","serviceById"].filter((k) => deps[k] === undefined || deps[k] === null);
  if (missing.length) throw new Error('handleServices 缺少依赖：' + missing.join(', '));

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

  return { handleServices };
}
