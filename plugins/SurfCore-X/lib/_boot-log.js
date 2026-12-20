// 启动探针：只做一件事——把「插件模块被 import 了吗 / apply 被调了吗」写进
// ~/.dsh/surfcore/plugin.log。
//
// 为什么需要它：DSH 在界面里只显示「读取 XX 失败：HTTP 404」这类结果，插件进程里
// 到底有没有加载成功、apply 有没有被调用，外部完全看不到。2026-12-12 排查面板 404 时
// 就卡在这里：15:27 还有 apply 的日志，15:29 重启后一条都没有，无法判断是「没加载」
// 还是「加载了但 apply 前就失败」。
//
// 约束：本文件必须是整个插件最早执行的一步，不能 import 任何本插件内的其它模块
// （那些模块可能影响加载顺序，探针就失去意义）。写日志失败时静默——探针不能成为新的故障点。

import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const home = process.env.USERPROFILE || process.env.HOME || '';
const dir = join(home, '.dsh', 'surfcore');
const line = `[${new Date().toISOString()}] [boot] 模块已加载 pid=${process.pid}\n`;

try {
  mkdirSync(dir, { recursive: true });
  appendFileSync(join(dir, 'plugin.log'), line);
} catch {
  /* 探针不制造新故障 */
}

export const bootLoggedAt = new Date().toISOString();
