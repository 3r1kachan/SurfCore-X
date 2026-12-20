/**
 * Windows DPAPI 保护器（CurrentUser 范围）。
 *
 * 实现：通过子进程调用 .NET `System.Security.Cryptography.ProtectedData`
 * （Windows PowerShell 5.1 自带；无 PowerShell 时尝试 pwsh.exe）。
 *  - 明文 / DEK / 熵只经 stdin 的 JSON 传入，**绝不进入 argv、环境变量或临时文件**；
 *  - PowerShell 脚本本身是固定常量，经 -EncodedCommand 传入（其中没有任何秘密）；
 *  - 子进程 stdout 只回 Base64；stderr 只回固定标记，不把 PowerShell 原始报错拼进错误消息
 *    （防止可能的敏感片段经错误消息进入日志）；
 *  - 任何失败都映射为带安全 `reason` 的 DpapiError，调用方据此失败关闭。
 *
 * 边界：依赖 Windows PowerShell（或 pwsh）与 .NET ProtectedData（等同 Win32 CryptProtectData，
 * CryptProtectMemory 的落地是 CredMan/DPAPI 文件）。PowerShell 不可用或探测失败时由
 * SecretStore 降级到纯内存并显式标记 degraded。
 */

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

/** 绑定到本应用的附加熵：其它进程即使同一用户也无法直接解开密文。 */
export const DEFAULT_DPAPI_ENTROPY = Buffer.from('SurfCore-X/qq-native/credential-store/v1', 'utf8');

export const DPAPI_MECHANISM = 'dpapi';

const DEFAULT_TIMEOUT_MS = 20000;
const MAX_STDOUT_BYTES = 8 * 1024 * 1024;
const MAX_STDERR_BYTES = 64 * 1024;

/** 固定 PowerShell 脚本：不拼接任何外部输入，所有数据走 stdin。 */
const DPAPI_PS_SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  "Add-Type -AssemblyName System.Security",
  "$raw = [Console]::In.ReadToEnd()",
  "if ([string]::IsNullOrWhiteSpace($raw)) { [Console]::Error.WriteLine('DPAPI_EMPTY_INPUT'); exit 2 }",
  'try {',
  '  $req = $raw | ConvertFrom-Json',
  '  $ent = [Convert]::FromBase64String([string]$req.entropy)',
  "  $scope = [System.Security.Cryptography.DataProtectionScope]::CurrentUser",
  "  if ($req.op -eq 'probe') {",
  '    $r = New-Object byte[] 32',
  '    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()',
  '    $rng.GetBytes($r)',
  '    $rng.Dispose()',
  '    $c = [System.Security.Cryptography.ProtectedData]::Protect($r, $ent, $scope)',
  '    $p = [System.Security.Cryptography.ProtectedData]::Unprotect($c, $ent, $scope)',
  '    if ([Convert]::ToBase64String($p) -ne [Convert]::ToBase64String($r)) { [Console]::Error.WriteLine("DPAPI_PROBE_MISMATCH"); exit 4 }',
  "    [Console]::Out.WriteLine('DPAPI_PROBE_OK')",
  "  } elseif ($req.op -eq 'protect') {",
  '    $data = [Convert]::FromBase64String([string]$req.data)',
  '    $out = [System.Security.Cryptography.ProtectedData]::Protect($data, $ent, $scope)',
  '    [Console]::Out.WriteLine([Convert]::ToBase64String($out))',
  "  } elseif ($req.op -eq 'unprotect') {",
  '    $data = [Convert]::FromBase64String([string]$req.data)',
  '    $out = [System.Security.Cryptography.ProtectedData]::Unprotect($data, $ent, $scope)',
  '    [Console]::Out.WriteLine([Convert]::ToBase64String($out))',
  '  } else {',
  "    [Console]::Error.WriteLine('DPAPI_BAD_OP'); exit 3",
  '  }',
  '} catch {',
  "  [Console]::Error.WriteLine('DPAPI_OPERATION_FAILED'); exit 1",
  '}',
  '',
].join('\r\n');

const ENCODED_PS_SCRIPT = Buffer.from(DPAPI_PS_SCRIPT, 'utf16le').toString('base64');

export class DpapiError extends Error {
  constructor(reason, message) {
    super(message || `DPAPI operation failed (${reason})`);
    this.name = 'DpapiError';
    this.code = 'DPAPI_UNAVAILABLE';
    this.reason = reason;
  }
}

function candidateShells(options = {}) {
  const candidates = [];
  if (typeof options.powershellPath === 'string' && options.powershellPath) candidates.push(options.powershellPath);
  if (process.platform === 'win32') {
    const sysRoot = process.env.SystemRoot || process.env.windir || 'C:\\Windows';
    candidates.push(path.join(sysRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'));
    candidates.push('pwsh.exe');
    candidates.push('powershell.exe');
  } else {
    candidates.push('pwsh');
  }
  return candidates;
}

function resolveShell(options = {}) {
  for (const candidate of candidateShells(options)) {
    if (!candidate) continue;
    // 绝对路径先检查存在；PATH 上的名字（pwsh.exe/powershell.exe）交给 spawn 解析。
    if (path.isAbsolute(candidate)) {
      if (existsSync(candidate)) return candidate;
      continue;
    }
    return candidate;
  }
  return null;
}

function toBase64(buffer, what) {
  if (!Buffer.isBuffer(buffer)) throw new DpapiError('dpapi-bad-input', `DPAPI ${what}: input is not a Buffer`);
  return buffer.toString('base64');
}

/**
 * DpapiProtector：`probe()`、`protect(buffer, entropy)`、`unprotect(buffer, entropy)`。
 * 所有方法都是 async。probe 结果缓存（成功或失败都缓存，不反复启动 PowerShell）。
 */
export class DpapiProtector {
  constructor(options = {}) {
    const opts = options && typeof options === 'object' ? options : {};
    this.mechanism = DPAPI_MECHANISM;
    this.platform = opts.platform || process.platform;
    this.timeoutMs = Number.isFinite(opts.timeoutMs) && opts.timeoutMs > 0 ? opts.timeoutMs : DEFAULT_TIMEOUT_MS;
    this.options = opts;
    this.shell = opts.shell || null;
    this.probeCache = null;
  }

  async #invoke(request) {
    if (this.platform !== 'win32') throw new DpapiError('platform-unsupported', 'DPAPI is only available on Windows');
    const shell = this.shell || (this.shell = resolveShell(this.options));
    if (!shell) throw new DpapiError('dpapi-shell-not-found', 'DPAPI helper shell not found (Windows PowerShell/.NET ProtectedData)');

    const payload = JSON.stringify(request);
    return await new Promise((resolve, reject) => {
      let settled = false;
      let stdout = '';
      let stderrBytes = 0;
      let timer = null;
      let child;
      const finish = (fn, value) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        fn(value);
      };
      try {
        child = spawn(shell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', ENCODED_PS_SCRIPT], {
          stdio: ['pipe', 'pipe', 'pipe'],
          windowsHide: true,
          env: { SystemRoot: process.env.SystemRoot || 'C:\\Windows', windir: process.env.windir || 'C:\\Windows', PATH: process.env.PATH || '' },
        });
      } catch {
        finish(reject, new DpapiError('dpapi-spawn-failed', 'DPAPI helper could not be started'));
        return;
      }
      timer = setTimeout(() => {
        try { child.kill(); } catch { /* ignore */ }
        finish(reject, new DpapiError('dpapi-timeout', 'DPAPI helper timed out'));
      }, this.timeoutMs);
      if (timer.unref) timer.unref();
      child.once('error', (err) => {
        const reason = err && err.code === 'ENOENT' ? 'dpapi-shell-not-found' : 'dpapi-spawn-failed';
        finish(reject, new DpapiError(reason, `DPAPI helper could not be started (${reason})`));
      });
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (chunk) => {
        stdout += chunk;
        if (Buffer.byteLength(stdout, 'utf8') > MAX_STDOUT_BYTES) {
          try { child.kill(); } catch { /* ignore */ }
          finish(reject, new DpapiError('dpapi-output-too-large', 'DPAPI helper returned too much data'));
        }
      });
      child.stderr.on('data', (chunk) => {
        stderrBytes += Buffer.byteLength(chunk);
        if (stderrBytes > MAX_STDERR_BYTES) {
          try { child.kill(); } catch { /* ignore */ }
        }
      });
      child.once('close', (code, signal) => {
        if (settled) return;
        if (code !== 0) {
          const reason = signal ? 'dpapi-killed' : `dpapi-exit-${code}`;
          finish(reject, new DpapiError(reason, `DPAPI helper failed (${reason})`));
          return;
        }
        finish(resolve, stdout.trim());
      });
      child.stdin.on('error', () => { /* child exited early; close/error handler reports */ });
      child.stdin.end(payload, 'utf8');
    });
  }

  /** 探测 DPAPI 是否可用：真实做一次 Protect→Unprotect 往返并比对。 */
  async probe() {
    if (this.probeCache) return this.probeCache;
    this.probeCache = (async () => {
      try {
        const entropy = (this.options.probeEntropy || DEFAULT_DPAPI_ENTROPY).toString('base64');
        const out = await this.#invoke({ op: 'probe', entropy });
        if (out !== 'DPAPI_PROBE_OK') return { ok: false, reason: 'dpapi-probe-bad-output' };
        return { ok: true };
      } catch (err) {
        return { ok: false, reason: err instanceof DpapiError ? err.reason : 'dpapi-probe-failed' };
      }
    })();
    return this.probeCache;
  }

  async protect(plaintext, entropy = DEFAULT_DPAPI_ENTROPY) {
    const ent = Buffer.isBuffer(entropy) ? entropy : Buffer.from(String(entropy), 'utf8');
    const out = await this.#invoke({ op: 'protect', data: toBase64(plaintext, 'protect'), entropy: ent.toString('base64') });
    if (!out) throw new DpapiError('dpapi-empty-output', 'DPAPI protect returned no data');
    try {
      const buf = Buffer.from(out, 'base64');
      if (buf.length === 0) throw new Error('empty');
      return buf;
    } catch {
      throw new DpapiError('dpapi-bad-output', 'DPAPI protect returned invalid data');
    }
  }

  async unprotect(ciphertext, entropy = DEFAULT_DPAPI_ENTROPY) {
    const ent = Buffer.isBuffer(entropy) ? entropy : Buffer.from(String(entropy), 'utf8');
    const out = await this.#invoke({ op: 'unprotect', data: toBase64(ciphertext, 'unprotect'), entropy: ent.toString('base64') });
    if (!out) throw new DpapiError('dpapi-empty-output', 'DPAPI unprotect returned no data');
    try {
      return Buffer.from(out, 'base64');
    } catch {
      throw new DpapiError('dpapi-bad-output', 'DPAPI unprotect returned invalid data');
    }
  }
}

export function createDpapiProtector(options = {}) {
  return new DpapiProtector(options);
}
