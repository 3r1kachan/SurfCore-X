#!/usr/bin/env node
// 文件 MCP server（stdio）：她可以读整台电脑的文件，但只能在指定工作区里改。
//
// 规则：
//   - 读：任意路径，但跳过明显的机密文件（凭据/私钥/浏览器 Cookie）和二进制大文件；
//   - 写/改/建目录：只允许 MCP_FS_WORKDIR（默认 ~/SurfCore-X-工作区）之下（路径规范化后校验，防 .. 逃逸）。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const WORKDIR = process.env.MCP_FS_WORKDIR || path.join(os.homedir(), 'SurfCore-X-工作区');
const MAX_READ = 300 * 1024;
const MAX_LIST = 400;

const DENY_READ = [
  /\.credentials\.ya?ml$/i,
  /credentials\.json$/i,
  /\\\.ssh\\/i,
  /\\\.aws\\/i,
  /id_rsa/i,
  /\\Cookies$/i,
  /Login Data/i,
  /NTUSER\.DAT/i,
  /\\\.npmrc$/i,
  /\\\.git-credentials$/i,
];

const server = new McpServer({ name: 'fs', version: '0.1.0' });
const ok = (text) => ({ content: [{ type: 'text', text }] });
const fail = (error) => ({ content: [{ type: 'text', text: `失败：${error?.message ?? error}` }], isError: true });
const json = (v) => JSON.stringify(v, null, 1);

function resolveInput(p) {
  const raw = String(p ?? '').trim();
  if (!raw) throw new Error('路径不能为空');
  const abs = path.resolve(raw);
  return abs;
}

function isInsideWorkdir(abs) {
  const root = path.resolve(WORKDIR);
  const rel = path.relative(root, abs);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function assertWritable(abs) {
  if (!isInsideWorkdir(abs)) {
    throw new Error(`只能改 ${WORKDIR} 里的文件；${abs} 不在工作区里`);
  }
}

function looksBinary(buf) {
  const n = Math.min(buf.length, 4096);
  for (let i = 0; i < n; i++) if (buf[i] === 0) return true;
  return false;
}

function fmtSize(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

server.tool(
  'fs_list',
  '列目录：返回文件名、类型、大小、修改时间。读任意路径（受目录权限限制）。',
  { path: z.string().describe('目录路径') },
  async ({ path: p }) => {
    try {
      const abs = resolveInput(p);
      const entries = fs.readdirSync(abs, { withFileTypes: true }).slice(0, MAX_LIST);
      const rows = entries.map((e) => {
        const full = path.join(abs, e.name);
        let size = null;
        let mtime = null;
        try { const st = fs.statSync(full); size = st.size; mtime = st.mtime.toISOString(); } catch { /* 忽略 */ }
        return { name: e.name, dir: e.isDirectory(), size, mtime };
      });
      return ok(json({ path: abs, count: rows.length, entries: rows }));
    } catch (error) {
      return fail(error);
    }
  }
);

server.tool(
  'fs_read',
  '读文件内容（文本，最多 300KB）。读任意路径；凭据/私钥/浏览器 Cookie 这类文件会被拒绝。',
  {
    path: z.string().describe('文件路径'),
    maxBytes: z.number().int().min(1).max(MAX_READ).optional().describe('最多读多少字节，默认 300KB'),
  },
  async ({ path: p, maxBytes }) => {
    try {
      const abs = resolveInput(p);
      for (const re of DENY_READ) {
        if (re.test(abs)) throw new Error(`这个文件属于敏感凭据（${path.basename(abs)}），拒绝读取`);
      }
      const st = fs.statSync(abs);
      if (st.isDirectory()) throw new Error('这是目录，用 fs_list');
      const limit = Math.min(maxBytes ?? MAX_READ, MAX_READ);
      const fd = fs.openSync(abs, 'r');
      const buf = Buffer.alloc(Math.min(st.size, limit));
      fs.readSync(fd, buf, 0, buf.length, 0);
      fs.closeSync(fd);
      if (looksBinary(buf)) throw new Error(`看起来是二进制文件（${fmtSize(st.size)}），不读`);
      return ok(`${buf.toString('utf8')}${st.size > buf.length ? `\n\n…（已截断：文件 ${fmtSize(st.size)}，只读了 ${fmtSize(buf.length)}）` : ''}`);
    } catch (error) {
      return fail(error);
    }
  }
);

server.tool(
  'fs_write',
  '写文件（覆盖）：只能在 MCP_FS_WORKDIR（默认 ~/SurfCore-X-工作区）里写。父目录不存在会自动建。',
  {
    path: z.string().describe('文件路径（必须在工作区内）'),
    content: z.string().describe('完整内容'),
  },
  async ({ path: p, content }) => {
    try {
      const abs = resolveInput(p);
      assertWritable(abs);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, content, 'utf8');
      return ok(json({ ok: true, path: abs, bytes: Buffer.byteLength(content, 'utf8') }));
    } catch (error) {
      return fail(error);
    }
  }
);

server.tool(
  'fs_edit',
  '改文件：把 oldText 替换成 newText（默认只替换第一处）。只能在 MCP_FS_WORKDIR（默认 ~/SurfCore-X-工作区）里改。',
  {
    path: z.string().describe('文件路径（必须在工作区内）'),
    oldText: z.string().describe('要替换的原文'),
    newText: z.string().describe('替换后的内容'),
    replaceAll: z.boolean().optional().describe('true=替换所有匹配'),
  },
  async ({ path: p, oldText, newText, replaceAll }) => {
    try {
      const abs = resolveInput(p);
      assertWritable(abs);
      const text = fs.readFileSync(abs, 'utf8');
      if (!text.includes(oldText)) throw new Error('文件里找不到 oldText');
      const next = replaceAll ? text.split(oldText).join(newText) : text.replace(oldText, newText);
      fs.writeFileSync(abs, next, 'utf8');
      return ok(json({ ok: true, path: abs, replaced: replaceAll ? text.split(oldText).length - 1 : 1 }));
    } catch (error) {
      return fail(error);
    }
  }
);

server.tool(
  'fs_mkdir',
  '建目录（只能在 MCP_FS_WORKDIR（默认 ~/SurfCore-X-工作区）里建）。',
  { path: z.string().describe('目录路径（必须在工作区内）') },
  async ({ path: p }) => {
    try {
      const abs = resolveInput(p);
      assertWritable(abs);
      fs.mkdirSync(abs, { recursive: true });
      return ok(json({ ok: true, path: abs }));
    } catch (error) {
      return fail(error);
    }
  }
);

// 截屏不在这里做：改用 dsh-codex-style-computer-use 的 computer_shot
// （激活后返回真正的图片附件，并把图存进 %DSH_HOME%\data\computer-use\）。

console.error('[mcp-fs] ready; workdir =', WORKDIR);
await server.connect(new StdioServerTransport());
