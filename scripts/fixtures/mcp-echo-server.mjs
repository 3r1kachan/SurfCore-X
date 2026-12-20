// 测试用最简 MCP server：echo 原样回显，fail 固定返回 isError:true。
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const server = new McpServer({ name: 'echo', version: '1.0.0' });

server.registerTool(
  'echo',
  {
    description: '原样返回输入的 text',
    inputSchema: { text: z.string().describe('要回显的文本') },
  },
  async ({ text }) => ({ content: [{ type: 'text', text }] }),
);

server.registerTool(
  'fail',
  {
    description: '总是返回 isError:true，用于测试失败路径',
  },
  async () => ({
    isError: true,
    content: [{ type: 'text', text: '故意失败：echo server 的 fail 工具' }],
  }),
);

const transport = new StdioServerTransport();
await server.connect(transport);
