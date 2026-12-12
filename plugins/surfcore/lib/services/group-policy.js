/**
 * handleGroupPolicy 的 HTTP 服务（阶段 2：从 lib/index.js 抽出）。
 * 依赖由内核注入：json, callBridge, readBody, readQqConfig, saveQqConfig
 */
export function createGroupPolicyService(deps) {
  const { json, callBridge, readBody, readQqConfig, saveQqConfig } = deps;
  const missing = ["json","callBridge","readBody","readQqConfig","saveQqConfig"].filter((k) => deps[k] === undefined || deps[k] === null);
  if (missing.length) throw new Error('handleGroupPolicy 缺少依赖：' + missing.join(', '));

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

  return { handleGroupPolicy };
}
