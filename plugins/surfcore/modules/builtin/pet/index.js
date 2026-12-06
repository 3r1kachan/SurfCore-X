/**
 * 陪伴模块（内置）。
 *
 * 对应 `lib/index.js` 的 handlePet / pet-service 与 `src/pet*.js`。
 * 模块层负责：主动行为的开关与间隔、称呼覆盖、以及给设置页一个「现在她在跟谁亲」的只读视图。
 */
import { json, wrap } from '../../../lib/modules/http.js';
import { createPetFeature } from './feature.js';

export async function setup(ctx) {
  const feature = createPetFeature({ apiPrefix: ctx.apiPrefix, shared: ctx.shared, log: (...a) => ctx.log(...a) });
  ctx.routeTop('ANY', '/pet', (req, res, url) => feature.handlePet(req, res, url));
  ctx.route('GET', '/status', wrap(async (req, res) => {
    const cfg = ctx.config.get();
    json(res, 200, {
      ok: true,
      module: 'pet',
      proactive: cfg.proactive,
      gapMinutes: cfg.proactiveGapMin,
      pokeBack: cfg.pokeBack,
      callName: cfg.callName || null,
      intimacyDecay: cfg.intimacyDecay,
    });
  }));

  // 主动搭话的「闸」：别的模块可以订阅这个事件决定要不要放行（返回 {stop:true} 即可拦下）。
  ctx.on('pet.before-proactive', (payload) => {
    const cfg = ctx.config.get();
    if (!cfg.proactive) return { stop: true, reason: 'proactive-off' };
    const last = Number(payload?.lastAt ?? 0);
    const gap = Number(cfg.proactiveGapMin || 90) * 60 * 1000;
    if (last && Date.now() - last < gap) return { stop: true, reason: 'too-soon' };
    return undefined;
  });
}

export async function start(ctx) {
  ctx.log('陪伴模块已启动：主动=%s 间隔=%s 分钟', ctx.config.get().proactive, ctx.config.get().proactiveGapMin);
}
