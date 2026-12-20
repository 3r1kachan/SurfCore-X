#!/usr/bin/env node
/**
 * SurfCore-X · 给 Windows 可执行文件换上品牌图标（无需任何 npm 依赖）
 * ---------------------------------------------------------------------------
 * 用法（在仓库根执行）：
 *   node scripts/patch-exe-icon.mjs                         # 自动找最新的 dist/portable/<版本>/SurfCore-X.exe
 *   node scripts/patch-exe-icon.mjs <path/to/SurfCore-X.exe>
 *   node scripts/patch-exe-icon.mjs <exe> --check           # 只读检查：现有图标资源是否与 icon.ico 一致
 *   node scripts/patch-exe-icon.mjs <exe> --ico <icon.ico>  # 指定其它 ICO
 *   node scripts/patch-exe-icon.mjs <exe> --no-backup       # 跳过备份（默认备份到 dist/branding-backup/）
 *
 * 原理：用 Windows 自带的资源更新 API（BeginUpdateResourceW / UpdateResourceW /
 * EndUpdateResourceW，经 powershell.exe 的 Add-Type P/Invoke 调用）做「原地资源替换」：
 *   1. 枚举并删除 exe 里原有的 RT_ICON(3) 与 RT_GROUP_ICON(14) 资源（Electron 默认原子图标）；
 *   2. 把 desktop/branding/icon.ico 的每一帧写成 RT_ICON（ID 1..N），再写一个 RT_GROUP_ICON（ID 1）把它们串起来；
 *   3. 重新加载 exe 的数据文件视图，逐项核对尺寸、字节数、SHA-1 与 GROUP 条目。
 * 只动这两类资源：manifest、版本信息、其它资源一概不碰；不改签名/版本号；不联网、不装 rcedit。
 *
 * 注意：
 *   - 运行中的 exe 会被系统锁住 —— 先关掉 SurfCore-X 再打补丁（否则报 sharing violation）。
 *   - 每次 `node scripts/build-portable.mjs` 都会重新复制 electron.exe，所以构建脚本要在压缩 zip 之前调用本脚本
 *     （此时 OUT 目录里的 SurfCore-X.exe 已就位、尚未打包）。备份写到 dist/branding-backup/，不在便携目录里，
 *     不会被打进 zip。
 *   - Electron 官方 electron.exe 本身无 Authenticode 签名（本仓库当前构建也未签名）；若将来给 exe 签名，
 *     改资源会使签名失效，应在签名之前执行本脚本。
 *   - 不改 PE CheckSum：Windows 加载用户态 exe 不校验它，rcedit 等工具同样不改。
 *   - 只支持本项目产物：拒绝默认的 electron.exe 模板（防误伤 node_modules），除非显式加 --allow-template。
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const DEFAULT_ICO = path.join(ROOT, 'desktop', 'branding', 'icon.ico');
const BACKUP_DIR = path.join(ROOT, 'dist', 'branding-backup');
const TAG = '[branding-icon]';

const HELP = `用法: node scripts/patch-exe-icon.mjs [exe 路径] [--ico 路径] [--check] [--no-backup] [--backup-dir 目录] [--allow-template]

  不传 exe 路径时自动选 dist/portable/*/SurfCore-X.exe（按目录修改时间取最新）。
  --check            只读检查现有图标资源是否与 ICO 一致，不写文件
  --ico <路径>       要嵌入的 ICO（默认 desktop/branding/icon.ico，需含 16/24/32/48/64/128/256，32bpp）
  --no-backup        不写备份
  --backup-dir <目录> 备份目录（默认 <repo>/dist/branding-backup）
  --allow-template   允许操作 electron.exe 模板（默认拒绝，避免误改 node_modules）
  --help             显示本帮助`;

function log(msg) { console.log(`${TAG} ${msg}`); }
function fail(msg, hint) {
  console.error(`${TAG} 失败：${msg}`);
  if (hint) console.error(`${TAG} 下一步：${hint}`);
  process.exit(1);
}

// ---------------------------------------------------------------------------------------
// ICO 解析（自己解析，不依赖 Pillow；顺带校验帧规格）
// ---------------------------------------------------------------------------------------
function parseIco(buf, file) {
  if (buf.length < 6) throw new Error(`${file} 不是有效的 ICO（文件太短）`);
  const reserved = buf.readUInt16LE(0), type = buf.readUInt16LE(2), count = buf.readUInt16LE(4);
  if (reserved !== 0 || type !== 1 || count < 1) throw new Error(`${file} 不是有效的 ICO（ICONDIR reserved=${reserved} type=${type} count=${count}）`);
  const frames = [];
  for (let i = 0; i < count; i++) {
    const o = 6 + 16 * i;
    if (o + 16 > buf.length) throw new Error(`${file} ICONDIRENTRY ${i} 越界`);
    const w = buf[o] || 256, h = buf[o + 1] || 256;
    const bpp = buf.readUInt16LE(o + 6), bytes = buf.readUInt32LE(o + 8), off = buf.readUInt32LE(o + 12);
    if (w !== h) throw new Error(`${file} 第 ${i} 帧不是正方形（${w}x${h}）`);
    if (off + bytes > buf.length || bytes <= 0) throw new Error(`${file} 第 ${i} 帧数据越界（off=${off} bytes=${bytes}）`);
    frames.push({ w, h, bpp, bytes, off, sha1: crypto.createHash('sha1').update(buf.subarray(off, off + bytes)).digest('hex') });
  }
  return frames;
}

function describeIco(buf, file) {
  const frames = parseIco(buf, file);
  // 我们的脚本按 32bpp 写 RT_ICON；24bpp 也能写，但 ICO 里其它位深会让 GRPICONDIR 的位深标记与位图不一致，直接拒绝最稳。
  const bad = frames.filter((f) => f.bpp !== 32);
  if (bad.length) throw new Error(`${file} 含非 32bpp 帧（${bad.map((f) => `${f.w}x${f.h}@${f.bpp}bpp`).join(', ')}）；请用 scripts/build-branding.py 重新生成 icon.ico`);
  return frames;
}

// ---------------------------------------------------------------------------------------
// PowerShell + C#（Windows 资源 API）
// ---------------------------------------------------------------------------------------
const CSHARP = String.raw`
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;

public static class ScxExeIcon
{
    private const uint RT_ICON = 3;
    private const uint RT_GROUP_ICON = 14;
    private const uint LOAD_LIBRARY_AS_DATAFILE = 0x00000002;
    private const int ERROR_RESOURCE_TYPE_NOT_FOUND = 1813;
    private const int ERROR_RESOURCE_NAME_NOT_FOUND = 1812;

    [UnmanagedFunctionPointer(CallingConvention.Winapi)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private delegate bool EnumResNameProc(IntPtr hModule, IntPtr lpszType, IntPtr lpszName, IntPtr lParam);
    [UnmanagedFunctionPointer(CallingConvention.Winapi)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private delegate bool EnumResLangProc(IntPtr hModule, IntPtr lpszType, IntPtr lpszName, ushort wIDLanguage, IntPtr lParam);

    private sealed class OldRes { public long id; public string name; public List<ushort> langs; }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true, EntryPoint = "LoadLibraryExW")]
    private static extern IntPtr LoadLibraryEx(string lpFileName, IntPtr hFile, uint dwFlags);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool FreeLibrary(IntPtr hModule);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true, EntryPoint = "EnumResourceNamesW")]
    private static extern bool EnumResourceNames(IntPtr hModule, IntPtr lpType, EnumResNameProc lpEnumFunc, IntPtr lParam);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true, EntryPoint = "EnumResourceLanguagesW")]
    private static extern bool EnumResourceLanguages(IntPtr hModule, IntPtr lpType, IntPtr lpName, EnumResLangProc lpEnumFunc, IntPtr lParam);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true, EntryPoint = "FindResourceW")]
    private static extern IntPtr FindResource(IntPtr hModule, IntPtr lpName, IntPtr lpType);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr LoadResource(IntPtr hModule, IntPtr hResInfo);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr LockResource(IntPtr hResData);
    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern uint SizeofResource(IntPtr hModule, IntPtr hResInfo);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true, EntryPoint = "BeginUpdateResourceW")]
    private static extern IntPtr BeginUpdateResource(string pFileName, [MarshalAs(UnmanagedType.Bool)] bool bDeleteExistingResources);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true, EntryPoint = "UpdateResourceW")]
    private static extern bool UpdateResourceBuf(IntPtr hUpdate, IntPtr lpType, IntPtr lpName, ushort wLanguage, byte[] lpData, uint cbData);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true, EntryPoint = "UpdateResourceW")]
    private static extern bool UpdateResourceDel(IntPtr hUpdate, IntPtr lpType, IntPtr lpName, ushort wLanguage, IntPtr lpData, uint cbData);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true, EntryPoint = "UpdateResourceW")]
    private static extern bool UpdateResourceDelStr(IntPtr hUpdate, IntPtr lpType, string lpName, ushort wLanguage, IntPtr lpData, uint cbData);
    [DllImport("kernel32.dll", SetLastError = true, EntryPoint = "EndUpdateResourceW")]
    private static extern bool EndUpdateResource(IntPtr hUpdate, [MarshalAs(UnmanagedType.Bool)] bool fDiscard);

    private static uint U16(byte[] b, int o) { return (uint)(b[o] | (b[o + 1] << 8)); }
    private static uint U32(byte[] b, int o) { return (uint)(b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)); }
    private static void Put16(byte[] b, int o, uint v) { b[o] = (byte)(v & 0xFF); b[o + 1] = (byte)((v >> 8) & 0xFF); }
    private static void Put32(byte[] b, int o, uint v) { b[o] = (byte)(v & 0xFF); b[o + 1] = (byte)((v >> 8) & 0xFF); b[o + 2] = (byte)((v >> 16) & 0xFF); b[o + 3] = (byte)((v >> 24) & 0xFF); }

    private static void Collect(IntPtr hMod, uint type, List<long> numeric, List<string> strings)
    {
        EnumResNameProc cb = delegate(IntPtr hm, IntPtr t, IntPtr n, IntPtr l)
        {
            long v = n.ToInt64();
            if (v > 0 && v < 65536) numeric.Add(v);
            else strings.Add(Marshal.PtrToStringUni(n));
            return true;
        };
        bool ok = EnumResourceNames(hMod, new IntPtr((long)type), cb, IntPtr.Zero);
        int err = Marshal.GetLastWin32Error();
        GC.KeepAlive(cb);
        if (!ok && err != ERROR_RESOURCE_TYPE_NOT_FOUND && err != ERROR_RESOURCE_NAME_NOT_FOUND)
            throw new Win32Exception(err, "EnumResourceNames failed");
        numeric.Sort();
        strings.Sort(StringComparer.Ordinal);
    }

    // UpdateResource 删除资源时必须带「实际存在的语言 ID」：传 0 会得到 ERROR_INVALID_PARAMETER(87)，
    // 实测 electron.exe 的图标资源语言是 1033(en-US)。所以先枚举 (名字, 语言) 再逐项删。
    private static List<OldRes> CollectFull(IntPtr hMod, uint type)
    {
        List<OldRes> found = new List<OldRes>();
        EnumResNameProc cb = delegate(IntPtr hm, IntPtr t, IntPtr n, IntPtr l)
        {
            OldRes r = new OldRes();
            long v = n.ToInt64();
            if (v > 0 && v < 65536) r.id = v; else r.name = Marshal.PtrToStringUni(n);
            r.langs = new List<ushort>();
            EnumResLangProc lb = delegate(IntPtr h2, IntPtr t2, IntPtr n2, ushort lang, IntPtr l2) { r.langs.Add(lang); return true; };
            EnumResourceLanguages(hm, t, n, lb, IntPtr.Zero);
            GC.KeepAlive(lb);
            found.Add(r);
            return true;
        };
        bool ok = EnumResourceNames(hMod, new IntPtr((long)type), cb, IntPtr.Zero);
        int err = Marshal.GetLastWin32Error();
        GC.KeepAlive(cb);
        if (!ok && err != ERROR_RESOURCE_TYPE_NOT_FOUND && err != ERROR_RESOURCE_NAME_NOT_FOUND)
            throw new Win32Exception(err, "EnumResourceNames failed");
        return found;
    }

    private static byte[] ReadRes(IntPtr hMod, uint type, long name)
    {
        IntPtr info = FindResource(hMod, new IntPtr(name), new IntPtr((long)type));
        if (info == IntPtr.Zero) throw new Win32Exception(Marshal.GetLastWin32Error(), "FindResource failed for " + name);
        uint size = SizeofResource(hMod, info);
        IntPtr data = LoadResource(hMod, info);
        if (data == IntPtr.Zero) throw new Win32Exception(Marshal.GetLastWin32Error(), "LoadResource failed for " + name);
        IntPtr ptr = LockResource(data);
        if (ptr == IntPtr.Zero) throw new Win32Exception(Marshal.GetLastWin32Error(), "LockResource failed for " + name);
        byte[] buf = new byte[size];
        Marshal.Copy(ptr, buf, 0, (int)size);
        return buf;
    }

    private static string Sha1(byte[] data)
    {
        using (SHA1 sha = SHA1.Create())
        {
            byte[] h = sha.ComputeHash(data);
            StringBuilder sb = new StringBuilder(40);
            for (int i = 0; i < h.Length; i++) sb.Append(h[i].ToString("x2"));
            return sb.ToString();
        }
    }

    public static string Inspect(string exePath)
    {
        IntPtr h = LoadLibraryEx(exePath, IntPtr.Zero, LOAD_LIBRARY_AS_DATAFILE);
        if (h == IntPtr.Zero) throw new Win32Exception(Marshal.GetLastWin32Error(), "LoadLibraryEx failed: " + exePath);
        try
        {
            List<long> iconIds = new List<long>(), groupIds = new List<long>();
            List<string> iconStrs = new List<string>(), groupStrs = new List<string>();
            Collect(h, RT_ICON, iconIds, iconStrs);
            Collect(h, RT_GROUP_ICON, groupIds, groupStrs);
            StringBuilder sb = new StringBuilder();
            sb.Append("ICONS|").Append(String.Join(",", ToStrs(iconIds))).Append("|").Append(String.Join(",", iconStrs.ToArray())).Append("\n");
            for (int i = 0; i < iconIds.Count; i++)
            {
                long id = iconIds[i];
                byte[] data = ReadRes(h, RT_ICON, id);
                sb.Append("ICON|").Append(id).Append("|").Append(data.Length).Append("|").Append(Sha1(data)).Append("\n");
            }
            sb.Append("GROUPS|").Append(String.Join(",", ToStrs(groupIds))).Append("|").Append(String.Join(",", groupStrs.ToArray())).Append("\n");
            for (int i = 0; i < groupIds.Count; i++)
            {
                long gid = groupIds[i];
                byte[] g = ReadRes(h, RT_GROUP_ICON, gid);
                if (g.Length < 6) throw new Exception("RT_GROUP_ICON " + gid + " is truncated");
                uint n = U16(g, 4);
                if (g.Length < 6 + 14 * n) throw new Exception("RT_GROUP_ICON " + gid + " entries are truncated");
                sb.Append("GROUP|").Append(gid).Append("|").Append(n).Append("|");
                for (int k = 0; k < n; k++)
                {
                    int e = 6 + 14 * k;
                    uint w = g[e] == 0 ? 256u : (uint)g[e];
                    uint hh = g[e + 1] == 0 ? 256u : (uint)g[e + 1];
                    uint bpp = U16(g, e + 6), bytes = U32(g, e + 8), iid = U16(g, e + 12);
                    if (k > 0) sb.Append(";");
                    sb.Append(w).Append(",").Append(hh).Append(",").Append(bpp).Append(",").Append(bytes).Append(",").Append(iid);
                }
                sb.Append("\n");
            }
            return sb.ToString();
        }
        finally { FreeLibrary(h); }
    }

    private static string[] ToStrs(List<long> xs)
    {
        string[] r = new string[xs.Count];
        for (int i = 0; i < xs.Count; i++) r[i] = xs[i].ToString();
        return r;
    }

    public static string Patch(string exePath, string icoPath)
    {
        byte[] ico = System.IO.File.ReadAllBytes(icoPath);
        if (ico.Length < 6 || U16(ico, 0) != 0 || U16(ico, 2) != 1) throw new Exception("not a valid ICO file: " + icoPath);
        int count = (int)U16(ico, 4);
        if (count < 1 || count > 64 || ico.Length < 6 + 16 * count) throw new Exception("ICO directory is invalid: " + icoPath);
        byte[][] frames = new byte[count][];
        byte[] grp = new byte[6 + 14 * count];
        Put16(grp, 0, 0); Put16(grp, 2, 1); Put16(grp, 4, (uint)count);
        for (int i = 0; i < count; i++)
        {
            int o = 6 + 16 * i;
            int w = ico[o] == 0 ? 256 : (int)ico[o], h = ico[o + 1] == 0 ? 256 : (int)ico[o + 1];
            int bpp = (int)U16(ico, o + 6);
            int bytes = (int)U32(ico, o + 8), off = (int)U32(ico, o + 12);
            if (w != h || bytes <= 0 || off < 0 || off + bytes > ico.Length) throw new Exception("ICO frame " + i + " is invalid");
            if (bpp != 32) throw new Exception("ICO frame " + i + " is not 32bpp");
            frames[i] = new byte[bytes];
            Buffer.BlockCopy(ico, off, frames[i], 0, bytes);
            int e = 6 + 14 * i;
            grp[e] = (byte)(w == 256 ? 0 : w); grp[e + 1] = (byte)(h == 256 ? 0 : h);
            grp[e + 2] = 0; grp[e + 3] = 0;
            Put16(grp, e + 4, 1);            // wPlanes
            Put16(grp, e + 6, (uint)bpp);    // wBitCount
            Put32(grp, e + 8, (uint)bytes);  // dwBytesInRes
            Put16(grp, e + 12, (uint)(i + 1)); // nID = RT_ICON name 1..count
        }

        // 1) 先只读枚举旧资源（名字 + 语言）
        List<OldRes> oldIcons = new List<OldRes>(), oldGroups = new List<OldRes>();
        IntPtr hRead = LoadLibraryEx(exePath, IntPtr.Zero, LOAD_LIBRARY_AS_DATAFILE);
        if (hRead == IntPtr.Zero) throw new Win32Exception(Marshal.GetLastWin32Error(), "LoadLibraryEx failed: " + exePath);
        try
        {
            oldIcons = CollectFull(hRead, RT_ICON);
            oldGroups = CollectFull(hRead, RT_GROUP_ICON);
        }
        finally { FreeLibrary(hRead); }

        // 2) 打开资源更新句柄（false = 不删除其它资源）
        IntPtr hu = BeginUpdateResource(exePath, false);
        if (hu == IntPtr.Zero) throw new Win32Exception(Marshal.GetLastWin32Error(), "BeginUpdateResource failed");
        bool committed = false;
        try
        {
            for (int i = 0; i < oldIcons.Count; i++)
            {
                OldRes r = oldIcons[i];
                if (r.langs.Count == 0) r.langs.Add(0);
                for (int k = 0; k < r.langs.Count; k++)
                {
                    bool ok = r.name != null
                        ? UpdateResourceDelStr(hu, new IntPtr((long)RT_ICON), r.name, r.langs[k], IntPtr.Zero, 0)
                        : UpdateResourceDel(hu, new IntPtr((long)RT_ICON), new IntPtr(r.id), r.langs[k], IntPtr.Zero, 0);
                    if (!ok) throw new Win32Exception(Marshal.GetLastWin32Error(), "delete RT_ICON " + (r.name ?? r.id.ToString()) + " lang " + r.langs[k] + " failed");
                }
            }
            for (int i = 0; i < oldGroups.Count; i++)
            {
                OldRes r = oldGroups[i];
                if (r.langs.Count == 0) r.langs.Add(0);
                for (int k = 0; k < r.langs.Count; k++)
                {
                    bool ok = r.name != null
                        ? UpdateResourceDelStr(hu, new IntPtr((long)RT_GROUP_ICON), r.name, r.langs[k], IntPtr.Zero, 0)
                        : UpdateResourceDel(hu, new IntPtr((long)RT_GROUP_ICON), new IntPtr(r.id), r.langs[k], IntPtr.Zero, 0);
                    if (!ok) throw new Win32Exception(Marshal.GetLastWin32Error(), "delete RT_GROUP_ICON " + (r.name ?? r.id.ToString()) + " lang " + r.langs[k] + " failed");
                }
            }
            // 3) 写新图标：RT_ICON 1..N，再写 RT_GROUP_ICON 1（统一 en-US = 1033）
            const ushort LANG = 1033;
            for (int i = 0; i < count; i++)
                if (!UpdateResourceBuf(hu, new IntPtr((long)RT_ICON), new IntPtr(i + 1), LANG, frames[i], (uint)frames[i].Length))
                    throw new Win32Exception(Marshal.GetLastWin32Error(), "write RT_ICON " + (i + 1) + " failed");
            if (!UpdateResourceBuf(hu, new IntPtr((long)RT_GROUP_ICON), new IntPtr(1), LANG, grp, (uint)grp.Length))
                throw new Win32Exception(Marshal.GetLastWin32Error(), "write RT_GROUP_ICON 1 failed");
            if (!EndUpdateResource(hu, false))
                throw new Win32Exception(Marshal.GetLastWin32Error(), "EndUpdateResource failed");
            committed = true;
        }
        finally
        {
            if (!committed) { try { EndUpdateResource(hu, true); } catch { } }
        }
        return Inspect(exePath);
    }
}
`;

const PS_WRAPPER = [
  "$ErrorActionPreference = 'Stop'",
  "$ProgressPreference = 'SilentlyContinue'",
  "try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }",
  "Add-Type -TypeDefinition @'",
  CSHARP,
  "'@",
  "try {",
  "  if ($env:SCX_ICON_MODE -eq 'inspect') { [Console]::Out.WriteLine([ScxExeIcon]::Inspect($env:SCX_ICON_EXE)) }",
  "  else { [Console]::Out.WriteLine([ScxExeIcon]::Patch($env:SCX_ICON_EXE, $env:SCX_ICON_ICO)) }",
  "} catch {",
  "  $msgs = @(); $e = $_.Exception",
  "  while ($e -ne $null) {",
  "    $m = $e.Message",
  "    if ($e -is [System.ComponentModel.Win32Exception]) { $m = $m + ' (win32=' + $e.NativeErrorCode + ')' }",
  "    $msgs += $m; $e = $e.InnerException",
  "  }",
  "  [Console]::Out.WriteLine('FAIL|' + ($msgs -join ' <- '))",
  "  exit 2",
  "}",
].join('\n');

function runPS(mode, exe, ico) {
  const psExe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  if (!fs.existsSync(psExe)) throw new Error(`找不到 Windows PowerShell：${psExe}`);
  // Windows 命令行上限 ~32K 字符，C# 源码 + Base64 会超长（ENAMETOOLONG），所以每次写到 %TEMP% 下的临时 .ps1 用 -File 执行。
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'scx-icon-'));
  const psFile = path.join(tmpDir, 'patch.ps1');
  let r;
  try {
    fs.writeFileSync(psFile, '\uFEFF' + PS_WRAPPER, 'utf8');
    r = spawnSync(psExe, ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', psFile], {
      env: { ...process.env, SCX_ICON_MODE: mode, SCX_ICON_EXE: exe, SCX_ICON_ICO: ico || '' },
      encoding: 'utf8', windowsHide: true, maxBuffer: 4 * 1024 * 1024, timeout: 120000,
    });
  } finally {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* 临时脚本清理失败不影响结果 */ }
  }
  const out = String(r.stdout || '');
  if (r.error) throw new Error(`无法运行 PowerShell：${r.error.message}`);
  const failLine = out.split(/\r?\n/).find((l) => l.startsWith('FAIL|'));
  if (failLine) {
    const msg = failLine.slice(5);
    if (/BeginUpdateResource|EndUpdateResource|sharing|denied|拒绝访问|另一个程序/i.test(msg) || r.status === 2) {
      // 交由调用方决定提示；这里把原始 Win32 信息带出去
      const err = new Error(msg); err.rawPowerShell = msg; throw err;
    }
    throw new Error(msg);
  }
  if (r.status !== 0) throw new Error(`PowerShell 退出码 ${r.status}：${(r.stderr || out || '').trim().slice(0, 800)}`);
  return out;
}

function parseReport(out) {
  const rep = { icons: [], iconNames: [], groups: [], groupNames: [] };
  for (const line of out.split(/\r?\n/)) {
    const p = line.trim().split('|');
    if (p[0] === 'ICON') rep.icons.push({ id: Number(p[1]), bytes: Number(p[2]), sha1: p[3] });
    else if (p[0] === 'ICONS') { if (p[2]) rep.iconNames = p[2].split(',').filter(Boolean); }
    else if (p[0] === 'GROUP') {
      rep.groups.push({
        id: Number(p[1]), count: Number(p[2]),
        entries: (p[3] || '').split(';').filter(Boolean).map((s) => {
          const q = s.split(',').map(Number);
          return { w: q[0], h: q[1], bpp: q[2], bytes: q[3], iconId: q[4] };
        }),
      });
    } else if (p[0] === 'GROUPS') { if (p[2]) rep.groupNames = p[2].split(',').filter(Boolean); }
  }
  return rep;
}

/** 现有资源 vs icon.ico：返回不一致项数组（空 = 完全一致）。 */
function compareToIco(rep, frames) {
  const diffs = [];
  if (rep.iconNames.length || rep.groupNames.length) diffs.push('存在字符串命名的图标资源（非本脚本产物）');
  if (rep.groups.length !== 1) diffs.push(`RT_GROUP_ICON 组数为 ${rep.groups.length}（期望 1）`);
  else {
    const g = rep.groups[0];
    if (g.id !== 1) diffs.push(`RT_GROUP_ICON ID=${g.id}（期望 1）`);
    if (g.count !== frames.length) diffs.push(`GROUP 条目数 ${g.count}（期望 ${frames.length}）`);
    const n = Math.min(g.count, frames.length);
    for (let i = 0; i < n; i++) {
      const e = g.entries[i], f = frames[i];
      if (!e || e.w !== f.w || e.h !== f.h || e.bpp !== f.bpp || e.bytes !== f.bytes || e.iconId !== i + 1)
        diffs.push(`GROUP 条目 ${i} 不匹配（期望 ${f.w}x${f.h}@${f.bpp}/${f.bytes}B → icon ${i + 1}）`);
    }
  }
  if (rep.icons.length !== frames.length) diffs.push(`RT_ICON 帧数 ${rep.icons.length}（期望 ${frames.length}）`);
  for (let i = 0; i < frames.length; i++) {
    const r = rep.icons.find((x) => x.id === i + 1);
    if (!r) { diffs.push(`缺少 RT_ICON ${i + 1}`); continue; }
    if (r.bytes !== frames[i].bytes || r.sha1 !== frames[i].sha1)
      diffs.push(`RT_ICON ${i + 1} 与 ICO 第 ${i} 帧字节不一致（${r.bytes}B / ${r.sha1.slice(0, 10)}…）`);
  }
  return diffs;
}

function summarize(rep, frames) {
  const sizes = rep.icons.map((i) => {
    const f = frames.find((x) => x.bytes === i.bytes && x.sha1 === i.sha1);
    return f ? `${f.w}px` : `id${i.id}(${i.bytes}B)`;
  });
  return `RT_ICON ×${rep.icons.length} [${sizes.join(', ')}] · RT_GROUP_ICON ×${rep.groups.length}`;
}

function findDefaultExe() {
  const base = path.join(ROOT, 'dist', 'portable');
  if (!fs.existsSync(base)) return null;
  const dirs = [];
  for (const ent of fs.readdirSync(base, { withFileTypes: true })) {
    if (!ent.isDirectory()) continue;
    const exe = path.join(base, ent.name, 'SurfCore-X.exe');
    if (fs.existsSync(exe)) dirs.push({ exe, mtime: fs.statSync(path.join(base, ent.name)).mtimeMs });
  }
  dirs.sort((a, b) => b.mtime - a.mtime);
  return dirs.length ? dirs[0].exe : null;
}

function main() {
  const argv = process.argv.slice(2);
  let exeArg = null, icoArg = DEFAULT_ICO, checkOnly = false, backup = true, backupDir = BACKUP_DIR, allowTemplate = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') { console.log(HELP); return 0; }
    else if (a === '--check') checkOnly = true;
    else if (a === '--no-backup') backup = false;
    else if (a === '--allow-template') allowTemplate = true;
    else if (a === '--ico') { icoArg = argv[++i]; if (!icoArg) fail('--ico 缺少路径', '用法：--ico desktop/branding/icon.ico'); }
    else if (a === '--backup-dir') { backupDir = argv[++i]; if (!backupDir) fail('--backup-dir 缺少路径', '用法：--backup-dir dist/branding-backup'); }
    else if (a.startsWith('--')) fail(`未知参数 ${a}`, '运行 node scripts/patch-exe-icon.mjs --help');
    else if (!exeArg) exeArg = a;
    else fail(`多余的参数 ${a}`, '运行 node scripts/patch-exe-icon.mjs --help');
  }
  if (process.platform !== 'win32') fail('只支持 Windows（需要 Windows 资源 API）', '在 Windows 上运行本脚本');
  let exe = exeArg ? path.resolve(process.cwd(), exeArg) : findDefaultExe();
  if (!exe) fail('找不到要打补丁的 exe', '先运行 node scripts/build-portable.mjs，或显式传入 exe 路径');
  if (!fs.existsSync(exe) || !fs.statSync(exe).isFile()) fail(`exe 不存在：${exe}`, '先运行 node scripts/build-portable.mjs，或检查路径');
  const ico = path.resolve(process.cwd(), icoArg);
  if (!fs.existsSync(ico)) fail(`ICO 不存在：${ico}`, '先运行 python scripts/build-branding.py 生成 desktop/branding/icon.ico');
  if (path.basename(exe).toLowerCase() === 'electron.exe' && !allowTemplate)
    fail('拒绝直接改 electron.exe 模板（那是 node_modules 里的共享原件）', '请传构建产物 dist/portable/<版本>/SurfCore-X.exe；确实要改模板再加 --allow-template');
  const head = Buffer.alloc(64);
  const fd = fs.openSync(exe, 'r'); fs.readSync(fd, head, 0, 64, 0); fs.closeSync(fd);
  if (head.toString('latin1', 0, 2) !== 'MZ') fail(`${exe} 不是 Windows PE 可执行文件（缺 MZ 头）`, '传入构建产物 SurfCore-X.exe');

  const icoBuf = fs.readFileSync(ico);
  let frames;
  try { frames = describeIco(icoBuf, ico); } catch (e) { fail(e.message, '重新运行 python scripts/build-branding.py 生成 icon.ico'); }
  log(`exe: ${exe}`);
  log(`ico: ${ico}（${frames.length} 帧：${frames.map((f) => `${f.w}x${f.h}`).join(' / ')}）`);

  let cur;
  try { cur = parseReport(runPS('inspect', exe)); } catch (e) { fail(`读取现有资源失败：${e.message}`, '确认 exe 完整且未被安全软件拦截；可先手动替换试试'); }
  log(`现状：${summarize(cur, frames)}`);
  const diffs = compareToIco(cur, frames);
  if (checkOnly) {
    if (diffs.length === 0) { log('检查通过：exe 图标资源与 icon.ico 完全一致'); return 0; }
    log('检查结果：不一致 —— ' + diffs.join('；'));
    return 2;
  }
  if (diffs.length === 0) { log('已经是目标图标，无需重复打补丁（跳过备份与写入）'); return 0; }

  if (backup) {
    fs.mkdirSync(backupDir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
    const bak = path.join(backupDir, `${path.basename(exe)}.${stamp}.bak`);
    log(`备份原 exe → ${bak}`);
    fs.copyFileSync(exe, bak);
    if (fs.statSync(bak).size !== fs.statSync(exe).size) fail('备份文件大小不一致，已中止（未改 exe）', '检查磁盘空间后重试');
  } else log('已指定 --no-backup：不写备份');

  let rep;
  try { rep = parseReport(runPS('patch', exe, ico)); }
  catch (e) {
    const sharing = /32|sharing|being used|另一个程序|正由另一进程/i.test(e.message);
    fail(`写图标资源失败：${e.message}`, sharing ? '先完全退出正在运行的 SurfCore-X.exe（包括托盘/后台进程），再重试' : '检查 exe 是否只读/被占用；可先执行 --check 确认原文件可读');
  }
  const after = compareToIco(rep, frames);
  if (after.length) {
    console.error(`${TAG} 校验失败：写入后资源与 ICO 不一致 → ${after.join('；')}`);
    console.error(`${TAG} 原 exe 备份仍在 ${backupDir}；请把原备份拷回，或重新跑 build-portable.mjs。`);
    return 2;
  }
  log(`完成：${summarize(rep, frames)}；尺寸/字节数/SHA-1/GROUP 条目全部核对一致（${frames.length} 帧）`);
  log('提示：已打开的旧 SurfCore-X 进程、任务栏固定项与资源管理器图标缓存可能还显示旧图标；完全退出后重新启动 SurfCore-X.exe 即可。');
  return 0;
}

try { process.exitCode = main(); }
catch (e) { console.error(`${TAG} 意外错误：${e && e.stack ? e.stack : e}`); process.exitCode = 1; }
