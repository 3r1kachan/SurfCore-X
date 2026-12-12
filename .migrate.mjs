import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const HOME = process.env.USERPROFILE;
const DSH = path.join(HOME, '.dsh');

const OLD_WS = 'E:\\项目（DeepSeek Harness）\\001';
const OLD_REPO = path.join(OLD_WS, 'surfcore');
const NEW_ROOT = 'D:\\SurfCore-X';
const NEW_REPO = path.join(NEW_ROOT, 'surfcore');

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const log = (...a) => console.log(...a);

if (!fs.existsSync(OLD_REPO)) { console.error('ABORT: 源目录不存在', OLD_REPO); process.exit(1); }
if (fs.existsSync(NEW_REPO)) { console.error('ABORT: 目标已存在', NEW_REPO); process.exit(1); }

// ── 1. 复制仓库（排除 npm 缓存和旧锁）────────────────────────────────
let copied = 0;
fs.cpSync(OLD_REPO, NEW_REPO, {
  recursive: true,
  filter: (src) => {
    const rel = path.relative(OLD_REPO, src).replace(/\\/g, '/');
    if (rel.startsWith('.npm-cache')) return false;
    if (rel === 'state/bridge.lock') return false;
    copied += 1;
    return true;
  },
});
log(`[1] 已复制 ${copied} 个条目 -> ${NEW_REPO}`);

// ── 2. workspace.json：改 3 条 path ────────────────────────────────
const wjPath = path.join(DSH, 'storages', 'workspace.json');
const wjRaw = fs.readFileSync(wjPath, 'utf8');
const wj = JSON.parse(wjRaw);
const changed = [];
for (const [id, w] of Object.entries(wj.tables.workspaces)) {
  if (typeof w.path === 'string' && w.path.startsWith(OLD_WS)) {
    const before = w.path;
    w.path = NEW_ROOT + w.path.slice(OLD_WS.length);
    changed.push(`${w.title}: ${before} -> ${w.path}`);
  }
}
fs.copyFileSync(wjPath, `${wjPath}.bak-move-${stamp}`);
fs.writeFileSync(wjPath, JSON.stringify(wj, null, 2) + '\n', 'utf8');
log(`[2] workspace.json 改了 ${changed.length} 条：`);
for (const c of changed) log('     ' + c);

// ── 3. sessions 目录改名 ──────────────────────────────────────────
const S = path.join(DSH, 'sessions');
const backupDir = path.join(DSH, '_backups', `sessions-${stamp}`);
fs.mkdirSync(backupDir, { recursive: true });

const nameMap = [
  [OLD_WS, NEW_ROOT],
  [path.join(OLD_WS, 'surfcore', 'state', 'agents'), path.join(NEW_ROOT, 'surfcore', 'state', 'agents')],
  [path.join(OLD_WS, 'surfcore', 'state', 'slang-agent'), path.join(NEW_ROOT, 'surfcore', 'state', 'slang-agent')],
];

const enc = (p) => {
  const segs = p.replace(/:/g, '').split(/[\\/]/).filter(Boolean);
  const esc = (s) => [...s].map((ch) => {
    const cp = ch.codePointAt(0);
    return cp < 128 && /[A-Za-z0-9._]/.test(ch) ? ch : `~${cp.toString(16).toUpperCase().padStart(4, '0')}`;
  }).join('');
  return `--${segs.map(esc).join('-')}--`;
};

// 自检：用已知旧名验证编码函数
const selfCheck = enc(OLD_WS);
if (selfCheck !== '--E-~9879~76EE~FF08DeepSeek~0020Harness~FF09-001--') {
  console.error('ABORT: 编码函数自检失败 ->', selfCheck);
  process.exit(1);
}
log('[3] 编码函数自检通过（复现了旧目录名）');

for (const [oldPath, newPath] of nameMap) {
  const oldName = enc(oldPath);
  const newName = enc(newPath);
  const oldDir = path.join(S, oldName);
  if (!fs.existsSync(oldDir)) { log(`     跳过（不存在）: ${oldName}`); continue; }
  fs.cpSync(oldDir, path.join(backupDir, oldName), { recursive: true });
  if (fs.existsSync(path.join(S, newName))) { console.error('ABORT: 目标会话目录已存在', newName); process.exit(1); }
  fs.renameSync(oldDir, path.join(S, newName));
  log(`     ${oldName}\n       -> ${newName}`);
}
log(`[3] 会话目录已改名（备份在 ${backupDir}）`);

// ── 4. 会话文件里的 cwd 改写（zstd 解压→替换→压缩）─────────────────
const OLD_JSON = 'E:\\\\项目（DeepSeek Harness）\\\\001';
const NEW_JSON = 'D:\\\\SurfCore-X';
const OLD_FWD = '<项目目录>';
const NEW_FWD = 'D:/SurfCore-X';

let files = 0, hits = 0, fails = 0;
for (const [, newPath] of nameMap) {
  const dir = path.join(S, enc(newPath));
  if (!fs.existsSync(dir)) continue;
  for (const sess of fs.readdirSync(dir)) {
    const f = path.join(dir, sess, 'session.v4.jsonl.zstd');
    if (!fs.existsSync(f)) continue;
    try {
      const raw = zlib.zstdDecompressSync(fs.readFileSync(f)).toString('utf8');
      let out = raw;
      const a = out.split(OLD_JSON).length - 1;
      const b = out.split(OLD_FWD).length - 1;
      if (a || b) {
        out = out.split(OLD_JSON).join(NEW_JSON).split(OLD_FWD).join(NEW_FWD);
        fs.writeFileSync(f, zlib.zstdCompressSync(Buffer.from(out, 'utf8')));
        fs.writeFileSync(`${f}.orig-${stamp}`, zlib.zstdCompressSync(Buffer.from(raw, 'utf8')));
        hits += a + b;
      }
      files += 1;
    } catch (e) {
      fails += 1;
      console.log(`     ⚠️ ${sess}: ${e.message}`);
    }
  }
}
log(`[4] 处理会话文件 ${files} 个，替换路径 ${hits} 处，失败 ${fails} 个`);

// ── 5. 投影缓存挪开（让 DSH 重建）──────────────────────────────────
const cacheDir = path.join(DSH, 'storages', 'session_projcache');
if (fs.existsSync(cacheDir)) {
  fs.renameSync(cacheDir, `${cacheDir}.bak-${stamp}`);
  log('[5] session_projcache 已挪开，DSH 会重建');
}

log('\\n[6] 数据层完成。旧目录原样保留：' + OLD_WS);
