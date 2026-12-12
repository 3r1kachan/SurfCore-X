// voxd-edge：本地 TTS 小服务，扮演 voxd 的 /v1/speak/file 契约，但引擎是微软 edge-tts。
//
// 为什么要它：桥接（src/bridge.js → src/voice-tts.js）只认 voxd 的 HTTP 契约
// （POST /v1/speak/file → wav 字节 + X-Duration-Ms），而 voxd 需要装 GPT-SoVITS / 火山语音包
// （几个 G 的模型 + venv）。这里用一个几十行的 Node 服务顶上，引擎换成 edge-tts
// （在线神经网络音色，免费，本机需要能连 speech.platform.bing.com；本机走 127.0.0.1:7890 代理）。
//
// 用法：node src/voxd-edge.mjs --port 8765 [--voice zh-CN-XiaoyiNeural] [--ffmpeg <path>] [--cache <dir>]
// 契约细节：/v1/speak/file 返回 audio/wav（24000Hz 单声道 16bit），头里带 X-Duration-Ms、X-Cached。
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');

function argOf(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const PORT = Number(argOf('port', 8765));
const CACHE_DIR = argOf('cache', path.join(REPO, 'state', 'tts-cache'));
const EDGE = argOf('edge', path.join(os.homedir(), '.local', 'bin', 'edge-tts.exe'));
const FFMPEG = argOf('ffmpeg', path.join(os.homedir(), '.dsh', 'tools', 'ffmpeg', 'bin', 'ffmpeg.exe'));
// 代理不是必需的：本机能直连 speech.platform.bing.com 时直连更稳；
// 只有显式传 --proxy（或直连失败）才走代理。
const PROXY = argOf('proxy', '');

// 角色名 → edge 音色。她自己的名字给一个年轻女声；别的名字按需加。
const CHARACTER_VOICE = {
  大肥鱼: 'zh-CN-XiaoyiNeural',
  'SurfCore-X': 'zh-CN-XiaoyiNeural',
  默认: 'zh-CN-XiaoxiaoNeural',
};
const DEFAULT_VOICE = argOf('voice', 'zh-CN-XiaoyiNeural');

fs.mkdirSync(CACHE_DIR, { recursive: true });

function pickVoice({ voice, character }) {
  const v = String(voice || '').trim();
  if (v && /^[a-z]{2,3}-[A-Z]{2}-/.test(v)) return v; // 直接给了 edge 音色 id
  const c = String(character || '').trim();
  if (c && CHARACTER_VOICE[c]) return CHARACTER_VOICE[c];
  if (v && CHARACTER_VOICE[v]) return CHARACTER_VOICE[v];
  return DEFAULT_VOICE;
}

function wavDurationMs(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 44) return 0;
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') return 0;
  let off = 12;
  let byteRate = 0;
  while (off + 8 <= buf.length) {
    const id = buf.toString('ascii', off, off + 4);
    const size = buf.readUInt32LE(off + 4);
    if (id === 'fmt ' && off + 20 <= buf.length) byteRate = buf.readUInt32LE(off + 16);
    if (id === 'data') return byteRate && size ? Math.round((size / byteRate) * 1000) : 0;
    off += 8 + size + (size % 2);
  }
  return 0;
}

function childEnv() {
  const env = { ...process.env };
  // 没配代理就让 edge-tts 直连（本机直连可用时最快）；配了才设环境变量。
  if (PROXY) {
    if (!env.HTTPS_PROXY && !env.https_proxy) env.HTTPS_PROXY = PROXY;
    if (!env.HTTP_PROXY && !env.http_proxy) env.HTTP_PROXY = PROXY;
  }
  return env;
}

function synthMp3(text, voice, outMp3, opts = {}) {
  const args = ['--voice', voice, '--text', text, '--write-media', outMp3];
  if (opts.rate) args.push('--rate', String(opts.rate));
  if (opts.pitch) args.push('--pitch', String(opts.pitch));
  if (opts.volume) args.push('--volume', String(opts.volume));
  if (PROXY) args.push('--proxy', PROXY);
  const r = spawnSync(EDGE, args, { env: childEnv(), encoding: 'utf8', timeout: 90000 });
  if (r.error) throw new Error(`edge-tts 起不来：${r.error.message}`);
  if (r.status !== 0) {
    const tail = `${r.stderr ?? ''}`.trim().split(/\r?\n/).slice(-3).join(' | ');
    throw new Error(`edge-tts 失败（exit ${r.status}）：${tail || '无输出'}`);
  }
  const st = fs.statSync(outMp3, { throwIfNoEntry: false });
  if (!st || st.size < 1000) throw new Error('edge-tts 返回了空音频');
}

// SAPI 兜底：离线、不用代理（edge-tts 一旦出不了网就退到这条）。
// 环境变量/命令行传中文太脆，改成每次调用落一个 .ps1（UTF-8 BOM）+ 一个 .txt（UTF-8），
// 路径和文本都写在文件里，PowerShell 只负责按 UTF-8 读。
const SAPI_VOICE = argOf('sapi-voice', 'Microsoft Huihui Desktop');
function synthSapi(text, outWav) {
  const dir = path.dirname(outWav);
  fs.mkdirSync(dir, { recursive: true });
  const stamp = path.basename(outWav).replace(/\.wav$/i, '');
  const txtFile = path.join(dir, `${stamp}.txt`);
  const psFile = path.join(dir, `${stamp}.ps1`);
  fs.writeFileSync(txtFile, text, 'utf8');
  const q = (p) => String(p).replace(/'/g, "''");
  const body = [
    'Add-Type -AssemblyName System.Speech',
    '$s = New-Object System.Speech.Synthesis.SpeechSynthesizer',
    `try { $s.SelectVoice(${JSON.stringify(SAPI_VOICE)}) } catch {}`,
    '$s.Rate = 0',
    '$s.Volume = 100',
    `$s.SetOutputToWaveFile('${q(outWav)}')`,
    `$s.Speak([IO.File]::ReadAllText('${q(txtFile)}', [Text.Encoding]::UTF8))`,
    '$s.Dispose()',
    '',
  ].join('\r\n');
  fs.writeFileSync(psFile, '\uFEFF' + body, 'utf8');
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', psFile], {
    encoding: 'utf8',
    timeout: 90000,
  });
  if (r.error) throw new Error(`SAPI 起不来：${r.error.message}`);
  if (r.status !== 0) throw new Error(`SAPI 失败（exit ${r.status}）：${`${r.stderr ?? ''}`.trim().slice(-300)}`);
  const st = fs.statSync(outWav, { throwIfNoEntry: false });
  if (!st || st.size < 2000) throw new Error(`SAPI 返回了空音频（size=${st ? st.size : 0}）`);
  try { fs.unlinkSync(txtFile); } catch {}
  try { fs.unlinkSync(psFile); } catch {}
}

function mp3ToWav(mp3, wav) {
  return new Promise((resolve, reject) => {
    const p = spawn(FFMPEG, ['-y', '-loglevel', 'error', '-i', mp3, '-ar', '24000', '-ac', '1', '-c:a', 'pcm_s16le', wav], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => { err += d.toString(); });
    p.on('error', (e) => reject(new Error(`ffmpeg 起不来：${e.message}`)));
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg 转换失败（exit ${code}）：${err.trim().slice(-200)}`))));
  });
}

async function synthesize({ text, voice, character, sr, rate, pitch, volume }) {
  const say = String(text ?? '').trim();
  if (!say) throw new Error('text 为空');
  const useVoice = pickVoice({ voice, character });
  const targetSr = Number(sr) || 24000;
  const tune = { rate: String(rate ?? '').trim(), pitch: String(pitch ?? '').trim(), volume: String(volume ?? '').trim() };
  const key = crypto.createHash('sha1').update(JSON.stringify([useVoice, targetSr, say, tune])).digest('hex');
  const final = path.join(CACHE_DIR, `${key}.wav`);
  if (fs.existsSync(final)) {
    const buf = fs.readFileSync(final);
    if (buf.length > 44) return { file: final, buf, durationMs: wavDurationMs(buf), cached: true, voice: useVoice };
  }
  // 临时文件必须和缓存同盘：跨盘 rename 会 EXDEV（C: 的 TEMP → D: 的 state）。
  const tmpDir = path.join(CACHE_DIR, '.tmp');
  fs.mkdirSync(tmpDir, { recursive: true });
  const mp3 = path.join(tmpDir, `${key}.mp3`);
  const wavTmp = path.join(tmpDir, `${key}.wav`);
  let engine = 'edge-tts';
  try {
    synthMp3(say, useVoice, mp3, tune);
    await mp3ToWav(mp3, wavTmp);
  } catch (error) {
    console.warn(`[tts] edge-tts 失败，退到 SAPI：${String(error?.message ?? error).slice(0, 160)}`);
    const sapiWav = path.join(tmpDir, `${key}.sapi.wav`);
    console.warn(`[tts] sapi 请求 textLen=${say.length} out=${sapiWav}`);
    synthSapi(say, sapiWav);
    await mp3ToWav(sapiWav, wavTmp);
    try { fs.unlinkSync(sapiWav); } catch {}
    engine = 'sapi';
  }
  const buf = fs.readFileSync(wavTmp);
  fs.renameSync(wavTmp, final);
  try { fs.unlinkSync(mp3); } catch {}
  return { file: final, buf, durationMs: wavDurationMs(buf), cached: false, voice: useVoice, engine };
}

function json(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(body) });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (req.method === 'GET' && (url.pathname === '/health' || url.pathname === '/')) {
    json(res, 200, { ok: true, engine: 'edge-tts', edge: EDGE, ffmpeg: FFMPEG, cache: CACHE_DIR, voices: Object.values(CHARACTER_VOICE), default: DEFAULT_VOICE });
    return;
  }
  if (req.method === 'GET' && url.pathname === '/v1/voices') {
    json(res, 200, { ok: true, characters: CHARACTER_VOICE, default: DEFAULT_VOICE });
    return;
  }
  if (req.method === 'POST' && url.pathname === '/v1/speak/file') {
    let raw = '';
    req.setEncoding('utf8');
    req.on('data', (c) => { raw += c; if (raw.length > 200000) req.destroy(); });
    req.on('end', async () => {
      try {
        const body = JSON.parse(raw || '{}');
        const out = await synthesize(body);
        res.writeHead(200, {
          'content-type': 'audio/wav',
          'content-length': out.buf.length,
          'x-duration-ms': String(out.durationMs),
          'x-cached': out.cached ? '1' : '0',
          'x-voice': out.voice,
        });
        res.end(out.buf);
        console.log(`[tts] ${out.cached ? 'cache' : 'synth'} ${out.voice} ${out.durationMs}ms ${String(body.text ?? '').slice(0, 40)}`);
      } catch (error) {
        console.error('[tts] failed:', error?.message ?? error);
        json(res, 502, { error: 'tts-failed', detail: String(error?.message ?? error) });
      }
    });
    return;
  }
  json(res, 404, { error: 'not-found' });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[voxd-edge] listening on http://127.0.0.1:${PORT} (voice=${DEFAULT_VOICE}, cache=${CACHE_DIR})`);
});

