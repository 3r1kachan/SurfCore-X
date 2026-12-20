/**
 * handleMode 的 HTTP 服务（阶段 2：从 lib/index.js 抽出）。
 * 依赖由内核注入：json, readBody, unwrapSchemaValue, ctx, path, QQ_STATE_DIR, readJson, writeJsonAtomic, pluginLog, readQqConfig, saveQqConfig, callBridge
 */
export function createModeService(deps) {
  const { json, readBody, unwrapSchemaValue, ctx, path, QQ_STATE_DIR, readJson, writeJsonAtomic, pluginLog, readQqConfig, saveQqConfig, callBridge } = deps;
  const missing = ["json","readBody","unwrapSchemaValue","ctx","path","QQ_STATE_DIR","readJson","writeJsonAtomic","pluginLog","readQqConfig","saveQqConfig","callBridge"].filter((k) => deps[k] === undefined || deps[k] === null);
  if (missing.length) throw new Error('handleMode 缺少依赖：' + missing.join(', '));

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

  return { handleMode };
}
