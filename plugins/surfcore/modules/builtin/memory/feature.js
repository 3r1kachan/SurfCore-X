/**
 * memory 模块的接口实现：QQ ⇄ B站 的双向脱敏记忆同步。
 *
 * 这段代码原本是 plugins/surfcore/lib/index.js 里的 `handleMemory()`，
 * 2026-11-29 模块化时整块搬过来 —— 搬走后内核不再持有「记忆同步」的逻辑，
 * 停用 memory 模块，`/api/memory` 这个接口就不存在了。
 *
 * 依赖全部走 import（同进程、同一份代码），不需要内核注入任何东西。
 */
import fs from 'node:fs';
import path from 'node:path';

import { QQ_CONFIG, maskPath } from '../../../lib/paths.js';
import { backupFile } from '../../../lib/store.js';
import { PRIVACY_POLICY_VERSION } from '../../../lib/privacy.js';
import { json, readBody } from '../../../lib/http-guard.js';
import { callBridge } from '../../../lib/bridge.js';
import {
  auditTail, biliToQqStatus, memoryStatus, previewQqForBili, rebuildAllPrompts,
  refreshBiliToQq, scanBiliFeedForCandidates, scanQqFeedForCandidates, syncQqToBili,
} from '../../../lib/memory.js';
import { activeMemoryPaths } from '../../../../../src/character-persona.js';

/** QQ 侧运行时目录（原来是 index.js 里的闭包函数，搬过来时一并带上）。 */
function QQ_STATE_DIR() {
  return path.join(path.dirname(QQ_CONFIG), 'state');
}

export async function handleMemory(req, res, url) {
  if (req.method === 'GET') {
    const previewChars = Math.max(200, Math.min(20_000, Number(url.searchParams.get('chars')) || 4000));
    json(res, 200, {
      ok: true,
      status: memoryStatus(),
      qqPreview: previewQqForBili({ maxChars: previewChars }),
      biliPreview: biliToQqStatus().briefPreview,
      audit: auditTail(40),
      policyVersion: PRIVACY_POLICY_VERSION,
    });
    return;
  }
  const body = JSON.parse(await readBody(req) || '{}');
  if (body.action === 'sync') {
    const result = syncQqToBili({ force: true });
    json(res, 200, result);
    return;
  }
  if (body.action === 'refresh-bili') {
    const result = await refreshBiliToQq({ callBridge });
    json(res, 200, result);
    return;
  }
  if (body.action === 'scan-align') {
    const qq = scanQqFeedForCandidates({ maxMessages: 1200 });
    const bili = await scanBiliFeedForCandidates({ maxPages: 2 });
    json(res, 200, { ok: true, qq, bili });
    return;
  }
  if (body.action === 'rebuild') {
    json(res, 200, { ok: true, ...rebuildAllPrompts() });
    return;
  }
  if (body.action === 'purge') {
    const feed = path.join(QQ_STATE_DIR(), 'qq-public-feed.jsonl');
    backupFile(activeMemoryPaths().qqForBili, 'qq-memory-before-purge');
    for (const file of [feed, activeMemoryPaths().qqForBili, path.join(activeMemoryPaths().dir, 'sync-state.json')]) {
      try { fs.rmSync(file, { force: true }); } catch {}
    }
    json(res, 200, { ok: true, purged: [feed, activeMemoryPaths().qqForBili].map(maskPath), note: '已清空 QQ→B站 记忆与原始公开 feed；对齐表不受影响。' });
    return;
  }
  json(res, 400, { ok: false, error: '未知 action' });
}
