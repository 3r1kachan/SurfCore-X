/**
 * voice 模块的接口实现。
 *
 * 原来是 plugins/surfcore/lib/index.js 里的 handleVoice / handleVoiceSettings / handleVoicePreview，
 * 2026-11-29 模块化时整块搬过来。搬走后内核不再持有语音接口：
 * 停用 voice 模块，`/api/voice/*` 就不存在了（连转发给桥接的那层也没有）。
 *
 * 依赖全部走 import；只有 DSH 的当前地址（currentDshUrl）需要内核注入，因为它是 ctx 的会话信息。
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';

import { QQBOT_ROOT } from '../../../lib/paths.js';
import { readQqConfig, saveQqConfig, saveUnified } from '../../../lib/store.js';
import { json, readBody } from '../../../lib/http-guard.js';
import { callBridge, consoleBase, consoleToken, restart as restartBridge } from '../../../lib/bridge.js';

export function createVoiceFeature(env) {
  const API_PREFIX = env.apiPrefix;
  /** 内核注入：当前 DSH 的 web 地址（重启桥接时要带）。 */
  const currentDshUrl = () => env.dshUrl();

  /** 桥接真正读取的是 <surfcore>/config.json；这里给设置页一个只读快照。 */
  function voiceSettingsSnapshot() {
    const qq = readQqConfig().config ?? {};
    return {
      voice: qq.socialV2?.voice ?? {},
      ownerQQ: String(qq.ownerQQ ?? '').trim(),
    };
  }


  async function handleVoiceSettings(req, res) {
    if (req.method === 'GET') {
      const snap = voiceSettingsSnapshot();
      json(res, 200, {
        ok: true,
        voice: snap.voice,
        ownerQQ: snap.ownerQQ,
        presets: [
          { id: 'voc_u3nxkd5578wc', name: '机灵版（默认）' },
          { id: 'voc_8yud7hz7c9q2', name: '迷糊版' },
        ],
        tokenPresent: Boolean(String(process.env.BREEZE_API_KEY ?? '').trim())
          || fs.existsSync(path.join(QQBOT_ROOT, 'state', 'breeze-token')),
        configFile: path.join(QQBOT_ROOT, 'config.json'),
      });
      return;
    }
    if (req.method !== 'POST') { json(res, 405, { ok: false, error: '只支持 GET / POST' }); return; }
    const body = JSON.parse((await readBody(req)) || '{}');
    const patch = body?.voice && typeof body.voice === 'object' && !Array.isArray(body.voice) ? body.voice : null;
    if (!patch) { json(res, 400, { ok: false, error: 'body.voice 缺失（要传 socialV2.voice 的子集）' }); return; }
    const before = readQqConfig().config?.socialV2?.voice ?? {};
    saveQqConfig({ socialV2: { voice: patch } });
    const after = readQqConfig().config?.socialV2?.voice ?? {};
    // 统一配置里那份只是镜像：桥接不读它，但设置页的校验与展示看它，两边必须一致。
    try {
      const tts = after?.tts ?? {};
      saveUnified({
        socialV2: {
          voice: {
            tts: {
              enabled: tts.enabled !== false,
              route: tts.route === 'cloud' ? 'cloud' : 'local',
              baseUrl: String(tts.baseUrl ?? 'http://127.0.0.1:8765'),
              character: String(tts.character ?? ''),
              maxChars: Number(tts.maxChars ?? 200),
              timeoutMs: Number(tts.timeoutMs ?? 60_000),
            },
          },
        },
      });
    } catch { /* 镜像失败不影响主流程 */ }
    let restarted = null;
    if (body.restartBridge === true) {
      restarted = await restartBridge({ dshWebUrl: currentDshUrl() }).catch((error) => ({ ok: false, error: String(error?.message ?? error) }));
    }
    json(res, 200, { ok: true, voice: after, changed: JSON.stringify(before) !== JSON.stringify(after), restarted });
  }

  async function handleVoicePreview(req, res) {
    if (req.method !== 'POST') { json(res, 405, { ok: false, error: '只支持 POST' }); return; }
    const body = JSON.parse((await readBody(req)) || '{}');
    const text = String(body.text ?? '').trim();
    if (!text) { json(res, 400, { ok: false, error: 'text 不能为空' }); return; }
    const ownerQQ = String(readQqConfig().config?.ownerQQ ?? '').trim();
    const key = String(body.target ?? '').trim() || (ownerQQ ? `private:${ownerQQ}` : '');
    if (!key) {
      json(res, 400, { ok: false, code: 'NO_TARGET', error: '没有可用的发送目标：先配置主人 QQ', hint: '去「QQ」页填主人 QQ 再试' });
      return;
    }
    const result = await callBridge('/api/voice/send', {
      method: 'POST',
      body: { target: key, text: text.slice(0, 200), character: String(body.character ?? '').trim() || undefined },
      timeoutMs: 90_000,
    });
    const data = result.data ?? {
      ok: false,
      code: 'BRIDGE_UNAVAILABLE',
      error: result.error || '桥接不可用',
      hint: '先在服务卡里启动 QQ 桥接',
    };
    json(res, result.status || 200, { ...data, target: key });
  }

  async function handleVoice(req, res, url) {
    // 语音自检：三步（服务/合成/发送前置）分别给结论，避免"语音坏了"只能靠猜。
    if (url.pathname === `${API_PREFIX}/voice/tts-check`) {
      if (String(req.method || 'GET').toUpperCase() !== 'POST') { json(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', error: '只支持 POST' }); return; }
      const result = await callBridge('/api/voice/tts-check', { method: 'POST', body: '{}', timeoutMs: 90_000 });
      const data = result.data ?? { ok: false, code: 'BRIDGE_UNAVAILABLE', error: result.error || '桥接不可用', hint: '确认 QQ 桥接在运行（设置 → 状态）' };
      json(res, result.status || 200, data);
      return;
    }

    // 2026-11-21：语音设置与试听由插件本地处理（配置读的是桥接真正用的那份 config.json）。
    if (url.pathname === `${API_PREFIX}/voice/settings`) { await handleVoiceSettings(req, res); return; }
    if (url.pathname === `${API_PREFIX}/voice/preview`) { await handleVoicePreview(req, res); return; }

    const suffix = url.pathname.slice(`${API_PREFIX}/voice`.length) || '';
    const method = String(req.method || 'GET').toUpperCase();
    // 网盘离线包入口：Electron 里 target=_blank 会被拦，统一由宿主打开浏览器。
    // 链接写死（不接受用户输入），避免变成任意 URL 打开器。
    if (url.pathname === `${API_PREFIX}/voice/packs/netdisk`) {
      if (method !== 'POST') { json(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', error: '只支持 POST' }); return; }
      const NETDISK_URL = 'https://pan.quark.cn/s/ec6cf2b123de?pwd=sxUZ';
      if (process.platform !== 'win32') {
        json(res, 200, { ok: false, code: 'OPEN_URL_UNSUPPORTED', error: '当前系统不支持自动打开浏览器', hint: `手动打开：${NETDISK_URL}`, url: NETDISK_URL });
        return;
      }
      try {
        // start 的第一个空参数是窗口标题，不能省；.usebackq 不需要，URL 里无 & 之外的 shell 元字符。
        spawn('cmd.exe', ['/c', 'start', '', NETDISK_URL], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
        json(res, 200, { ok: true, url: NETDISK_URL });
      } catch (error) {
        json(res, 500, { ok: false, code: 'OPEN_URL_FAILED', error: `打开浏览器失败：${String(error?.message ?? error).slice(0, 120)}`, hint: `手动打开：${NETDISK_URL}`, url: NETDISK_URL });
      }
      return;
    }
    // 参考音频“下载”在 Electron/新窗口里会没反应（target=_blank 被宿主拦截），
    // 改为打开包内 voicepack 目录并选中文件；插件侧直接做，不走桥接代理。
    if (url.pathname === `${API_PREFIX}/voice/packs/sample-open`) {
      if (method !== 'POST') { json(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', error: '只支持 POST' }); return; }
      try {
        const body = await readBody(req);
        const id = String(body.id || 'voice-cloud');
        const listed = await callBridge('/api/voice/packs', { timeoutMs: 8000 });
        const pack = (listed.data?.packs || []).find((p) => p.id === id);
        if (!pack?.dir) {
          json(res, 404, { ok: false, code: 'SAMPLE_PACK_NOT_FOUND', error: '语音包还没安装，找不到参考音频', hint: '先安装/导入云端语音包，再点「打开所在目录」。' });
          return;
        }
        const dir = path.join(pack.dir, 'voicepack');
        const files = await fs.promises.readdir(dir).catch(() => []);
        const name = files.find((f) => /\.(wav|mp3|m4a)$/i.test(f));
        if (!name) {
          json(res, 404, { ok: false, code: 'SAMPLE_FILE_NOT_FOUND', error: '包内没有参考音频文件', hint: `检查目录：${dir}` });
          return;
        }
        const file = path.join(dir, name);
        if (process.platform !== 'win32') {
          json(res, 200, { ok: false, code: 'OPEN_FOLDER_UNSUPPORTED', error: '当前系统不支持自动打开目录', hint: `手动打开：${dir}` });
          return;
        }
        execFile('explorer.exe', ['/select,', file], { windowsHide: true }, () => {});
        json(res, 200, { ok: true, path: file, dir });
      } catch (e) {
        json(res, 502, { ok: false, code: 'OPEN_FOLDER_FAILED', error: `打开参考音频目录失败：${e?.message || e}`, hint: '桥接/文件管理器是否可用；也可以手动打开语音包目录下的 voicepack。' });
      }
      return;
    }
    const target = `${consoleBase()}/api/voice${suffix}${url.search || ''}`;
    const headers = { 'x-console-token': consoleToken() };
    const init = { method: req.method };
    if (method !== 'GET' && method !== 'HEAD') {
      init.body = await readBody(req);
      headers['content-type'] = 'application/json';
    }
    init.headers = headers;
    try {
      const r = await fetch(target, init);
      const buf = Buffer.from(await r.arrayBuffer());
      res.writeHead(r.status, {
        'content-type': r.headers.get('content-type') || 'application/json; charset=utf-8',
        ...(r.headers.get('content-disposition') ? { 'content-disposition': r.headers.get('content-disposition') } : {}),
      });
      res.end(buf);
    } catch (e) {
      json(res, 502, { ok: false, error: `语音服务不可达（桥接是否在运行？）：${e?.message ?? e}` });
    }
  }


  return { handleVoice };
}
