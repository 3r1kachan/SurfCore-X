/**
 * 贴纸域的「读侧」：只看不写。
 *
 * 为什么先只有读侧：`stickerEntries` / `stickerSyncedAt` 是 bridge `main()` 里的 let，
 * 域内会赋值（`syncStickerLibrary`），搬写侧必须先做访问器对（见 docs/refactor/bridge-domains.md §2.5）。
 * 这一组函数不写状态，可以先建后切。
 */
import { findSticker, formatStickerList } from '../sticker-lib.js';
import { buildStickerMatchHint, detectEmotions, rankStickers } from '../sticker-semantics.js';

export function createStickerReaders(deps = {}) {
  const { getCfg, getStickers, syncStickerLibrary } = deps;
  for (const [k, v] of Object.entries({ getCfg, getStickers, syncStickerLibrary })) {
    if (typeof v !== 'function') throw new Error(`sticker-read 缺少依赖：${k}`);
  }

  function stickerEnabled() {
    return getCfg().socialV2?.sticker?.enabled !== false;
  }

  async function listStickersForV2(query = '', count = 48, force = false) {
    const synced = await syncStickerLibrary(force);
    const entries = synced?.entries ?? getStickers();
    return formatStickerList(entries, query, count);
  }

  async function getStickerImageData(stickerId) {
    const synced = await syncStickerLibrary(false);
    const entry = findSticker(synced?.entries ?? getStickers(), stickerId);
    if (!entry) {
      // 本地没有时，尝试强制刷新一次再找（收藏可能在会话过程中新增）
      const forced = await syncStickerLibrary(true);
      const entry2 = findSticker(forced?.entries ?? getStickers(), stickerId);
      if (!entry2) throw new Error(`找不到表情 ${stickerId}，请先用 qq_list_stickers 获取有效 id`);
      return entry2;
    }
    return entry;
  }

  function stickerMatchFor(messages) {
    const stickerCfg = getCfg().socialV2?.sticker ?? {};
    if (stickerCfg.enabled === false || stickerCfg.includeInPrompt === false) return null;
    if (!Array.isArray(getStickers()) || !getStickers().length) return null;
    // 只看最近 4 条：未读一次可能几十条，全拼进去会把当前情绪稀释掉
    const list = (Array.isArray(messages) ? messages : []).filter((m) => m && !m.isSelf).slice(-4);
    const windowText = list.map((m) => String(m.text || m.plain || '')).join(' ').replace(/\s+/g, ' ').trim();
    if (!windowText) return null;
    // 优先盯「最新一条」：群聊里要接的通常就是最后这句。
    // 用 4 条窗口时，一句「求求别再嘲笑我的回复」会被前后几条闲聊稀释成只有情绪分，
    // #05/#06 打平后按编号排序，结果推不出最贴切的那张（2026-10-24 实测）。
    // 太短（「哈哈」「[图片]」）就没有语义，退回窗口。
    const lastText = String(list[list.length - 1]?.text || list[list.length - 1]?.plain || '').replace(/\s+/g, ' ').trim();
    const focusText = lastText.length >= 4 ? lastText : windowText;
    const matchCfg = stickerCfg.match ?? {};
    const rankOpts = {
      topK: Math.max(1, Math.min(3, Number(matchCfg.topK) || 2)),
      minScore: Number.isFinite(Number(matchCfg.minScore)) ? Number(matchCfg.minScore) : undefined
    };
    let ranked = rankStickers(getStickers(), focusText, rankOpts);
    let usedText = focusText;
    if (!ranked.length && focusText !== windowText) {
      ranked = rankStickers(getStickers(), windowText, rankOpts);
      usedText = windowText;
    }
    if (!ranked.length) return null;
    const moods = detectEmotions(usedText).slice(0, 2).map((h) => h.label);
    return {
      hint: buildStickerMatchHint(ranked, { moods, max: ranked.length }),
      moods,
      matches: ranked.map((r) => ({
        no: r.no,
        ref: `#${String(r.no).padStart(2, '0')}`,
        emotion: r.emotionLabel,
        content: r.content,
        score: r.score
      }))
    };
  }

  return { stickerEnabled, listStickersForV2, getStickerImageData, stickerMatchFor };
}
