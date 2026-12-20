/**
 * 模块 HTTP 小工具：模块自己注册的路由不该重复写 res 头与 body 解析。
 * 与 lib/index.js 的 `json()` 行为保持一致（少一份各自的实现）。
 */

export function json(res, code, body) {
  if (res.writableEnded) return;
  const text = JSON.stringify(body ?? {});
  res.statusCode = code;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(text);
}

export function text(res, code, body, contentType = 'text/plain; charset=utf-8') {
  if (res.writableEnded) return;
  res.statusCode = code;
  res.setHeader('content-type', contentType);
  res.end(String(body ?? ''));
}

/** 读 JSON body（默认上限 256 KB）。坏 JSON 抛结构化错误，由上层转成 400。 */
export function readJsonBody(req, { limit = 256 * 1024 } = {}) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error(`请求体超过 ${limit} 字节`), { code: 'body.too-large', hint: '减少一次提交的字段' }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') {
          reject(Object.assign(new Error('请求体必须是 JSON 对象'), { code: 'body.invalid', hint: '外层用 {} 包住字段' }));
          return;
        }
        resolve(parsed);
      } catch (error) {
        reject(Object.assign(new Error(`JSON 解析失败：${error.message}`), { code: 'body.invalid', hint: '检查引号与逗号' }));
      }
    });
    req.on('error', reject);
  });
}

/** 包一层：把 handler 的异常转成 400/500，且永远是 JSON。 */
export function wrap(handler) {
  return async (req, res) => {
    try {
      await handler(req, res);
    } catch (error) {
      const code = error?.code === 'body.invalid' || error?.code === 'body.too-large' ? 400 : 500;
      json(res, code, {
        ok: false,
        code: error?.code ?? 'module.route-failed',
        error: String(error?.message ?? error),
        hint: error?.hint ?? '看设置页 → 模块 → 该模块的日志',
      });
    }
  };
}
