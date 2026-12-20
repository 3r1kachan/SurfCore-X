/**
 * 独立宿主的最小 DSH 风格 ctx。
 *
 * 插件 lib/index.js 只依赖 ctx 的这几处：
 *   ctx.get('webServer' | 'connection' | 'settings' | 'llm' | 'agentDefaultModel' | 'sessionController' | 'snowlumaControl' | 'llbotControl')
 *   ctx.webServer.register({ kind: 'prefix'|'exact', path, handler })
 *   ctx.on('session/event' | 'session/created', fn)
 *   ctx.effect(fn)  —— 返回清理函数，退出时调用
 *   ctx.log(...)
 *
 * 这里把 webServer.register 收集到内存，由 server.mjs 的 HTTP 服务按注册顺序分派。
 * 其它服务（settings / llm / sessionController）没有 DSH 时保持 undefined，
 * 插件内部对它们都有降级分支（见 lib/index.js / services/*）。
 */
import fs from 'node:fs';
import path from 'node:path';

function parsePort(url) {
  try {
    const u = new URL(String(url));
    if (u.port) return Number(u.port);
    return u.protocol === 'https:' ? 443 : 80;
  } catch {
    return undefined;
  }
}

/** DSH 的本地地址：DSH_WEB_URL → 数据根/config.json 的 dsh.baseUrl。没有就是空串。 */
export function resolveDshBaseUrl(root) {
  const env = String(process.env.DSH_WEB_URL ?? '').trim();
  if (env) return env;
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(root, 'config.json'), 'utf8'));
    const url = String(raw?.dsh?.baseUrl ?? '').trim();
    if (url) return url;
  } catch { /* 配置缺失/坏掉 → 当作没有 DSH */ }
  return '';
}

export function createHostCtx({ root, port: hostPort, log = console.log, snowlumaControl, llbotControl } = {}) {
  const routes = [];
  const disposers = [];
  const dshBaseUrl = resolveDshBaseUrl(root);
  // 独立宿主传入自己的实际监听端口（server.mjs listen 之后再建 ctx）：
  // 插件用 ctx.get('webServer').port 拼 currentDshUrl()，桥接会拿它去连宿主自己。
  // 不传 port 时退回 DSH 地址的端口（兼容旧用法）；没有地址就留空。
  const port = Number.isInteger(hostPort) ? hostPort : parsePort(dshBaseUrl);
  const webServer = {
    protocol: 'http:',
    port,
    register(spec) {
      const entry = {
        kind: spec?.kind === 'exact' ? 'exact' : 'prefix',
        path: String(spec?.path ?? ''),
        handler: spec?.handler,
      };
      routes.push(entry);
      return () => {
        const i = routes.indexOf(entry);
        if (i >= 0) routes.splice(i, 1);
      };
    },
  };

  const values = {
    webServer,
    connection: undefined,
    settings: undefined,
    llm: undefined,
    agentDefaultModel: undefined,
    sessionController: undefined,
    ...(snowlumaControl ? { snowlumaControl } : {}),
    ...(llbotControl ? { llbotControl } : {}),
  };

  const ctx = {
    webServer,
    sessions: undefined,
    permissionPresets: undefined,
    slots: undefined,
    get(name) { return values[name]; },
    on(_event, _fn) { return () => {}; },
    emit() {},
    effect(fn) {
      try {
        const d = fn();
        if (typeof d === 'function') disposers.push(d);
      } catch (error) {
        log?.('[host] ctx.effect 失败：' + (error?.stack || error?.message || error));
      }
    },
    log: (...args) => log?.(...args),
  };

  return {
    ctx,
    routes,
    dshBaseUrl,
    disposeAll() {
      while (disposers.length) {
        try { disposers.pop()(); } catch { /* 清理失败不挡退出 */ }
      }
    },
  };
}
