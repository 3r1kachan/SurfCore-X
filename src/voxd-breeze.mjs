// voxd-breeze：把 BreezeBlue 的云端 TTS 包成 voxd 契约（POST /v1/speak/file → wav 字节）。
//
// 桥接（src/bridge.js → src/voice-tts.js）只认 voxd 的 HTTP 契约，所以换云音色不需要动桥接，
// 只要在 8767（socialV2.voice.tts.endpoints.cloud 的默认值）上放一个同契约的实现：
//   本文件 ← https://api.breeze.blue/v1/text-to-speech/{voice_id}?output_format=wav_24000
//
// 计费：1 credit = 10 计费字符，中文每字 2 字符。50 字一条 ≈ 10 credits ≈ $0.003。
// 免费额度很有限，所以这里强制做两件事：
//   1) 每日 credits 上限（默认 400），超了直接拒绝，让桥接回落到本地 edge（免费）；
//   2) 只用磁盘上已有的合成缓存（voice-tts.js 那层），同一句话重发不再计费。
//
// 用法：node src/voxd-breeze.mjs [--port 8767] [--host 127.0.0.1]
// 凭据：环境变量 BREEZE_API_KEY 或 state/breeze-token（单行 brz_…）。

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const CONFIG_FILE = path.join(ROOT, 'config.json');
const STATE_DIR = path.join(ROOT, 'state');
const TOKEN_FILE = path.join(STATE_DIR, 'breeze-token');
const USAGE_FILE = path.join(STATE_DIR, 'breeze-usage.json');
const LOG_FILE = path.join(STATE_DIR, 'breeze.log');
const TMP_DIR = path.join(STATE_DIR, 'tts-cache', '.tmp');

const UPSTREAM = 'https://api.breeze.blue';
const DEFAULT_VOICE = 'voc_u3nxkd5578wc'; // 机灵版（预置）
const ALT_VOICE = 'voc_8yud7hz7c9q2'; // 迷糊版（预置）
const USAGE_KEEP_DAYS = 14;

const DEFAULTS = {
  voice: DEFAULT_VOICE,
  voiceAlt: ALT_VOICE,
  model: 'breeze-tts-2',
  language: 'zh',
  instructions: '活泼、俏皮、带点小得意的少女语气，语速略快，尾音轻轻上扬；不要播音腔。',
  maxChars: 200,
  maxCreditsPerDay: 400,
  timeoutMs: 30000,
  guidanceScale: 6,
  speed: 1.0,
  post: {
    enabled: true,
    volume: 1.0,
    highpass: 90,
    lowpass: 16000,
    targetMeanDb: -21,
    peakCeilingDb: -1.5,
    pitchSemitones: 0,
    gainDb: 0,
    ambienceMinLevel: 0.003,
    ambienceMaxLevel: 0.007,
  },
};

// 角色名 → 预置音色。她自己的名字默认给机灵版；「迷糊」给迷糊版。
const CHARACTER_VOICE = {
  大肥鱼: DEFAULT_VOICE,
  'SurfCore-X': DEFAULT_VOICE,
  机灵: DEFAULT_VOICE,
  机灵版: DEFAULT_VOICE,
  大肥鱼机灵版: DEFAULT_VOICE,
  迷糊: ALT_VOICE,
  迷糊版: ALT_VOICE,
  大肥鱼迷糊版: ALT_VOICE,
};

function argOf(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  if (i >= 0 && process.argv[i + 1]) return process.argv[i + 1];
  return fallback;
}

function log(line) {
  const text = `[voxd-breeze] ${line}`;
  console.log(text);
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    fs.appendFileSync(LOG_FILE, `${new Date().toISOString()} ${text}\n`, 'utf8');
  } catch {
    /* 日志失败不影响主流程 */
  }
}

function clamp(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function readCfg() {
  let raw = {};
  try {
    raw = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
  } catch {
    raw = {};
  }
  const voiceCfg = raw.socialV2?.voice ?? {};
  const tts = voiceCfg.tts ?? {};
  const breeze = tts.breeze ?? {};
  const post = breeze.post ?? {};
  return {
    voice: String(breeze.voice || tts.voice || DEFAULTS.voice),
    voiceAlt: String(breeze.voiceAlt || DEFAULTS.voiceAlt),
    model: String(breeze.model || DEFAULTS.model),
    language: String(breeze.language || DEFAULTS.language),
    instructions: String(breeze.instructions || DEFAULTS.instructions),
    maxChars: clamp(breeze.maxChars ?? tts.maxChars, 1, 2000, DEFAULTS.maxChars),
    maxCreditsPerDay: clamp(breeze.maxCreditsPerDay, 0, 100000, DEFAULTS.maxCreditsPerDay),
    timeoutMs: clamp(breeze.timeoutMs, 3000, 120000, DEFAULTS.timeoutMs),
    guidanceScale: clamp(breeze.guidanceScale, 1, 10, DEFAULTS.guidanceScale),
    speed: clamp(breeze.speed, 0.5, 2, DEFAULTS.speed),
    ffmpegPath: String(voiceCfg.ffmpegPath || 'ffmpeg'),
    post: {
      enabled: post.enabled !== false,
      volume: clamp(post.volume, 0.1, 3, DEFAULTS.post.volume),
      highpass: clamp(post.highpass, 20, 400, DEFAULTS.post.highpass),
      lowpass: clamp(post.lowpass, 2000, 20000, DEFAULTS.post.lowpass),
      targetMeanDb: clamp(post.targetMeanDb ?? post.lufs, -40, -6, DEFAULTS.post.targetMeanDb),
      peakCeilingDb: clamp(post.peakCeilingDb, -6, 0, DEFAULTS.post.peakCeilingDb),
      pitchSemitones: clamp(post.pitchSemitones, -6, 6, DEFAULTS.post.pitchSemitones),
      gainDb: clamp(post.gainDb, -24, 12, DEFAULTS.post.gainDb),
      ambienceMinLevel: clamp(post.ambienceMinLevel, 0, 0.1, DEFAULTS.post.ambienceMinLevel),
      ambienceMaxLevel: clamp(post.ambienceMaxLevel, 0, 0.1, DEFAULTS.post.ambienceMaxLevel),
    },
  };
}

function readToken() {
  const env = String(process.env.BREEZE_API_KEY || '').trim();
  if (env) return env;
  try {
    return fs.readFileSync(TOKEN_FILE, 'utf8').trim();
  } catch {
    return '';
  }
}

function voiceFor(cfg, wanted) {
  const v = String(wanted || '').trim();
  if (/^voc_[a-z0-9]+$/i.test(v)) return v; // 显式 voice_id 直接用
  if (v && CHARACTER_VOICE[v]) return CHARACTER_VOICE[v];
  if (v && /迷糊/.test(v)) return cfg.voiceAlt;
  if (v && /机灵/.test(v)) return cfg.voice;
  return cfg.voice;
}

function creditsFor(text) {
  return Math.ceil((String(text).length * 2) / 10);
}

function todayKey(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

function readUsage() {
  try {
    const doc = JSON.parse(fs.readFileSync(USAGE_FILE, 'utf8'));
    return doc && typeof doc === 'object' ? doc : {};
  } catch {
    return {};
  }
}

function writeUsage(doc) {
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    const keys = Object.keys(doc).sort();
    const keep = keys.slice(-USAGE_KEEP_DAYS);
    const trimmed = {};
    for (const k of keep) trimmed[k] = doc[k];
    const tmp = `${USAGE_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(trimmed, null, 2), 'utf8');
    fs.renameSync(tmp, USAGE_FILE);
  } catch (error) {
    log(`写账本失败：${error?.message ?? error}`);
  }
}

function usageToday() {
  const all = readUsage();
  const day = todayKey();
  const row = all[day] ?? { chars: 0, credits: 0, requests: 0 };
  return { all, day, row };
}

function codedError(status, code, detail, hint, extra = {}) {
  const error = new Error(detail);
  error.status = status;
  error.code = code;
  error.detail = detail;
  error.hint = hint;
  Object.assign(error, extra);
  return error;
}

function mapUpstreamError(status, payload) {
  const detail = String(payload?.detail || payload?.error || '').slice(0, 300);
  const status0 = Number(status);
  if (status0 === 401 || status0 === 403) {
    return codedError(
      503,
      'voice.breeze.auth',
      `BreezeBlue 鉴权失败（API key 无效或已删除）${detail ? `：${detail}` : ''}`,
      '去 https://breezeblue.ai 控制台重新生成 API key，写进 state/breeze-token',
    );
  }
  if (status0 === 402 || /quota|credit/i.test(detail)) {
    return codedError(
      503,
      'voice.breeze.credit',
      `BreezeBlue 额度不足${detail ? `：${detail}` : ''}`,
      '去 BreezeBlue 控制台领每日免费 credits 或充值',
    );
  }
  if (status0 === 429) {
    return codedError(
      503,
      'voice.breeze.rate',
      `BreezeBlue 限流${detail ? `：${detail}` : ''}`,
      '等一分钟再试，或让它回落到本地音色',
      { retryAfter: payload?.retryAfter ?? null },
    );
  }
  if (status0 >= 500) {
    return codedError(
      503,
      'voice.breeze.upstream',
      `BreezeBlue 暂时不可用（${status0}）${detail ? `：${detail}` : ''}`,
      '稍后再试，或让它回落到本地音色',
    );
  }
  return codedError(
    400,
    'voice.breeze.bad-request',
    `BreezeBlue 拒绝了这次请求${detail ? `：${detail}` : ''}`,
  );
}

function isRiffWav(buf) {
  return buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WAVE';
}

function wavSampleRate(buf) {
  try {
    if (!isRiffWav(buf)) return 0;
    return buf.readUInt32LE(24);
  } catch {
    return 0;
  }
}

function wavDurationMs(buf) {
  try {
    if (!isRiffWav(buf)) return 0;
    let offset = 12;
    let channels = 1;
    let sampleRate = 24000;
    let bits = 16;
    let dataSize = 0;
    while (offset + 8 <= buf.length) {
      const id = buf.toString('ascii', offset, offset + 4);
      const size = buf.readUInt32LE(offset + 4);
      if (id === 'fmt ' && offset + 8 + 16 <= buf.length) {
        channels = buf.readUInt16LE(offset + 10) || 1;
        sampleRate = buf.readUInt32LE(offset + 12) || 24000;
        bits = buf.readUInt16LE(offset + 22) || 16;
      } else if (id === 'data') {
        dataSize = Math.min(size, buf.length - offset - 8);
        break;
      }
      offset += 8 + size + (size % 2);
    }
    const bytesPerMs = (sampleRate * channels * (bits / 8)) / 1000;
    return bytesPerMs > 0 && dataSize > 0 ? Math.round(dataSize / bytesPerMs) : 0;
  } catch {
    /* ignore */
  }
  return 0;
}

function runFfmpeg(cfg, args, input) {
  const result = spawnSync(cfg.ffmpegPath, args, {
    input,
    maxBuffer: 64 * 1024 * 1024,
    windowsHide: true,
  });
  if (result.status !== 0) {
    const err = String(result.stderr || '').slice(-400);
    throw codedError(
      503,
      'voice.breeze.format',
      `音频后处理失败${err ? `：${err}` : ''}`,
      '检查 config.json 的 socialV2.voice.ffmpegPath',
    );
  }
  return result.stdout;
}

function measureLevels(cfg, buf) {
  const out = spawnSync(cfg.ffmpegPath, ['-hide_banner', '-i', 'pipe:0', '-af', 'volumedetect', '-f', 'null', 'NUL'], {
    input: buf,
    maxBuffer: 8 * 1024 * 1024,
    windowsHide: true,
    encoding: 'utf8',
  });
  const text = String(out.stderr || '');
  const mean = text.match(/mean_volume:\s*(-?[\d.]+) dB/);
  const peak = text.match(/max_volume:\s*(-?[\d.]+) dB/);
  return {
    meanDb: mean ? Number(mean[1]) : null,
    peakDb: peak ? Number(peak[1]) : null,
  };
}

function postProcessWav(cfg, buf) {
  const post = cfg.post;
  if (!post.enabled) return { buf, ambience: 'off', ambienceLevel: 0, gainDb: 0 };

  const noiseKind = Math.random();
  let ambience = 'clean';
  let level = 0;
  if (noiseKind < 0.45) ambience = 'pink';
  else if (noiseKind < 0.7) ambience = 'brown';
  else if (noiseKind < 0.9) ambience = 'hum';
  if (ambience !== 'clean') {
    level = post.ambienceMinLevel + Math.random() * Math.max(0, post.ambienceMaxLevel - post.ambienceMinLevel);
  }

  // loudnorm 对几秒的短语音不可靠（会大幅压到很小），所以改成先量电平、再算固定增益。
  const measured = measureLevels(cfg, buf);
  let gainDb = post.gainDb;
  if (measured.meanDb != null) {
    gainDb += post.targetMeanDb - measured.meanDb;
  }
  // 峰值不物理限幅，改用 alimiter 兜住瞬态，这样整体听起来才够响。
  gainDb = Math.min(24, Math.max(-24, gainDb));

  const ambienceFilter =
    ambience === 'pink'
      ? `anoisesrc=color=pink:amplitude=${level.toFixed(4)}:duration=30`
      : ambience === 'brown'
        ? `anoisesrc=color=brown:amplitude=${level.toFixed(4)}:duration=30`
        : ambience === 'hum'
          ? `anoisesrc=color=pink:amplitude=${level.toFixed(4)}:duration=30,lowpass=f=200`
          : null;

  const limit = Math.min(1, Math.pow(10, post.peakCeilingDb / 20));
  const sampleRate = wavSampleRate(buf) || 24000;
  const nyquist = Math.floor(sampleRate / 2);
  const lowpass = Math.max(1000, Math.min(post.lowpass, nyquist - 800));
  const highpass = Math.min(post.highpass, Math.max(20, Math.floor(lowpass / 4)));
  const voiceChain = [
    // 音高微调：asetrate 变速又变调，再用 atempo 把时长拉回去，只留音高变化。
    ...(Math.abs(post.pitchSemitones) > 0.01
      ? [
          `asetrate=${Math.round(sampleRate * Math.pow(2, post.pitchSemitones / 12))}`,
          `aresample=${sampleRate}`,
          `atempo=${(1 / Math.pow(2, post.pitchSemitones / 12)).toFixed(4)}`,
        ]
      : []),
    `volume=${post.volume}`,
    `highpass=f=${highpass}`,
    `lowpass=f=${lowpass}`,
    'aecho=0.9:0.9:8:0.05',
    `volume=${gainDb.toFixed(2)}dB`,
    `alimiter=limit=${limit.toFixed(4)}:level=disabled`,
  ].join(',');

  const args = ['-hide_banner', '-loglevel', 'error', '-i', 'pipe:0'];
  const variants = [];
  if (ambienceFilter) {
    // 不同 ffmpeg 版本对 amix 的 normalize 参数支持不一致，按可用性依次退让。
    variants.push({
      ambience,
      build: (base) => {
        const a = base.concat(['-f', 'lavfi', '-i', ambienceFilter]);
        const f = `[0:a]${voiceChain}[voice];[1:a]volume=1.0[amb];[voice][amb]amix=inputs=2:duration=first:normalize=0[out]`;
        return { args: a.concat(['-filter_complex', f, '-map', '[out]']), filter: f };
      },
    });
    variants.push({
      ambience,
      build: (base) => {
        const a = base.concat(['-f', 'lavfi', '-i', ambienceFilter]);
        const f = `[0:a]${voiceChain}[voice];[1:a]volume=1.0[amb];[voice][amb]amix=inputs=2:duration=first,volume=2[out]`;
        return { args: a.concat(['-filter_complex', f, '-map', '[out]']), filter: f };
      },
    });
  }
  variants.push({
    ambience: 'clean',
    build: (base) => {
      const f = `[0:a]${voiceChain}[out]`;
      return { args: base.concat(['-filter_complex', f, '-map', '[out]']), filter: f };
    },
  });

  const tail = ['-ar', '24000', '-ac', '1', '-c:a', 'pcm_s16le', '-f', 'wav', 'pipe:1'];
  let lastError = null;
  for (const variant of variants) {
    const built = variant.build(args);
    try {
      const out = runFfmpeg(cfg, built.args.concat(tail), buf);
      return {
        buf: Buffer.isBuffer(out) ? out : Buffer.from(out),
        ambience: variant.ambience,
        ambienceLevel: level,
        gainDb: Number(gainDb.toFixed(2)),
      };
    } catch (error) {
      lastError = error;
    }
  }
  log(`后处理失败，直接用原始音频：${lastError?.message ?? lastError}`);
  return { buf, ambience: 'failed', ambienceLevel: 0, gainDb: 0 };
}

async function synthesize(cfg, text, voiceId) {
  const token = readToken();
  if (!token) {
    throw codedError(
      503,
      'voice.breeze.unconfigured',
      '没配置 BreezeBlue API key',
      '把 brz_… 写进 state/breeze-token（或设环境变量 BREEZE_API_KEY）',
    );
  }

  const body = {
    text,
    model_id: cfg.model,
    language_code: cfg.language,
    instructions: cfg.instructions,
    voice_settings: { guidance_scale: cfg.guidanceScale, speed: cfg.speed },
  };

  async function call(format) {
    const url = `${UPSTREAM}/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=${format}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'xi-api-key': token, 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!res.ok) {
        let payload = null;
        try {
          payload = await res.json();
        } catch {
          payload = null;
        }
        throw mapUpstreamError(res.status, payload);
      }
      const arrayBuffer = await res.arrayBuffer();
      return {
        buf: Buffer.from(arrayBuffer),
        historyId: res.headers.get('history-item-id') || '',
        format,
      };
    } catch (error) {
      if (error?.name === 'AbortError') {
        throw codedError(
          503,
          'voice.breeze.timeout',
          `BreezeBlue 合成超时（${Math.round(cfg.timeoutMs / 1000)}s）`,
          '把 config.json 的 breeze.timeoutMs 调大，或缩短文本',
        );
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  let result;
  try {
    result = await call('wav_24000');
  } catch (error) {
    if (error?.code === 'voice.breeze.bad-request') {
      result = await call('wav');
    } else {
      throw error;
    }
  }

  if (!isRiffWav(result.buf)) {
    const converted = runFfmpeg(
      cfg,
      ['-hide_banner', '-loglevel', 'error', '-i', 'pipe:0', '-ar', '24000', '-ac', '1', '-c:a', 'pcm_s16le', '-f', 'wav', 'pipe:1'],
      result.buf,
    );
    result.buf = Buffer.isBuffer(converted) ? converted : Buffer.from(converted);
  }

  return { ...result, voiceId };
}

function jsonBody(res, status, payload) {
  const text = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(text),
  });
  res.end(text);
}

function readBody(req, limit = 4 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('请求体太大'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

const cfgCache = { at: 0, value: null };
function cfgNow() {
  const now = Date.now();
  if (cfgCache.value && now - cfgCache.at < 2000) return cfgCache.value;
  cfgCache.value = readCfg();
  cfgCache.at = now;
  return cfgCache.value;
}

async function handleSpeak(req, res) {
  let body;
  try {
    const buf = await readBody(req);
    body = buf.length ? JSON.parse(buf.toString('utf8')) : {};
  } catch (error) {
    return jsonBody(res, 400, { ok: false, code: 'BAD_BODY', detail: String(error?.message || '读取请求体失败') });
  }

  const cfg = cfgNow();
  const text = String(body.text ?? '').trim();
  if (!text) return jsonBody(res, 400, { ok: false, code: 'EMPTY_TEXT', detail: '要合成的内容是空的' });
  if (text.length > cfg.maxChars) {
    return jsonBody(res, 400, {
      ok: false,
      code: 'TEXT_TOO_LONG',
      detail: `要说的话最长 ${cfg.maxChars} 字（收到 ${text.length}）`,
    });
  }

  const voiceId = voiceFor(cfg, body.voice || body.character || cfg.voice);
  const cost = creditsFor(text);
  const { all, day, row } = usageToday();
  if (cfg.maxCreditsPerDay > 0 && row.credits + cost > cfg.maxCreditsPerDay) {
    return jsonBody(res, 503, {
      ok: false,
      code: 'DAILY_CREDIT_CAP',
      detail: `今日 BreezeBlue 额度用尽（已用 ${row.credits}/${cfg.maxCreditsPerDay} credits，这条要 ${cost}）`,
      hint: '改 config.json 的 socialV2.voice.tts.breeze.maxCreditsPerDay，或等明天重置；期间会回落到本地音色',
    });
  }

  let synth;
  try {
    synth = await synthesize(cfg, text, voiceId);
  } catch (error) {
    const status = Number(error?.status) || 503;
    log(`合成失败 ${error?.code ?? ''} ${error?.message ?? error}`);
    return jsonBody(res, status, {
      ok: false,
      code: error?.code || 'voice.breeze.upstream',
      detail: error?.detail || String(error?.message || error),
      hint: error?.hint || '',
    });
  }

  const processed = postProcessWav(cfg, synth.buf);

  all[day] = {
    chars: (row.chars || 0) + text.length,
    credits: (row.credits || 0) + cost,
    requests: (row.requests || 0) + 1,
  };
  writeUsage(all);

  const durationMs = wavDurationMs(processed.buf) || wavDurationMs(synth.buf);
  log(
    `合成 ${text.length} 字 → ${processed.buf.length} 字节 / ${durationMs}ms / ${cost} credits / voice=${voiceId} / ambience=${processed.ambience}`,
  );

  res.writeHead(200, {
    'content-type': 'audio/wav',
    'content-length': processed.buf.length,
    'x-duration-ms': String(durationMs),
    'x-cached': '0',
    'x-voice': voiceId,
    'x-provider': 'breeze',
    'x-credits': String(cost),
    'x-credits-today': String(all[day].credits),
    'x-ambience': processed.ambience,
  });
  res.end(processed.buf);
}

function handleHealth(res) {
  const cfg = cfgNow();
  const { day, row } = usageToday();
  jsonBody(res, 200, {
    ok: true,
    provider: 'breeze',
    upstream: UPSTREAM,
    configured: Boolean(readToken()),
    voice: cfg.voice,
    voiceAlt: cfg.voiceAlt,
    model: cfg.model,
    language: cfg.language,
    maxChars: cfg.maxChars,
    maxCreditsPerDay: cfg.maxCreditsPerDay,
    creditsToday: row.credits || 0,
    requestsToday: row.requests || 0,
    day,
    post: cfg.post,
    tokenFile: TOKEN_FILE,
  });
}

function handleVoices(res) {
  const cfg = cfgNow();
  jsonBody(res, 200, {
    ok: true,
    voices: [
      { id: cfg.voice, name: '大肥鱼（机灵版）', character: '大肥鱼', default: true },
      { id: cfg.voiceAlt, name: '大肥鱼（迷糊版）', character: '迷糊', default: false },
    ],
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://127.0.0.1');
  try {
    if (req.method === 'GET' && url.pathname === '/health') return handleHealth(res);
    if (req.method === 'GET' && url.pathname === '/v1/voices') return handleVoices(res);
    if (req.method === 'POST' && url.pathname === '/v1/speak/file') return await handleSpeak(req, res);
    return jsonBody(res, 404, {
      ok: false,
      code: 'NOT_FOUND',
      detail: `没有这个接口：${req.method} ${url.pathname}`,
    });
  } catch (error) {
    log(`请求出错：${error?.message ?? error}`);
    return jsonBody(res, 500, { ok: false, code: 'INTERNAL', detail: String(error?.message || error) });
  }
});

const port = Number(argOf('port', 8767));
const host = String(argOf('host', '127.0.0.1'));

fs.mkdirSync(TMP_DIR, { recursive: true });
server.listen(port, host, () => {
  const cfg = cfgNow();
  log(`listening ${host}:${port} · voice=${cfg.voice} · configured=${Boolean(readToken())}`);
  if (!readToken()) log(`没配置 API key：把 brz_… 写进 ${TOKEN_FILE}`);
});
