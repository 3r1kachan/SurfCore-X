#!/usr/bin/env node
/**
 * mcp-modules：把「模块自己注册的工具」暴露成 MCP 工具（stdio）。
 *
 * 链路：
 *   模块 start()/setup() 里 ctx.registerTool({ name, description, inputSchema, handler })
 *     → registry 收进 record.customTools，并写进 $DSH_HOME/surfcore/modules/tools.json 的 definitions
 *     → 本进程启动时读那一刻的 definitions，注册成 MCP 工具
 *     → 模型调用 → 本进程 POST /dsh-surfcore/api/modules/_tool → 插件进程 moduleHost.callTool() → 模块 handler
 *
 * 为什么不在插件进程里直接注册 MCP 工具：MCP 的 tools/list 是 DSH 启动/重连时拉的快照，
 * 插件进程没有 MCP 通道；做成独立 stdio server 才能进 DSH 的工具表。
 *
 * 限制（写在 docs/guides/MODULES.md）：
 *   · 新增工具支持热刷新（监听 tools.json + tools/list_changed），但 MCP 没有"删工具"的接口，
 *     被注销的工具仍留在列表里，调用时返回 module.tool-not-found；
 *   · 客户端（DSH）是否响应 list_changed 取决于版本，不生效就重启 DSH。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { discoverDshBaseUrl } from './dsh-port.js';
import { discoverDshSessionCookie } from './dsh-client.js';

const DSH_HOME = process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
// 独立桌面版：数据根在 SURFCORE_DATA_DIR（插件 STATE_DIR 即它），工具快照在 <数据根>/modules/tools.json。
// DSH 插件模式没有这个变量，保持老的 ~/.dsh/surfcore 路径。
const SURFCORE_DATA_ROOT = String(process.env.SURFCORE_DATA_DIR || '').trim();
const SURF_ROOT = SURFCORE_DATA_ROOT ? path.resolve(SURFCORE_DATA_ROOT) : path.join(DSH_HOME, 'surfcore');
const TOOLS_FILE = path.join(SURF_ROOT, 'modules', 'tools.json');
const TOOL_TIMEOUT_MS = Number(process.env.SURFCORE_TOOL_TIMEOUT_MS || 540_000);

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

/**
 * 插件 HTTP 根：环境变量 → dsh-port.json（三个常见位置）→ 枚举本机正在监听的 DSH。
 *
 * 最后一档是必需的：DSH 桌面端每次启动换端口，而 `dsh-port.json` 只有在跑了
 * `scripts/sync-dsh-port.mjs` 或由桥接写过的情况下才存在。只靠文件会让模块工具在
 * 「刚重启、还没人写过端口文件」时全部报「找不到插件地址」。
 */
let cachedBase = '';

async function pluginBase() {
  if (cachedBase) return cachedBase;
  const explicit = String(process.env.SURFCORE_DSH_URL ?? '').trim();
  if (explicit) {
    cachedBase = explicit.replace(/\/+$/, '');
    return cachedBase;
  }
  const candidates = [
    path.join(SURF_ROOT, 'state', 'dsh-port.json'),
    path.join(SURF_ROOT, 'dsh-port.json'),
    path.join(DSH_HOME, 'dsh-port.json'),
  ];
  for (const file of candidates) {
    const info = readJson(file, null);
    const port = Number(info?.port ?? info?.baseUrl?.match?.(/:(\d+)/)?.[1] ?? 0);
    if (port > 0) {
      cachedBase = `http://127.0.0.1:${port}`;
      return cachedBase;
    }
  }
  try {
    const discovered = await discoverDshBaseUrl();
    if (discovered) {
      cachedBase = discovered.replace(/\/+$/, '');
      return cachedBase;
    }
  } catch { /* 枚举失败就返回空，让调用方给出可操作的提示 */ }
  return '';
}

/** JSON Schema(简单子集) → zod shape。模块只需要 description/type 就能被模型正确调用。 */
function toShape(schema) {
  const props = schema?.properties && typeof schema.properties === 'object' ? schema.properties : {};
  const required = new Set(Array.isArray(schema?.required) ? schema.required : []);
  const shape = {};
  for (const [key, prop] of Object.entries(props)) {
    if (!/^[a-zA-Z_][a-zA-Z0-9_-]{0,63}$/.test(key)) continue;
    let field;
    switch (prop?.type) {
      case 'number':
      case 'integer':
        field = z.number();
        break;
      case 'boolean':
        field = z.boolean();
        break;
      case 'array':
        field = z.array(z.any());
        break;
      case 'object':
        field = z.record(z.string(), z.any());
        break;
      default:
        field = z.string();
    }
    if (prop?.description) field = field.describe(String(prop.description).slice(0, 300));
    shape[key] = required.has(key) ? field : field.optional();
  }
  return shape;
}

async function callPluginTool(name, args) {
  const base = await pluginBase();
  if (!base) {
    return { ok: false, text: '找不到 SurfCore 插件地址：设置环境变量 SURFCORE_DSH_URL（例如 http://127.0.0.1:51391），或确认 DSH 正在运行（会自动枚举本机监听的 DSH 端口）。' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TOOL_TIMEOUT_MS);
  try {
    // DSH 的 `/dsh-surfcore/api` 在 connection.requestRejection 之后，裸请求会 401。
    // 本机同用户进程可以离线铸造 Cookie（HMAC），这也是桥接进程用的同一条路。
    let cookie = '';
    try {
      cookie = discoverDshSessionCookie(base) || '';
    } catch {
      cookie = '';
    }
    const post = (auth) =>
      fetch(`${base}/dsh-surfcore/api/modules/_tool`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(auth ? { cookie: auth } : {}),
        },
        body: JSON.stringify({ name, args: args ?? {} }),
        signal: controller.signal,
      });
    let response = await post(cookie);
    if (response.status === 401 && cookie) {
      // Cookie 过期（DSH 重启换了签名密钥）→ 重铸一次再试。
      try {
        cookie = discoverDshSessionCookie(base) || '';
      } catch {
        cookie = '';
      }
      if (cookie) response = await post(cookie);
    }
    const text = await response.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
    if (response.status === 401) {
      return {
        ok: false,
        text: `工具 ${name} 失败：DSH 拒绝了请求（401）。插件地址 ${base} 可能已过期，重启 DSH 后重试；或把 SURFCORE_DSH_URL 设成当前地址。`,
      };
    }
    if (!response.ok || !data?.ok) {
      const error = data?.error || text.slice(0, 200) || `HTTP ${response.status}`;
      const hint = data?.hint ? ` ${data.hint}` : '';
      return { ok: false, text: `工具 ${name} 失败：${error}.${hint}` };
    }
    return { ok: true, text: String(data.text ?? data.result ?? text) };
  } catch (error) {
    const message = controller.signal.aborted
      ? `工具 ${name} 超时（${Math.round(TOOL_TIMEOUT_MS / 1000)} 秒）：模块 handler 可能卡住了。`
      : `调用插件失败：${String(error?.message ?? error)}`;
    return { ok: false, text: message };
  } finally {
    clearTimeout(timer);
  }
}

const snapshot = readJson(TOOLS_FILE, { definitions: [] });
const definitions = Array.isArray(snapshot?.definitions) ? snapshot.definitions : [];

const server = new McpServer({ name: 'surfcore-modules', version: '0.1.0' });

server.tool(
  'surfcore_modules',
  '列出当前 SurfCore 模块注册的工具（只读）。模块工具为空时用它确认「模块有没有启用/有没有注册工具」，别猜。',
  {},
  async () => {
    const current = readJson(TOOLS_FILE, { definitions: [] });
    const list = Array.isArray(current?.definitions) ? current.definitions : [];
    if (!list.length) {
      return { content: [{ type: 'text', text: '当前没有模块注册工具：到「设置 → 模块」启用模块；模块要在 start() 里调 ctx.registerTool() 才会出现在这里。' }] };
    }
    const lines = list.map((item) => `- ${item.name}（模块 ${item.module}）：${String(item.description ?? '').slice(0, 120)}`);
    return { content: [{ type: 'text', text: `共 ${list.length} 个模块工具：\n${lines.join('\n')}` }] };
  },
);

/** 已经注册过的工具名 → 定义签名。用来判断"这次快照有没有新东西"。 */
const registered = new Map();

function registerOne(def) {
  const name = String(def?.name ?? '');
  const description = String(def?.description ?? '');
  const moduleId = String(def?.module ?? 'unknown');
  if (!name || !description) return false;
  const signature = `${moduleId}|${description}`;
  if (registered.get(name) === signature) return false;
  try {
    server.tool(
      name,
      `[模块 ${moduleId}] ${description}`,
      toShape(def.inputSchema),
      async (args) => {
        const result = await callPluginTool(name, args);
        return { content: [{ type: 'text', text: result.text }], isError: !result.ok };
      },
    );
    registered.set(name, signature);
    return true;
  } catch (error) {
    // 单个工具定义有问题不能拖垮整个 MCP server
    process.stderr.write(`[mcp-modules] 跳过工具 ${name}：${String(error?.message ?? error)}\n`);
    return false;
  }
}

for (const def of definitions) registerOne(def);

/**
 * 热刷新：模块在运行中注册/注销工具时，registry 会重写 tools.json。
 * 这里监听它，把**新增**的工具补进工具表，并发 tools/list_changed 通知。
 *
 * 已知限制：MCP 协议没有"删掉一个已注册工具"的接口，被注销的工具仍会留在
 * 列表里，但调用时会拿到 module.tool-not-found（模块已停用/已注销）。
 * DSH 是否响应 list_changed 取决于客户端版本；不生效时重启 DSH 即可。
 */
let refreshTimer = null;
function refreshTools(reason = 'watch') {
  const current = readJson(TOOLS_FILE, { definitions: [] });
  const list = Array.isArray(current?.definitions) ? current.definitions : [];
  let added = 0;
  for (const def of list) if (registerOne(def)) added += 1;
  if (added > 0) {
    try { server.server.sendToolListChanged(); } catch { /* 老版本 SDK 没有这个方法，忽略 */ }
    process.stderr.write(`[mcp-modules] ${reason}：新增 ${added} 个模块工具（共 ${registered.size}）\n`);
  }
  return added;
}

function watchToolsFile() {
  try {
    const dir = path.dirname(TOOLS_FILE);
    fs.mkdirSync(dir, { recursive: true });
    const watcher = fs.watch(dir, (_event, filename) => {
      if (filename && path.basename(String(filename)) !== path.basename(TOOLS_FILE)) return;
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => refreshTools('tools.json 变更'), 800);
      refreshTimer.unref?.();
    });
    watcher.on('error', () => { /* 目录被删/权限问题：放弃热刷新，不影响已有工具 */ });
    watcher.unref?.();
  } catch { /* 拿不到 watch 就退回"启动快照"模式 */ }
}

const transport = new StdioServerTransport();
await server.connect(transport);
watchToolsFile();
process.stderr.write(`[mcp-modules] 已启动，暴露 ${registered.size} 个模块工具（快照 ${String(snapshot?.updatedAt ?? 'unknown')}，热刷新已开）\n`);
