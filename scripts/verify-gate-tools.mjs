// 一次性探针：在 qq-gate preset 下建会话、问一句、把 request/header 里的工具清单数出来。
// 目的是验证 hideAll:true 之后「工具面在 schema 阶段是否为空」，不靠桥接日志猜。
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { NodeApiClient, unwrap } from '../src/dsh-client.js'

const ROOT = process.env.SURFCORE_HOME || process.cwd()
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8'))
const api = new NodeApiClient(cfg.dsh.baseUrl, 30000, { token: cfg.dsh.authToken || '' })

const ws = unwrap(await api.callUnary('workspace.create', { path: path.join(ROOT, 'state', 'gate-agent') }), 'workspace.create')
const workspaceId = ws?.workspace?.workspaceId ?? ws?.workspaceId ?? ws?.value?.workspace?.workspaceId
if (!workspaceId) throw new Error('no workspaceId: ' + JSON.stringify(ws).slice(0, 300))

const created = unwrap(await api.callUnary('session.create', { workspaceId, agentPreset: 'qq-gate' }), 'session.create')
const sessionId = created?.session?.sessionId ?? created?.sessionId
if (!sessionId) throw new Error('no sessionId: ' + JSON.stringify(created).slice(0, 300))
console.log('session', sessionId)

// selectModel 必须带上 provider/model，只传 reasoningEffort 会被接受但等于没设（实测 header 仍是 max）
try {
  const selected = unwrap(await api.callUnary('session.selectModel', {
    sessionId,
    provider: cfg.dsh.provider || 'deepseek-official',
    model: cfg.dsh.model || 'deepseek-flash',
    reasoningEffort: 'off',
  }), 'session.selectModel')
  console.log('selectModel ->', selected?.selected?.reasoningEffort ?? JSON.stringify(selected).slice(0, 120))
} catch (error) {
  console.log('selectModel 失败:', error?.message ?? error)
}
const prompt = '群聊上下文：\nA: 今天好热\nB: 是啊\n最新消息（A）：这题选 B 吧'
await api.callUnary('session.prompt', { sessionId, mode: 'queue', content: [{ type: 'text', text: prompt }] })
console.log('prompted')

// 轮询 transcript，找到 request/header 的 tools 数量
const root = path.join(process.env.USERPROFILE || process.env.HOME || '.', '.dsh', 'sessions')
const readTranscript = () => {
  const dirs = fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory())
  for (const d of dirs) {
    const p = path.join(root, d.name, sessionId, 'session.v4.jsonl.zstd')
    if (fs.existsSync(p)) return p
  }
  return null
}
const decode = (file) => {
  const buf = fs.readFileSync(file)
  const magic = Buffer.from([0x28, 0xb5, 0x2f, 0xfd])
  const frames = []
  let start = -1
  for (let i = 0; i + 3 < buf.length; i++) {
    if (buf[i] === magic[0] && buf[i + 1] === magic[1] && buf[i + 2] === magic[2] && buf[i + 3] === magic[3]) {
      if (start >= 0) frames.push(buf.subarray(start, i))
      start = i
    }
  }
  if (start >= 0) frames.push(buf.subarray(start))
  let text = ''
  for (const f of frames) {
    try { text += zlib.zstdDecompressSync(f).toString('utf8') } catch { /* 半帧，跳过 */ }
  }
  return text
}

let file = null
let header = null
for (let i = 0; i < 40 && !header; i++) {
  await new Promise((r) => setTimeout(r, 1000))
  file = file ?? readTranscript()
  if (!file) continue
  const text = decode(file)
  for (const line of text.split('\n')) {
    if (!line.trim()) continue
    try {
      const ev = JSON.parse(line)
      const s = JSON.stringify(ev)
      if (s.includes('request/header') || ev?.type === 'request/header') { header = ev; break }
    } catch { /* ignore */ }
  }
}

if (!header) {
  console.log('!! 没找到 request/header（文件：' + file + '）')
} else {
  const tools = header?.data?.header?.tools ?? header?.header?.tools ?? []
  const names = Array.isArray(tools) ? tools.map((t) => t?.name ?? t?.function?.name ?? String(t)) : Object.keys(tools ?? {})
  console.log('TOOLS', names.length)
  console.log(names.slice(0, 30).join(', '))
  console.log('EFFORT', header?.data?.header?.config?.reasoningEffort)
}

await api.callUnary('workspace.archiveSession', { workspaceId, sessionId }).then(
  () => console.log('archived'),
  (e) => console.log('archive failed:', e?.message ?? e),
)
