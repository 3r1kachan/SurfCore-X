// 独立 agent MCP 工具层自测：真起子进程，验证成功 / 失败 / 隔离 / 命名。
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpToolManager } from '../src/agent/mcp-client.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const missingCommand = `surfcore-mcp-missing-${process.pid}`;
const logs = [];
const manager = new McpToolManager({ root, log: (line) => logs.push(String(line)) });
const extra = new McpToolManager({ root });

// 兜底：任何一步卡住都不能让测试进程永远挂着。
const timer = setTimeout(() => {
  console.error('测试超时（30 秒），可能有子进程未关闭');
  process.exit(1);
}, 30_000);
timer.unref?.();

function assertFailureShape(result, code, label) {
  assert.equal(result.ok, false, `${label}: ok 应为 false`);
  assert.equal(result.code, code, `${label}: code 应为 ${code}`);
  for (const key of ['code', 'error', 'hint']) {
    assert.equal(typeof result[key], 'string', `${label}: ${key} 应为字符串`);
    assert.ok(result[key].trim().length > 0, `${label}: ${key} 不能为空`);
  }
}

let failed = false;
try {
  // broken 排在最前：它启动失败后，后面的 echo 仍必须启动成功。
  const started = await manager.start([
    { name: 'broken', command: missingCommand, args: [], cwd: root },
    { name: 'echo', command: process.execPath, args: ['scripts/fixtures/mcp-echo-server.mjs'], cwd: root },
  ]);

  // 1. 工具收集与 listTools 过滤
  const tools = manager.listTools();
  const echoTool = tools.find((tool) => tool.name === 'mcp__echo__echo');
  assert.ok(echoTool, 'listTools() 应包含 mcp__echo__echo');
  assert.equal(echoTool.server, 'echo');
  assert.equal(echoTool.originalName, 'echo');
  assert.equal(typeof echoTool.description, 'string');
  assert.equal(echoTool.inputSchema.type, 'object');
  assert.ok(echoTool.inputSchema.properties.text, 'inputSchema 应保留 text 入参');
  assert.ok(tools.some((tool) => tool.name === 'mcp__echo__fail'), 'listTools() 应包含 mcp__echo__fail');
  assert.equal(manager.listTools((tool) => tool.server === 'echo' && tool.originalName === 'echo').length, 1);
  assert.equal(manager.listTools(() => false).length, 0);
  assert.equal(typeof manager.listTools()[0], 'object');

  // 2. toOpenAITools 形状
  const openAITools = manager.toOpenAITools();
  assert.equal(openAITools.length, tools.length);
  const echoOpenAI = openAITools.find((item) => item.function.name === 'mcp__echo__echo');
  assert.ok(echoOpenAI, 'toOpenAITools() 应包含 mcp__echo__echo');
  assert.equal(echoOpenAI.type, 'function');
  assert.equal(echoOpenAI.function.description, echoTool.description);
  assert.equal(echoOpenAI.function.parameters, echoTool.inputSchema, 'inputSchema 应原样作为 parameters');
  for (const item of openAITools) {
    assert.equal(item.type, 'function');
    assert.equal(typeof item.function.name, 'string');
    assert.ok(item.function.name.length > 0 && item.function.name.length <= 64);
    assert.equal(typeof item.function.description, 'string');
    assert.equal(typeof item.function.parameters, 'object');
  }
  const filteredOpenAI = manager.toOpenAITools((tool) => tool.originalName === 'fail');
  assert.equal(filteredOpenAI.length, 1);
  assert.equal(filteredOpenAI[0].function.name, 'mcp__echo__fail');

  // 3. 状态与启动错误隔离
  const status = manager.status();
  assert.deepEqual(status.servers.find((server) => server.name === 'echo'), { name: 'echo', toolCount: 2, ok: true });
  const brokenStatus = status.servers.find((server) => server.name === 'broken');
  assert.equal(brokenStatus.ok, false);
  assert.equal(brokenStatus.toolCount, 0);
  assert.equal(status.errors.length, 1, '缺失 command 应恰好记录一条错误');
  const startError = status.errors[0];
  assert.equal(startError.server, 'broken');
  for (const key of ['code', 'error', 'hint']) {
    assert.equal(typeof startError[key], 'string', `启动错误 ${key} 应为字符串`);
    assert.ok(startError[key].trim().length > 0, `启动错误 ${key} 不能为空`);
  }
  assert.match(startError.error, /broken/);
  assert.deepEqual(started.servers, status.servers);
  assert.deepEqual(started.errors, status.errors);

  // 4. 成功调用
  const okResult = await manager.callTool('mcp__echo__echo', { text: 'hi' });
  assert.deepEqual(okResult, { ok: true, text: 'hi' });

  // 5. 工具返回 isError:true
  const failResult = await manager.callTool('mcp__echo__fail');
  assertFailureShape(failResult, 'MCP_TOOL_ERROR', 'fail 工具');
  assert.equal(failResult.isError, true);
  assert.equal(failResult.hint, '检查参数或换一种做法重试');
  assert.ok(failResult.text.length > 0, '失败结果应保留 text');
  assert.equal(failResult.error, failResult.text);

  // 6. 参数不合法：server 侧校验失败也要变成结构化错误
  const badArgsResult = await manager.callTool('mcp__echo__echo', {});
  assertFailureShape(badArgsResult, 'MCP_TOOL_ERROR', '参数不合法');

  // 7. 不存在的工具
  const notFound = await manager.callTool('mcp__echo__no_such_tool');
  assertFailureShape(notFound, 'MCP_TOOL_NOT_FOUND', '不存在的工具');

  // 8. 坏 server 之后 echo 依然可用
  assert.deepEqual(await manager.callTool('mcp__echo__echo', { text: 'still alive' }), { ok: true, text: 'still alive' });

  // 8.1 调用本身抛异常（传输中断等）也要变成结构化错误
  const echoClient = manager.clients.get('echo');
  const originalCallTool = echoClient.callTool;
  echoClient.callTool = async () => { throw new Error('模拟传输中断'); };
  try {
    const thrown = await manager.callTool('mcp__echo__echo', { text: 'x' });
    assertFailureShape(thrown, 'MCP_CALL_FAILED', '调用抛异常');
    assert.equal(thrown.error, '模拟传输中断');
  } finally {
    echoClient.callTool = originalCallTool;
  }

  // 9. 超长工具名截断后仍唯一，且不会挤掉本来合法的 64 字符名字
  const natural64 = 'n'.repeat(64);
  extra.tools = [
    { name: `${natural64}_tail_a`, server: 'echo', originalName: 'a', description: '', inputSchema: undefined },
    { name: `${natural64}_tail_b`, server: 'echo', originalName: 'b', description: 'b', inputSchema: { type: 'object' } },
    { name: natural64, server: 'echo', originalName: 'c', description: 'c', inputSchema: undefined },
  ];
  const longTools = extra.toOpenAITools();
  const names = longTools.map((item) => item.function.name);
  assert.equal(names.length, 3);
  assert.equal(new Set(names).size, 3, '截断后的工具名必须唯一');
  for (const name of names) assert.ok(name.length > 0 && name.length <= 64, `工具名超长：${name.length}`);
  assert.ok(names.includes(natural64), '原始的 64 字符工具名应保持不变');
  assert.deepEqual(longTools[0].function.parameters, { type: 'object', properties: {} }, '缺省 parameters 应为空对象 schema');
  assert.equal(longTools[0].function.description, '');

  // 10. 关闭后调用必须返回结构化错误，不再碰已关闭的连接
  await manager.close();
  const afterClose = await manager.callTool('mcp__echo__echo', { text: 'x' });
  assertFailureShape(afterClose, 'MCP_CALL_FAILED', 'close 之后调用');
  await manager.close(); // 重复 close 必须安全
} catch (err) {
  failed = true;
  console.error('测试失败：', err);
  if (logs.length) console.error('日志：\n' + logs.join('\n'));
} finally {
  await manager.close();
  await extra.close();
  clearTimeout(timer);
}

if (failed) process.exit(1);
console.log('✓ test-agent-mcp-client 全部通过（工具收集、OpenAI 形状、成功/失败/不存在/参数错误、启动失败隔离、名称截断、close）');
