// QQ ↔ DeepSeek Harness 桥接入口（阶段 3.5 瘦身后）。
//
// 链路：
//   QQ 消息 → SnowLuma (OneBot v11 WS) → 本进程 → DSH Web API session.prompt
//   DSH agent 回复/提问/审批 → events.mux 事件流 → 本进程 → send_msg → QQ
//
// 用法：node src/bridge.js （先编辑 ../config.json）
// 结构：./runtime/main.js（主流程） / ./runtime/helpers.js（工具层） / ./bridge/*.js（域）
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { main } from './runtime/main.js';

export { main };

main().catch((error) => {
  console.error('[bridge] 启动失败:', error);
  process.exit(1);
});


