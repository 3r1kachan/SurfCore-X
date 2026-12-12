/**
 * 陪伴模块（原「桌宠」栏目的后端）。
 *
 * 2026-12-11 用户要求：桌宠（Electron 宿主）整块删掉，只保留「陪伴」这套能力
 * ——按人设 + 记忆 + 目的拼一句她自己的话，出口改到 QQ 私聊。
 *
 * 所以本模块只留两条接口：
 *   GET  /api/pet/status     陪伴状态（角色 / 模型 / 记忆卡 / 语音 / 上次聊）
 *   POST /api/pet/chat-test  生成一句（设置页「试一句」用；不写进 QQ 会话）
 *
 * 桌宠安装 / Electron / 启动 / 停止 / 专注 这些接口已全部移除；
 * 旧前端若还调它们，会拿到 410 + `pet.removed`（见 lib/index.js 的占位实现）。
 */
import { json, readBody } from '../../../lib/http-guard.js';

export function createPetFeature(env) {
  const API_PREFIX = env.apiPrefix;
  const pluginLog = typeof env?.log === 'function'
    ? env.log
    : (...args) => { try { console.log('[mod:pet]', ...args); } catch { /* ignore */ } };

  function chatStatus() {
    try {
      return env.shared.petChat?.status?.() ?? { ok: false, error: '陪伴引擎没挂上' };
    } catch (error) {
      pluginLog('[陪伴] 读状态失败：', String(error?.message ?? error));
      return { ok: false, error: String(error?.message ?? error) };
    }
  }

  async function handlePet(req, res, url) {
    const suffix = url.pathname.slice(`${API_PREFIX}/pet`.length) || '/status';
    const method = String(req.method || 'GET').toUpperCase();
    try {
      if (suffix === '/status' && method === 'GET') {
        const chat = chatStatus();
        json(res, 200, {
          ok: true,
          // 桌宠已移除：前端用 removed 判断是否还要显示安装/启动那一套（现在不该显示）。
          removed: 'pet',
          chat: chat.chat,
          role: chat.role,
          proactive: chat.proactive,
          voice: chat.voice,
          llm: chat.llm,
          lastError: chat.lastError,
        });
        return;
      }
      if (method !== 'POST') { json(res, 405, { ok: false, error: '只支持 POST' }); return; }
      const body = JSON.parse((await readBody(req)) || '{}');
      if (suffix === '/chat-test') {
        const result = await env.shared.petChat.chat({
          text: body.text || '在吗',
          modality: body.modality === 'voice' ? 'voice' : 'text',
        });
        json(res, result.ok ? 200 : 400, result);
        return;
      }
      json(res, 404, {
        ok: false,
        code: 'pet.endpoint-removed',
        error: `桌宠接口已移除：${suffix}`,
        hint: '陪伴能力已并入 QQ；设置页只剩「陪伴」页的试一句',
      });
    } catch (error) {
      json(res, 400, { ok: false, error: String(error?.message ?? error) });
    }
  }

  return { handlePet };
}
