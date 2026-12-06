// qq-tool-restrict 的「hideAll」契约测试。
//
// 背景（2026-11-21 用户要求）：判定会话（qq-gate）读的是群友原文，属不可信输入。
// 只靠执行期 guard 拦不够——只要 schema 里还列着工具，prompt injection 就有诱导调用的空间。
// 所以 qq-gate 的 preset 配置改成 hideAll: true，走 tools.restrict({ allow: [] })，
// 让继承来的全局工具一个都不进 request/header。
//
// 这个测试只验证模块行为（不连 DSH）：
//   1) hideAll: true  ⇒ 只发一次 restrict({ allow: [] })，不再逐个 deny；
//   2) hideAll 下 guard 拒绝**任何**工具名，连 SAFE_EXACT 里的 compress 也不行；
//   3) 默认（没有 hideAll）行为不变：逐个 deny 名单，compress 仍放行、pwsh 仍拒绝。
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// 隔离运行时状态：qq-tool-restrict 会读 $DSH_HOME/surfcore/modules/tools.json 的 denied 列表，
// 直接继承开发机的真机状态会让本测试失败（停用的模块把工具拦掉了）。用一个空 home。
const TMP_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'surfcore-gate-test-'))
process.env.DSH_HOME = TMP_HOME
const { apply, RESTRICTED_TOOL_NAMES } = await import('../plugins/surfcore/qq-tool-restrict.mjs')

function fakeCtx() {
  const restrictCalls = []
  const guards = []
  return {
    restrictCalls,
    guards,
    ctx: {
      tools: {
        restrict(filter) {
          restrictCalls.push(filter)
          return () => {}
        },
        guard(fn) {
          guards.push(fn)
          return () => {}
        },
      },
    },
  }
}

// ── 1) hideAll（默认档）：schema 保留，但执行期一律拒 ───────────────────────
//
// 2026-11-21 事故后调整：hideAll 不再默认把 schema 清空。上一版同时把 ctx.tools.register
// 换成空实现，导致整个 DSH 进程的工具注册通道失效（165 个工具全消失），只能摘掉 surfcore
// 恢复。现在 schema 阶段只在 SURFCORE_GATE_HIDEALL=1 时生效，默认只做执行期拒绝。
{
  const { ctx, restrictCalls, guards } = fakeCtx()
  const saved = process.env.SURFCORE_GATE_HIDEALL
  delete process.env.SURFCORE_GATE_HIDEALL
  apply(ctx, { hideAll: true, allowedPrefixes: ['mcp__gate-disabled__'] })
  if (saved !== undefined) process.env.SURFCORE_GATE_HIDEALL = saved

  const allowCalls = restrictCalls.filter((call) => 'allow' in call)
  assert.equal(allowCalls.length, 0, `未设 SURFCORE_GATE_HIDEALL 时不该出现 restrict({allow:[]})，实际 ${allowCalls.length} 次`)
  assert.ok(
    restrictCalls.every((call) => Array.isArray(call.deny)),
    '默认档只应逐个 deny 已知危险工具名',
  )
  assert.equal(guards.length, 1, '必须仍然注册一个执行期 guard')

  const deny = guards[0]
  for (const name of ['pwsh', 'read', 'mcp__fs__fs_read', 'mcp__snowluma__qq_send_message', 'compress', 'todo_write', 'automation_create']) {
    const verdict = deny({ name })
    assert.equal(typeof verdict, 'string', `hideAll 下 "${name}" 必须被拒绝`)
    assert.match(verdict, /判定会话不允许调用任何工具/, `拒绝理由应指明判定会话，实际：${verdict}`)
  }
  assert.equal(typeof deny({ name: '' }), 'string', '空工具名仍要拒绝')
  assert.equal(typeof deny({}), 'string', '没有 name 字段仍要拒绝')
  console.log('✅ hideAll 默认档：不动 schema，guard 拒绝任何工具（含 SAFE_EXACT / automation_*）')
}

// ── 1b) hideAll + 显式开关：才真的 restrict({ allow: [] }) ──────────────────
{
  const { ctx, restrictCalls, guards } = fakeCtx()
  const saved = process.env.SURFCORE_GATE_HIDEALL
  process.env.SURFCORE_GATE_HIDEALL = '1'
  apply(ctx, { hideAll: true, allowedPrefixes: ['mcp__gate-disabled__'] })
  if (saved === undefined) delete process.env.SURFCORE_GATE_HIDEALL
  else process.env.SURFCORE_GATE_HIDEALL = saved

  assert.equal(restrictCalls.length, 1, `显式开关下应只调一次 restrict，实际 ${restrictCalls.length} 次`)
  assert.deepEqual(restrictCalls[0], { allow: [] }, '必须用 restrict({ allow: [] })（空 allow = 全部遮掉）')
  assert.equal(guards.length, 1, '仍然只注册一个 guard')
  console.log('✅ hideAll + SURFCORE_GATE_HIDEALL=1：restrict({ allow: [] }) 一次到位')
}

// ── 2) 默认路径：逐个 deny 名单，白名单照旧 ────────────────────────────────
{
  const { ctx, restrictCalls, guards } = fakeCtx()
  apply(ctx, {})
  assert.equal(restrictCalls.length, RESTRICTED_TOOL_NAMES.length, '默认应逐个 deny 全部危险工具名')
  assert.ok(
    restrictCalls.every((call) => Array.isArray(call.deny) && call.deny.length === 1),
    '默认路径每个 restrict 只 deny 一个名字（未知名字会单独抛错，不能整批）',
  )
  const deny = guards[0]
assert.match(deny({ name: 'pwsh' }), /不在本 preset 白名单内，已拒绝/)
  assert.equal(deny({ name: 'compress' }), undefined, 'compress 属 SAFE_EXACT，默认路径必须放行')
  assert.equal(deny({ name: 'mcp__snowluma__qq_send_message' }), undefined, 'QQ MCP 前缀必须放行')
  console.log('✅ 默认路径：逐个 deny 不变，SAFE_EXACT 与 QQ MCP 前缀仍然放行')
}

// ── 3) 收窄前缀的 preset（自定义 preset）不受 hideAll 影响 ───────────────────────
{
  const { ctx, guards } = fakeCtx()
  apply(ctx, { allowedPrefixes: ['mcp__demo_server__'] })
  const deny = guards[0]
  assert.equal(deny({ name: 'mcp__demo_server__client_state' }), undefined, '自定义 preset 必须放行 该服务器')
  assert.equal(typeof deny({ name: 'mcp__snowluma__qq_send_message' }), 'string', '自定义 preset 不该放行 QQ 工具')
  console.log('✅ 收窄前缀：自定义 preset 只放行 该服务器，QQ 工具被拒')
}

console.log('\n✅ gate 工具面隐藏契约通过')
