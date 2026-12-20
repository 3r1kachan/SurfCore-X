/**
 * 唤醒设置 / 隐私授权 的 HTTP 服务（阶段 2-4：从 lib/index.js 抽出）。
 *
 * 依赖全部由内核注入，本文件不认识插件内部状态：
 *   callBridge         POST 到桥接的 JSON 边缘
 *   readBody           读请求体
 *   readQqConfig/saveQqConfig  读写 config.json
 *   restartBridge      改完隐私模式要重启桥接
 *   currentDshUrl      重启时告诉桥接当前 DSH 地址
 *   json               统一 JSON 响应
 */
export function createWakeConfigService(deps) {
  const { callBridge, readBody, readQqConfig, saveQqConfig, restartBridge, currentDshUrl, json } = deps;
  const missing = ['callBridge', 'readBody', 'readQqConfig', 'saveQqConfig', 'restartBridge', 'currentDshUrl', 'json']
    .filter((k) => typeof deps[k] !== 'function');
  if (missing.length) throw new Error('wake-config 缺少依赖：' + missing.join(', '));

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

  return { handleWakeSettings };
}
