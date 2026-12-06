/**
 * B站模块（内置）。
 *
 * 真正的实现是 `plugins/surfcore/tools/bili.mjs`（CLI）+ `lib/index.js` 的 handleBili。
 * 模块这一层只负责：默认行为（分区/每日分享）、额度、以及「关掉就真的关掉」。
 */
import { json, wrap } from '../../../lib/modules/http.js';
import { createBiliFeature } from './feature.js';

export async function setup(ctx) {
  const feature = createBiliFeature({ apiPrefix: ctx.apiPrefix, shared: ctx.shared, log: (...a) => ctx.log(...a) });
  ctx.routeTop('ANY', '/bili', (req, res, url) => feature.handleBili(req, res, url));
  ctx.route('GET', '/status', wrap(async (req, res) => {
    const status = await ctx.core.bili?.status?.();
    if (!status) {
      json(res, 501, { ok: false, code: 'module.capability-missing', error: '核心没给 bili 能力（permissions 里要写 bili）', hint: '检查模块 manifest 的 permissions' });
      return;
    }
    json(res, 200, { ok: true, module: 'bili', ...status });
  }));

  ctx.route('GET', '/defaults', wrap(async (req, res) => {
    const cfg = ctx.config.get();
    json(res, 200, {
      ok: true,
      partition: cfg.defaultPartition || null,
      dailyShare: cfg.dailyShare,
      dailyShareTime: cfg.dailyShareTime || null,
      maxPerDay: cfg.maxPerDay,
      searchLimit: cfg.searchLimit,
    });
  }));

  // 给别的模块/脚本留的钩子：谁想在「每天分享」前后加点什么，订阅这个事件即可。
  ctx.on('bili.daily-share', (payload) => ctx.log('每日分享事件：%s', JSON.stringify(payload ?? {})));
}

export async function start(ctx) {
  const cfg = ctx.config.get();
  ctx.log('B站模块已启动：默认分区=%s 每日分享=%s', cfg.defaultPartition || '自动', cfg.dailyShare ? cfg.dailyShareTime : '关');
}
