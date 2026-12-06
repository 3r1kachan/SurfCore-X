// QQ 桥接安全硬边界：只允许 QQ MCP 工具与少量无害模型侧工具。
//
// 2026-11-07 追加：文件读写 / 桌面截图（mcp__fs__、see_now）**只允许主人的私聊会话**。
//   判定链：当前工具调用 → agent.session.id → 桥接 state/sessions.json 里
//   private:<ownerQQ> 对应的 sessionId。对不上就拒绝（fail-closed）。
//   群聊里即使主人本人说话也不算——文件/截图这种能力只在他自己的私聊窗口里开。
import fsSync from 'node:fs'
import pathMod from 'node:path'
import { fileURLToPath } from 'node:url'
//
// 本文件是 surfcore bundle 里的**唯一权威实现**，由 qq-chat / qq-chat-v2 两个
// agent preset 的 qq-tool-restrict 行共同引用（dsh/agent-presets/<preset>/qq-tool-restrict.mjs
// 只是个 re-export 壳，避免出现两份会漂移的实现）。
//
// 为什么引用方式是「包名/子路径」而不是 `./qq-tool-restrict.mjs`（DSH 0.1.7 的机制变化）：
//   0.1.5 的 preset 是 ~/.dsh/.agent-presets/<preset>/ 目录，相对名按 preset 目录解析；
//   0.1.7 的 preset 变成一条 loader 行，子行 name 按**声明它的 loader 上下文**
//   （= profile 目录 file:///…/.dsh/profiles/<profile>/）解析，因此 `./x.mjs` 会去找
//   profile 根目录下的文件（不存在）。bundle patch 文件只对 insert 行自己的 name 做
//   「相对 patch 文件锚定」（dsh-app-boot 的 anchorInsertedPluginNames），不会走进
//   preset 行的 config.plugins —— 所以守卫只能用**从 profile 目录可解析的裸说明符**。
//   该包以 link: 依赖注册在 profile package.json，node_modules junction 由
//   scripts/setup-dsh.mjs（或 dsh-super-injector 的 dev_heal_links）维护：
//   不写死任何绝对路径，仓库搬家后重建链接即可。
// 作用：
//  1) 用 tools.restrict 把本地执行/文件类工具与开发工具从**工具清单**里隐藏（注册期）；
//  2) 用 tools.guard 白名单兜底：任何不在允许范围内的工具，执行时一律拒绝。
//
// ⚠️ 第 1 条是铁律 L7 的落点，不是"附注"：仿真会话的 preset 永不包含本地工具。
//    `tools.guard` 只能拒绝**执行**，工具名仍会出现在模型的 schema 里——
//    那既不满足"仿真会话不得拥有本地执行能力"的注册期要求，也会诱导模型去调它。
//    所以本地工具必须同时出现在下面的 restrict 名单里。
export const name = 'qq-tool-restrict'

export const inject = ['tools']

/**
 * 本地执行 / 文件访问 / 进程控制类工具：仿真会话**不得**拥有。
 *
 * 名字**逐个核对过** DSH 0.1.7-rc.2 实际注册的工具名（来源包见每条注释），
 * 不是凭印象列举。教训：本名单初版把 `pwsh_persistent`/`bash_persistent`/
 * `cordis`/`goal_write`/`goal_read` 当成工具名，这五个**根本不存在**——
 * 而 `tools.restrict()` 对未知名字会抛错、被下面的 try/catch 逐个吞掉，
 * 于是坏名字**静默失效**。`test-preset-local-tools.mjs` 现在会把本数组与
 * DSH 真实工具名集合求差，专门防这类拼写假名。
 *
 * 2026-09-27 针对 0.1.7-rc.2 重新对账（不是逐个打补丁）：`dsh-tool-cordis` 仍在，
 * 但 `cordis_define`/`cordis_undefine`/`cordis_run`/`cordis_stop` 四个名字**已被删除**，
 * 现在只注册 `cordis_inspect_list`/`cordis_inspect_query`——旧名字留在名单里
 * 只会换来四条静默失效的 restrict（正是本名单最怕的失败模式），
 * 而新名字能读宿主运行期状态，属于必须隐藏的那一类，所以是**替换**不是删除。
 * 同一轮对账还补上了 0.1.7 新增的两个能力：
 *   - `load_workspace_dependencies`（自带 Python/Node/pnpm 的绝对路径 ⇒ 等于递上执行能力）
 *   - `list_subagent_models`（派生 agent 家族，暴露宿主模型路由配置）
 *
 * 来源包（0.1.7-rc.2）：
 *   dsh-tool-pwsh / -pwsh-persistent   → pwsh（persistent 变体注册的就是 "pwsh"）
 *   dsh-tool-bash / -bash-persistent   → bash（同上）
 *   dsh-tool-fs                        → read / read_image / write / edit
 *   dsh-tool-fs-search                 → glob / grep
 *   dsh-tool-str-replace-editor        → str_replace_editor
 *   dsh-tool-workspace-dependencies    → load_workspace_dependencies
 *                                        （返回内置 Python/Node/pnpm 的绝对路径）
 *   dsh-tool-subagent                  → subagent / subagent_fork / list_subagent_models
 *   dsh-tool-subagent-control          → send_message / interrupt_agent / list_agents
 *   dsh-tool-workflow / -ralph         → workflow / ralph
 *   dsh-tool-jobs                      → job_list / job_output / job_kill
 *   dsh-tool-todo / -skill / -present  → todo_write / skill / present
 *   dsh-tool-goal                      → get_goal / create_goal / update_goal
 *   dsh-tool-cordis                    → cordis_inspect_list / cordis_inspect_query
 *                                        （读宿主运行期状态；0.1.7 已无装载类工具名）
 *   dsh-plugin-guard（web profile bundle）→ dsh_snapshot / dsh_rollback / incident_resolved
 *                                        （读写 package.json/lockfile/patch 并 **spawn pnpm**）
 *   dsh-mode-boost（已装插件，当前未进 bundles）→ dev_mode_set / _status / _subagent
 *                                        （dev_mode_subagent 会派生 agent）
 *
 * ⚠️ 硬证据：2026-08-29 的一次 **qq-chat-v2 仿真会话**记录下来的工具清单里，
 * 除了 MCP 工具就只有 `ask_user_question`、`todo_write`、`dev_mode_*`、
 * `dsh_rollback`、`dsh_snapshot`、`incident_resolved`。也就是说
 * **`dsh_snapshot`/`dsh_rollback` 真的进过仿真会话的 schema**——本名单初版漏了它们。
 *
 * 2026-09-29 针对 DSH 0.2.0-rc.2 重新对账（同样不是逐个打补丁，而是拿安装包重扫）。
 * 对账工具：`node scripts/scan-dsh-tool-names.mjs`（可重复运行；它从已安装的
 * `@deepseek-ai/dsh-*` 里抽真实工具名，与本名单求双向差）。
 * 该轮结论：**旧名字全部还在**（0 个假名，0.1.7 那次替换后没有再次改名），
 * 但 0.2.0 的包里多出 13 个「危险语义」名字是名单没覆盖的，逐条判定如下：
 *
 *   ① 真的会进仿真会话、必须隐藏的（它们在**全局层**，所有 preset 都继承）：
 *      · `list_mcp_resources` / `list_mcp_resource_templates` / `read_mcp_resource`
 *        —— `dsh-base` 的 `mcp-resources` 行**默认启用**（cordis.patch.yml 里没有
 *        disabled），所以每个 QQ 会话都会继承这三个工具。`read_mcp_resource` 的
 *        `server` 参数可以指向**任意已配置的 MCP server**：用户一旦挂了
 *        filesystem 之类的能力型 MCP，QQ 群就通过它拿到了文件读取权。
 *        这正是 L7 要挡的那类越权路径，因此必须从 schema 里隐藏。
 *   ② 会派生 agent / 执行外部代码（当前只在 DSH 自带 preset 里挂载，QQ preset 不挂；
 *      列进来是**回归网**：别的 composition 一旦把它们推进全局层就被挡住）：
 *      · `subagent_codex` / `subagent_claude_code`（Codex / Claude Code 子智能体）
 *      · `spawn_teammate` / `team_task_create|get|list|update`（实验性 Team 模式）
 *   ③ 等于把插件装载权交出去 ⇒ 任意代码执行：
 *      · `plugin_manager`（安装/卸载/启停插件，内部会 spawn pnpm）
 *   ④ 无人值守的自我调度（`dsh-schedule`，0.2.0 起是可选 bundle）：
 *      · `schedule_create` / `schedule_list` / `schedule_update` / `schedule_delete`
 */
const LOCAL_EXECUTION_TOOLS = [
  // shell / 进程
  'pwsh', 'bash',
  // 文件读写
  'read', 'read_image', 'write', 'edit', 'str_replace_editor',
  // 文件检索
  'glob', 'grep',
  // 自带运行时（Python/Node/pnpm 的绝对路径）⇒ 等于把"跑代码"递给模型
  'load_workspace_dependencies',
  // 派生 agent 与编排（都能间接拿到 shell）
  'subagent', 'subagent_fork', 'list_subagent_models',
  'send_message', 'interrupt_agent', 'list_agents',
  'workflow', 'ralph',
  // 插件/cordis 运行期检查：能读宿主状态（0.1.7 起只有这两个名字）
  'cordis_inspect_list', 'cordis_inspect_query',
  // 本机文件 + 进程：plugin-guard 会改写配置并 spawn pnpm
  'dsh_snapshot', 'dsh_rollback', 'incident_resolved',
  // 会话/交付/任务面
  // 注意：`todo_write` 与 `ask_user_question` **故意不在**此名单——它们是下面
  // SAFE_EXACT 允许的无害模型侧工具，两边不能自相矛盾。
  'job_list', 'job_output', 'job_kill', 'skill', 'present',
  'get_goal', 'create_goal', 'update_goal',
  // 0.2.0 新增对账（见上方长注释的 4 类判定）：
  //   ① 全局层默认启用 ⇒ 真的会进仿真会话
  'list_mcp_resources', 'list_mcp_resource_templates', 'read_mcp_resource',
  //   ② 派生 agent / 执行外部代码
  'subagent_codex', 'subagent_claude_code',
  'spawn_teammate', 'team_task_create', 'team_task_get', 'team_task_list', 'team_task_update',
  //   ③ 插件装载权（= 任意代码执行）
  'plugin_manager',
  //   ④ 无人值守的自我调度
  'schedule_create', 'schedule_list', 'schedule_update', 'schedule_delete',
  // 已装但当前未进 bundles 的插件（一旦加回就是新口子）
  'dev_mode_set', 'dev_mode_status', 'dev_mode_subagent',
]

const KNOWN_DANGEROUS_GLOBAL_TOOLS = [
  // 本地执行面（见上）
  ...LOCAL_EXECUTION_TOOLS,
  // dsh-super-injector / 开发注入器（0.1.7-rc.2 实测注册的全局工具）
  // 说明：这些名字是**运行时**才出现的（注入即注册、卸载即消失），所以只能尽力 restrict；
  // 真正的边界是下面的执行期白名单。
  'dev_build_plugin',
  'dev_clear_routes',
  'dev_fix_patch',
  'dev_heal_links',
  'dev_inject_plugin',
  'dev_injected_list',
  'dev_install_package',
  'dev_plugin_status',
  'dev_release_plugin',
  'dev_reload_package',
  'dev_scaffold_plugin',
  'dev_self_test',
  'dev_stage_add',
  'dev_stage_call',
  'dev_stage_demote',
  'dev_stage_list',
  'dev_stage_promote',
  'dev_uninject_plugin',
]

// 供 test-preset-local-tools.mjs 导入并与 DSH 真实工具名对账，避免两份名单漂移。
export const RESTRICTED_TOOL_NAMES = Object.freeze([...KNOWN_DANGEROUS_GLOBAL_TOOLS])

// qq-gate 用的哨兵前缀：匹配不到任何真实工具，出现它即表示「这个 preset 不要工具」。
const GATE_SENTINEL_PREFIX = 'mcp__gate-disabled__';

// 执行期白名单：不在这些范围内的工具一律拒绝。
// 前缀覆盖 DSH MCP client 暴露的命名空间工具。
const SAFE_PREFIXES = [
  'mcp__snowluma__',
  'mcp__snowluma-host__',
  'mcp__web-search-safe__',
  // 2026-11-01：MC 平台接入。她的会话要能操作「身体」（真客户端里的 mcctl），
  // 否则 MC 只能由外部会话驱动，记忆和人格都接不上。动作层本身有三法则拦截：
  // 禁止管理指令、禁止攻击玩家、危险动作要报备。
  // 2026-11-01：QQ空间 + 资料页 + 好友/群管理；写操作默认预演，confirm=true 才真的发。
  'mcp__social__',
  // 2026-11-06：文件工具。读全盘（凭据/私钥/Cookie 被拒），写只允许 MCP_FS_WORKDIR 指定的工作区（默认 ~/大肥鱼工作区）。
  'mcp__fs__',
  // 2026-11-15 用户要求：把桌面控制（dsh-codex-style-computer-use 的 computer_* 工具）交给 QQ 会话。
  // 她可以看屏幕、动鼠标键盘、操作 Windows 应用；computer_use_activate 首次使用会加载操作手册。
  'computer_',
  // 2026-11-15 用户要求：新增的 Windows 桌面 MCP（windows-mcp.exe，serverName=windows）。
  // 工具名形如 mcp__windows__Screenshot / Click / Type / Scroll / Move / Shortcut / Clipboard 等。
  'mcp__windows__',
  // 2026-12-06：SurfCore 自己的模块注册表 MCP（serverName=modules），
  // 工具是 surfcore_modules（列出模块注册的工具，只读）与 surfcore_voice_status（查语音引擎健康，只读）。
  'mcp__modules__',
]

// 无害模型侧工具：ask_user_question 用于把问题转给管理员/用户，
// todo_write 仅维护任务列表。若后续 preset 不再挂载这些工具，保留无害。
const SAFE_EXACT = new Set([
  'ask_user_question',
  'todo_write',
  // 2026-11-06：屏幕视觉插件 dsh-see-now 的工具（她自己看屏幕/游戏画面用）。
  'see_now',
  // 第三方上下文压缩（billion-context 注入的全局工具）：只操作上下文，不含本地执行/网络写操作。
  // 2026-10-30 用户要求放行：不放行时模型会反复重试被拒工具（实测一个回合 197 次），
  // 且 QQ 会话本身没有这两套压缩就更容易爆上下文。
  'compress',
  'decompress',
  'search_context',
  'acp_status',
  'acp_cache',
  // 2026-11-15 用户要求：生图 + Windows 桌面桥的自检/展开工具。
  // generate_image 只往配置的输出目录写一张图，不发消息、不改系统。
  'generate_image',
  // 2026-11-22 用户要求「工具开放给qq聊天」：dsh-image-gen 取代了 dsh-free-image，
  // 除 generate_image 外还注册了 generate_images（一次多张）、edit_image（改图）、
  // find_inspiration（查内置提示词库）、canvas_state / view_canvas（画布读取）。
  // 全部只产出图片文件，不执行命令、不发消息，因此对 QQ 会话放行。
  'generate_images',
  'edit_image',
  'find_inspiration',
  'canvas_state',
  'view_canvas',
  'windows_desktop',
  'windows_mcp_doctor',
  // 2026-11-21 用户装了梗百科（dsh-memewiki）：只读本地词库 + 向 cnmeme.wiki 提交勘误，
  // 不含本地执行/系统改动，所以两边会话都放行。
  'search_meme_wiki',
  'feedback_meme_wiki',
])

// 给「插件兼容性体检」读取的只读快照：不要在别处再抄一份白名单。
export const SAFE_EXACT_TOOLS = Object.freeze([...SAFE_EXACT])
export const SAFE_TOOL_PREFIXES = Object.freeze([...SAFE_PREFIXES])

// ── 主人专属工具（文件 / 截图）─────────────────────────────────────────────
// 这些工具会读整台电脑、改工作区目录、截桌面；只允许主人的私聊会话调用。
const OWNER_ONLY_PREFIXES = ['mcp__fs__']
const OWNER_ONLY_EXACT = new Set(['see_now'])
const SURFCORE_ROOT = process.env.SURFCORE_ROOT
  ? pathMod.resolve(process.env.SURFCORE_ROOT)
  : pathMod.resolve(pathMod.dirname(fileURLToPath(import.meta.url)), '..', '..')
const OWNER_GUARD_LOG = pathMod.join(SURFCORE_ROOT, 'state', 'fs-owner-guard.log')

function readOwnerQQ() {
  try {
    const cfg = JSON.parse(fsSync.readFileSync(pathMod.join(SURFCORE_ROOT, 'config.json'), 'utf8'))
    const qq = String(cfg?.ownerQQ ?? '').replace(/\D/g, '')
    return qq
  } catch {
    return ''
  }
}

/**
 * 桥接 state/wake-requester.json：sessionId → 最近一次唤醒时「是谁在说话」。
 * 群里主人本人说话、或主人私聊，才会允许文件/截图工具；其他人（包括群友）一律拒绝。
 * 文件带 mtime 缓存，guard 是同步的，不能每次调用都读盘。
 */
let requesterCache = { key: '', bySession: {} }
function wakeRequesters() {
  const file = pathMod.join(SURFCORE_ROOT, 'state', 'wake-requester.json')
  try {
    const st = fsSync.statSync(file)
    const key = `${file}:${st.mtimeMs}:${st.size}`
    if (requesterCache.key === key) return requesterCache.bySession
    const doc = JSON.parse(fsSync.readFileSync(file, 'utf8'))
    requesterCache = { key, bySession: doc?.bySession ?? {} }
    return requesterCache.bySession
  } catch {
    return requesterCache.bySession ?? {}
  }
}

/** 最近发言人是否主人，且记录足够新（默认 10 分钟）。 */
function requesterIsOwner(sessionId) {
  const entry = wakeRequesters()[String(sessionId ?? '')]
  if (!entry) return false
  const fresh = Date.now() - Number(entry.at || 0) <= 10 * 60 * 1000
  return fresh && String(entry.qq ?? '') === readOwnerQQ()
}

/** 从 tools.guard 的 exec 里取出当前会话 id（不同 DSH 版本字段位置不同，逐个兜底）。 */
function sessionIdOf(exec) {
  const agent = exec?.agent
  const session = agent?.session ?? exec?.session
  if (typeof session === 'string') return session
  return String(session?.id ?? session?.sessionId ?? exec?.sessionId ?? agent?.sessionId ?? agent?.id ?? '')
}

export function logOwnerDenial(name, exec, sid, owners) {
  try {
    fsSync.mkdirSync(pathMod.dirname(OWNER_GUARD_LOG), { recursive: true })
    const line = JSON.stringify({
      at: new Date().toISOString(),
      tool: name,
      sessionId: sid,
      requester: requesters?.[String(sid ?? '')] ?? null,
      requesterCount: requesters && typeof requesters === 'object' ? Object.keys(requesters).length : 0,
      execKeys: exec && typeof exec === 'object' ? Object.keys(exec) : [],
      agentKeys: exec?.agent && typeof exec.agent === 'object' ? Object.keys(exec.agent) : [],
      sessionKeys: exec?.agent?.session && typeof exec.agent.session === 'object' ? Object.keys(exec.agent.session) : [],
    })
    fsSync.appendFileSync(OWNER_GUARD_LOG, line + '\n', 'utf8')
  } catch { /* 记日志失败不影响拒绝 */ }
}

// ── 模块开关联动（2026-11-29 模块化改造）────────────────────────────────────
// 模块停用后，它声明的工具必须真的调不动。宿主（surfcore 插件进程）把快照写在
// <DSH_HOME>/surfcore/modules/tools.json 的 denied 里；这里 30 秒读一次（文件很小）。
// 读不到/格式坏 → 当空集合处理：不能因为一个状态文件坏掉就把全部工具拒了。
const MODULE_TOOLS_FILE = pathMod.join(
  process.env.DSH_HOME || pathMod.join(process.env.USERPROFILE || process.env.HOME || '.', '.dsh'),
  'surfcore', 'modules', 'tools.json',
)
let moduleDeniedCache = { at: 0, denied: [] }
function moduleDeniedTools() {
  const now = Date.now()
  if (now - moduleDeniedCache.at < 30_000) return moduleDeniedCache.denied
  let denied = []
  try {
    const parsed = JSON.parse(fsSync.readFileSync(MODULE_TOOLS_FILE, 'utf8'))
    if (Array.isArray(parsed?.denied)) denied = parsed.denied.map(String).filter(Boolean)
  } catch { denied = [] }
  moduleDeniedCache = { at: now, denied }
  return denied
}
function moduleDisabledBy(name) {
  const denied = moduleDeniedTools()
  if (!denied.length) return null
  return denied.find((item) => name === item || name.startsWith(item)) ?? null
}

/**
 * 2026-12-06 事故：模型把 `mcp__snowluma__qq_send_message` 写成 `mcp__snowluna__qq_send_message`
 * （服务器名少一个 m），guard 却返回「不在本 preset 白名单内」——它据此认定「这个 preset 没挂
 * snowluma 工具」，接连 185 次重复同一个错名字。
 *
 * 结论：**拒绝文案本身是产品的一部分**。名字不存在就得说「不存在 + 正确写法」，
 * 让模型下一次调用能改对，而不是靠它猜。
 */
function editDistance(a, b) {
  const s = String(a ?? '');
  const t = String(b ?? '');
  if (s === t) return 0;
  if (!s.length) return t.length;
  if (!t.length) return s.length;
  let prev = Array.from({ length: t.length + 1 }, (_, i) => i);
  for (let i = 1; i <= s.length; i += 1) {
    const cur = [i];
    for (let j = 1; j <= t.length; j += 1) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (s[i - 1] === t[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[t.length];
}

/**
 * 工具名形如 `mcp__<server>__<tool>`：若 <server> 与某个允许前缀的服务器名只差 1~2 个字符，
 * 拼回正确完整名（`mcp__snowluma__qq_send_message`）。返回 null = 看不出是拼写错误。
 */
export function suggestToolName(name, prefixes) {
  const parts = String(name ?? '').split('__');
  if (parts.length < 3 || parts[0] !== 'mcp') return null;
  const server = parts[1];
  const rest = parts.slice(2).join('__');
  let best = null;
  for (const prefix of prefixes ?? []) {
    const p = String(prefix ?? '').split('__');
    if (p.length < 2 || p[0] !== 'mcp' || !p[1]) continue;
    if (server === p[1]) continue; // 服务器名本来就对，问题不在这里
    const d = editDistance(server, p[1]);
    if (d > 2) continue;
    if (!best || d < best.d) best = { d, candidate: `mcp__${p[1]}__${rest}` };
  }
  return best?.candidate ?? null;
}

export function apply(ctx, config = {}) {
  // preset 可以收窄白名单（只放行某些服务器前缀）；不传就用默认集合。
  const configPrefixes = Array.isArray(config?.allowedPrefixes)
    ? config.allowedPrefixes.map(String).filter(Boolean)
    : null;
  const allowedPrefixes = configPrefixes && configPrefixes.length ? configPrefixes : SAFE_PREFIXES;
  // 2026-12-06 排查：她那边 mcp__snowluma__* 被拒成「不在白名单」，但 fs/windows 正常。
  // 把每个实例实际生效的配置落一行，便于确认运行时到底拿到的是哪份白名单。
  try {
    fsSync.appendFileSync(
      pathMod.join(process.env.DSH_HOME || pathMod.join(process.env.USERPROFILE || '', '.dsh'), 'surfcore', 'state', 'restrict-apply.log'),
      `${new Date().toISOString()} source=${configPrefixes ? 'config' : 'SAFE_PREFIXES'} allowed=${JSON.stringify(allowedPrefixes)} hideAll=${config?.hideAll === true} pid=${process.pid}\n`,
      'utf8',
    )
  } catch { /* 记日志失败不影响限制 */ }
  // 2026-11-21 用户要求：判定会话（qq-gate）的工具面要在 **request/header 阶段**就彻底消失，
  // 不能只靠执行期 guard 拦。原因：判定器读的是群友原文（不可信输入），只要 schema 里还列着
  // 工具，prompt injection 就有诱导它去调用的空间；「能找到但调不动」不是我们要的边界。
  // tools.restrict({ allow: [] }) 是 dsh-tools 唯一能做到「一个全局工具都不进 schema」的写法：
  // allow 是空集合 ⇒ 每个继承来的全局工具都被遮掉；preset 自己注册的 scoped 工具不受影响
  // （qq-gate 本来一个都没有）。注意不能写 restrict({}) —— 那会抛 no-op 错。
  //
  // ⚠️ 2026-11-21 事故与修复（别再犯）：上一版在 hideAll 时把 `ctx.tools.register` 换成了
  // 返回空 disposer 的空实现，用来挡 @michengai/dsh-automation 在 agent/created 里往
  // agent scope 注册的 automation_*。那是**进程级**副作用：DSH 启动后整套 profile 的工具
  // 注册通道被换成空函数，165 个工具全部消失（连 pwsh/read/write 都没了），只能把 surfcore
  // 从 profile 摘掉才恢复。现在：
  //   · 永不改写 register；
  //   · hideAll 默认**不生效**，必须显式设置环境变量 SURFCORE_GATE_HIDEALL=1 才真的
  //     restrict({ allow: [] })（现在 schema 里能看见工具，但执行期一律拒）；
  //   · 挡 scoped 工具（automation_*）由下面的执行期 guard 负责。
  const hideAllRequested = config?.hideAll === true
    // 兜底：白名单只剩一个「不可能存在」的前缀，说明这个 preset 的意图就是工具面全空
    || (Array.isArray(configPrefixes) && configPrefixes.length === 1 && configPrefixes[0] === GATE_SENTINEL_PREFIX);
  const hideAllGlobals = hideAllRequested && process.env.SURFCORE_GATE_HIDEALL === '1';
  let globalsHidden = false;
  if (hideAllGlobals) {
    try {
      ctx.tools.restrict({ allow: [] });
      globalsHidden = true;
      console.error('[qq-tool-restrict] hideAll：已把全部全局工具从 schema 移除（判定会话工具面为空）');
    } catch (error) {
      console.error(`[qq-tool-restrict] hideAll 失败，退回逐个 deny：${error?.message ?? error}`);
    }
  } else if (hideAllRequested) {
    console.error('[qq-tool-restrict] hideAll 已请求但未设 SURFCORE_GATE_HIDEALL=1：本次只在执行期拦截，schema 保留工具名');
  }
  // 1) 把已知危险全局工具从 schema 隐藏（restrict 只影响继承的全局层，
  //    不会误删 preset 自己注册的 scoped 工具）。
  // 逐个 restrict：当前 DSH 版本不存在的工具名会单独抛错并跳过，
  // 不会导致整批限制失败（restrict 的 unknown 校验是整批原子性的）。
  //
  // 口径（2026-09-27 实测 web profile 的全局层）：实际存在的全局工具只有
  // `dev_*`（注入器）与三个 MCP 命名空间的工具；`read`/`pwsh`/`subagent` 这类
  // 是**各 preset 行自己注册的 scoped 工具**，在 QQ preset 里根本没挂载，
  // 因此本名单主要防的是"别的 composition 把它们注册进全局层"这种回归，
  // 以及 MCP 之外的宿主工具（plugin-guard / cordis 检查工具等）。
  // 名字不存在时跳过（执行期白名单仍然兜底），但**只汇总一行**：
  // 以前每个工具打一行，DSH 启动时刷几百行日志，把真实告警淹没（2026-10-28 用户反馈）。
  const skipped = []
  if (!globalsHidden) {
  for (const name of KNOWN_DANGEROUS_GLOBAL_TOOLS) {
    try {
      ctx.tools.restrict({ deny: [name] })
    } catch (error) {
      skipped.push(name)
      if (skipped.length === 1) {
        // 只在第一次失败时记一条细节，便于排查"某个名字失效"
        console.error(`[qq-tool-restrict] restrict 跳过（示例）：${name} — ${error?.message ?? error}`)
      }
    }
  }
  if (skipped.length) {
    const list = skipped.length > 8 ? `${skipped.slice(0, 8).join(', ')} 等` : skipped.join(', ')
    console.error(`[qq-tool-restrict] 跳过 ${skipped.length}/${KNOWN_DANGEROUS_GLOBAL_TOOLS.length} 个当前版本不存在的工具名：${list}（执行期白名单仍生效）`)
  }
  }

  // 2) 执行期白名单：任何不在允许范围内的工具调用都会被拒绝。
  ctx.tools.guard((exec) => {
    const name = exec?.name
    if (typeof name !== 'string' || name.length === 0) return '工具名无效，已拒绝'
    if (hideAllRequested) return `判定会话不允许调用任何工具（"${name}"），已拒绝`
    const deniedByModule = moduleDisabledBy(name)
    if (deniedByModule) {
      return `工具 "${name}" 所属的模块已停用，已拒绝；到「设置页 → 模块」里重新启用它`
    }
    if (!SAFE_EXACT.has(name) && !allowedPrefixes.some((prefix) => name.startsWith(prefix))) {
      const suggestion = suggestToolName(name, allowedPrefixes);
      try {
        fsSync.appendFileSync(
          pathMod.join(process.env.DSH_HOME || pathMod.join(process.env.USERPROFILE || '', '.dsh'), 'surfcore', 'state', 'restrict-deny.log'),
          `${new Date().toISOString()} DENY ${JSON.stringify(name)}${suggestion ? ` suggest=${JSON.stringify(suggestion)}` : ''} allowed=${JSON.stringify(allowedPrefixes)} pid=${process.pid}\n`,
          'utf8',
        )
      } catch { /* 记日志失败不影响拒绝 */ }
      // 拼写错误优先给「不存在 + 正确写法」：模型照着改就能真的发出去。
      if (suggestion) {
        return `工具名 "${name}" 不存在（服务器名拼写不对）。正确写法是 "${suggestion}"，请直接用这个名字重试；本 preset 允许的前缀：${allowedPrefixes.join(' / ')}`
      }
      return `工具 "${name}" 不在本 preset 白名单内，已拒绝；本 preset 允许的前缀：${allowedPrefixes.join(' / ')}`
    }
    // 2026-11-14 用户要求：去掉文件/截图工具的「主人锁」。
    // 原因：wake-requester.json 对不上/缺失时会把主人也一起拒掉，文件编辑工具直接不可用。
    // 现在只保留 preset 级白名单（群聊/私聊都能用 mcp__fs__、see_now）。
    // 想恢复的话，把下面这段还原，并确保桥接在投递前写 state/wake-requester.json。
    // if (OWNER_ONLY_PREFIXES.some((prefix) => name.startsWith(prefix)) || OWNER_ONLY_EXACT.has(name)) {
    //   const sid = sessionIdOf(exec)
    //   if (!sid || !requesterIsOwner(sid)) {
    //     logOwnerDenial(name, exec, sid, wakeRequesters())
    //     return `工具 "${name}" 只允许主人（QQ ${readOwnerQQ()}）使用`
    //   }
    // }
  })
}
