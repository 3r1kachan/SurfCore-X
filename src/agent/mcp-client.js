// 独立 agent 的 MCP 工具层：把外部 MCP server 的工具包装成 mcp__<server>__<tool>。
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const MAX_TOOL_NAME = 64;

function errorText(err, fallback) {
  const message = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  return String(message || '').trim() || fallback;
}

function uniqueToolName(rawName, used) {
  if (rawName.length <= MAX_TOOL_NAME) {
    used.add(rawName);
    return rawName;
  }
  let candidate = rawName.slice(0, MAX_TOOL_NAME);
  if (used.has(candidate)) {
    let n = 2;
    for (;;) {
      const suffix = `_${n}`;
      candidate = rawName.slice(0, MAX_TOOL_NAME - suffix.length) + suffix;
      if (!used.has(candidate)) break;
      n += 1;
    }
  }
  used.add(candidate);
  return candidate;
}

export class McpToolManager {
  constructor({ root, log = () => {} } = {}) {
    this.root = root;
    this.log = typeof log === 'function' ? log : () => {};
    this.clients = new Map(); // server 名 -> 已连接的 Client
    this.tools = [];
    this.errors = [];
    this.servers = []; // [{ name, toolCount, ok }]
    this._toolByName = new Map();
  }

  // 逐个启动 server；单个失败只记入 this.errors，不影响其它 server。
  async start(defs = []) {
    await this.close();
    this.tools = [];
    this.errors = [];
    this.servers = [];
    this._toolByName.clear();

    const list = Array.isArray(defs) ? defs : [];
    for (const def of list) {
      const serverName = typeof def?.name === 'string' && def.name ? def.name : '(unnamed)';
      let client = null;
      try {
        if (!def || typeof def.command !== 'string' || !def.command.trim()) {
          const invalid = new Error('缺少有效的 command');
          invalid.code = 'MCP_CONFIG_INVALID';
          throw invalid;
        }
        const transport = new StdioClientTransport({
          command: def.command,
          args: Array.isArray(def.args) ? def.args : [],
          env: { ...process.env, ...(def.env || {}) },
          cwd: def.cwd ?? this.root,
          stderr: 'pipe',
        });
        // stderr 必须持续读走，否则子进程写满管道后会卡死。
        transport.stderr?.on('data', (chunk) => {
          const line = String(chunk).trim();
          if (line) this.log(`[mcp:${serverName}:stderr] ${line}`);
        });

        client = new Client({ name: 'surfcore-agent', version: '1.0.0' }, { capabilities: {} });
        await client.connect(transport);
        const listed = await client.listTools();
        const tools = (listed?.tools || []).map((tool) => ({
          name: `mcp__${serverName}__${tool.name}`,
          server: serverName,
          originalName: tool.name,
          description: tool.description,
          inputSchema: tool.inputSchema,
        }));

        this.clients.set(serverName, client);
        for (const tool of tools) {
          this.tools.push(tool);
          this._toolByName.set(tool.name, tool);
        }
        this.servers.push({ name: serverName, toolCount: tools.length, ok: true });
        this.log(`[mcp] ${serverName} 已连接，${tools.length} 个工具`);
        client = null; // 所有权已交给 this.clients，catch 不再关闭它
      } catch (err) {
        if (client) {
          try {
            await client.close();
          } catch {
            // 收尾失败不能覆盖原始启动错误
          }
        }
        const code = typeof err?.code === 'string' && err.code ? err.code : 'MCP_SERVER_START_FAILED';
        const error = `启动 MCP server「${serverName}」失败：${errorText(err, '未知错误')}`;
        const hint = code === 'ENOENT'
          ? '检查 command 是否存在（或先安装该 MCP server），然后重试'
          : code === 'MCP_CONFIG_INVALID'
            ? '在 defs 里为该 server 填写有效的 command 后重试'
            : '检查该 server 的 command / args / env / cwd 配置及启动日志后重试';
        this.errors.push({ server: serverName, code, error, hint });
        this.servers.push({ name: serverName, toolCount: 0, ok: false });
        this.log(`[mcp] ${error}`);
      }
    }
    return this.status();
  }

  listTools(filterFn) {
    if (typeof filterFn !== 'function') return this.tools.slice();
    return this.tools.filter(filterFn);
  }

  toOpenAITools(filterFn) {
    const tools = this.listTools(filterFn);
    const used = new Set();
    // 先占用无需截断的原始名，避免截断产生的名字挤掉合法工具名。
    for (const tool of tools) {
      if (tool.name.length <= MAX_TOOL_NAME) used.add(tool.name);
    }
    return tools.map((tool) => ({
      type: 'function',
      function: {
        name: uniqueToolName(tool.name, used),
        description: tool.description ?? '',
        parameters: tool.inputSchema ?? { type: 'object', properties: {} },
      },
    }));
  }

  async callTool(name, args = {}) {
    const tool = this._toolByName.get(name);
    if (!tool) {
      return {
        ok: false,
        code: 'MCP_TOOL_NOT_FOUND',
        error: `MCP 工具不存在：${String(name)}`,
        hint: '检查工具名拼写，或先调用 listTools() 查看当前可用工具',
      };
    }
    const client = this.clients.get(tool.server);
    if (!client) {
      return {
        ok: false,
        code: 'MCP_CALL_FAILED',
        error: `MCP server「${tool.server}」未连接或已关闭`,
        hint: '重新 start() 该 MCP server 后再试',
      };
    }
    try {
      const result = await client.callTool({ name: tool.originalName, arguments: args });
      const content = Array.isArray(result?.content) ? result.content : [];
      const text = content
        .filter((item) => item && item.type === 'text' && typeof item.text === 'string')
        .map((item) => item.text)
        .join('\n');
      if (result?.isError === true) {
        return {
          ok: false,
          code: 'MCP_TOOL_ERROR',
          error: text || '工具返回错误',
          hint: '检查参数或换一种做法重试',
          text,
          isError: true,
        };
      }
      return { ok: true, text };
    } catch (err) {
      return {
        ok: false,
        code: 'MCP_CALL_FAILED',
        error: errorText(err, '工具调用失败'),
        hint: '检查 MCP server 是否仍在运行，稍后重试',
      };
    }
  }

  status() {
    return {
      servers: this.servers.map((server) => ({ ...server })),
      errors: this.errors.map((error) => ({ ...error })),
    };
  }

  // 逐个关闭，单个关闭失败不影响其余连接；可重复调用。
  async close() {
    const clients = [...this.clients.values()];
    this.clients.clear();
    for (const client of clients) {
      try {
        await client.close();
      } catch (err) {
        this.log(`[mcp] 关闭 server 失败：${errorText(err, '未知错误')}`);
      }
    }
  }
}
