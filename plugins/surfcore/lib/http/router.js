/**
 * 路由注册 + 四道闸（契约见 docs/contracts/kernel.md §2）
 *
 * 顺序固定：回环 → 同源（非 GET）→ application/json（非 GET）→ DSH 会话 Cookie。
 * 任何一道不过都直接结束响应，不进业务 handler。
 */
import { isLoopbackReq, json, sameOrigin } from '../http-guard.js';

/**
 * @param {object} deps
 * @param {(name:string)=>any} deps.ctxGet       等价 ctx.get
 * @param {(kind:'prefix'|'exact', path:string, handler:Function)=>any} deps.register 真正注册到 DSH 的 webServer
 * @param {(msg:string, ...rest:any[])=>void} deps.log
 * @param {Array<Function>} [deps.disposers]     收集注销句柄
 */
export function createRoute({ ctxGet, register, log, disposers = [] }) {
  function route(kind, pathname, handler) {
    const wrapped = async (req, res) => {
      if (!isLoopbackReq(req)) { json(res, 403, { ok: false, error: '只接受本机回环访问' }); return; }
      if (req.method !== 'GET' && !sameOrigin(req)) { json(res, 403, { ok: false, error: '跨站请求被拒绝' }); return; }
      if (req.method !== 'GET' && !String(req.headers['content-type'] ?? '').toLowerCase().includes('application/json')) {
        json(res, 415, { ok: false, error: '写操作必须是 application/json' });
        return;
      }
      try {
        const conn = ctxGet('connection');
        if (conn && typeof conn.requestRejection === 'function') {
          const code = conn.requestRejection(req);
          if (code !== undefined && code !== null && code !== false) {
            res.statusCode = typeof code === 'number' ? code : 403;
            res.end();
            return;
          }
        }
        await handler(req, res);
      } catch (error) {
        log('API 失败：', error?.message ?? error);
        try { json(res, 500, { ok: false, error: String(error?.message ?? error) }); } catch { /* 响应已结束 */ }
      }
    };

    const dispose = register(kind, pathname, wrapped);
    if (typeof dispose === 'function') disposers.push(dispose);
    return dispose;
  }

  return { route };
}
