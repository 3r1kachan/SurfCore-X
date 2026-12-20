/**
 * 零前置 Native QQ 后端（P0 离线骨架）统一出口。
 *
 * 用法（不触碰现网默认配置、不登录真实 QQ）：
 *   import { createNativeQQBackend, MockNativeProtocolDriver } from './src/qq-native/index.js';
 *   const backend = createNativeQQBackend({ accountId: 'demo' });
 *   await backend.start();
 *   const driver = backend.driver;           // MockNativeProtocolDriver（离线模拟用）
 *   await backend.beginQrLogin();
 *   driver.simulateScan(); driver.simulateConfirm(); driver.simulateLoginSuccess();
 *   await backend.request('send_private_msg', { user_id: 30001, message: '你好' });
 *
 * 接入现有 QQ 运行时：NativeQQBackend 继承 BackendAdapter，可直接
 *   new QqRuntimeCore({ backend })   // 或者 createNativeQQCore({...})（本文件提供，无需改 engine.js）
 * 但 QQEngine 的 backend 选择（src/qq-runtime/engine.js 的 buildCore）目前只认识
 * external-onebot / llbot / mock / legacy-snowluma，要接受 'native' 仍需最小接线（本次未改现有文件）。
 */
export * from './capabilities.js';
export * from './protocol.js';
export * from './session.js';
export * from './backend.js';

import { QqRuntimeCore } from '../qq-runtime/core.js';
import { createNativeQQBackend } from './backend.js';

/**
 * 便捷工厂：构建"Native 后端 + 现有 QqRuntimeCore"的最小运行时（请求超时/能力账本/事件总线均由现有 core 提供）。
 * 返回 QqRuntimeCore 实例（start/stop/request/status/on 等），不是 src/qq-runtime/engine.js 的 QQEngine 门面。
 */
export function createNativeQQCore(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const backend = opts.backend ?? createNativeQQBackend(opts);
  return new QqRuntimeCore({ backend, timeoutMs: opts.timeoutMs ?? 20_000 });
}

export default {
  createNativeQQBackend,
  createNativeQQCore,
};
