// 构建独立桌面页的渲染包：React + SurfCore 插件客户端 → desktop/renderer/bundle.js (+ bundle.css)
// 运行：cd desktop && npm run build:renderer
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const here = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(here, '..');
const entry = path.join(desktopDir, 'renderer', 'main.jsx');
const outdir = path.join(desktopDir, 'renderer');

await esbuild.build({
  entryPoints: [entry],
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: ['chrome120'],
  jsx: 'automatic',
  minify: true,
  sourcemap: false,
  logLevel: 'info',
  outfile: path.join(outdir, 'bundle.js'),
  define: { 'process.env.NODE_ENV': '"production"' },
  nodePaths: [path.join(desktopDir, 'node_modules')],
});

// 客户端会往 <head> 注入自己的 <style>，没有单独的 css 文件；保留空 bundle.css 以免 404。
fs.writeFileSync(path.join(outdir, 'bundle.css'), '/* SurfCore-X 桌面页样式在 index.html 与客户端运行时注入 */\n');
console.log(`renderer built: ${path.join(outdir, 'bundle.js')}`);
