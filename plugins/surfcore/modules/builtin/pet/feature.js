/**
 * pet 模块的接口实现。
 *
 * 原来在 plugins/surfcore/lib/index.js 的 handlePet，2026-11-29 模块化时整块搬过来。
 * 内核只留转发：停用本模块，对应的 /api/pet* 就不存在了。
 */
import { json, readBody } from '../../../lib/http-guard.js';
import { STATE_DIR } from '../../../lib/paths.js';
import { readQqConfig } from '../../../lib/store.js';
import { detectElectronPath, electronDownloadUrl, installElectronRuntime, ELECTRON_VERSION } from '../../../lib/pet.js';

export function createPetFeature(env) {
  const API_PREFIX = env.apiPrefix;
  /** 内核注入：读最新配置（每次调用都重读，别缓存）。 */
  const getConfig = () => env.shared.config;
  /** 日志走模块（ctx.log → moduleHost 的模块日志）。 */
  const pluginLog = typeof env?.log === 'function'
    ? env.log
    : (...args) => { try { console.log('[mod:pet]', ...args); } catch { /* ignore */ } };


  async function handlePet(req, res, url) {
    const suffix = url.pathname.slice(`${API_PREFIX}/pet`.length) || '/status';
    const method = String(req.method || 'GET').toUpperCase();
    try {
      if (suffix === '/status' && method === 'GET') {
        const petStatus = env.shared.petService.status();
        const chatStatus = env.shared.petChat.status();
        const cfgPet = String(readQqConfig().config?.pet?.appDir || '').trim();
        const detected = detectElectronPath({ cfgPath: env.shared.petService.status().electronPath || '', appDir: cfgPet, stateDir: STATE_DIR });
        json(res, 200, {
          ...petStatus,
          installing: petStatus.installing || env.shared.electronJob || null,
          chat: chatStatus.chat,
          role: chatStatus.role,
          proactive: chatStatus.proactive,
          presence: chatStatus.presence,
          voice: chatStatus.voice,
          llm: chatStatus.llm,
          focus: chatStatus.focus,
          events: { ...chatStatus.events, hostFile: env.shared.petApi.hostFile },
          lastError: chatStatus.lastError,
          defaults: {
            zipUrl: 'https://github.com/Mieksido/surfpet/releases/latest/download/pet-pack.zip',
            electronUrl: electronDownloadUrl(),
            electronVersion: ELECTRON_VERSION,
          },
          electronDetected: detected,
        });
        return;
      }
      if (method !== 'POST') { json(res, 405, { ok: false, error: '只支持 POST' }); return; }
      const body = JSON.parse((await readBody(req)) || '{}');
      if (suffix === '/config') { json(res, 200, { ok: true, ...petService.configure(body) }); return; }
      if (suffix === '/focus') {
        const state = env.shared.petChat.setFocus(body.enabled === true, body.source || 'settings');
        json(res, 200, { ok: true, focus: state });
        return;
      }
      if (suffix === '/electron-detect') {
        const cfgPet = String(readQqConfig().config?.pet?.appDir || '').trim();
        const found = detectElectronPath({ cfgPath: env.shared.petService.status().electronPath || '', appDir: cfgPet, stateDir: STATE_DIR });
        if (found) { try { env.shared.petService.configure({ electronPath: found }); } catch {} }
        json(res, 200, { ok: Boolean(found), electronPath: found, error: found ? '' : '本机没找到 Electron，可点「下载 Electron」自动装' });
        return;
      }
      if (suffix === '/electron-install') {
        const jobKey = 'electron';
        env.shared.electronJob = { phase: '准备下载 Electron', progress: 0, error: null, key: jobKey };
        const onProgress = (pct, phase) => {
          if (!env.shared.electronJob) return;
          env.shared.electronJob = { ...electronJob, progress: pct, phase: phase || env.shared.electronJob.phase, updatedAt: Date.now() };
        };
        const src = ['github', 'mirror'].includes(String(body.source ?? '')) ? String(body.source) : 'auto';
        let r;
        try {
          r = await installElectronRuntime({ stateDir: STATE_DIR, log: (m) => pluginLog(m), source: src, onProgress });
          env.shared.electronJob = { ...electronJob, phase: '完成', progress: 100 };
        } catch (error) {
          env.shared.electronJob = { ...electronJob, phase: '失败', error: String(error?.message ?? error) };
          throw error;
        } finally {
          setTimeout(() => { env.shared.electronJob = null; }, 60_000).unref?.();
        }
        try { if (r.electronPath) env.shared.petService.configure({ electronPath: r.electronPath }); } catch {}
        json(res, 200, r);
        return;
      }
      if (suffix === '/install') {
        // body 里带设置页表单：安装请求本身就要落盘 source/appDir/electronPath，
        // 不能要求用户先点「保存设置」（2026-10-30：填了目录点安装仍报"请先填写安装包地址"）。
        const r = await env.shared.petService.install(body?.source, {
          source: body?.source, appDir: body?.appDir, electronPath: body?.electronPath,
        });
        json(res, 200, r);
        return;
      }
      if (suffix === '/remove') { json(res, 200, await env.shared.petService.remove()); return; }
      if (suffix === '/clean') { json(res, 200, await env.shared.petService.cleanAppDir()); return; }
      if (suffix === '/start') {
        // 启动同样接受表单里的 electronPath：用户刚填的路径不该先"保存"才生效。
        if (typeof body?.electronPath === 'string' && body.electronPath.trim()) {
          try { env.shared.petService.configure({ electronPath: body.electronPath.trim() }); } catch {}
        }
        json(res, 200, await env.shared.petService.start());
        return;
      }
      if (suffix === '/stop') { json(res, 200, await env.shared.petService.stop()); return; }
      if (suffix === '/chat-test') {
        // 给设置页「发一条测试消息」用：不占主动搭话，只验证人设/模型/语音链路。
        const result = await env.shared.petChat.chat({ text: body.text || '在吗', modality: body.modality === 'voice' ? 'voice' : 'text' });
        // 设置页发的测试也要在桌宠那边弹出来（气泡 + 对话框），否则用户不知道有没有通。
        if (result.ok && result.reply) {
          env.shared.petChat.emit({
            type: 'reply',
            text: result.reply.text,
            modality: result.reply.modality,
            audioKey: result.reply.audio?.key || '',
            messageId: result.reply.id,
          });
        }
        json(res, result.ok ? 200 : 400, result);
        return;
      }
      json(res, 404, { ok: false, error: `未知桌宠接口：${suffix}` });
    } catch (error) {
      json(res, 400, { ok: false, error: String(error?.message ?? error) });
    }
  }

  return { handlePet };
}
