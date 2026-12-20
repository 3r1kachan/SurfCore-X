/**
 * 独立 agent 的模型调用层：只依赖 Node 22+ 自带的 fetch / AbortSignal，不引入第三方 SDK。
 * 只实现 OpenAI 兼容的 /chat/completions（SSE 流式 + 非流式 JSON 回退）。
 */

const DEFAULT_BASE_URL = 'https://api.deepseek.com';
const DEFAULT_API_KEY_ENV = 'DEEPSEEK_API_KEY';
const DEFAULT_MODEL = 'deepseek-chat';
const DEFAULT_TIMEOUT_MS = 120000;
const BODY_SUMMARY_LIMIT = 500;

function makeError(message, code, extra = {}) {
  const err = new Error(message);
  err.code = code;
  err.isLlmError = true;
  for (const key of Object.keys(extra)) {
    if (extra[key] !== undefined) err[key] = extra[key];
  }
  return err;
}

function isLlmError(err) {
  return Boolean(err && err.isLlmError === true);
}

/** 截断长文本用于错误信息；结果长度不超过 limit。 */
function truncateForLog(value, limit) {
  const text = String(value ?? '');
  if (text.length <= limit) return text;
  return limit > 1 ? `${text.slice(0, limit - 1)}…` : text.slice(0, limit);
}

function summarizeBody(body) {
  return truncateForLog(String(body ?? '').trim(), BODY_SUMMARY_LIMIT);
}

function emptyUsage() {
  return { cacheMiss: 0, cacheHit: 0, cacheWrite: 0, output: 0, reasoning: 0 };
}

function firstPositive(...values) {
  for (const value of values) {
    const n = Number(value);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return 0;
}

/**
 * 把各种 OpenAI 兼容 / 类 Anthropic 的 usage 归一化为记账用的五个字段。
 * 无效或没有可用数字时返回全 0。cacheMiss 优先按 prompt - cacheHit 计算。
 */
function normalizeUsage(raw) {
  const zero = emptyUsage();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return zero;

  const promptDetails = raw.prompt_tokens_details && typeof raw.prompt_tokens_details === 'object'
    ? raw.prompt_tokens_details
    : {};
  const inputDetails = raw.input_tokens_details && typeof raw.input_tokens_details === 'object'
    ? raw.input_tokens_details
    : {};
  const completionDetails = raw.completion_tokens_details && typeof raw.completion_tokens_details === 'object'
    ? raw.completion_tokens_details
    : {};
  const outputDetails = raw.output_tokens_details && typeof raw.output_tokens_details === 'object'
    ? raw.output_tokens_details
    : {};

  const prompt = firstPositive(
    raw.prompt_tokens,
    raw.input_tokens,
    raw.total_input_tokens,
    raw.promptTokenCount,
    raw.prompt_eval_count,
  );
  const cacheHit = firstPositive(
    promptDetails.cached_tokens,
    inputDetails.cached_tokens,
    raw.prompt_cache_hit_tokens,
    raw.cache_read_input_tokens,
    raw.cache_hit_tokens,
    raw.cached_tokens,
    raw.cache_read_tokens,
  );
  const cacheWrite = firstPositive(
    promptDetails.cache_creation_tokens,
    promptDetails.cache_write_tokens,
    raw.prompt_cache_write_tokens,
    raw.cache_creation_input_tokens,
    raw.cache_write_tokens,
    raw.cache_creation_tokens,
  );
  const output = firstPositive(
    raw.completion_tokens,
    raw.output_tokens,
    raw.total_output_tokens,
    raw.candidatesTokenCount,
    raw.eval_count,
  );
  const reasoning = firstPositive(
    completionDetails.reasoning_tokens,
    outputDetails.reasoning_tokens,
    raw.reasoning_tokens,
    raw.reasoning_output_tokens,
  );

  const explicitMiss = firstPositive(
    raw.prompt_cache_miss_tokens,
    raw.cache_miss_tokens,
    raw.cache_miss_input_tokens,
  );
  const cacheMiss = prompt > 0 ? Math.max(0, prompt - cacheHit) : explicitMiss;

  if (!cacheMiss && !cacheHit && !cacheWrite && !output && !reasoning) return zero;
  return { cacheMiss, cacheHit, cacheWrite, output, reasoning };
}

/** 合并请求头：不区分大小写覆盖，保留默认头的大小写写法。 */
function mergeHeaders(base, extra) {
  const result = { ...base };
  if (!extra) return result;

  let entries;
  if (typeof extra.entries === 'function' && typeof extra.get === 'function') {
    entries = Array.from(extra.entries());
  } else if (Array.isArray(extra)) {
    entries = extra;
  } else if (typeof extra === 'object') {
    entries = Object.entries(extra);
  } else {
    return result;
  }

  for (const [key, value] of entries) {
    if (value === undefined || value === null) continue;
    const lower = String(key).toLowerCase();
    for (const existing of Object.keys(result)) {
      if (existing.toLowerCase() === lower) delete result[existing];
    }
    result[key] = value;
  }
  return result;
}

function getResponseHeader(response, name) {
  const headers = response?.headers;
  if (!headers) return '';
  if (typeof headers.get === 'function') return headers.get(name) || '';
  const target = String(name).toLowerCase();
  if (typeof headers === 'object') {
    for (const key of Object.keys(headers)) {
      if (key.toLowerCase() === target) return headers[key] == null ? '' : String(headers[key]);
    }
  }
  return '';
}

/** 没有 AbortSignal.any 时的兜底。 */
function combineAbortSignals(signals) {
  const controller = new AbortController();
  for (const s of signals) {
    if (s.aborted) {
      controller.abort(s.reason);
      return controller.signal;
    }
    s.addEventListener('abort', () => controller.abort(s.reason), { once: true });
  }
  return controller.signal;
}

/**
 * 解析模型端点配置。apiKey 缺失时不抛错，由调用方在真正请求前决定如何处理。
 */
export function resolveAgentEndpointConfig(cfg, overrides = {}) {
  const safeCfg = cfg && typeof cfg === 'object' ? cfg : {};
  const agent = safeCfg.agent && typeof safeCfg.agent === 'object' ? safeCfg.agent : {};
  const dsh = safeCfg.dsh && typeof safeCfg.dsh === 'object' ? safeCfg.dsh : {};
  const ov = overrides && typeof overrides === 'object' ? overrides : {};

  let baseUrl = String(
    ov.baseUrl || agent.baseUrl || process.env.SURFCORE_AGENT_BASE_URL || DEFAULT_BASE_URL,
  ).trim().replace(/\/+$/, '');
  if (!baseUrl) baseUrl = DEFAULT_BASE_URL;

  // 只支持 OpenAI 兼容端点：Anthropic 路径直接给出可行动的提示
  if (baseUrl.toLowerCase().includes('/anthropic')) {
    const hint = '请把 agent.baseUrl 改为 OpenAI 兼容端点（例如 https://api.deepseek.com 或你的代理地址），不要使用 Anthropic 的 /anthropic 路径。';
    throw makeError(
      `不支持的模型端点：baseUrl 含 /anthropic（${baseUrl}），当前只支持 OpenAI 兼容的 /chat/completions 端点。hint：${hint}`,
      'LLM_ENDPOINT_UNSUPPORTED',
      { hint, baseUrl },
    );
  }

  const explicitChatUrl = typeof agent.chatUrl === 'string' ? agent.chatUrl.trim() : '';
  let chatUrl;
  if (explicitChatUrl) chatUrl = explicitChatUrl;
  else if (/\/chat\/completions\/?$/i.test(baseUrl)) chatUrl = baseUrl;
  else chatUrl = `${baseUrl}/chat/completions`;

  const apiKeyEnv = String(ov.apiKeyEnv || agent.apiKeyEnv || DEFAULT_API_KEY_ENV).trim() || DEFAULT_API_KEY_ENV;
  const pickKey = (...values) => {
    for (const value of values) {
      if (typeof value === 'string' && value.trim()) return value.trim();
    }
    return '';
  };
  const apiKey = pickKey(ov.apiKey, process.env[apiKeyEnv], agent.apiKey);

  const model = String(ov.model || agent.model || dsh.model || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
  const reasoningEffort = ov.reasoningEffort ?? agent.reasoningEffort ?? dsh.reasoningEffort ?? '';
  const provider = ov.provider || agent.provider || dsh.provider || 'deepseek';

  return { baseUrl, chatUrl, apiKey, model, reasoningEffort, apiKeyEnv, provider };
}

/**
 * 发起一次 OpenAI 兼容的 chat/completions 请求，兼容 SSE 流式与非流式 JSON。
 *
 * @param {object} options
 * @param {string} options.url 完整的 /chat/completions 地址
 * @param {string} [options.apiKey] 为空时不带 Authorization 头
 * @param {string} options.model
 * @param {Array} options.messages
 * @param {Array} [options.tools] 调用方已转换好的 OpenAI function 工具列表；为空时不传
 * @param {string} [options.reasoningEffort] 为空时不传 reasoning_effort
 * @param {AbortSignal} [options.signal] 调用方的取消信号
 * @param {(event: object) => void} [options.onDelta] 增量回调；抛错会被吞掉，不影响解析
 * @param {object|Headers} [options.headers] 额外请求头（可覆盖默认头）
 * @param {Function} [options.fetchImpl] 测试注入用，默认全局 fetch
 * @param {number} [options.timeoutMs] 整个请求（含读流）的超时，默认 120000
 */
export async function streamChatCompletion({
  url,
  apiKey,
  model,
  messages,
  tools,
  reasoningEffort,
  signal,
  onDelta,
  headers,
  fetchImpl = fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
} = {}) {
  const payload = {
    model,
    messages: messages ?? [],
    stream: true,
    stream_options: { include_usage: true },
  };
  if (Array.isArray(tools) && tools.length > 0) payload.tools = tools;
  if (reasoningEffort) payload.reasoning_effort = reasoningEffort;

  let requestHeaders = {
    'Content-Type': 'application/json',
    Accept: 'text/event-stream, application/json',
  };
  if (apiKey) requestHeaders = mergeHeaders(requestHeaders, { Authorization: `Bearer ${apiKey}` });
  requestHeaders = mergeHeaders(requestHeaders, headers);

  const requestBody = JSON.stringify(payload);
  const effectiveTimeout = Number.isFinite(Number(timeoutMs)) ? Number(timeoutMs) : DEFAULT_TIMEOUT_MS;

  // 超时与调用方取消信号合并；超时用 AbortSignal.timeout（不可用时退回定时器）
  let timeoutSignal = null;
  let timedOut = false;
  if (effectiveTimeout > 0) {
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
      timeoutSignal = AbortSignal.timeout(effectiveTimeout);
    } else {
      const timeoutController = new AbortController();
      const timer = setTimeout(() => {
        timeoutController.abort(new DOMException(`模型请求超时（${effectiveTimeout}ms）`, 'TimeoutError'));
      }, effectiveTimeout);
      if (typeof timer.unref === 'function') timer.unref();
      timeoutSignal = timeoutController.signal;
    }
    timeoutSignal.addEventListener('abort', () => { timedOut = true; }, { once: true });
  }
  const callerSignal = signal || null;
  let requestSignal;
  if (callerSignal && timeoutSignal) {
    requestSignal = typeof AbortSignal.any === 'function'
      ? AbortSignal.any([callerSignal, timeoutSignal])
      : combineAbortSignals([callerSignal, timeoutSignal]);
  } else {
    requestSignal = callerSignal || timeoutSignal || undefined;
  }

  const callerTimedOut = () => Boolean(
    callerSignal?.aborted && callerSignal.reason && callerSignal.reason.name === 'TimeoutError',
  );
  const isAborted = () => Boolean(timedOut || callerSignal?.aborted);
  const timeoutError = (cause) => {
    const timeoutDetail = timedOut
      ? `已超过 ${effectiveTimeout}ms 仍未完成。`
      : String(callerSignal?.reason?.message || '调用方传入的 timeout 信号已触发。');
    return makeError(
      `模型请求超时（LLM_TIMEOUT）：${timeoutDetail}`,
      'LLM_TIMEOUT',
      {
        hint: '可稍后重试；若端点响应慢，请调大 timeoutMs，并检查网络/代理。',
        cause,
        timeoutMs: timedOut ? effectiveTimeout : undefined,
      },
    );
  };
  const abortedError = (cause) => {
    const reason = callerSignal?.reason;
    const detail = reason && reason.name !== 'AbortError' && reason.message ? `：${reason.message}` : '';
    return makeError(`模型请求已取消${detail}`, 'LLM_ABORTED', { hint: '如需继续，请重新发起请求。', cause });
  };
  // 超时信号（自建或调用方传入的 AbortSignal.timeout）都归为 LLM_TIMEOUT，其余取消归为 LLM_ABORTED
  const abortFailure = (cause) => (timedOut || callerTimedOut() ? timeoutError(cause) : abortedError(cause));

  // —— 响应累积状态 ——
  let text = '';
  let reasoning = '';
  let responseModel = '';
  let finishReason = null;
  let usage = emptyUsage();
  const toolCallMap = new Map();
  let sawDone = false;
  let currentEvent = '';
  let leftover = '';
  let phase = 'request';

  const emit = (event) => {
    if (typeof onDelta !== 'function') return;
    try {
      const ret = onDelta(event);
      if (ret && typeof ret.catch === 'function') ret.catch(() => {});
    } catch {
      // onDelta 抛错不能中断解析
    }
  };

  const applyUsage = (raw) => {
    const normalized = normalizeUsage(raw);
    if (normalized.cacheMiss || normalized.cacheHit || normalized.cacheWrite || normalized.output || normalized.reasoning) {
      usage = normalized;
    }
  };

  const streamPayloadError = (data, rawText, fromEventError) => {
    let detail = '';
    let providerCode = '';
    if (fromEventError) {
      detail = rawText || '未知错误';
      try {
        const parsed = JSON.parse(rawText);
        const e = parsed?.error ?? parsed;
        if (e && typeof e === 'object') {
          if (e.message) detail = String(e.message);
          providerCode = e.code || e.type || '';
        }
      } catch {
        // data 本身不是 JSON 时，原文就是错误信息
      }
    } else {
      const e = data?.error ?? data ?? {};
      if (typeof e === 'string') detail = e;
      else if (e && typeof e === 'object') {
        detail = e.message || e.detail || e.type || JSON.stringify(e);
        providerCode = e.code || e.type || '';
      }
    }
    return makeError(
      `模型流中途返回错误${fromEventError ? '（SSE error 事件）' : ''}：${truncateForLog(detail, 300)}${providerCode ? `（${providerCode}）` : ''}`,
      'LLM_STREAM_ERROR',
      { hint: '上游模型服务报错，请稍后重试；若持续出现请检查模型名、额度与服务状态。', providerCode: providerCode || undefined },
    );
  };

  const applyToolCallDelta = (tc, fallbackIndex) => {
    if (!tc || typeof tc !== 'object') return;
    const rawIndex = tc.index;
    const index = rawIndex !== undefined && rawIndex !== null && Number.isFinite(Number(rawIndex))
      ? Number(rawIndex)
      : fallbackIndex;

    let entry = toolCallMap.get(index);
    if (!entry) {
      entry = { id: '', name: '', rawArguments: '' };
      toolCallMap.set(index, entry);
    }

    const fn = tc.function && typeof tc.function === 'object' ? tc.function : {};
    const idPart = typeof tc.id === 'string' ? tc.id : '';
    const namePart = typeof fn.name === 'string' && fn.name
      ? fn.name
      : (typeof tc.name === 'string' ? tc.name : '');
    let rawDelta;
    const rawArgsSource = fn.arguments !== undefined ? fn.arguments : tc.arguments;
    if (typeof rawArgsSource === 'string') rawDelta = rawArgsSource;
    else if (rawArgsSource !== undefined && rawArgsSource !== null && typeof rawArgsSource === 'object') {
      rawDelta = JSON.stringify(rawArgsSource);
    }

    const event = { type: 'tool_call', index };
    let hasPart = false;
    if (idPart) {
      if (!entry.id) entry.id = idPart;
      event.id = idPart;
      hasPart = true;
    }
    if (namePart) {
      entry.name += namePart;
      event.name = namePart;
      hasPart = true;
    }
    if (rawDelta) {
      entry.rawArguments += rawDelta;
      event.argumentsDelta = rawDelta;
      hasPart = true;
    }
    if (hasPart) emit(event);
  };

  const applyDelta = (delta) => {
    if (typeof delta.content === 'string' && delta.content.length > 0) {
      text += delta.content;
      emit({ type: 'text', text: delta.content });
    }

    let reasoningPart;
    if (typeof delta.reasoning_content === 'string') reasoningPart = delta.reasoning_content;
    else if (typeof delta.reasoning === 'string') reasoningPart = delta.reasoning; // 部分兼容实现用 reasoning 字段
    if (reasoningPart) {
      reasoning += reasoningPart;
      emit({ type: 'reasoning', text: reasoningPart });
    }

    if (Array.isArray(delta.tool_calls)) {
      delta.tool_calls.forEach((tc, position) => applyToolCallDelta(tc, position));
    }
  };

  const consumeChunk = (data) => {
    if (!data || typeof data !== 'object') return;
    if (Array.isArray(data)) {
      for (const item of data) consumeChunk(item);
      return;
    }
    if (data.type === 'error') throw streamPayloadError(data, '', false);
    if (data.error) throw streamPayloadError(data, '', false);
    if (typeof data.model === 'string' && data.model) responseModel = data.model;

    const choice = Array.isArray(data.choices) ? data.choices[0] : undefined;
    if (choice && typeof choice === 'object') {
      if (choice.usage) applyUsage(choice.usage);
      // 流式用 delta；非流式 JSON 用 message，两者字段形状相同
      const delta = choice.delta ?? choice.message;
      if (delta && typeof delta === 'object') applyDelta(delta);
      if (choice.finish_reason !== undefined && choice.finish_reason !== null) finishReason = choice.finish_reason;
    }
    if (data.usage) applyUsage(data.usage);
    if (data.finish_reason !== undefined && data.finish_reason !== null) finishReason = data.finish_reason;
  };

  const processSseLine = (rawLine) => {
    let line = rawLine;
    if (line.endsWith('\r')) line = line.slice(0, -1);
    if (line.charCodeAt(0) === 0xfeff) line = line.slice(1);
    if (!line) {
      if (currentEvent === 'error') {
        currentEvent = '';
        throw makeError('模型流中途报错（SSE error 事件未附带错误详情）。', 'LLM_STREAM_ERROR', {
          hint: '上游模型服务报错，请稍后重试。',
        });
      }
      currentEvent = '';
      return;
    }
    if (line.startsWith(':')) return; // SSE 注释 / keep-alive
    if (line.startsWith('event:')) {
      currentEvent = line.slice(6).trim();
      return;
    }
    if (!line.startsWith('data:')) return; // 忽略 id:/retry: 等字段

    const dataText = line.slice(5).trim();
    if (!dataText) return;
    if (currentEvent === 'error') {
      currentEvent = '';
      throw streamPayloadError(null, dataText, true);
    }
    if (dataText === '[DONE]') {
      sawDone = true;
      currentEvent = '';
      return;
    }

    let data;
    try {
      data = JSON.parse(dataText);
    } catch (err) {
      throw makeError(`模型流返回了无法解析的 data 行：${truncateForLog(dataText, 200)}`, 'LLM_STREAM_PARSE', {
        hint: '请确认端点支持 OpenAI 兼容的 SSE（每行 data: JSON）。',
        cause: err,
      });
    }
    currentEvent = '';
    consumeChunk(data);
  };

  const feedSseText = (chunk) => {
    leftover += chunk;
    let nl;
    while ((nl = leftover.indexOf('\n')) !== -1) {
      const line = leftover.slice(0, nl);
      leftover = leftover.slice(nl + 1);
      processSseLine(line);
      if (sawDone) return;
    }
  };

  const finishSse = () => {
    if (sawDone) return;
    if (leftover) {
      const line = leftover;
      leftover = '';
      processSseLine(line);
    }
    if (!sawDone && currentEvent === 'error') {
      currentEvent = '';
      throw makeError('模型流中途报错（SSE error 事件未附带错误详情）。', 'LLM_STREAM_ERROR', {
        hint: '上游模型服务报错，请稍后重试。',
      });
    }
  };

  const consumeSseRawText = (raw) => {
    for (const line of raw.split('\n')) {
      processSseLine(line);
      if (sawDone) break;
    }
    finishSse();
  };

  const consumeJsonText = (raw) => {
    let data;
    try {
      data = JSON.parse(raw);
    } catch (err) {
      // content-type 标错时，按内容再尝试一次 SSE
      if (/^(?:data:|event:)/m.test(raw.trimStart())) {
        consumeSseRawText(raw);
        return;
      }
      throw makeError(`模型响应不是合法 JSON：${truncateForLog(raw, 200)}`, 'LLM_BAD_JSON', {
        hint: '请确认端点返回 OpenAI 兼容的 JSON 或 SSE。',
        cause: err,
      });
    }
    consumeChunk(data);
  };

  const buildResult = () => {
    const indices = Array.from(toolCallMap.keys()).sort((a, b) => a - b);
    const toolCalls = [];
    let parseErrorSummary = '';
    for (const index of indices) {
      const entry = toolCallMap.get(index);
      const rawArguments = entry.rawArguments;
      let args;
      let parseError = '';
      if (rawArguments.trim() === '') {
        // 无参工具常见空字符串，按空对象处理，不算解析失败
        args = {};
      } else {
        try {
          const parsed = JSON.parse(rawArguments);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            args = parsed;
          } else {
            args = rawArguments;
            parseError = `tool_call[${index}]（${entry.name || '未命名'}）的参数不是 JSON 对象`;
          }
        } catch (err) {
          args = rawArguments;
          parseError = `tool_call[${index}]（${entry.name || '未命名'}）参数 JSON 解析失败：${err?.message || err}`;
        }
      }
      if (parseError) {
        parseErrorSummary = parseErrorSummary ? `${parseErrorSummary}; ${parseError}` : parseError;
      }
      toolCalls.push({ id: entry.id, name: entry.name, arguments: args, rawArguments });
    }
    const result = {
      ok: true,
      text,
      reasoning,
      toolCalls,
      finishReason,
      usage,
      model: responseModel || model || '',
    };
    if (parseErrorSummary) result.argumentsParseError = parseErrorSummary;
    return result;
  };

  try {
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: requestHeaders,
      body: requestBody,
      signal: requestSignal,
    });
    phase = 'stream';

    const status = Number(response?.status) || 0;
    const ok = typeof response?.ok === 'boolean' ? response.ok : status >= 200 && status < 300;
    if (!ok) {
      let rawErrorBody = '';
      try {
        rawErrorBody = await response.text();
      } catch (readErr) {
        if (isAborted()) throw abortFailure(readErr);
      }
      const summary = summarizeBody(rawErrorBody);
      const code = `LLM_HTTP_${status}`;
      throw makeError(
        `模型接口返回 HTTP ${status}（${code}）：${summary || '（空响应体）'}`,
        code,
        {
          status,
          bodySummary: summary,
          hint: '请检查 API Key、模型名、请求参数与端点地址；非 2xx 表示上游拒绝了这次请求。',
        },
      );
    }

    const readAllText = async () => {
      try {
        return await response.text();
      } catch (err) {
        if (isAborted()) throw abortFailure(err);
        throw makeError(`读取模型响应失败：${err?.message || err}`, 'LLM_STREAM_ERROR', {
          hint: '响应流中断，请重试。',
          cause: err,
        });
      }
    };

    const contentType = getResponseHeader(response, 'content-type').toLowerCase();
    const isSse = contentType.includes('text/event-stream');
    const isJson = contentType.includes('application/json') || contentType.includes('+json');

    if (isJson) {
      consumeJsonText(await readAllText());
    } else if (isSse) {
      const reader = response.body && typeof response.body.getReader === 'function'
        ? response.body.getReader()
        : null;
      if (reader) {
        const textDecoder = new TextDecoder();
        try {
          while (!sawDone) {
            const { value, done } = await reader.read();
            if (done) break;
            if (value) feedSseText(textDecoder.decode(value, { stream: true }));
          }
        } finally {
          if (sawDone) {
            try { await reader.cancel(); } catch { /* 已经结束 */ }
          }
          try { reader.releaseLock(); } catch { /* 忽略 */ }
        }
        if (!sawDone) {
          const tail = textDecoder.decode();
          if (tail) feedSseText(tail);
          finishSse();
        }
      } else {
        consumeSseRawText(await readAllText());
      }
    } else {
      // 未知或缺失 content-type：按内容嗅探（有些代理会标错）
      const raw = await readAllText();
      const trimmed = raw.trimStart();
      if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        consumeJsonText(raw);
      } else if (/^(?:data:|event:|:)/m.test(trimmed)) {
        consumeSseRawText(raw);
      } else if (trimmed) {
        throw makeError(
          `模型响应格式无法识别（content-type: ${contentType || '未知'}）：${truncateForLog(raw, 200)}`,
          'LLM_BAD_RESPONSE',
          { hint: '请确认端点返回 OpenAI 兼容的 JSON 或 SSE。' },
        );
      }
    }

    return buildResult();
  } catch (err) {
    if (isLlmError(err)) throw err;
    if (timedOut || callerTimedOut()) throw timeoutError(err);
    if (isAborted()) throw abortedError(err);
    if (phase === 'stream') {
      throw makeError(`模型响应流中断：${err?.message || err}`, 'LLM_STREAM_ERROR', {
        hint: '响应流在中途断开，可重试；若频繁出现请检查网络或代理。',
        cause: err,
      });
    }
    throw makeError(`模型请求失败：${err?.message || err}`, 'LLM_NETWORK_ERROR', {
      hint: '请检查 baseUrl、网络连接与代理设置后重试。',
      cause: err,
    });
  }
}
