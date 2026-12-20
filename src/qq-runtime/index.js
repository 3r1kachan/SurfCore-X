// QQ 运行时（独立 OneBot v11 壳）—— 统一导出入口。
//
// 纯新增模块：不依赖 DSH 主运行时、不依赖桥接插件、不依赖 SnowLuma 的 SDK / 可执行文件。
// 所有公开异步 API 失败一律返回结构化 { ok:false, code, error, hint }，不 throw、不假装成功。
//
// 最小用法（离线 mock）：
//   import { QqRuntimeCore, createQqRuntimeServer } from './src/qq-runtime/index.js';
//   const runtime = new QqRuntimeCore({ kind: 'mock' });
//   await runtime.start();
//   const r = await runtime.request('get_login_info');
//   const server = await createQqRuntimeServer({ runtime, port: 0, token: '...' });
//
// 连接用户自装的 OneBot v11 后端：
//   const runtime = new QqRuntimeCore({ kind: 'external-onebot', homeDir: 'D:\\SnowLuma', uin: '123456', allowLaunch: false });
//   await runtime.start();
//
// 能力协商（三态 supported / unknown / unsupported）：
//   - runtime.status().capabilities 仍是 string[]（兼容旧消费者）= 当前已知 supported 的 action；
//   - runtime.status().capabilityReport / runtime.capabilitiesReport() 给出结构化明细
//     { action, level, snowlumaOnly, status, source, version, evidence }；
//   - runtime.refreshCapabilities() 只探测只读 action（get_login_info / get_status / get_version_info）；
//   - 未声明且未被探测确认（unknown）或明确不支持（unsupported）的 action 调 runtime.request
//     → QQ_RUNTIME_UNSUPPORTED_CAPABILITY（不调用后端）；只有显式 { allowUnknown:true } 才允许执行一次。

export {
  DEFAULT_REQUEST_TIMEOUT_MS,
  QQ_RUNTIME_CODES,
  fail,
  okResult,
  QQEngineError,
  normalizeError,
  CAPABILITY_LEVELS,
  ONE_BOT_CORE_ACTIONS,
  ONE_BOT_COMMON_ACTIONS,
  SNOWLUMA_EXTENSION_ACTIONS,
  ACTION_CAPABILITY_TABLE,
  capabilityLevelOf,
  CAPABILITY_STATUS,
  CAPABILITY_SOURCES,
  PROBE_SAFE_ACTIONS,
  isProbeSafeAction,
  CapabilityLedger,
  BackendAdapter
} from './adapter.js';

export {
  normalizeConnectHost,
  normalizeHttpUrl,
  normalizeWsUrl,
  readOneBotConfigFile,
  readOneBotConfigs,
  readOneBotTokens,
  getOneBotConfig,
  oneBotRequest,
  createOneBotRequester
} from './transport.js';

export {
  DEFAULT_SNOWLUMA_HOME,
  snowLumaHomeCandidates,
  probeOneBotEndpoint,
  discoverExternalBackends,
  discoverWithAuth
} from './discovery.js';

export {
  LAUNCHER_CANDIDATES,
  resolveSnowLumaLauncher,
  planStart,
  startInstalledBackend,
  stopInstalledBackend,
  startLauncher,
  planLauncherStart
} from './starter.js';

export { ExternalOneBotBackend } from './external-onebot.js';

export { MockOneBotBackend, normalizeMessageSegments, segmentsToRawMessage } from './mock.js';

export { QqRuntimeCore, createBackendFromSpec } from './core.js';

export { createQqRuntimeServer, attachWebSocketServer, isLoopbackHost } from './server.js';
