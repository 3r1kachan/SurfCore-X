#!/usr/bin/env node
// QQ 社交 MCP server（stdio）：QQ空间说说 + QQ资料页 + 好友/群管理。
//
// 走 SnowLuma 的 OneBot 扩展 API（HTTP），凭据由 SnowLuma 自己持有。
// 写操作默认只预演，必须 confirm=true 才真的执行。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { createQQEngine } from './qq-runtime/engine.js';

// 仓库根：优先环境变量（桌面版宿主会设 SURFCORE_ROOT），否则取本文件上一级目录（src/..）。
const REPO = process.env.SURFCORE_ROOT
  ? path.resolve(process.env.SURFCORE_ROOT)
  : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG = path.join(REPO, 'config.json');
const AUDIT = path.join(REPO, 'state', 'social-audit.jsonl');

const server = new McpServer({ name: 'social', version: '0.2.0' });
const ok = (text) => ({ content: [{ type: 'text', text }] });
const fail = (error) => {
  const lines = [`失败：${error?.message ?? error}`];
  if (error?.code) lines.push(`错误码：${error.code}`);
  if (error?.hint) lines.push(`下一步：${error.hint}`);
  return { content: [{ type: 'text', text: lines.join('\n') }], isError: true };
};
const json = (v) => JSON.stringify(v, null, 1);

function onebotConfig() {
  const cfg = JSON.parse(fs.readFileSync(CONFIG, 'utf8'));
  return {
    httpUrl: String(cfg.snowluma?.httpUrl ?? 'http://127.0.0.1:3000').replace(/\/+$/, ''),
    token: String(cfg.snowluma?.accessToken ?? ''),
  };
}

async function call(action, params = {}) {
  // 每次调用都重新读 config.json：后台改了 qq.backend 无需重启 MCP 进程。
  const cfg = JSON.parse(fs.readFileSync(CONFIG, 'utf8'));
  const engine = createQQEngine({ cfg, log: () => {}, needEvents: false });
  try {
    return await engine.request(action, params, { timeoutMs: 20000 });
  } finally {
    try { await engine.stop(); } catch { /* 清理失败不能覆盖真正的请求结果 */ }
  }
}

function audit(action, payload) {
  try {
    fs.mkdirSync(path.dirname(AUDIT), { recursive: true });
    fs.appendFileSync(AUDIT, JSON.stringify({ at: new Date().toISOString(), action, ...payload }) + '\n', 'utf8');
  } catch { /* 审计失败不影响结果 */ }
}

function fmtTime(sec) {
  const n = Number(sec);
  if (!n) return '';
  return new Date(n * 1000).toLocaleString('zh-CN', { hour12: false });
}

function parsePost(m) {
  return {
    tid: m.tid,
    content: String(m.content ?? '').slice(0, 500),
    time: fmtTime(m.time),
    commentCount: m.comment_num ?? 0,
    private: m.is_private === true,
    images: (m.images ?? []).map((i) => (typeof i === 'string' ? i : i?.url)).filter(Boolean).slice(0, 9),
  };
}

// ── QQ空间 ────────────────────────────────────────────────────────────────

server.tool(
  'qzone_list',
  '浏览 QQ空间说说：不填 uin 看自己的，填 uin 看别人的。返回 tid、正文、时间、评论数、图片。',
  {
    uin: z.string().optional().describe('要看谁的 QQ 号；不填看自己的'),
    page: z.number().int().min(1).max(50).optional().describe('页码，默认 1'),
    count: z.number().int().min(1).max(20).optional().describe('每页条数，默认 10'),
  },
  async ({ uin, page, count }) => {
    try {
      const params = { page: page ?? 1, count: count ?? 10 };
      if (uin) params.uin = Number(uin);
      const data = await call('get_qzone_msg_list', params);
      const list = (data?.msglist ?? []).map(parsePost);
      return ok(json({ uin: uin ?? '(自己)', total: data?.total ?? list.length, page: page ?? 1, posts: list }));
    } catch (error) {
      return fail(error);
    }
  }
);

server.tool(
  'qzone_detail',
  '看一条说说的完整内容和评论/回复（含楼中楼）。tid 来自 qzone_list。',
  { tid: z.string().describe('说说 tid'), uin: z.string().optional().describe('说说主人的 QQ 号（看别人的说说时传）') },
  async ({ tid, uin }) => {
    try {
      const params = { tid };
      if (uin) params.uin = Number(uin);
      const data = await call('get_qzone_msg_detail', params);
      const comments = (data?.comments ?? []).map((c) => ({
        commentId: String(c.comment_id ?? ''),
        user: c.name ?? '',
        uin: String(c.uin ?? ''),
        time: fmtTime(c.time),
        content: String(c.content ?? '').slice(0, 400),
        replies: (c.replies ?? []).map((r) => ({
          commentId: String(r.comment_id ?? ''),
          user: r.name ?? '',
          uin: String(r.uin ?? ''),
          time: fmtTime(r.time),
          content: String(r.content ?? '').slice(0, 400),
          parentCommentId: String(r.parent_comment_id ?? ''),
        })),
      }));
      return ok(json({ tid: data?.tid ?? tid, content: String(data?.content ?? ''), commentCount: data?.comment_num ?? 0, comments }));
    } catch (error) {
      return fail(error);
    }
  }
);

server.tool(
  'qzone_post',
  '发一条 QQ空间说说（默认只预演，confirm=true 才真的发）。',
  {
    content: z.string().min(1).max(1000).describe('说说正文'),
    images: z.array(z.string()).max(9).optional().describe('图片 URL 列表（可选）'),
    confirm: z.boolean().optional().describe('true 才真的发出去'),
  },
  async ({ content, images, confirm }) => {
    try {
      if (confirm !== true) return ok(json({ dryRun: true, action: 'post', content, images: images ?? [] }));
      const data = await call('send_qzone_msg', { content, ...(images?.length ? { images } : {}) });
      audit('post', { tid: data?.tid ?? null, content: content.slice(0, 100) });
      return ok(json({ ok: true, tid: data?.tid ?? null }));
    } catch (error) {
      return fail(error);
    }
  }
);

server.tool(
  'qzone_delete',
  '删除一条自己的说说（默认只预演，confirm=true 才真的删）。',
  { tid: z.string().describe('说说 tid'), confirm: z.boolean().optional() },
  async ({ tid, confirm }) => {
    try {
      if (confirm !== true) return ok(json({ dryRun: true, action: 'delete', tid }));
      await call('delete_qzone_msg', { tid });
      audit('delete', { tid });
      return ok(json({ ok: true, tid }));
    } catch (error) {
      return fail(error);
    }
  }
);

server.tool(
  'qzone_like',
  '给一条说说点赞（默认只预演，confirm=true 才真的点）。',
  { tid: z.string().describe('说说 tid'), confirm: z.boolean().optional() },
  async ({ tid, confirm }) => {
    try {
      if (confirm !== true) return ok(json({ dryRun: true, action: 'like', tid }));
      await call('like_qzone', { tid });
      audit('like', { tid });
      return ok(json({ ok: true, tid }));
    } catch (error) {
      return fail(error);
    }
  }
);

server.tool(
  'qzone_comment',
  '在一条说说下面发评论（默认只预演，confirm=true 才真的发）。',
  {
    tid: z.string().describe('说说 tid'),
    content: z.string().min(1).max(500).describe('评论正文'),
    confirm: z.boolean().optional(),
  },
  async ({ tid, content, confirm }) => {
    try {
      if (confirm !== true) return ok(json({ dryRun: true, action: 'comment', tid, content }));
      const data = await call('comment_qzone', { tid, content });
      audit('comment', { tid, content: content.slice(0, 100), commentId: data?.comment_id ?? null });
      return ok(json({ ok: true, tid, commentId: data?.comment_id ?? null }));
    } catch (error) {
      return fail(error);
    }
  }
);

// ── QQ 资料页 ──────────────────────────────────────────────────────────────

function parseProfile(p) {
  return {
    userId: String(p.user_id ?? ''),
    nickname: p.nickname ?? '',
    remark: p.remark ?? '',
    qid: p.qid ?? '',
    sex: p.sex ?? '',
    age: p.age ?? null,
    longNick: p.long_nick ?? '',
    level: p.qq_level ?? p.qqLevel ?? p.level ?? null,
    vip: p.is_vip === true,
    vipLevel: p.vip_level ?? 0,
    regTime: p.reg_time ? fmtTime(p.reg_time) : '',
    customStatus: p.customStatus?.wording ?? '',
  };
}

server.tool(
  'qq_profile',
  '看 QQ 资料页：不填 userId 看自己的，填了看别人的（昵称/QID/等级/签名/生日/注册时间等）。',
  { userId: z.string().optional().describe('要看的 QQ 号；不填看自己的') },
  async ({ userId }) => {
    try {
      let target = userId;
      if (!target) {
        const login = await call('get_login_info');
        target = String(login?.user_id ?? '');
      }
      const data = await call('get_stranger_info', { user_id: Number(target), no_cache: true });
      return ok(json(parseProfile(data ?? {})));
    } catch (error) {
      return fail(error);
    }
  }
);

server.tool(
  'qq_set_profile',
  '改自己的 QQ 资料（昵称/签名等；默认只预演，confirm=true 才真的改）。',
  {
    nickname: z.string().max(32).optional().describe('新昵称'),
    longNick: z.string().max(200).optional().describe('新签名'),
    confirm: z.boolean().optional().describe('true 才真的改'),
  },
  async ({ nickname, longNick, confirm }) => {
    try {
      const patch = {};
      if (nickname) patch.nickname = nickname;
      if (longNick) patch.long_nick = longNick;
      if (!Object.keys(patch).length) throw new Error('至少要给 nickname 或 longNick');
      if (confirm !== true) return ok(json({ dryRun: true, action: 'set-profile', patch }));
      await call('set_qq_profile', patch);
      // SnowLuma 的 set_qq_profile 目前是「返回 ok 但不落地」的空实现：
      // 必须回读核对，否则她会跟主人说"改好了"而实际没变。
      const login = await call('get_login_info');
      const after = await call('get_stranger_info', { user_id: Number(login?.user_id ?? 0), no_cache: true });
      const nicknameOk = !patch.nickname || after?.nickname === patch.nickname;
      const longNickOk = !patch.long_nick || after?.long_nick === patch.long_nick;
      audit('set-profile', { ...patch, applied: nicknameOk && longNickOk });
      if (!nicknameOk || !longNickOk) {
        return ok(json({
          ok: false,
          applied: false,
          note: 'QQ 接口返回成功，但资料没有变化：SnowLuma 的 set_qq_profile 目前没有真正落地（改昵称/签名需要它后续实现）。别跟主人说改好了。',
          current: { nickname: after?.nickname ?? '', longNick: after?.long_nick ?? '' },
          requested: patch,
        }));
      }
      return ok(json({ ok: true, applied: true, patch }));
    } catch (error) {
      return fail(error);
    }
  }
);

server.tool(
  'qq_send_like',
  '给别人名片点赞（times 1~10，自己决定点几个；写审计日志）。',
  {
    userId: z.string().describe('要点赞的 QQ 号'),
    times: z.number().int().min(1).max(10).default(5).describe('点赞次数 1~10'),
  },
  async ({ userId, times }) => {
    try {
      const count = Math.max(1, Math.min(10, Number(times) || 1));
      await call('send_like', { user_id: Number(userId), times: count });
      audit('send-like', { userId: String(userId), times: count });
      return ok(json({ ok: true, userId: String(userId), times: count }));
    } catch (error) {
      return fail(error);
    }
  }
);

server.tool('qq_my_likes', '看自己资料页收到的赞（总赞数、今天赞数、最近点赞的人）。', {}, async () => {
  try {
    const data = await call('get_profile_like');
    return ok(json(data ?? {}));
  } catch (error) {
    return fail(error);
  }
});

// ── 好友 / 群 ─────────────────────────────────────────────────────────────

server.tool('qq_friends', '列出好友（QQ 号、昵称、备注）。', {}, async () => {
  try {
    const data = await call('get_friend_list');
    const list = (Array.isArray(data) ? data : []).map((f) => ({ userId: String(f.user_id ?? ''), nickname: f.nickname ?? '', remark: f.remark ?? '' }));
    return ok(json({ count: list.length, friends: list }));
  } catch (error) {
    return fail(error);
  }
});

server.tool(
  'qq_friend_request',
  '同意/拒绝好友申请（flag 来自事件/通知；默认只预演，confirm=true 才执行）。',
  {
    flag: z.string().describe('好友申请 flag'),
    approve: z.boolean().describe('true=同意'),
    confirm: z.boolean().optional(),
  },
  async ({ flag, approve, confirm }) => {
    try {
      if (confirm !== true) return ok(json({ dryRun: true, action: 'friend-request', flag, approve }));
      await call('set_friend_add_request', { flag, approve: approve === true });
      audit('friend-request', { flag, approve: approve === true });
      return ok(json({ ok: true, flag, approve: approve === true }));
    } catch (error) {
      return fail(error);
    }
  }
);

server.tool(
  'qq_delete_friend',
  '删除好友（默认只预演，confirm=true 才真的删）。',
  { userId: z.string().describe('要删的 QQ 号'), confirm: z.boolean().optional() },
  async ({ userId, confirm }) => {
    try {
      if (confirm !== true) return ok(json({ dryRun: true, action: 'delete-friend', userId }));
      await call('delete_friend', { user_id: Number(userId) });
      audit('delete-friend', { userId: String(userId) });
      return ok(json({ ok: true, userId: String(userId) }));
    } catch (error) {
      return fail(error);
    }
  }
);

server.tool('qq_groups', '列出机器人所在的群（群号、群名）。', {}, async () => {
  try {
    const data = await call('get_group_list');
    const list = (Array.isArray(data) ? data : []).map((g) => ({ groupId: String(g.group_id ?? ''), groupName: g.group_name ?? '', memberCount: g.member_count ?? null }));
    return ok(json({ count: list.length, groups: list }));
  } catch (error) {
    return fail(error);
  }
});

server.tool('qq_group_info', '看一个群的详细信息（名称/人数/群主/公告等）。', { groupId: z.string().describe('群号') }, async ({ groupId }) => {
  try {
    const data = await call('get_group_info', { group_id: Number(groupId), no_cache: true });
    return ok(json(data ?? {}));
  } catch (error) {
    return fail(error);
  }
});

server.tool(
  'qq_leave_group',
  '让机器人退出一个群（默认只预演，confirm=true 才真的退）。',
  { groupId: z.string().describe('群号'), confirm: z.boolean().optional() },
  async ({ groupId, confirm }) => {
    try {
      if (confirm !== true) return ok(json({ dryRun: true, action: 'leave-group', groupId }));
      await call('set_group_leave', { group_id: Number(groupId), is_dismiss: false });
      audit('leave-group', { groupId: String(groupId) });
      return ok(json({ ok: true, groupId: String(groupId) }));
    } catch (error) {
      return fail(error);
    }
  }
);

server.tool(
  'qq_set_card',
  '改群名片（默认只预演，confirm=true 才真的改）。',
  {
    groupId: z.string().describe('群号'),
    userId: z.string().describe('改谁的 QQ 号（自己也可以）'),
    card: z.string().max(30).describe('新群名片'),
    confirm: z.boolean().optional(),
  },
  async ({ groupId, userId, card, confirm }) => {
    try {
      if (confirm !== true) return ok(json({ dryRun: true, action: 'set-card', groupId, userId, card }));
      await call('set_group_card', { group_id: Number(groupId), user_id: Number(userId), card });
      audit('set-card', { groupId: String(groupId), userId: String(userId), card });
      return ok(json({ ok: true, groupId: String(groupId), userId: String(userId), card }));
    } catch (error) {
      return fail(error);
    }
  }
);

// ── 发文件 ────────────────────────────────────────────────────────────────

const DENY_SEND = [/\.credentials\.ya?ml$/i, /credentials\.json$/i, /\\\.ssh\\/i, /\\\.aws\\/i, /id_rsa/i];

server.tool(
  'qq_send_file',
  '往 QQ 群或私聊发一个本地文件（任意格式）：群聊给 groupId，私聊给 userId；path 是本机文件路径。',
  {
    groupId: z.string().optional().describe('发到群：群号'),
    userId: z.string().optional().describe('发到私聊：对方 QQ 号'),
    path: z.string().describe('本机文件路径'),
    name: z.string().optional().describe('对方看到的文件名，默认用原文件名'),
  },
  async ({ groupId, userId, path: filePath, name }) => {
    try {
      if (!groupId && !userId) throw new Error('groupId 和 userId 至少给一个');
      const abs = path.resolve(String(filePath));
      for (const re of DENY_SEND) {
        if (re.test(abs)) throw new Error('这个文件属于敏感凭据，拒绝发送');
      }
      const st = fs.statSync(abs);
      if (!st.isFile()) throw new Error('不是文件');
      const fileName = name || path.basename(abs);
      if (groupId) {
        await call('upload_group_file', { group_id: Number(groupId), file: abs, name: fileName });
        audit('send-file', { target: `group:${groupId}`, path: abs, name: fileName, bytes: st.size });
        return ok(json({ ok: true, target: `group:${groupId}`, name: fileName, bytes: st.size }));
      }
      await call('upload_private_file', { user_id: Number(userId), file: abs, name: fileName });
      audit('send-file', { target: `private:${userId}`, path: abs, name: fileName, bytes: st.size });
      return ok(json({ ok: true, target: `private:${userId}`, name: fileName, bytes: st.size }));
    } catch (error) {
      return fail(error);
    }
  }
);

// ── 记忆卡：一级记忆（对人的印象／感觉）────────────────────────────────────
// 一级记忆每轮都会整块注入给她。这里只做「文件读写」：插件维护时会把文件同步进卡片。
const SURFCORE_DATA = process.env.SURFCORE_DATA_DIR
  ? path.resolve(process.env.SURFCORE_DATA_DIR)
  : (process.env.DSH_HOME
    ? path.join(path.resolve(process.env.DSH_HOME), 'surfcore')
    : path.join(os.homedir(), '.dsh', 'surfcore'));

function impressionsFile() {
  try {
    const cur = JSON.parse(fs.readFileSync(path.join(SURFCORE_DATA, 'characters', 'current.json'), 'utf8'));
    const dir = String(cur.dir || path.join(SURFCORE_DATA, 'characters', String(cur.id || '')));
    return path.join(dir, 'memory', 'memory-impressions.json');
  } catch {
    return path.join(SURFCORE_DATA, 'characters', 'default', 'memory', 'memory-impressions.json');
  }
}

function loadImpressions() {
  const file = impressionsFile();
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    const entries = Array.isArray(raw) ? raw : (Array.isArray(raw?.entries) ? raw.entries : []);
    const doc = Array.isArray(raw) ? { version: 1, entries } : { version: 1, ...raw, entries };
    return { file, doc };
  } catch {
    return { file, doc: { version: 1, note: '一级记忆：我对这些人的印象和感觉。每次聊天都会读到。', entries: [] } };
  }
}

function saveImpressions(file, doc) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(doc, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

server.tool(
  'memory_impressions',
  '一级记忆：我对某个人的印象/感觉（每次聊天都会整块读到，永不淡忘）。分四层：close 亲近(10人·每人300字)、familiar 熟悉(50·150)、acquaintance 认识(60·60)、known 知道(60·40)。每周按最近更新时间自动重排，越久没更新越往后排。action=list 看（带分层与名额）；upsert 写或改（target+text，可选 level/importance）；set-level 只改亲疏（她可以自己调）；remove 删。写操作要 confirm=true。',
  {
    action: z.enum(['list', 'upsert', 'set-level', 'remove']).default('list').describe('list=看；upsert=写/改；set-level=只改亲近层；remove=删'),
    target: z.string().optional().describe('对象：主人 / 群友名字'),
    text: z.string().optional().describe('印象内容，一句话，别抄聊天原文'),
    level: z.enum(['close', 'familiar', 'acquaintance', 'known']).optional().describe('亲近程度：close 亲近(10人/300字) / familiar 熟悉(50/150) / acquaintance 认识(60/60) / known 知道(60/40)'),
    importance: z.number().optional().describe('重要度 1-100，默认 70'),
    confirm: z.boolean().optional().describe('写操作必须 true'),
  },
  async ({ action, target, text, level, importance, confirm }) => {
    try {
      const { file, doc } = loadImpressions();
      const entries = Array.isArray(doc.entries) ? doc.entries : [];
      const caps = { close: 10, familiar: 50, acquaintance: 60, known: 60 };
      const countByLevel = () => {
        const out = { close: 0, familiar: 0, acquaintance: 0, known: 0 };
        for (const e of entries) { const lv = String(e?.level ?? 'close'); if (out[lv] != null) out[lv] += 1; }
        return out;
      };
      if (action === 'list') {
        return ok(json({ file, count: entries.length, caps, levels: countByLevel(), entries }));
      }
      const who = String(target ?? '').trim();
      if (!who) throw new Error('要写/删谁的印象？请给 target');
      if (confirm !== true) {
        return ok(json({ dryRun: true, action, target: who, text: text ?? null, level: level ?? null, hint: '确认无误请带 confirm=true 再调一次' }));
      }
      if (action === 'set-level') {
        if (!level) throw new Error('请给 level：close / familiar / acquaintance / known');
        const idx = entries.findIndex((e) => String(e?.target ?? '').trim() === who);
        if (idx < 0) throw new Error(`没找到「${who}」的印象，先用 upsert 写一条`);
        entries[idx] = { ...entries[idx], level, levelSource: 'self', levelTouchedAt: Date.now(), updatedAt: new Date().toISOString() };
        doc.entries = entries;
        saveImpressions(file, doc);
        audit('memory-impression', { action: 'set-level', target: who, level });
        return ok(json({ ok: true, action: 'set-level', target: who, level, levels: countByLevel() }));
      }
      if (action === 'upsert') {
        const body = String(text ?? '').trim();
        if (!body) throw new Error('印象内容不能为空');
        const prev = entries.find((e) => String(e?.target ?? '').trim() === who);
        const entry = { target: who, text: body, importance: Math.min(100, Math.max(1, Math.round(Number(importance) || 70))), updatedAt: new Date().toISOString(), level: level || prev?.level || 'close' };
        if (level) { entry.levelSource = 'self'; entry.levelTouchedAt = Date.now(); }
        // 一个人只留一条：旧的同 target 记录全删掉，避免卡片里重复堆叠。
        doc.entries = [...entries.filter((e) => String(e?.target ?? '').trim() !== who), entry];
        saveImpressions(file, doc);
        audit('memory-impression', { action: 'upsert', target: who, chars: body.length, level: entry.level });
        return ok(json({ ok: true, action: 'upsert', target: who, level: entry.level, count: doc.entries.length, levels: countByLevel() }));
      }
      const next = entries.filter((e) => String(e?.target ?? '').trim() !== who);
      doc.entries = next;
      saveImpressions(file, doc);
      audit('memory-impression', { action: 'remove', target: who });
      return ok(json({ ok: true, action: 'remove', target: who, count: next.length }));
    } catch (error) {
      return fail(error);
    }
  }
);

// ── B站工具箱：plugins/surfcore/tools/bili.mjs 的统一入口 ─────────────────
const BILI_CLI = path.join(REPO, 'plugins', 'SurfCore-X', 'tools', 'bili.mjs');
// 只读命令：跑起来没有副作用，随时可用。
const BILI_READ = new Set([
  'help', 'session', 'thread', 'check-comment', 'check-dynamic', 'check-mention', 'recon',
  'video', 'subtitles', 'watch-video', 'debrief', 'search', 'covers', 'whois',
  'feed', 'prefs', 'quota', 'fish-guard', 'watch-history', 'likes', 'selftest', 'deps',
  'diary', 'notify', 'night', 'gamefeed', 'attack',
]);
// 写命令：会真的发出去，必须 confirm=true，且参数里自带 --go（--dry 只预演）。
const BILI_WRITE = new Set([
  'daily', 'share-dynamic', 'dynamic', 'dynamic-image', 'dynamic-edit',
  'comment', 'comment-del', 'danmaku', 'auto', 'dm', 'fav', 'reply-draft',
]);

function runBiliCli(command, args, timeoutMs) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [BILI_CLI, command, ...args], {
      cwd: REPO,
      env: process.env,
      windowsHide: true,
    });
    let out = '';
    let err = '';
    let done = false;
    const cap = 40000;
    const push = (buf, isErr) => {
      const text = buf.toString('utf8');
      if (isErr) { if (err.length < cap) err += text; } else if (out.length < cap) out += text;
    };
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      try { child.kill('SIGKILL'); } catch { /* ignore */ }
      resolve({ timedOut: true, out, err });
    }, timeoutMs);
    child.stdout.on('data', (buf) => push(buf, false));
    child.stderr.on('data', (buf) => push(buf, true));
    child.on('error', (error) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ error, out, err });
    });
    child.on('close', (code) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ code, out, err });
    });
  });
}

server.tool(
  'bili_cli',
  'B站工具箱（surfcore/plugins/surfcore/tools/bili.mjs 的统一入口）。读类随时可用：help 看全部命令、search 关键词搜视频、video 不点开也知道视频讲什么、subtitles 拉官方字幕、debrief 一条龙看懂视频（封面+字幕+弹幕+热评+抽帧）、watch-video 抽帧九宫格、covers 封面、whois 查昵称、watch-history 她看过什么、feed 选题、likes 收到的赞、session 确认登录的是哪个号。写类（真发出去）：dynamic 发动态、dynamic-image 图文动态、dynamic-edit 改动态、comment 发评论、comment-del 删自己的评论、danmaku 直播间弹幕、dm 私信主人、share-dynamic 每日分享 —— 必须 confirm=true，且参数里要带 --go（只想预演就带 --dry）。',
  {
    command: z.string().describe('bili.mjs 的子命令，例如 search / debrief / subtitles / dynamic / comment'),
    args: z.array(z.string()).optional().describe('透传给子命令的参数数组，例如 ["BV1xx411c7mD","--print","80"]'),
    confirm: z.boolean().optional().describe('写命令必须 true'),
    timeoutMs: z.number().optional().describe('超时毫秒，默认 120000，最大 300000'),
  },
  async ({ command, args, confirm, timeoutMs }) => {
    try {
      const cmd = String(command ?? '').trim();
      if (!BILI_READ.has(cmd) && !BILI_WRITE.has(cmd)) {
        return fail(new Error(`不认识的 bili 命令：${cmd}（先调 command="help" 看清单）`));
      }
      const list = (Array.isArray(args) ? args : []).map((a) => String(a));
      if (BILI_WRITE.has(cmd)) {
        if (confirm !== true) {
          return ok(json({ dryRun: true, command: cmd, args: list, hint: '这是会真的发出去的命令；确认无误请带 confirm=true 再调，并且参数里要有 --go（--dry 只预演）' }));
        }
        if (!list.includes('--go') && !list.includes('--dry')) {
          return ok(json({ needFlag: true, command: cmd, hint: '写命令必须显式带 --go（真的发）或 --dry（只预演）' }));
        }
      }
      const ms = Math.min(300000, Math.max(5000, Math.round(Number(timeoutMs) || 120000)));
      const started = Date.now();
      const result = await runBiliCli(cmd, list, ms);
      const elapsed = Date.now() - started;
      if (result.error) throw result.error;
      const text = [result.out.trim(), result.err.trim() ? `[stderr]\n${result.err.trim()}` : ''].filter(Boolean).join('\n\n');
      const clipped = text.length > 12000 ? text.slice(0, 12000) + `\n…（已截断，共 ${text.length} 字）` : text;
      if (result.timedOut) {
        return ok(`⏱ 超时 ${ms}ms，这是一个会一直跑的命令（watch / night / auto / dm-await 之类）。已中断。\n\n${clipped}`);
      }
      audit('bili-cli', { command: cmd, args: list, code: result.code, ms: elapsed });
      return ok(`$ bili ${cmd} ${list.join(' ')}\n(exit ${result.code}, ${elapsed}ms)\n\n${clipped || '（没有输出）'}`);
    } catch (error) {
      return fail(error);
    }
  }
);

console.error('[mcp-social] ready');
await server.connect(new StdioServerTransport());
