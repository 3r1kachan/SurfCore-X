// 贴纸库的「写侧」：保存与从 QQ 同步收藏表情。
//
// 阶段 3-4 从 src/bridge.js 的 main() 里搬出来。这里不持有状态 —— 三条活状态
// （stickerEntries / stickerSyncedAt / stickerStoreWritable）仍住在 main()，
// 通过访问器读写，避免出现两份真相。

import { ensureStickerIndex } from '../sticker-semantics.js';
import { applyStickerNote, findSticker, markStickerUsed, mergeStickerLibrary, saveStickerStore } from '../sticker-lib.js';

export function createStickerStore(deps = {}) {
  const {
    STICKER_FILE,
    getCfg,
    getStickers,
    setStickers,
    getStoreWritable,
    getSyncedAt,
    setSyncedAt,
    getBot,
    getSocialV2State,
    fetchOneBotImage,
    fetchFaceMedia,
    captureSendGuard,
    safeFetchBuffer,
    getMaxMediaBytes,
    sleep,
    randInt,
    enqueueSend,
    fetchImpl = globalThis.fetch,
    qqEngine = null,
    log,
  } = deps;

  for (const [name, value] of Object.entries({ STICKER_FILE, getCfg, getStickers, setStickers, getSyncedAt, setSyncedAt, getBot, log, getMaxMediaBytes })) {
    if (typeof value === 'undefined') throw new Error(`贴纸库写侧缺少依赖：${name}`);
  }

  function saveStickerStoreSafe() {
    if (!getStoreWritable()) return; // 读失败时绝不回写，避免把「损坏」当成「空库」落盘
    try {
      saveStickerStore(STICKER_FILE, getStickers());
    } catch (error) {
      log('保存表情库失败:', error?.message ?? error);
    }
  }

  // 从 SnowLuma OneBot 拉取 QQ 账号收藏表情（fetch_custom_face_detail），并合并进本地库。
  // force=true 时忽略 TTL 强制刷新；失败时返回 null（调用方决定是否使用缓存）。
  async function syncStickerLibrary(force = false) {
    const cfg = getCfg();
    if (cfg.socialV2?.sticker?.enabled === false) return null;
    const rawTtl = Number(cfg.socialV2?.sticker?.syncTtlMs);
    const ttl = Number.isFinite(rawTtl) ? Math.max(0, rawTtl) : 60000;
    const now = Date.now();
    const syncedAt = getSyncedAt();
    if (!force && syncedAt && now - syncedAt < ttl) {
      return { entries: getStickers(), syncedAt, fromCache: true };
    }
    try {
      const count = Math.min(500, Math.max(1, Number(cfg.socialV2?.sticker?.maxListCount) || 100));
      const response = await getBot().request('fetch_custom_face_detail', { count });
      if (!response || response.status !== 'ok' || response.retcode !== 0) {
        throw new Error(`fetch_custom_face_detail 失败: ${response?.wording || response?.retcode || 'unknown'}`);
      }
      // 只有拿到合法数组才允许合并；data 缺失/异常时不能拿空数组清空本地 QQ 表情库。
      if (!Array.isArray(response.data)) {
        throw new Error('fetch_custom_face_detail 返回 data 不是数组，已放弃同步');
      }
      const fetched = response.data;
      let entries = mergeStickerLibrary(getStickers(), fetched, { complete: fetched.length < count });
      // 新收藏的表情在这里拿到编号和情绪/内容兜底标注（QQ 端新增的表情本地一条都没有）
      entries = ensureStickerIndex(entries).entries;
      setStickers(entries);
      setSyncedAt(Date.now());
      saveStickerStoreSafe();
      log(`[sticker] 已同步 QQ 收藏表情 ${fetched.length} 个（本地库 ${entries.length} 条）`);
      return { entries, syncedAt: getSyncedAt(), fromCache: false };
    } catch (error) {
      log(`[sticker] 同步收藏表情失败: ${error?.message ?? error}`);
      return null;
    }
  }

// 修改 QQ 账号里的收藏表情备注（modify_custom_face），并同步本地 desc。
  async function setStickerRemarkV2(stickerId, remark) {
    const synced = await syncStickerLibrary(false);
    const entry = findSticker(synced?.entries ?? getStickers(), stickerId);
    if (!entry) throw new Error(`找不到表情 ${stickerId}，请先用 qq_list_stickers 获取有效 id`);
    const cleanRemark = String(remark ?? '').trim().slice(0, 50);
    const response = await getBot().request('modify_custom_face', { emoji_id: entry.id, desc: cleanRemark });
    if (!response || response.status !== 'ok' || response.retcode !== 0) {
      throw new Error(`modify_custom_face 失败: ${response?.wording || response?.retcode || 'unknown'}`);
    }
    const updated = applyStickerNote(getStickers(), entry.id, {});
    const idx = (updated.entries || []).findIndex((e) => e.id === entry.id);
    if (idx >= 0) {
      updated.entries[idx] = { ...updated.entries[idx], desc: cleanRemark, updatedAt: new Date().toISOString() };
    }
    setStickers(updated.entries);
    saveStickerStoreSafe();
    return getStickers().find((e) => e.id === entry.id) || null;
  }


  // 给本地表情库写一条「AI 自己的理解」（note / tags / usage / emotion / content / keywords）。
  function applyStickerNoteV2(stickerId, patch = {}) {
    const clean = {};
    if (patch.note !== undefined && patch.note !== null) clean.note = String(patch.note);
    if (patch.tags !== undefined && patch.tags !== null) clean.tags = Array.isArray(patch.tags) ? patch.tags.map(String) : String(patch.tags).split(/[,，\s]+/);
    if (patch.usage !== undefined && patch.usage !== null) clean.usage = String(patch.usage);
    if (patch.emotion !== undefined && patch.emotion !== null) clean.emotion = String(patch.emotion);
    if (patch.emotionAlt !== undefined && patch.emotionAlt !== null) clean.emotionAlt = Array.isArray(patch.emotionAlt) ? patch.emotionAlt.map(String) : String(patch.emotionAlt).split(/[,，\s]+/);
    if (patch.content !== undefined && patch.content !== null) clean.content = String(patch.content);
    if (patch.keywords !== undefined && patch.keywords !== null) clean.keywords = Array.isArray(patch.keywords) ? patch.keywords.map(String) : String(patch.keywords).split(/[,，\s]+/);
    const updated = applyStickerNote(getStickers(), stickerId, clean);
    if (!updated.entry) return null;
    setStickers(updated.entries);
    saveStickerStoreSafe();
    return updated.entry;
  }


  // 发送一个收藏表情（按 emoji_id/url/md5 解析，发图片段）。
  async function sendStickerV2(key, stickerRef, options = {}) {
    const assertSendAllowed = captureSendGuard(key);
    // 发送前强制同步一次，确保「刚新增的表情能立即用、刚删除的表情不会继续发」。
    const synced = await syncStickerLibrary(true);
    const entry = findSticker(synced?.entries ?? getStickers(), stickerRef);
    if (!entry) throw new Error(`找不到表情 ${stickerRef}，请先用 qq_list_stickers 获取有效 id（也可以直接用编号 "#01" 发送）`);
    const url = entry.url;
    if (!url) throw new Error(`表情 ${entry.id} 没有可发送的图片地址`);
    const [kind, id] = key.split(':');
    const segments = [];
    const replyToMessageId = options.replyToMessageId;
    const atUserId = options.atUserId;
    // 仿真常识：一条消息只能是一张表情，不能在同一气泡里附带文字说明。
    if (replyToMessageId !== undefined && replyToMessageId !== null && String(replyToMessageId).trim() !== '') {
      const rid = String(replyToMessageId).trim();
      if (!/^-?[1-9]\d*$/.test(rid)) throw new Error('replyToMessageId 必须是非零整数（消息 id 可能为负数）');
      segments.push({ type: 'reply', data: { id: rid } });
    }
    if (atUserId !== undefined && atUserId !== null && String(atUserId).trim() !== '') {
      const at = String(atUserId).trim();
      if (!/^\d+$/.test(at)) throw new Error('atUserId 必须是正整数 QQ 号，且不能为 all');
      segments.push({ type: 'at', data: { qq: at } });
    }
    // 在桥接内完成带 DNS 固定、逐跳校验和大小限制的下载；不能把 URL 交给网关重新抓取。
    let image;
    try {
      image = await safeFetchBuffer(url, getMaxMediaBytes());
    } catch (error) {
      throw new Error(`表情 ${entry.id} 的图片下载失败（QQ CDN 网络异常或地址已失效）：${error?.message ?? error}`);
    }
    segments.push({ type: 'image', data: { file: 'base64://' + image.buffer.toString('base64') } });
    const action = kind === 'private' ? 'send_private_msg' : 'send_group_msg';
    const params = kind === 'private' ? { user_id: Number(id), message: segments } : { group_id: Number(id), message: segments };
    const cfg = getCfg();
    // 与文本发送共用同一条串行链，保证「先文字后表情」的真人顺序不被并发工具调用打乱。
    const data = await enqueueSend(async () => {
      // 真人发表情前通常会有短暂停顿，避免「文字刚发完表情立刻跟上」的机械感。
      await sleep(randInt(800, 2000));
      assertSendAllowed();
      if (qqEngine && typeof qqEngine.request === 'function') {
        return qqEngine.request(action, params, { timeoutMs: 15000 });
      }
      // 兼容独立调用（单测）未注入 qqEngine 的情况：保留原直连实现。
      const httpUrl = String(cfg.snowluma?.httpUrl || 'http://127.0.0.1:3000').replace(/\/+$/, '');
      const res = await fetchImpl(`${httpUrl}/${action}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(cfg.snowluma?.accessToken ? { authorization: `Bearer ${cfg.snowluma.accessToken}` } : {})
        },
        body: JSON.stringify(params),
        signal: AbortSignal.timeout(15000)
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || body.status !== 'ok' || body.retcode !== 0) {
        const hint = res.status === 426 ? '（HTTP 426：snowluma.httpUrl 可能指向了 WebSocket 端口，请检查 config.json 的 snowluma.httpUrl 是否为 OneBot HTTP API 地址）' : '';
        throw new Error(`OneBot ${action} 失败: ${body.wording || body.retcode || res.status}${hint}`);
      }
      return body.data;
    });
    // 更新本地使用统计
    const updated = markStickerUsed(getStickers(), entry.id, 'sticker');
    setStickers(updated.entries);
    saveStickerStoreSafe();
    return { entry: updated.entry, messageId: data?.message_id ?? null };
  }

  async function collectStickerV2(key, messageRef, remark, meta = {}) {
    const assertSendAllowed = captureSendGuard(key);
    const st = getSocialV2State(key);
    const found = (st.recentMessages || []).find((m) => m && (String(m.seq) === String(messageRef) || (m.messageId && String(m.messageId) === String(messageRef))));
    if (!found) throw new Error('找不到这条消息，请确认 messageId/seq 有效且属于当前会话');
    if (found.isSelf) throw new Error('不能收藏自己发的表情，只能收藏群友发的');
    const mediaList = Array.isArray(found.media) ? found.media : [];
    if (!mediaList.length) throw new Error('这条消息没有可收藏的图片/表情');
    const media = mediaList[0];
    let file = '';
    if (media?.kind === 'image') {
      // 优先取图片字节转 base64，避免 SnowLuma 直接下载聊天图片 URL 失败（带签名/防盗链）。
      // 严禁把消息里的原始 media.url / media.file 直接交给 OneBot 去下载：那会绕过 SSRF/本地文件防护。
      const img = await fetchOneBotImage(media);
      if (img?.buffer) {
        file = 'base64://' + img.buffer.toString('base64');
      } else {
        throw new Error('无法安全获取该图片字节，已拒绝收藏');
      }
    } else if (media?.kind === 'face') {
      const face = await fetchFaceMedia(media);
      if (face?.buffer) file = 'base64://' + face.buffer.toString('base64');
    }
    if (!file) throw new Error('无法获取该表情的图片源');
    assertSendAllowed();
    const addRes = await getBot().request('add_custom_face', { file });
    if (!addRes || addRes.status !== 'ok' || addRes.retcode !== 0) {
      throw new Error(`add_custom_face 失败: ${addRes?.wording || addRes?.retcode || 'unknown'}`);
    }
    const emojiId = String(addRes.data?.emoji_id || '');
    if (!emojiId) throw new Error('add_custom_face 未返回 emoji_id');
    const maxRemarkChars = Math.max(1, Number(cfg.socialV2?.sticker?.collect?.maxRemarkChars) || 20);
    const cleanRemark = String(remark ?? '').trim().slice(0, maxRemarkChars);
    if (cleanRemark) {
      assertSendAllowed();
      const modRes = await getBot().request('modify_custom_face', { emoji_id: emojiId, desc: cleanRemark });
      if (!modRes || modRes.status !== 'ok' || modRes.retcode !== 0) {
        log(`[sticker] 收藏成功但备注失败 ${emojiId}: ${modRes?.wording || modRes?.retcode || 'unknown'}`);
      }
    }
    // 强制刷新本地库，让刚收藏的表情立即可用（并在合并时拿到编号 + 兜底情绪/内容）。
    const synced = await syncStickerLibrary(true);
    const entry = findSticker(synced?.entries ?? getStickers(), emojiId);
    // 收藏时模型看过图，顺手给的 emotion/content 比事后自动推断准，直接落到本地库。
    let tagged = entry;
    if (entry && (meta.emotion || meta.content || (Array.isArray(meta.keywords) && meta.keywords.length))) {
      tagged = applyStickerNoteV2(entry.id, {
        emotion: meta.emotion,
        content: meta.content,
        keywords: meta.keywords
      }) || entry;
    }
    return { emojiId, entry: tagged || null, remark: cleanRemark };
  }

  return { saveStickerStoreSafe, syncStickerLibrary, setStickerRemarkV2, applyStickerNoteV2, sendStickerV2, collectStickerV2 };
}
