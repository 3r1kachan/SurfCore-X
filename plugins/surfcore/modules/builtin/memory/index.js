/**
 * 记忆模块（内置）。
 *
 * 实现分散在三处：`lib/index.js` 的 handleMemory/handleMemoryCard、
 * `src/bili-memory.js`、SnowLuma 的 qq_memory_*。
 * 模块层给设置页一个「现在存了多少」的只读快照，并把「对谁生效」这类策略收在一处。
 */
import fs from 'node:fs';
import path from 'node:path';
import { json, wrap } from '../../../lib/modules/http.js';
import { vectorMemoryConfig, vectorMemoryPathsNow, vectorMemoryStatusNow } from '../../../lib/vector-memory.js';
import { handleMemory } from './feature.js';

function dirStats(dir) {
  let files = 0;
  let bytes = 0;
  let newest = 0;
  try {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        const sub = dirStats(full);
        files += sub.files;
        bytes += sub.bytes;
        newest = Math.max(newest, sub.newest);
        continue;
      }
      try {
        const stat = fs.statSync(full);
        files += 1;
        bytes += stat.size;
        newest = Math.max(newest, stat.mtimeMs);
      } catch { /* 文件刚好被删，忽略 */ }
    }
  } catch {
    return { files, bytes, newest, missing: true };
  }
  return { files, bytes, newest, missing: false };
}

export async function setup(ctx) {
  // 接管内核原来的 /dsh-surfcore/api/memory（代码已从 lib/index.js 搬进本目录的 feature.js）
  ctx.routeTop('ANY', '/memory', (req, res, url) => handleMemory(req, res, url));
  ctx.route('GET', '/stats', wrap(async (req, res) => {
    const cfg = ctx.config.get();
    const root = ctx.paths?.stateDir ?? '';
    const memoryDir = root ? path.join(root, 'memory') : '';
    const stats = memoryDir ? dirStats(memoryDir) : { files: 0, bytes: 0, newest: 0, missing: true };
    json(res, 200, {
      ok: true,
      module: 'memory',
      dir: memoryDir || null,
      files: stats.files,
      bytes: stats.bytes,
      updatedAt: stats.newest ? new Date(stats.newest).toISOString() : null,
      policy: { autoSummary: cfg.autoSummary, minTurns: cfg.minTurns, scope: cfg.scope, keepDays: cfg.keepDays, maxItems: cfg.maxItems },
    });
  }));
  // 主页面分区：只读统计 stateDir/memory 与模块 dataDir 的文件数/大小；目录不存在或读不了记 missing，不抛错。
  try {
    ctx.dashboard?.register({
      id: 'overview',
      title: '记忆',
      order: 70,
      icon: 'book',
      kind: 'status',
      collect: async () => {
        const cfg = ctx.config.get() ?? {};
        const root = ctx.paths?.stateDir ?? '';
        const memoryDir = root ? path.join(root, 'memory') : '';
        const ms = memoryDir ? dirStats(memoryDir) : { files: 0, bytes: 0, newest: 0, missing: true };
        const ds = ctx.dataDir ? dirStats(ctx.dataDir) : { files: 0, bytes: 0, newest: 0, missing: true };
        return {
          enabled: true,
          running: true,
          files: ms.files + ds.files,
          bytes: ms.bytes + ds.bytes,
          updatedAt: ms.newest ? new Date(ms.newest).toISOString() : null,
          stateDir: { files: ms.files, bytes: ms.bytes, missing: ms.missing },
          dataDir: { files: ds.files, bytes: ds.bytes, missing: ds.missing },
          engine: cfg.engine ?? 'keyword',
          scope: cfg.scope ?? 'all',
          keepDays: cfg.keepDays ?? 30,
        };
      },
    });
  } catch (error) {
    ctx.log('记忆模块：注册主页面分区失败：%s', String(error?.message ?? error));
  }
  // 检索引擎：向量是「第二引擎」，默认关；配置成 vector 但索引/模型没就绪时如实回落关键词。
  ctx.route('GET', '/engine', wrap(async (req, res) => {
    const cfg = ctx.config.get();
    let status = null;
    try {
      status = vectorMemoryStatusNow(vectorMemoryConfig({ engine: cfg.engine, embeddingModel: cfg.embeddingModel, topK: cfg.topK }));
    } catch (error) {
      status = { error: String(error?.message ?? error) };
    }
    const requested = cfg.engine ?? 'keyword';
    const ready = Boolean(status?.service?.ok) && Number(status?.indexed ?? 0) > 0;
    json(res, 200, {
      ok: true,
      module: 'memory',
      requested,
      effective: requested === 'vector' && !ready ? 'keyword' : requested,
      reason: requested === 'vector'
        ? (ready ? 'ok' : (!status?.service?.ok ? `embedding 不可用（${status?.service?.error ?? '未配置'}）` : '索引为空'))
        : 'keyword-by-config',
      model: status?.model ?? cfg.embeddingModel ?? '(本地默认)',
      topK: cfg.topK ?? 5,
      indexed: Number(status?.indexed ?? 0),
      paths: (() => { try { return vectorMemoryPathsNow(); } catch { return null; } })(),
      status,
      hint: '选向量但没索引时自动用关键词；先用关键词跑通，再切向量。',
    });
  }));
}

export async function start(ctx) {
  const cfg = ctx.config.get();
  ctx.log('记忆模块已启动：自动提炼=%s 范围=%s 保留=%s 天', cfg.autoSummary, cfg.scope, cfg.keepDays);
}
