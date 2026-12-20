// 测试分层清单（阶段 8.1）：unit / contract / e2e。
// 判定口径：
//   unit     —— 只调纯函数，不读别的源文件、不碰磁盘；
//   contract —— 断言「甲和乙的约定」（例如 bridge 必须接某个模块、快照字段必须存在），会读源码或起 ModuleHost；
//   e2e      —— 在临时 DSH_HOME 里把真模块跑起来，走一次完整来回。
// 新增测试时把它加到对应数组；runner 与静态检查都读这里。
export const LAYERS = {
  unit: [
    'scripts/test-safe-text.mjs',
    'scripts/test-qq-at.mjs',
    'plugins/surfcore/tests/unit/migrate-and-schema.test.mjs',
  ],
  contract: [
    'plugins/surfcore/scripts/test-modules.mjs',
    'plugins/surfcore/scripts/test-modules-route.mjs',
    'plugins/surfcore/scripts/test-module-selfcheck.mjs',
    'plugins/surfcore/scripts/test-qq-extra.mjs',
    'plugins/surfcore/scripts/test-client-parts.mjs',
    'plugins/surfcore/scripts/test-client-contract.mjs',
    'plugins/surfcore/scripts/test-shared-session.mjs',
    'plugins/surfcore/scripts/test-config-migrate.mjs',
    'plugins/surfcore/scripts/test-release-manifest-crlf.mjs',
    'plugins/surfcore/scripts/test-runtime-entry.mjs',
    'scripts/test-group-policy.mjs',
  'plugins/surfcore/scripts/test-proactive-group-gate.mjs',
  'plugins/surfcore/scripts/test-update-fork-labels.mjs',
    'scripts/test-command-spam.mjs',
    'scripts/test-wake-policy.mjs',
    'scripts/test-outbox.mjs',
    'scripts/test-model-options.mjs',
    'scripts/test-dsh-model-follow.mjs',
    'scripts/test-schema-volatile.mjs',
    'scripts/test-session-map.mjs',
    'scripts/test-action-planner.mjs',
    'scripts/test-context-snapshot.mjs',
    'scripts/test-persona-wake-injection.mjs',
    'scripts/test-dsh-health.mjs',
    'scripts/test-token-budget.mjs',
    'plugins/surfcore/scripts/test-memory-impressions-api.mjs',
    'plugins/surfcore/scripts/test-platform-start-host.mjs',
  ],
  e2e: [
    'plugins/surfcore/tests/e2e/plugin-e2e.test.mjs',
  ],
};

export const LAYER_NAMES = ['unit', 'contract', 'e2e'];
