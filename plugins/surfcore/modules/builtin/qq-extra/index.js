/**
 * QQ 拓展模块（内置）：动态 + 群管理 + 资料/好友。
 *
 * 这一层不实现 QQ 协议，也不代理消息：真正的工具在 MCP 侧
 * （`mcp__social__qzone_*` / `mcp__social__qq_*` / `mcp__snowluma__qq_*`）。
 * 模块负责的是「归属与开关」——停用它，工具白名单会把这一组全拒掉；
 * 以及给设置页一个能看的额度快照。
 */
import { json, wrap } from '../../../lib/modules/http.js';
import { createQqExtraFeature } from './feature.js';

export async function setup(ctx) {
  const feature = createQqExtraFeature({
    stateDir: ctx.paths?.stateDir ?? '',
    config: () => ctx.config.get(),
    log: (...args) => ctx.log(...args),
  });

  // 内核原来的处理路径已经不存在这一组接口；routeTop 只为本模块自己服务。
  ctx.routeTop('ANY', '/qq-extra', (req, res, url) => {
    const action = url.pathname.replace(/^\/qq-extra\/?/, '');
    if (action === '' || action === 'status') {
      json(res, 200, feature.status());
      return;
    }
    if (action === 'post-log' && req.method === 'POST') {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      json(res, 200, { ok: true, budget: feature.recordPost({ text: body.text }) });
      return;
    }
    json(res, 404, {
      ok: false,
      code: 'qq-extra.route-missing',
      error: `没有这个接口：/${action || '(空)'}`,
      hint: '可用：GET /qq-extra/status、POST /qq-extra/post-log',
    });
  });

  ctx.route('GET', '/tools', wrap(async (req, res) => {
    const list = (ctx.manifest?.tools ?? []).map((t) => ({ name: t.name, ownerOnly: t.ownerOnly === true }));
    json(res, 200, { ok: true, module: 'qq-extra', count: list.length, tools: list });
  }));
}

export async function start(ctx) {
  const cfg = ctx.config.get();
  ctx.log(
    'QQ 拓展已启动：自主发动态=%s（每天 %s 条 / 间隔 %s 小时）群管理=%s（需主人要求=%s）',
    cfg.autoPostDynamic === false ? '关' : '开',
    cfg.dailyPostLimit ?? 1,
    cfg.minGapHours ?? 8,
    cfg.allowGroupAdmin === false ? '关' : '开',
    cfg.adminRequiresOwner === false ? '否' : '是',
  );
}
