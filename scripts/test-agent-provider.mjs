#!/usr/bin/env node
/**
 * provider.js 的独立测试：node scripts/test-agent-provider.mjs
 * 纯 Node，无框架；用 node:http 起本地假服务器（随机端口），测试结束关闭。
 */
import assert from 'node:assert/strict';
import http from 'node:http';
import { resolveAgentEndpointConfig, streamChatCompletion } from '../src/agent/provider.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// 环境变量隔离，避免真实 Key / baseUrl 影响断言
const ENV_KEYS = ['SURFCORE_AGENT_BASE_URL', 'DEEPSEEK_API_KEY', 'TEST_AGENT_API_KEY'];
const savedEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
const clearEnv = () => {
  for (const key of ENV_KEYS) delete process.env[key];
};
const restoreEnv = () => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
};
clearEnv();

const sse = (obj) => `data: ${JSON.stringify(obj)}\n\n`;

async function readRequestBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

const captured = { sse: null, json: null };

const server = http.createServer(async (req, res) => {
  res.on('error', () => {});
  let path = '';
  try {
    path = new URL(req.url, 'http://127.0.0.1').pathname;

    if (path === '/sse') {
      captured.sse = { headers: req.headers, body: JSON.parse(await readRequestBody(req)) };
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache' });
      const chunks = [
        sse({ model: 'fake-model', choices: [{ index: 0, delta: { reasoning_content: '先想一想' }, finish_reason: null }] }),
        sse({ choices: [{ index: 0, delta: { content: '你好，' }, finish_reason: null }] }),
        sse({ choices: [{ index: 0, delta: { content: '世界！' }, finish_reason: null }] }),
        sse({
          choices: [{
            index: 0,
            delta: {
              tool_calls: [{
                index: 0,
                id: 'call_abc',
                type: 'function',
                function: { name: 'get_', arguments: '{"city":"北' },
              }],
            },
            finish_reason: null,
          }],
        }),
        sse({
          choices: [{
            index: 0,
            delta: { tool_calls: [{ index: 0, function: { name: 'weather', arguments: '京"}' } }] },
            finish_reason: null,
          }],
        }),
        sse({ choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] }),
        sse({
          choices: [],
          usage: {
            prompt_tokens: 100,
            completion_tokens: 20,
            prompt_tokens_details: { cached_tokens: 40, cache_creation_tokens: 7 },
            completion_tokens_details: { reasoning_tokens: 5 },
          },
        }),
        'data: [DONE]\n\n',
      ];
      for (const chunk of chunks) {
        if (res.writableEnded || res.destroyed) break;
        res.write(chunk);
        await sleep(5);
      }
      res.end();
      return;
    }

    if (path === '/json') {
      captured.json = { headers: req.headers, body: JSON.parse(await readRequestBody(req)) };
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({
        id: 'chatcmpl-json',
        model: 'fake-json',
        choices: [{
          index: 0,
          message: {
            role: 'assistant',
            content: 'JSON 回退内容',
            reasoning_content: 'JSON 思考',
            tool_calls: [{ id: 'call_json', type: 'function', function: { name: 'lookup', arguments: '{"q":"abc"}' } }],
          },
          finish_reason: 'tool_calls',
        }],
        usage: {
          prompt_tokens: 10,
          completion_tokens: 4,
          prompt_tokens_details: { cached_tokens: 0 },
          completion_tokens_details: { reasoning_tokens: 1 },
        },
      }));
      return;
    }

    if (path === '/error') {
      await readRequestBody(req);
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: { message: '上游炸了：' + 'x'.repeat(900), code: 'boom' } }));
      return;
    }

    if (path === '/malformed') {
      await readRequestBody(req);
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.end(
        sse({
          choices: [{
            index: 0,
            delta: { tool_calls: [{ index: 0, id: 'call_bad', function: { name: 'broken', arguments: '{"city":' } }] },
            finish_reason: null,
          }],
        })
        + sse({ choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] })
        + 'data: [DONE]\n\n',
      );
      return;
    }

    if (path === '/no-done') {
      await readRequestBody(req);
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.end(sse({ choices: [{ index: 0, delta: { content: '没有 DONE 也要结束' }, finish_reason: 'stop' }] }));
      return;
    }

    if (path === '/stream-error') {
      await readRequestBody(req);
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.write(sse({ choices: [{ index: 0, delta: { content: '前半段' }, finish_reason: null }] }));
      await sleep(5);
      res.write('event: error\ndata: {"message":"上游过载，请稍后重试"}\n\n');
      res.end();
      return;
    }

    if (path === '/slow') {
      await readRequestBody(req);
      await sleep(160);
      try {
        if (!res.writableEnded && !res.destroyed) {
          res.writeHead(200, { 'Content-Type': 'text/event-stream' });
          res.end('data: [DONE]\n\n');
        }
      } catch {
        // 客户端提前超时断开
      }
      return;
    }

    if (path === '/abort') {
      await readRequestBody(req);
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.write(sse({ choices: [{ index: 0, delta: { content: '开始' }, finish_reason: null }] }));
      const ping = setInterval(() => {
        if (res.writableEnded || res.destroyed) {
          clearInterval(ping);
          return;
        }
        try {
          res.write(': ping\n\n');
        } catch {
          clearInterval(ping);
        }
      }, 20);
      req.on('close', () => clearInterval(ping));
      res.on('close', () => clearInterval(ping));
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('not found');
  } catch (err) {
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain' });
    if (!res.writableEnded) res.end(String(err?.stack || err));
  }
});

await new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(0, '127.0.0.1', resolve);
});
const baseUrl = `http://127.0.0.1:${server.address().port}`;

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

test('resolveAgentEndpointConfig：默认值、baseUrl/chatUrl、apiKey 优先级、anthropic 报错', () => {
  clearEnv();

  const defaults = resolveAgentEndpointConfig({});
  assert.equal(defaults.baseUrl, 'https://api.deepseek.com');
  assert.equal(defaults.chatUrl, 'https://api.deepseek.com/chat/completions');
  assert.equal(defaults.apiKey, '');
  assert.equal(defaults.model, 'deepseek-chat');
  assert.equal(defaults.reasoningEffort, '');
  assert.equal(defaults.apiKeyEnv, 'DEEPSEEK_API_KEY');
  assert.equal(defaults.provider, 'deepseek');

  // baseUrl 去尾斜杠，chatUrl 自动补全
  const v1 = resolveAgentEndpointConfig({ agent: { baseUrl: 'https://api.deepseek.com/v1/' } });
  assert.equal(v1.baseUrl, 'https://api.deepseek.com/v1');
  assert.equal(v1.chatUrl, 'https://api.deepseek.com/v1/chat/completions');

  // baseUrl 已是 /chat/completions 时不重复拼接
  const full = resolveAgentEndpointConfig({ agent: { baseUrl: 'https://proxy.test/v1/chat/completions/' } });
  assert.equal(full.baseUrl, 'https://proxy.test/v1/chat/completions');
  assert.equal(full.chatUrl, 'https://proxy.test/v1/chat/completions');

  // 显式 chatUrl 优先
  const explicit = resolveAgentEndpointConfig({
    agent: { baseUrl: 'https://a.test/', chatUrl: 'https://b.test/custom/chat' },
  });
  assert.equal(explicit.baseUrl, 'https://a.test');
  assert.equal(explicit.chatUrl, 'https://b.test/custom/chat');

  // baseUrl 环境变量兜底
  process.env.SURFCORE_AGENT_BASE_URL = 'https://env.example/v1/';
  const envBase = resolveAgentEndpointConfig({ agent: {} });
  assert.equal(envBase.baseUrl, 'https://env.example/v1');
  assert.equal(envBase.chatUrl, 'https://env.example/v1/chat/completions');
  delete process.env.SURFCORE_AGENT_BASE_URL;

  // apiKey：overrides.apiKey → 环境变量 → agent.apiKey
  process.env.DEEPSEEK_API_KEY = 'env-key';
  assert.equal(resolveAgentEndpointConfig({ agent: { apiKey: 'agent-key' } }).apiKey, 'env-key');
  assert.equal(
    resolveAgentEndpointConfig({ agent: { apiKey: 'agent-key' } }, { apiKey: 'override-key' }).apiKey,
    'override-key',
  );
  delete process.env.DEEPSEEK_API_KEY;
  assert.equal(resolveAgentEndpointConfig({ agent: { apiKey: 'agent-key' } }).apiKey, 'agent-key');
  assert.equal(resolveAgentEndpointConfig({ agent: {} }).apiKey, '');

  process.env.TEST_AGENT_API_KEY = 'custom-env-key';
  const customEnv = resolveAgentEndpointConfig({ agent: { apiKeyEnv: 'TEST_AGENT_API_KEY', apiKey: 'agent-key' } });
  assert.equal(customEnv.apiKeyEnv, 'TEST_AGENT_API_KEY');
  assert.equal(customEnv.apiKey, 'custom-env-key');
  delete process.env.TEST_AGENT_API_KEY;

  // model / reasoningEffort：overrides → agent → dsh → 默认
  const fromDsh = resolveAgentEndpointConfig({ dsh: { model: 'dsh-model', reasoningEffort: 'high', provider: 'dsh-provider' } });
  assert.equal(fromDsh.model, 'dsh-model');
  assert.equal(fromDsh.reasoningEffort, 'high');
  const fromAgent = resolveAgentEndpointConfig({
    agent: { model: 'agent-model', reasoningEffort: 'low', provider: 'agent-provider' },
    dsh: { model: 'dsh-model', reasoningEffort: 'high', provider: 'dsh-provider' },
  });
  assert.equal(fromAgent.model, 'agent-model');
  assert.equal(fromAgent.reasoningEffort, 'low');
  assert.equal(fromAgent.provider, 'agent-provider');
  const fromOverrides = resolveAgentEndpointConfig(
    { agent: { model: 'agent-model', reasoningEffort: 'low' }, dsh: { model: 'dsh-model', reasoningEffort: 'high' } },
    { model: 'ov-model', reasoningEffort: 'medium' },
  );
  assert.equal(fromOverrides.model, 'ov-model');
  assert.equal(fromOverrides.reasoningEffort, 'medium');

  // /anthropic 端点必须抛错并带 hint
  assert.throws(
    () => resolveAgentEndpointConfig({ agent: { baseUrl: 'https://gateway.example.com/anthropic/v1' } }),
    (err) => {
      assert.match(err.message, /OpenAI 兼容/);
      assert.match(err.message, /hint/i);
      assert.ok(err.hint && err.hint.length > 0);
      return true;
    },
  );
  assert.throws(
    () => resolveAgentEndpointConfig({
      agent: { baseUrl: 'https://gateway.example.com/anthropic/v1', chatUrl: 'https://gateway.example.com/v1/chat/completions' },
    }),
    /OpenAI 兼容/,
  );
});

test('SSE 流式：reasoning + 文本 + 分片 tool_call + usage + [DONE]', async () => {
  clearEnv();
  const deltas = [];
  const result = await streamChatCompletion({
    url: `${baseUrl}/sse`,
    apiKey: 'test-key',
    model: 'fake-model',
    messages: [{ role: 'user', content: '你好' }],
    tools: [{
      type: 'function',
      function: {
        name: 'get_weather',
        description: '查天气',
        parameters: { type: 'object', properties: { city: { type: 'string' } } },
      },
    }],
    reasoningEffort: 'high',
    headers: { 'X-Custom-Header': 'custom-value' },
    onDelta(event) {
      deltas.push(event);
      // 回调抛错不能中断解析
      if (event.type === 'reasoning') throw new Error('onDelta 故意抛错');
    },
  });

  assert.deepEqual(result, {
    ok: true,
    text: '你好，世界！',
    reasoning: '先想一想',
    toolCalls: [{
      id: 'call_abc',
      name: 'get_weather',
      arguments: { city: '北京' },
      rawArguments: '{"city":"北京"}',
    }],
    finishReason: 'tool_calls',
    usage: { cacheMiss: 60, cacheHit: 40, cacheWrite: 7, output: 20, reasoning: 5 },
    model: 'fake-model',
  });

  assert.deepEqual(deltas, [
    { type: 'reasoning', text: '先想一想' },
    { type: 'text', text: '你好，' },
    { type: 'text', text: '世界！' },
    { type: 'tool_call', index: 0, id: 'call_abc', name: 'get_', argumentsDelta: '{"city":"北' },
    { type: 'tool_call', index: 0, name: 'weather', argumentsDelta: '京"}' },
  ]);

  assert.equal(captured.sse.body.stream, true);
  assert.deepEqual(captured.sse.body.stream_options, { include_usage: true });
  assert.equal(captured.sse.body.model, 'fake-model');
  assert.equal(captured.sse.body.reasoning_effort, 'high');
  assert.equal(captured.sse.body.tools.length, 1);
  assert.equal(captured.sse.body.tools[0].type, 'function');
  assert.equal(captured.sse.body.tools[0].function.name, 'get_weather');
  assert.equal(captured.sse.headers.authorization, 'Bearer test-key');
  assert.equal(captured.sse.headers['x-custom-header'], 'custom-value');
});

test('非流式 JSON 回退：message 字段与 usage', async () => {
  const deltas = [];
  const result = await streamChatCompletion({
    url: `${baseUrl}/json`,
    apiKey: 'test-key',
    model: 'fake-model',
    messages: [{ role: 'user', content: 'hi' }],
    onDelta: (event) => deltas.push(event),
  });

  assert.deepEqual(result, {
    ok: true,
    text: 'JSON 回退内容',
    reasoning: 'JSON 思考',
    toolCalls: [{ id: 'call_json', name: 'lookup', arguments: { q: 'abc' }, rawArguments: '{"q":"abc"}' }],
    finishReason: 'tool_calls',
    usage: { cacheMiss: 10, cacheHit: 0, cacheWrite: 0, output: 4, reasoning: 1 },
    model: 'fake-json',
  });
  assert.deepEqual(deltas, [
    { type: 'text', text: 'JSON 回退内容' },
    { type: 'reasoning', text: 'JSON 思考' },
    { type: 'tool_call', index: 0, id: 'call_json', name: 'lookup', argumentsDelta: '{"q":"abc"}' },
  ]);
  assert.equal(captured.json.body.stream, true);
  assert.deepEqual(captured.json.body.stream_options, { include_usage: true });
  assert.equal(Object.hasOwn(captured.json.body, 'tools'), false);
  assert.equal(Object.hasOwn(captured.json.body, 'reasoning_effort'), false);
});

test('HTTP 500：错误含状态码、LLM_HTTP_500 与 body 摘要（≤500 字）', async () => {
  await assert.rejects(
    () => streamChatCompletion({ url: `${baseUrl}/error`, apiKey: 'test-key', model: 'fake-model', messages: [] }),
    (err) => {
      assert.equal(err.code, 'LLM_HTTP_500');
      assert.equal(err.status, 500);
      assert.match(err.message, /HTTP 500/);
      assert.match(err.message, /LLM_HTTP_500/);
      assert.match(err.message, /上游炸了/);
      assert.ok(!err.message.includes('x'.repeat(600)), 'body 摘要应截断');
      assert.ok(err.bodySummary.length <= 500);
      assert.ok(err.hint);
      return true;
    },
  );
});

test('tool_call 参数 JSON 解析失败：保留 raw 字符串与 argumentsParseError', async () => {
  const result = await streamChatCompletion({
    url: `${baseUrl}/malformed`,
    apiKey: 'k',
    model: 'm',
    messages: [],
  });
  assert.equal(result.ok, true);
  assert.equal(result.toolCalls.length, 1);
  assert.equal(result.toolCalls[0].id, 'call_bad');
  assert.equal(result.toolCalls[0].name, 'broken');
  assert.equal(result.toolCalls[0].arguments, '{"city":');
  assert.equal(result.toolCalls[0].rawArguments, '{"city":');
  assert.equal(typeof result.argumentsParseError, 'string');
  assert.ok(result.argumentsParseError.length > 0);
  assert.equal(result.finishReason, 'tool_calls');
});

test('SSE 没有 [DONE] 就结束：正常返回且 usage 全 0', async () => {
  const result = await streamChatCompletion({
    url: `${baseUrl}/no-done`,
    apiKey: 'k',
    model: 'm',
    messages: [],
  });
  assert.equal(result.text, '没有 DONE 也要结束');
  assert.equal(result.finishReason, 'stop');
  assert.deepEqual(result.usage, { cacheMiss: 0, cacheHit: 0, cacheWrite: 0, output: 0, reasoning: 0 });
  assert.equal(result.model, 'm');
});

test('SSE error 事件：抛 LLM_STREAM_ERROR 且 message 说明', async () => {
  const seen = [];
  await assert.rejects(
    () => streamChatCompletion({
      url: `${baseUrl}/stream-error`,
      apiKey: 'k',
      model: 'm',
      messages: [],
      onDelta: (event) => seen.push(event),
    }),
    (err) => {
      assert.equal(err.code, 'LLM_STREAM_ERROR');
      assert.match(err.message, /上游过载/);
      assert.match(err.message, /error/i);
      assert.ok(err.hint);
      return true;
    },
  );
  assert.deepEqual(seen, [{ type: 'text', text: '前半段' }]);
});

test('超时：抛 LLM_TIMEOUT', async () => {
  await assert.rejects(
    () => streamChatCompletion({ url: `${baseUrl}/slow`, apiKey: 'k', model: 'm', messages: [], timeoutMs: 40 }),
    (err) => {
      assert.equal(err.code, 'LLM_TIMEOUT');
      assert.match(err.message, /超时/);
      assert.ok(err.hint);
      return true;
    },
  );
});

test('调用方 AbortSignal.timeout：同样归为 LLM_TIMEOUT', async () => {
  await assert.rejects(
    () => streamChatCompletion({
      url: `${baseUrl}/slow`,
      apiKey: 'k',
      model: 'm',
      messages: [],
      signal: AbortSignal.timeout(30),
    }),
    (err) => {
      assert.equal(err.code, 'LLM_TIMEOUT');
      assert.match(err.message, /超时/);
      assert.ok(err.hint);
      return true;
    },
  );
});

test('调用方 abort：流中途取消抛 LLM_ABORTED', async () => {
  const controller = new AbortController();
  const seen = [];
  await assert.rejects(
    () => streamChatCompletion({
      url: `${baseUrl}/abort`,
      apiKey: 'k',
      model: 'm',
      messages: [],
      signal: controller.signal,
      onDelta(event) {
        seen.push(event);
        if (event.type === 'text') controller.abort();
      },
    }),
    (err) => {
      assert.equal(err.code, 'LLM_ABORTED');
      assert.match(err.message, /取消/);
      return true;
    },
  );
  assert.deepEqual(seen, [{ type: 'text', text: '开始' }]);
});

let passed = 0;
let failed = 0;
try {
  for (const { name, fn } of tests) {
    try {
      await fn();
      passed += 1;
      console.log(`✓ ${name}`);
    } catch (err) {
      failed += 1;
      console.error(`✗ ${name}`);
      console.error(err?.stack || err);
    }
  }
} finally {
  restoreEnv();
  server.closeAllConnections?.();
  await new Promise((resolve) => server.close(() => resolve()));
}

console.log(`\n${passed} passed, ${failed} failed（共 ${tests.length} 项）`);
if (failed > 0) process.exitCode = 1;
