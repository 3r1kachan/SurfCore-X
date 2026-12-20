// 独立模式（LocalAgentClient）端到端自测：本地假 OpenAI 兼容 SSE 服务 + 复制一份 agent-presets。
// 覆盖：首轮文本对话、带 tool_call 的两步回合（工具失败也回补）、无 API Key 的失败可见路径、状态落盘。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { LocalAgentClient } from '../src/agent/local-client.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..');

function sse(res, chunks) {
  res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8' });
  for (const chunk of chunks) res.write(`data: ${JSON.stringify(chunk)}\n\n`);
  res.write('data: [DONE]\n\n');
  res.end();
}

function textReply(text) {
  return [
    { choices: [{ index: 0, delta: { role: 'assistant', content: text }, finish_reason: null }] },
    { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], usage: { prompt_tokens: 12, completion_tokens: 4 } },
  ];
}

function toolCallReply() {
  return [
    { choices: [{ index: 0, delta: { role: 'assistant', tool_calls: [{ index: 0, id: 'call_1', type: 'function', function: { name: 'mcp__fs__read', arguments: '{"path":"README.md"}' } }] }, finish_reason: 'tool_calls' }] },
    { choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] },
  ];
}

async function main() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-local-agent-'));
  try {
    fs.mkdirSync(path.join(tmp, 'dsh'), { recursive: true });
    fs.cpSync(path.join(REPO, 'dsh', 'agent-presets'), path.join(tmp, 'dsh', 'agent-presets'), { recursive: true });

    const requests = [];
    const server = http.createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => { raw += c; });
      req.on('end', () => {
        let body = {};
        try { body = JSON.parse(raw); } catch { /* 非 JSON 也记录 */ }
        requests.push({ url: req.url, headers: req.headers, body });
        const n = requests.length;
        if (n === 1) return sse(res, textReply('你好呀，我是测试模型'));
        if (n === 2) return sse(res, toolCallReply());
        return sse(res, textReply('谢谢，工具结果已收到'));
      });
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = server.address().port;

    const client = new LocalAgentClient({
      root: tmp,
      dataDir: tmp,
      config: {
        ownerQQ: '10001',
        agent: {
          enabled: true,
          baseUrl: `http://127.0.0.1:${port}`,
          apiKey: 'test-key',
          model: 'mock-model',
        },
      },
    });
    // 真 MCP 服务在测试环境不需要拉起：工具调用会回补为 MCP_CALL_FAILED，照样验证循环与事件。
    client._ensureMcp = async () => false;

    const ws = await client.workspace.create({ path: path.join(tmp, 'state', 'agents') });
    assert.equal(ws.result.ok, true);
    const workspaceId = ws.result.value.workspace.workspaceId;

    const created = await client.sessions.create({ workspaceId, agentPreset: 'qq-chat' });
    assert.equal(created.result.ok, true, JSON.stringify(created));
    const sessionId = created.result.value.sessionId;

    const events = [];
    const ac = new AbortController();
    const pump = (async () => {
      for await (const env of client.events.mux({}, ac.signal)) {
        const p = env?.payload;
        if (p?.type === 'session/event') events.push(p);
      }
    })();

    async function waitTurn(turn, timeoutMs = 10000) {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        const end = events.find((e) => e.sessionId === sessionId && e.event.type === 'turn/end' && e.event.data?.turn === turn);
        if (end) return end;
        await new Promise((r) => setTimeout(r, 20));
      }
      throw new Error(`等待 turn/end 超时（turn=${turn}）；已收到事件：${events.map((e) => e.event.type).join(',')}`);
    }

    // 1) 纯文本回合
    const p1 = await client.sessions.prompt({ sessionId, content: [{ type: 'text', text: '你好' }] });
    assert.equal(p1.result.ok, true);
    const end1 = await waitTurn(1);
    assert.equal(end1.event.data.reason.kind, 'completed');
    assert.equal(end1.event.data.text, '你好呀，我是测试模型');
    const types1 = events.filter((e) => e.sessionId === sessionId).map((e) => e.event.type);
    assert.ok(types1.includes('turn/start') && types1.includes('assistant/message'));
    assert.equal(requests[0].body.model, 'mock-model');
    assert.equal(requests[0].headers.authorization, 'Bearer test-key');

    // 2) tool_call 两步回合
    const p2 = await client.sessions.prompt({ sessionId, content: [{ type: 'text', text: '读一下 README' }] });
    assert.equal(p2.result.ok, true);
    const end2 = await waitTurn(2);
    assert.equal(end2.event.data.reason.kind, 'completed');
    assert.equal(end2.event.data.text, '谢谢，工具结果已收到');
    const ev2 = events.filter((e) => e.sessionId === sessionId && e.event.data?.turn === 2).map((e) => e.event.type);
    assert.ok(ev2.includes('tool/call'), ev2.join(','));
    assert.ok(ev2.includes('tool/result'), ev2.join(','));
    assert.equal(requests[2]?.body?.messages?.some((m) => m.role === 'tool' && m.tool_call_id === 'call_1'), true);
    assert.equal(requests[1].body.messages.at(-1).content, '读一下 README');

    // 状态落盘
    const statePath = path.join(tmp, 'state', 'local-agent.json');
    const saved = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    assert.ok(saved.sessions[sessionId]?.history?.length >= 4);
    assert.ok(!JSON.stringify(saved).includes('test-key'), '状态里不应落 API Key');

    ac.abort();
    await pump;
    await client.close();

    // 3) 无 Key 失败可见
    const tmp2 = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-local-agent-nokey-'));
    try {
      fs.mkdirSync(path.join(tmp2, 'dsh'), { recursive: true });
      fs.cpSync(path.join(REPO, 'dsh', 'agent-presets'), path.join(tmp2, 'dsh', 'agent-presets'), { recursive: true });
      const bad = new LocalAgentClient({
        root: tmp2,
        dataDir: tmp2,
        config: { agent: { enabled: true, baseUrl: `http://127.0.0.1:${port}`, apiKey: '', apiKeyEnv: 'SURF_TEST_NO_SUCH_ENV_12345', model: 'mock-model' } },
      });
      bad._ensureMcp = async () => false;
      const ws2 = await bad.workspace.create({ path: path.join(tmp2, 'state', 'agents') });
      const s2 = await bad.sessions.create({ workspaceId: ws2.result.value.workspace.workspaceId, agentPreset: 'qq-chat' });
      const evs = [];
      const ac2 = new AbortController();
      const pump2 = (async () => {
        for await (const env of bad.events.mux({}, ac2.signal)) {
          const p = env?.payload;
          if (p?.type === 'session/event') evs.push(p);
        }
      })();
      await bad.sessions.prompt({ sessionId: s2.result.value.sessionId, content: [{ type: 'text', text: 'hi' }] });
      let end = null;
      const deadline = Date.now() + 5000;
      while (Date.now() < deadline) {
        end = evs.find((e) => e.event.type === 'turn/end');
        if (end) break;
        await new Promise((r) => setTimeout(r, 20));
      }
      assert.ok(end, '应收到 turn/end');
      assert.equal(end.event.data.reason.kind, 'error');
      assert.ok(String(end.event.data.reason.message).includes('未配置模型 API Key'));
      ac2.abort();
      await pump2;
      await bad.close();
    } finally {
      fs.rmSync(tmp2, { recursive: true, force: true });
    }

    await new Promise((resolve) => server.close(resolve));
    console.log('✓ test-local-agent 全部通过（文本回合 / tool_call 回合 / 无 Key 失败路径 / 状态落盘）');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
