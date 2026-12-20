/**
 * 语音模块（内置）。
 *
 * 它只做三件事：把语音的配置边界说清楚、给设置页一个自检入口、把端口健康状态暴露出来。
 * 真正的合成/发送在 `lib/index.js` 的 handleVoice 与 bridge 的 voice-core 里 ——
 * 模块化的意义是「可以整块关掉」：停用后 qq_send_voice / qq_list_voices 会被工具白名单拒绝，
 * /voice 系列 API 也会返回 409，而不是假装成功。
 */
import net from 'node:net';
import { json, wrap } from '../../../lib/modules/http.js';
import { createVoiceFeature } from './feature.js';

function probe(port, timeoutMs = 500) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
    try {
      socket.connect(Number(port) || 0, '127.0.0.1');
    } catch {
      finish(false);
    }
  });
}

export async function setup(ctx) {
  // 接管内核原来的 /dsh-surfcore/api/voice*（代码已搬进本目录的 feature.js）
  const feature = createVoiceFeature({ apiPrefix: ctx.apiPrefix, dshUrl: () => ctx.shared.dshUrl, log: (...a) => ctx.log(...a) });
  ctx.routeTop('ANY', '/voice', (req, res, url) => feature.handleVoice(req, res, url));
  ctx.route('GET', '/health', wrap(async (req, res) => {
    const cfg = ctx.config.get();
    const [edge, breeze] = await Promise.all([probe(cfg.edgePort), probe(cfg.breezePort)]);
    json(res, 200, {
      ok: true,
      module: 'voice',
      engine: cfg.engine,
      ports: {
        edge: { port: cfg.edgePort, up: edge },
        breeze: { port: cfg.breezePort, up: breeze },
      },
      ready: cfg.engine === 'breeze' ? breeze : edge,
      hint: edge || breeze ? '至少一个引擎在线，可以发语音。' : '两个引擎都不在线：启动 services 或改用打字。',
    });
  }));

  ctx.route('GET', '/limits', wrap(async (req, res) => {
    const cfg = ctx.config.get();
    json(res, 200, {
      ok: true,
      maxChars: cfg.maxChars,
      speed: cfg.speed,
      note: 'config.json 的 socialV2.voice.* 若更严格，以那边为准。',
    });
  }));

  // 主页面分区：端口探测复用上面的 probe()；读配置/探测失败会作为该分区的 error 返回，不影响其它模块。
  try {
    ctx.dashboard?.register({
      id: 'overview',
      title: '语音合成',
      order: 40,
      icon: 'mic',
      kind: 'status',
      collect: async () => {
        const cfg = ctx.config.get() ?? {};
        const [edgeAlive, breezeAlive] = await Promise.all([probe(cfg.edgePort), probe(cfg.breezePort)]);
        return {
          enabled: true,
          engine: cfg.engine ?? '',
          edgePort: cfg.edgePort ?? null,
          breezePort: cfg.breezePort ?? null,
          edgeAlive,
          breezeAlive,
        };
      },
    });
  } catch (error) {
    ctx.log('语音模块：注册主页面分区失败：%s', String(error?.message ?? error));
  }

  // 示范：模块自己造一个 MCP 工具（经 mcp-modules 暴露，模型能直接调）。
  // 只读、无副作用——任何有副作用的工具都要自己想清楚"群友能不能触发它"。
  ctx.registerTool({
    name: 'surfcore_voice_status',
    description: '查 SurfCore 语音引擎健康：edge / breeze 本地端口是否在线、当前用哪个引擎、单条字数上限。只读，不发消息、不合成。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: async () => {
      const cfg = ctx.config.get();
      const [edge, breeze] = await Promise.all([probe(cfg.edgePort), probe(cfg.breezePort)]);
      const ready = cfg.engine === 'breeze' ? breeze : edge;
      return {
        text: [
          `引擎：${cfg.engine}`,
          `edge :${cfg.edgePort} ${edge ? '在线' : '离线'}`,
          `breeze :${cfg.breezePort} ${breeze ? '在线' : '离线'}`,
          `字数上限：${cfg.maxChars}，语速：${cfg.speed}%`,
          ready ? '结论：可以发语音。' : '结论：当前引擎不在线，发语音会失败，改用打字。',
        ].join('；'),
      };
    },
  });
}

export async function start(ctx) {
  ctx.log('语音模块已启动：engine=%s edge=%s breeze=%s', ctx.config.get().engine, ctx.config.get().edgePort, ctx.config.get().breezePort);
  // 每 10 分钟打一次健康事件，别的地方（宠物/自检）可以订阅，但不强依赖。
  ctx.every(10 * 60 * 1000, async () => {
    const cfg = ctx.config.get();
    const up = await probe(cfg.engine === 'breeze' ? cfg.breezePort : cfg.edgePort);
    ctx.emit('voice.health', { engine: cfg.engine, up, at: new Date().toISOString() });
  });
}

export async function stop() {
  // 定时器由 ModuleHost 统一清理；这里留个钩子方便以后加「正在合成的请求」优雅收尾。
}
