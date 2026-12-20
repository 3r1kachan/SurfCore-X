/**
 * 模板模块：B站自主直播（只演示接口，不真的推流）。
 *
 * 跟着这个文件抄，就能写出一个「能在设置页开关、能存配置、能造工具、能接事件」的模块：
 *   1. manifest.json 声明 id / 权限 / 配置 / 面板分组
 *   2. setup(ctx) 里注册路由与工具（ctx.route → /api/modules/<id>/<path>）
 *   3. start(ctx) 里做"启用后"的动作，stop(ctx) 里收尾
 *   4. 要别的模块配合就用 ctx.on/emit 走事件，不要 import 对方
 */
import { json, wrap } from '../../../lib/modules/http.js';

export async function setup(ctx) {
  // GET /api/modules/bili-live/status —— 设置页与排错都靠它
  ctx.route('GET', '/status', wrap(async (req, res) => {
    const cfg = ctx.config.get();
    json(res, 200, {
      ok: true,
      module: ctx.id,
      status: 'planned',
      message: '接口已预留：推流/弹幕/场控还没实现；把实现写进 start() 即可',
      roomId: cfg.roomId || '(账号默认房间)',
      autoStart: cfg.autoStart,
      note: 'B站工具链走 ctx.core.bili（需要 permissions 里的 bili）',
    });
  }));

  // 模块自己的工具：会出现在 QQ 侧工具表里（经 mcp-modules）
  ctx.registerTool({
    name: 'surfcore_live_status',
    description: '查看 B站直播模块的状态与配置（只读，排错用）。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: async () => {
      const cfg = ctx.config.get();
      return {
        text: [
          `模块：${ctx.id}`,
          `状态：planned（未实现推流）`,
          `房间：${cfg.roomId || '账号默认'}`,
          `自动开播：${cfg.autoStart ? '开' : '关'}`,
        ].join('\n'),
      };
    },
  });

  // 订阅别的模块/内核发出的事件（这里演示"记忆同步后可以自动开播"的位置）
  ctx.on('bili.memory.synced', (payload) => {
    const cfg = ctx.config.get();
    if (!cfg.autoStart) return;
    ctx.log('记忆同步完成，准备开播（模板未实现）：%s', String(payload?.at ?? ''));
    // 真正实现时：这里调 ctx.core.bili 或 spawn 推流进程；失败要 ctx.log 并 emit 一个失败事件
  });
}

export async function start(ctx) {
  const cfg = ctx.config.get();
  ctx.log('B站直播模板已启用（未实现推流）：房间=%s 自动开播=%s', cfg.roomId || '(默认)', cfg.autoStart ? '开' : '关');
}

export async function stop(ctx) {
  ctx.log('B站直播模板已停止');
}
