/**
 * Minecraft 模块（内置，默认关闭）。
 *
 * 真正的实现在 `extras/mc-mcp/server.mjs`（独立 MCP 进程，mineflayer + pathfinder + pvp）。
 * 这一层只负责：把连接参数与行为边界收在一处、给设置页一个可以直接连/断的入口。
 * 注意：工具白名单里的名字是 `mcp__minecraft__*` —— 停用本模块后整组工具会被拒绝，
 * 但已经连上的游戏进程不会被踢（那是 mc-mcp 自己的事，见 extras/mc-mcp/LAWS.md）。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { json, wrap } from '../../../lib/modules/http.js';
import { handleMc, setApiPrefix, setShared } from './feature.js';

export async function setup(ctx) {
  // 把内核的 API 前缀与活引用注入给小模块（feature 原来是闭包，靠这两行拿环境）。
  setApiPrefix(ctx.apiPrefix);
  setShared(ctx.shared);
  // 接管内核原来的 /dsh-surfcore/api/mc*（代码已搬进本目录的 feature.js）
  ctx.routeTop('ANY', '/mc', (req, res, url) => handleMc(req, res, url));
  ctx.route('GET', '/target', wrap(async (req, res) => {
    const cfg = ctx.config.get();
    json(res, 200, {
      ok: true,
      module: 'minecraft',
      host: cfg.host,
      port: cfg.port,
      username: cfg.username,
      version: cfg.version || null,
      target: `${cfg.host}:${cfg.port}`,
      note: '真正连接由 mc-mcp 进程执行；这里只给参数。',
    });
  }));

  ctx.route('GET', '/policy', wrap(async (req, res) => {
    const cfg = ctx.config.get();
    json(res, 200, {
      ok: true,
      autoConnect: cfg.autoConnect,
      allowAttack: cfg.allowAttack,
      // 攻击玩家是硬红线，配置里不给开关，避免被误改。
      allowAttackPlayers: false,
      safeRadius: cfg.safeRadius,
    });
  }));

  /**
   * MCP 归属说明：`mcp-minecraft` 这个 server 是 DSH profile 里的插件条目，
   * 不是模块能启停的东西（模块只能管 game-side agent 的进程）。
   * 这里把"到底注册没有、路径对不对"读出来给设置页看，省得用户以为是模块坏了。
   */
  ctx.route('GET', '/mcp', wrap(async (req, res) => {
    const profile = process.env.DSH_PROFILE_DIR
      || path.join(process.env.DSH_HOME || path.join(os.homedir(), '.dsh'), 'profiles', 'desktop');
    const patch = path.join(profile, 'cordis.patch.yml');
    let text = '';
    try { text = fs.readFileSync(patch, 'utf8'); } catch {
      json(res, 200, {
        ok: true, registered: false, profile, patch,
        note: '读不到 profile 的 cordis.patch.yml（可能不是桌面端，或 profile 名不叫 desktop）。',
        hint: '检查 ~/.dsh/profiles/<profile>/cordis.patch.yml 里有没有 id: mcp-minecraft',
      });
      return;
    }
    const index = text.indexOf('id: mcp-minecraft');
    const registered = index >= 0;
    const window = registered ? text.slice(index, index + 800) : '';
    const script = /mc-mcp[\\/]server\.mjs/.test(window) ? (window.match(/[A-Za-z]:\\[^\n",]*mc-mcp[\\/]server\.mjs/) ?? [])[0] ?? '' : '';
    json(res, 200, {
      ok: true,
      registered,
      profile,
      script,
      note: registered
        ? 'mcp-minecraft 由 DSH profile 注册（不是模块注册的）：停用本模块只会让 mcp__minecraft__* 工具被拒，进程与这个 server 仍由 DSH 管理。'
        : 'profile 里没有 mcp-minecraft 条目：Minecraft 工具不会出现在工具表里，需要手工加（见 docs/guides/MODULES.md §Minecraft）。',
      hint: registered ? '' : '在 cordis.patch.yml 里加 mcp-minecraft 块，或用 scripts/setup-dsh.mjs 安装后再手工补。',
    });
  }));

  // 主页面分区：只读启停/连接参数摘要（真正连没连上看 mc-mcp 进程，这里不做额外探测）。
  try {
    ctx.dashboard?.register({
      id: 'overview',
      title: '电脑操控（Minecraft）',
      order: 80,
      icon: 'gamepad',
      kind: 'status',
      collect: async () => {
        const cfg = ctx.config.get() ?? {};
        return {
          enabled: true,
          running: true,
          host: cfg.host ?? '',
          port: cfg.port ?? null,
          username: cfg.username ?? '',
          version: cfg.version || null,
          target: `${cfg.host}:${cfg.port}`,
          autoConnect: cfg.autoConnect === true,
          allowAttack: cfg.allowAttack !== false,
          safeRadius: cfg.safeRadius ?? null,
        };
      },
    });
  } catch (error) {
    ctx.log('Minecraft 模块：注册主页面分区失败：%s', String(error?.message ?? error));
  }
}

export async function start(ctx) {
  const cfg = ctx.config.get();
  ctx.log('Minecraft 模块已启用：%s:%s as %s（自动连服=%s）', cfg.host, cfg.port, cfg.username, cfg.autoConnect);
}
