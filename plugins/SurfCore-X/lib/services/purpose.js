/**
 * handlePurpose 的 HTTP 服务（阶段 2：从 lib/index.js 抽出）。
 * 依赖由内核注入：json, readBody, callBridge, readQqConfig, petPurpose, petChat, purposeAvailability
 */
export function createPurposeService(deps) {
  const { json, readBody, callBridge, readQqConfig, petPurpose, petChat, purposeAvailability } = deps;
  const missing = ["json","readBody","callBridge","readQqConfig","petPurpose","petChat","purposeAvailability"].filter((k) => deps[k] === undefined || deps[k] === null);
  if (missing.length) throw new Error('handlePurpose 缺少依赖：' + missing.join(', '));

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

  return { handlePurpose };
}
