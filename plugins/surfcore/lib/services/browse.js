/**
 * handleBrowse 的 HTTP 服务（阶段 2：从 lib/index.js 抽出）。
 * 依赖由内核注入：json, fs, path, os, execFile
 */
export function createBrowseService(deps) {
  const { json, fs, path, os, execFile } = deps;
  const missing = ["json","fs","path","os","execFile"].filter((k) => deps[k] === undefined || deps[k] === null);
  if (missing.length) throw new Error('handleBrowse 缺少依赖：' + missing.join(', '));

async function handleBrowse(req, res, url) {
  const mode = url.searchParams.get('mode') === 'file' ? 'file' : 'dir';
  const title = url.searchParams.get('title') || (mode === 'file' ? '选择文件' : '选择目录');
  // 文件过滤只认枚举（目前只有 snowluma）：不接受任意 filter 串，避免用户被诱导选错类型。
  const filterKey = String(url.searchParams.get('filter') || '').trim().toLowerCase();
  const fileFilter = filterKey === 'snowluma'
    ? 'SnowLuma 启动文件 (SnowLuma.exe;launcher.bat)|SnowLuma.exe;launcher.bat|所有文件 (*.*)|*.*'
    : '可执行文件 (*.exe)|*.exe|所有文件 (*.*)|*.*';
  if (process.platform !== 'win32') {
    json(res, 200, { ok: false, error: '只有 Windows 支持原生选择框，请手动填路径' });
    return;
  }
  const psQuote = (s) => `'${String(s).replace(/'/g, "''")}'`;
  const outFile = path.join(os.tmpdir(), `surfcore-browse-${process.pid}-${randomUUID()}.txt`);
  const writeOut = (expr) => `[System.IO.File]::WriteAllText(${psQuote(outFile)}, ${expr}, (New-Object System.Text.UTF8Encoding -ArgumentList $false))`;
  const ps = mode === 'file'
    ? `Add-Type -AssemblyName System.Windows.Forms;
$d = New-Object System.Windows.Forms.OpenFileDialog;
$d.Title = ${psQuote(title)};
$d.Filter = ${psQuote(fileFilter)};
if ($d.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { ${writeOut('$d.FileName')} }`
    : `Add-Type -AssemblyName System.Windows.Forms;
$d = New-Object System.Windows.Forms.FolderBrowserDialog;
$d.Description = ${psQuote(title)};
$d.ShowNewFolderButton = $true;
if ($d.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { ${writeOut('$d.SelectedPath')} }`;
  const child = execFile('powershell.exe', ['-STA', '-NoProfile', '-Command', ps], { windowsHide: true, timeout: 180_000 }, (error) => {
    let picked = '';
    try { picked = String(fs.readFileSync(outFile, 'utf8')).replace(/^\uFEFF/, '').trim(); } catch {}
    try { fs.unlinkSync(outFile); } catch {}
    if (error && !picked) json(res, 200, { ok: false, error: `选择框打不开：${String(error.message || error).slice(0, 160)}` });
    else if (!picked) json(res, 200, { ok: false, cancelled: true, error: '已取消' });
    else json(res, 200, { ok: true, path: picked });
  });
  child.on('error', () => {
    try { fs.unlinkSync(outFile); } catch {}
    json(res, 200, { ok: false, error: '无法启动 PowerShell（可能不在本机桌面）' });
  });
}

  return { handleBrowse };
}
